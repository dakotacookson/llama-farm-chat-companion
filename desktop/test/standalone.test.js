'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const sa = require('../lib/standalone');

const FAKE = path.join(__dirname, '..', 'test-fixtures', 'fake-sidecar.js');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lfsa-'));

test('dataDir matches the farm and TUI defaults', () => {
  assert.equal(sa.dataDir({ LLAMA_FARM_DATA_DIR: '/x/y' }, 'linux', '/h'), '/x/y');
  assert.equal(sa.dataDir({}, 'linux', '/h'), path.join('/h', '.config', 'llama-harness-app'));
  assert.equal(sa.dataDir({ XDG_CONFIG_HOME: '/c' }, 'linux', '/h'), path.join('/c', 'llama-harness-app'));
  assert.equal(sa.dataDir({}, 'darwin', '/h'),
    path.join('/h', 'Library', 'Application Support', 'LlamaHarnessApp'));
  assert.equal(sa.dataDir({ APPDATA: 'C:/AD' }, 'win32', '/h'), path.join('C:/AD', 'LlamaHarnessApp'));
});

test('only plain-http loopback URLs count as the sidecar', () => {
  assert.equal(sa.isLoopbackHttp('http://127.0.0.1:5000'), true);
  assert.equal(sa.isLoopbackHttp('http://localhost:5000'), true);
  assert.equal(sa.isLoopbackHttp('http://[::1]:5000'), true);
  assert.equal(sa.isLoopbackHttp('https://127.0.0.1:5000'), false);
  assert.equal(sa.isLoopbackHttp('http://10.0.0.5:8199'), false);
  assert.equal(sa.isLoopbackHttp('http://127.0.0.1.nip.io:1'), false);
});

test('resolveSidecar: env, bundled, downloaded, then this repo\'s local/ (never the farm repo)', () => {
  assert.deepEqual(sa.resolveSidecar({ env: { LLAMA_FARM_SIDECAR: 'py app.py' } }).argv, ['py', 'app.py']);
  const res = tmp();
  fs.mkdirSync(path.join(res, 'sidecar'));
  fs.writeFileSync(path.join(res, 'sidecar', 'llama-harness-service'), '');
  const dl = { argv: ['/x/llama-harness-service'], cwd: '/x', source: 'downloaded' };
  const b = sa.resolveSidecar({ env: {}, resourcesPath: res, platform: 'linux', appDir: '/nowhere/desktop', downloaded: dl });
  assert.equal(b.source, 'bundled');
  assert.equal(sa.resolveSidecar({ env: {}, platform: 'linux', appDir: '/nowhere/desktop', downloaded: dl }).source,
    'downloaded');
  const repo = tmp();
  const appDir = path.join(repo, 'desktop');
  // a farm checkout beside the repo is never used (it would start a full farm)
  const farm = path.join(path.dirname(repo), 'Llama-RPC-Farm');
  for (const root of [farm, path.join(repo, 'local')]) {
    fs.mkdirSync(path.join(root, '.venv', 'bin'), { recursive: true });
    fs.mkdirSync(path.join(root, 'src'), { recursive: true });
    fs.writeFileSync(path.join(root, '.venv', 'bin', 'python'), '');
    fs.writeFileSync(path.join(root, 'src', 'app.py'), '');
  }
  fs.writeFileSync(path.join(farm, 'src', 'standalone.py'), '');
  assert.equal(sa.resolveSidecar({ env: {}, platform: 'linux', appDir }), null,
    'local/ without src/standalone.py is not a local service');
  fs.writeFileSync(path.join(repo, 'local', 'src', 'standalone.py'), '');
  const c = sa.resolveSidecar({ env: {}, platform: 'linux', appDir });
  assert.equal(c.source, 'checkout');
  assert.equal(c.cwd, path.join(repo, 'local'));
  assert.equal(sa.resolveSidecar({ env: {}, platform: 'linux', appDir: '/nowhere/desktop' }), null);
});

