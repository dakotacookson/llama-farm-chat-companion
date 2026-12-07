const {
  app, BrowserWindow, WebContentsView, ipcMain, session, shell, Menu,
  safeStorage, nativeTheme, screen, dialog, Notification, Tray, nativeImage,
} = require('electron');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const { execFile, spawn } = require('child_process');
const WebSocket = require('ws');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);
const {
  normalizeUrl, originOf, companionFarmUrl, sessionCookieFrom, effectiveWorkspace,
  pairLinkTarget, sameOriginUrl,
} = require('./lib/util');
const workfs = require('./lib/workfs');
const { LspManager, installHint } = require('./lib/lsp');
const updater = require('./lib/updater');
const snapshots = require('./lib/snapshots');
const vcs = require('./lib/vcs');
const plugins = require('./lib/plugins');
const nodeRuntime = require('./lib/node_runtime');
const terminal = require('./lib/terminal');
const harnessInstall = require('./lib/harness-install');
const acp = require('./lib/acp');
const standalone = require('./lib/standalone');
let pluginHost = null;
let artifactsCache = { root: null, ts: 0, data: null };
let acpBackendsCache = { ts: 0, data: [] };
const acpSessions = new Map();
const FARM_PLUGIN_DIR = () => path.join(app.getPath('userData'), 'farm-plugins');

const TOOLBAR_H = 52;
let win = null;
let farmView = null;
let farmViewDetached = false;
let farmKeyInjected = false;
let farmSession = null;
let currentState = { mode: 'setup' };
let accentTimer = null;
const lspManager = new LspManager({ timeout: 12000 });
let stateSaveTimer = null;
let harnessToken = 0;
let harnessRunning = false;
let harnessSocket = null;
let pendingPair = null;
// Standalone mode (SPEC-COMPANION-STANDALONE-MODE-001): while set, the app
// talks to the local Harness sidecar. Its URL + launch token are per-launch,
// so they overlay readConfig() and are never written over the saved farm
// connection. localChild is set only when this process started the sidecar.
let localConn = null;
let localChild = null;
let localStarting = null;
// Bumped whenever the user leaves local mode; a local start that began under
// an older generation must not take the window back when it finishes.
let localGen = 0;
// Hybrid (seamless local <-> farm): once a farm is signed in, the local
// Harness keeps running in the background, paired with that farm account and
// syncing. A lost farm then falls back to it without a cold start, and a farm
// that comes back syncs at once. Opt out with config.hybrid = false.
let bgLocal = null;          // {url, token} of a running local Harness not on screen
let fallbackFrom = '';       // farm we fell back from ('' = the user chose local)
let farmOffline = false;
let farmFails = 0;
let farmWatchTimer = null;
let farmTicking = false;
let pendingChatId = '';      // chat to reopen after a local <-> farm switch
function hybridEnabled() { return savedConfig().hybrid !== false; }
function hostPort(u) {
  try {
    const x = new URL(String(u || ''));
    return x.hostname + ':' + (x.port || '8199');
  } catch (_) { return ''; }
}
const SERVICE_MODE = process.argv.includes('--service') ||
  process.env.COMPANION_SERVICE === '1';
const HIDDEN_START = process.argv.includes('--hidden');
let tray = null;

function debugLog(msg) {
  try {
    fs.mkdirSync(app.getPath("userData"), { recursive: true });
    fs.appendFileSync(userPath("debug.log"),
      new Date().toISOString() + " " + String(msg) + "\n");
  } catch (_) {}
}
function serviceStatusPath() { return userPath('service.json'); }
function serviceActive() {
  try {
    const d = JSON.parse(fs.readFileSync(serviceStatusPath(), 'utf8'));
    if (!d || !d.pid) return false;
    process.kill(Number(d.pid), 0);
    return Number(d.pid) !== process.pid;
  } catch (_) { return false; }
}
function markService(active) {
  try {
    if (active) {
      fs.mkdirSync(app.getPath('userData'), { recursive: true });
      fs.writeFileSync(serviceStatusPath(), JSON.stringify({
        pid: process.pid, ts: Date.now(),
      }));
    } else if (fs.existsSync(serviceStatusPath())) {
      const d = JSON.parse(fs.readFileSync(serviceStatusPath(), 'utf8'));
      if (Number(d.pid) === process.pid) fs.rmSync(serviceStatusPath(), { force: true });
    }
  } catch (_) {}
}

const { COMPANION_JS } = require("./lib/companion");



function parsePairUrl(raw) {
  try {
    const u = new URL(String(raw || ''));
    if (u.protocol !== 'llamafarm-companion:') return null;
    return {
      url: u.searchParams.get('url') || '',
      key: u.searchParams.get('key') || '',
      harness: u.searchParams.get('harness') !== '0',
      workspace: u.searchParams.get('workspace') || '',
      pin: u.searchParams.get('pin') || '',
      pair: u.searchParams.get('pair') || '',
    };
  } catch (_) { return null; }
}
// Ask before a pairing link may touch anything. Any web page can open a
// llamafarm-companion:// link, so the link only proposes a farm: the user
// sees the exact origin, and the terminal harness (which lets the farm run
// commands on this computer) stays off unless they tick the box themselves.
async function confirmPairLink(target, current) {
  await app.whenReady();
  const lines = ['A link asked Llama Farm Harness to connect to:', '',
    '    ' + target.origin, ''];
  if (target.sameFarm) lines.push('This is the farm you are already connected to.');
  else if (target.replaces) lines.push('This replaces your current farm: ' + target.replaces);
  lines.push('Only continue if you started this pairing yourself, for example by '
    + 'scanning the pairing code shown by your own farm.');
  const detail = lines.join('\n');
  const parent = win && !win.isDestroyed() ? win : undefined;
  const r = await dialog.showMessageBox(parent, {
    type: 'warning', title: 'Connect to a farm?',
    message: 'Connect to this farm?', detail,
    buttons: ['Cancel', 'Connect'], defaultId: 0, cancelId: 0, noLink: true,
    checkboxLabel: 'Also enable the terminal harness (lets this farm run '
      + 'commands and edit files on this computer)',
    checkboxChecked: false,
  });
  if (r.response !== 1) return null;
  const keepHarness = target.sameFarm && current.harness !== false;
  return { harness: !!r.checkboxChecked || keepHarness };
}

async function handlePairUrl(raw) {
  // /login and /local can arrive through the OS protocol handler too
  if (handleModeUrl(raw)) { showMainWindow(); return; }
  const p = parsePairUrl(raw);
  if (!p) return;
  const old = readConfig();
  const target = pairLinkTarget(p.url, old.url);
  if (!target) return;
  const ok = await confirmPairLink(target, old);
  if (!ok) { debugLog('pair link declined for ' + target.origin); return; }
  // Only the confirmed origin, the user's harness choice, and the user's
  // existing workspace are used; the link's harness/workspace are ignored.
  p.url = target.base;
  p.harness = ok.harness;
  p.workspace = '';
  if (p.pair) {
    try {
      applyCertificatePin(p.url, p.pin || "");
      const r = await farmSession.fetch(p.url + '/api/companion/pair/exchange', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: p.pair }),
      });
      if (r.ok) {
        const d = await r.json();
        p.url = sameOriginUrl(target.base, d.url);
        p.key = d.key || p.key;
        p.pin = d.pin || p.pin || '';
      }
    } catch (_) {}
  }
  if (p.url && p.key) {
    try {
      applyCertificatePin(p.url, p.pin || "");
      // re-read: the confirm dialog may have been open a while, and a copy
      // taken before it would undo anything saved meanwhile
      writeConfig(Object.assign({}, readConfig(), {
        url: p.url,
        pin_sha256: p.pin || (target.sameFarm ? old.pin_sha256 : '') || '',
        authMode: 'key',
        key: encryptKey(p.key),
        harness: p.harness,
        workspace: String(old.workspace || '').trim(),
      }));
      setAuthHeader(p.url, p.key);
      if (!serviceActive()) await applyHarness(p.url, p.harness);
      pendingPair = null;
      showFarm(p.url);
      return;
    } catch (_) {}
  }
  pendingPair = { url: p.url, pin: p.pin, harness: p.harness };
  showSetup();
}
app.setAsDefaultProtocolClient('llamafarm-companion');
try { app.setAppUserModelId('com.dakotacookson.llamafarmchat'); } catch (_) {}
app.on('open-url', (e, url) => { e.preventDefault(); handlePairUrl(url); });

// ---------- config / secret storage ----------
function userPath(name) { return path.join(app.getPath('userData'), name); }

function notificationList() {
  try { return JSON.parse(fs.readFileSync(userPath('notifications.json'), 'utf8')) || []; }
  catch (_) { return []; }
}

function notificationSave(items) {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    writeFileAtomic(userPath('notifications.json'), JSON.stringify((items || []).slice(0, 200)));
  } catch (_) {}
  try {
    if (win && !win.isDestroyed()) win.webContents.send('app:notifications', notificationList());
  } catch (_) {}
}

function pushNotification(n) {
  if (!n || typeof n !== 'object') return;
  const items = notificationList();
  const item = Object.assign({
    id: crypto.randomUUID(), ts: Date.now(), read: false,
  }, n);
  items.unshift(item);
  notificationSave(items);
  try {
    if (Notification.isSupported()) {
      new Notification({
        title: String(n.name || n.title || 'Llama Farm automation'),
        body: String(n.summary || n.message || n.status || '').slice(0, 300),
      }).show();
    }
  } catch (_) {}
}
function readJsonFile(file, fallback) {
  try {
    let text = fs.readFileSync(file, 'utf8');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    return JSON.parse(text);
  } catch (_) { return fallback; }
}
function readConfig() {
  const cfg = readJsonFile(userPath('config.json'), {});
  if (!localConn) return cfg;
  return Object.assign({}, cfg, {
    url: localConn.url, authMode: 'key', key: {}, pin_sha256: '', mode: 'local',
  });
}
function savedConfig() {
  return readJsonFile(userPath('config.json'), {});
}
// Write a file all at once: a temp file renamed over the target, so a crash
// or forced quit mid-write never leaves a torn config (which reads as "no
// config" and drops the user back to login) and another process (the CLI
// harness reading auth.json) never sees half a file.
function writeFileAtomic(file, data, opts) {
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, data, opts);
  try { fs.renameSync(tmp, file); }
  catch (e) { try { fs.unlinkSync(tmp); } catch (_) {} throw e; }
}
function writeConfig(cfg) {
  if (localConn) {
    // keep the saved farm connection; only preferences change while local
    const disk = savedConfig();
    cfg = Object.assign({}, cfg, {
      url: disk.url || '', authMode: disk.authMode || 'none', key: disk.key,
      pin_sha256: disk.pin_sha256 || '', mode: 'local',
    });
  }
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    writeFileAtomic(userPath('config.json'), JSON.stringify(cfg, null, 2));
  } catch (_) {}
}
function harnessIdentity() {
  const cfg = readConfig();
  const host = os.hostname() || "Companion";
  let changed = false;
  if (!cfg.harness_id) {
    cfg.harness_id = crypto.randomUUID();
    changed = true;
  }
  const name = String(cfg.harness_name || "").trim();
  if (!name || ["default", "unknown", "companion"].includes(name.toLowerCase())) {
    cfg.harness_name = host;
    changed = true;
  }
  if (changed) writeConfig(cfg);
  return { id: cfg.harness_id, name: cfg.harness_name };
}

function encryptKey(key) {
  if (!key) return {};
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return { enc: safeStorage.encryptString(key).toString('base64') };
    }
  } catch (_) {}
  return { plain: key };
}
function decryptKey(cfg) {
  if (!cfg || !cfg.key) return '';
  if (cfg.key.enc) {
    try { return safeStorage.decryptString(Buffer.from(cfg.key.enc, 'base64')); }
    catch (_) { return ''; }
  }
  return cfg.key.plain || '';
}
function sharedAuthPath() {
  try { return path.join(app.getPath('appData'), 'llama-farm', 'auth.json'); }
  catch (_) { return ''; }
}
function readSharedAuth() {
  return readJsonFile(sharedAuthPath(), {});
}
function writeSharedAuth(base, key, pin) {
  const p = sharedAuthPath();
  if (!p || !key || localConn) return;
  try {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    writeFileAtomic(p, JSON.stringify({
      url: normalizeUrl(base), key, pin_sha256: String(pin || ''),
      updated: new Date().toISOString(),
    }, null, 2), { mode: 0o600 });
  } catch (_) {}
}
function clearSharedAuth() {
  try { fs.unlinkSync(sharedAuthPath()); } catch (_) {}
}
function effectiveKey(cfg) {
  if (localConn && normalizeUrl(cfg && cfg.url) === normalizeUrl(localConn.url)) {
    return localConn.token;
  }
  const shared = readSharedAuth();
  if (shared.key && normalizeUrl(shared.url) === normalizeUrl(cfg && cfg.url)) {
    return String(shared.key);
  }
  return decryptKey(cfg);
}
function secureStoreAvailable() {
  try { return safeStorage.isEncryptionAvailable(); } catch (_) { return false; }
}

let sharedAuthKey = "";
let sharedAuthTimer = null;
async function importSharedAuth() {
  if (localConn) return; // local mode ignores farm sign-ins until /login
  const shared = readSharedAuth();
  if (!shared.key || shared.key === sharedAuthKey) return;
  const cfg = readConfig();
  if (normalizeUrl(shared.url) !== normalizeUrl(cfg.url)) return;
  sharedAuthKey = String(shared.key);
  cfg.authMode = 'key';
  cfg.key = encryptKey(shared.key);
  if (!cfg.pin_sha256 && shared.pin_sha256) cfg.pin_sha256 = String(shared.pin_sha256);
  writeConfig(cfg);
  debugLog("imported shared auth");
  const base = normalizeUrl(cfg.url);
  setAuthHeader(base, shared.key);
  if (currentState.mode === 'connected') {
    farmKeyInjected = false;
    reload();
  } else {
    await connectSaved(base, cfg);
  }
}
function startSharedAuthWatch() {
  const authPath = sharedAuthPath();
  if (!authPath) return;
  const dir = path.dirname(authPath);
  try { fs.mkdirSync(dir, { recursive: true }); } catch (_) {}
  const kick = () => {
    clearTimeout(sharedAuthTimer);
    sharedAuthTimer = setTimeout(() => { importSharedAuth().catch(() => {}); }, 150);
  };
  try { fs.watch(dir, { persistent: false }, (_e, name) => {
    if (!name || String(name) === path.basename(authPath)) kick();
  }); } catch (_) {}
  const shared = readSharedAuth();
  if (shared.key) sharedAuthKey = String(shared.key);
}

