'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const mode = require('../lib/mode');
const hi = require('../lib/harness-install');
const sd = require('../lib/service-download');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mode-'));

test('mode: unset on first run, then saved; unknown values refused', () => {
  const d = tmp();
  mode.init(d);
  assert.equal(mode.current(), '');
  mode.set('local');
  assert.equal(mode.current(), 'local');
  mode.set('farm');
  assert.equal(mode.current(), 'farm');
  assert.throws(() => mode.set('both'));
  fs.writeFileSync(path.join(d, 'mode.json'), '{"mode":"weird"}');
  assert.equal(mode.current(), '', 'a bad file reads as unset (farm half, connect screen)');
});

test('entry point starts exactly one half', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(js, /require\('\.\/main-local'\)/);
  assert.match(js, /require\('\.\/main-farm'\)/);
  assert.match(js, /if \(mode\.current\(\) === 'local'\)[\s\S]*\} else \{/);
  // local mode keeps its own Electron profile
  assert.match(js, /app\.setPath\('userData', path\.join\(app\.getPath\('appData'\), 'Llama Harness'\)\)/);
});

test('the TUI: farm = harness, local = harness-local, lrf follows the mode', () => {
  hi.setVariant('farm');
  assert.equal(path.basename(hi.installPath('linux')), 'harness');
  assert.equal(path.basename(hi.aliasPath('linux')), 'lrf');
  hi.setVariant('local');
  assert.equal(path.basename(hi.installPath('linux')), 'harness-local');
  assert.equal(path.basename(hi.installPath('win32')), 'harness-local.exe');
  assert.equal(path.basename(hi.aliasPath('win32')), 'lrf.exe');
  assert.equal(path.dirname(hi.installPath('linux')), path.dirname(hi.aliasPath('linux')));
  hi.setVariant('farm');
});

test('local TUI never downloads the farm TUI', async () => {
  hi.setVariant('local');
  try {
    if (hi.bundledHarnessPath()) return; // a staged local build is present
    await assert.rejects(hi.installHarness(), /no local terminal app/);
  } finally {
    hi.setVariant('farm');
  }
});

test('downloaded service: names per OS/CPU and lookup per app version', () => {
  assert.equal(sd.assetName('win32', 'x64'), 'llama-harness-service-windows-amd64.tar.gz');
  assert.equal(sd.assetName('darwin', 'arm64'), 'llama-harness-service-darwin-arm64.tar.gz');
  assert.equal(sd.assetName('linux', 'arm64'), 'llama-harness-service-linux-arm64.tar.gz');
  assert.equal(sd.assetName('linux', 'ia32'), '');
  const ud = tmp();
  assert.equal(sd.installedSpec(ud, '3.1.0'), null);
  const dir = sd.serviceDir(ud, '3.1.0');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, sd.EXE), '');
  assert.equal(sd.installedSpec(ud, '3.1.0').source, 'downloaded');
  assert.equal(sd.installedSpec(ud, '3.2.0'), null, 'another version needs its own download');
});

test('lrf runs the local TUI (the mode launcher) whenever it is installed, in both modes', () => {
  const d = tmp();
  const farm = path.join(d, 'harness');
  fs.writeFileSync(farm, 'f');
  assert.equal(hi.aliasTarget(farm), farm, 'farm-only install: lrf is the farm TUI');
  fs.writeFileSync(path.join(d, process.platform === 'win32' ? 'harness-local.exe' : 'harness-local'), 'l');
  assert.equal(path.basename(hi.aliasTarget(farm)).replace('.exe', ''), 'harness-local');
});

test('installer installs the terminal commands and removes them on a real uninstall', () => {
  const nsh = fs.readFileSync(path.join(__dirname, '..', 'build', 'installer.nsh'), 'utf8');
  assert.match(nsh, /!macro customInstall[\s\S]*tui-setup\.ps1/);
  assert.match(nsh, /!macro customUnInstall\s+\$\{ifNot\} \$\{isUpdated\}[\s\S]*'lrf\.exe','lrf\.cmd','harness\.exe','harness-local\.exe'/);
  const ps = fs.readFileSync(path.join(__dirname, '..', 'build', 'tui-setup.ps1'), 'utf8');
  assert.match(ps, /Copy-Item -Force \$local \(Join-Path \$dir 'harness-local\.exe'\)/);
  assert.match(ps, /Remove-Item -Force -ErrorAction SilentlyContinue \(Join-Path \$dir 'lrf\.cmd'\)/);
  const pkg = require('../package.json');
  assert.ok(pkg.build.extraResources.some((r) => r.to === 'tui-setup.ps1'));
});

test('installer closes the app, service and terminals by executable path, from 64-bit PowerShell', () => {
  const nsh = fs.readFileSync(path.join(__dirname, '..', 'build', 'installer.nsh'), 'utf8');
  assert.match(nsh, /!macro customCheckAppRunning[\s\S]*stop-app\.ps1[\s\S]*-InstDir "\$INSTDIR"/);
  assert.match(nsh, /Sysnative\\WindowsPowerShell/);
  const stop = fs.readFileSync(path.join(__dirname, '..', 'build', 'stop-app.ps1'), 'utf8');
  assert.match(stop, /Win32_Process/);
  // Get-Process .Path is empty for 64-bit processes in the 32-bit installer
  for (const f of ['installer.nsh', 'stop-app.ps1', 'tui-setup.ps1']) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'build', f), 'utf8')
      .split('\n').filter((l) => !/^\s*[;#]/.test(l)).join('\n');
    assert.doesNotMatch(src, /\$\$?_\.Path\b/, f + ' filters on Get-Process .Path');
  }
});
