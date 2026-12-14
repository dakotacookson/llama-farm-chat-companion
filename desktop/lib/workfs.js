"use strict";
const fs = require("fs");
const path = require("path");

const SKIP_DIRS = new Set([".git", "node_modules", ".venv", "venv", "dist",
  "build", "target", ".next", ".cache"]);
const MAX_READ = 200000;

function toPosix(p) { return p.split(path.sep).join("/"); }

function safePath(root, rel) {
  const base = fs.realpathSync(path.resolve(root));
  const raw = String(rel || "").replace(/\0/g, "");
  const target = path.resolve(base, raw);
  if (target !== base && !target.startsWith(base + path.sep)) {
    throw new Error("path escapes workspace");
  }
  let probe = target;
  while (!fs.existsSync(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  const real = fs.realpathSync(probe);
  if (real !== base && !real.startsWith(base + path.sep)) {
    throw new Error("path escapes workspace");
  }
  return target;
}

function relOf(root, p) {
  return toPosix(path.relative(fs.realpathSync(path.resolve(root)), p));
}

function listDir(root, rel = "", limit = 500) {
  const dir = safePath(root, rel);
  const rows = [];
  for (const name of fs.readdirSync(dir)) {
    if (rows.length >= limit) break;
    const full = path.join(dir, name);
    let st;
    try { st = fs.lstatSync(full); } catch (_) { continue; }
    rows.push({
      path: relOf(root, full),
      name,
      type: st.isDirectory() ? "dir" : st.isSymbolicLink() ? "link" : "file",
      size: st.isFile() ? st.size : 0,
      mtime: Math.floor(st.mtimeMs),
    });
  }
  rows.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name)
    : a.type === "dir" ? -1 : 1));
  return { entries: rows, truncated: rows.length >= limit };
}

const MAX_LINES = 2000;
const MAX_LINE_CHARS = 4000;

// Stream a 1-based line range in 64 KB chunks: never loads the whole file, so
// agents can walk files of any size. Returns nextLine while lines remain.
function readLines(file, st, startLine, maxLines, maxBytes) {
  const start = Math.max(1, Number(startLine) || 1);
  const count = Math.max(1, Math.min(Number(maxLines) || 500, MAX_LINES));
  const budget = Math.max(1, Math.min(Number(maxBytes) || MAX_READ, MAX_READ));
  const fd = fs.openSync(file, "r");
  try {
    const head = Buffer.alloc(Math.min(8192, st.size));
    fs.readSync(fd, head, 0, head.length, 0);
    if (head.includes(0)) throw new Error("binary file: use read with offset/max_bytes");
    const out = [];
    const CAP = MAX_LINE_CHARS * 4; // bytes kept of one line (rest counted)
    let lineNo = 0, used = 0, more = false, last = start - 1, pos = 0;
    let carry = [], carryKept = 0, carryLen = 0;
    const take = (buf, trueLen) => {
      lineNo += 1;
      if (lineNo < start) return true;
      if (out.length >= count || used >= budget) { more = true; return false; }
      let text = buf.toString("utf-8").replace(/\r$/, "");
      if (trueLen > CAP || text.length > MAX_LINE_CHARS) {
        text = text.slice(0, MAX_LINE_CHARS) + ` …[line cut, ${trueLen} bytes]`;
      }
      out.push(`${lineNo}\t${text}`);
      used += text.length + 1;
      last = lineNo;
      return true;
    };
    const keep = (seg) => {
      carryLen += seg.length;
      if (carryKept < CAP && seg.length) {
        const part = seg.subarray(0, CAP - carryKept);
        carry.push(Buffer.from(part));
        carryKept += part.length;
      }
    };
    const chunk = Buffer.alloc(65536);
    let going = true;
    while (going) {
      const n = fs.readSync(fd, chunk, 0, chunk.length, pos);
      if (n <= 0) break;
      pos += n;
      const data = chunk.subarray(0, n);
      let from = 0, i;
      while ((i = data.indexOf(10, from)) >= 0) {
        keep(data.subarray(from, i));
        const ok = take(Buffer.concat(carry), carryLen);
        carry = []; carryKept = 0; carryLen = 0;
        from = i + 1;
        if (!ok) { going = false; break; }
      }
      if (going) keep(data.subarray(from));
    }
    if (going && carryLen) take(Buffer.concat(carry), carryLen);
    const res = { start_line: start, end_line: last, content: out.join("\n"),
      truncated: more };
    if (more) res.next_line = last + 1;
    return res;
  } finally { fs.closeSync(fd); }
}

