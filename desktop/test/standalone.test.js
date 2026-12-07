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
  assert.equal(sa.dataDir({}, 'linux', '/h'), path.join('/h', '.config', 'llama-farm-standalone'));
  assert.equal(sa.dataDir({ XDG_CONFIG_HOME: '/c' }, 'linux', '/h'), path.join('/c', 'llama-farm-standalone'));
  assert.equal(sa.dataDir({}, 'darwin', '/h'),
    path.join('/h', 'Library', 'Application Support', 'LlamaFarmStandalone'));
  assert.equal(sa.dataDir({ APPDATA: 'C:/AD' }, 'win32', '/h'), path.join('C:/AD', 'LlamaFarmStandalone'));
});

test('only plain-http loopback URLs count as the sidecar', () => {
  assert.equal(sa.isLoopbackHttp('http://127.0.0.1:5000'), true);
  assert.equal(sa.isLoopbackHttp('http://localhost:5000'), true);
  assert.equal(sa.isLoopbackHttp('http://[::1]:5000'), true);
  assert.equal(sa.isLoopbackHttp('https://127.0.0.1:5000'), false);
  assert.equal(sa.isLoopbackHttp('http://10.0.0.5:8199'), false);
  assert.equal(sa.isLoopbackHttp('http://127.0.0.1.nip.io:1'), false);
});

