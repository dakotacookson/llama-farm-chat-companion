const $ = (id) => document.getElementById(id);
const statusEl = $('status');
const buttons = ['connect', 'noauth', 'login'].map((id) => $(id));

function setStatus(msg, cls) {
  statusEl.textContent = msg || '';
  statusEl.className = cls || '';
}
function busy(on) {
  buttons.forEach((b) => { b.disabled = on; });
}

async function init() {
  try {
    const c = await window.companion.current();
    if (c.url) $('url').value = c.url;
    if (c.hasKey) $('key').placeholder = '•••• saved — leave blank to keep';
  } catch (_) {}
}

async function connect(withKey) {
  const url = $('url').value.trim();
  if (!url) { setStatus('Enter a server URL', 'bad'); return; }
  const key = withKey ? $('key').value.trim() : '';
  busy(true);
  setStatus('Connecting…');
  try {
    if (withKey && key) {
      const t = await window.companion.test(url, key);
      if (!t.ok) { setStatus(t.message, 'bad'); busy(false); return; }
    }
    const r = await window.companion.connect(url, key);
    if (!r.ok) { setStatus(r.message, 'bad'); busy(false); return; }
    setStatus('Connected', 'ok');
  } catch (e) {
    setStatus(e.message || String(e), 'bad');
    busy(false);
  }
}

async function login() {
  const url = $('url').value.trim();
  const u = $('username').value.trim();
  const p = $('password').value;
  if (!url) { setStatus('Enter a server URL', 'bad'); return; }
  if (!u || !p) { setStatus('Enter username and password', 'bad'); return; }
  busy(true);
  setStatus('Logging in…');
  try {
    const r = await window.companion.login(url, u, p);
    if (!r.ok) { setStatus(r.message, 'bad'); busy(false); return; }
    setStatus('Logged in', 'ok');
  } catch (e) {
    setStatus(e.message || String(e), 'bad');
    busy(false);
  }
}

$('connect').addEventListener('click', () => connect(true));
$('noauth').addEventListener('click', () => connect(false));
$('login').addEventListener('click', login);
$('key').addEventListener('keydown', (e) => { if (e.key === 'Enter') connect(true); });
$('password').addEventListener('keydown', (e) => { if (e.key === 'Enter') login(); });
init();
