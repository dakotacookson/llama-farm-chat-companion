#!/usr/bin/env node
'use strict';
// Stage the local Harness sidecar (SPEC-COMPANION-STANDALONE-MODE-001 §10)
// into resources/sidecar so `npm run dist` ships it. The sidecar is the
// PyInstaller one-folder build of Llama-RPC-Farm's packaging/sidecar.spec:
//
//   (farm)   python packaging/build_catalogs.py && python packaging/license_inventory.py
//            pyinstaller packaging/sidecar.spec          -> dist/sidecar/
//   (here)   node scripts/stage-sidecar.js [--from ../../Llama-RPC-Farm/dist/sidecar]
//
// lib/standalone.js resolveSidecar() finds it at <resources>/sidecar/llama-harness-service[.exe].
const fs = require('fs');
const path = require('path');

function arg(name, dflt) {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}

function stage({ from, to, platform = process.platform, log = console.log } = {}) {
  const exe = platform === 'win32' ? 'llama-harness-service.exe' : 'llama-harness-service';
  if (!fs.existsSync(path.join(from, exe))) {
    throw new Error(`no ${exe} in ${from}; build packaging/sidecar.spec first`);
  }
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true });
  if (platform !== 'win32') fs.chmodSync(path.join(to, exe), 0o755);
  const notices = ['_internal/licenses/THIRD_PARTY_NOTICES.txt', 'licenses/THIRD_PARTY_NOTICES.txt']
    .some((p) => fs.existsSync(path.join(to, p)));
  if (!notices) log('warning: sidecar has no THIRD_PARTY_NOTICES.txt (run license_inventory.py before pyinstaller)');
  log(`staged ${from} -> ${to}`);
  return { exe: path.join(to, exe), notices };
}

module.exports = { stage };

if (require.main === module) {
  const here = path.join(__dirname, '..');
  try {
    stage({
      from: path.resolve(arg('--from', path.join(here, '..', '..', 'Llama-RPC-Farm', 'dist', 'sidecar'))),
      to: path.join(here, 'resources', 'sidecar'),
    });
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