// ---------- URL validation ----------
function isFarmUrl(url) {
  const cfg = readConfig();
  const base = normalizeUrl(cfg.url);
  if (!base) return false;
  return originOf(base) === originOf(url);
}
function safeExternal(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'http:' || u.protocol === 'https:') shell.openExternal(u.toString());
  } catch (_) {}
}

// ---------- state / IPC ----------
function sendState(patch) {
  currentState = Object.assign({}, currentState, patch || {});
  if (win && !win.isDestroyed() && win.webContents) {
    win.webContents.send('app:state', currentState);
  }
}
function setupState() {
  const cfg = readConfig();
  const key = effectiveKey(cfg);
  return {
    mode: currentState.mode || 'setup',
    url: cfg.url || '',
    authMode: cfg.authMode || 'none',
    hasKey: !!key,
    harness: cfg.harness !== false,
    workspace: cfg.workspace || '',
    pin: cfg.pin_sha256 || '',
    pair: pendingPair,
    secure: secureStoreAvailable(),
    local: !!localConn,
    // the Use locally | Connect to a farm choice shows until a farm is saved
    savedFarm: !!normalizeUrl(savedConfig().url),
    farmUrl: localConn ? normalizeUrl(savedConfig().url) : '',
    setupTab: currentState.setupTab || '',
    localStarting: !!localStarting,
    localError: '',
  };
}

// ---------- farm session ----------
function setAuthHeader(base, key) {
  if (!farmSession) return;
  try { farmSession.webRequest.onBeforeSendHeaders(null); } catch (_) {}
  if (!key) return;
  const origin = originOf(base);
  if (!origin) return;
  farmSession.webRequest.onBeforeSendHeaders(
    { urls: [origin + '/*'] },
    (details, callback) => {
      details.requestHeaders['Authorization'] = 'Bearer ' + key;
      callback({ requestHeaders: details.requestHeaders });
    }
  );
}
function setupPermissions() {
  const allowed = new Set([
    'media', 'audioCapture', 'videoCapture',
    'clipboard-read', 'clipboard-sanitized-write',
  ]);
  farmSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const url = (details && details.requestingUrl) || wc.getURL();
    callback(allowed.has(permission) && isFarmUrl(url));
  });
  farmSession.setPermissionCheckHandler((wc, permission, requestingOrigin) =>
    allowed.has(permission) && isFarmUrl(requestingOrigin));
}

