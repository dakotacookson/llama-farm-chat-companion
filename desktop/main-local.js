const {
  app, BrowserWindow, WebContentsView, ipcMain, session, shell, Menu,
  safeStorage, nativeTheme, screen, dialog, Notification, Tray, nativeImage,
} = require('electron');

// Ubuntu 23.10+ (AppArmor) blocks the unprivileged user namespaces Chromium's
// sandbox needs, and an AppImage cannot ship the setuid helper the .deb does:
// without this the AppImage exits at launch. Only the AppImage, only when the
// kernel restricts it; the window only ever loads this app's own pages.
if (process.platform === 'linux' && process.env.APPIMAGE) {
  try {
    const v = require('fs').readFileSync('/proc/sys/kernel/apparmor_restrict_unprivileged_userns', 'utf8');
    if (v.trim() === '1') app.commandLine.appendSwitch('no-sandbox');
  } catch (_) {}
}
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const { execFile, spawn } = require('child_process');
const WebSocket = require('ws');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);
const { normalizeUrl, originOf, effectiveWorkspace } = require('./lib/util');
const workfs = require('./lib/workfs');
const { LspManager, installHint } = require('./lib/lsp');
const updater = require('./lib/updater');
const snapshots = require('./lib/snapshots');
const vcs = require('./lib/vcs');
const plugins = require('./lib/plugins');
const terminal = require('./lib/terminal');
const harnessInstall = require('./lib/harness-install');
// the local TUI ships in the installer (build-local) or in the downloaded service
harnessInstall.setVariant('local', [
  require('./lib/service-download').serviceDir(app.getPath('userData'), app.getVersion())]);
const acp = require('./lib/acp');
const standalone = require('./lib/standalone');
const appMode = require('./lib/mode');
const serviceDownload = require('./lib/service-download');
let pluginHost = null;
let artifactsCache = { root: null, ts: 0, data: null };
let acpBackendsCache = { ts: 0, data: [] };
const acpSessions = new Map();
const PLUGIN_DIR = () => path.join(app.getPath('userData'), 'plugins');

const TOOLBAR_H = 52;
let win = null;
let appSession = null;
let harnessView = null;
let harnessViewDetached = false;
let currentState = { mode: 'starting' };
let accentTimer = null;
const lspManager = new LspManager({ timeout: 12000 });
let stateSaveTimer = null;
let harnessToken = 0;
let harnessRunning = false;
let harnessSocket = null;
// The local Harness sidecar: {url, token} for this launch. localChild is set
// only when this process started it (a sidecar the TUI started keeps running).
let localConn = null;
let localChild = null;
let localStarting = null;
const HIDDEN_START = process.argv.includes('--hidden');
let tray = null;

function debugLog(msg) {
  try {
    fs.mkdirSync(app.getPath("userData"), { recursive: true });
    fs.appendFileSync(userPath("debug.log"),
      new Date().toISOString() + " " + String(msg) + "\n");
  } catch (_) {}
}





try { app.setAppUserModelId('com.dakotacookson.llamafarmchat'); } catch (_) {}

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
// Preferences (workspace, harness on/off, autostart, plugins). The local
// Harness URL is per launch and never saved; readConfig().url is it.
function readConfig() {
  const cfg = readJsonFile(userPath('config.json'), {});
  return localConn ? Object.assign({}, cfg, { url: localConn.url }) : cfg;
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
  cfg = Object.assign({}, cfg);
  delete cfg.url;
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



// ---------- URL validation ----------
function isHarnessUrl(url) {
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

// ---------- farm session ----------
function setAuthHeader(base, key) {
  if (!appSession) return;
  try { appSession.webRequest.onBeforeSendHeaders(null); } catch (_) {}
  if (!key) return;
  const origin = originOf(base);
  if (!origin) return;
  appSession.webRequest.onBeforeSendHeaders(
    { urls: [origin + '/*'] },
    (details, callback) => {
      details.requestHeaders['Authorization'] = 'Bearer ' + key;
      callback({ requestHeaders: details.requestHeaders });
    }
  );
}
function setupPermissions() {
  // macOS asks once per app (TCC); without it getUserMedia gets silence
  if (process.platform === 'darwin') {
    const { systemPreferences } = require('electron');
    ipcMain.handle('harness:mic-access', async () => {
      try {
        if (systemPreferences.getMediaAccessStatus('microphone') === 'granted') return true;
        return await systemPreferences.askForMediaAccess('microphone');
      } catch (_) { return false; }
    });
  } else {
    ipcMain.handle('harness:mic-access', async () => true);
  }
  const allowed = new Set([
    'media', 'audioCapture', 'videoCapture',
    'clipboard-read', 'clipboard-sanitized-write',
  ]);
  appSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const url = (details && details.requestingUrl) || wc.getURL();
    callback(allowed.has(permission) && isHarnessUrl(url));
  });
  appSession.setPermissionCheckHandler((wc, permission, requestingOrigin) =>
    allowed.has(permission) && isHarnessUrl(requestingOrigin));
}










