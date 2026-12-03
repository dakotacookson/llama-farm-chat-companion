"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { LspManager } = require("../lib/lsp");

function fixtures() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lsp-root-"));
  fs.writeFileSync(path.join(root, "a.foo"), "const alpha = 1;\nfunction beta() {}\n");
  const server = path.join(__dirname, "..", "test-fixtures", "fake-lsp.js");
  return { root, server };
}

function manager(server) {
  return new LspManager({ timeout: 4000, servers: [{
    match: [".foo"], command: process.execPath, args: [server],
  }] });
}

test("LSP symbols, definition, references, hover, diagnostics", async () => {
  const { root, server } = fixtures();
  const m = manager(server);
  try {
    const sym = await m.call("lsp_symbols", root, { path: "a.foo" });
    assert.equal(sym.symbols[0].name, "alpha");
    assert.equal(sym.symbols[0].line, 2);
    const def = await m.call("lsp_definition", root, { path: "a.foo", line: 1, character: 1 });
    assert.equal(def.locations[0].line, 3);
    const refs = await m.call("lsp_references", root, { path: "a.foo", line: 1, character: 1 });
    assert.equal(refs.locations[0].character, 4);
    const hover = await m.call("lsp_hover", root, { path: "a.foo", line: 1, character: 1 });
    assert.match(hover.hover, /alpha/);
    const diag = await m.call("lsp_diagnostics", root, { path: "a.foo" });
    assert.equal(diag.diagnostics[0].message, "fake warning");
    const ws = await m.call("lsp_workspace_symbols", root, { path: "a.foo", query: "beta" });
    assert.equal(ws.symbols[0].name, "beta");
  } finally {
    await m.stopAll();
  }
});
