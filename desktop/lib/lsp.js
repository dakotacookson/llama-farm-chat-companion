"use strict";
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const { pathToFileURL, fileURLToPath } = require("url");

const LANG_BY_EXT = {
  ".ts": "typescript", ".tsx": "typescriptreact", ".js": "javascript",
  ".jsx": "javascriptreact", ".mjs": "javascript", ".cjs": "javascript",
  ".py": "python", ".go": "go", ".rs": "rust", ".c": "c", ".h": "c",
  ".cc": "cpp", ".cpp": "cpp", ".cxx": "cpp", ".hpp": "cpp",
};
const DEFAULT_SERVERS = [
  { match: [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"],
    command: "typescript-language-server", args: ["--stdio"],
    roots: ["tsconfig.json", "jsconfig.json", "package.json"] },
  { match: [".py"], command: "pyright-langserver", args: ["--stdio"],
    roots: ["pyproject.toml", "setup.py", "requirements.txt", ".git"] },
  { match: [".go"], command: "gopls", args: [], roots: ["go.mod", ".git"] },
  { match: [".rs"], command: "rust-analyzer", args: [], roots: ["Cargo.toml", ".git"] },
  { match: [".c", ".h", ".cc", ".cpp", ".cxx", ".hpp"],
    command: "clangd", args: [], roots: ["compile_commands.json", ".git"] },
];

function languageId(file) {
  return LANG_BY_EXT[path.extname(file || "").toLowerCase()] || "plaintext";
}

function uriOf(file) { return pathToFileURL(path.resolve(file)).href; }

function flattenSymbols(items, out = []) {
  for (const s of items || []) {
    if (!s || typeof s !== "object") continue;
    const r = s.range || s.location?.range || {};
    const start = r.start || {};
    out.push({
      name: String(s.name || ""),
      kind: Number(s.kind || 0),
      detail: String(s.detail || ""),
      line: Number(start.line || 0) + 1,
      character: Number(start.character || 0) + 1,
      children: Array.isArray(s.children) ? s.children.length : 0,
    });
    if (Array.isArray(s.children) && s.children.length) flattenSymbols(s.children, out);
  }
  return out;
}

function flattenLocations(result) {
  const arr = Array.isArray(result) ? result : (result ? [result] : []);
  const out = [];
  for (const it of arr) {
    if (!it) continue;
    const loc = it.location || it;
    const uri = loc.uri || it.targetUri || "";
    const range = loc.range || it.targetSelectionRange || {};
    const start = range.start || {};
    if (!uri) continue;
    let file = uri;
    try { file = fileURLToPath(uri); } catch (_) {}
    out.push({ path: file, line: Number(start.line || 0) + 1,
               character: Number(start.character || 0) + 1 });
  }
  return out;
}

class LspClient {
  constructor(command, args, root, opts = {}) {
    this.command = command;
    this.args = args || [];
    this.root = root;
    this.timeout = opts.timeout || 8000;
    this.proc = null;
    this.seq = 1;
    this.pending = new Map();
    this.opened = new Map();
    this._diagnostics = new Map();
    this.diagWaiters = new Map();
    this.buffer = Buffer.alloc(0);
    this.ready = null;
    this.stderr = "";
  }

  _start() {
    if (this.ready) return this.ready;
    this.ready = new Promise((resolve, reject) => {
      try {
        this.proc = spawn(this.command, this.args, {
          cwd: this.root, stdio: ["pipe", "pipe", "pipe"],
          env: { ...process.env },
        });
      } catch (e) {
        reject(e);
        return;
      }
      const fail = (e) => reject(e);
      this.proc.once("error", fail);
      this.proc.once("exit", (code, sig) => {
        const msg = `LSP ${this.command} exited (${code ?? sig})${this.stderr ? ": " + this.stderr.slice(-500) : ""}`;
        for (const p of this.pending.values()) p.reject(new Error(msg));
        this.pending.clear();
      });
      this.proc.stdout.on("data", (b) => this._onData(b));
      this.proc.stderr.on("data", (b) => { this.stderr += b.toString(); });
      this.proc.stdin.on("error", () => {});
      this._request("initialize", {
        processId: process.pid,
        rootUri: pathToFileURL(this.root).href,
        workspaceFolders: [{ uri: pathToFileURL(this.root).href, name: path.basename(this.root) }],
        capabilities: {
          textDocument: {
            documentSymbol: { hierarchicalDocumentSymbolSupport: true },
            definition: {}, references: {}, hover: {}, diagnostics: {},
          },
          workspace: { symbol: {} },
        },
      }).then((r) => { this.initResult = r; this._notify("initialized", {}); resolve(r); })
        .catch(reject);
    });
    return this.ready;
  }

  _write(obj) {
    const p = this.proc;
    if (!p || !p.stdin || p.stdin.destroyed || !p.stdin.writable) return;
    const body = Buffer.from(JSON.stringify(obj), "utf8");
    const head = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, "ascii");
    try { p.stdin.write(Buffer.concat([head, body])); } catch (_) {}
  }

  _onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (true) {
      const sep = this.buffer.indexOf("\r\n\r\n");
      if (sep < 0) return;
      const head = this.buffer.slice(0, sep).toString("ascii");
      const m = /(?:^|\r\n)Content-Length:\s*(\d+)/i.exec(head);
      if (!m) { this.buffer = this.buffer.slice(sep + 4); continue; }
      const len = Number(m[1]);
      const start = sep + 4;
      if (this.buffer.length < start + len) return;
      const body = this.buffer.slice(start, start + len).toString("utf8");
      this.buffer = this.buffer.slice(start + len);
      let msg;
      try { msg = JSON.parse(body); } catch (_) { continue; }
      this._onMessage(msg);
    }
  }

  _onMessage(msg) {
    if (msg.id != null && (msg.result !== undefined || msg.error !== undefined)) {
      const p = this.pending.get(msg.id);
      if (p) {
        this.pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else p.resolve(msg.result);
      }
      return;
    }
    if (msg.method === "textDocument/publishDiagnostics") {
      const uri = msg.params?.uri || "";
      const diags = msg.params?.diagnostics || [];
      this._diagnostics.set(uri, diags);
      const w = this.diagWaiters.get(uri);
      if (w) { this.diagWaiters.delete(uri); clearTimeout(w.timer); w.resolve(diags); }
    }
  }

  _request(method, params) {
    const id = this.seq++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`LSP timeout: ${method}`));
      }, this.timeout);
      this.pending.set(id, { resolve, reject, timer });
      this._write({ jsonrpc: "2.0", id, method, params });
    });
  }

  _notify(method, params) {
    this._write({ jsonrpc: "2.0", method, params });
  }

  async open(file) {
    await this._start();
    const abs = path.resolve(file);
    if (this.opened.has(abs)) return this.opened.get(abs);
    const text = fs.readFileSync(abs, "utf8");
    const uri = uriOf(abs);
    this._notify("textDocument/didOpen", {
      textDocument: { uri, languageId: languageId(abs), version: 1, text },
    });
    this.opened.set(abs, { uri, version: 1 });
    return this.opened.get(abs);
  }

  async symbols(file) {
    const d = await this.open(file);
    return flattenSymbols(await this._request("textDocument/documentSymbol", {
      textDocument: { uri: d.uri },
    }));
  }

  async workspaceSymbols(query) {
    await this._start();
    return flattenSymbols(await this._request("workspace/symbol", {
      query: String(query || ""),
    }));
  }

  async definition(file, line, character) {
    const d = await this.open(file);
    return flattenLocations(await this._request("textDocument/definition", {
      textDocument: { uri: d.uri },
      position: { line: Math.max(0, line - 1), character: Math.max(0, character - 1) },
    }));
  }

  async references(file, line, character) {
    const d = await this.open(file);
    return flattenLocations(await this._request("textDocument/references", {
      textDocument: { uri: d.uri },
      position: { line: Math.max(0, line - 1), character: Math.max(0, character - 1) },
      context: { includeDeclaration: true },
    }));
  }

  async hover(file, line, character) {
    const d = await this.open(file);
    const r = await this._request("textDocument/hover", {
      textDocument: { uri: d.uri },
      position: { line: Math.max(0, line - 1), character: Math.max(0, character - 1) },
    });
    const contents = r && r.contents;
    if (Array.isArray(contents)) return contents.map((x) => typeof x === "string" ? x : (x.value || "")).join("\n");
    return typeof contents === "string" ? contents : (contents?.value || "");
  }

  async diagnostics(file) {
    const uri = uriOf(file);
    let waiter = this.diagWaiters.get(uri);
    if (!waiter) {
      waiter = {};
      this.diagWaiters.set(uri, waiter);
    }
    const d = await this.open(file);
    const key = d.uri;
    if (!this.diagWaiters.has(key)) this.diagWaiters.set(key, waiter);
    return new Promise((resolve) => {
      const done = (diags) => resolve((diags || []).map((x) => ({
        line: Number(x.range?.start?.line || 0) + 1,
        character: Number(x.range?.start?.character || 0) + 1,
        severity: Number(x.severity || 0),
        message: String(x.message || ""),
        source: String(x.source || ""),
      })));
      waiter.resolve = done;
      waiter.timer = setTimeout(() => {
        this.diagWaiters.delete(key);
        done(this._diagnostics.get(key) || []);
      }, 2500);
      // A server may publish immediately after didOpen, before open() returned.
      if (this._diagnostics.has(key)) {
        clearTimeout(waiter.timer);
        this.diagWaiters.delete(key);
        done(this._diagnostics.get(key));
      }
    });
  }

  async stop() {
    const p = this.proc;
    this.proc = null;
    if (!p) return;
    try { if (p.stdin && !p.stdin.destroyed && p.stdin.writable) p.stdin.end(); } catch (_) {}
    try { p.kill(); } catch (_) {}
  }
}

