"use strict";
// Local mode's Harness service is not in the farm-only installer: on the first
// switch to local mode it is downloaded from this app's own GitHub release
// (the one matching this app version) into <userData>/service/<version>/.
// Builds made with the local build scripts bundle it instead (resources/sidecar).
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");

const updater = require("./updater");

// Only this app's own releases. The override is for development runs
// (`electron .`); a packaged app ignores it.
const REPO = (process.defaultApp && process.env.LLAMA_SERVICE_REPO) || "dakotacookson/llama-farm-chat-companion";
const API = `https://api.github.com/repos/${REPO}/releases`;
const EXE = process.platform === "win32" ? "llama-harness-service.exe" : "llama-harness-service";

function assetName(platform = process.platform, arch = process.arch) {
  const o = platform === "win32" ? "windows" : platform === "darwin" ? "darwin" : platform === "linux" ? "linux" : "";
  const a = arch === "x64" ? "amd64" : arch === "arm64" ? "arm64" : "";
  if (!o || !a) return "";
  return `llama-harness-service-${o}-${a}.tar.gz`;
}

function serviceDir(userData, version) {
  return path.join(userData, "service", String(version || "dev"));
}

// Remove every downloaded service version except `keepVersion` (and in-progress
// temp/part entries). Call after the running old service has been stopped so
// Windows can release the files. Best-effort; never throws.
async function cleanupOld(userData, keepVersion) {
  const root = path.join(userData, "service");
  const keep = String(keepVersion || "");
  let names = [];
  try { names = await fsp.readdir(root); } catch (_) { return; }
  for (const d of names) {
    if (d === keep || d === keep + ".new" || d.endsWith(".part")) continue;
    await fsp.rm(path.join(root, d), { recursive: true, force: true }).catch(() => {});
  }
}

// The downloaded service for this app version, as a resolveSidecar() spec.
function installedSpec(userData, version) {
  const exe = path.join(serviceDir(userData, version), EXE);
  try {
    if (fs.statSync(exe).isFile()) return { argv: [exe], cwd: path.dirname(exe), source: "downloaded" };
  } catch (_) {}
  return null;
}

// Production releases only: they carry the Ed25519-signed SHA256SUMS.txt.
// Staging prereleases are unsigned, so their builds bundle the service instead.
async function findRelease(version, api = API) {
  const headers = { "User-Agent": "llama-farm-harness", Accept: "application/vnd.github+json" };
  try {
    const r = await fetch(`${api}/tags/${encodeURIComponent("release-" + version)}`, { headers });
    if (r.ok) return await r.json();
  } catch (_) {}
  return null;
}

async function fetchBuf(url) {
  const r = await fetch(url, { headers: { "User-Agent": "llama-farm-harness" } });
  if (!r.ok) throw new Error("download HTTP " + r.status);
  return Buffer.from(await r.arrayBuffer());
}

async function sha256File(file) {
  const h = crypto.createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) h.update(chunk);
  return h.digest("hex");
}

// bsdtar ships with Windows 10 1803+; macOS and Linux have tar
function tarExe() {
  return process.platform === "win32"
    ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "tar";
}

function runTar(args) {
  return new Promise((resolve, reject) => {
    execFile(tarExe(), args, { windowsHide: true, maxBuffer: 64 << 20 },
      (err, out, stderr) => (err ? reject(new Error("unpack failed: " + (stderr || err.message))) : resolve(out)));
  });
}

// Entry names that could land outside the folder (absolute, drive, ..).
function unsafeEntries(listing) {
  return String(listing || "").split(/\r?\n/).filter(Boolean).filter((n) => {
    const p = n.replace(/\\/g, "/");
    return p.startsWith("/") || /^[A-Za-z]:/.test(p) || p.split("/").includes("..");
  });
}

async function untar(archive, dest) {
  // already hash-checked against the signed sums; this is defense in depth
  const bad = unsafeEntries(await runTar(["-tzf", archive]));
  if (bad.length) throw new Error("the download has unsafe paths (" + bad[0] + "); refusing to unpack");
  await runTar(["-xzf", archive, "-C", dest, "--no-same-owner"]);
}

