'use strict';
// Standalone mode (SPEC-COMPANION-STANDALONE-MODE-001).
//
// The local Harness is the farm app started with FARM_MODE=standalone: it
// binds loopback on a random port, keeps its own data dir and publishes
// {url, token, pid} in a 0600 runtime file there. The companion and the TUI
// (`lrf --local`) both attach through that file, so one local profile serves
// both. Plain Node on purpose: unit-testable without Electron.

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');

const RUNTIME_FILE = 'standalone-runtime.json';
const SIDECAR_FILE = 'sidecar.json';
const EXIT_ALREADY_RUNNING = 3;
const START_TIMEOUT_MS = 120000;

const LOCATION_FILE = 'location.json';

// Mirrors src/standalone.py default_data_dir() and tui/standalone.go.
function defaultDataDir(env = process.env, platform = process.platform, home = os.homedir()) {
  if (platform === 'win32') return path.join(env.APPDATA || home, 'LlamaHarnessApp');
  if (platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'LlamaHarnessApp');
  }
  return path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'llama-harness-app');
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; }
}

// The folder the user chose at install (data/ and runtime/ live in it). A
// tiny pointer in the default location is all that stays on the system
// drive; the TUI and the desktop app both follow it.
function installRoot(env = process.env, platform = process.platform, home = os.homedir()) {
  const loc = readJson(path.join(defaultDataDir(env, platform, home), LOCATION_FILE));
  return loc && typeof loc.root === 'string' ? loc.root : '';
}

function setInstallRoot(root, env = process.env, platform = process.platform, home = os.homedir()) {
  const dir = defaultDataDir(env, platform, home);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, LOCATION_FILE);
  fs.writeFileSync(file + '.tmp', JSON.stringify({ root: String(root) }, null, 2), { mode: 0o600 });
  fs.renameSync(file + '.tmp', file);
}

function dataDir(env = process.env, platform = process.platform, home = os.homedir()) {
  const override = String(env.LLAMA_FARM_DATA_DIR || '').trim();
  if (override) return override;
  const root = installRoot(env, platform, home);
  return root ? path.join(root, 'data') : defaultDataDir(env, platform, home);
}

function runtimeDir(env = process.env, platform = process.platform, home = os.homedir()) {
  const override = String(env.LLAMA_HARNESS_RUNTIME_DIR || '').trim();
  if (override) return override;
  const root = installRoot(env, platform, home);
  return root ? path.join(root, 'runtime') : path.join(dataDir(env, platform, home), 'runtime');
}

function readRuntime(dir) {
  const r = readJson(path.join(dir, RUNTIME_FILE));
  if (!r || !r.url || !r.token) return null;
  return r;
}

// Only plain http on a loopback host is ever trusted as the sidecar.
function isLoopbackHttp(url) {
  try {
    const u = new URL(String(url || ''));
    return u.protocol === 'http:' &&
      ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) && !!u.port;
  } catch (_) { return false; }
}

function probe(url, token, timeoutMs = 3000) {
  return new Promise((resolve) => {
    if (!isLoopbackHttp(url)) { resolve(false); return; }
    let req;
    try {
      req = http.get(String(url).replace(/\/+$/, '') + '/api/assistant/config', {
        headers: { Authorization: 'Bearer ' + token }, timeout: timeoutMs,
      }, (res) => { res.resume(); resolve(res.statusCode === 200); });
    } catch (_) { resolve(false); return; }
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
  });
}

// Small JSON call to the local Harness API with its launch token.
// Resolves {status, data}; status 0 means it could not be reached.
function call(conn, method, apiPath, body = null, timeoutMs = 30000) {
  return new Promise((resolve) => {
    if (!conn || !isLoopbackHttp(conn.url)) { resolve({ status: 0, data: null }); return; }
    const payload = body == null ? null : JSON.stringify(body);
    const headers = { Authorization: 'Bearer ' + conn.token };
    if (payload != null) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    let req;
    try {
      req = http.request(String(conn.url).replace(/\/+$/, '') + apiPath,
        { method, headers, timeout: timeoutMs }, (res) => {
          let text = '';
          res.setEncoding('utf8');
          res.on('data', (c) => { text += c; });
          res.on('end', () => {
            let data = null;
            try { data = JSON.parse(text || 'null'); } catch (_) {}
            resolve({ status: res.statusCode || 0, data });
          });
        });
    } catch (_) { resolve({ status: 0, data: null }); return; }
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, data: null }); });
    req.on('error', () => resolve({ status: 0, data: null }));
    req.end(payload == null ? undefined : payload);
  });
}

