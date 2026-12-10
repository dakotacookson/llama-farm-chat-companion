"use strict";
const fs = require("fs");
const fsp = fs.promises;
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");

const REPO = process.env.HARNESS_REPO || "dakotacookson/Llama-RPC-Farm";
const API = `https://api.github.com/repos/${REPO}/releases`;

function assetName(platform = process.platform, arch = process.arch) {
  const a = arch === "x64" ? "amd64" : arch === "arm64" ? "arm64" : "";
  if (!a) throw new Error("unsupported architecture: " + arch);
  if (platform === "win32") return "harness-windows-amd64.exe";
  if (platform === "linux") return "harness-linux-" + a;
  if (platform === "darwin") return "harness-darwin-" + a;
  throw new Error("unsupported platform: " + platform);
}

// Which TUI this app run installs. "farm" (default): the farm TUI as
// `harness`. "local" (local mode, set by main-local.js): the local TUI built
// with this app, as `harness-local`. `lrf` always points at the current one,
// so the one command follows the mode the app is in.
let VARIANT = "farm";
let LOCAL_ROOTS = [];
// extraRoots: folders that hold harness-local/ (the downloaded local service)
function setVariant(v, extraRoots = []) {
  VARIANT = v === "local" ? "local" : "farm";
  LOCAL_ROOTS = VARIANT === "local" ? extraRoots.filter(Boolean) : [];
}
function variant() { return VARIANT; }
function resDir() { return VARIANT === "local" ? "harness-local" : "harness"; }

function installPath(platform = process.platform) {
  const name = VARIANT === "local" ? "harness-local" : "harness";
  if (platform === "win32") {
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    return path.join(base, "Programs", "Harness", name + ".exe");
  }
  return path.join(os.homedir(), ".local", "bin", name);
}

function aliasPath(platform = process.platform) {
  const dest = installPath(platform);
  return path.join(path.dirname(dest), platform === "win32" ? "lrf.exe" : "lrf");
}

const PATH_MARKER = "# Added by Llama Farm Harness";

function unixProfile() {
  const shell = path.basename(process.env.SHELL || "").toLowerCase();
  if (shell === "zsh") return ".zshrc";
  if (shell === "fish") return path.join(".config", "fish", "config.fish");
  if (shell === "bash") return ".bashrc";
  return process.platform === "darwin" ? ".zshrc" : ".bashrc";
}

async function addToUnixPath(dir) {
  const home = os.homedir();
  const bin = path.join(home, ".local", "bin");
  if (dir !== bin) return false;
  const profile = path.join(home, unixProfile());
  let text = "";
  try { text = await fsp.readFile(profile, "utf8"); } catch (_) {}
  if (text.includes(PATH_MARKER)) return false;
  const line = profile.endsWith("config.fish")
    ? `\nfish_add_path $HOME/.local/bin ${PATH_MARKER}\n`
    : `\nexport PATH="$HOME/.local/bin:$PATH" ${PATH_MARKER}\n`;
  await fsp.mkdir(path.dirname(profile), { recursive: true });
  await fsp.appendFile(profile, (text && !text.endsWith("\n") ? "\n" : "") + line);
  return true;
}