function normalizePin(pin) {
  return String(pin || "").toLowerCase()
    .replace(/^sha256\//, "").replace(/[^0-9a-f]/g, "");
}

function certificatePin(request) {
  try {
    if (request && request.certificate && request.certificate.data) {
      return normalizePin(new crypto.X509Certificate(request.certificate.data).fingerprint256);
    }
    return normalizePin(request && request.certificate && request.certificate.fingerprint);
  } catch (_) {
    return normalizePin(request && request.certificate && request.certificate.fingerprint);
  }
}

// First connection to a farm whose certificate the OS does not trust (the
// farm's self-signed cert): ask the user to confirm the fingerprint instead
// of silently pinning whatever answered first, which let anyone on the path
// during that first connection impersonate the farm from then on. One
// dialog per fingerprint, shared by every request waiting on it.
const _trustPrompts = new Map();
function confirmFirstCertificate(host, fingerprint) {
  const fp = fingerprint.toUpperCase().replace(/(..)(?=.)/g, "$1:");
  if (_trustPrompts.has(fp)) return _trustPrompts.get(fp);
  const p = app.whenReady().then(() => dialog.showMessageBox({
    type: "warning",
    title: "Trust this farm's certificate?",
    message: `First secure connection to ${host}`,
    detail: "This farm uses its own (self-signed) certificate. Check that this " +
      "fingerprint matches the one your farm shows (Settings, or the pairing " +
      "page) before trusting it:\n\nSHA-256 " + fp + "\n\nAfter you trust it, " +
      "the app refuses any other certificate for this farm.",
    buttons: ["Cancel", "Trust"],
    defaultId: 0, cancelId: 0, noLink: true,
  })).then((r) => r.response === 1).catch(() => false);
  _trustPrompts.set(fp, p);
  p.then((ok) => { if (!ok) _trustPrompts.delete(fp); });
  return p;
}

// fingerprints the user confirmed this session (handed to the local Harness
// when it pairs, so it pins the same certificate)
const confirmedPins = {};
function applyCertificatePin(base, pin) {
  let want = normalizePin(pin);
  let host = "";
  try { host = new URL(base).hostname; } catch (_) {}
  const isHttps = /^https:/i.test(String(base || ""));
  const proc = !isHttps ? null : (request, callback) => {
    if (host && request.hostname && request.hostname !== host) {
      callback(-3);
      return;
    }
    const got = certificatePin(request);
    if (!got) { callback(-2); return; }
    if (!want) {
      // A certificate the OS already trusts (public CA, or a CA the user
      // installed) needs no pin: keep Chromium's own verdict, so renewals
      // keep working.
      if (request.errorCode === 0) { callback(-3); return; }
      // Otherwise trust on first use only after the user confirms the
      // fingerprint, then persist it so later connections are strict.
      confirmFirstCertificate(host || request.hostname, got).then((ok) => {
        if (!ok) { callback(-2); return; }
        try {
          const cfg = readConfig();
          confirmedPins[host || request.hostname] =
            got.toUpperCase().replace(/(..)(?=.)/g, "$1:");
          if (!cfg.pin_sha256) {
            cfg.pin_sha256 = got.toUpperCase().replace(/(..)(?=.)/g, "$1:");
            writeConfig(cfg);
            debugLog("TOFU pin (confirmed) " + cfg.pin_sha256);
          }
          want = normalizePin(cfg.pin_sha256);
        } catch (_) {}
        callback(0);
      });
      return;
    }
    callback(got === want ? 0 : -2);
  };
  for (const sess of [farmSession, session.defaultSession]) {
    try { sess.setCertificateVerifyProc(proc); } catch (_) {}
  }
}

function pinTlsOptions(base) {
  const pin = normalizePin(readConfig().pin_sha256);
  if (!pin || !/^https:/i.test(String(base || ""))) return {};
  return {
    rejectUnauthorized: false,
    checkServerIdentity: (_host, cert) => {
      const got = normalizePin(cert && (cert.fingerprint256 || cert.fingerprint));
      return got === pin ? undefined : new Error("TLS certificate fingerprint mismatch");
    },
  };
}

async function testConnection(base, key, pin = "") {
  applyCertificatePin(base, pin);
  const get = (u, opts) => farmSession.fetch(u, opts);
  try {
    const v = await get(base + '/api/version');
    if (v.status >= 400) return { ok: false, message: 'Server returned HTTP ' + v.status };
    if (key) {
      const me = await get(base + '/api/auth/me', { headers: { Authorization: 'Bearer ' + key } });
      if (me.status === 401 || me.status === 403) return { ok: false, message: 'API key rejected' };
      if (me.status >= 400) return { ok: false, message: 'Auth check HTTP ' + me.status };
    }
    return { ok: true, message: 'Connected' };
  } catch (e) {
    return { ok: false, message: (e && e.message) || String(e) };
  }
}


async function sessionKey(base) {
  try {
    const r = await farmSession.fetch(base + "/api/auth/my-key");
    if (!r.ok) return "";
    const d = await r.json();
    return String(d.key || "");
  } catch (_) { return ""; }
}

async function login(base, username, password, pin = "") {
  applyCertificatePin(base, pin);
  const r = await farmSession.fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (r.status < 200 || r.status >= 300) throw new Error('Login failed (HTTP ' + r.status + ')');
  const pair = sessionCookieFrom(r);
  if (!pair) throw new Error('Login succeeded but no session cookie was returned');
  const value = pair.slice(pair.indexOf('=') + 1);
  await farmSession.cookies.set({
    url: base, name: 'farm_session', value, path: '/', httpOnly: true, sameSite: 'lax',
  });
  try { await farmSession.cookies.flushStore(); } catch (_) {}
  return sessionKey(base);
}

// ---------- farm view ----------
function layoutFarm() {
  if (!win || win.isDestroyed() || !farmView) return;
  const b = win.getContentBounds();
  farmView.setBounds({
    x: 0, y: TOOLBAR_H,
    width: b.width, height: Math.max(0, b.height - TOOLBAR_H),
  });
}
function attachFarmView() {
  if (!win || !farmView || !farmViewDetached) return;
  try { win.contentView.addChildView(farmView); farmViewDetached = false; layoutFarm(); } catch (_) {}
}
function removeFarmView() {
  if (!farmView) return;
  try { win.contentView.removeChildView(farmView); } catch (_) {}
  try { farmView.webContents.close(); } catch (_) {}
  farmView = null;
  farmViewDetached = false;
  if (accentTimer) { clearInterval(accentTimer); accentTimer = null; }
}
function wireFarm(wc) {
  wc.setWindowOpenHandler(({ url }) => {
    if (isFarmUrl(url)) return { action: 'allow' };
    if (handleModeUrl(url)) return { action: 'deny' };
    safeExternal(url);
    return { action: 'deny' };
  });
  const guard = (event, url) => {
    if (isFarmUrl(url)) return;
    event.preventDefault();
    if (handleModeUrl(url)) return;
    safeExternal(url);
  };
  wc.on('will-navigate', guard);
  wc.on('will-redirect', guard);
  wc.on('did-finish-load', () => {
    const cfg = readConfig();
    const key = effectiveKey(cfg);
    if (!farmKeyInjected) {
      farmKeyInjected = true;
      if ((cfg.authMode || 'none') === 'key' && key && !localConn) {
        wc.executeJavaScript(
          "try{localStorage.setItem('farm-access-key', " + JSON.stringify(key) +
          ");localStorage.removeItem('farm-session');}catch(e){}")
          .then(() => wc.reload()).catch(() => {});
        return;
      }
      wc.executeJavaScript(
        "try{localStorage.removeItem('farm-access-key');}catch(e){}").catch(() => {});
    }
    wc.executeJavaScript(COMPANION_JS).catch(() => {});
    checkAssistantAccess(wc).catch(() => {});
    if (pendingChatId) {
      const id = JSON.stringify(pendingChatId);
      pendingChatId = '';
      wc.executeJavaScript("(async()=>{for(let i=0;i<80;i++){try{if(typeof _asstSelectChat==='function'&&window._asst){" +
        "try{switchToTab('assistant')}catch(e){}try{await _asstLoadChats()}catch(e){}" +
        "await _asstSelectChat(" + id + ");return true}}catch(e){}await new Promise(r=>setTimeout(r,250))}return false})()")
        .catch(() => {});
    }
  });
  wc.on('did-start-loading', () => sendState({ loading: true }));
  wc.on('did-stop-loading', () => {
    sendState({ loading: false });
    readAccent();
  });
  wc.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
    if (isMainFrame && code !== -3) {
      const base = normalizeUrl(savedConfig().url);
      if (!localConn && base && hybridEnabled()) {
        farmOffline = true;
        fallbackToLocal(base, 'load failed ' + code).catch(() => {});
        return;
      }
      showError('Could not load the farm (' + code + ').\n' + (desc || '') + '\n' + (url || ''));
    }
  });
  wc.on('render-process-gone', () => showError('The farm view stopped responding.'));
}
async function checkAssistantAccess(wc) {
  if (!wc || wc.isDestroyed()) return;
  let me = null;
  try {
    me = await wc.executeJavaScript(
      "fetch('/api/auth/me',{credentials:'include'}).then(r=>r.ok?r.json():null).catch(()=>null)");
  } catch (_) {}
  if (!me || !me.features) return;
  if (farmView && farmView.webContents === wc && me.features.assistant === false) {
    showBlocked(me);
  }
}
function showBlocked(me) {
  stopHarness();
  removeFarmView();
  const s = setupState();
  const user = (me && (me.user || me.name)) || '';
  currentState = {
    mode: 'blocked', url: s.url, host: originOf(s.url || '').replace(/^https?:\/\//, ''),
    message: (user ? `Signed in as ${user}. ` : '') +
      'Your account does not include the Harness. Contact your farm administrator to grant Harness access, then reconnect.',
  };
  sendState({});
}
async function readAccent() {
  if (!farmView) return;
  try {
    const accent = await farmView.webContents.executeJavaScript(
      "getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()");
    if (accent && accent !== currentState.accent) sendState({ accent });
  } catch (_) {}
}
function showFarm(base) {
  const cfg = readConfig();
  farmKeyInjected = false;
  applyCertificatePin(base, cfg.pin_sha256 || "");
  currentState = {
    mode: 'connected', url: base,
    host: localConn ? 'Local' : originOf(base).replace(/^https?:\/\//, ''),
    local: !!localConn,
    fallback: !!(localConn && fallbackFrom), farmBack: false,
    loading: true, authMode: cfg.authMode || 'none',
  };
  if (!farmView) {
    farmView = new WebContentsView({
      webPreferences: {
        sandbox: true, contextIsolation: true, nodeIntegration: false,
        partition: 'persist:farm', spellcheck: true,
        // only a file picker, answered for the local Harness alone (below)
        preload: path.join(__dirname, 'farm-preload.js'),
      },
    });
    win.contentView.addChildView(farmView);
    wireFarm(farmView.webContents);
  }
  attachFarmView();
  layoutFarm();
  farmView.webContents.loadURL(companionFarmUrl(base) || (base + '/'));
  sendState({});
  if (accentTimer) clearInterval(accentTimer);
  accentTimer = setInterval(readAccent, 2500);
}
function showSetup(tab) {
  stopHarness();
  removeFarmView();
  currentState = { mode: 'setup', setupTab: tab || '' };
  const s = setupState();
  currentState = Object.assign({}, s, { mode: 'setup' });
  sendState({});
}

// ---------- standalone (local Harness) ----------
function sidecarSpec() {
  return standalone.resolveSidecar({
    resourcesPath: app.isPackaged ? process.resourcesPath : '',
    appDir: __dirname,
  });
}
async function startLocal({ persist = true, syncFirst = true } = {}) {
  if (localStarting) return localStarting;
  const gen = localGen;
  const run = (async () => {
    if (localConn) { showFarm(localConn.url); return { ok: true }; }
    // A user switch from a reachable farm: pull the latest first (bounded),
    // so the chat they were in is there. A fallback skips this (farm is gone).
    if (syncFirst && bgLocal && !farmOffline) {
      await Promise.race([standalone.syncNow(bgLocal, 8000), new Promise((r) => setTimeout(r, 8000))]);
    }
    // Switch the window now: a first start takes ~30s on Windows, and the
    // old farm view staying up made the switch look like it did nothing.
    if (currentState.mode !== 'setup') showSetup('local');
    else sendState({ setupTab: 'local', localStarting: true, localError: '' });
    try {
      const conn = await standalone.attach({ spec: sidecarSpec(), log: debugLog });
      if (gen !== localGen) {
        // the user switched to a farm while the local Harness was starting:
        // keep it in the background (hybrid) or stop it
        debugLog('local start superseded by a farm connection');
        if (hybridEnabled()) {
          if (conn.child) { localChild = conn.child; watchLocalChild(conn.child); }
          bgLocal = { url: normalizeUrl(conn.url), token: conn.token };
        } else if (conn.child) standalone.stop(conn.child);
        return { ok: false, cancelled: true, message: 'Switched to a farm' };
      }
      // Re-attaching to the sidecar this process already started must keep
      // it: stopping "the old child" here killed the sidecar just attached to
      // (ERR_CONNECTION_REFUSED on the next load).
      const sameChild = !conn.child && localChild && localChild.exitCode === null &&
        conn.pid && conn.pid === localChild.pid;
      if (sameChild) {
        localConn = { url: normalizeUrl(conn.url), token: conn.token };
        bgLocal = null;
        try { refreshTrayMenu(); } catch (_) {}
        if (persist) writeConfig(Object.assign({}, readConfig(), { mode: 'local' }));
        debugLog('local harness ' + localConn.url + ' (re-attached to own sidecar)');
        await connectSaved(localConn.url, readConfig());
        return { ok: true };
      }
      if (localChild && localChild !== conn.child) standalone.stop(localChild);
      localChild = conn.child || null;
      if (localChild) {
        localChild.on('exit', (code, signal) => {
          debugLog('local harness exited code=' + code + ' signal=' + (signal || ''));
          if (localChild && localChild.exitCode !== null) localChild = null;
          bgLocal = null;
          if (localConn && !quitting) {
            localConn = null;
            showError('The local Harness stopped. Choose Retry to start it again.');
          }
        });
      }
      localConn = { url: normalizeUrl(conn.url), token: conn.token };
      bgLocal = null;
      try { refreshTrayMenu(); } catch (_) {}
      if (persist) writeConfig(Object.assign({}, readConfig(), { mode: 'local' }));
      debugLog('local harness ' + localConn.url + (localChild ? ' (started)' : ' (attached)'));
      await connectSaved(localConn.url, readConfig());
      return { ok: true };
    } catch (e) {
      const message = (e && e.message) || String(e);
      if (gen !== localGen) return { ok: false, cancelled: true, message };
      if (currentState.mode === 'setup') sendState({ localError: message });
      else showError(message);
      return { ok: false, message };
    } finally {
      if (currentState.mode === 'setup') sendState({ localStarting: false });
    }
  })();
  // Cleared on every path, early returns included: a stale settled promise
  // here made every later "Use locally" return at once and do nothing.
  localStarting = run.finally(() => { if (localStarting === guarded) localStarting = null; });
  const guarded = localStarting;
  if (currentState.mode === 'setup') sendState({ localStarting: true });
  return localStarting;
}
// Sign in from local mode and stay local: the local Harness pairs with the
// farm and syncs in the background (spec §9.1, local by default).
async function loginAndSync(base, username, password, pin) {
  try {
    const disk = savedConfig();
    let host = '';
    try { host = new URL(base).hostname; } catch (_) {}
    let usePin = String(pin || '').trim() ||
      (normalizeUrl(disk.url) === base ? disk.pin_sha256 || '' : '');
    const key = await login(base, username, password, usePin);
    if (!key) return { ok: false, message: 'Sync needs an API key, and this farm did not issue one for the session' };
    usePin = usePin || confirmedPins[host] || '';
    const r = await standalone.pair(localConn, { url: base, key, pin: usePin });
    if (!r.ok) return { ok: false, message: r.message };
    // remember the farm (for Connect to a farm later) without leaving local
    const cfg = savedConfig();
    Object.assign(cfg, { url: base, authMode: 'key', key: encryptKey(key),
      pin_sha256: usePin, mode: 'local' });
    try { writeFileAtomic(userPath('config.json'), JSON.stringify(cfg, null, 2)); } catch (_) {}
    showFarm(localConn.url);
    return { ok: true, synced: true, message: 'Connected. Syncing with ' + host + ' in the background.' };
  } catch (e) {
    return { ok: false, message: (e && e.message) || String(e) };
  }
}
// Leave local mode (a farm sign-in, or the user chose Connect to a farm).
// A sidecar this process started is stopped; one the TUI started keeps running.
function leaveLocal() {
  localGen++;
  if (!localConn) {
    // a local start may still be in flight: forget the local choice so it
    // neither wins the window nor comes back on the next launch
    const cfg = savedConfig();
    if (cfg.mode === 'local') { delete cfg.mode; writeConfig(cfg); }
    return;
  }
  stopHarness();
  removeFarmView();
  // hybrid: the local Harness stays up (paired, syncing) for instant fallback
  if (hybridEnabled()) bgLocal = localConn;
  else if (localChild) { standalone.stop(localChild); localChild = null; }
  localConn = null;
  fallbackFrom = '';
  try { refreshTrayMenu(); } catch (_) {}
  const cfg = savedConfig();
  delete cfg.mode;
  writeConfig(cfg);
  setAuthHeader('', '');
}

// ---------- hybrid: background local Harness + farm watch ----------
function watchLocalChild(child) {
  child.on('exit', (code, signal) => {
    debugLog('background local harness exited code=' + code + ' signal=' + (signal || ''));
    if (localChild === child) localChild = null;
    if (!localConn) bgLocal = null;
  });
}
let bgStarting = null;
function ensureBackgroundLocal() {
  // single-flight: farm connect paths can fire together on startup
  if (!bgStarting) bgStarting = ensureBackgroundLocalOnce().finally(() => { bgStarting = null; });
  return bgStarting;
}
async function ensureBackgroundLocalOnce() {
  if (localConn) return localConn;
  if (bgLocal && await standalone.probe(bgLocal.url, bgLocal.token)) return bgLocal;
  bgLocal = null;
  const spec = sidecarSpec();
  if (!spec) return null;
  try {
    const conn = await standalone.attach({ spec, log: debugLog });
    // track a process we started before anything else, so quit stops it
    if (conn.child) {
      if (localChild && localChild !== conn.child && localChild.exitCode === null) standalone.stop(localChild);
      localChild = conn.child;
      watchLocalChild(conn.child);
    }
    if (localConn) return localConn;   // a local switch won meanwhile
    bgLocal = { url: normalizeUrl(conn.url), token: conn.token };
    debugLog('background local harness ' + bgLocal.url);
    return bgLocal;
  } catch (e) {
    debugLog('background local harness unavailable: ' + ((e && e.message) || e));
    return null;
  }
}
// Pair the local profile with the farm the user signed in to and sync it.
let pairInFlight = null;
function pairBackground(base, key, pin) {
  if (!pairInFlight) pairInFlight = pairBackgroundOnce(base, key, pin).finally(() => { pairInFlight = null; });
  return pairInFlight;
}
async function pairBackgroundOnce(base, key, pin) {
  if (!hybridEnabled() || !base || !key) return;
  const conn = await ensureBackgroundLocal();
  if (!conn) return;
  const st = await standalone.syncStatus(conn);
  if (st && st.paired) {
    if (normalizeUrl(st.farm_url) === normalizeUrl(base)) {
      standalone.syncNow(conn).catch(() => {});
      return;
    }
    if (hostPort(st.farm_url) !== hostPort(base)) {
      debugLog('local profile is paired with ' + st.farm_url + '; not re-pairing with ' + base);
      return;
    }
    // same farm, scheme changed (its HTTPS was switched on/off): move the
    // pairing to the new URL so sync keeps working
    debugLog('farm URL changed ' + st.farm_url + ' -> ' + base + '; re-pairing');
    await standalone.call(conn, 'DELETE', '/api/standalone/sync', null, 5000);
  }
  const r = await standalone.pair(conn, { url: base, key, pin: pin || '' });
  debugLog('background pair ' + base + ': ' + (r.ok ? 'ok' : r.message));
  if (!r.ok) {
    // say it once per farm: silently not syncing looked like lost chats
    const cfg = readConfig();
    const seen = cfg.syncNoticeFor === normalizeUrl(base);
    if (!seen) {
      writeConfig(Object.assign({}, cfg, { syncNoticeFor: normalizeUrl(base) }));
      const old = /does not support sync|update it/i.test(String(r.message || ''));
      pushNotification({
        title: old ? 'This farm cannot sync yet' : 'Could not start syncing with the farm',
        message: old
          ? 'Your local chats, memory and settings stay on this computer until the farm is updated to a version with sync. Nothing is lost.'
          : 'Local work stays on this computer and syncs once the farm accepts it. ' + String(r.message || ''),
        status: 'sync',
      });
    }
  } else {
    const cfg = readConfig();
    if (cfg.syncNoticeFor) { delete cfg.syncNoticeFor; writeConfig(cfg); }
  }
}
async function currentChatId() {
  if (!farmView || farmView.webContents.isDestroyed()) return '';
  try {
    return String(await Promise.race([
      farmView.webContents.executeJavaScript("(window._asst && _asst.chatId) || ''"),
      new Promise((r) => setTimeout(() => r(''), 1500)),
    ]) || '');
  } catch (_) { return ''; }
}
async function farmReachable(base) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await farmSession.fetch(base + '/api/version', { signal: ctl.signal });
    return r.status < 500;
  } catch (_) {
    return false;
  } finally { clearTimeout(t); }
}
async function fallbackToLocal(base, why) {
  if (localConn || localStarting) return;
  debugLog('farm unreachable (' + why + '); continuing locally');
  pendingChatId = await currentChatId();
  fallbackFrom = base;
  const r = await startLocal({ persist: false, syncFirst: false });
  if (!r.ok && !r.cancelled) {
    fallbackFrom = '';
    showError('Lost the farm, and the local Harness could not start: ' + (r.message || ''));
  }
}
async function onFarmBack(base) {
  debugLog('farm reachable again: ' + base);
  const conn = localConn || bgLocal;
  if (conn) {
    standalone.syncNow(conn).then((r) => debugLog('sync after reconnect: ' + (r.ok ? 'ok' : 'HTTP ' + r.status)))
      .catch(() => {});
  }
  if (localConn && fallbackFrom) sendState({ farmBack: true });
}
async function farmTick() {
  if (farmTicking || quitting) return;
  farmTicking = true;
  try {
    const cfg = savedConfig();
    const base = normalizeUrl(cfg.url);
    if (!base || ((cfg.authMode || 'none') === 'none' && !effectiveKey(cfg))) return;
    // pin is host-scoped, so applying it in local mode (http view) is harmless
    applyCertificatePin(base, cfg.pin_sha256 || '');
    const ok = await farmReachable(base);
    if (ok) {
      farmFails = 0;
      if (farmOffline) { farmOffline = false; await onFarmBack(base); }
      return;
    }
    farmFails += 1;
    if (!farmOffline && farmFails >= 2) {
      farmOffline = true;
      if (!localConn && currentState.mode === 'connected' && hybridEnabled()) {
        await fallbackToLocal(base, 'no answer for 20s');
      }
    }
  } finally { farmTicking = false; }
}
function startFarmWatch() {
  if (farmWatchTimer) return;
  farmWatchTimer = setInterval(() => { farmTick().catch(() => {}); }, 10000);
}
// Back from a fallback (or any local session) to the saved farm: push local
// changes first so the farm has them, then reopen the same chat there.
async function backToFarm() {
  const base = fallbackFrom || normalizeUrl(savedConfig().url);
  if (!base) { showSetup('connect'); return { ok: false }; }
  pendingChatId = await currentChatId();
  const conn = localConn || bgLocal;
  if (conn) {
    sendState({ loading: true });
    await Promise.race([standalone.syncNow(conn, 15000), new Promise((r) => setTimeout(r, 15000))]);
  }
  leaveLocal();
  await connectSaved(base, readConfig());
  return { ok: true };
}
// llamafarm-companion://login and ://local come from the Harness composer's
// /login and /local (ui/static/app.js) in desktop-companion mode.
function handleModeUrl(url) {
  let u;
  try { u = new URL(String(url || '')); } catch (_) { return false; }
  if (u.protocol !== 'llamafarm-companion:') return false;
  const what = (u.hostname || u.pathname.replace(/^\/+/, '')).toLowerCase();
  if (what === 'login') { showSetup('connect'); return true; }
  if (what === 'local') { startLocal(); return true; }
  return false;
}
function showError(message) {
  stopHarness();
  removeFarmView();
  const s = setupState();
  currentState = { mode: 'error', url: s.url, local: !!localConn || readJsonFile(userPath('config.json'), {}).mode === 'local',
    message: message || 'The farm did not respond.' };
  sendState({});
}
function isLocalBase(base) {
  return !!(localConn && normalizeUrl(base) === normalizeUrl(localConn.url));
}