function exists(p) {
  try { fs.accessSync(p); return true; } catch (_) { return false; }
}

// Spec §10 resolution order:
//   1. LLAMA_FARM_SIDECAR (whitespace-split command)
//   2. bundled <resources>/sidecar/llama-harness-service[.exe] (packaged builds)
//   3. a dev checkout: this repo's farm/ (or a sibling ../Llama-RPC-Farm) with a .venv
function resolveSidecar({ env = process.env, resourcesPath = '', appDir = __dirname,
  platform = process.platform, downloaded = null } = {}) {
  const override = String(env.LLAMA_FARM_SIDECAR || '').trim();
  if (override) return { argv: override.split(/\s+/), cwd: '', source: 'env' };
  const exe = platform === 'win32' ? 'llama-harness-service.exe' : 'llama-harness-service';
  if (resourcesPath) {
    const bundled = path.join(resourcesPath, 'sidecar', exe);
    if (exists(bundled)) return { argv: [bundled], cwd: path.dirname(bundled), source: 'bundled' };
  }
  if (downloaded) return downloaded;
  // a development checkout: this repo's local/ (appDir is desktop/ or desktop/lib).
  // Never the farm repo: without local mode it would start a full farm.
  for (const root of [path.resolve(appDir, '..', 'local'),
    path.resolve(appDir, '..', '..', 'local')]) {
    const py = platform === 'win32'
      ? path.join(root, '.venv', 'Scripts', 'python.exe')
      : path.join(root, '.venv', 'bin', 'python');
    const entry = path.join(root, 'src', 'app.py');
    // a checkout without standalone support would ignore FARM_MODE and
    // start a full farm, so require src/standalone.py
    if (exists(py) && exists(entry) && exists(path.join(root, 'src', 'standalone.py'))) return { argv: [py, entry], cwd: root, source: 'checkout' };
  }
  return null;
}

// Record how to start the sidecar so `lrf --local` can start the same one.
function writeSidecarSpec(dir, spec) {
  if (!spec || !Array.isArray(spec.argv) || !spec.argv.length || spec.source === 'env') return;
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const file = path.join(dir, SIDECAR_FILE);
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ argv: spec.argv, cwd: spec.cwd || '' }, null, 2),
      { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (_) {}
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A live sidecar is stale when it runs from an older copy of the bundled
// executable than the one now installed: the runtime file's `started` (unix
// seconds) is before the executable's mtime. Only the bundled build is
// checked; a TUI/dev checkout sidecar is never replaced from here.
function isStale(live, spec) {
  // Any spec whose executable is newer than the running sidecar (a bundled
  // upgrade OR a freshly downloaded service for a new app version) makes the
  // live one stale. Previously only bundled builds were checked, so an
  // upgrade kept re-attaching to the OLD downloaded service.
  if (!live || !spec || !Array.isArray(spec.argv) || !spec.argv.length) return false;
  const started = Number(live.started) || 0;
  if (!started || !live.pid) return false;
  let mtime = 0;
  try { mtime = fs.statSync(spec.argv[0]).mtimeMs / 1000; } catch (_) { return false; }
  return mtime > started + 1;
}

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e && e.code === 'EPERM'; }
}

// Stop a sidecar this process did not start (its pid is in the runtime file)
// and wait for it to go, so the data-dir lock is free for the new one.
async function retire(live, timeoutMs = 10000) {
  const pid = Number(live.pid) || 0;
  if (!pid || pid === process.pid) return;
  try { process.kill(pid, 'SIGTERM'); } catch (_) {}
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && alive(pid)) await sleep(200);
  if (alive(pid)) { try { process.kill(pid, 'SIGKILL'); } catch (_) {} await sleep(500); }
}

