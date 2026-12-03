"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const { promisify } = require("util");
const https = require("https");

const execFileAsync = promisify(execFile);
const VERSION = "22.14.0";

function root(userData) { return path.join(userData, "runtime", `node-v${VERSION}`); }

function assetFor(platform = process.platform, arch = process.arch) {
  const archName = arch === "arm64" ? "arm64" : arch === "x64" ? "x64" : "";
  if (!archName) throw new Error(`unsupported CPU architecture: ${arch}`);
  if (platform === "linux") return { name: `node-v${VERSION}-linux-${archName}`, ext: "tar.gz" };
  if (platform === "darwin") return { name: `node-v${VERSION}-darwin-${archName}`, ext: "tar.gz" };
  if (platform === "win32") return { name: `node-v${VERSION}-win-${archName}`, ext: "zip" };
  throw new Error(`Node.js auto-install is not supported on ${platform}`);
}

function binDir(userData) {
  const base = root(userData);
  return process.platform === "win32" ? base : path.join(base, "bin");
}

function nodeExe(userData) {
  return path.join(binDir(userData), process.platform === "win32" ? "node.exe" : "node");
}
function npmExe(userData) {
  return path.join(binDir(userData), process.platform === "win32" ? "npm.cmd" : "npm");
}

function exists(p) { try { return fs.existsSync(p); } catch (_) { return false; } }

async function which(cmd) {
  try {
    const r = await execFileAsync(process.platform === "win32" ? "where" : "which", [cmd]);
    return String(r.stdout || "").trim().split(/\r?\n/)[0] || "";
  } catch (_) { return ""; }
}

async function status(userData) {
  const bundled = exists(nodeExe(userData)) && exists(npmExe(userData));
  const systemNode = await which("node");
  const systemNpm = await which("npm");
  return {
    required: true,
    platform: process.platform,
    arch: process.arch,
    version: VERSION,
    bundled,
    system: !!(systemNode && systemNpm),
    ok: bundled || !!(systemNode && systemNpm),
    node: bundled ? nodeExe(userData) : systemNode,
    npm: bundled ? npmExe(userData) : systemNpm,
    android: process.platform === "android",
  };
}

function applyPath(userData) {
  if (!exists(nodeExe(userData))) return;
  const bin = binDir(userData);
  const parts = String(process.env.PATH || "").split(path.delimiter);
  if (!parts.includes(bin)) process.env.PATH = bin + path.delimiter + process.env.PATH;
  process.env.FARM_NODE_BIN = bin;
}

function download(url, dest, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error("too many redirects"));
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(download(new URL(res.headers.location, url).toString(),
          dest, redirects + 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`download failed (${res.statusCode})`));
      }
      const out = fs.createWriteStream(dest);
      res.pipe(out);
      out.on("finish", () => out.close(() => resolve(dest)));
      out.on("error", reject);
    }).on("error", reject);
  });
}

async function extract(archive, dir, ext) {
  fs.mkdirSync(dir, { recursive: true });
  if (ext === "zip" && process.platform === "win32") {
    await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive",
      "-Command", `Expand-Archive -LiteralPath '${archive.replace(/'/g, "''")}' -DestinationPath '${dir.replace(/'/g, "''")}' -Force`],
      { timeout: 180000 });
  } else {
    await execFileAsync("tar", ["-xf", archive, "-C", dir], { timeout: 180000 });
  }
}

async function install(userData) {
  if (process.platform === "android") throw new Error("Android uses the companion app; Node.js is not required");
  const asset = assetFor();
  const finalDir = root(userData);
  if (exists(nodeExe(userData)) && exists(npmExe(userData))) {
    applyPath(userData);
    return status(userData);
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "farm-node-"));
  try {
    const url = `https://nodejs.org/dist/v${VERSION}/${asset.name}.${asset.ext}`;
    const archive = path.join(tmp, `${asset.name}.${asset.ext}`);
    await download(url, archive);
    const unpack = path.join(tmp, "unpack");
    await extract(archive, unpack, asset.ext);
    const extracted = path.join(unpack, asset.name);
    if (!fs.existsSync(extracted)) throw new Error("Node archive did not contain the expected folder");
    fs.mkdirSync(path.dirname(finalDir), { recursive: true });
    try { fs.rmSync(finalDir, { recursive: true, force: true }); } catch (_) {}
    try {
      fs.renameSync(extracted, finalDir);
    } catch (_) {
      fs.cpSync(extracted, finalDir, { recursive: true });
    }
    applyPath(userData);
    return status(userData);
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  }
}

module.exports = { VERSION, assetFor, status, install, applyPath, nodeExe, npmExe };