test('attach starts the sidecar, writes sidecar.json, and owns the child', async () => {
  const dir = tmp();
  const spec = { argv: [process.execPath, FAKE], cwd: '', source: 'checkout' };
  const conn = await sa.attach({ dir, spec, timeoutMs: 15000 });
  try {
    assert.match(conn.url, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.ok(conn.token.length >= 32);
    assert.ok(conn.child, 'a sidecar this call started is returned for the caller to stop');
    assert.equal(await sa.probe(conn.url, conn.token), true);
    assert.equal(await sa.probe(conn.url, 'wrong'), false);
    const recorded = JSON.parse(fs.readFileSync(path.join(dir, sa.SIDECAR_FILE), 'utf8'));
    assert.deepEqual(recorded.argv, spec.argv, 'TUI can start the same sidecar');
    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(path.join(dir, sa.SIDECAR_FILE)).mode & 0o077, 0);
    }
    // a second client attaches to the live sidecar instead of starting one
    const again = await sa.attach({ dir, spec: null, timeoutMs: 5000 });
    assert.equal(again.url, conn.url);
    assert.equal(again.child, null);
  } finally {
    sa.stop(conn.child);
  }
});

test('isStale: any newer executable makes the running sidecar stale (bundled or downloaded)', () => {
  const dir = tmp();
  const exe = path.join(dir, 'llama-harness-service.exe');
  fs.writeFileSync(exe, '');
  const now = Math.floor(Date.now() / 1000);
  const bundled = { argv: [exe], source: 'bundled' };
  assert.equal(sa.isStale({ pid: 1, started: now - 3600 }, bundled), true);
  assert.equal(sa.isStale({ pid: 1, started: now + 60 }, bundled), false);
  assert.equal(sa.isStale({ pid: 1, started: now - 3600 }, { argv: [exe], source: 'downloaded' }), true);
  assert.equal(sa.isStale({ pid: 1, started: now - 3600 }, { argv: [exe], source: 'checkout' }), true);
  assert.equal(sa.isStale({ pid: 1 }, bundled), false, 'no start time: keep it');
  assert.equal(sa.isStale({ pid: 1, started: now - 3600 }, null), false);
  assert.equal(sa.isStale({ pid: 1, started: now - 3600 }, { argv: [path.join(dir, 'gone')], source: 'bundled' }), false);
});

test('attach replaces a sidecar left running from an older install', async () => {
  const dir = tmp();
  const first = await sa.attach({ dir, spec: { argv: [process.execPath, FAKE], cwd: '', source: 'checkout' }, timeoutMs: 15000 });
  let second = null;
  try {
    // pretend the running sidecar started long before the installed build
    const rt = path.join(dir, sa.RUNTIME_FILE);
    const doc = JSON.parse(fs.readFileSync(rt, 'utf8'));
    doc.started = 1;
    fs.writeFileSync(rt, JSON.stringify(doc));
    second = await sa.attach({ dir, spec: { argv: [process.execPath, FAKE], cwd: '', source: 'bundled' }, timeoutMs: 15000 });
    assert.ok(second.child, 'a fresh sidecar was started');
    assert.notEqual(second.url, first.url);
    assert.equal(await sa.probe(first.url, first.token, 1000), false, 'the old sidecar is gone');
  } finally {
    sa.stop(first.child);
    if (second) sa.stop(second.child);
  }
});