// ---------- farm view ----------
function layoutView() {
  if (!win || win.isDestroyed() || !harnessView) return;
  const b = win.getContentBounds();
  harnessView.setBounds({
    x: 0, y: TOOLBAR_H,
    width: b.width, height: Math.max(0, b.height - TOOLBAR_H),
  });
}
function attachView() {
  if (!win || !harnessView || !harnessViewDetached) return;
  try { win.contentView.addChildView(harnessView); harnessViewDetached = false; layoutView(); } catch (_) {}
}
function removeView() {
  if (!harnessView) return;
  try { win.contentView.removeChildView(harnessView); } catch (_) {}
  try { harnessView.webContents.close(); } catch (_) {}
  harnessView = null;
  harnessViewDetached = false;
  if (accentTimer) { clearInterval(accentTimer); accentTimer = null; }
}
function wireView(wc) {
  wc.setWindowOpenHandler(({ url }) => {
    if (isHarnessUrl(url)) return { action: 'allow' };
    safeExternal(url);
    return { action: 'deny' };
  });
  const guard = (event, url) => {
    if (isHarnessUrl(url)) return;
    event.preventDefault();
    safeExternal(url);
  };
  wc.on('will-navigate', guard);
  wc.on('will-redirect', guard);
  wc.on('did-start-loading', () => sendState({ loading: true }));
  wc.on('did-stop-loading', () => {
    sendState({ loading: false });
    readAccent();
  });
  wc.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
    if (isMainFrame && code !== -3) {
      showError('Could not load the Harness (' + code + ').\n' + (desc || '') + '\n' + (url || ''));
    }
  });
  wc.on('render-process-gone', () => showError('The Harness window stopped responding.'));
}
async function readAccent() {
  if (!harnessView) return;
  try {
    const accent = await harnessView.webContents.executeJavaScript(
      "getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()");
    if (accent && accent !== currentState.accent) sendState({ accent });
  } catch (_) {}
}
function showHarness(base) {
  currentState = { mode: 'connected', url: base, host: 'This computer', local: true, loading: true };
  if (!harnessView) {
    harnessView = new WebContentsView({
      webPreferences: {
        sandbox: true, contextIsolation: true, nodeIntegration: false,
        partition: 'persist:harness', spellcheck: true,
        // only a file picker, answered for the local Harness alone (below)
        preload: path.join(__dirname, 'view-preload-local.js'),
      },
    });
    win.contentView.addChildView(harnessView);
    wireView(harnessView.webContents);
  }
  attachView();
  layoutView();
  // the launch token rides in the Authorization header (setAuthHeader) and,
  // for the page's own fetches, in ?key= (adopted once, then cleaned up)
  harnessView.webContents.loadURL(base + '/?companion=1&key=' + encodeURIComponent(localConn.token));
  sendState({});
  if (accentTimer) clearInterval(accentTimer);
  accentTimer = setInterval(readAccent, 2500);
}
// ---------- standalone (local Harness) ----------
function sidecarSpec() {
  return standalone.resolveSidecar({
    resourcesPath: app.isPackaged ? process.resourcesPath : '',
    appDir: __dirname,
    downloaded: serviceDownload.installedSpec(app.getPath('userData'), app.getVersion()),
  });
}

// First switch to local mode on a farm-only install: the service is not here
// yet. Offer to download it (or go back to farm mode).
function showServiceStep(error) {
  stopHarness();
  removeView();
  currentState = { mode: 'setup-service', size: '~280 MB', error: error || '' };
  sendState({});
}

