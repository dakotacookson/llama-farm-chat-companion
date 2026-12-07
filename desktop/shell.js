const $ = (id) => document.getElementById(id);
const statusEl = $('status');
let state = { mode: 'setup' };

function setStatus(msg, cls) {
  statusEl.textContent = msg || '';
  statusEl.className = 'status' + (cls ? ' ' + cls : '');
}
function setBusy(on, msg) {
  ['login', 'noauth', 'startLocal'].forEach((id) => {
    const b = $(id);
    if (b) b.disabled = on;
  });
  if (msg) setStatus(msg);
}
function normalizeUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  return s.replace(/\/+$/, '');
}

async function login() {
  const url = normalizeUrl($('url').value);
  const u = $('username').value.trim();
  const p = $('password').value;
  if (!url) { setStatus('Enter a server URL', 'bad'); return; }
  if (!u || !p) { setStatus('Enter username and password', 'bad'); return; }
  setBusy(true, 'Signing in…');
  try {
    const stay = $('stayLocalRow').style.display !== 'none' && $('stayLocal').checked;
    const r = await window.companion.login(url, u, p, $('harness').checked, $('workspace').value.trim(), '', stay);
    if (r.ok && r.synced) { setStatus(r.message, 'ok'); setBusy(false); }
    if (!r.ok) { setStatus(r.message || 'Login failed', 'bad'); setBusy(false); }
  } catch (e) {
    setStatus(e.message || String(e), 'bad');
    setBusy(false);
  }
}
async function noauth() {
  const url = normalizeUrl($('url').value);
  if (!url) { setStatus('Enter a server URL', 'bad'); return; }
  setBusy(true, 'Connecting…');
  try {
    const r = await window.companion.connect(url, '', $('harness').checked, $('workspace').value.trim(), '');
    if (!r.ok) { setStatus(r.message || 'Connection failed', 'bad'); setBusy(false); }
  } catch (e) {
    setStatus(e.message || String(e), 'bad');
    setBusy(false);
  }
}
$('workspaceBrowse').addEventListener('click', async () => {
  try {
    const p = await window.companion.pickWorkspace();
    if (p) $('workspace').value = p;
  } catch (e) { setStatus(e.message || String(e), 'bad'); }
});
// Use locally | Connect to a farm (SPEC-COMPANION-STANDALONE-MODE-001).
let setupTab = '';
const SETUP_COPY = {
  local: ['Use the Harness on this computer',
    'No farm and no login. Chats, memory and agents stay in a private local profile on this computer. Connect to a farm later; your local data comes with you on first sync.'],
  connect: ['Connect to your farm', 'Enter the farm URL and sign in.'],
};
function showSetupTab(tab) {
  setupTab = tab;
  $('tabLocal').classList.toggle('active', tab === 'local');
  $('tabConnect').classList.toggle('active', tab === 'connect');
  $('tabLocal').setAttribute('aria-selected', String(tab === 'local'));
  $('tabConnect').setAttribute('aria-selected', String(tab === 'connect'));
  $('paneLocal').hidden = tab !== 'local';
  $('paneConnect').hidden = tab !== 'connect';
  $('noauth').style.display = tab === 'connect' ? '' : 'none';
  $('setupTitle').textContent = SETUP_COPY[tab][0];
  $('setupSub').textContent = SETUP_COPY[tab][1];
  setStatus('');
}
// "Starting…" progress, shown for any local start (button, tray, menu,
// toolbar, app launch): the main process reports it as state.localStarting.
let localTimer = null;
function showLocalStarting(on) {
  if (on && !localTimer) {
    const t0 = Date.now();
    setBusy(true, 'Starting the local Harness… (first start can take a minute)');
    localTimer = setInterval(() => {
      const s = Math.round((Date.now() - t0) / 1000);
      setStatus(`Starting the local Harness… ${s}s (first start can take a minute)`, 'warn');
    }, 1000);
  } else if (!on && localTimer) {
    clearInterval(localTimer);
    localTimer = null;
    setBusy(false);
    setStatus('');
  }
}
async function useLocal() {
  showLocalStarting(true);
  try {
    const r = await window.companion.useLocal($('harness').checked, $('workspace').value.trim());
    if (!r || !r.ok) {
      showLocalStarting(false);
      if (!(r && r.cancelled)) setStatus((r && r.message) || 'Could not start the local Harness', 'bad');
    }
  } catch (e) {
    showLocalStarting(false);
    setStatus(e.message || String(e), 'bad');
  }
}
$('tabLocal').addEventListener('click', () => showSetupTab('local'));
$('tabConnect').addEventListener('click', () => showSetupTab('connect'));
$('startLocal').addEventListener('click', useLocal);
$('login').addEventListener('click', login);
$('noauth').addEventListener('click', noauth);
$('password').addEventListener('keydown', (e) => { if (e.key === 'Enter') login(); });