async function connectSaved(base, cfg) {
  // The local Harness has no user sign-in. The companion proves itself with
  // the per-launch token, always, whatever the farm login was. Never send the
  // farm's key/pin there, and never write the local URL over the farm's
  // shared sign-in. (cfg here is the FARM's saved connection.)
  if (isLocalBase(base)) {
    setAuthHeader(base, localConn.token);
    debugLog("connectSaved local " + base);
    if (!serviceActive()) await applyHarness(base, cfg.harness !== false);
    showFarm(base);
    return;
  }
  applyCertificatePin(base, cfg.pin_sha256 || "");
  let key = effectiveKey(cfg);
  if (key && (cfg.authMode || 'none') !== 'key') {
    cfg.authMode = 'key';
    cfg.key = encryptKey(key);
    writeConfig(Object.assign({}, readConfig(), { authMode: 'key', key: cfg.key }));
  }
  if ((cfg.authMode || 'none') === 'session' && !key) {
    key = await sessionKey(base);
    if (key) {
      cfg.authMode = 'key';
      cfg.key = encryptKey(key);
      writeConfig(Object.assign({}, readConfig(), { authMode: 'key', key: cfg.key }));
      debugLog("upgraded session to key");
    }
  }
  if (key) writeSharedAuth(base, key, cfg.pin_sha256 || "");
  debugLog("connectSaved " + base + " " + (cfg.authMode || "none") + " key=" + !!key + " pin=" + !!cfg.pin_sha256);
  if (!localConn && key) pairBackground(base, key, cfg.pin_sha256 || '').catch(() => {});
  if ((cfg.authMode || 'none') === 'key') {
    if (!key) { showSetup(); return; }
    setAuthHeader(base, key);
  } else {
    setAuthHeader(base, '');
  }
  if (!serviceActive()) await applyHarness(base, cfg.harness !== false);
  showFarm(base);
}

// ---------- companion terminal harness ----------
async function setCompanionCookie(base, on) {
  if (!farmSession || !base) return;
  try {
    if (on) {
      await farmSession.cookies.set({
        url: base, name: 'farm_companion', value: '1', path: '/', sameSite: 'lax',
      });
    } else {
      await farmSession.cookies.remove(base, 'farm_companion');
    }
    try { await farmSession.cookies.flushStore(); } catch (_) {}
  } catch (_) {}
}
async function harnessHeaders(base) {
  if (isLocalBase(base)) return { Authorization: 'Bearer ' + localConn.token };
  const cfg = readConfig();
  const key = effectiveKey(cfg);
  if ((cfg.authMode || 'none') === 'key' && key) {
    return { Authorization: 'Bearer ' + key };
  }
  try {
    const cookies = await farmSession.cookies.get({ url: base, name: 'farm_session' });
    if (cookies && cookies.length) {
      return { Cookie: 'farm_session=' + cookies[0].value };
    }
  } catch (_) {}
  return {};
}
async function ensurePluginDeps(pd, p) {
  const pkgPath = path.join(pd, 'package.json');
  let pkg = null;
  try { pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')); } catch (_) {}
  if (!pkg) return;
  const deps = Object.assign({}, pkg.dependencies || {}, pkg.optionalDependencies || {});
  if (!p.npm_install && !Object.keys(deps).length) return;
  const clean = Object.assign({}, pkg);
  for (const key of ["devDependencies", "peerDependencies", "scripts",
    "workspaces", "packageManager"]) delete clean[key];
  const shimmed = new Set(["@opencode-ai/sdk", "@opencode-ai/plugin",
    "@opencode/plugin"]);
  for (const group of ["dependencies", "optionalDependencies"]) {
    if (!clean[group]) continue;
    clean[group] = Object.fromEntries(Object.entries(clean[group])
      .filter(([name, v]) => !shimmed.has(name) &&
        !String(v).startsWith("workspace:")));
  }
  try { fs.writeFileSync(pkgPath, JSON.stringify(clean, null, 2)); } catch (_) {}
  const marker = path.join(pd, '.farm-npm-installed');
  const want = String(p.version || p.package || '') + ':' + String(pkg.version || '');
  let have = '';
  try { have = fs.readFileSync(marker, 'utf8').trim(); } catch (_) {}
  const installDeps = Object.assign({}, clean.dependencies || {},
    clean.optionalDependencies || {});
  const missing = Object.keys(installDeps).filter((name) => {
    const depPath = path.join(pd, 'node_modules', ...String(name).split('/'));
    return !fs.existsSync(depPath);
  });
  if (have === want && !missing.length &&
      fs.existsSync(path.join(pd, 'node_modules'))) return;
  const st = await nodeRuntime.status(app.getPath('userData'));
  if (!st.npm) throw new Error('Node.js/npm is not installed; use Install Node.js');
  await execFileAsync(st.npm, ['install', '--omit=dev', '--ignore-scripts',
    '--no-audit', '--no-fund'], {
    cwd: pd, timeout: 240000, maxBuffer: 8 * 1024 * 1024,
    windowsHide: true, shell: process.platform === 'win32',
  });
  fs.writeFileSync(marker, want);
}

async function syncFarmPlugins(base) {
  const b = normalizeUrl(base || readConfig().url);
  if (!b) return;
  try {
    const headers = Object.assign({ 'Content-Type': 'application/json' },
      await harnessHeaders(b));
    const r = await farmSession.fetch(b + '/api/addons/plugins/bundle',
      { headers, cache: 'no-store' });
    if (!r.ok) return;
    const data = await r.json();
    const dir = FARM_PLUGIN_DIR();
    fs.mkdirSync(dir, { recursive: true });
    const live = new Set();
    for (const p of (data.plugins || [])) {
      const pid = String(p.id || '').replace(/[^A-Za-z0-9._-]+/g, '-');
      if (!pid) continue;
      live.add(pid);
      const pd = path.join(dir, pid);
      fs.mkdirSync(pd, { recursive: true });
      fs.writeFileSync(path.join(pd, 'plugin.json'), JSON.stringify({
        id: pid, name: p.name || pid, version: p.version || '',
        enabled: p.enabled !== false, timeout_ms: p.timeout_ms || 60000,
        format: p.format || 'farm', main: p.main || 'index.js',
      }, null, 2));
      if (Array.isArray(p.files) && p.files.length) {
        for (const f of p.files) {
          const rel = String(f.path || '').replace(/\\/g, '/');
          if (!rel || rel.startsWith('/') || rel.split('/').includes('..')) continue;
          const dst = path.join(pd, rel);
          if (!dst.startsWith(pd + path.sep)) continue;
          fs.mkdirSync(path.dirname(dst), { recursive: true });
          fs.writeFileSync(dst, Buffer.from(String(f.data || ''), 'base64'));
        }
      } else {
        fs.writeFileSync(path.join(pd, 'index.js'), String(p.code || ''));
      }
      if (p.format === 'opencode' && p.type && !fs.existsSync(path.join(pd, 'package.json'))) {
        fs.writeFileSync(path.join(pd, 'package.json'), JSON.stringify({
          name: pid, type: p.type, main: p.main || 'index.js',
          keywords: ['opencode-plugin'],
        }, null, 2));
      }
      try {
        await ensurePluginDeps(pd, p);
      } catch (e) {
        console.error('[plugin] npm install failed for ' + pid + ':', e.message);
      }
    }
    for (const name of fs.readdirSync(dir)) {
      if (!live.has(name)) {
        try { fs.rmSync(path.join(dir, name), { recursive: true, force: true }); } catch (_) {}
      }
    }
    pluginHost = await plugins.load(dir, readConfig().plugins_disabled || [],
      { notify: pluginNotify });
  } catch (e) {
    console.error('[plugin] farm sync failed:', e.message);
  }
}

function sendHarnessDisconnect(base) {
  const b = normalizeUrl(base || readConfig().url);
  if (!b) return Promise.resolve();
  const ident = harnessIdentity();
  return harnessHeaders(b).then((headers) => farmSession.fetch(
    b + '/api/assistant/companion/harness/disconnect', {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
      body: JSON.stringify({ id: ident.id }),
      keepalive: true,
    })).catch(() => {});
}

function stopHarness(baseOverride) {
  harnessRunning = false;
  harnessToken++;
  if (harnessSocket) {
    try { harnessSocket.close(); } catch (_) {}
    harnessSocket = null;
  }
  for (const [key, session] of acpSessions) {
    acpSessions.delete(key);
    try { session.bridge.stop(); } catch (_) {}
  }
  const base = normalizeUrl(baseOverride || readConfig().url);
  if (base) {
    sendHarnessDisconnect(base);
    setCompanionCookie(base, false);
  }
}
async function runFsJob(job) {
  const op = String(job.op || '');
  let root = job.workspace || readConfig().workspace || '';
  if (root && !path.isAbsolute(root)) root = path.resolve(os.homedir(), root);
  const pluginOnly = op === 'plugin_catalog' || op === 'plugin_transform' ||
    op === 'set_workspace';
  const artifactOps = new Set(['artifacts_list', 'read_many', 'delete_path',
    'delete_paths', 'read']);
  if (!root && artifactOps.has(op)) root = os.homedir();
  if (!root && !pluginOnly) throw new Error('desktop workspace is not configured');
  if (root && !fs.existsSync(root)) throw new Error('workspace does not exist: ' + root);
  const a = job.args || {};
  const snapRoot = path.join(app.getPath('userData'), 'snapshots');
  const changeOps = new Set(['write', 'edit', 'patch', 'worktree_create',
    'worktree_remove']);
  if (changeOps.has(op) && pluginHost) {
    const h = await pluginHost.runHook('beforeChange', {
      op, args: a, workspace: root,
    });
    if (h && h.allow === false) throw new Error(h.reason || 'blocked by plugin');
  }
  let snapshot = null;
  if (op === 'write' || op === 'edit') {
    if (a.path) snapshot = snapshots.snapshot(root, [a.path], snapRoot);
  } else if (op === 'patch') {
    const paths = workfs.pathsInPatch(a.patch);
    if (paths.length) snapshot = snapshots.snapshot(root, paths, snapRoot);
  }
  const withSnap = (data) => Object.assign({}, data || {}, snapshot ? { snapshot } : {});
  let result;
  switch (op) {
    case 'read': result = workfs.readFile(root, a.path, a.max_bytes); break;
    case 'list_dir': result = workfs.listDir(root, a.path || '', a.limit); break;
    case 'glob': result = workfs.globFiles(root, a.pattern, a.limit); break;
    case 'grep': result = workfs.grepFiles(root, a.pattern, a); break;
    case 'code_outline': result = workfs.codeOutline(root, a.path, a.limit); break;
    case 'code_symbols': result = workfs.codeSymbols(root, a.query || a.pattern, a.limit); break;
    case 'code_references': result = workfs.codeReferences(root, a.symbol, a); break;
    case 'lsp_symbols':
    case 'lsp_workspace_symbols':
    case 'lsp_definition':
    case 'lsp_references':
    case 'lsp_hover':
    case 'lsp_diagnostics':
      try {
        result = await lspManager.call(op, root, a);
      } catch (e) {
        const msg = String(e && e.message || e);
        const m = /LSP ([^ ]+) exited|spawn ([^ ]+) ENOENT/.exec(msg);
        const cmd = m ? (m[1] || m[2]) : '';
        throw new Error(cmd ? msg + ' — install: ' + installHint(cmd) : msg);
      }
      break;
    case 'write': result = withSnap(workfs.writeFile(root, a.path, a.content, a)); break;
    case 'edit': result = withSnap(workfs.editFile(root, a.path, a.old_text, a.new_text, !!a.replace_all)); break;
    case 'patch': result = withSnap(workfs.applyPatch(root, a.patch)); break;
    case 'snapshot_list': result = snapshots.list(root, snapRoot, a.limit); break;
    case 'snapshot_restore': result = snapshots.restore(root, a.id, snapRoot, a.paths); break;
    case 'project_context': result = workfs.projectContext(root, a); break;
    case 'set_workspace': {
      const raw = String(a.path || '').trim();
      const base = os.homedir();
      const next = raw
        ? (path.isAbsolute(raw) ? raw : path.resolve(base, raw))
        : os.homedir();
      if (!fs.existsSync(next)) throw new Error('workspace does not exist: ' + next);
      const cfg = readConfig();
      writeConfig({ ...cfg, workspace: next });
      await lspManager.stopAll();
      artifactsCache = { root: null, ts: 0, data: null };
      result = { workspace: next };
      break;
    }
    case 'artifacts_list': {
      const fresh = artifactsCache.root === root &&
        Date.now() - artifactsCache.ts < 5000;
      if (fresh) result = artifactsCache.data;
      else {
        result = workfs.listArtifacts(root, a.limit);
        artifactsCache = { root, ts: Date.now(), data: result };
      }
      break;
    }
    case 'read_many': {
      const paths = Array.isArray(a.paths) ? a.paths.slice(0, 200) : [];
      const files = [];
      let total = 0;
      for (const p of paths) {
        try {
          const f = workfs.readFile(root, p, 8 * 1024 * 1024);
          const buf = f.encoding === 'base64'
            ? Buffer.from(String(f.content || ''), 'base64')
            : Buffer.from(String(f.content || ''), 'utf8');
          total += buf.length;
          if (total > 40 * 1024 * 1024) break;
          files.push({ path: p, data: buf.toString('base64') });
        } catch (_) {}
      }
      result = { files };
      break;
    }
    case 'delete_path':
      artifactsCache = { root: null, ts: 0, data: null };
      result = workfs.deletePath(root, a.path);
      break;
    case 'delete_paths': {
      const paths = Array.isArray(a.paths) ? a.paths : [];
      const deleted = [];
      const errors = [];
      for (const p of paths) {
        try { deleted.push(workfs.deletePath(root, p).deleted); }
        catch (e) { errors.push({ path: p, error: e.message }); }
      }
      artifactsCache = { root: null, ts: 0, data: null };
      result = { deleted, errors };
      break;
    }
    case 'vcs_status': result = await vcs.status(root); break;
    case 'vcs_diff': result = await vcs.diff(root, a); break;
    case 'vcs_branch_list': result = await vcs.branches(root); break;
    case 'worktree_list': result = await vcs.worktreeList(root); break;
    case 'worktree_create': result = await vcs.worktreeCreate(root, a); break;
    case 'worktree_remove': result = await vcs.worktreeRemove(root, a); break;
    case 'plugin_catalog': result = pluginHost ? pluginHost.catalog() : { tools: [], commands: [], agents: [] }; break;
    case 'plugin_transform':
      if (!pluginHost) result = Object.assign({ allow: true }, a.payload || {});
      else result = await pluginHost.runTransform(a.stage, a.payload || {});
      break;
    case 'plugin_tool':
      if (!pluginHost) throw new Error('plugin host is not loaded');
      result = await pluginHost.runTool(a.plugin, a.tool, a.args || {}, {
        workspace: root,
      });
      break;
    default: throw new Error('unknown fs op: ' + op);
  }
  if (changeOps.has(op) && pluginHost) {
    await pluginHost.runHook('afterChange', {
      op, args: a, workspace: root, result,
    });
  }
  return result;
}

function notifyJob(job, exitCode, output) {
  try {
    if (!win || win.isDestroyed() || win.isFocused()) return;
    if (!Notification.isSupported()) return;
    const label = job.kind === 'fs'
      ? ('file ' + (job.op || '')) : ('command');
    const body = String(output || (exitCode ? '[failed]' : 'done')).slice(0, 140);
    new Notification({
      title: 'Companion ' + label + (exitCode ? ' failed' : ' finished'),
      body,
    }).show();
  } catch (_) {}
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms) || 0)));
}