// attach() returns {url, token, child}. child is set only when this call
// started the sidecar: the caller owns it and stops it on quit; a sidecar
// someone else started (the TUI, another launch) is left running.
async function attach({ dir = dataDir(), spec = null, timeoutMs = START_TIMEOUT_MS,
  log = () => {} } = {}) {
  const live = readRuntime(dir);
  if (live && await probe(live.url, live.token)) {
    // The sidecar outlives the window (detached, unref'd) and serves the UI,
    // so after an app update the old one would keep serving the old UI.
    // Replace it when the bundled build is newer than the running process.
    if (!isStale(live, spec)) return { url: live.url, token: live.token, child: null, pid: Number(live.pid) || 0 };
    log('standalone: running sidecar pid ' + live.pid + ' predates the installed build; restarting it');
    await retire(live);
  }
  if (!spec) {
    throw Object.assign(new Error('The local Harness service is not installed yet. ' +
      '(Developers: build local/ or set LLAMA_FARM_SIDECAR.)'), { code: 'NO_SERVICE' });
  }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeSidecarSpec(dir, spec);
  const token = crypto.randomBytes(32).toString('base64url');
  const logPath = path.join(dir, 'sidecar.log');
  let out = 'ignore';
  try { out = fs.openSync(logPath, 'a', 0o600); } catch (_) {}
  const child = spawn(spec.argv[0], spec.argv.slice(1), {
    cwd: spec.cwd || undefined,
    env: Object.assign({}, process.env, {
      FARM_MODE: 'standalone', LLAMA_FARM_DATA_DIR: dir, FARM_STANDALONE_TOKEN: token,
      LLAMA_HARNESS_RUNTIME_DIR: runtimeDir(),
    }),
    stdio: ['ignore', out, out],
    windowsHide: true,
    // Windows console apps get a new visible console when detached; only use
    // detachment on Unix, where it does not create a window.
    detached: process.platform !== 'win32',
  });
  // A sidecar started here should survive an Electron crash; the companion
  // still stops it explicitly on a normal quit and reattaches on restart.
  try { child.unref(); } catch (_) {}
  if (typeof out === 'number') { try { fs.closeSync(out); } catch (_) {} }
  let exitCode = null;
  let spawnError = null;
  child.on('exit', (code) => { exitCode = code == null ? -1 : code; });
  child.on('error', (e) => { spawnError = e; exitCode = -1; });
  log('standalone: started sidecar pid ' + child.pid);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(400);
    if (exitCode === EXIT_ALREADY_RUNNING) {
      // another client won the start race: wait (up to the same deadline,
      // a first start can take ~30s) and attach to its sidecar
      const r = readRuntime(dir);
      if (r && await probe(r.url, r.token)) return { url: r.url, token: r.token, child: null };
      continue;
    }
    if (exitCode !== null) {
      throw new Error(spawnError
        ? 'Could not start the local Harness: ' + spawnError.message
        : `The local Harness exited (code ${exitCode}). See ${logPath}`);
    }
    const r = readRuntime(dir);
    if (r && r.token === token && await probe(r.url, r.token)) {
      return { url: r.url, token: r.token, child };
    }
  }
  stop(child);
  throw new Error(`The local Harness did not start in ${Math.round(timeoutMs / 1000)}s. See ${logPath}`);
}

function stop(child) {
  if (!child || child.exitCode !== null) return;
  try { child.kill('SIGTERM'); } catch (_) {}
  const t = setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) {} }, 5000);
  if (t.unref) t.unref();
}

module.exports = {
  RUNTIME_FILE, SIDECAR_FILE, EXIT_ALREADY_RUNNING,
  LOCATION_FILE, defaultDataDir, installRoot, setInstallRoot, dataDir, runtimeDir,
  readRuntime, isLoopbackHttp, probe, resolveSidecar, writeSidecarSpec, attach, stop,
  isStale, call,
};
