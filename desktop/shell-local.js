const $ = (id) => document.getElementById(id);
const statusEl = $('status');
let state = { mode: 'starting' };
const GB = 1024 ** 3;

function setStatus(msg, cls) {
  statusEl.textContent = msg || '';
  statusEl.className = 'status' + (cls ? ' ' + cls : '');
}
function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
function gb(bytes) { return (bytes / GB).toFixed(bytes < 10 * GB ? 1 : 0) + ' GB'; }
function showPane(id) {
  for (const p of ['paneStarting', 'paneService', 'paneFolder', 'paneInstall']) $(p).hidden = p !== id;
}

// ---------- step 1: the install folder ----------
let folderTimer = null;
async function refreshFolder() {
  const p = $('folder').value.trim();
  if (!p) { $('folderInfo').textContent = ''; $('folderNext').disabled = true; return; }
  const info = await window.companion.folderInfo(p);
  const el = $('folderInfo');
  if (!info.writable) {
    el.textContent = 'This folder cannot be written to.';
  } else if (info.free < info.min) {
    el.textContent = gb(info.free) + ' free on this drive; at least ' + gb(info.min) + ' is needed.';
  } else {
    el.textContent = gb(info.free) + ' free on this drive.';
  }
  el.className = 'space' + (info.ok ? '' : ' bad');
  $('folderNext').disabled = !info.ok;
}
$('folder').addEventListener('input', () => {
  clearTimeout(folderTimer);
  folderTimer = setTimeout(refreshFolder, 250);
});
$('folderBrowse').addEventListener('click', async () => {
  const p = await window.companion.pickFolder();
  if (p) { $('folder').value = p; refreshFolder(); }
});
$('folderNext').addEventListener('click', async () => {
  $('folderNext').disabled = true;
  setStatus('Preparing the folder and starting the Harness…', 'warn');
  const r = await window.companion.chooseFolder($('folder').value.trim());
  if (!r.ok) { setStatus(r.message || 'Could not use that folder', 'bad'); $('folderNext').disabled = false; return; }
  setStatus('');
});

// ---------- step 2: components ----------
let comps = [];
let freeBytes = 0;
let installing = false;
const live = {};   // id -> {state, pct, error, action, url}
const ACTIONS = {
  retry: 'Retry',
  restart: 'Restart required',
  relogin: 'Log out and back in',
  manual: 'Get it manually',
};

function compRow(c) {
  const st = live[c.id] || {};
  const done = c.installed || st.state === 'ok';
  const running = st.state === 'run';
  const failed = st.state === 'bad';
  const label = done ? 'Installed' : running ? (st.pct != null ? st.pct.toFixed(0) + '%' : 'Installing…')
    : failed ? 'Failed' : (c.mb ? (c.mb >= 1000 ? (c.mb / 1000).toFixed(1) + ' GB' : c.mb + ' MB') : '');
  const cls = done ? 'ok' : running ? 'run' : failed ? 'bad' : '';
  const needs = (c.needs || []).map((n) => (comps.find((x) => x.id === n) || {}).label || n);
  const detail = c.detail + (needs.length ? ' · needs ' + needs.join(', ') : '') + (c.optional ? ' · optional' : '');
  const act = failed ? `<div class="act on"><span>${esc(st.error || 'Install failed')}</span>` +
    (st.action === 'manual' && st.url ? `<button type="button" class="small" data-open="${esc(st.url)}">Download page</button>` : '') +
    (st.action !== 'manual' ? `<button type="button" class="small" data-retry="${esc(c.id)}">${esc(st.action === 'retry' || !st.action ? 'Retry' : ACTIONS[st.action] + ' · Retry')}</button>` : '') +
    '</div>' : '<div class="act"></div>';
  return `<div class="comp${running ? ' running' : ''}" data-id="${esc(c.id)}">
    <input type="checkbox" ${done ? 'checked disabled' : (c._sel ? 'checked' : '')} ${installing ? 'disabled' : ''} aria-label="${esc(c.label)}">
    <div class="cn">${esc(c.label)}</div><div class="cs ${cls}">${esc(label)}</div>
    <div class="cd">${esc(detail)}</div>
    <div class="bar"><i style="width:${running && st.pct != null ? st.pct : 0}%"></i></div>${act}</div>`;
}