// Reject if a promise does not settle in time, so one stuck FS/plugin call
// can never wedge the serial harness job chain.
function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error((label || 'operation') + ' timed out')),
      Math.max(1, Number(ms) || 1));
    Promise.resolve(promise).then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); });
  });
}

function harnessVersion() {
  try { return String(app.getVersion() || ''); } catch (_) { return ''; }
}

// Passive ACP agent detection: no login, session, MCP, or credential read.
async function detectBackendsCached(maxAgeMs = 300000) {
  if (Date.now() - acpBackendsCache.ts < Math.max(0, Number(maxAgeMs) || 0)) {
    return acpBackendsCache.data;
  }
  try {
    const list = await acp.detectBackends();
    acpBackendsCache = { ts: Date.now(), data: Array.isArray(list) ? list : [] };
  } catch (_) {
    acpBackendsCache = { ts: Date.now(), data: [] };
  }
  return acpBackendsCache.data;
}

// The farm multiplexes ACP sessions by a `session_key` it sends with each
// backend job. Every ACP frame is forwarded as job_event under the job that
// most recently addressed that session; the farm remains the ACP client and
// owns id correlation.
function acpSessionKey(job) {
  const a = (job && job.args) || {};
  return String((job && (job.session_key || job.sessionKey)) ||
    a.session_key || a.sessionKey || '');
}

function acpSessionId(job) {
  const a = (job && job.args) || {};
  return String(a.sessionId || a.session_id || a.acp_session_id || '');
}

function sendHarnessEvent(base, id, event, eventFn) {
  if (typeof eventFn === 'function') {
    try { eventFn(id, event); } catch (_) {}
    return;
  }
  try {
    if (harnessSocket && harnessSocket.readyState === WebSocket.OPEN) {
      harnessSocket.send(JSON.stringify({
        type: 'job_event', id, event,
      }));
    }
  } catch (_) {}
}

function acpSessionEmitter(session, eventFn) {
  if (typeof eventFn === 'function') {
    session.emit = (id, event) => sendHarnessEvent(null, id, event, eventFn);
    session.collect = false;
    return;
  }
  session.collect = true;
  session.emit = (id, event) => {
    session.events.push({ id, event });
    if (session.events.length > 500) session.events.shift();
  };
}

function farmMcpServers(base, cfg) {
  if (isLocalBase(base)) {
    return [{
      type: 'http', name: 'farm', url: normalizeUrl(localConn.url).replace(/\/+$/, '') + '/mcp',
      headers: [{ name: 'Authorization', value: 'Bearer ' + localConn.token }],
    }];
  }
  const key = effectiveKey(cfg || readConfig());
  if (!key) return [];
  let url = '';
  try {
    const override = String((cfg || readConfig()).mcpUrl || '').trim();
    if (override) {
      url = override;
    } else {
      const u = new URL(normalizeUrl(base));
      u.protocol = 'http:';
      // The plain addon surface (no TLS/CA) exposes /mcp for external agents.
      u.port = (u.port === '8199' || !u.port) ? '8198' : u.port;
      url = u.origin.replace(/\/+$/, '') + '/mcp';
    }
  } catch (_) { return []; }
  return [{
    type: 'http', name: 'farm', url,
    headers: [{ name: 'Authorization', value: 'Bearer ' + key }],
  }];
}

async function runBackendJob(base, job, reply, eventFn) {
  const kind = String(job.kind || '');
  const a = job.args || {};
  const key = acpSessionKey(job);
  let session = key ? acpSessions.get(key) : null;
  if (session) {
    session.lastJobId = job.id;
    acpSessionEmitter(session, eventFn);
  }

  if (kind === 'backend_probe') {
    const backends = await acp.detectBackends();
    acpBackendsCache = { ts: Date.now(), data: backends };
    return reply(job, 0, '[acp probe] ' + backends.length + ' backend(s)',
      { backends });
  }

  if (kind === 'backend_session_new') {
    if (!key) throw new Error('session_key is required');
    if (session) {
      acpSessions.delete(key);
      try { await session.bridge.stop(); } catch (_) {}
      session = null;
    }
    const definition = String(a.definition || job.definition || '');
    const detected = await detectBackendsCached(0);
    const found = detected.find((b) => b.definition === definition);
    const command = a.command ? String(a.command) : (found && found.command);
    const args = Array.isArray(a.args) ? a.args.map(String)
      : (found && Array.isArray(found.args) ? found.args.slice() : []);
    if (!command) throw new Error('backend_unavailable: ' +
      (definition || 'unknown'));
    const cwd = a.cwd && fs.existsSync(a.cwd) ? a.cwd
      : (job.cwd && fs.existsSync(job.cwd) ? job.cwd
        : effectiveWorkspace(readConfig().workspace, os.homedir()));
    const next = {
      key,
      definition,
      command,
      args,
      cwd,
      bridge: null,
      pending: new Map(),
      events: [],
      lastJobId: job.id,
      emit: null,
      collect: false,
    };
    const bridge = new acp.AcpBridge({
      definition,
      command,
      args,
      cwd,
      env: a.env && typeof a.env === 'object' ? a.env : {},
      onFrame: (frame) => {
        const live = acpSessions.get(key);
        if (!live) return;
        const jobId = live.lastJobId || job.id;
        try { live.emit(jobId, frame); } catch (_) {}
        if (frame && frame.id !== undefined && frame.id !== null) {
          const waiter = live.pending.get(frame.id);
          if (waiter) {
            live.pending.delete(frame.id);
            if (frame.error) {
              waiter.reject(new Error(String(
                (frame.error && frame.error.message) || 'ACP request failed')));
            } else {
              waiter.resolve(frame);
            }
          }
        }
      },
      onExit: (info) => {
        const live = acpSessions.get(key);
        if (!live) return;
        acpSessions.delete(key);
        for (const waiter of live.pending.values()) {
          waiter.reject(new Error('backend exited (' +
            String(info && info.code) + ')'));
        }
        live.pending.clear();
        if (live.lastJobId) {
          try {
            live.emit(live.lastJobId, {
              type: 'acp_exit',
              code: info && info.code,
              signal: info && info.signal,
            });
          } catch (_) {}
        }
      },
    });
    next.bridge = bridge;
    acpSessions.set(key, next);
    acpSessionEmitter(next, eventFn);
    try {
      await bridge.start();
      let mcpServers = Array.isArray(a.mcpServers) ? a.mcpServers.slice()
        : (Array.isArray(a.mcp_servers) ? a.mcp_servers.slice() : []);
      // Pass the Farm Addons MCP endpoint through so Claude gets the same
      // aggregated MCP tools the Harness has. Opt out with mcp_farm:false.
      if (a.mcp_farm !== false && a.mcpFarm !== false) {
        mcpServers = farmMcpServers(base, readConfig()).concat(mcpServers);
      }
      const result = await bridge.newSession({ cwd, mcpServers });
      const sessionId = String((result && (result.sessionId
        || result.session_id || result.id)) || '');
      if (!sessionId) throw new Error('session/new returned no session id');
      next.sessionId = sessionId;
      const data = {
        session_key: key, definition, command, args, session_id: sessionId,
      };
      if (next.collect && next.events.length) {
        data.events = next.events.splice(0, next.events.length);
      }
      return reply(job, 0, '[acp session new]', data);
    } catch (e) {
      acpSessions.delete(key);
      try { await bridge.stop(); } catch (_) {}
      throw e;
    }
  }

  if (kind === 'backend_session_attach') {
    if (!session || !session.sessionId) {
      throw new Error('unknown backend session');
    }
    return reply(job, 0, '[acp session attach]',
      { session_key: key, session_id: session.sessionId });
  }

  if (!session) {
    throw new Error('unknown backend session: ' + (key || '(no session_key)'));
  }

  if (kind === 'backend_prompt') {
    const sessionId = acpSessionId(job);
    if (!sessionId) throw new Error('sessionId is required');
    // Register the next id before the frame is written so an extremely fast
    // response cannot race the waiter.
    const requestId = session.bridge._nextId();
    const response = new Promise((resolve, reject) => {
      session.pending.set(requestId, { resolve, reject });
    });
    try {
      const permMode = a.permission_mode || a.permissionMode;
      if (permMode) {
        try {
          await session.bridge.setMode({ sessionId, modeId: String(permMode) });
        } catch (_) {}
      }
      if (a.harness_model || a.harnessModel) {
        const wantModel = String(a.harness_model || a.harnessModel);
        try {
          await session.bridge.setConfigOption({
            sessionId, configId: "model", value: wantModel,
          });
        } catch (_) {
          try {
            await session.bridge.setModel({ sessionId, modelId: wantModel });
          } catch (_) {}
        }
      }
      await session.bridge.prompt({
        sessionId,
        id: requestId,
        text: a.text != null ? a.text : a.prompt,
        idempotencyKey: a.idempotencyKey || a.idempotency_key,
      });
    } catch (e) {
      session.pending.delete(requestId);
      throw e;
    }
    // Leave headroom under runHarnessJob's hard timeout.
    const holdMs = Math.min(30 * 60 * 1000,
      Math.max(1000, (Number(job.timeout) || 60) * 1000 - 1500));
    let timer = null;
    const frame = await new Promise((resolve, reject) => {
      timer = setTimeout(() => {
        session.pending.delete(requestId);
        reject(new Error('ACP prompt timed out'));
      }, holdMs);
      response.then(resolve, reject);
    }).finally(() => { if (timer) clearTimeout(timer); });
    const data = {
      session_id: sessionId,
      request_id: requestId,
      response: frame && frame.result,
    };
    if (session.collect && session.events.length) {
      data.events = session.events.splice(0, session.events.length);
    }
    return reply(job, 0, '[acp prompt ok]', data);
  }

  if (kind === 'backend_cancel') {
    const sessionId = acpSessionId(job);
    if (!sessionId) throw new Error('sessionId is required');
    await session.bridge.cancel({ sessionId });
    return reply(job, 0, '[acp cancel]', { session_id: sessionId });
  }

  if (kind === 'backend_permission_response') {
    const requestId = a.requestId !== undefined ? a.requestId : a.request_id;
    const optionId = a.optionId !== undefined ? a.optionId : a.option_id;
    await session.bridge.respondPermission({ requestId, optionId });
    return reply(job, 0, '[acp permission]', {
      request_id: requestId, option_id: optionId,
    });
  }

  if (kind === 'backend_session_close') {
    acpSessions.delete(key);
    await session.bridge.stop();
    const data = { session_key: key };
    if (session.collect && session.events.length) {
      data.events = session.events.splice(0, session.events.length);
    }
    return reply(job, 0, '[acp session closed]', data);
  }

  throw new Error('unknown backend job kind: ' + kind);
}

async function sendHarnessResult(base, job, exitCode, output, data) {
  try {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, await harnessHeaders(base));
    await farmSession.fetch(base + '/api/assistant/companion/harness/result', {
      method: 'POST', headers,
      body: JSON.stringify({ id: job.id, exit_code: exitCode, output, data }),
    });
  } catch (_) {}
}

// HTTP fallback for results: used when the WS is down or the send fails, so a
// finished job is never lost just because the socket was reconnecting.
async function sendHarnessResultWithRetry(base, job, exitCode, output, data,
                                          attempts = 3) {
  for (let i = 0; i < attempts; i++) {
    try {
      const headers = Object.assign({ 'Content-Type': 'application/json' },
        await harnessHeaders(base));
      const r = await farmSession.fetch(
        base + '/api/assistant/companion/harness/result', {
          method: 'POST', headers,
          body: JSON.stringify({ id: job.id, exit_code: exitCode, output, data }),
        });
      // 404 means the farm already expired the job; retrying can't help.
      if (!r || r.ok || r.status === 404) return true;
    } catch (_) {}
    if (i < attempts - 1) await sleep(400 * (i + 1) + Math.random() * 300);
  }
  return false;
}

function pluginNotify(toast) {
  try {
    if (!Notification.isSupported()) return;
    new Notification({
      title: String((toast || {}).title || "Companion plugin"),
      body: String((toast || {}).message || "").slice(0, 300),
    }).show();
  } catch (_) {}
}