test('resolveSidecar: env override, then bundled, then sibling checkout', () => {
  assert.deepEqual(sa.resolveSidecar({ env: { LLAMA_FARM_SIDECAR: 'py app.py' } }).argv, ['py', 'app.py']);
  const res = tmp();
  fs.mkdirSync(path.join(res, 'sidecar'));
  fs.writeFileSync(path.join(res, 'sidecar', 'llama-farm'), '');
  const b = sa.resolveSidecar({ env: {}, resourcesPath: res, platform: 'linux', appDir: '/nowhere/desktop' });
  assert.equal(b.source, 'bundled');
  const parent = tmp();
  const farm = path.join(parent, 'Llama-RPC-Farm');
  fs.mkdirSync(path.join(farm, '.venv', 'bin'), { recursive: true });
  fs.mkdirSync(path.join(farm, 'src'));
  fs.writeFileSync(path.join(farm, '.venv', 'bin', 'python'), '');
  fs.writeFileSync(path.join(farm, 'src', 'app.py'), '');
  const appDir = path.join(parent, 'llama-farm-chat-companion', 'desktop');
  assert.equal(sa.resolveSidecar({ env: {}, platform: 'linux', appDir }), null,
    'a checkout without src/standalone.py would start a full farm');
  fs.writeFileSync(path.join(farm, 'src', 'standalone.py'), '');
  const c = sa.resolveSidecar({ env: {}, platform: 'linux',
    appDir: path.join(parent, 'llama-farm-chat-companion', 'desktop') });
  assert.equal(c.source, 'checkout');
  assert.equal(c.cwd, farm);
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

test('isStale: only a bundled build newer than the running sidecar', () => {
  const dir = tmp();
  const exe = path.join(dir, 'llama-farm.exe');
  fs.writeFileSync(exe, '');
  const now = Math.floor(Date.now() / 1000);
  const bundled = { argv: [exe], source: 'bundled' };
  assert.equal(sa.isStale({ pid: 1, started: now - 3600 }, bundled), true);
  assert.equal(sa.isStale({ pid: 1, started: now + 60 }, bundled), false);
  assert.equal(sa.isStale({ pid: 1, started: now - 3600 }, { argv: [exe], source: 'checkout' }), false);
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

test('syncStatus / syncNow talk to the local Harness with its token', async () => {
  const dir = tmp();
  const conn = await sa.attach({ dir, spec: { argv: [process.execPath, FAKE], cwd: '', source: 'checkout' }, timeoutMs: 15000 });
  try {
    const st = await sa.syncStatus(conn);
    assert.equal(st.paired, true);
    assert.equal(st.syncs, 0);
    const r = await sa.syncNow(conn);
    assert.equal(r.ok, true);
    assert.equal((await sa.syncStatus(conn)).syncs, 1);
    assert.equal(await sa.syncStatus({ url: conn.url, token: 'wrong' }), null);
    assert.equal(await sa.syncStatus({ url: 'http://example.com:1', token: 'x' }), null, 'never off loopback');
  } finally {
    sa.stop(conn.child);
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

test('main.js keeps the sidecar connection out of the saved farm config', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(js, /function writeConfig\(cfg\) \{\n  if \(localConn\)/);
  assert.match(js, /if \(!p \|\| !key \|\| localConn\) return;/, 'shared auth never gets the launch token');
  assert.match(js, /if \(handleModeUrl\(url\)\) return;/, '/login and /local are intercepted, not opened externally');
});

test('setup card reuses the existing segmented control', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'shell.html'), 'utf8');
  assert.match(html, /<div class="tabs" id="modeTabs"/);
  assert.match(html, /id="tabLocal" class="active">Use locally</);
  assert.match(html, /id="tabConnect">Connect to a farm</);
  assert.match(html, /<div class="pane" id="paneLocal" hidden>/);
  assert.match(html, /<button type="button" class="btn primary" id="startLocal">/);
});

test('pair posts the farm credentials to the local Harness with its token', async () => {
  const seen = [];
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      seen.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(body) });
      const ok = req.headers.authorization === 'Bearer tok';
      res.writeHead(ok ? 200 : 403, { 'content-type': 'application/json' });
      res.end(JSON.stringify(ok ? { paired: true, farm: 'farm.example' } : { detail: 'the farm rejected this key' }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + srv.address().port;
  try {
    const r = await sa.pair({ url, token: 'tok' }, { url: 'https://farm.example', key: 'k1', pin: 'AA:BB' });
    assert.deepEqual(r, { ok: true, status: { paired: true, farm: 'farm.example' } });
    assert.deepEqual(seen[0], { url: '/api/standalone/sync/pair', auth: 'Bearer tok',
      body: { url: 'https://farm.example', key: 'k1', pin: 'AA:BB' } });
    const bad = await sa.pair({ url, token: 'wrong' }, { url: 'https://farm.example', key: 'k' });
    assert.deepEqual(bad, { ok: false, message: 'the farm rejected this key' });
    const off = await sa.pair({ url: 'http://10.0.0.5:1', token: 't' }, { url: 'x', key: 'k' });
    assert.equal(off.ok, false, 'never sends credentials to a non-loopback address');
  } finally { srv.close(); }
});

test('stage-sidecar copies the one-folder build and requires the executable', () => {
  const { stage } = require('../scripts/stage-sidecar');
  const from = tmp(); const to = path.join(tmp(), 'sidecar');
  assert.throws(() => stage({ from, to, platform: 'linux', log: () => {} }), /no llama-farm/);
  fs.writeFileSync(path.join(from, 'llama-farm'), '#!/bin/sh\n');
  fs.mkdirSync(path.join(from, '_internal', 'licenses'), { recursive: true });
  fs.writeFileSync(path.join(from, '_internal', 'licenses', 'THIRD_PARTY_NOTICES.txt'), 'x');
  const r = stage({ from, to, platform: 'linux', log: () => {} });
  assert.equal(r.notices, true);
  assert.ok(fs.statSync(r.exe).mode & 0o100, 'executable');
  const spec = sa.resolveSidecar({ env: {}, resourcesPath: path.dirname(to), appDir: '/nonexistent', platform: 'linux' });
  assert.equal(spec.argv[0], r.exe, 'the packaged app resolves the staged sidecar');
});

test('electron-builder ships the sidecar only when it is staged', () => {
  const cfgPath = require.resolve('../electron-builder.config.js');
  delete require.cache[cfgPath];
  const has = require(cfgPath).extraResources.some((e) => e.to === 'sidecar');
  const staged = fs.existsSync(path.join(__dirname, '..', 'resources', 'sidecar', 'llama-farm'));
  assert.equal(has, staged);
});