async function refreshNode() {
  const el = $('nodeStatus');
  const btn = $('installNode');
  if (!el) return;
  try {
    const st = await window.companion.nodeStatus();
    if (st.ok) {
      el.textContent = st.bundled
        ? 'Bundled Node.js ' + st.version + ' installed.'
        : 'System Node.js + npm found.';
      el.className = 'hint';
      if (btn) btn.style.display = 'none';
    } else if (st.android) {
      el.textContent = 'Android uses the companion app; Node.js is not required here.';
      el.className = 'hint';
      if (btn) btn.style.display = 'none';
    } else {
      el.textContent = 'Node.js and npm are required for plugins. Not found on this machine.';
      el.className = 'hint status-warn';
      if (btn) btn.style.display = '';
    }
  } catch (e) {
    el.textContent = 'Could not check Node.js: ' + (e.message || e);
  }
}
$('installNode')?.addEventListener('click', async () => {
  const el = $('nodeStatus');
  const btn = $('installNode');
  if (btn) { btn.disabled = true; btn.textContent = 'Installing…'; }
  if (el) { el.textContent = 'Downloading Node.js…'; el.className = 'hint'; }
  try {
    const st = await window.companion.installNode();
    if (el) el.textContent = st.ok ? 'Node.js ' + st.version + ' installed.' : 'Install completed, but npm was not found.';
    await refreshNode();
  } catch (e) {
    if (el) el.textContent = 'Install failed: ' + (e.message || e);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Install Node.js'; }
  }
});

function renderState() {
  const m = state.mode || 'setup';
  if (m !== 'setup') showLocalStarting(false);
  document.body.classList.toggle('connected', m === 'connected');
  document.body.classList.toggle('error', m === 'error');
  document.body.classList.toggle('blocked', m === 'blocked');
  $('errorView').hidden = m !== 'error';
  if (m === 'error') $('errMsg').textContent = state.message || 'The farm did not respond.';
  if (m === 'blocked') {
    $('blockedMsg').textContent = state.message || 'Your account does not include the Harness. Contact your farm administrator to grant Harness access.';
    $('blockedHost').textContent = state.host || state.url || '';
    $('tbHost').textContent = state.host || state.url || '';
    $('tbStatus').textContent = 'No chat access';
    $('tbDot').classList.remove('on');
  }
  if (m === 'connected') {
    // fallback = the farm dropped and we kept going locally
    const fb = !!(state.local && state.fallback);
    // While the farm is unreachable the button opens the farm login (URL
    // prefilled), e.g. to switch https <-> http after a farm TLS change.
    $('tbMode').textContent = fb ? (state.farmBack ? 'Back to farm' : 'Farm settings…')
      : (state.local ? 'Connect to a farm' : 'Use locally');
    $('tbMode').dataset.mode = fb ? (state.farmBack ? 'fallback' : 'local') : (state.local ? 'local' : 'farm');
    $('tbMode').classList.toggle('attention', fb && !!state.farmBack);
    $('tbMode').disabled = false;
    $('tbMode').title = fb ? (state.farmBack ? 'The farm is reachable again. Your local changes sync before switching.'
      : 'The farm is not answering; you keep working locally and changes sync when it is back. Open the farm login to check the URL (https/http).')
      : 'Switch between this computer and a farm';
    $('tbHost').textContent = state.host || state.url || '';
    $('tbStatus').textContent = state.loading ? 'Loading…'
      : fb ? (state.farmBack ? 'Farm is back · syncing' : 'Farm offline · working locally')
      : (state.local ? 'Running' : 'Connected');
    $('tbDot').classList.toggle('on', !state.loading);
    if (state.accent) document.documentElement.style.setProperty('--accent', state.accent);
    if (state.view) setView(state.view);
  }
  if (m === 'setup') {
    // The choice shows until a farm is saved (first run), or when it was
    // asked for (/login, menu). A saved-farm user sees the farm form as before.
    // Always offer both: a saved farm must never hide the way back to
    // local mode. A saved-farm user just starts on the Connect tab.
    $('modeTabs').hidden = false;
    if (state.setupTab) showSetupTab(state.setupTab);
    else if (!setupTab) showSetupTab(state.savedFarm ? 'connect' : 'local');
    if (state.localError) { showLocalStarting(false); setStatus(state.localError, 'bad'); setBusy(false); }
    else showLocalStarting(!!state.localStarting);
    if (state.url && !state.local && !$('url').value) $('url').value = state.url;
    if (state.local && state.farmUrl && !$('url').value) $('url').value = state.farmUrl;
    $('stayLocalRow').style.display = state.local ? '' : 'none';
    $('stayLocalHint').style.display = state.local ? '' : 'none';
    if (state.harness !== undefined && $('harness')) $('harness').checked = state.harness !== false;
    if (state.workspace !== undefined && $('workspace') && !$('workspace').value) $('workspace').value = state.workspace || '';
    if (state.pair) {
      if (!$('url').value && state.pair.url) $('url').value = state.pair.url;
      if (!$('workspace').value && state.pair.workspace) $('workspace').value = state.pair.workspace;
      if ($('harness')) $('harness').checked = state.pair.harness !== false;
    }
    if (state.secure === false && setupTab === 'connect') {
      setStatus('This OS has no secure key store; the key is stored less safely.', 'warn');
    }
  }
}