async function emitPluginEvent(event) {
  if (!pluginHost) return;
  try {
    await withTimeout(pluginHost.emitEvent(event), 3000, 'plugin event');
  } catch (_) {}
}

// Hard per-job watchdog: even if an FS/plugin call never settles, reply once
// with a timeout and let the serial chain continue instead of wedging.
async function runHarnessJob(base, job, sendFn = null, eventFn = null) {
  const reply = sendFn || ((j, code, out, data) =>
    sendHarnessResultWithRetry(base, j, code, out, data));
  const timeoutMs = Math.min(120, Math.max(1, Number(job && job.timeout) || 60)) * 1000;
  const hardMs = timeoutMs + 15000;
  let done = false;
  let timer = null;
  const finish = async (j, code, out, data) => {
    if (done) return;
    done = true;
    if (timer) { clearTimeout(timer); timer = null; }
    try { await reply(j, code, out, data); } catch (_) {}
  };
  timer = setTimeout(() => {
    finish(job, 124, '[timeout] harness job exceeded ' + hardMs + 'ms',
      { error: 'timeout', timed_out: true });
  }, hardMs);
  try {
    await _runHarnessJobInner(base, job, finish, eventFn);
  } catch (e) {
    await finish(job, 1, '[error] ' + ((e && e.message) || e),
      { error: String((e && e.message) || e) });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const terminalJobs = new Map();

function _jobLogTail(rec, maxBytes = 20000) {
  try {
    const st = fs.statSync(rec.logPath);
    const start = Math.max(0, st.size - maxBytes);
    const buf = Buffer.alloc(st.size - start);
    const fd = fs.openSync(rec.logPath, 'r');
    try { fs.readSync(fd, buf, 0, buf.length, start); } finally { fs.closeSync(fd); }
    return buf.toString('utf8');
  } catch (_) { return ''; }
}

async function runTerminalJob(job, reply) {
  const kind = String(job.kind || '');
  if (kind === 'terminal_start') {
    const id = 'tjob_' + crypto.randomUUID().replace(/-/g, '').slice(0, 10);
    const shell = terminal.shellSpec();
    const args = shell.args.concat([shell.wrap(String(job.command || ''))]);
    const cwd = (job.cwd && fs.existsSync(job.cwd)) ? job.cwd : os.homedir();
    const dir = path.join(app.getPath('userData'), 'terminal-jobs');
    fs.mkdirSync(dir, { recursive: true });
    const logPath = path.join(dir, id + '.log');
    const out = fs.createWriteStream(logPath, { flags: 'a' });
    let proc;
    try {
      proc = spawn(shell.file, args, {
        cwd, windowsHide: true, detached: process.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      return reply(job, 1, '[error] ' + e.message, { error: e.message });
    }
    const rec = {
      id, proc, logPath, done: false, exitCode: null, started: Date.now(),
      command: String(job.command || ''), cwd,
    };
    terminalJobs.set(id, rec);
    proc.stdout.pipe(out, { end: false });
    proc.stderr.pipe(out, { end: false });
    proc.on('error', (e) => {
      rec.done = true; rec.exitCode = 1;
      try { out.write('\n[spawn error] ' + e.message); } catch (_) {}
      try { out.end(); } catch (_) {}
    });
    proc.on('exit', (code) => {
      rec.done = true; rec.exitCode = (code === null ? 1 : code);
      try { out.end(); } catch (_) {}
    });
    return reply(job, 0, id, { id, pid: proc.pid, log: logPath, cwd,
                               started: rec.started });
  }
  if (kind === 'terminal_status') {
    const rec = terminalJobs.get(String(job.id || ''));
    if (!rec) {
      return reply(job, 1, '[error] unknown terminal job',
                   { error: 'unknown terminal job' });
    }
    const tail = _jobLogTail(rec);
    return reply(job, 0, tail, { id: rec.id, running: !rec.done,
                                 exit_code: rec.exitCode, output: tail,
                                 command: rec.command, cwd: rec.cwd });
  }
  if (kind === 'terminal_kill') {
    const rec = terminalJobs.get(String(job.id || ''));
    if (rec && !rec.done && rec.proc) {
      try {
        if (process.platform === 'win32') {
          spawn('taskkill', ['/pid', String(rec.proc.pid), '/T', '/F']);
        } else {
          process.kill(-rec.proc.pid, 'SIGTERM');
        }
      } catch (_) {}
    }
    return reply(job, 0, 'killed', { id: rec ? rec.id : '' });
  }
  if (kind === 'terminal_list') {
    const rows = [...terminalJobs.values()].map((r) => ({
      id: r.id, running: !r.done, exit_code: r.exitCode,
      command: r.command, cwd: r.cwd, started: r.started,
    }));
    return reply(job, 0, JSON.stringify(rows), { jobs: rows });
  }
  return reply(job, 1, '[error] unknown terminal job kind',
               { error: 'unknown terminal job kind' });
}

async function _runHarnessJobInner(base, job, sendFn = null, eventFn = null) {
  const reply = sendFn || ((j, code, out, data) =>
    sendHarnessResult(base, j, code, out, data));
  if (job && String(job.kind || '').startsWith('backend_')) {
    return runBackendJob(base, job, reply, eventFn);
  }
  if (job && ['terminal_start', 'terminal_status', 'terminal_kill',
              'terminal_list'].includes(String(job.kind || ''))) {
    return runTerminalJob(job, reply);
  }
  const toolName = job && job.kind === 'fs'
    ? String(job.op || 'fs') : 'terminal';
  const eventBase = {
    sessionID: String((job && job.session_id) || 'farm'),
    callID: String((job && job.id) || ''),
    tool: toolName,
    args: (job && job.args) || (job && job.command
      ? { command: job.command } : {}),
  };
  await emitPluginEvent({ type: 'tool.execute.before', properties: eventBase });
  if (pluginHost) {
    try {
      await pluginHost.runToolHook('before',
        { tool: toolName, sessionID: eventBase.sessionID, callID: eventBase.callID },
        { args: eventBase.args });
    } catch (_) {}
  }
  let exitCode = 0;
  let output = '';
  let data = null;
  if (job && job.kind === 'fs') {
    try {
      const fsMs = Math.min(60, Math.max(2, Number(job.timeout) || 8)) * 1000;
      data = await withTimeout(runFsJob(job), fsMs, 'fs job');
      output = `[fs ${job.op} ok]`;
    } catch (e) {
      exitCode = 1;
      data = { error: (e && e.message) || String(e) };
      output = '[error] ' + data.error;
    }
    await emitPluginEvent({ type: 'tool.execute.after',
      properties: Object.assign({}, eventBase, { exitCode, output: String(output).slice(0, 2000) }) });
    if (pluginHost) {
      try {
        await pluginHost.runToolHook('after',
          { tool: toolName, sessionID: eventBase.sessionID, callID: eventBase.callID },
          { args: eventBase.args, output: String(output).slice(0, 2000) });
      } catch (_) {}
    }
    if (job.op === 'worktree_create' && exitCode === 0) {
      await emitPluginEvent({ type: 'worktree.created',
        properties: { path: (data || {}).path || '' } });
    } else if (job.op === 'worktree_remove' && exitCode === 0) {
      await emitPluginEvent({ type: 'worktree.removed',
        properties: { path: (job.args || {}).path || '' } });
    }
    await reply(job, exitCode, output, data);
    if (job.kind === 'fs' && ['write', 'edit', 'patch', 'plugin_tool'].includes(job.op)) {
      notifyJob(job, exitCode, output);
    }
    return;
  }
  const shell = terminal.shellSpec();
  const args = shell.args.concat([shell.wrap(String(job.command || ''))]);
  const cwd = (job.cwd && fs.existsSync(job.cwd)) ? job.cwd : os.homedir();
  const timeout = Math.min(120, Math.max(1, Number(job.timeout) || 60)) * 1000;
  if (pluginHost) {
    const h = await pluginHost.runHook('beforeCommand', {
      command: String(job.command || ''), cwd,
    });
    if (h && h.allow === false) {
      exitCode = 1; output = '[blocked by plugin] ' + (h.reason || '');
      await emitPluginEvent({ type: 'tool.execute.after',
        properties: Object.assign({}, eventBase, { exitCode, output }) });
      return reply(job, exitCode, output, data);
    }
  }
  try {
    const r = await execFileAsync(shell.file, args, {
      cwd, timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true,
    });
    output = String(r.stdout || '');
    if (r.stderr) output += '\n' + String(r.stderr);
  } catch (e) {
    exitCode = typeof e.code === 'number' ? e.code : 1;
    output = String(e.stdout || '') + String(e.stderr || '');
    if (e.killed) output += '\n[timeout]';
  }
  output = output.slice(0, 20000);
  if (pluginHost) {
    await pluginHost.runHook('afterCommand', {
      command: String(job.command || ''), cwd, exitCode, output,
    });
  }
  await emitPluginEvent({ type: 'tool.execute.after',
    properties: Object.assign({}, eventBase, { exitCode,
      output: String(output).slice(0, 2000) }) });
  if (pluginHost) {
    try {
      await pluginHost.runToolHook('after',
        { tool: toolName, sessionID: eventBase.sessionID, callID: eventBase.callID },
        { args: eventBase.args, output: String(output).slice(0, 2000) });
    } catch (_) {}
  }
  await reply(job, exitCode, output, data);
  notifyJob(job, exitCode, output);
}
function harnessWsUrl(base, ident, workspace, backends) {
  const wsBase = base.replace(/^http/i, 'ws');
  const q = new URLSearchParams({
    harness_id: ident.id,
    harness_name: ident.name,
  });
  if (workspace) q.set('workspace', workspace);
  q.set('platform', process.platform);
  q.set('arch', process.arch);
  const version = harnessVersion();
  if (version) q.set('version', version);
  // Backends travel as URL-encoded JSON on the existing WS query string, the
  // least invasive option because the farm already reads query params here.
  if (Array.isArray(backends) && backends.length) {
    try { q.set('backends', JSON.stringify(backends)); } catch (_) {}
  }
  return wsBase + '/api/assistant/companion/harness/ws?' + q.toString();
}

async function runHarnessWs(base, token) {
  const ident = harnessIdentity();
  const workspace = effectiveWorkspace(readConfig().workspace, os.homedir());
  const backends = await detectBackendsCached();
  const headers = await harnessHeaders(base);
  return new Promise((resolve) => {
    let settled = false;
    let opened = false;
    let chain = Promise.resolve();
    let lastMessage = Date.now();
    let watchdog = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (watchdog) { clearInterval(watchdog); watchdog = null; }
      if (harnessSocket === ws) harnessSocket = null;
      resolve(opened);
    };
    let ws;
    try {
      ws = new WebSocket(harnessWsUrl(base, ident, workspace, backends),
        Object.assign({ headers }, pinTlsOptions(base)));
      harnessSocket = ws;
    } catch (_) { finish(); return; }
    const send = (obj) => {
      try {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
      } catch (_) {}
    };
    ws.on('open', () => {
      debugLog("harness ws open");
      opened = true;
      lastMessage = Date.now();
      watchdog = setInterval(() => {
        if (!harnessRunning || token !== harnessToken) {
          try { ws.terminate(); } catch (_) {}
          return;
        }
        if (Date.now() - lastMessage > 45000) {
          debugLog("harness ws watchdog reconnect");
          try { ws.terminate(); } catch (_) {}
        }
      }, 15000);
      if (!harnessRunning || token !== harnessToken) { try { ws.close(); } catch (_) {} }
    });
    ws.on('message', (raw) => {
      lastMessage = Date.now();
      let msg;
      try { msg = JSON.parse(String(raw)); } catch (_) { return; }
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'ping') { send({ type: 'ping' }); return; }
      if (msg.type === 'event' && msg.event) {
        if (msg.event.type === 'notification' && msg.event.notification) {
          pushNotification(msg.event.notification);
        } else if (pluginHost) {
          pluginHost.emitEvent(msg.event).catch(() => {});
        }
        return;
      }
      if (msg.type === 'notification' && msg.notification) {
        pushNotification(msg.notification);
        return;
      }
      if (msg.type === 'job' && msg.job && msg.job.id) {
        chain = chain.then(() => runHarnessJob(base, msg.job,
          async (j, code, out, data) => {
            const payload = {
              type: 'result', id: j.id, exit_code: code, output: out, data,
            };
            let sent = false;
            try {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify(payload));
                sent = true;
              }
            } catch (_) {}
            // The socket may be reconnecting; never drop a finished result.
            if (!sent) await sendHarnessResultWithRetry(base, j, code, out, data);
          }, (id, event) => {
            try {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'job_event', id, event }));
              }
            } catch (_) {}
          })).catch(() => {});
      }
    });
    ws.on('close', (code, reason) => { debugLog("harness ws close " + code + " " + String(reason || "")); finish(); });
    ws.on('error', (e) => { debugLog("harness ws error " + (e && e.message || e)); try { ws.terminate(); } catch (_) {} finish(); });
  });
}

