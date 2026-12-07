"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const crypto = require("crypto");

// Ed25519 key that CI uses to sign SHA256SUMS.txt (release.yml). Same value
// as release-signing-public.pem at the repo root (a test keeps them equal).
const RELEASE_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAhhPbB51OdaZLx9yucUs8QmZ8SsxWArH/YBFoe/laatM=
-----END PUBLIC KEY-----
`;

const REPO = "dakotacookson/llama-farm-chat-companion";
const API = `https://api.github.com/repos/${REPO}/releases`;

function versionParts(v) {
  const s = String(v || "").trim().replace(/^v/i, "").split("-")[0];
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(s);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
}

function compareVersions(a, b) {
  const x = versionParts(a), y = versionParts(b);
  for (let i = 0; i < 3; i++) {
    if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  }
  return 0;
}

function assetFor(release, platform = process.platform, arch = process.arch) {
  const assets = (release && release.assets) || [];
  const names = assets.map((a) => String(a.name || ""));
  let pick = "";
  if (platform === "win32") {
    const a = arch === "arm64" ? "win-arm64" : "win-x64";
    pick = names.find((n) => n.includes(a) && n.endsWith("-setup.exe")) ||
           names.find((n) => n.includes(a) && n.endsWith("-portable.exe"));
  } else if (platform === "darwin") {
    const a = arch === "arm64" ? "mac-arm64" : "mac-x64";
    pick = names.find((n) => n.includes(a) && n.endsWith(".dmg")) ||
           names.find((n) => n.includes(a) && n.endsWith(".zip"));
  } else if (platform === "linux") {
    const a = arch === "arm64" ? "linux-arm64" : "linux-x86_64";
    pick = names.find((n) => n.includes(a) && n.endsWith(".AppImage")) ||
           names.find((n) => n.includes(a) && n.endsWith(".deb"));
  }
  return assets.find((a) => a.name === pick) || null;
}

// Parse `sha256sum` output ("<hex>  ./name" or "<hex> *name").
function parseSums(text) {
  const out = {};
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = line.match(/^([0-9a-fA-F]{64})\s+\*?(?:\.\/)?(.+?)\s*$/);
    if (m) out[path.basename(m[2])] = m[1].toLowerCase();
  }
  return out;
}

function verifySumsSignature(sumsBuf, sigBuf, publicKey = RELEASE_PUBLIC_KEY) {
  try {
    return crypto.verify(null, sumsBuf, crypto.createPublicKey(publicKey), sigBuf);
  } catch (_) {
    return false;
  }
}

// Throws unless `fileBuf` is listed in a correctly signed SHA256SUMS.txt.
function verifyDownload(name, fileBuf, sumsBuf, sigBuf, publicKey = RELEASE_PUBLIC_KEY) {
  if (!sumsBuf || !sigBuf) throw new Error("release is missing SHA256SUMS.txt or SHA256SUMS.sig; refusing to install");
  if (!verifySumsSignature(sumsBuf, sigBuf, publicKey)) {
    throw new Error("release checksum signature is invalid; refusing to install");
  }
  const want = parseSums(sumsBuf.toString("utf8"))[path.basename(name)];
  if (!want) throw new Error(`${name} is not listed in the signed checksums; refusing to install`);
  const got = crypto.createHash("sha256").update(fileBuf).digest("hex");
  if (got !== want) throw new Error(`${name} checksum mismatch; refusing to install`);
  return { sha256: got, signed: true };
}