function readFile(root, rel, maxBytes = MAX_READ, opts = {}) {
  const file = safePath(root, rel);
  const st = fs.statSync(file);
  if (!st.isFile()) throw new Error("not a file");
  if (opts && (opts.startLine || opts.maxLines)) {
    return { path: relOf(root, file), size: st.size,
      ...readLines(file, st, opts.startLine, opts.maxLines, maxBytes) };
  }
  const offset = Math.max(0, Math.min(Number(opts && opts.offset) || 0, st.size));
  const take = Math.max(0, Math.min(st.size - offset,
    Math.min(Number(maxBytes) || MAX_READ, MAX_READ)));
  const buf = Buffer.alloc(take);
  const fd = fs.openSync(file, "r");
  try { fs.readSync(fd, buf, 0, take, offset); } finally { fs.closeSync(fd); }
  const binary = buf.includes(0);
  const end = offset + take;
  const res = {
    path: relOf(root, file), size: st.size, offset, truncated: st.size > end,
    encoding: binary ? "base64" : "utf-8",
    content: buf.toString(binary ? "base64" : "utf-8"),
  };
  if (st.size > end) res.next_offset = end;
  return res;
}

function globToRegex(pattern) {
  const p = toPosix(pattern || "**/*").replace(/^\/+/, "");
  let out = "^";
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === "*" && p[i + 1] === "*") {
      out += ".*"; i++;
      if (p[i + 1] === "/") i++;
    } else if (c === "*") out += "[^/]*";
    else if (c === "?") out += "[^/]";
    else out += c.replace(/[\\^$+?.()|{}[\]]/g, "\\$&");
  }
  out += "$";
  return new RegExp(out);
}

function walk(root, fn, limit, rel = "") {
  const dir = safePath(root, rel);
  let count = 0;
  const visit = (d, baseRel) => {
    let names;
    try { names = fs.readdirSync(d); } catch (_) { return; }
    for (const name of names) {
      if (count >= limit) return;
      if (SKIP_DIRS.has(name)) continue;
      const full = path.join(d, name);
      let st;
      try { st = fs.lstatSync(full); } catch (_) { continue; }
      if (st.isSymbolicLink()) continue;
      const r = baseRel ? `${baseRel}/${name}` : name;
      if (st.isDirectory()) { visit(full, r); if (count >= limit) return; }
      else if (st.isFile()) { count++; fn(full, r); }
    }
  };
  visit(dir, toPosix(rel));
  return count;
}

function globFiles(root, pattern, limit = 2000) {
  const re = globToRegex(pattern);
  const out = [];
  walk(root, (_full, rel) => {
    if (re.test(rel)) out.push(rel);
  }, limit);
  out.sort();
  return { paths: out, truncated: out.length >= limit };
}

function grepFiles(root, pattern, opts = {}) {
  const re = new RegExp(pattern, opts.ignore_case ? "i" : "");
  const limit = Math.min(1000, Math.max(1, Number(opts.limit) || 200));
  const fileRe = opts.glob ? globToRegex(opts.glob) : null;
  const out = [];
  walk(root, (full, rel) => {
    if (out.length >= limit) return;
    if (fileRe && !fileRe.test(rel)) return;
    let text;
    try { text = fs.readFileSync(full, "utf8"); } catch (_) { return; }
    if (text.includes("\0")) return;
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length && out.length < limit; i++) {
      if (re.test(lines[i])) out.push({ path: rel, line: i + 1, text: lines[i].slice(0, 500) });
    }
  }, opts.limit ? limit * 20 : 20000);
  return { matches: out, truncated: out.length >= limit };
}

function writeFile(root, rel, content, opts = {}) {
  const file = safePath(root, rel);
  if (opts.mkdir !== false) fs.mkdirSync(path.dirname(file), { recursive: true });
  const buf = Buffer.from(String(content ?? ""), "utf8");
  fs.writeFileSync(file, buf);
  return { path: relOf(root, file), bytes: buf.length };
}

