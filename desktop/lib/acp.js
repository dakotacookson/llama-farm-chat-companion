"use strict";

// ACP (Agent Client Protocol) bridge for external agent backends.
//
// The farm is the ACP *client*: it correlates JSON-RPC ids and decides what to
// do with session/update and session/request_permission frames. This module is
// deliberately dumb transport plus passive detection. It never signs in, never
// reads credential files, and never spawns a shell.
//
// Capabilities are advertised conservatively. The farm's BackendDefinition
// remains the source of truth; detection only reports what is installed.

const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

// Passive probes only. `requires` means the definition is usable only when the
// adapter and the agent it drives are both present.
const BACKENDS = [
  {
    definition: "claude-code",
    command: "claude-agent-acp",
    args: [],
    requires: "claude",
    capabilities: {
      models: true, reasoning: true, compaction: true,
      mcp: true, resume: true, steering: false,
    },
  },
  {
    definition: "codex",
    command: "codex-acp",
    args: [],
    requires: "codex",
    capabilities: {
      models: true, reasoning: true, mcp: true,
      resume: true, steering: false,
    },
  },
  {
    definition: "cursor",
    command: "agent",
    args: ["acp"],
    capabilities: {
      models: true, reasoning: true, compaction: true, mcp: true,
      resume: true, steering: false,
    },
  },
  {
    definition: "kiro",
    command: "kiro-cli",
    args: ["acp"],
    capabilities: {
      models: true, reasoning: true, compaction: true, mcp: true,
      resume: true, steering: false,
    },
  },
  {
    definition: "copilot",
    command: "copilot",
    args: ["--acp", "--stdio"],
    capabilities: {
      models: true, reasoning: true, compaction: true, mcp: true,
      resume: true, steering: false,
    },
  },
  {
    definition: "antigravity",
    command: "agy",
    args: ["acp"],
    capabilities: {
      models: true, reasoning: true, compaction: true, mcp: true,
      resume: true, steering: false,
    },
  },
  {
    definition: "opencode",
    command: "opencode",
    args: ["acp"],
    capabilities: {
      models: true, reasoning: true, mcp: true,
      resume: true, steering: false,
    },
  },
];

// Ambient variables copied into a child. Nothing outside this allowlist is
// inherited, so a login shell's secrets never leak into an agent.
const ENV_ALLOW = [
  "PATH", "HOME", "USER", "LOGNAME", "SHELL", "LANG", "LANGUAGE",
  "TERM", "COLORTERM", "TMPDIR", "TEMP", "TMP",
  "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME",
  "SystemRoot", "COMSPEC", "PATHEXT", "WINDIR", "USERPROFILE",
  "APPDATA", "LOCALAPPDATA", "PROGRAMFILES", "PROGRAMFILES(X86)",
  "PROGRAMDATA", "HOMEDRIVE", "HOMEPATH",
];

// Caller-provided env is accepted only for non-dangerous names. Path
// injection, loader injection, shell hooks, and anything that looks like a
// plaintext secret are dropped rather than forwarded.
const ENV_DENY = [
  /^LD_/i,
  /^DYLD_/i,
  /^BASH/i,
  /^PYTHON/i,
  /^NODE_OPTIONS$/i,
  /^NODE_PATH$/i,
  /PATH$/i,
  /^PATHEXT$/i,
  /^(?:.*_)?(?:SECRET|PASSWORD|PASSWD|TOKEN|CREDENTIAL|PRIVATE_KEY|API_KEY)(?:_.*)?$/i,
];

function isDangerousEnvKey(key) {
  const name = String(key || "");
  if (!name) return true;
  return ENV_DENY.some((re) => re.test(name));
}

function buildChildEnv(extra) {
  const env = {};
  for (const key of ENV_ALLOW) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  if (extra && typeof extra === "object") {
    for (const [key, value] of Object.entries(extra)) {
      if (!key || isDangerousEnvKey(key)) continue;
      if (value === undefined || value === null) continue;
      env[key] = String(value);
    }
  }
  // Claude Code omits thinking text by default; stream a readable summary.
  if (!env.CLAUDE_CODE_THINKING_DISPLAY) {
    env.CLAUDE_CODE_THINKING_DISPLAY = "summarized";
  }
  return env;
}