let serviceDownloading = null;
function downloadService() {
  if (serviceDownloading) return serviceDownloading;
  serviceDownloading = (async () => {
    try {
      await serviceDownload.download({
        userData: app.getPath('userData'), version: app.getVersion(),
        onProgress: (p) => sendState({ serviceProgress: p }),
      });
      sendState({ serviceProgress: null });
      await boot();
      return { ok: true };
    } catch (e) {
      const message = (e && e.message) || String(e);
      debugLog('service download failed: ' + message);
      currentState.serviceProgress = null;
      showServiceStep(message);
      return { ok: false, message };
    }
  })().finally(() => { serviceDownloading = null; });
  return serviceDownloading;
}

function showError(message) {
  stopHarness();
  removeView();
  currentState = { mode: 'error', local: true, message: message || 'The local Harness did not respond.' };
  sendState({});
}

// ---------- companion terminal harness ----------
async function setCompanionCookie(base, on) {
  if (!appSession || !base) return;
  try {
    if (on) {
      await appSession.cookies.set({
        url: base, name: 'farm_companion', value: '1', path: '/', sameSite: 'lax',
      });
    } else {
      await appSession.cookies.remove(base, 'farm_companion');
    }
    try { await appSession.cookies.flushStore(); } catch (_) {}
  } catch (_) {}
}
async function harnessHeaders() {
  return localConn ? { Authorization: 'Bearer ' + localConn.token } : {};
}
function findOnPath(name) {
  for (const d of String(process.env.PATH || '').split(path.delimiter)) {
    if (!d) continue;
    const p = path.join(d, name);
    if (fs.existsSync(p)) return p;
  }
  return '';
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
  const npm = findOnPath(process.platform === 'win32' ? 'npm.cmd' : 'npm');
  if (!npm) throw new Error('Node.js is not installed: open Harness → Install components and install Node.js');
  await execFileAsync(npm, ['install', '--omit=dev', '--ignore-scripts',
    '--no-audit', '--no-fund'], {
    cwd: pd, timeout: 240000, maxBuffer: 8 * 1024 * 1024,
    windowsHide: true, shell: process.platform === 'win32',
  });
  fs.writeFileSync(marker, want);
}