function editFile(root, rel, oldText, newText, replaceAll = false) {
  const file = safePath(root, rel);
  const before = fs.readFileSync(file, "utf8");
  if (!oldText) throw new Error("old_text is required");
  if (!before.includes(oldText)) throw new Error("old_text not found");
  const after = replaceAll ? before.split(oldText).join(newText) : before.replace(oldText, newText);
  const count = replaceAll ? before.split(oldText).length - 1 : 1;
  fs.writeFileSync(file, after);
  return { path: relOf(root, file), replacements: count, bytes: Buffer.byteLength(after) };
}

function splitPath(raw) {
  let p = String(raw || "").trim().split("\t")[0];
  if (p.startsWith("a/") || p.startsWith("b/")) p = p.slice(2);
  return p;
}

function projectContext(root, opts = {}) {
  const base = fs.realpathSync(path.resolve(root));
  const maxDepth = Math.max(0, Math.min(8, Number(opts.max_depth) || 4));
  const files = [];
  const visit = (dir, rel, depth) => {
    let names;
    try { names = fs.readdirSync(dir); } catch (_) { return; }
    const agents = path.join(dir, "AGENTS.md");
    if (fs.existsSync(agents) && fs.statSync(agents).isFile()) {
      const text = fs.readFileSync(agents, "utf8").slice(0, 100000);
      files.push({ path: rel ? rel + "/AGENTS.md" : "AGENTS.md", text });
    }
    if (depth >= maxDepth) return;
    for (const name of names) {
      if (SKIP_DIRS.has(name)) continue;
      const full = path.join(dir, name);
      let st;
      try { st = fs.lstatSync(full); } catch (_) { continue; }
      if (!st.isDirectory() || st.isSymbolicLink()) continue;
      visit(full, rel ? rel + "/" + name : name, depth + 1);
    }
  };
  visit(base, "", 0);
  return { workspace: base, files };
}

function pathsInPatch(patchText) {
  const out = [];
  for (const line of String(patchText || "").split(/\r?\n/)) {
    if (!line.startsWith("+++ ")) continue;
    const p = splitPath(line.slice(4));
    if (p && p !== "/dev/null" && !out.includes(p)) out.push(p);
  }
  return out;
}

function applyPatch(root, patchText) {
  const lines = String(patchText || "").replace(/\r\n/g, "\n").split("\n");
  const files = [];
  let i = 0;
  while (i < lines.length) {
    if (!lines[i].startsWith("--- ")) { i++; continue; }
    const oldName = splitPath(lines[i].slice(4)); i++;
    if (i >= lines.length || !lines[i].startsWith("+++ ")) throw new Error("malformed patch: missing +++");
    const newName = splitPath(lines[i].slice(4)); i++;
    const targetRel = newName === "/dev/null" ? oldName : newName;
    if (!targetRel) throw new Error("patch path missing");
    const file = safePath(root, targetRel);
    const existed = fs.existsSync(file);
    const original = existed ? fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n").split("\n") : [];
    const out = [];
    let cursor = 0;
    while (i < lines.length && lines[i].startsWith("@@ ")) {
      const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(lines[i]);
      if (!m) throw new Error("malformed hunk header");
      const oldStart = parseInt(m[1], 10) - 1;
      const oldCount = m[2] == null ? 1 : parseInt(m[2], 10);
      while (cursor < oldStart && cursor < original.length) out.push(original[cursor++]);
      let consumed = 0;
      i++;
      while (i < lines.length && !lines[i].startsWith("@@ ") && !lines[i].startsWith("--- ")) {
        const l = lines[i];
        if (l.startsWith("\\ No newline")) { i++; continue; }
        if (l.startsWith(" ")) { out.push(l.slice(1)); cursor++; consumed++; }
        else if (l.startsWith("-")) { cursor++; consumed++; }
        else if (l.startsWith("+")) out.push(l.slice(1));
        else if (l === "") { /* trailing separator */ }
        else break;
        i++;
      }
      if (consumed !== oldCount) throw new Error("patch hunk count mismatch");
    }
    while (cursor < original.length) out.push(original[cursor++]);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, out.join("\n"));
    files.push({ path: relOf(root, file), created: !existed });
  }
  if (!files.length) throw new Error("no file hunks in patch");
  return { files };
}