async function fetchBuffer(url) {
  const r = await fetch(url, {
    headers: { "User-Agent": "llama-farm-companion-updater" },
    redirect: "follow",
  });
  if (!r.ok) throw new Error(`Download HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

async function fetchJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": "llama-farm-companion-updater", "Accept": "application/vnd.github+json" },
      signal: ctrl.signal,
    });
    if (!r.ok) throw new Error(`GitHub HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

async function latestRelease(channel = "stable") {
  if (channel === "staging") {
    const rows = await fetchJson(`${API}?per_page=30`);
    if (!Array.isArray(rows)) throw new Error("bad release response");
    return rows.find((r) => r && r.prerelease && String(r.tag_name || "").startsWith("stage-")) || null;
  }
  const rel = await fetchJson(`${API}/latest`);
  if (rel && String(rel.tag_name || "").startsWith("release-")) return rel;
  // Never fall through to main-latest or a stage prerelease.
  const rows = await fetchJson(`${API}?per_page=30`);
  return (Array.isArray(rows) ? rows : []).find(
    (r) => r && !r.prerelease && !r.draft &&
      String(r.tag_name || "").startsWith("release-")) || null;
}

function releaseVersion(release) {
  return String((release && (release.tag_name || release.name)) || "")
    .replace(/^stage-/, "").replace(/^release-/, "").replace(/^v/, "");
}

function isLocalBuild() {
  try { return require("../package.json").localBuild === true; } catch (_) { return false; }
}

async function check(current, channel = "stable") {
  if (isLocalBuild()) {
    return { ok: false, error: "This is a local test build (build-local), so it does not update itself. "
      + "Install a release build to get updates." };
  }
  const rel = await latestRelease(channel);
  if (!rel) return { ok: false, error: "No release found" };
  const latest = releaseVersion(rel);
  const asset = assetFor(rel);
  const named = (n) => ((rel.assets || []).find((a) => a && a.name === n) || {}).browser_download_url || "";
  return {
    ok: true,
    current: String(current || ""),
    latest,
    updateAvailable: compareVersions(latest, current) > 0,
    tag: rel.tag_name,
    url: rel.html_url,
    publishedAt: rel.published_at,
    notes: rel.body || "",
    asset: asset ? { name: asset.name, url: asset.browser_download_url, size: asset.size,
      sumsUrl: named("SHA256SUMS.txt"), sigUrl: named("SHA256SUMS.sig") } : null,
    channel,
  };
}

async function download(asset, destDir) {
  if (!asset || !asset.url) throw new Error("No installer available for this platform");
  fs.mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, path.basename(asset.name || "companion-update"));
  if (!asset.sumsUrl || !asset.sigUrl) {
    throw new Error("release is missing SHA256SUMS.txt or SHA256SUMS.sig; refusing to install");
  }
  const [buf, sums, sig] = await Promise.all([
    fetchBuffer(asset.url), fetchBuffer(asset.sumsUrl), fetchBuffer(asset.sigUrl)]);
  // Verify BEFORE the file touches disk, so nothing unverified can be run.
  const verified = verifyDownload(asset.name, buf, sums, sig);
  fs.writeFileSync(dest, buf);
  if (process.platform !== "win32") {
    try { fs.chmodSync(dest, 0o755); } catch (_) {}
  }
  return { path: dest, size: buf.length, sha256: verified.sha256 };
}

function windowsInstallScript(assetPath, delay = 4, relaunchPath = "", logPath = "") {
  const q = (v) => '"' + String(v).replace(/"/g, '""') + '"';
  const log = logPath || "%TEMP%\\llama-farm-update.log";
  const lines = [
    "@echo off",
    "setlocal",
    'set "LOG=' + log + '"',
    'echo [%DATE% %TIME%] update helper started >> "%LOG%"',
    "timeout /t " + Math.max(0, Number(delay || 0)) + " /nobreak >nul",
    'echo [%DATE% %TIME%] running silent installer >> "%LOG%"',
    "start \"\" /wait " + q(assetPath) + " /S",
    "set RC=%ERRORLEVEL%",
    'echo [%DATE% %TIME%] installer exit %RC% >> "%LOG%"',
    'if not "%RC%"=="0" (',
    '  echo [%DATE% %TIME%] silent install failed; opening installer >> "%LOG%"',
    "  start \"\" " + q(assetPath),
    "  exit /b %RC%",
    ")",
    "timeout /t 2 /nobreak >nul",
  ];
  if (relaunchPath) {
    lines.push("if exist " + q(relaunchPath) + " start \"\" " + q(relaunchPath));
  }
  lines.push('del "%~f0"');
  return lines.join("\r\n") + "\r\n";
}

function install(assetPath, opts = {}) {
  const platform = opts.platform || process.platform;
  const env = opts.env || process.env;
  if (platform === "win32") {
    // Packaged builds relaunch the installed exe after the silent install;
    // dev runs (electron .) pass an empty path so we never open bare Electron.
    const relaunchPath = opts.relaunchPath !== undefined
      ? opts.relaunchPath
      : (opts.isPackaged ? process.execPath : "");
    // Use a small .cmd helper instead of an inline PowerShell command. It
    // waits for the app to exit, runs NSIS silently, logs the exit code, and
    // falls back to the visible installer when silent install fails.
    const scriptPath = path.join(os.tmpdir(),
      `llama-farm-update-${process.pid}.cmd`);
    try {
      fs.writeFileSync(scriptPath,
        windowsInstallScript(assetPath, opts.delay, relaunchPath), "utf8");
    } catch (e) {
      throw new Error("could not write updater helper: " + e.message);
    }
    const p = spawn("cmd.exe", ["/d", "/s", "/c", scriptPath],
      { detached: true, stdio: "ignore", windowsHide: true });
    p.unref();
    return { action: "run-installer", restart: true,
             relaunch: Boolean(relaunchPath), helper: scriptPath };
  }
  if (platform === "darwin") {
    return { action: "open", openPath: assetPath, restart: false };
  }
  if (platform === "linux") {
    if (assetPath.endsWith(".AppImage") && env.APPIMAGE) {
      const script = [
        "sleep 2",
        `cp ${JSON.stringify(assetPath)} ${JSON.stringify(env.APPIMAGE)}`,
        `chmod +x ${JSON.stringify(env.APPIMAGE)}`,
        `nohup ${JSON.stringify(env.APPIMAGE)} >/dev/null 2>&1 &`,
      ].join("; ");
      const p = spawn("/bin/sh", ["-c", script], { detached: true, stdio: "ignore" });
      p.unref();
      return { action: "replace-appimage", restart: true };
    }
    return { action: "open", openPath: assetPath, restart: false };
  }
  return { action: "open", openPath: assetPath, restart: false };
}

module.exports = { compareVersions, releaseVersion, assetFor, latestRelease,
  check, download, install, windowsInstallScript,
  parseSums, verifySumsSignature, verifyDownload, RELEASE_PUBLIC_KEY };
