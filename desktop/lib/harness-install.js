"use strict";
const fs = require("fs");
const fsp = fs.promises;
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const REPO = process.env.HARNESS_REPO || "dakotacookson/Llama-RPC-Farm";

function assetName(platform = process.platform, arch = process.arch) {
  const a = arch === "x64" ? "amd64" : arch === "arm64" ? "arm64" : "";
  if (!a) throw new Error("unsupported architecture: " + arch);
  if (platform === "win32") return "harness-windows-amd64.exe";
  if (platform === "linux") return "harness-linux-" + a;
  if (platform === "darwin") return "harness-darwin-" + a;
  throw new Error("unsupported platform: " + platform);
}

function installPath(platform = process.platform) {
  if (platform === "win32") {
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    return path.join(base, "Programs", "Harness", "harness.exe");
  }
  return path.join(os.homedir(), ".local", "bin", "harness");
}

function aliasPath(platform = process.platform) {
  const dest = installPath(platform);
  return path.join(path.dirname(dest), platform === "win32" ? "lrf.exe" : "lrf");
}

async function sha256File(file) {
  const h = crypto.createHash("sha256");
  const stream = fs.createReadStream(file);
  for await (const chunk of stream) h.update(chunk);
  return h.digest("hex");
}

async function download(url, out) {
  const r = await fetch(url, { redirect: "follow" });
  if (!r.ok) throw new Error("download HTTP " + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  await fsp.mkdir(path.dirname(out), { recursive: true });
  await fsp.writeFile(out, buf);
}

function releaseForAsset(releases, asset) {
  for (const data of releases || []) {
    if (!data || data.draft) continue;
    const entry = (data.assets || []).find(a => a.name === asset);
    if (entry) return { data, entry };
  }
  return null;
}

async function findRelease(asset) {
  const rel = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`, {
    headers: { "User-Agent": "llama-farm-companion" },
  });
  if (!rel.ok) throw new Error("release lookup HTTP " + rel.status);
  const releases = await rel.json();
  const found = releaseForAsset(releases, asset);
  if (!found) throw new Error("could not find " + asset + " in a farm release");
  return found;
}

async function installHarness() {
  const asset = assetName();
  const { data, entry } = await findRelease(asset);
  const tmp = path.join(os.tmpdir(), "harness-" + process.pid + (process.platform === "win32" ? ".exe" : ""));
  await download(entry.browser_download_url, tmp);
  try {
    const sums = (data.assets || []).find(a => a.name === asset + ".sha256");
    if (sums) {
      const r = await fetch(sums.browser_download_url);
      if (r.ok) {
        const text = await r.text();
        const expected = (text.trim().split(/\s+/)[0] || "").toLowerCase();
        const actual = await sha256File(tmp);
        if (expected && expected !== actual) throw new Error("checksum mismatch");
      }
    }
    const dest = installPath();
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.copyFile(tmp, dest);
    if (process.platform !== "win32") await fsp.chmod(dest, 0o755);
    const alias = aliasPath();
    try {
      if (process.platform === "win32") await fsp.copyFile(dest, alias);
      else await fsp.symlink(path.basename(dest), alias);
    } catch (_) {
      try { await fsp.copyFile(dest, alias); } catch (_) {}
    }
    return { ok: true, installed: true, path: dest, alias };
  } finally {
    try { await fsp.unlink(tmp); } catch (_) {}
  }
}

async function ensureHarness() {
  const dest = installPath();
  try {
    await fsp.access(dest);
    return { ok: true, installed: false, path: dest, alias: aliasPath() };
  } catch (_) {
    return installHarness();
  }
}

module.exports = { installHarness, ensureHarness, assetName, installPath, aliasPath, releaseForAsset };