async function runHarnessHttpLoop(base, token) {
  let lastPluginSync = Date.now();
  while (harnessRunning && token === harnessToken) {
    try {
      if (Date.now() - lastPluginSync > 60000) {
        lastPluginSync = Date.now();
        syncFarmPlugins(base);
      }
      const headers = Object.assign({ 'Content-Type': 'application/json' },
        await harnessHeaders(base));
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 32000);
      const workspace = effectiveWorkspace(readConfig().workspace, os.homedir());
      const ident = harnessIdentity();
      const backends = await detectBackendsCached();
      const pollUrl = base + '/api/assistant/companion/harness/poll?timeout=20'
        + (workspace ? '&workspace=' + encodeURIComponent(workspace) : '')
        + '&harness_id=' + encodeURIComponent(ident.id)
        + '&harness_name=' + encodeURIComponent(ident.name)
        + '&platform_name=' + encodeURIComponent(process.platform)
        + '&arch=' + encodeURIComponent(process.arch)
        + (harnessVersion()
          ? '&version=' + encodeURIComponent(harnessVersion()) : '')
        + (backends.length
          ? '&backends=' + encodeURIComponent(JSON.stringify(backends)) : '');
      const r = await farmSession.fetch(pollUrl, {
        method: 'POST', headers, body: '{}', signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (!r.ok) throw new Error('poll HTTP ' + r.status);
      const data = await r.json().catch(() => ({}));
      const job = data && data.job;
      if (job && job.id) await runHarnessJob(base, job);
    } catch (_) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
}

async function startHarness(base) {
  debugLog("startHarness " + base);
  stopHarness(base);
  await setCompanionCookie(base, true);
  await syncFarmPlugins(base);
  harnessRunning = true;
  const token = harnessToken;
  (async () => {
    let failures = 0;
    let attempt = 0;
    while (harnessRunning && token === harnessToken) {
      try {
        const ok = await runHarnessWs(base, token);
        if (ok) { failures = 0; attempt = 0; } else { failures += 1; }
      } catch (_) {
        failures += 1;
      }
      if (failures >= 3 && harnessRunning && token === harnessToken) {
        await runHarnessHttpLoop(base, token);
        failures = 0;
        continue;
      }
      if (harnessRunning && token === harnessToken) {
        // Exponential backoff with jitter so an outage doesn't hammer the farm.
        const delay = Math.min(30000, 1000 * (2 ** Math.min(attempt, 5)));
        attempt += 1;
        await sleep(delay + Math.floor(Math.random() * 500));
      }
    }
  })();
}
async function applyHarness(base, on) {
  stopHarness(base);
  if (!base) return;
  if (on) await startHarness(base);
  else await setCompanionCookie(base, false);
}

// ---------- window ----------
function loadWindowState() {
  try { return JSON.parse(fs.readFileSync(userPath('window-state.json'), 'utf8')); }
  catch (_) { return {}; }
}
function saveWindowState() {
  if (!win || win.isDestroyed()) return;
  try {
    const b = win.isMaximized() ? win.getNormalBounds() : win.getBounds();
    writeFileAtomic(userPath('window-state.json'), JSON.stringify({
      x: b.x, y: b.y, width: b.width, height: b.height, maximized: win.isMaximized(),
    }));
  } catch (_) {}
}
function clampBounds(b) {
  const displays = screen.getAllDisplays();
  const ok = displays.some((d) => {
    const a = d.workArea;
    return b.x < a.x + a.width && b.x + b.width > a.x &&
      b.y < a.y + a.height && b.y + b.height > a.y;
  });
  if (!ok) { delete b.x; delete b.y; }
  return b;
}
function createWindow() {
  const saved = clampBounds(loadWindowState());
  const startHidden = HIDDEN_START && !!normalizeUrl(readConfig().url);
  const winOpts = {
    width: saved.width || 1100, height: saved.height || 820,
    minWidth: 1000, minHeight: 640,
    show: false, autoHideMenuBar: true, backgroundColor: '#0e1218', title: 'Llama Farm Harness',
    icon: path.join(__dirname, 'assets', 'logo.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      spellcheck: false,
    },
  };
  if (saved.x != null) winOpts.x = saved.x;
  if (saved.y != null) winOpts.y = saved.y;
  win = new BrowserWindow(winOpts);
  if (process.platform !== 'darwin') {
    win.setAutoHideMenuBar(true);
    win.setMenuBarVisibility(false);
  }
  win.loadFile('shell.html');
  win.once('ready-to-show', () => {
    if (saved.maximized) win.maximize();
    if (!startHidden) win.show();
  });
  win.on('resize', () => { layoutFarm(); saveWindowStateSoon(); });
  win.on('move', saveWindowStateSoon);
  win.on('maximize', () => { layoutFarm(); saveWindowStateSoon(); });
  win.on('unmaximize', () => { layoutFarm(); saveWindowStateSoon(); });
  win.on('close', (e) => {
    saveWindowState();
    if (quitting) return;
    e.preventDefault();
    win.hide();
  });
  win.on('closed', () => { win = null; farmView = null; });
  win.webContents.on('did-finish-load', () => {
    if (win && !win.isDestroyed()) win.webContents.send('app:state', currentState);
  });
  win.webContents.setWindowOpenHandler(({ url }) => { safeExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) { e.preventDefault(); safeExternal(url); }
  });
}
function saveWindowStateSoon() {
  clearTimeout(stateSaveTimer);
  stateSaveTimer = setTimeout(saveWindowState, 300);
}

async function chooseWorkspace() {
  const r = await dialog.showOpenDialog(win, {
    title: 'Choose desktop agent workspace',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (r.canceled || !r.filePaths || !r.filePaths[0]) return;
  const cfg = readConfig();
  writeConfig({ ...cfg, workspace: r.filePaths[0] });
  sendState({ workspace: r.filePaths[0] });
  if (cfg.harness !== false && cfg.url) await applyHarness(normalizeUrl(cfg.url), true);
}

async function useHomeWorkspace() {
  const cfg = readConfig();
  writeConfig({ ...cfg, workspace: '' });
  sendState({ workspace: '' });
  if (cfg.harness !== false && cfg.url) await applyHarness(normalizeUrl(cfg.url), true);
}

async function runUpdate() {
  try {
    if (win && !win.isDestroyed()) win.setProgressBar(2);
    const res = await updater.check(app.getVersion(), "stable");
    if (win && !win.isDestroyed()) win.setProgressBar(-1);
    if (!res.ok) {
      await dialog.showMessageBox(win, { type: "warning", title: "Update check failed",
        message: "Could not check for updates.", detail: res.error || "" });
      return { ok: false, error: res.error };
    }
    if (!res.updateAvailable) {
      await dialog.showMessageBox(win, { type: "info", title: "Up to date",
        message: `Llama Farm Harness ${res.current} is up to date.`,
        detail: `Latest stable: ${res.latest}` });
      return { ok: true, updateAvailable: false, current: res.current, latest: res.latest };
    }
    if (!res.asset) {
      const r = await dialog.showMessageBox(win, { type: "info", title: "Update available",
        message: `Version ${res.latest} is available.`,
        detail: "No installer matched this platform. Open the release page to download it manually.",
        buttons: ["Open release page", "Later"], defaultId: 0, cancelId: 1 });
      if (r.response === 0) safeExternal(res.url);
      return { ok: true, updateAvailable: true, manual: true, url: res.url };
    }
    const answer = await dialog.showMessageBox(win, {
      type: "info", title: "Update available",
      message: `Llama Farm Harness ${res.latest} is available.`,
      detail: `You have ${res.current}. Download ${res.asset.name} and update now?`,
      buttons: ["Download & Install", "Later", "Release notes"],
      defaultId: 0, cancelId: 1,
    });
    if (answer.response === 2) { safeExternal(res.url); return { ok: true, cancelled: true }; }
    if (answer.response !== 0) return { ok: true, cancelled: true };
    const dir = path.join(app.getPath("temp"), "llama-farm-updates");
    if (win && !win.isDestroyed()) win.setProgressBar(2);
    const file = await updater.download(res.asset, dir);
    if (win && !win.isDestroyed()) win.setProgressBar(-1);
    const inst = updater.install(file.path, {
      isPackaged: app.isPackaged,
      relaunchPath: (app.isPackaged && process.platform === "win32")
        ? process.execPath : undefined,
    });
    if (inst.action === "run-installer" || inst.action === "replace-appimage") {
      const auto = inst.relaunch || inst.action === "replace-appimage";
      await dialog.showMessageBox(win, { type: "info", title: "Update started",
        message: auto
          ? "The companion will update and reopen automatically."
          : "The installer has started. The companion will close now.",
        detail: auto
          ? "This can take a moment."
          : "Reopen it after the installer finishes." });
      setTimeout(() => app.quit(), 600);
    } else if (inst.openPath) {
      await shell.openPath(inst.openPath);
      await dialog.showMessageBox(win, { type: "info", title: "Update downloaded",
        message: "The installer was opened.",
        detail: process.platform === "darwin"
          ? "Drag the app to Applications to finish updating."
          : "Follow the package manager prompt to finish updating." });
    }
    return { ok: true, updateAvailable: true, latest: res.latest, downloaded: file.path };
  } catch (e) {
    if (win && !win.isDestroyed()) win.setProgressBar(-1);
    await dialog.showMessageBox(win, { type: "error", title: "Update failed",
      message: "Could not update the companion.", detail: String(e && e.message || e) });
    return { ok: false, error: String(e && e.message || e) };
  }
}

// ---------- menu ----------
async function autoInstallHarness() {
  try {
    const res = await harnessInstall.ensureHarness();
    if (res.installed) console.log('[companion] installed Harness terminal at', res.path);
    return res;
  } catch (e) {
    console.warn('[companion] Harness terminal auto-install failed:', e && e.message || e);
    return { ok: false, error: String(e && e.message || e) };
  }
}

async function trustFarmCA() {
  try {
    const cfg = readConfig();
    const base = normalizeUrl(cfg.url);
    if (!base) throw new Error("No farm URL configured");
    const r = await farmSession.fetch(base + "/api/tls/ca.crt");
    if (!r.ok) throw new Error("CA download HTTP " + r.status);
    const pem = await r.text();
    if (!pem.includes("BEGIN CERTIFICATE")) throw new Error("Farm did not return a CA certificate");
    const file = path.join(app.getPath("temp"), "llama-farm-ca.crt");
    fs.writeFileSync(file, pem);
    const q = (v) => "'" + String(v).replace(/'/g, "''") + "'";
    if (process.platform === "win32") {
      const current = "Import-Certificate -FilePath " + q(file) +
        " -CertStoreLocation Cert:\\CurrentUser\\Root | Out-Null";
      try {
        await execFileAsync("powershell.exe",
          ["-NoProfile", "-NonInteractive", "-Command", current]);
      } catch (_) {
        const script = path.join(app.getPath("temp"), "trust-farm-ca.ps1");
        fs.writeFileSync(script,
          "Import-Certificate -FilePath " + q(file) +
          " -CertStoreLocation Cert:\\LocalMachine\\Root | Out-Null\n");
        await execFileAsync("powershell.exe", ["-NoProfile", "-Command",
          "Start-Process powershell -Verb RunAs -Wait -ArgumentList " +
          q("-NoProfile -ExecutionPolicy Bypass -File " + q(script))]);
      }
    } else if (process.platform === "darwin") {
      const keychain = path.join(os.homedir(), "Library", "Keychains", "login.keychain-db");
      await execFileAsync("security", ["add-trusted-cert", "-d", "-r", "trustRoot", "-k", keychain, file]);
    } else {
      throw new Error("Automatic CA trust is supported on Windows and macOS. On Linux, install the downloaded CA manually.");
    }
    await dialog.showMessageBox(win, {
      type: "info", title: "Farm certificate trusted",
      message: "The local farm CA is now trusted.",
      detail: "Reload the farm view or your browser to use HTTPS without a certificate warning.",
    });
    return { ok: true };
  } catch (e) {
    await dialog.showMessageBox(win, {
      type: "error", title: "Could not trust farm certificate",
      message: "The local CA was not installed.",
      detail: String(e && e.message || e),
    });
    return { ok: false, error: String(e && e.message || e) };
  }
}

async function installHarnessTerminal() {
  try {
    const res = await harnessInstall.installHarness();
    await dialog.showMessageBox(win, {
      type: 'info', title: 'Harness terminal installed',
      message: 'Installed ' + res.path,
      detail: process.platform === 'win32'
        ? 'Open a new terminal and run harness. If the command is not found, add its folder to PATH.'
        : 'Open a new terminal and run harness. If needed, add ~/.local/bin to PATH.',
    });
    return res;
  } catch (e) {
    await dialog.showMessageBox(win, {
      type: 'error', title: 'Harness terminal install failed',
      message: 'Could not install the Harness terminal.',
      detail: String(e && e.message || e),
    });
    return { ok: false, error: String(e && e.message || e) };
  }
}

function showMainWindow() {
  if (!win || win.isDestroyed()) createWindow();
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function linuxAutostartPath() {
  return path.join(os.homedir(), ".config", "autostart", "llama-farm-harness.desktop");
}

function autostartEnabled() {
  return !!readConfig().autostart;
}

async function setAutostart(enabled) {
  const cfg = readConfig();
  cfg.autostart = !!enabled;
  writeConfig(cfg);
  try {
    if (process.platform === "win32" || process.platform === "darwin") {
      app.setLoginItemSettings({
        openAtLogin: !!enabled,
        openAsHidden: true,
        args: ["--hidden"],
      });
    } else {
      const p = linuxAutostartPath();
      if (enabled) {
        const exe = process.env.APPIMAGE || app.getPath("exe");
        const esc = String(exe).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, [
          "[Desktop Entry]",
          "Type=Application",
          "Version=1.0",
          "Name=Llama Farm Harness",
          "Comment=Keep this machine available as a Harness backend",
          `Exec="${esc}" --hidden`,
          `TryExec=${exe}`,
          "Terminal=false",
          "X-GNOME-Autostart-enabled=true",
          "",
        ].join("\n"));
      } else {
        try { fs.unlinkSync(p); } catch (_) {}
      }
    }
  } catch (e) {
    console.warn("[companion] could not set autostart:", e && e.message || e);
  }
  refreshTrayMenu();
}

function refreshTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Open Llama Farm Harness", click: showMainWindow },
    { label: "Connection settings…", click: () => { showMainWindow(); showSetup(); } },
    localConn
      ? { label: "Connect to a farm…", click: () => { showMainWindow(); showSetup('connect'); } }
      : { label: "Use locally", click: () => { showMainWindow(); startLocal(); } },
    { type: "separator" },
    { label: "Start automatically at login", type: "checkbox",
      checked: autostartEnabled(), click: (item) => setAutostart(item.checked) },
    { label: "Check for updates…", click: () => { showMainWindow(); runUpdate(); } },
    { type: "separator" },
    { label: "Quit Llama Farm Harness", click: () => app.quit() },
  ]));
}

