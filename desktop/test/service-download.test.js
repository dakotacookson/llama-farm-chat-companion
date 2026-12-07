'use strict';
// The local-mode service download, end to end against a fake release server:
// signed checksums are required, and only a verified archive is installed.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const sd = require('../lib/service-download');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'svc-'));
const ASSET = 'llama-harness-service-linux-amd64.tar.gz';
const EXE = 'llama-harness-service';

function makeArchive() {
  const src = tmp();
  fs.writeFileSync(path.join(src, EXE), '#!/bin/sh\necho ok\n');
  fs.mkdirSync(path.join(src, '_internal'));
  fs.writeFileSync(path.join(src, '_internal', 'lib.txt'), 'x');
  const out = path.join(tmp(), ASSET);
  execFileSync('tar', ['-czf', out, '-C', src, '.']);
  return fs.readFileSync(out);
}

// serves /tags/release-<v> plus the assets; `files` maps asset name -> Buffer
function serve(files, version) {
  const server = http.createServer((req, res) => {
    const base = `http://127.0.0.1:${server.address().port}`;
    if (req.url === `/releases/tags/release-${version}`) {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ tag_name: 'release-' + version, assets: Object.keys(files).map((name) => ({
        name, size: files[name].length, browser_download_url: `${base}/dl/${name}` })) }));
      return;
    }
    const m = req.url.match(/^\/dl\/(.+)$/);
    if (m && files[m[1]]) { res.setHeader('content-length', files[m[1]].length); res.end(files[m[1]]); return; }
    res.statusCode = 404; res.end('{}');
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}

function signedRelease(archive, { key, listed = true } = {}) {
  const hash = crypto.createHash('sha256').update(archive).digest('hex');
  const sums = Buffer.from((listed ? `${hash}  ./${ASSET}\n` : '') + `${'0'.repeat(64)}  ./other.exe\n`);
  return { [ASSET]: archive, 'SHA256SUMS.txt': sums, 'SHA256SUMS.sig': crypto.sign(null, sums, key) };
}

const keys = crypto.generateKeyPairSync('ed25519');
const PUB = keys.publicKey.export({ type: 'spki', format: 'pem' });

async function run(files, version, opts = {}) {
  const server = await serve(files, version);
  try {
    return await sd.download({ userData: opts.userData || tmp(), version, platform: 'linux', arch: 'x64',
      api: `http://127.0.0.1:${server.address().port}/releases`, publicKey: PUB });
  } finally {
    server.close();
  }
}

test('a signed release installs the service for this version', { skip: process.platform === 'win32' }, async () => {
  const ud = tmp();
  const spec = await run(signedRelease(makeArchive(), { key: keys.privateKey }), '9.9.9', { userData: ud });
  assert.equal(spec.source, 'downloaded');
  assert.ok(fs.existsSync(path.join(sd.serviceDir(ud, '9.9.9'), EXE)));
  assert.ok(fs.existsSync(path.join(sd.serviceDir(ud, '9.9.9'), '_internal', 'lib.txt')));
  assert.deepEqual(fs.readdirSync(path.join(ud, 'service')), ['9.9.9'], 'no temp files left behind');
});

test('a bad signature is refused and nothing is installed', async () => {
  const ud = tmp();
  const other = crypto.generateKeyPairSync('ed25519');
  await assert.rejects(run(signedRelease(makeArchive(), { key: other.privateKey }), '9.9.9', { userData: ud }),
    /signature is invalid/);
  assert.equal(fs.existsSync(sd.serviceDir(ud, '9.9.9')), false);
});

test('an archive missing from the signed sums is refused', async () => {
  await assert.rejects(run(signedRelease(makeArchive(), { key: keys.privateKey, listed: false }), '9.9.9'),
    /not in the signed checksums/);
});

test('a release without signed sums is refused', async () => {
  await assert.rejects(run({ [ASSET]: makeArchive() }, '9.9.9'), /no signed checksums/);
});

test('a version with no release says so plainly', async () => {
  await assert.rejects(run({}, '1.2.3'), /has no local Harness service to download/);
});

test('unsafe archive paths are caught', () => {
  assert.deepEqual(sd.unsafeEntries('./a\n./_internal/b\n'), []);
  assert.deepEqual(sd.unsafeEntries('./a\n../evil\n/etc/x\nC:/w\nok/../../x\n'),
    ['../evil', '/etc/x', 'C:/w', 'ok/../../x']);
});