module.exports = {
  safePath, listDir, readFile, globFiles, grepFiles, writeFile, editFile,
  applyPatch, pathsInPatch, projectContext, listArtifacts, deletePath,
  codeOutline, codeSymbols, codeReferences,
};


function _symPattern(rel) {
  const ext = path.extname(rel || "").toLowerCase();
  const out = [];
  if ([".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs"].includes(ext)) {
    out.push(/^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/);
    out.push(/^\s*(?:export\s+)?class\s+([A-Za-z_$][\w$]*)/);
    out.push(/^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/);
    out.push(/^\s*(?:public|private|protected|static|async|get|set|\s)*([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/);
  } else if (ext === ".py") {
    out.push(/^\s*class\s+([A-Za-z_]\w*)/);
    out.push(/^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/);
  } else if (ext === ".go") {
    out.push(/^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/);
    out.push(/^\s*type\s+([A-Za-z_]\w*)\s+struct/);
  } else if (ext === ".rs") {
    out.push(/^\s*(?:pub\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)/);
    out.push(/^\s*(?:pub\s+)?(?:struct|enum|trait)\s+([A-Za-z_]\w*)/);
  } else if ([".java", ".kt", ".cs", ".cpp", ".c", ".h", ".hpp"].includes(ext)) {
    out.push(/^\s*(?:public|private|protected|static|final|abstract|\s)*class\s+([A-Za-z_]\w*)/);
    out.push(/^\s*(?:public|private|protected|static|\s)*[A-Za-z_][\w<>\[\], ]*\s+([A-Za-z_]\w*)\s*\([^)]*\)\s*\{/);
  }
  return out;
}

function codeOutline(root, rel, limit = 500) {
  const file = safePath(root, rel);
  const text = readFile(root, rel, MAX_READ);
  if (text.encoding !== "utf-8") return { path: rel, symbols: [], truncated: false };
  const pats = _symPattern(rel);
  const symbols = [];
  const lines = String(text.content || "").split(/\r?\n/);
  for (let i = 0; i < lines.length && symbols.length < limit; i++) {
    for (const re of pats) {
      const m = re.exec(lines[i]);
      if (!m || !m[1]) continue;
      symbols.push({ name: m[1], line: i + 1, kind: /class|struct|enum|trait|type/i.test(lines[i]) ? "type" : "function", text: lines[i].trim().slice(0, 240) });
      break;
    }
  }
  return { path: relOf(root, file), symbols, truncated: symbols.length >= limit };
}

function codeSymbols(root, query, limit = 200) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return { symbols: [], truncated: false };
  const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const out = [];
  walk(root, (full, rel) => {
    if (out.length >= limit) return;
    if (!_symPattern(rel).length) return;
    let text;
    try { text = fs.readFileSync(full, "utf8"); } catch (_) { return; }
    if (text.includes("\0")) return;
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length && out.length < limit; i++) {
      for (const sp of _symPattern(rel)) {
        const m = sp.exec(lines[i]);
        if (m && m[1] && re.test(m[1])) {
          out.push({ name: m[1], path: rel, line: i + 1, text: lines[i].trim().slice(0, 240) });
          break;
        }
      }
    }
  }, limit * 30);
  return { symbols: out, truncated: out.length >= limit };
}

function codeReferences(root, symbol, opts = {}) {
  const s = String(symbol || "").trim();
  if (!s) return { matches: [], truncated: false };
  const escaped = s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return grepFiles(root, "(?<![\\w$])" + escaped + "(?![\\w$])", opts);
}

function listArtifacts(root, limit = 2000) {
  const base = safePath(root, "artifacts");
  if (!fs.existsSync(base)) return { entries: [], truncated: false };
  const out = [];
  const walkArt = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      if (out.length >= limit) return;
      const full = path.join(dir, name);
      let st;
      try { st = fs.lstatSync(full); } catch (_) { continue; }
      if (st.isDirectory()) { walkArt(full); continue; }
      out.push({ path: relOf(root, full), name,
        size: st.size, mtime: Math.floor(st.mtimeMs) });
    }
  };
  walkArt(base);
  out.sort((a, b) => b.mtime - a.mtime);
  return { entries: out, truncated: out.length >= limit };
}

function deletePath(root, rel) {
  const target = safePath(root, rel);
  if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
  return { deleted: relOf(root, target) };
}
