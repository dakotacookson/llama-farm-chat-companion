const { app, BrowserWindow, ipcMain, session, shell, Menu, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');

let setupWin = null;
let mainWin = null;
let keyInjectedFor = null;

const COMPANION_JS = `(function(){
  try {
    if (document.getElementById('llama-companion-style')) {
      try { switchToTab('assistant'); } catch(e) {}
      return;
    }
    var st = document.createElement('style');
    st.id = 'llama-companion-style';
    st.textContent = '#sidebar,.sidebar,#sidebar-toggle,header.app-header,.topbar,.app-header{display:none!important} main{margin-left:0!important;padding:0!important;max-width:none!important} #tab-assistant{padding:0!important} .asst-shell{border:0!important;border-radius:0!important;max-width:none!important} body{overflow:hidden}';
    document.head.appendChild(st);
  } catch(e) {}
  try { switchToTab('assistant'); } catch(e) {}
})();`;

function configPath() {
  return path.join(app.getPath('userData'), 'config.json');
}
function readConfig() {
  try { return JSON.parse(fs.readFileSync(configPath(), 'utf8')); } catch (_) { return {}; }
}
function writeConfig(cfg) {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(cfg, null, 2));
}
function encryptKey(key) {
  try {
    if (key && safeStorage.isEncryptionAvailable()) {
      return { enc: safeStorage.encryptString(key).toString('base64') };
    }
  } catch (_) {}
  return key ? { plain: key } : {};
}
function decryptKey(cfg) {
  if (!cfg || !cfg.key) return '';
  if (cfg.key.enc) {
    try { return safeStorage.decryptString(Buffer.from(cfg.key.enc, 'base64')); }
    catch (_) { return ''; }
  }
  return cfg.key.plain || '';
}
function normalizeUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (!s.includes('://')) s = 'http://' + s;
  return s.replace(/\/+$/, '');
}

async function testConnection(base, key) {
  try {
    const v = await fetch(base + '/api/version');
    if (v.status >= 400) return { ok: false, message: 'Server returned HTTP ' + v.status };
    if (key) {
      const me = await fetch(base + '/api/auth/me', { headers: { Authorization: 'Bearer ' + key } });
      if (me.status === 401 || me.status === 403) return { ok: false, message: 'API key rejected' };
      if (me.status >= 400) return { ok: false, message: 'Auth check HTTP ' + me.status };
    }
    return { ok: true, message: 'Connected' };
  } catch (e) {
    return { ok: false, message: e.message || String(e) };
  }
}

function sessionCookieFrom(res) {
  let raw = [];
  try {
    if (typeof res.headers.getSetCookie === 'function') raw = res.headers.getSetCookie();
    else {
      const h = res.headers.get('set-cookie') || '';
      raw = h.split(/,(?=\s*[^;=]+=)/);
    }
  } catch (_) {}
  const hit = raw.find((c) => c.includes('farm_session='));
  if (!hit) return null;
  return hit.split(';')[0];
}

async function login(base, username, password) {
  const r = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (r.status < 200 || r.status >= 300) {
    throw new Error('Login failed (HTTP ' + r.status + ')');
  }
  const pair = sessionCookieFrom(r);
  if (!pair) throw new Error('Login succeeded but no session cookie returned');
  const value = pair.slice(pair.indexOf('=') + 1);
  await session.defaultSession.cookies.set({
    url: base, name: 'farm_session', value, path: '/',
    httpOnly: true, sameSite: 'lax',
  });
  return true;
}

function injectCompanion(win) {
  if (!win || win.isDestroyed()) return;
  setTimeout(() => {
    if (!win.isDestroyed()) win.webContents.executeJavaScript(COMPANION_JS).catch(() => {});
  }, 250);
}