// Download, verify and unpack. onProgress({pct, done, total, message}).
async function download({ userData, version, onProgress = () => {}, api = API,
  publicKey = updater.RELEASE_PUBLIC_KEY, platform = process.platform, arch = process.arch }) {
  const asset = assetName(platform, arch);
  if (!asset) throw new Error("Local mode has no build for this computer (" + process.platform + "/" + process.arch + ")");
  onProgress({ pct: 0, message: "Finding the local Harness service…" });
  const rel = await findRelease(version, api);
  const named = (n) => rel && (rel.assets || []).find((a) => a.name === n);
  const entry = named(asset);
  if (!entry) {
    throw new Error("This version (" + version + ") has no local Harness service to download for "
      + "this computer yet. Use a build made with build-local, or switch back to farm mode.");
  }
  // the same check the app's own updates pass: the hash must be listed in the
  // release's signed SHA256SUMS.txt (a per-file .sha256 alone proves nothing
  // if the release itself were tampered with)
  const sumsA = named("SHA256SUMS.txt"), sigA = named("SHA256SUMS.sig");
  if (!sumsA || !sigA) throw new Error("This release has no signed checksums; refusing to install the service.");
  const [sumsBuf, sigBuf] = await Promise.all([fetchBuf(sumsA.browser_download_url), fetchBuf(sigA.browser_download_url)]);
  if (!updater.verifySumsSignature(sumsBuf, sigBuf, publicKey)) {
    throw new Error("The release's checksum signature is invalid; refusing to install the service.");
  }
  const expected = updater.parseSums(sumsBuf.toString("utf8"))[asset];
  if (!expected) throw new Error(asset + " is not in the signed checksums; refusing to install it.");

  const root = path.join(userData, "service");
  await fsp.mkdir(root, { recursive: true });
  const tmp = path.join(root, asset + ".part");
  const r = await fetch(entry.browser_download_url, { headers: { "User-Agent": "llama-farm-harness" } });
  if (!r.ok || !r.body) throw new Error("download HTTP " + r.status);
  const total = Number(r.headers.get("content-length") || entry.size || 0);
  let done = 0, last = -1;
  const out = fs.createWriteStream(tmp);
  try {
    for await (const chunk of r.body) {
      done += chunk.length;
      if (!out.write(chunk)) await new Promise((res) => out.once("drain", res));
      const pct = total ? Math.floor((100 * done) / total) : -1;
      if (pct !== last) { last = pct; onProgress({ pct, done, total, message: "Downloading the local Harness service…" }); }
    }
  } finally {
    await new Promise((res) => out.end(res));
  }
  onProgress({ pct: 100, done, total, message: "Checking the download…" });
  if ((await sha256File(tmp)) !== expected) {
    await fsp.rm(tmp, { force: true });
    throw new Error("The download did not match its checksum; nothing was installed.");
  }
  const dest = serviceDir(userData, version);
  const stage = dest + ".new";
  await fsp.rm(stage, { recursive: true, force: true });
  await fsp.mkdir(stage, { recursive: true });
  onProgress({ pct: 100, message: "Unpacking…" });
  try {
    await untar(tmp, stage);
    // the archive holds the service folder's contents (or one top folder)
    let src = stage;
    if (!fs.existsSync(path.join(stage, EXE))) {
      const kids = await fsp.readdir(stage);
      if (kids.length === 1 && fs.existsSync(path.join(stage, kids[0], EXE))) src = path.join(stage, kids[0]);
    }
    if (!fs.existsSync(path.join(src, EXE))) throw new Error("the download has no " + EXE);
    if (process.platform !== "win32") await fsp.chmod(path.join(src, EXE), 0o755);
    await fsp.rm(dest, { recursive: true, force: true });
    await fsp.rename(src, dest);
  } finally {
    await fsp.rm(stage, { recursive: true, force: true });
    await fsp.rm(tmp, { force: true });
  }
  // older versions' services are not needed any more
  await cleanupOld(userData, version);
  return installedSpec(userData, version);
}

module.exports = { assetName, serviceDir, installedSpec, download, cleanupOld, unsafeEntries, EXE };
