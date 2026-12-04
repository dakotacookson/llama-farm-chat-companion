"use strict";
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

const REPO = process.env.HARNESS_REPO || "dakotacookson/Llama-RPC-Farm";
const API = `https://api.github.com/repos/${REPO}/releases`;

function assetFor() {
  if (process.env.HARNESS_ASSET) return process.env.HARNESS_ASSET;
  const arch = process.arch === "x64" ? "amd64" : process.arch;
  if (process.platform === "win32") return "harness-windows-amd64.exe";
  if (process.platform === "linux") return "harness-linux-" + arch;
  if (process.platform === "darwin") return "harness-darwin-" + arch;
  throw new Error("unsupported build platform: " + process.platform + "/" + process.arch);
}

async function sha256(file) {
  const h = crypto.createHash("sha256");
  const stream = fs.createReadStream(file);
  for await (const chunk of stream) h.update(chunk);
  return h.digest("hex");
}

async function fetchJson(url) {
  const headers = { "User-Agent": "llama-farm-companion-build" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = "Bearer " + process.env.GITHUB_TOKEN;
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error("GitHub HTTP " + r.status);
  return r.json();
}

async function main() {
  const asset = assetFor();
  // HARNESS_TAG pins the bundle to a specific farm release. The companion has
  // its own version line and may intentionally run against an older/newer farm
  // app, so an explicit pin here is authoritative: if it cannot be honored we
  // fail instead of silently bundling "latest".
  const pin = String(process.env.HARNESS_TAG || "").trim();
  let found = null;
  if (pin) {
    const rel = await fetchJson(`${API}/tags/${encodeURIComponent(pin)}`);
    if (!rel || rel.draft) throw new Error("pinned release " + pin + " is missing or a draft");
    const entry = (rel.assets || []).find(a => a.name === asset);
    if (!entry) throw new Error("pinned release " + pin + " has no " + asset);
    found = { rel, entry };
  } else {
    const releases = await fetchJson(`${API}?per_page=30`);
    // Sort newest-first: the API list order can put an older stable release
    // ahead of a newer staging/main build, which would bundle a stale harness.
    const releaseTime = (r) => Date.parse((r && (r.published_at || r.created_at)) || "") || 0;
    const ordered = (releases || [])
      .filter((r) => r && !r.draft)
      .sort((a, b) => releaseTime(b) - releaseTime(a));
    const pick = (list) => {
      for (const rel of list) {
        const entry = (rel.assets || []).find(a => a.name === asset);
        if (entry) return { rel, entry };
      }
      return null;
    };
    // Prefer a stable farm release for a normal companion build; only fall
    // back to a staging prerelease if no stable release carries the asset.
    found = pick(ordered.filter((r) => !r.prerelease)) || pick(ordered);
  }
  if (!found) throw new Error("could not find " + asset + " in a farm release");
  const outDir = path.join(__dirname, "..", "resources", "harness");
  const out = path.join(outDir, asset);
  await fsp.mkdir(outDir, { recursive: true });
  const r = await fetch(found.entry.browser_download_url, {
    headers: { "User-Agent": "llama-farm-companion-build" }, redirect: "follow",
  });
  if (!r.ok) throw new Error("download HTTP " + r.status);
  await fsp.writeFile(out, Buffer.from(await r.arrayBuffer()));
  const actual = await sha256(out);
  const sums = (found.rel.assets || []).find(a => a.name === asset + ".sha256");
  if (sums) {
    const sr = await fetch(sums.browser_download_url, { redirect: "follow" });
    if (sr.ok) {
      const expected = (await sr.text()).trim().split(/\s+/)[0].toLowerCase();
      if (expected && expected !== actual) throw new Error("checksum mismatch for " + asset);
    }
  }
  if (!out.endsWith(".exe")) await fsp.chmod(out, 0o755);
  if (process.platform === "darwin") {
    try {
      execFileSync("xattr", ["-d", "com.apple.quarantine", out], { stdio: "ignore" });
    } catch (_) {}
  }
  // Record the pin so the runtime installer copies/downloads exactly this
  // release instead of whatever the farm happens to publish later.
  const manifest = {
    repo: REPO,
    tag: found.rel.tag_name,
    asset,
    sha256: actual,
    published_at: found.rel.published_at || found.rel.created_at || "",
    pinned: Boolean(pin),
    fetched_at: new Date().toISOString(),
  };
  await fsp.writeFile(path.join(outDir, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n");
  const st = await fsp.stat(out);
  console.log(`Bundled ${asset} from ${found.rel.tag_name} (${st.size} bytes) -> ${out}`);
  console.log(`Pinned harness to ${found.rel.tag_name} (sha256 ${actual.slice(0, 12)}…)`);
}

main().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
