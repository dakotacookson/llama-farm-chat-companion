"use strict";
let buf = Buffer.alloc(0);
function send(obj) {
  const b = Buffer.from(JSON.stringify(obj));
  process.stdout.write(Buffer.concat([Buffer.from(`Content-Length: ${b.length}\r\n\r\n`), b]));
}
function onMessage(m) {
  if (m.method === "initialize") return send({ jsonrpc: "2.0", id: m.id, result: { capabilities: {} } });
  if (m.method === "textDocument/didOpen") {
    const uri = m.params.textDocument.uri;
    send({ jsonrpc: "2.0", method: "textDocument/publishDiagnostics",
      params: { uri, diagnostics: [{ range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } }, severity: 2, message: "fake warning", source: "fake" }] } });
    return;
  }
  if (m.method === "textDocument/documentSymbol") {
    return send({ jsonrpc: "2.0", id: m.id, result: [{ name: "alpha", kind: 12,
      range: { start: { line: 1, character: 0 }, end: { line: 2, character: 0 } } }] });
  }
  if (m.method === "textDocument/definition" || m.method === "textDocument/references") {
    return send({ jsonrpc: "2.0", id: m.id, result: [{ uri: "file:///tmp/a.foo",
      range: { start: { line: 2, character: 3 }, end: { line: 2, character: 8 } } }] });
  }
  if (m.method === "textDocument/hover") {
    return send({ jsonrpc: "2.0", id: m.id, result: { contents: "alpha: number" } });
  }
  if (m.method === "workspace/symbol") {
    return send({ jsonrpc: "2.0", id: m.id, result: [{ name: "beta", kind: 12,
      location: { uri: "file:///tmp/a.foo", range: { start: { line: 4, character: 1 }, end: { line: 4, character: 2 } } } }] });
  }
  if (m.id != null) send({ jsonrpc: "2.0", id: m.id, result: null });
}
process.stdin.on("data", (chunk) => {
  buf = Buffer.concat([buf, chunk]);
  while (true) {
    const sep = buf.indexOf("\r\n\r\n");
    if (sep < 0) return;
    const m = /Content-Length:\s*(\d+)/i.exec(buf.slice(0, sep).toString());
    if (!m) { buf = buf.slice(sep + 4); continue; }
    const len = Number(m[1]);
    const start = sep + 4;
    if (buf.length < start + len) return;
    const body = buf.slice(start, start + len).toString();
    buf = buf.slice(start + len);
    try { onMessage(JSON.parse(body)); } catch (_) {}
  }
});
