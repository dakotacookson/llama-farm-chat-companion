"use strict";
const test = require("node:test");
const assert = require("node:assert");
const u = require("../lib/updater");

const release = { assets: [
  { name: "llama-farm-chat-companion-3.0.1-win-x64-setup.exe", browser_download_url: "w" },
  { name: "llama-farm-chat-companion-3.0.1-mac-arm64.dmg", browser_download_url: "m" },
  { name: "llama-farm-chat-companion-3.0.1-linux-x86_64.AppImage", browser_download_url: "l" },
  { name: "llama-farm-chat-companion-3.0.1-linux-arm64.AppImage", browser_download_url: "la" },
] };

test("version comparison", () => {
  assert.equal(u.compareVersions("3.0.1", "3.0.0"), 1);
  assert.equal(u.compareVersions("3.0.0", "3.0.0"), 0);
  assert.equal(u.compareVersions("2.9.9", "3.0.0"), -1);
  assert.equal(u.releaseVersion({ tag_name: "release-3.0.1" }), "3.0.1");
  assert.equal(u.releaseVersion({ tag_name: "stage-3.0.1-93" }), "3.0.1-93");
});

test("asset selection by platform", () => {
  assert.equal(u.assetFor(release, "win32", "x64").name,
    "llama-farm-chat-companion-3.0.1-win-x64-setup.exe");
  assert.equal(u.assetFor(release, "darwin", "arm64").name,
    "llama-farm-chat-companion-3.0.1-mac-arm64.dmg");
  assert.equal(u.assetFor(release, "linux", "x64").name,
    "llama-farm-chat-companion-3.0.1-linux-x86_64.AppImage");
  assert.equal(u.assetFor(release, "linux", "arm64").name,
    "llama-farm-chat-companion-3.0.1-linux-arm64.AppImage");
});


test("windows updater delays installer until after app exit", () => {
  const script = u.windowsInstallScript("C:\\Temp\\it's setup.exe", 5);
  assert.match(script, /Start-Sleep -Seconds 5/);
  assert.match(script, /Start-Process -FilePath 'C:\\Temp\\it''s setup\.exe'/);
  assert.match(script, /-ArgumentList '\/S'/);
});

test("windows installer relaunches the app after a silent install", () => {
  const script = u.windowsInstallScript(
    "C:\\Temp\\it's setup.exe", 4, "C:\\Apps\\Llama Farm Harness.exe");
  assert.match(script, /-ArgumentList '\/S' -Wait/);
  assert.match(script, /Test-Path -LiteralPath 'C:\\Apps\\Llama Farm Harness\.exe'/);
  assert.match(script, /Start-Process -FilePath 'C:\\Apps\\Llama Farm Harness\.exe'/);
});

test("windows installer omits relaunch when no path is given", () => {
  const script = u.windowsInstallScript("C:\\Temp\\setup.exe", 4);
  assert.doesNotMatch(script, /Test-Path/);
});
