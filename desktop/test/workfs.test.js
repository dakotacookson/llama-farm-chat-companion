"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const w = require("../lib/workfs");

function tmp() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "workfs-"));
  fs.mkdirSync(path.join(d, "src"));
  fs.writeFileSync(path.join(d, "src", "a.js"), "const x = 1;\n");
  fs.writeFileSync(path.join(d, "README.md"), "hello\n");
  return d;
}

test("read/list/glob/grep stay inside workspace", () => {
  const d = tmp();
  assert.equal(w.listDir(d).entries.length, 2);
  assert.match(w.readFile(d, "src/a.js").content, /const x/);
  assert.deepEqual(w.globFiles(d, "**/*.js").paths, ["src/a.js"]);
  assert.equal(w.grepFiles(d, "const").matches[0].path, "src/a.js");
  assert.throws(() => w.readFile(d, "../x"), /escapes/);
});

test("write/edit and patch", () => {
  const d = tmp();
  w.writeFile(d, "src/new.txt", "one two\n");
  const e = w.editFile(d, "src/new.txt", "two", "three");
  assert.equal(e.replacements, 1);
  assert.equal(fs.readFileSync(path.join(d, "src/new.txt"), "utf8"), "one three\n");
  const patch = [
    "--- a/src/new.txt",
    "+++ b/src/new.txt",
    "@@ -1 +1 @@",
    "-one three",
    "+one four",
    "",
  ].join("\n");
  w.applyPatch(d, patch);
  assert.equal(fs.readFileSync(path.join(d, "src/new.txt"), "utf8"), "one four\n");
  assert.throws(() => w.editFile(d, "src/new.txt", "missing", "x"), /not found/);
});

test("snapshots restore edited and created files", () => {
  const s = require("../lib/snapshots");
  const d = tmp();
  const snapRoot = fs.mkdtempSync(path.join(os.tmpdir(), "snaps-"));
  const first = s.snapshot(d, ["src/a.js", "src/new.txt"], snapRoot);
  fs.writeFileSync(path.join(d, "src", "a.js"), "changed\n");
  fs.writeFileSync(path.join(d, "src", "new.txt"), "new\n");
  s.restore(d, first.id, snapRoot);
  assert.equal(fs.readFileSync(path.join(d, "src", "a.js"), "utf8"), "const x = 1;\n");
  assert.equal(fs.existsSync(path.join(d, "src", "new.txt")), false);
  assert.equal(s.list(d, snapRoot).snapshots[0].id, first.id);
});

test("discovers AGENTS.md at root and nested paths", () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, "AGENTS.md"), "root rules\n");
  fs.mkdirSync(path.join(d, "src", "deep"), { recursive: true });
  fs.writeFileSync(path.join(d, "src", "AGENTS.md"), "src rules\n");
  const ctx = w.projectContext(d);
  const paths = ctx.files.map((f) => f.path);
  assert.ok(paths.includes("AGENTS.md"));
  assert.ok(paths.includes("src/AGENTS.md"));
});

test("code outline/symbols/references", () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, "src", "b.py"),
    "class Thing:\n    pass\n\ndef build(x):\n    return x\n");
  const outline = w.codeOutline(d, "src/b.py").symbols.map(s => s.name);
  assert.deepEqual(outline, ["Thing", "build"]);
  const found = w.codeSymbols(d, "build").symbols;
  assert.ok(found.some(s => s.name === "build" && s.path === "src/b.py"));
  const refs = w.codeReferences(d, "build").matches;
  assert.ok(refs.some(m => m.path === "src/b.py" && m.line === 4));
});