window.companion.onState((s) => {
  state = Object.assign({}, state, s || {});
  renderState();
});

refreshNode();
window.companion.current().then((s) => {
  state = Object.assign({}, state, s || {});
  if (s && s.url && !s.local) $('url').value = s.url;
  renderState();
}).catch(() => {});

function _notifTime(ts) {
  try { return new Date(Number(ts) || 0).toLocaleString(); } catch (_) { return ""; }
}

function renderNotifications(items) {
  const host = $('notifList');
  if (!host) return;
  const list = Array.isArray(items) ? items : [];
  if (!list.length) {
    host.innerHTML = '<div class="hint">No notifications yet.</div>';
    return;
  }
  host.innerHTML = list.map((n) => `
    <div class="notif-card" data-notif-id="${String(n.id || '')}">
      <div class="notif-main">
        <div class="notif-name">${((n.name || n.title || 'Automation') + '').replace(/[<>&]/g, '')}</div>
        <div class="notif-sum">${((n.summary || n.message || n.status || '') + '').replace(/[<>&]/g, '')}</div>
        <div class="notif-meta">${((n.status || '') + ' · ' + (n.outcome || '') + ' · ' + _notifTime(n.ts)).replace(/[<>&]/g, '')}</div>
      </div>
      <div class="notif-actions">
        <button type="button" class="small" data-notif-open>Open chat</button>
        <button type="button" class="small" data-notif-dismiss>Dismiss</button>
      </div>
    </div>`).join("");
  host.querySelectorAll("[data-notif-id]").forEach((card) => {
    const n = list.find(x => String(x.id) === card.dataset.notifId);
    card.querySelector("[data-notif-open]")?.addEventListener("click", async () => {
      await window.companion.openNotification(n);
      setView('chat');
    });
    card.querySelector("[data-notif-dismiss]")?.addEventListener("click", async () => {
      renderNotifications(await window.companion.removeNotification(card.dataset.notifId));
    });
  });
}

async function loadNotifications() {
  try { renderNotifications(await window.companion.notifications()); }
  catch (_) { renderNotifications([]); }
}

function setView(view) {
  const chat = view === 'chat';
  const theme = view === 'theme';
  const notif = view === 'notifications';
  $('tbViewChat').classList.toggle('active', chat);
  $('tbViewTheme').classList.toggle('active', theme);
  $('tbViewNotifications').classList.toggle('active', notif);
  $('tbViewChat').setAttribute('aria-selected', chat ? 'true' : 'false');
  $('tbViewTheme').setAttribute('aria-selected', theme ? 'true' : 'false');
  $('tbViewNotifications').setAttribute('aria-selected', notif ? 'true' : 'false');
  document.body.classList.toggle('alerts-open', notif);
  try { window.companion.setView(view); } catch (_) {}
  if (notif) loadNotifications();
}
$('tbViewChat').addEventListener('click', () => {
  setView('chat');
  window.companion.openChat();
});
$('tbViewTheme').addEventListener('click', () => {
  setView('theme');
  window.companion.openTheme();
});
$('tbViewNotifications').addEventListener('click', () => {
  setView('notifications');
  loadNotifications();
});
$('notifClear').addEventListener('click', async () => {
  renderNotifications(await window.companion.clearNotifications());
});
window.companion.onNotifications((items) => {
  if (document.body.classList.contains('alerts-open')) renderNotifications(items);
});
$('errRetry').addEventListener('click', () => window.companion.reload());
$('errSetup').addEventListener('click', () => window.companion.openSetup());

document.getElementById('blockedRetry')?.addEventListener('click', () => window.companion.reload());
document.getElementById('blockedSetup')?.addEventListener('click', () => window.companion.openSetup());

const tbUpdate = document.getElementById('tbUpdate');
if (tbUpdate) tbUpdate.addEventListener('click', async () => {
  tbUpdate.disabled = true;
  tbUpdate.textContent = 'Checking…';
  try { await window.companion.runUpdate(); }
  finally { tbUpdate.disabled = false; tbUpdate.textContent = 'Update'; }
});

// Toolbar: switch between this computer (local) and a farm at any time.
$('tbMode').addEventListener('click', async () => {
  const b = $('tbMode');
  if (b.dataset.mode === 'fallback') {
    b.disabled = true;
    b.textContent = 'Syncing…';
    try { await window.companion.backToFarm(); } finally { b.disabled = false; }
    return;
  }
  if (b.dataset.mode === 'local') {
    window.companion.openSetup('connect');
    return;
  }
  b.disabled = true;
  b.textContent = 'Starting local…';
  try {
    // keep the saved harness/workspace choices (undefined = unchanged)
    const r = await window.companion.useLocal(state.harness !== false, undefined);
    if (r && !r.ok && !r.cancelled) alert(r.message || 'Could not start the local Harness');
  } finally {
    b.disabled = false;
  }
});