function isExecutableFile(file) {
  try {
    const st = fs.statSync(file);
    if (!st.isFile()) return false;
    if (process.platform !== "win32") fs.accessSync(file, fs.constants.X_OK);
    return true;
  } catch (_) {
    return false;
  }
}

function commonBinDirs() {
  const dirs = [];
  const seen = new Set();
  const push = (dir) => {
    if (!dir) return;
    const abs = path.resolve(dir);
    if (seen.has(abs)) return;
    seen.add(abs);
    dirs.push(abs);
  };
  for (const dir of String(process.env.PATH || "").split(path.delimiter)) push(dir);
  const home = os.homedir();
  push(path.join(home, ".local", "bin"));
  push(path.join(home, ".npm-global", "bin"));
  push(path.join(home, ".volta", "bin"));
  push(path.join(home, ".bun", "bin"));
  push(path.join(home, ".cargo", "bin"));
  push(path.join(home, ".local", "share", "pnpm"));
  if (process.platform === "win32") {
    const appData = process.env.APPDATA;
    if (appData) push(path.join(appData, "npm"));
  }
  try {
    const nvm = path.join(home, ".nvm", "versions", "node");
    for (const v of fs.readdirSync(nvm)) push(path.join(nvm, v, "bin"));
  } catch (_) {}
  if (process.platform === "darwin") {
    push("/opt/homebrew/bin");
    push("/usr/local/bin");
  }
  push("/usr/local/bin");
  push("/usr/bin");
  push("/bin");
  if (process.platform === "linux") push("/snap/bin");
  return dirs;
}

function resolveCommand(name) {
  const raw = String(name || "").trim();
  if (!raw) return null;
  if (raw.includes("/") || raw.includes("\\") || path.isAbsolute(raw)) {
    return isExecutableFile(raw) ? raw : null;
  }
  const exts = process.platform === "win32"
    ? String(process.env.PATHEXT || ".EXE;.CMD;.BAT;.COM")
      .split(";").filter(Boolean)
    : [""];
  for (const dir of commonBinDirs()) {
    for (const ext of exts) {
      const suffix = ext && !raw.toLowerCase().endsWith(ext.toLowerCase())
        ? ext : "";
      const candidate = path.join(dir, raw + suffix);
      if (isExecutableFile(candidate)) return candidate;
    }
  }
  return null;
}

function probeVersion(bin) {
  return new Promise((resolve) => {
    let child;
    let done = false;
    let out = "";
    let timer = null;
    const finish = (value) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      try { child.kill("SIGKILL"); } catch (_) {}
      resolve(value);
    };
    try {
      child = spawn(bin, ["--version"], {
        stdio: ["ignore", "pipe", "pipe"],
        env: buildChildEnv(),
        shell: false,
        windowsHide: true,
      });
    } catch (_) {
      resolve("");
      return;
    }
    // Version probing is best-effort and bounded; a slow/hanging agent is not
    // started beyond a short local --version call.
    timer = setTimeout(() => finish(""), 1200);
    child.once("error", () => finish(""));
    child.stdout.on("data", (chunk) => {
      out += chunk.toString("utf8");
      if (out.length > 4096) out = out.slice(0, 4096);
    });
    child.once("exit", () => {
      const first = out.split(/\r?\n/).find((line) => line.trim()) || "";
      finish(first.trim().slice(0, 120));
    });
  });
}

// Resolve installed ACP agents without logging in, opening a session, or
// touching credentials. Optional hooks exist so tests can run hermetically.
function authHint(def) {
  if (!def || def.definition !== "claude-code") return "unknown";
  if (process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_CODE_OAUTH_TOKEN
      || process.env.ANTHROPIC_AUTH_TOKEN) return "signed_in";
  const candidates = [];
  if (process.env.CLAUDE_CONFIG_DIR) candidates.push(process.env.CLAUDE_CONFIG_DIR);
  const home = os.homedir();
  candidates.push(path.join(home, ".claude.json"));
  candidates.push(path.join(home, ".claude"));
  for (const p of candidates) {
    try { if (fs.existsSync(p)) return "signed_in"; } catch (_) {}
  }
  return "signed_out";
}