class LspManager {
  constructor(opts = {}) {
    this.opts = opts;
    this.clients = new Map();
    this.config = opts.servers || null;
  }

  _serverFor(file, root) {
    const ext = path.extname(file || "").toLowerCase();
    const custom = Array.isArray(this.config) ? this.config : [];
    const rows = custom.concat(DEFAULT_SERVERS);
    return rows.find((s) => (s.match || []).includes(ext)) || null;
  }

  async _client(file, root) {
    const spec = this._serverFor(file, root);
    if (!spec) throw new Error("no LSP server configured for " + path.extname(file));
    const key = [root, spec.command, ...(spec.args || [])].join("|");
    let c = this.clients.get(key);
    if (!c) {
      c = new LspClient(spec.command, spec.args || [], root, this.opts);
      this.clients.set(key, c);
    }
    return c;
  }

  async call(op, root, args = {}) {
    const file = args.path ? path.resolve(root, args.path) : "";
    if (!file || !fs.existsSync(file)) throw new Error("file not found: " + (args.path || ""));
    const c = await this._client(file, root);
    switch (op) {
      case "lsp_symbols": return { symbols: await c.symbols(file) };
      case "lsp_workspace_symbols": return { symbols: await c.workspaceSymbols(args.query || "") };
      case "lsp_definition": return { locations: await c.definition(file, Number(args.line || 1), Number(args.character || 1)) };
      case "lsp_references": return { locations: await c.references(file, Number(args.line || 1), Number(args.character || 1)) };
      case "lsp_hover": return { hover: await c.hover(file, Number(args.line || 1), Number(args.character || 1)) };
      case "lsp_diagnostics": return { diagnostics: await c.diagnostics(file) };
      default: throw new Error("unknown LSP operation: " + op);
    }
  }

  async stopAll() {
    const clients = [...this.clients.values()];
    this.clients.clear();
    await Promise.all(clients.map((c) => c.stop().catch(() => {})));
  }
}

function installHint(command) {
  if (command === "typescript-language-server") return "npm i -g typescript-language-server typescript";
  if (command === "pyright-langserver") return "npm i -g pyright";
  if (command === "gopls") return "go install golang.org/x/tools/gopls@latest";
  if (command === "rust-analyzer") return "rustup component add rust-analyzer";
  if (command === "clangd") return "install clangd / clang-tools";
  return "install " + command;
}

module.exports = { LspManager, LspClient, languageId, installHint };