function createMain() {
  const cfg = readConfig();
  const base = normalizeUrl(cfg.url);
  if (!base) { createSetup(); return; }
  if (setupWin && !setupWin.isDestroyed()) setupWin.close();
  if (mainWin && !mainWin.isDestroyed()) { mainWin.focus(); return; }

  mainWin = new BrowserWindow({
    width: 1100, height: 820, minWidth: 380, minHeight: 560,
    title: 'Llama Farm Chat Companion', backgroundColor: '#11151c',
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  mainWin.loadURL(base + '/');
  mainWin.webContents.on('did-finish-load', () => {
    const c = readConfig();
    const key = decryptKey(c);
    if ((c.authMode || 'none') === 'key' && key && keyInjectedFor !== base) {
      keyInjectedFor = base;
      const js = "try{localStorage.setItem('farm-access-key', " + JSON.stringify(key) +
        ");localStorage.removeItem('farm-session');}catch(e){}";
      mainWin.webContents.executeJavaScript(js)
        .then(() => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.reload(); })
        .catch(() => {});
      return;
    }
    injectCompanion(mainWin);
  });
  mainWin.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWin.on('closed', () => { mainWin = null; });
}

function createSetup() {
  if (setupWin && !setupWin.isDestroyed()) { setupWin.focus(); return; }
  if (mainWin && !mainWin.isDestroyed()) mainWin.close();
  setupWin = new BrowserWindow({
    width: 520, height: 740, minWidth: 360, minHeight: 520,
    title: 'Llama Farm Chat Companion - Setup', backgroundColor: '#11151c',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false,
    },
  });
  setupWin.loadFile('setup.html');
  setupWin.on('closed', () => { setupWin = null; });
}

function buildMenu() {
  const template = [{
    label: 'Companion',
    submenu: [
      { label: 'Settings', click: () => createSetup() },
      { label: 'Reload', click: () => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.reload(); } },
      { label: 'Log out', click: () => logout() },
      { type: 'separator' },
      { role: 'quit' },
    ],
  }];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function logout() {
  try { await session.defaultSession.clearStorageData({ storages: ['cookies', 'localstorage'] }); }
  catch (_) {}
  const cfg = readConfig();
  writeConfig({ url: cfg.url || '', authMode: 'none' });
  keyInjectedFor = null;
  if (mainWin && !mainWin.isDestroyed()) mainWin.close();
  mainWin = null;
  createSetup();
}

ipcMain.handle('setup:current', () => {
  const c = readConfig();
  return { url: c.url || '', authMode: c.authMode || 'none', hasKey: !!decryptKey(c) };
});
ipcMain.handle('setup:test', async (_e, { url, key }) => {
  const base = normalizeUrl(url);
  if (!base) return { ok: false, message: 'Enter a server URL' };
  return testConnection(base, key);
});
ipcMain.handle('setup:connect', async (_e, { url, apiKey }) => {
  const base = normalizeUrl(url);
  if (!base) return { ok: false, message: 'Enter a server URL' };
  const old = readConfig();
  const key = (apiKey || '').trim() || decryptKey(old);
  if (key) {
    const t = await testConnection(base, key);
    if (!t.ok) return t;
  }
  writeConfig({ url: base, authMode: key ? 'key' : 'none', key: encryptKey(key) });
  keyInjectedFor = null;
  createMain();
  return { ok: true, message: 'Saved' };
});
ipcMain.handle('setup:login', async (_e, { url, username, password }) => {
  const base = normalizeUrl(url);
  if (!base) return { ok: false, message: 'Enter a server URL' };
  try {
    await login(base, username, password);
    writeConfig({ url: base, authMode: 'session' });
    keyInjectedFor = null;
    createMain();
    return { ok: true, message: 'Logged in' };
  } catch (e) {
    return { ok: false, message: e.message || String(e) };
  }
});

app.whenReady().then(() => {
  buildMenu();
  const c = readConfig();
  if (c.url && (c.authMode || 'none') !== 'none') createMain();
  else createSetup();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const cfg = readConfig();
      if (cfg.url && (cfg.authMode || 'none') !== 'none') createMain();
      else createSetup();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