test('attach adopts a sidecar another client won the race for (exit 3)', async () => {
  const dir = tmp();
  const srv = http.createServer((req, res) => {
    res.writeHead(req.headers.authorization === 'Bearer theirs' ? 200 : 401); res.end('{}');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}`;
  // no runtime yet when attach starts; the winner publishes it while we spawn
  const spec = { argv: [process.execPath, '-e',
    `require('fs').writeFileSync(${JSON.stringify(path.join(dir, sa.RUNTIME_FILE))},` +
    `JSON.stringify({url:${JSON.stringify(url)},token:'theirs'}));process.exit(3)`], source: 'env' };
  try {
    const conn = await sa.attach({ dir, spec, timeoutMs: 10000 });
    assert.equal(conn.url, url);
    assert.equal(conn.token, 'theirs');
    assert.equal(conn.child, null, 'never stop a sidecar someone else started');
  } finally { srv.close(); }
});

test('attach reports a sidecar that fails to start', async () => {
  const dir = tmp();
  const prev = process.env.FAKE_SIDECAR_EXIT;
  process.env.FAKE_SIDECAR_EXIT = '1';
  try {
    await assert.rejects(sa.attach({ dir, spec: { argv: [process.execPath, FAKE] }, timeoutMs: 10000 }),
      /exited \(code 1\)/);
  } finally {
    if (prev === undefined) delete process.env.FAKE_SIDECAR_EXIT; else process.env.FAKE_SIDECAR_EXIT = prev;
  }
});

test('attach without a sidecar explains how to get one', async () => {
  await assert.rejects(sa.attach({ dir: tmp(), spec: null, timeoutMs: 1000 }), /LLAMA_FARM_SIDECAR/);
});

test('main-local.js never saves the per-launch sidecar URL', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'main-local.js'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(js, /function writeConfig\(cfg\) \{\n  cfg = Object.assign\(\{\}, cfg\);\n  delete cfg.url;/);
  assert.doesNotMatch(js, /farm sign-in|login\(base|pairBackground|syncNow/);
});

test('setup has a folder step and a component installer', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'shell-local.html'), 'utf8');
  assert.match(html, /<div class="pane" id="paneService" hidden>/);
  assert.match(html, /<div class="pane" id="paneFolder" hidden>/);
  assert.match(html, /<div class="pane" id="paneInstall" hidden>/);
  assert.match(html, /id="installBtn"/);
  // local mode never signs in to a farm; it only offers the switch back
  assert.doesNotMatch(html, /id="(url|username|password)"/);
  assert.equal((html.match(/Connect to a farm instead/g) || []).length, 2);
});

test('install root: a pointer in the default dir moves data and runtime', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-home-'));
  const env = { XDG_CONFIG_HOME: path.join(home, '.config') };
  assert.equal(sa.installRoot(env, 'linux', home), '');
  assert.equal(sa.dataDir(env, 'linux', home), path.join(home, '.config', 'llama-harness-app'));
  sa.setInstallRoot('/mnt/big/LlamaHarness', env, 'linux', home);
  assert.equal(sa.installRoot(env, 'linux', home), '/mnt/big/LlamaHarness');
  assert.equal(sa.dataDir(env, 'linux', home), path.join('/mnt/big/LlamaHarness', 'data'));
  assert.equal(sa.runtimeDir(env, 'linux', home), path.join('/mnt/big/LlamaHarness', 'runtime'));
  // an explicit data dir still wins
  assert.equal(sa.dataDir(Object.assign({ LLAMA_FARM_DATA_DIR: '/x' }, env), 'linux', home), '/x');
});

test('stage-sidecar copies the one-folder build and requires the executable', () => {
  const { stage } = require('../scripts/stage-sidecar');
  const from = tmp(); const to = path.join(tmp(), 'sidecar');
  assert.throws(() => stage({ from, to, platform: 'linux', log: () => {} }), /no llama-harness-service/);
  fs.writeFileSync(path.join(from, 'llama-harness-service'), '#!/bin/sh\n');
  fs.mkdirSync(path.join(from, '_internal', 'licenses'), { recursive: true });
  fs.writeFileSync(path.join(from, '_internal', 'licenses', 'THIRD_PARTY_NOTICES.txt'), 'x');
  const r = stage({ from, to, platform: 'linux', log: () => {} });
  assert.equal(r.notices, true);
  if (process.platform !== 'win32') assert.ok(fs.statSync(r.exe).mode & 0o100, 'executable');
  const spec = sa.resolveSidecar({ env: {}, resourcesPath: path.dirname(to), appDir: '/nonexistent', platform: 'linux' });
  assert.equal(spec.argv[0], r.exe, 'the packaged app resolves the staged sidecar');
});

test('electron-builder ships the sidecar only when it is staged', () => {
  const cfgPath = require.resolve('../electron-builder.config.js');
  delete require.cache[cfgPath];
  const has = require(cfgPath).extraResources.some((e) => e.to === 'sidecar');
  const staged = fs.existsSync(path.join(__dirname, '..', 'resources', 'sidecar', 'llama-harness-service'));
  assert.equal(has, staged);
});
