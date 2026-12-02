"use strict";
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { promisify } = require("util");
const run = promisify(execFile);

function canonicalPath(p) {
  let r = path.resolve(String(p || ""));
  try {
    r = (process.platform === "win32" && fs.realpathSync.native)
      ? fs.realpathSync.native(r) : fs.realpathSync(r);
  } catch (_) {}
  return process.platform === "win32"
    ? r.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase()
    : r.replace(/\/+$/, "");
}

function samePath(a, b) { return canonicalPath(a) === canonicalPath(b); }

async function git(cwd, args) {
  try {
    const r = await run("git", args, { cwd, timeout: 30000, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
    return { out: String(r.stdout || ""), err: String(r.stderr || "") };
  } catch (e) {
    throw new Error(String(e.stderr || e.message || e).trim().slice(0, 2000));
  }
}

async function status(workspace) {
  const { out } = await git(workspace, ["status", "--porcelain=v1", "-b"]);
  const files = [];
  let branch = "";
  for (const line of out.split(/\r?\n/)) {
    if (!line) continue;
    if (line.startsWith("## ")) {
      branch = line.slice(3).split("...")[0].trim();
      continue;
    }
    files.push({ status: line.slice(0, 2).trim(), path: line.slice(3).trim() });
  }
  return { branch, files, clean: files.length === 0 };
}

async function diff(workspace, opts = {}) {
  const args = ["diff", "--no-ext-diff", `--unified=${Math.max(0, Math.min(20, Number(opts.context) || 3))}`];
  if (opts.staged) args.push("--cached");
  if (opts.path) args.push("--", String(opts.path));
  const { out } = await git(workspace, args);
  return { diff: out.slice(0, 200000), truncated: out.length > 200000 };
}

async function branches(workspace) {
  const { out } = await git(workspace, ["branch", "--format=%(refname:short)\t%(HEAD)"]);
  const rows = out.split(/\r?\n/).filter(Boolean).map((l) => {
    const [name, head] = l.split("\t");
    return { name, current: head === "*" };
  });
  return { branches: rows };
}

async function worktreeList(workspace) {
  const { out } = await git(workspace, ["worktree", "list", "--porcelain"]);
  const rows = [];
  let cur = null;
  for (const line of out.split(/\r?\n/)) {
    if (line.startsWith("worktree ")) {
      if (cur) rows.push(cur);
      const raw = line.slice(9).trim();
      let resolved = raw;
      try { resolved = fs.realpathSync(raw); } catch (_) {}
      cur = { path: resolved, branch: "", head: "" };
    }
    else if (cur && line.startsWith("HEAD ")) cur.head = line.slice(5);
    else if (cur && line.startsWith("branch ")) cur.branch = line.slice(7).replace(/^refs\/heads\//, "");
    else if (cur && line === "bare") cur.bare = true;
  }
  if (cur) rows.push(cur);
  return { worktrees: rows };
}

function safeWorktreePath(workspace, name, requested) {
  const base = path.resolve(workspace);
  const parent = path.join(path.dirname(base), ".farm-worktrees");
  const target = requested ? path.resolve(requested) : path.join(parent, String(name || "worktree"));
  if (target === base || target.startsWith(base + path.sep)) {
    throw new Error("worktree must live outside the main workspace");
  }
  return target;
}

async function worktreeCreate(workspace, opts = {}) {
  const name = String(opts.name || "worktree").replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 60) || "worktree";
  const target = safeWorktreePath(workspace, name, opts.path);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (fs.existsSync(target)) throw new Error("worktree path already exists");
  const branch = String(opts.branch || "farm/" + name);
  await git(workspace, ["worktree", "add", "-b", branch, target]);
  return { path: fs.realpathSync(target), branch };
}

async function worktreeRemove(workspace, opts = {}) {
  const target = fs.realpathSync(path.resolve(String(opts.path || "")));
  const list = await worktreeList(workspace);
  if (!list.worktrees.some((w) => samePath(w.path, target))) {
    throw new Error("path is not a registered worktree");
  }
  const args = ["worktree", "remove"];
  if (opts.force) args.push("--force");
  args.push(target);
  await git(workspace, args);
  return { removed: target };
}

module.exports = { status, diff, branches, worktreeList, worktreeCreate, worktreeRemove, samePath, canonicalPath };