async function detectBackends(opts = {}) {
  const resolve = typeof opts.resolveCommand === "function"
    ? opts.resolveCommand : resolveCommand;
  const probe = typeof opts.probeVersion === "function"
    ? opts.probeVersion : probeVersion;
  const authFor = typeof opts.authHint === "function"
    ? opts.authHint : authHint;
  const definitions = Array.isArray(opts.definitions) ? opts.definitions : BACKENDS;
  const found = await Promise.all(definitions.map(async (def) => {
    if (!def || !def.definition || !def.command) return null;
    const command = resolve(def.command);
    if (!command) return null;
    if (def.requires && !resolve(def.requires)) return null;
    let version = "";
    try { version = await probe(command, def); } catch (_) { version = ""; }
    return {
      definition: String(def.definition),
      version: String(version || ""),
      auth: authFor(def),
      capabilities: Object.assign({}, def.capabilities || {}),
      platform: process.platform,
      command,
      args: Array.isArray(def.args) ? def.args.slice() : [],
    };
  }));
  return found.filter(Boolean);
}

class AcpBridge {
  constructor({ definition, command, args, cwd, env, onFrame, onExit } = {}) {
    if (!command) throw new Error("ACP command is required");
    this.definition = String(definition || "");
    this.command = String(command);
    this.args = Array.isArray(args) ? args.map(String) : [];
    this.cwd = cwd || process.cwd();
    this.env = (env && typeof env === "object") ? env : {};
    this.onFrame = typeof onFrame === "function" ? onFrame : null;
    this.onExit = typeof onExit === "function" ? onExit : null;
    this.proc = null;
    this.seq = 1;
    this.buffer = Buffer.alloc(0);
    this.stderr = "";
    this.started = false;
    this._stdinError = null;
    this._waiters = new Map();
  }

  _nextId() {
    const id = this.seq;
    this.seq += 1;
    return id;
  }