function selectedIds() {
  return comps.filter((c) => c._sel && !c.installed && (live[c.id] || {}).state !== 'ok').map((c) => c.id);
}

function renderComps() {
  const host = $('compList');
  host.innerHTML = comps.map(compRow).join('');
  host.querySelectorAll('.comp input[type=checkbox]').forEach((box) => {
    box.addEventListener('change', () => {
      const c = comps.find((x) => x.id === box.closest('.comp').dataset.id);
      c._sel = box.checked;
      // a component needs its dependencies: select them too
      if (box.checked) for (const n of c.needs || []) { const d = comps.find((x) => x.id === n); if (d) d._sel = true; }
      renderComps();
    });
  });
  host.querySelectorAll('[data-retry]').forEach((b) => b.addEventListener('click', () => runInstall([b.dataset.retry])));
  host.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => window.companion.openExternal(b.dataset.open)));
  const need = comps.filter((c) => selectedIds().includes(c.id)).reduce((t, c) => t + (c.mb || 0), 0) * 1024 * 1024;
  const sp = $('spaceInfo');
  const short = need + 2 * GB > freeBytes;
  sp.textContent = need ? `Selected: about ${gb(need)} · ${gb(freeBytes)} free in the install folder`
    : `${gb(freeBytes)} free in the install folder`;
  sp.className = 'space' + (short && need ? ' bad' : '');
  $('installBtn').disabled = installing || !selectedIds().length || (short && need > 0);
  $('finishBtn').disabled = installing;
  const missing = comps.filter((c) => !c.optional && !c.installed && (live[c.id] || {}).state !== 'ok');
  $('finishBtn').textContent = missing.length ? 'Skip for now' : 'Open the Harness';
}

async function loadComps() {
  $('compList').innerHTML = '<div class="hint">Loading…</div>';
  const r = await window.companion.components();
  if (!r || !r.ok) { setStatus((r && r.message) || 'Could not read the components', 'bad'); return; }
  freeBytes = r.free_bytes || 0;
  const keep = Object.fromEntries(comps.map((c) => [c.id, c._sel]));
  comps = (r.components || []).map((c) => Object.assign(c, {
    _sel: c.id in keep ? keep[c.id] : !c.installed && !c.optional,
  }));
  for (const c of comps) {
    if (c.last_error && !c.installed && !live[c.id]) live[c.id] = { state: 'bad', error: c.last_error, action: 'retry' };
  }
  $('installSub').textContent = 'Everything goes into ' + (r.root || 'your install folder') +
    '. Optional items can be added later from Components.';
  renderComps();
}

function logLine(text) {
  const el = $('instLog');
  el.classList.add('on');
  el.textContent = (el.textContent + text + '\n').split('\n').slice(-80).join('\n');
  el.scrollTop = el.scrollHeight;
}

window.companion.onSetupEvent((ev) => {
  const c = comps.find((x) => x.id === ev.id);
  if (!c) return;
  const st = live[ev.id] || (live[ev.id] = {});
  if (ev.event === 'start') { st.state = 'run'; st.pct = null; logLine('— ' + (ev.label || c.label)); }
  else if (ev.event === 'progress') { if (ev.pct != null) st.pct = ev.pct; if (ev.message) logLine(ev.message); }
  else if (ev.event === 'log' && ev.message) logLine(ev.message);
  else if (ev.event === 'done') {
    Object.assign(st, { state: ev.ok ? 'ok' : 'bad', error: ev.error || '', action: ev.action || '', url: ev.url || '' });
    if (ev.ok) { c.installed = true; c._sel = false; }
    logLine(ev.ok ? '✓ ' + c.label : '✗ ' + c.label + ': ' + (ev.error || 'failed'));
  }
  renderComps();
});

