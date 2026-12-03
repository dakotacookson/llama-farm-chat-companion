#!/usr/bin/env node
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const w = require("../desktop/lib/workfs");

function workspace() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "farm-coding-eval-"));
  fs.mkdirSync(path.join(d, "src"), { recursive: true });
  fs.writeFileSync(path.join(d, "src", "app.py"),
    "class Runner:\n    pass\n\ndef start(name):\n    return name\n");
  fs.writeFileSync(path.join(d, "src", "app.js"),
    "export function boot() { return 1; }\nexport class Server {}\n");
  return d;
}

const cases = [
  ["python outline", (d) => w.codeOutline(d, "src/app.py").symbols.map(s => s.name), ["Runner", "start"]],
  ["js outline", (d) => w.codeOutline(d, "src/app.js").symbols.map(s => s.name), ["boot", "Server"]],
  ["symbol search", (d) => w.codeSymbols(d, "start").symbols.map(s => s.name), ["start"]],
  ["reference search", (d) => w.codeReferences(d, "start").matches.map(m => m.path), ["src/app.py"]],
];

let passed = 0;
const results = [];
for (const [name, run, expected] of cases) {
  const d = workspace();
  let got;
  try { got = run(d); } catch (e) { got = ["[error] " + e.message]; }
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (ok) passed++;
  results.push({ name, ok, expected, got });
}
console.log(JSON.stringify({ passed, total: cases.length, results }, null, 2));
process.exit(passed === cases.length ? 0 : 1);