async function syncPlugins(base) {
  const b = normalizeUrl(base || readConfig().url);
  if (!b) return;
  try {
    const headers = Object.assign({ 'Content-Type': 'application/json' },
      await harnessHeaders(b));
    const r = await appSession.fetch(b + '/api/addons/plugins/bundle',
      { headers, cache: 'no-store' });
    if (!r.ok) return;
    const data = await r.json();
    const dir = PLUGIN_DIR();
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
  return harnessHeaders(b).then((headers) => appSession.fetch(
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
    case 'read': result = workfs.readFile(root, a.path, a.max_bytes, {
      offset: a.offset, startLine: a.start_line, maxLines: a.max_lines,
    }); break;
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

function harnessMcpServers() {
  if (!localConn) return [];
  return [{
    type: 'http', name: 'farm', url: normalizeUrl(localConn.url).replace(/\/+$/, '') + '/mcp',
    headers: [{ name: 'Authorization', value: 'Bearer ' + localConn.token },
              { name: 'X-Farm-Harness', value: '1' }],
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
        mcpServers = harnessMcpServers(base, readConfig()).concat(mcpServers);
      }
      const result = await bridge.newSession({ cwd, mcpServers });
      const sessionId = String((result && (result.sessionId
        || result.session_id || result.id)) || '');
      if (!sessionId) throw new Error('session/new returned no session id');
      next.sessionId = sessionId;
      next.configOptions = (result && Array.isArray(result.configOptions))
        ? result.configOptions : [];
      next.thinkingState = {};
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
      // Thinking level from the farm (older farms send none: agent default).
      if (a.thinking) {
        const t = acp.thinkingTarget(a.thinking, session.configOptions,
          session.thinkingState || (session.thinkingState = {}));
        if (t.configId) {
          try {
            await session.bridge.setConfigOption({
              sessionId, configId: t.configId, value: t.value,
            });
            session.thinkingState.current = t.value;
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
    await appSession.fetch(base + '/api/assistant/companion/harness/result', {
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
      const r = await appSession.fetch(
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
        { headers });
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
        syncPlugins(base);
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
      const r = await appSession.fetch(pollUrl, {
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
  await syncPlugins(base);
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
  const startHidden = HIDDEN_START && !!readConfig().setupDone;
  const winOpts = {
    width: saved.width || 1100, height: saved.height || 820,
    minWidth: 1000, minHeight: 640,
    show: false, autoHideMenuBar: true, backgroundColor: '#0e1218', title: 'Llama Farm Harness (local)',
    icon: path.join(__dirname, 'assets', 'logo.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload-local.js'),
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
  win.loadFile('shell-local.html');
  win.once('ready-to-show', () => {
    if (saved.maximized) win.maximize();
    if (!startHidden) win.show();
  });
  win.on('resize', () => { layoutView(); saveWindowStateSoon(); });
  win.on('move', saveWindowStateSoon);
  win.on('maximize', () => { layoutView(); saveWindowStateSoon(); });
  win.on('unmaximize', () => { layoutView(); saveWindowStateSoon(); });
  win.on('close', (e) => {
    saveWindowState();
    if (quitting) return;
    e.preventDefault();
    win.hide();
  });
  win.on('closed', () => { win = null; harnessView = null; });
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


async function installHarnessTerminal() {
  try {
    const res = await harnessInstall.installHarness();
    await dialog.showMessageBox(win, {
      type: 'info', title: 'Harness terminal installed',
      message: 'Installed ' + res.path,
      detail: process.platform === 'win32'
        ? 'Open a new terminal and run lrf. If the command is not found, add its folder to PATH.'
        : 'Open a new terminal and run lrf. If needed, add ~/.local/bin to PATH.',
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

// Farm mode: connect to a Llama RPC Farm. Local chats, settings and the
// install folder stay here for when the user switches back; nothing is shared.
async function switchToFarm() {
  const r = await dialog.showMessageBox(win && !win.isDestroyed() ? win : undefined, {
    type: 'question', buttons: ['Switch to farm mode', 'Cancel'], defaultId: 0, cancelId: 1,
    message: 'Connect to a farm instead?',
    detail: 'Farm mode uses the models, tools and memory on your Llama RPC Farm. '
      + 'Local mode stops (its services and containers too) and keeps everything it '
      + 'has for when you switch back. The app restarts.',
  });
  if (r.response !== 0) return false;
  appMode.switchTo(app, 'farm');
  return true;
}
ipcMain.handle('mode:switch', (_e, m) => (m === 'farm' ? switchToFarm() : false));

function refreshTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Open Llama Farm Harness", click: showMainWindow },
    { label: "Install components…", click: () => { showMainWindow(); openSetup(); } },
    { type: "separator" },
    { label: "Start automatically at login", type: "checkbox",
      checked: autostartEnabled(), click: (item) => setAutostart(item.checked) },
    { label: "Check for updates…", click: () => { showMainWindow(); runUpdate(); } },
    { label: "Switch to farm mode…", click: () => { showMainWindow(); switchToFarm(); } },
    { type: "separator" },
    { label: "Quit Llama Farm Harness", click: () => app.quit() },
  ]));
}

function createTray() {
  if (tray) return;
  try {
    let icon = nativeImage.createFromPath(path.join(__dirname, "assets", "logo.png"));
    if (icon.isEmpty()) icon = nativeImage.createFromPath(path.join(__dirname, "build", "icon.png"));
    if (icon.isEmpty()) return;
    tray = new Tray(icon.resize({ width: 18, height: 18 }));
    tray.setToolTip("Llama Farm Harness (local mode)");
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
      label: 'Harness',
      submenu: [
        { label: 'Install components…', click: () => openSetup() },
        { label: 'Open install folder', click: () => {
          shell.openPath(standalone.installRoot() || standalone.dataDir()).catch(() => {});
        } },
        { label: 'Choose workspace…', click: () => chooseWorkspace() },
        { label: 'Use home folder as workspace', click: () => useHomeWorkspace() },
        { label: 'Theme settings', click: () => openTheme() },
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
        { label: 'Reload plugins', click: () => syncPlugins(readConfig().url || '') },
        { label: 'Install the harness terminal command', click: () => installHarnessTerminal() },
        { label: 'Check for updates…', click: () => runUpdate() },
        { label: 'Switch to farm mode (connect to a farm)…', click: () => switchToFarm() },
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
        { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => reload() },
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
  if (!harnessView) return;
  try {
    await harnessView.webContents.executeJavaScript(`(function(){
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
  if (!harnessView) return;
  try { await harnessView.webContents.executeJavaScript("try{switchToTab('assistant');}catch(e){}"); } catch (_) {}
}

ipcMain.handle('workspace:pick', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Choose desktop agent workspace',
    properties: ['openDirectory', 'createDirectory'],
  });
  return (!r.canceled && r.filePaths && r.filePaths[0]) ? r.filePaths[0] : '';
});
ipcMain.handle('app:reload', () => reload());
// File picker for the local Harness page (e.g. Settings > Local > Choose
// llama-server). Refused unless the request comes from the farm view while
// it shows this computer's own local Harness: a remote farm page can never
// open dialogs or read paths here.
ipcMain.handle('local:pick-file', async (e, opts = {}) => {
  try {
    if (!localConn || !harnessView || e.sender !== harnessView.webContents) return { ok: false, error: 'local only' };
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
  if (!harnessView) return;
  attachView();
  const job = String(n?.name || n?.job_id || 'Automation');
  const summary = String(n?.summary || n?.status || '');
  try {
    await harnessView.webContents.executeJavaScript(`(function(){
      try { switchToTab('assistant'); } catch(e) {}
      setTimeout(function(){
        var i=document.getElementById('asst-input');
        if(i){ i.value=${JSON.stringify("Scheduled automation: " + job + "\n" + summary + "\n\nInvestigate this and suggest the next step.")}; i.focus(); }
      }, 250);
    })();`);
  } catch (_) {}
});
ipcMain.handle('view:set', (_e, view) => {
  if (!win || !harnessView) return { ok: true };
  if (view === 'notifications') {
    if (!harnessViewDetached) {
      try { win.contentView.removeChildView(harnessView); harnessViewDetached = true; } catch (_) {}
    }
  } else {
    attachView();
  }
  return { ok: true };
});
ipcMain.handle('app:open-theme', () => openTheme());
ipcMain.handle('app:open-chat', () => openChat());
ipcMain.handle('update:run', () => runUpdate());
ipcMain.handle('harness:install', () => installHarnessTerminal());

// ---------- local Harness ----------
// The runtime folder (uv/Node/Docker CLI) for the adapters this process
// spawns (ACP harnesses run npx/uvx).
function applyRuntimePath() {
  const rt = standalone.runtimeDir();
  const dirs = [path.join(rt, 'bin'),
    process.platform === 'win32' ? path.join(rt, 'node') : path.join(rt, 'node', 'bin')];
  const cur = String(process.env.PATH || '').split(path.delimiter);
  const add = dirs.filter((d) => fs.existsSync(d) && !cur.includes(d));
  if (add.length) process.env.PATH = add.concat(cur).join(path.delimiter);
}

async function startLocal() {
  if (localStarting) return localStarting;
  localStarting = (async () => {
    if (!(currentState.mode || '').startsWith('setup')) sendState({ mode: 'starting', message: '' });
    try {
      const conn = await standalone.attach({ spec: sidecarSpec(), log: debugLog });
      if (localChild && localChild !== conn.child && localChild.exitCode === null) {
        // re-attaching to our own sidecar must keep it running
        if (!(conn.pid && conn.pid === localChild.pid)) standalone.stop(localChild);
      }
      if (conn.child) {
        localChild = conn.child;
        localChild.on('exit', (code, signal) => {
          debugLog('local harness exited code=' + code + ' signal=' + (signal || ''));
          if (localChild && localChild.exitCode !== null) localChild = null;
          if (localConn && !quitting) {
            localConn = null;
            showError('The local Harness stopped. Choose Retry to start it again.');
          }
        });
      }
      localConn = { url: normalizeUrl(conn.url), token: conn.token };
      debugLog('local harness ' + localConn.url + (conn.child ? ' (started)' : ' (attached)'));
      setAuthHeader(localConn.url, localConn.token);
      applyRuntimePath();
      // Drop downloaded service builds from older app versions once the old
      // one has been retired/replaced, so upgrades don't accumulate them.
      try { await serviceDownload.cleanupOld(app.getPath('userData'), app.getVersion()); } catch (_) {}
      return { ok: true };
    } catch (e) {
      const message = (e && e.message) || String(e);
      showError(message);
      return { ok: false, message };
    }
  })().finally(() => { localStarting = null; });
  return localStarting;
}

// Open the Harness: the sidecar is up; the desktop harness runner connects.
async function openHarness() {
  if (!localConn) {
    const r = await startLocal();
    if (!r.ok) return r;
  }
  if (readConfig().harness !== false) await applyHarness(localConn.url, true);
  showHarness(localConn.url);
  return { ok: true };
}

// ---------- first-run setup (folder + components) ----------
const MIN_FREE = 8 * 1024 ** 3;

function freeBytes(p) {
  let d = path.resolve(String(p || ''));
  while (d && !fs.existsSync(d)) {
    const up = path.dirname(d);
    if (up === d) break;
    d = up;
  }
  try {
    const st = fs.statfsSync(d);
    return Number(st.bavail) * Number(st.bsize);
  } catch (_) { return 0; }
}

function suggestedRoot() {
  if (process.platform !== 'win32') return path.join(os.homedir(), 'LlamaHarness');
  // the drive with the most free space (C: may be full)
  let best = { free: -1, dir: path.join(os.homedir(), 'LlamaHarness') };
  // local fixed disks only: never a mapped network drive (a NAS share) or a
  // USB stick, where binaries and databases would run slowly or vanish
  let fixed = null;
  try {
    const out = require('child_process').execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3').DeviceID -join ','"],
    { encoding: 'utf8', timeout: 15000, windowsHide: true });
    fixed = new Set(out.trim().split(',').map((d) => d.trim().toUpperCase().replace(':', '')).filter(Boolean));
  } catch (_) {}
  for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (fixed && fixed.size && !fixed.has(letter)) continue;
    const drive = letter + ':\\';
    if (!fs.existsSync(drive)) continue;
    const free = freeBytes(drive);
    if (free > best.free) best = { free, dir: drive + 'LlamaHarness' };
  }
  return best.dir;
}

function folderInfo(p) {
  const dir = path.resolve(String(p || ''));
  const free = freeBytes(dir);
  let writable = false;
  try {
    let d = dir;
    while (!fs.existsSync(d)) d = path.dirname(d);
    fs.accessSync(d, fs.constants.W_OK);
    writable = true;
  } catch (_) {}
  return { path: dir, free, min: MIN_FREE, writable, ok: writable && free >= MIN_FREE };
}

function showFolderStep() {
  stopHarness();
  removeView();
  currentState = { mode: 'setup-folder', suggested: suggestedRoot() };
  sendState({});
}

async function openSetup() {
  stopHarness();
  removeView();
  currentState = { mode: 'setup-install', root: standalone.installRoot() || standalone.dataDir() };
  sendState({});
  if (!localConn) await startLocal();
}

async function chooseFolder(p) {
  const info = folderInfo(p);
  if (!info.writable) return { ok: false, message: 'That folder cannot be written to. Choose another one.' };
  if (info.free < MIN_FREE) {
    return { ok: false, message: 'That drive has ' + Math.floor(info.free / 1024 ** 3) +
      ' GB free; local mode needs at least ' + (MIN_FREE / 1024 ** 3) + ' GB. Choose a folder on another drive.' };
  }
  try {
    fs.mkdirSync(path.join(info.path, 'data'), { recursive: true });
    fs.mkdirSync(path.join(info.path, 'runtime'), { recursive: true });
    standalone.setInstallRoot(info.path);
  } catch (e) {
    return { ok: false, message: 'Could not create the folder: ' + ((e && e.message) || e) };
  }
  await openSetup();
  return { ok: true };
}

// NDJSON stream from the sidecar, each event forwarded to the shell.
function streamInstall(ids) {
  return new Promise((resolve) => {
    if (!localConn) { resolve({ ok: false, message: 'The local Harness is not running' }); return; }
    const http = require('http');
    const url = localConn.url + '/api/standalone/setup/install/stream?ids=' + encodeURIComponent(ids.join(','));
    const results = {};
    const req = http.get(url, { headers: { Authorization: 'Bearer ' + localConn.token } }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        resolve({ ok: false, message: 'Setup failed (HTTP ' + res.statusCode + ')' });
        return;
      }
      res.setEncoding('utf8');
      let buf = '';
      res.on('data', (chunk) => {
        buf += chunk;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line) continue;
          let ev;
          try { ev = JSON.parse(line); } catch (_) { continue; }
          if (ev.event === 'done') results[ev.id] = ev;
          if (win && !win.isDestroyed()) win.webContents.send('setup:event', ev);
        }
      });
      res.on('end', () => {
        applyRuntimePath();
        resolve({ ok: Object.values(results).every((r) => r.ok), results });
      });
    });
    req.on('error', (e) => resolve({ ok: false, message: e.message || String(e) }));
  });
}

async function finishSetup() {
  if (localConn) await standalone.call(localConn, 'POST', '/api/standalone/setup/defaults', {}, 240000);
  writeConfig(Object.assign({}, readConfig(), { setupDone: true }));
  return openHarness();
}

function reload() {
  if (harnessView) { harnessView.webContents.reload(); return; }
  if ((currentState.mode || '').startsWith('setup')) return;
  localConn = null;
  boot().catch((e) => showError((e && e.message) || String(e)));
}

// First launch: choose the folder. Then: start the sidecar; open setup until
// it has finished once (a restart for Docker resumes here); else the Harness.
async function boot() {
  if (!sidecarSpec() && !process.env.LLAMA_FARM_SIDECAR) { showServiceStep(); return; }
  if (!standalone.installRoot() && !process.env.LLAMA_FARM_DATA_DIR) { showFolderStep(); return; }
  const r = await startLocal();
  if (!r.ok) return;
  if (!readConfig().setupDone) { await openSetup(); return; }
  // fills only settings still unset, e.g. a component installed later
  try { await standalone.call(localConn, 'POST', '/api/standalone/setup/defaults', {}, 60000); } catch (_) {}
  await openHarness();
}

ipcMain.handle('shell:state', () => currentState);
ipcMain.handle('service:download', () => downloadService());
ipcMain.handle('setup:folder-info', (_e, p) => folderInfo(p || suggestedRoot()));
ipcMain.handle('setup:pick-folder', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Choose where local mode keeps its files',
    properties: ['openDirectory', 'createDirectory'],
  });
  return (!r.canceled && r.filePaths && r.filePaths[0]) ? r.filePaths[0] : '';
});
ipcMain.handle('setup:choose-folder', (_e, p) => chooseFolder(p));
ipcMain.handle('setup:components', async () => {
  if (!localConn) {
    const r = await startLocal();
    if (!r.ok) return { ok: false, message: r.message };
  }
  const r = await standalone.call(localConn, 'GET', '/api/standalone/setup', null, 60000);
  return r.status === 200 ? Object.assign({ ok: true }, r.data) : { ok: false, message: 'The local Harness did not answer' };
});
ipcMain.handle('setup:install', (_e, ids) => streamInstall(Array.isArray(ids) ? ids.map(String) : []));
ipcMain.handle('setup:finish', () => finishSetup());
ipcMain.handle('setup:open', () => openSetup());
ipcMain.handle('app:retry', () => { localConn = null; return boot(); });

// ---------- lifecycle ----------
let quitting = false;
app.on('before-quit', (e) => {
  if (quitting) return;
  quitting = true;
  e.preventDefault();
  Promise.race([
    sendHarnessDisconnect(readConfig().url || ''),
    new Promise((r) => setTimeout(r, 700)),
  ]).then(() => (localConn
    // stop Omni, Qdrant and this app's Docker containers, then exit
    ? Promise.race([
      standalone.call(localConn, 'POST', '/api/standalone/shutdown', {}, 30000).catch(() => null),
      new Promise((r) => setTimeout(r, 30000)),
    ])
    : null)).finally(() => {
    if (localChild) standalone.stop(localChild);
    app.quit();
  });
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showMainWindow());

  app.whenReady().then(async () => {
    nativeTheme.themeSource = 'dark';
    applyRuntimePath();
    appSession = session.fromPartition('persist:harness');
    pluginHost = await plugins.load(PLUGIN_DIR(), readConfig().plugins_disabled || [],
      { notify: pluginNotify });
    setupPermissions();
    autoInstallHarness();
    buildMenu();
    createWindow();
    createTray();
    if (!HIDDEN_START && readConfig().setupDone) maybePromptAutostart();
    await boot();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else showMainWindow();
    });
  });

  app.on('will-quit', () => { lspManager.stopAll(); });
  app.on('window-all-closed', () => {
    // Closing the window keeps the Harness running in the tray.
  });
}