function createTray() {
  if (tray || SERVICE_MODE) return;
  try {
    let icon = nativeImage.createFromPath(path.join(__dirname, "assets", "logo.png"));
    if (icon.isEmpty()) icon = nativeImage.createFromPath(path.join(__dirname, "build", "icon.png"));
    if (icon.isEmpty()) return;
    tray = new Tray(icon.resize({ width: 18, height: 18 }));
    tray.setToolTip("Llama Farm Harness");
    refreshTrayMenu();
    tray.on("click", showMainWindow);
    tray.on("double-click", showMainWindow);
  } catch (e) {
    console.warn("[companion] tray unavailable:", e && e.message || e);
  }
}

async function maybePromptAutostart() {
  const cfg = readConfig();
  if (cfg.autostartPrompted) return;
  let enabled = false;
  try {
    const r = await dialog.showMessageBox(win, {
      type: "question", title: "Start automatically?",
      message: "Start Llama Farm Harness automatically when you sign in?",
      detail: "This keeps this machine available as a Harness backend and puts the window in the tray instead of quitting when closed. You can change this later from the tray menu.",
      buttons: ["Start automatically", "Not now"],
      defaultId: 0, cancelId: 1, noLink: true,
    });
    enabled = r.response === 0;
  } catch (_) {}
  const next = readConfig();
  next.autostartPrompted = true;
  next.autostart = enabled;
  writeConfig(next);
  await setAutostart(enabled);
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'Companion',
      submenu: [
        { label: 'Connection settings…', accelerator: 'CmdOrCtrl+,', click: () => showSetup() },
        { label: 'Use locally', click: () => startLocal() },
        { label: 'Connect to a farm…', click: () => showSetup('connect') },
        { label: 'Trust farm HTTPS certificate…', click: () => trustFarmCA() },
        { label: 'Choose workspace…', click: () => chooseWorkspace() },
        { label: 'Use home folder as workspace', click: () => useHomeWorkspace() },
        { label: 'Farm theme settings', click: () => openTheme() },
        { label: 'Reload farm', click: () => reload() },
        { label: 'Open in browser', click: () => safeExternal(readConfig().url || '') },
        { label: 'Open workspace folder', click: async () => {
          const ws = readConfig().workspace || '';
          if (ws) { try { await shell.openPath(ws); } catch (_) {} }
        } },
        { label: 'Open workspace in editor', click: async () => {
          const ws = readConfig().workspace || '';
          if (!ws) return;
          const editor = process.env.COMPANION_EDITOR || 'code';
          try { execFile(editor, [ws], { windowsHide: true }, () => {}); }
          catch (_) { try { await shell.openPath(ws); } catch (_) {} }
        } },
        { label: 'Reload plugins', click: () => {
          syncFarmPlugins(readConfig().url || '');
        } },
        { label: 'Check for updates…', click: () => runUpdate() },
        { label: 'Start automatically at login', type: 'checkbox', checked: autostartEnabled(),
          click: (item) => setAutostart(item.checked) },
        { label: 'Acknowledgements…', click: () => dialog.showMessageBox(win, {
          type: 'info', title: 'Acknowledgements',
          message: 'Design inspired by OpenCode',
          detail: 'The Harness terminal and chat design are heavily inspired by OpenCode (https://opencode.ai). '
            + 'No OpenCode source code is copied or bundled; this is an independent implementation. '
            + 'Thanks to the OpenCode team and community.',
        }) },
        { type: 'separator' },
        { label: 'Log out', click: () => logout() },
        { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { label: 'Reload farm', accelerator: 'CmdOrCtrl+R', click: () => reload() },
      { label: 'Toggle Developer Tools', role: 'toggleDevTools' },
      { type: 'separator' },
      { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
      { type: 'separator' },
      { role: 'togglefullscreen' },
    ] },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function openTheme() {
  if (!farmView) { showSetup(); return; }
  try {
    await farmView.webContents.executeJavaScript(`(function(){
      try { switchToTab('settings'); } catch (e) {}
      setTimeout(function () {
        var el = document.getElementById('theme-grid');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        var g = document.getElementById('theme-genre');
        if (g) { try { g.focus({ preventScroll: true }); } catch (e) {} }
      }, 350);
    })();`);
  } catch (_) {}
  setTimeout(readAccent, 900);
}
async function openChat() {
  if (!farmView) return;
  try { await farmView.webContents.executeJavaScript("try{switchToTab('assistant');}catch(e){}"); } catch (_) {}
}
function reload() {
  if (farmView) { farmView.webContents.reload(); return; }
  if (localConn || savedConfig().mode === 'local') { localConn = null; startLocal(); return; }
  const cfg = readConfig();
  const base = normalizeUrl(cfg.url);
  if (base && ((cfg.authMode || 'none') !== 'none' || effectiveKey(cfg))) connectSaved(base, cfg);
  else showSetup();
}
async function logout() {
  const synced = localConn || bgLocal;
  if (synced) await standalone.call(synced, 'DELETE', '/api/standalone/sync', null, 5000);
  leaveLocal();
  if (bgLocal && localChild) { standalone.stop(localChild); localChild = null; }
  bgLocal = null;
  try {
    if (farmSession) await farmSession.clearStorageData({
      storages: ['cookies', 'localstorage', 'cachestorage', 'serviceworkers'],
    });
  } catch (_) {}
  const cfg = readConfig();
  writeConfig({ url: cfg.url || '', authMode: 'none', harness: false });
  clearSharedAuth();
  setAuthHeader('', '');
  showSetup();
}

// ---------- IPC ----------
ipcMain.handle('setup:current', () => setupState());
ipcMain.handle('setup:test', async (_e, { url, key, pin }) => {
  const base = normalizeUrl(url);
  if (!base) return { ok: false, message: 'Enter a valid http(s) server URL' };
  return testConnection(base, key, pin || '');
});
ipcMain.handle('node:status', () => nodeRuntime.status(app.getPath('userData')));
ipcMain.handle('node:install', () => nodeRuntime.install(app.getPath('userData')));
ipcMain.handle('workspace:pick', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Choose desktop agent workspace',
    properties: ['openDirectory', 'createDirectory'],
  });
  return (!r.canceled && r.filePaths && r.filePaths[0]) ? r.filePaths[0] : '';
});
ipcMain.handle('setup:connect', async (_e, { url, key, harness, workspace, pin }) => {
  const base = normalizeUrl(url);
  if (!base) return { ok: false, message: 'Enter a valid http(s) server URL' };
  leaveLocal();
  const old = readConfig();
  const useKey = String(key || '').trim() || effectiveKey(old);
  let usePin = String(pin || '').trim() || old.pin_sha256 || '';
  const t = await testConnection(base, useKey, usePin);
  if (!t.ok) return t;
  usePin = usePin || readConfig().pin_sha256 || '';
  const useHarness = harness !== false;
  writeConfig({
    ...old,
    url: base, authMode: useKey ? 'key' : 'none',
    key: encryptKey(useKey), harness: useHarness,
    pin_sha256: usePin,
    workspace: String(workspace || '').trim(),
  });
  setAuthHeader(base, useKey);
  writeSharedAuth(base, useKey, usePin);
  if (!serviceActive()) await applyHarness(base, useHarness);
  pendingPair = null;
  showFarm(base);
  pairBackground(base, useKey, usePin).catch(() => {});
  return { ok: true, message: 'Connected' };
});
ipcMain.handle('setup:login', async (_e, { url, username, password, harness, workspace, pin, stayLocal }) => {
  const base = normalizeUrl(url);
  if (!base) return { ok: false, message: 'Enter a valid http(s) server URL' };
  if (stayLocal && localConn) return loginAndSync(base, username, password, pin);
  try {
    leaveLocal();
    const old = readConfig();
    let usePin = String(pin || '').trim() || old.pin_sha256 || '';
    const loginKey = await login(base, username, password, usePin);
    usePin = usePin || readConfig().pin_sha256 || '';
    const useHarness = harness !== false;
    writeConfig({
      ...old,
      url: base, authMode: loginKey ? 'key' : 'session', harness: useHarness,
      pin_sha256: usePin,
      workspace: String(workspace || '').trim(),
      key: loginKey ? encryptKey(loginKey) : {},
    });
    setAuthHeader(base, loginKey || '');
    writeSharedAuth(base, loginKey, usePin);
    if (!serviceActive()) await applyHarness(base, useHarness);
    pendingPair = null;
    showFarm(base);
    pairBackground(base, loginKey, usePin).catch(() => {});
    return { ok: true, message: 'Logged in' };
  } catch (e) {
    return { ok: false, message: (e && e.message) || String(e) };
  }
});
ipcMain.handle('app:reload', () => reload());
ipcMain.handle('mode:back-to-farm', () => backToFarm());
// File picker for the local Harness page (e.g. Settings > Local > Choose
// llama-server). Refused unless the request comes from the farm view while
// it shows this computer's own local Harness: a remote farm page can never
// open dialogs or read paths here.
ipcMain.handle('local:pick-file', async (e, opts = {}) => {
  try {
    if (!localConn || !farmView || e.sender !== farmView.webContents) return { ok: false, error: 'local only' };
    const here = new URL(e.senderFrame ? e.senderFrame.url : e.sender.getURL());
    const mine = new URL(localConn.url);
    if (here.origin !== mine.origin || !standalone.isLoopbackHttp(localConn.url)) return { ok: false, error: 'local only' };
    const program = String(opts.program || '').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 60);
    const filters = program && process.platform === 'win32'
      ? [{ name: program, extensions: ['exe'] }, { name: 'All files', extensions: ['*'] }] : [];
    const r = await dialog.showOpenDialog(win, {
      title: String(opts.title || 'Choose a file').slice(0, 80),
      properties: ['openFile'], filters,
    });
    if (r.canceled || !r.filePaths || !r.filePaths[0]) return { ok: false, canceled: true };
    return { ok: true, path: r.filePaths[0] };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
ipcMain.handle('app:open-setup', (_e, tab) => showSetup(tab === 'connect' || tab === 'local' ? tab : ''));
ipcMain.handle('setup:local', async (_e, { harness, workspace } = {}) => {
  const cfg = savedConfig();
  cfg.harness = harness !== false;
  cfg.mode = 'local';
  if (workspace !== undefined) cfg.workspace = String(workspace || '').trim();
  writeConfig(cfg);
  return startLocal();
});
ipcMain.handle('app:open-external', (_e, url) => {
  safeExternal(url || readConfig().url || '');
  return true;
});
ipcMain.handle('notifications:list', () => notificationList());
ipcMain.handle('notifications:clear', () => { notificationSave([]); return []; });
ipcMain.handle('notifications:remove', (_e, id) => {
  notificationSave(notificationList().filter(n => n.id !== id));
  return notificationList();
});
ipcMain.handle('notifications:open', async (_e, n) => {
  if (!farmView) return;
  attachFarmView();
  const job = String(n?.name || n?.job_id || 'Automation');
  const summary = String(n?.summary || n?.status || '');
  try {
    await farmView.webContents.executeJavaScript(`(function(){
      try { switchToTab('assistant'); } catch(e) {}
      setTimeout(function(){
        var i=document.getElementById('asst-input');
        if(i){ i.value=${JSON.stringify("Scheduled automation: " + job + "\n" + summary + "\n\nInvestigate this and suggest the next step.")}; i.focus(); }
      }, 250);
    })();`);
  } catch (_) {}
});
ipcMain.handle('view:set', (_e, view) => {
  if (!win || !farmView) return { ok: true };
  if (view === 'notifications') {
    if (!farmViewDetached) {
      try { win.contentView.removeChildView(farmView); farmViewDetached = true; } catch (_) {}
    }
  } else {
    attachFarmView();
  }
  return { ok: true };
});
ipcMain.handle('app:open-theme', () => openTheme());
ipcMain.handle('app:open-chat', () => openChat());
ipcMain.handle('app:logout', () => logout());
ipcMain.handle('update:run', () => runUpdate());
ipcMain.handle('harness:install', () => installHarnessTerminal());

// ---------- lifecycle ----------
let quitting = false;
app.on('before-quit', (e) => {
  if (quitting) return;
  quitting = true;
  e.preventDefault();
  const base = readConfig().url || '';
  Promise.race([
    sendHarnessDisconnect(base),
    new Promise((r) => setTimeout(r, 700)),
  ]).finally(() => {
    markService(false);
    if (localChild) standalone.stop(localChild);
    app.quit();
  });
});

const gotLock = SERVICE_MODE || app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const pairArg = (argv || []).find((a) => String(a).startsWith('llamafarm-companion:'));
    if (pairArg) handlePairUrl(pairArg);
    showMainWindow();
  });

  app.whenReady().then(async () => {
    nativeTheme.themeSource = 'dark';
    nodeRuntime.applyPath(app.getPath('userData'));
    farmSession = session.fromPartition('persist:farm');
    pluginHost = await plugins.load(FARM_PLUGIN_DIR(), readConfig().plugins_disabled || [],
      { notify: pluginNotify });
    setupPermissions();
    startSharedAuthWatch();
    autoInstallHarness();
    if (SERVICE_MODE) {
      try { app.dock?.hide(); } catch (_) {}
      markService(true);
      const cfg = readConfig();
      const base = normalizeUrl(cfg.url);
      if (base && (cfg.harness !== false)) {
        await applyHarness(base, true);
      } else {
        console.log('[companion-service] no farm connection configured');
      }
      console.log('[companion-service] running pid', process.pid);
      return;
    }
    buildMenu();
    createWindow();
    createTray();
    if (!HIDDEN_START) maybePromptAutostart();
    const cfg = readConfig();
    const base = normalizeUrl(cfg.url);
    if (cfg.mode === 'local') {
      await startLocal();
    } else if (base && ((cfg.authMode || 'none') !== 'none' || effectiveKey(cfg))) {
      await connectSaved(base, cfg);
    } else {
      showSetup();
    }
    startFarmWatch();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else showMainWindow();
    });
  });

  app.on('will-quit', () => { lspManager.stopAll(); });
  app.on('window-all-closed', () => {
    // Closing the window keeps the machine backend alive in the tray.
  });
}
