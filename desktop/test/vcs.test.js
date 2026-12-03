"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const vcs = require("../lib/vcs");

let hasGit = true;
try { execFileSync("git", ["--version"], { stdio: "ignore" }); } catch (_) { hasGit = false; }

function repo() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "vcs-"));
  execFileSync("git", ["init", "-q"], { cwd: d });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: d });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: d });
  fs.writeFileSync(path.join(d, "a.txt"), "one\n");
  execFileSync("git", ["add", "."], { cwd: d });
  execFileSync("git", ["commit", "-qm", "init"], { cwd: d });
  return d;
}

test("git status/diff/branches", { skip: !hasGit }, async () => {
  const d = repo();
  fs.writeFileSync(path.join(d, "a.txt"), "two\n");
  const st = await vcs.status(d);
  assert.equal(st.files.length, 1);
  const diff = await vcs.diff(d);
  assert.match(diff.diff, /-one/);
  const br = await vcs.branches(d);
  assert.ok(br.branches.some((b) => b.current));
});

test("worktree create/list/remove", { skip: !hasGit }, async () => {
  const d = repo();
  const wt = await vcs.worktreeCreate(d, { name: "feature" });
  const list = await vcs.worktreeList(d);
  assert.ok(list.worktrees.some((w) => vcs.samePath(w.path, wt.path)),
    JSON.stringify({ listed: list.worktrees.map((w) => w.path), created: wt.path }));
  await vcs.worktreeRemove(d, { path: wt.path, force: true });
});
