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
    const r = await window.companion.connect(url, key, $('harness').checked, $('workspace').value.trim());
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
    const r = await window.companion.test(url, key);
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
    const r = await window.companion.login(url, u, p, $('harness').checked, $('workspace').value.trim());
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
    const r = await window.companion.connect(url, '', $('harness').checked, $('workspace').value.trim());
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

function renderState() {
  const m = state.mode || 'setup';
  document.body.classList.toggle('connected', m === 'connected');
  document.body.classList.toggle('error', m === 'error');
  $('errorView').hidden = m !== 'error';
  if (m === 'error') $('errMsg').textContent = state.message || 'The farm did not respond.';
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
    if (state.pair) {
      if (!$('url').value && state.pair.url) $('url').value = state.pair.url;
      if (!$('key').value && state.pair.key) $('key').value = state.pair.key;
      if (!$('workspace').value && state.pair.workspace) $('workspace').value = state.pair.workspace;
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

window.companion.current().then((s) => {
  state = Object.assign({}, state, s || {});
  if (s && s.url) $('url').value = s.url;
  renderState();
}).catch(() => {});

function setView(view) {
  const chat = view !== 'theme';
  $('tbViewChat').classList.toggle('active', chat);
  $('tbViewTheme').classList.toggle('active', !chat);
  $('tbViewChat').setAttribute('aria-selected', chat ? 'true' : 'false');
  $('tbViewTheme').setAttribute('aria-selected', chat ? 'false' : 'true');
}
$('tbViewChat').addEventListener('click', () => {
  setView('chat');
  window.companion.openChat();
});
$('tbViewTheme').addEventListener('click', () => {
  setView('theme');
  window.companion.openTheme();
});
$('errRetry').addEventListener('click', () => window.companion.reload());
$('errSetup').addEventListener('click', () => window.companion.openSetup());