function addToUserPath(dir) {
  if (process.platform !== "win32") return addToUnixPath(dir);
  const quoted = String(dir).replace(/'/g, "''");
  const script = [
    "$d='" + quoted + "';",
    "$p=[Environment]::GetEnvironmentVariable('Path','User');",
    "if($null -eq $p){$p=''};",
    "$parts=$p -split ';' | Where-Object {$_ -ne ''};",
    "if($parts -notcontains $d){",
    "[Environment]::SetEnvironmentVariable('Path', (($parts + $d) -join ';'), 'User')",
    "}",
  ].join(" ");
  return new Promise((resolve, reject) => {
    execFile("powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      { windowsHide: true },
      (err) => err ? reject(err) : resolve(true));
  });
}

async function addToCurrentPath(dir) {
  if (process.platform !== "win32") return;
  const parts = (process.env.PATH || "").split(path.delimiter).filter(Boolean);
  if (!parts.includes(dir)) process.env.PATH = parts.concat(dir).join(path.delimiter);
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

function releaseTime(rel) {
  const t = Date.parse((rel && (rel.published_at || rel.created_at)) || "");
  return Number.isFinite(t) ? t : 0;
}

function releaseForAsset(releases, asset) {
  // GitHub's /releases list is NOT reliably newest-first (a stable release can
  // appear ahead of a newer staging build), so order explicitly by date before
  // picking the first release that carries the asset. Otherwise the companion
  // can bundle/download a stale harness even when a newer one exists.
  const ordered = (releases || [])
    .filter((d) => d && !d.draft)
    .slice()
    .sort((a, b) => releaseTime(b) - releaseTime(a));
  for (const data of ordered) {
    const entry = (data.assets || []).find(a => a.name === asset);
    if (entry) return { data, entry };
  }
  return null;
}

// The companion (its own version) pins to the farm release it was BUILT with,
// recorded in resources/harness/manifest.json. If that release no longer
// carries the asset, fall back to the newest one. Without this, a companion
// missing its bundled binary would silently download the newest farm harness,
// which may be a different version than the farm app it talks to.
function chooseRelease(releases, asset, pinnedTag = "") {
  const list = (releases || []).filter((d) => d && !d.draft);
  if (pinnedTag) {
    const pinned = list.find((d) => String(d.tag_name || "") === String(pinnedTag));
    if (pinned) {
      const entry = (pinned.assets || []).find((a) => a.name === asset);
      if (entry) return { data: pinned, entry };
    }
  }
  return releaseForAsset(list, asset);
}

function manifestPath() {
  const roots = [];
  for (const r of LOCAL_ROOTS) roots.push(path.join(r, resDir(), "manifest.json"));
  if (process.resourcesPath) roots.push(path.join(process.resourcesPath, resDir(), "manifest.json"));
  roots.push(path.join(__dirname, "..", "resources", resDir(), "manifest.json"));
  for (const p of roots) {
    try { if (fs.existsSync(p)) return p; } catch (_) {}
  }
  return "";
}

function readManifest() {
  const p = manifestPath();
  if (!p) return null;
  try {
    const m = JSON.parse(fs.readFileSync(p, "utf8"));
    return m && typeof m === "object" ? m : null;
  } catch (_) {
    return null;
  }
}

async function findRelease(asset, pinnedTag = "") {
  if (pinnedTag) {
    try {
      const r = await fetch(`${API}/tags/${encodeURIComponent(pinnedTag)}`, {
        headers: { "User-Agent": "llama-farm-companion" },
      });
      if (r.ok) {
        const rel = await r.json();
        const entry = (rel.assets || []).find((a) => a.name === asset);
        if (entry) return { data: rel, entry };
      }
    } catch (_) { /* fall back to the newest release below */ }
  }
  const rel = await fetch(`${API}?per_page=30`, {
    headers: { "User-Agent": "llama-farm-companion" },
  });
  if (!rel.ok) throw new Error("release lookup HTTP " + rel.status);
  const releases = await rel.json();
  const found = chooseRelease(releases, asset, pinnedTag);
  if (!found) throw new Error("could not find " + asset + " in a farm release");
  return found;
}

function bundledHarnessPath(asset = assetName()) {
  const roots = [];
  for (const r of LOCAL_ROOTS) roots.push(path.join(r, resDir(), asset));
  if (process.resourcesPath) roots.push(path.join(process.resourcesPath, resDir(), asset));
  roots.push(path.join(__dirname, "..", "resources", resDir(), asset));
  for (const p of roots) {
    try { if (fs.existsSync(p)) return p; } catch (_) {}
  }
  return "";
}

async function installHarness() {
  const asset = assetName();
  const manifest = readManifest();
  const pinnedTag = (manifest && (!manifest.asset || manifest.asset === asset))
    ? String(manifest.tag || "") : "";
  let tmp = bundledHarnessPath(asset);
  let cleanup = false;
  let sourceTag = pinnedTag;
  let verifiedBy = tmp ? "bundled" : "";
  if (!tmp && VARIANT === "local") {
    // Farm releases hold the farm TUI (no local Harness): never substitute it.
    throw new Error("this build has no local terminal app for " + asset);
  }
  if (!tmp) {
    const { data, entry } = await findRelease(asset, pinnedTag);
    sourceTag = String(data.tag_name || pinnedTag || "");
    tmp = path.join(os.tmpdir(), "harness-" + process.pid + (process.platform === "win32" ? ".exe" : ""));
    await download(entry.browser_download_url, tmp);
    cleanup = true;
    try {
      // Verify against the recorded pin when we actually got the pinned tag;
      // otherwise use that release's own .sha256 asset.
      let expected = "";
      if (manifest && manifest.asset === asset && manifest.sha256 &&
          (!pinnedTag || sourceTag === pinnedTag)) {
        expected = String(manifest.sha256).toLowerCase();
        verifiedBy = "manifest";
      } else {
        const sums = (data.assets || []).find(a => a.name === asset + ".sha256");
        if (sums) {
          const r = await fetch(sums.browser_download_url);
          if (r.ok) {
            const text = await r.text();
            expected = (text.trim().split(/\s+/)[0] || "").toLowerCase();
            if (expected) verifiedBy = "release";
          }
        }
      }
      if (expected) {
        const actual = await sha256File(tmp);
        if (expected !== actual) throw new Error("checksum mismatch");
      }
    } catch (e) {
      try { await fsp.unlink(tmp); } catch (_) {}
      throw e;
    }
  }
  try {
    const dest = installPath();
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.copyFile(tmp, dest);
    if (process.platform !== "win32") await fsp.chmod(dest, 0o755);
    const alias = await pointAlias(aliasTarget(dest));
    try { await addToUserPath(path.dirname(dest)); } catch (_) {}
    await addToCurrentPath(path.dirname(dest));
    return { ok: true, installed: true, path: dest, alias,
             tag: sourceTag, pinned: Boolean(pinnedTag), verifiedBy };
  } finally {
    if (cleanup) { try { await fsp.unlink(tmp); } catch (_) {} }
  }
}

// What `lrf` runs. The local TUI doubles as the mode launcher (it reads the
// app's mode.json every start and runs the farm TUI in farm mode), so when it
// is installed lrf is always it, in both modes; otherwise the farm TUI.
function aliasTarget(dest) {
  const dir = path.dirname(dest);
  const local = path.join(dir, process.platform === "win32" ? "harness-local.exe" : "harness-local");
  try { if (fs.statSync(local).isFile()) return local; } catch (_) {}
  return dest;
}

// Point `lrf` at target (a copy on Windows, a symlink elsewhere). A running
// lrf.exe cannot be overwritten on Windows but can be renamed: move it aside.
async function pointAlias(target) {
  const alias = aliasPath();
  const dir = path.dirname(alias);
  try {
    for (const n of await fsp.readdir(dir)) {
      if (/^lrf\.exe\.old-\d+$/.test(n)) await fsp.unlink(path.join(dir, n)).catch(() => {});
    }
  } catch (_) {}
  try { await fsp.unlink(alias); } catch (e) {
    if (e && e.code !== "ENOENT") {
      try { await fsp.rename(alias, alias + ".old-" + Date.now()); } catch (_) {}
    }
  }
  try {
    if (process.platform === "win32") await fsp.copyFile(target, alias);
    else await fsp.symlink(path.basename(target), alias);
  } catch (_) {
    try { await fsp.copyFile(target, alias); } catch (e) {
      console.warn("[harness] could not update lrf:", e && e.message);
    }
  }
  return alias;
}

async function aliasMatches(dest) {
  const alias = aliasPath();
  try {
    if (process.platform !== "win32") {
      const st = await fsp.lstat(alias);
      if (st.isSymbolicLink()) return (await fsp.readlink(alias)) === path.basename(dest);
    }
    const [a, b] = await Promise.all([sha256File(alias), sha256File(dest)]);
    return a === b;
  } catch (_) {
    return false;
  }
}

async function ensureHarness() {
  const dest = installPath();
  const bundled = bundledHarnessPath();
  try {
    await fsp.access(dest);
    if (bundled) {
      const [want, have] = await Promise.all([sha256File(bundled), sha256File(dest)]);
      if (want !== have) return installHarness();
    }
    // the mode may have changed since lrf was set: make it follow
    if (!await aliasMatches(aliasTarget(dest))) await pointAlias(aliasTarget(dest));
    try { await addToUserPath(path.dirname(dest)); } catch (_) {}
    await addToCurrentPath(path.dirname(dest));
    return { ok: true, installed: false, path: dest, alias: aliasPath() };
  } catch (_) {
    return installHarness();
  }
}

module.exports = { installHarness, ensureHarness, assetName, installPath, aliasPath,
  setVariant, variant, aliasTarget,
  releaseForAsset, chooseRelease, readManifest, manifestPath,
  addToUserPath, addToUnixPath, bundledHarnessPath };
