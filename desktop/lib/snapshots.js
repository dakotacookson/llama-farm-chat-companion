"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const w = require("./workfs");

function dirFor(snapRoot, workspace) {
  const key = crypto.createHash("sha1").update(fs.realpathSync(path.resolve(workspace))).digest("hex").slice(0, 16);
  const dir = path.join(snapRoot, key);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function snapshot(workspace, paths, snapRoot) {
  const root = fs.realpathSync(path.resolve(workspace));
  const dir = dirFor(snapRoot, root);
  const id = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14) +
    "-" + crypto.randomBytes(4).toString("hex");
  const entry = path.join(dir, id);
  fs.mkdirSync(path.join(entry, "files"), { recursive: true });
  const files = [];
  for (const rel of [...new Set((paths || []).filter(Boolean))]) {
    const target = w.safePath(root, rel);
    const existed = fs.existsSync(target) && fs.statSync(target).isFile();
    if (existed) {
      const dest = path.join(entry, "files", ...rel.replace(/\\/g, "/").split("/"));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(target, dest);
    }
    files.push({ path: rel, existed });
  }
  fs.writeFileSync(path.join(entry, "meta.json"), JSON.stringify({
    id, created: new Date().toISOString(), workspace: root, files,
  }, null, 2));
  return { id, files: files.map((f) => f.path) };
}

function list(workspace, snapRoot, limit = 50) {
  const dir = dirFor(snapRoot, workspace);
  const rows = [];
  for (const name of fs.readdirSync(dir).sort().reverse()) {
    if (rows.length >= limit) break;
    try {
      const meta = JSON.parse(fs.readFileSync(path.join(dir, name, "meta.json"), "utf8"));
      rows.push(meta);
    } catch (_) {}
  }
  return { snapshots: rows, truncated: rows.length >= limit };
}

function restore(workspace, id, snapRoot, paths) {
  const root = fs.realpathSync(path.resolve(workspace));
  const dir = dirFor(snapRoot, root);
  const entry = path.join(dir, String(id || ""));
  if (!entry.startsWith(dir + path.sep)) throw new Error("invalid snapshot id");
  const meta = JSON.parse(fs.readFileSync(path.join(entry, "meta.json"), "utf8"));
  const want = new Set((paths || []).filter(Boolean));
  const restored = [];
  for (const f of meta.files || []) {
    if (want.size && !want.has(f.path)) continue;
    const target = w.safePath(root, f.path);
    if (f.existed) {
      const src = path.join(entry, "files", ...f.path.replace(/\\/g, "/").split("/"));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(src, target);
    } else if (fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
    restored.push(f.path);
  }
  return { id, restored };
}

module.exports = { snapshot, list, restore };
