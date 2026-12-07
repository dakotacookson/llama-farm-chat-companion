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

const REPO = process.env.LLAMA_SERVICE_REPO || "dakotacookson/llama-farm-chat-companion";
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

// The downloaded service for this app version, as a resolveSidecar() spec.
function installedSpec(userData, version) {
  const exe = path.join(serviceDir(userData, version), EXE);
  try {
    if (fs.statSync(exe).isFile()) return { argv: [exe], cwd: path.dirname(exe), source: "downloaded" };
  } catch (_) {}
  return null;
}

async function findRelease(version) {
  const headers = { "User-Agent": "llama-farm-harness", Accept: "application/vnd.github+json" };
  for (const tag of ["release-" + version, "stage-" + version]) {
    try {
      const r = await fetch(`${API}/tags/${encodeURIComponent(tag)}`, { headers });
      if (r.ok) return await r.json();
    } catch (_) {}
  }
  return null;
}

async function sha256File(file) {
  const h = crypto.createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) h.update(chunk);
  return h.digest("hex");
}

function untar(archive, dest) {
  return new Promise((resolve, reject) => {
    // bsdtar ships with Windows 10+; macOS and Linux have tar
    const tar = process.platform === "win32"
      ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "tar";
    execFile(tar, ["-xzf", archive, "-C", dest], { windowsHide: true, maxBuffer: 1 << 20 },
      (err, _o, stderr) => (err ? reject(new Error("unpack failed: " + (stderr || err.message))) : resolve()));
  });
}

// Download, verify and unpack. onProgress({pct, done, total, message}).
async function download({ userData, version, onProgress = () => {} }) {
  const asset = assetName();
  if (!asset) throw new Error("Local mode has no build for this computer (" + process.platform + "/" + process.arch + ")");
  onProgress({ pct: 0, message: "Finding the local Harness service…" });
  const rel = await findRelease(version);
  const entry = rel && (rel.assets || []).find((a) => a.name === asset);
  const sums = rel && (rel.assets || []).find((a) => a.name === asset + ".sha256");
  if (!entry) {
    throw new Error("This version (" + version + ") has no local Harness service to download for "
      + "this computer yet. Use a build made with build-local, or switch back to farm mode.");
  }
  if (!sums) throw new Error("The download has no checksum; refusing to install it.");
  const sr = await fetch(sums.browser_download_url, { headers: { "User-Agent": "llama-farm-harness" } });
  if (!sr.ok) throw new Error("checksum download HTTP " + sr.status);
  const expected = ((await sr.text()).trim().split(/\s+/)[0] || "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(expected)) throw new Error("The download's checksum is unreadable.");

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
  for (const d of await fsp.readdir(root)) {
    if (d !== path.basename(dest) && !d.endsWith(".part")) {
      await fsp.rm(path.join(root, d), { recursive: true, force: true }).catch(() => {});
    }
  }
  return installedSpec(userData, version);
}

module.exports = { assetName, serviceDir, installedSpec, download, EXE };