  _onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, Buffer.from(chunk)]);
    // A sane ACP frame is small. Drop an unterminated binary/blob line rather
    // than growing memory without bound.
    if (this.buffer.length > 16 * 1024 * 1024) {
      this.buffer = Buffer.alloc(0);
      return;
    }
    let idx;
    while ((idx = this.buffer.indexOf(0x0a)) >= 0) {
      let line = this.buffer.subarray(0, idx);
      this.buffer = this.buffer.subarray(idx + 1);
      if (line.length && line[line.length - 1] === 0x0d) {
        line = line.subarray(0, line.length - 1);
      }
      this.feedLine(line.toString("utf8"));
    }
  }

  async start() {
    if (this.proc) return;
    const childEnv = buildChildEnv(this.env);
    this.proc = spawn(this.command, this.args, {
      cwd: this.cwd,
      env: childEnv,
      stdio: ["pipe", "pipe", "pipe"],
      // Windows npm shims are .cmd files; Node's spawn rejects them with
      // EINVAL unless it goes through the command shell.
      shell: process.platform === "win32" && /\.(cmd|bat)$/i.test(this.command),
      windowsHide: true,
    });
    const proc = this.proc;

    const spawned = new Promise((resolve, reject) => {
      proc.once("spawn", resolve);
      proc.once("error", reject);
    });

    proc.stdout.on("data", (chunk) => this._onData(chunk));
    proc.stderr.on("data", (chunk) => {
      this.stderr += chunk.toString("utf8");
      if (this.stderr.length > 8192) this.stderr = this.stderr.slice(-8192);
    });
    proc.stdin.on("error", (err) => { this._stdinError = err; });
    proc.once("exit", (code, signal) => {
      this.started = false;
      if (this.proc === proc) this.proc = null;
      if (this.onExit) {
        try { this.onExit({ code, signal, stderr: this.stderr }); } catch (_) {}
      }
    });

    await spawned;
    this.started = true;
    // ACP v1. The companion is the transport, not the filesystem/terminal
    // provider, so those client capabilities are intentionally absent.
    const initId = this._nextId();
    const initDone = this._await(initId, "initialize", 30000);
    await this.sendFrame({
      jsonrpc: "2.0",
      id: initId,
      method: "initialize",
      params: {
        protocolVersion: 1,
        clientCapabilities: {},
        clientInfo: { name: "llama-farm-companion", version: "1" },
      },
    });
    await initDone;
  }

  _await(id, what, timeoutMs) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this._waiters.delete(id)) {
          reject(new Error(what + " timed out"));
        }
      }, timeoutMs || 30000);
      if (timer && timer.unref) timer.unref();
      this._waiters.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
    });
  }

  async sendFrame(frame) {
    if (!this.proc || !this.proc.stdin || !this.proc.stdin.writable) {
      throw new Error("ACP bridge is not running");
    }
    if (this._stdinError) throw this._stdinError;
    const line = JSON.stringify(frame) + "\n";
    await new Promise((resolve, reject) => {
      this.proc.stdin.write(line, "utf8", (err) => err ? reject(err) : resolve());
    });
    return frame && frame.id !== undefined ? frame.id : null;
  }

  async _request(method, params, id) {
    const requestId = id === undefined ? this._nextId() : id;
    await this.sendFrame({
      jsonrpc: "2.0", id: requestId, method, params: params || {},
    });
    return requestId;
  }

  newSession({ cwd, mcpServers } = {}) {
    const id = this._nextId();
    const done = this._await(id, "session/new", 60000);
    this.sendFrame({
      jsonrpc: "2.0", id, method: "session/new",
      params: {
        cwd: cwd || this.cwd,
        mcpServers: Array.isArray(mcpServers) ? mcpServers : [],
      },
    }).catch(() => {});
    return done;
  }

  async setMode({ sessionId, modeId } = {}) {
    if (!sessionId || !modeId) {
      throw new Error("sessionId and modeId are required");
    }
    const id = this._nextId();
    await this.sendFrame({
      jsonrpc: "2.0", id, method: "session/set_mode",
      params: { sessionId: String(sessionId), modeId: String(modeId) },
    });
    return id;
  }

  async setConfigOption({ sessionId, configId, value } = {}) {
    if (!sessionId || !configId) {
      throw new Error("sessionId and configId are required");
    }
    const id = this._nextId();
    await this.sendFrame({
      jsonrpc: "2.0", id, method: "session/set_config_option",
      params: { sessionId: String(sessionId), configId: String(configId),
                value },
    });
    return id;
  }

  async setModel({ sessionId, modelId } = {}) {
    if (!sessionId || !modelId) {
      throw new Error("sessionId and modelId are required");
    }
    const id = this._nextId();
    await this.sendFrame({
      jsonrpc: "2.0", id, method: "session/set_model",
      params: { sessionId: String(sessionId), modelId: String(modelId) },
    });
    return id;
  }

  prompt({ sessionId, text, idempotencyKey, id } = {}) {
    if (!sessionId) return Promise.reject(new Error("sessionId is required"));
    const params = {
      sessionId: String(sessionId),
      prompt: [{ type: "text", text: String(text == null ? "" : text) }],
    };
    if (idempotencyKey) params._meta = { idempotencyKey: String(idempotencyKey) };
    return this._request("session/prompt", params, id);
  }

  async cancel({ sessionId } = {}) {
    if (!sessionId) throw new Error("sessionId is required");
    return this.sendFrame({
      jsonrpc: "2.0",
      method: "session/cancel",
      params: { sessionId: String(sessionId) },
    });
  }

  async respondPermission({ requestId, optionId } = {}) {
    if (requestId === undefined || requestId === null) {
      throw new Error("requestId is required");
    }
    const id = requestId;
    const outcome = (optionId === undefined || optionId === null || optionId === "")
      ? { outcome: "cancelled" }
      : { outcome: "selected", optionId: String(optionId) };
    return this.sendFrame({ jsonrpc: "2.0", id, result: { outcome } });
  }

  feedLine(line) {
    const text = String(line == null ? "" : line).trim();
    if (!text) return false;
    let frame;
    try { frame = JSON.parse(text); } catch (_) { return false; }
    if (!frame || typeof frame !== "object" || Array.isArray(frame)) return false;
    if (frame.id !== undefined && frame.id !== null && this._waiters.has(frame.id)) {
      const w = this._waiters.get(frame.id);
      this._waiters.delete(frame.id);
      if (frame.error) {
        w.reject(new Error(String((frame.error && frame.error.message) || "ACP error")));
      } else {
        w.resolve(frame.result);
      }
    }
    if (this.onFrame) {
      try { this.onFrame(frame); } catch (_) {}
    }
    return true;
  }

  async stop() {
    const proc = this.proc;
    if (!proc) return;
    this.proc = null;
    this.started = false;
    try {
      if (proc.stdin && proc.stdin.writable) proc.stdin.end();
    } catch (_) {}
    await new Promise((resolve) => {
      let done = false;
      let term = null;
      let kill = null;
      const finish = () => {
        if (done) return;
        done = true;
        if (term) clearTimeout(term);
        if (kill) clearTimeout(kill);
        resolve();
      };
      proc.once("exit", finish);
      term = setTimeout(() => {
        try { proc.kill("SIGTERM"); } catch (_) {}
      }, 400);
      kill = setTimeout(() => {
        try { proc.kill("SIGKILL"); } catch (_) {}
        finish();
      }, 2500);
    });
  }
}

