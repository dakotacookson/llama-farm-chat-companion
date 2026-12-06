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


test("windows updater waits, runs silent installer, and logs", () => {
  const script = u.windowsInstallScript("C:\\Temp\\it's setup.exe", 5);
  assert.match(script, /timeout \/t 5 \/nobreak/);
  assert.match(script, /start "" \/wait "C:\\Temp\\it's setup\.exe" \/S/);
  assert.match(script, /llama-farm-update\.log/);
  assert.match(script, /silent install failed; opening installer/);
});

test("windows installer relaunches the app after a silent install", () => {
  const script = u.windowsInstallScript(
    "C:\\Temp\\it's setup.exe", 4, "C:\\Apps\\Llama Farm Harness.exe");
  assert.match(script, /start "" \/wait "C:\\Temp\\it's setup\.exe" \/S/);
  assert.match(script, /if exist "C:\\Apps\\Llama Farm Harness\.exe" start "" "C:\\Apps\\Llama Farm Harness\.exe"/);
});

test("windows installer omits relaunch when no path is given", () => {
  const script = u.windowsInstallScript("C:\\Temp\\setup.exe", 4);
  assert.doesNotMatch(script, /Test-Path/);
});

// ---------------- signed checksum verification ----------------
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

function signedRelease(files) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const sums = Object.entries(files).map(([n, b]) =>
    `${crypto.createHash("sha256").update(b).digest("hex")}  ./${n}`).join("\n") + "\n";
  const sumsBuf = Buffer.from(sums);
  const sig = crypto.sign(null, sumsBuf, privateKey);
  return { pub: publicKey.export({ type: "spki", format: "pem" }), sumsBuf, sig };
}

test("bundled key matches release-signing-public.pem", () => {
  const pem = fs.readFileSync(path.join(__dirname, "..", "..", "release-signing-public.pem"), "utf8");
  const norm = (v) => v.replace(/\r\n/g, "\n").trim();
  assert.equal(norm(u.RELEASE_PUBLIC_KEY), norm(pem));
});

test("verifyDownload accepts a signed, matching file", () => {
  const file = Buffer.from("installer-bytes");
  const r = signedRelease({ "app.AppImage": file });
  const res = u.verifyDownload("app.AppImage", file, r.sumsBuf, r.sig, r.pub);
  assert.equal(res.signed, true);
});

test("verifyDownload rejects tampering", () => {
  const file = Buffer.from("installer-bytes");
  const r = signedRelease({ "app.AppImage": file });
  assert.throws(() => u.verifyDownload("app.AppImage", Buffer.from("evil"), r.sumsBuf, r.sig, r.pub), /checksum mismatch/);
  const forged = Buffer.from(r.sumsBuf.toString().replace(/^[0-9a-f]{64}/,
    crypto.createHash("sha256").update("evil").digest("hex")));
  assert.throws(() => u.verifyDownload("app.AppImage", Buffer.from("evil"), forged, r.sig, r.pub), /signature/);
  assert.throws(() => u.verifyDownload("other.exe", file, r.sumsBuf, r.sig, r.pub), /not listed/);
  assert.throws(() => u.verifyDownload("app.AppImage", file, null, null, r.pub), /missing/);
  // signed by a different key
  const other = signedRelease({ "app.AppImage": file });
  assert.throws(() => u.verifyDownload("app.AppImage", file, other.sumsBuf, other.sig, r.pub), /signature/);
});

test("parseSums handles sha256sum formats", () => {
  const h = "a".repeat(64);
  assert.deepEqual(u.parseSums(`${h}  ./x.exe\n${h} *y.dmg\n`), { "x.exe": h, "y.dmg": h });
});