async function runInstall(ids) {
  if (installing || !ids.length) return;
  installing = true;
  for (const id of ids) delete live[id];
  setStatus('Installing… you can keep this window open; downloads can take a while.', 'warn');
  renderComps();
  try {
    const r = await window.companion.install(ids);
    const bad = Object.values((r && r.results) || {}).filter((x) => !x.ok);
    if (r && r.message && !r.results) setStatus(r.message, 'bad');
    else if (bad.some((x) => x.action === 'restart')) setStatus('Restart your computer to finish, then open Llama Harness again: setup continues here.', 'warn');
    else if (bad.length) setStatus(bad.length + ' component(s) did not install. Fix them or skip for now.', 'bad');
    else setStatus('Done.', 'ok');
  } finally {
    installing = false;
    await loadComps();
  }
}
$('installBtn').addEventListener('click', () => runInstall(selectedIds()));
$('finishBtn').addEventListener('click', async () => {
  $('finishBtn').disabled = true;
  setStatus('Setting the defaults and opening the Harness…', 'warn');
  const r = await window.companion.finishSetup();
  if (r && !r.ok) { setStatus(r.message || 'Could not open the Harness', 'bad'); $('finishBtn').disabled = false; }
  else setStatus('');
});

// ---------- state ----------
let startTimer = null;
function renderState() {
  const m = state.mode || 'starting';
  document.body.classList.toggle('connected', m === 'connected');
  document.body.classList.toggle('error', m === 'error');
  $('errorView').hidden = m !== 'error';
  $('setup').hidden = m === 'connected' || m === 'error';
  if (m === 'error') $('errMsg').textContent = state.message || 'The local Harness did not respond.';
  clearInterval(startTimer);
  if (m === 'starting') {
    showPane('paneStarting');
    const t0 = Date.now();
    startTimer = setInterval(() => { $('startingMsg').textContent = 'Starting… ' + Math.round((Date.now() - t0) / 1000) + 's'; }, 1000);
  }
  if (m === 'setup-service') {
    showPane('paneService');
    $('serviceErr').textContent = state.error || '';
    $('serviceDownload').disabled = false;
    $('serviceDownload').textContent = state.error ? 'Try again' : 'Download';
    renderServiceProgress();
  }
  if (m === 'setup-folder') {
    showPane('paneFolder');
    if (!$('folder').value) { $('folder').value = state.suggested || ''; refreshFolder(); }
  }
  if (m === 'setup-install') {
    showPane('paneInstall');
    if (!installing) loadComps();
  }
  if (m === 'connected') {
    $('tbHost').textContent = state.host || 'This computer';
    $('tbStatus').textContent = state.loading ? 'Loading…' : 'Running';
    $('tbDot').classList.toggle('on', !state.loading);
    if (state.accent) document.documentElement.style.setProperty('--accent', state.accent);
  }
}
let lastMode = '';
window.companion.onState((s) => {
  state = Object.assign({}, s || {});
  const changed = state.mode !== lastMode;
  lastMode = state.mode;
  if (changed || state.mode === 'connected' || state.mode === 'error') renderState();
  else if (state.mode === 'setup-service') renderServiceProgress();
});
window.companion.state().then((s) => { state = Object.assign({}, s || {}); lastMode = state.mode; renderState(); }).catch(() => {});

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
$('errRetry').addEventListener('click', () => { state = { mode: 'starting' }; renderState(); window.companion.retry(); });
$('errSetup').addEventListener('click', () => window.companion.openSetup());
$('tbSetup').addEventListener('click', () => window.companion.openSetup());

const tbUpdate = document.getElementById('tbUpdate');
if (tbUpdate) tbUpdate.addEventListener('click', async () => {
  tbUpdate.disabled = true;
  tbUpdate.textContent = 'Checking…';
  try { await window.companion.runUpdate(); }
  finally { tbUpdate.disabled = false; tbUpdate.textContent = 'Update'; }
});


$('useFarm').addEventListener('click', () => window.companion.switchMode('farm'));

function renderServiceProgress() {
  const p = state.serviceProgress;
  if (!p) { $('serviceMsg').textContent = ''; return; }
  $('serviceDownload').disabled = true;
  const mb = (b) => Math.round((b || 0) / 1048576) + ' MB';
  $('serviceMsg').textContent = (p.message || '') + (p.total ? ` ${mb(p.done)} of ${mb(p.total)} (${p.pct}%)` : '');
}
$('serviceDownload').addEventListener('click', async () => {
  $('serviceDownload').disabled = true;
  $('serviceErr').textContent = '';
  await window.companion.downloadService();
});
$('serviceFarm').addEventListener('click', () => window.companion.switchMode('farm'));