// Thinking control (mirrors the farm's src/thinking.py): map a level
// (default/off/low/medium/high/max) onto the agent's own thought_level
// config option (Claude "effort", Codex "reasoning_effort"). Agents without
// one keep their default.
const THINKING_LEVELS = ["default", "off", "low", "medium", "high", "max"];
const THINKING_IDS = ["effort", "reasoning_effort", "thought_level",
  "thinking", "reasoning", "thinking_level"];
const THINKING_PREF = {
  off: ["off", "none", "disabled", "nothink", "no_think"],
  low: ["low", "minimal"],
  medium: ["medium", "default"],
  high: ["high"],
  max: ["max", "xhigh", "ultra", "high"],
};

function normalizeThinking(value) {
  const aliases = { none: "off", nothink: "off", no: "off", false: "off",
    disabled: "off", on: "high", true: "high", xhigh: "max", ultra: "max",
    min: "low", minimal: "low", med: "medium", auto: "default" };
  let v = String(value == null ? "" : value).trim().toLowerCase();
  v = aliases[v] || v;
  return THINKING_LEVELS.includes(v) ? v : "";
}

function thinkingOption(configOptions) {
  const opts = (Array.isArray(configOptions) ? configOptions : [])
    .filter((o) => o && typeof o === "object");
  return opts.find((o) => String(o.category || "") === "thought_level")
    || opts.find((o) => THINKING_IDS.includes(String(o.id || "").toLowerCase()))
    || null;
}

// Returns {configId, value, status}; configId is "" when nothing is sent.
// state (kept with the session) remembers the agent's starting value and
// what was last set, so "default" restores it on a reused session.
function thinkingTarget(level, configOptions, state) {
  const st = state && typeof state === "object" ? state : {};
  const opt = thinkingOption(configOptions);
  if (!opt) {
    return { configId: "", value: "",
      status: "agent has no thinking option, using its default" };
  }
  const oid = String(opt.id || "");
  if (st.initial === undefined) st.initial = String(opt.currentValue || "");
  const current = st.current !== undefined ? st.current : st.initial;
  const lvl = normalizeThinking(level) || "default";
  let target = "";
  if (lvl === "default") {
    target = st.initial || "";
  } else {
    const vals = (opt.options || []).map((v) => (v && typeof v === "object")
      ? String(v.value !== undefined ? v.value : (v.id || "")) : String(v));
    const low = new Map(vals.map((v) => [v.toLowerCase(), v]));
    for (const want of THINKING_PREF[lvl] || []) {
      if (low.has(want)) { target = low.get(want); break; }
    }
  }
  if (!target) {
    return { configId: "", value: "", status: lvl === "default" ? "default"
      : lvl + " not offered by the agent (" + oid + "), using its default" };
  }
  if (target === current) {
    return { configId: "", value: target, status: oid + "=" + target };
  }
  return { configId: oid, value: target, status: oid + "=" + target };
}

module.exports = {
  BACKENDS,
  ENV_ALLOW,
  AcpBridge,
  buildChildEnv,
  detectBackends,
  isDangerousEnvKey,
  probeVersion,
  resolveCommand,
  normalizeThinking,
  thinkingOption,
  thinkingTarget,
};
