const $ = (id) => document.getElementById(id);
const statusEl = $('status');
let state = { mode: 'setup' };

function setStatus(msg, cls) {
  statusEl.textContent = msg || '';
  statusEl.className = 'status' + (cls ? ' ' + cls : '');
}
function setBusy(on, msg) {
  ['connect', 'test', 'login', 'noauth'].forEach((id) => {
    const b = $(id);
    if (b) b.disabled = on;
  });
  if (msg) setStatus(msg);
}
function normalizeUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  return s.replace(/\/+$/, '');
}
function showTab(name) {
  document.querySelectorAll('.tabs button').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === name);
  });
  $('pane-key').hidden = name !== 'key';
  $('pane-login').hidden = name !== 'login';
}
document.querySelectorAll('.tabs button').forEach((b) => {
  b.addEventListener('click', () => showTab(b.dataset.tab));
});
$('reveal').addEventListener('click', () => {
  const k = $('key');
  const show = k.type === 'password';
  k.type = show ? 'text' : 'password';
  $('reveal').textContent = show ? 'hide' : 'show';
});

async function connect() {
  const url = normalizeUrl($('url').value);
  const key = $('key').value.trim();
  if (!url) { setStatus('Enter a server URL', 'bad'); return; }
  setBusy(true, 'Connecting…');
  try {
    const r = await window.companion.connect(url, key, $('harness').checked, $('workspace').value.trim(), $('tlsPin').value.trim());
    if (!r.ok) { setStatus(r.message || 'Connection failed', 'bad'); setBusy(false); }
  } catch (e) {
    setStatus(e.message || String(e), 'bad');
    setBusy(false);
  }
}
async function test() {
  const url = normalizeUrl($('url').value);
  const key = $('key').value.trim();
  if (!url) { setStatus('Enter a server URL', 'bad'); return; }
  setBusy(true, 'Testing…');
  try {
    const r = await window.companion.test(url, key, $('tlsPin').value.trim());
    setStatus(r.message || (r.ok ? 'Connected' : 'Failed'), r.ok ? 'ok' : 'bad');
  } catch (e) {
    setStatus(e.message || String(e), 'bad');
  }
  setBusy(false);
}
async function login() {
  const url = normalizeUrl($('url').value);
  const u = $('username').value.trim();
  const p = $('password').value;
  if (!url) { setStatus('Enter a server URL', 'bad'); return; }
  if (!u || !p) { setStatus('Enter username and password', 'bad'); return; }
  setBusy(true, 'Signing in…');
  try {
    const r = await window.companion.login(url, u, p, $('harness').checked, $('workspace').value.trim(), $('tlsPin').value.trim());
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
    const r = await window.companion.connect(url, '', $('harness').checked, $('workspace').value.trim(), $('tlsPin').value.trim());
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
$('connect').addEventListener('click', connect);
$('pair-copy')?.addEventListener('click', async () => {
  const link = window.companion.pairLink({
    url: normalizeUrl($('url').value),
    key: $('key').value.trim(),
    harness: $('harness').checked,
    workspace: $('workspace').value.trim(),
    pin: $('tlsPin').value.trim(),
  });
  try {
    await navigator.clipboard.writeText(link);
    setStatus('Pairing link copied', 'ok');
  } catch (_) { setStatus(link, 'ok'); }
});
$('test').addEventListener('click', test);
$('login').addEventListener('click', login);
$('noauth').addEventListener('click', noauth);
$('key').addEventListener('keydown', (e) => { if (e.key === 'Enter') connect(); });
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
    $('tbHost').textContent = state.host || state.url || '';
    $('tbStatus').textContent = state.loading ? 'Loading…' : 'Connected';
    $('tbDot').classList.toggle('on', !state.loading);
    if (state.accent) document.documentElement.style.setProperty('--accent', state.accent);
    if (state.view) setView(state.view);
  }
  if (m === 'setup') {
    if (state.url && !$('url').value) $('url').value = state.url;
    if (state.hasKey) $('key').placeholder = '•••• saved — leave blank to keep';
    if (state.harness !== undefined && $('harness')) $('harness').checked = state.harness !== false;
    if (state.workspace !== undefined && $('workspace') && !$('workspace').value) $('workspace').value = state.workspace || '';
    if (state.pin && $('tlsPin') && !$('tlsPin').value) $('tlsPin').value = state.pin;
    if (state.pair) {
      if (!$('url').value && state.pair.url) $('url').value = state.pair.url;
      if (!$('key').value && state.pair.key) $('key').value = state.pair.key;
      if (!$('workspace').value && state.pair.workspace) $('workspace').value = state.pair.workspace;
      if (!$('tlsPin').value && state.pair.pin) $('tlsPin').value = state.pair.pin;
      if ($('harness')) $('harness').checked = state.pair.harness !== false;
    }
    if (state.authMode === 'session') showTab('login');
    if (state.secure === false) {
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
  if (s && s.url) $('url').value = s.url;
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
