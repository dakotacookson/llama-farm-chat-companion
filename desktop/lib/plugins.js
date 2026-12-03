"use strict";
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const opencode = require("./opencode_adapter");


function ensureOpenCodeShim(base) {
  const body = `"use strict";
const Plugin = { define: (x) => x };
const tool = (x) => x;
module.exports = { Plugin, tool, default: Plugin };
`;
  for (const name of ["@opencode-ai/plugin", "@opencode/plugin"]) {
    try {
      const d = path.join(base, "node_modules", name);
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, "package.json"), JSON.stringify({ name, main: "index.js" }));
      fs.writeFileSync(path.join(d, "index.js"), body);
    } catch (_) {}
  }
  const sdkBody = `"use strict";
const noop = new Proxy(function () { return Promise.resolve({}); }, {
  get(_t, key) {
    if (key === "then") return undefined;
    return noop;
  },
  apply() { return Promise.resolve({}); },
});
class OpencodeClient { constructor() { return noop; } }
function createOpencodeClient() { return noop; }
module.exports = { OpencodeClient, createOpencodeClient, default: { OpencodeClient } };
`;
  try {
    const d = path.join(base, "node_modules", "@opencode-ai", "sdk");
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, "package.json"), JSON.stringify({
      name: "@opencode-ai/sdk", main: "index.js",
      exports: { ".": "./index.js", "./v2": "./index.js" },
    }));
    fs.writeFileSync(path.join(d, "index.js"), sdkBody);
  } catch (_) {}
}

function safe(s) { return String(s || "").replace(/[^A-Za-z0-9_-]+/g, "_"); }

async function load(dir, disabled = [], options = {}) {
  const out = [];
  const off = new Set((disabled || []).map((x) => safe(x)));
  try {
    if (!fs.existsSync(dir)) return { dir, plugins: [], tools: [], catalog: () => [] };
    for (const name of fs.readdirSync(dir)) {
      const base = path.join(dir, name);
      if (!fs.statSync(base).isDirectory()) continue;
      const manifestPath = path.join(base, "plugin.json");
      let manifest = {};
      try { manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")); } catch (_) {}
      let pkg = {};
      try { pkg = JSON.parse(fs.readFileSync(path.join(base, "package.json"), "utf8")); } catch (_) {}
      const main = path.join(base, manifest.main || pkg.main || "index.js");
      if (!fs.existsSync(main)) continue;
      const id = safe(manifest.id || pkg.name || name);
      if (off.has(id) || off.has(safe(name))) continue;
      const isOpenCode = manifest.format === "opencode" ||
        (pkg.keywords || []).includes("opencode-plugin");
      if (isOpenCode) ensureOpenCodeShim(base);
      let mod;
      try { mod = require(main); } catch (e) {
        if (e && e.code === "ERR_REQUIRE_ESM") {
          try { mod = await import(pathToFileURL(main).href); } catch (e2) {
            console.error("[plugin]", name, "load failed:", e2.message); continue;
          }
        } else {
          console.error("[plugin]", name, "load failed:", e.message); continue;
        }
      }
      if (isOpenCode) {
        try {
          out.push(await opencode.load(base, Object.assign({}, pkg, manifest), mod, id, options));
        } catch (e) {
          console.error("[plugin]", name, "opencode setup failed:", e.message);
        }
        continue;
      }
      const hooks = mod && typeof mod.hooks === "object" ? mod.hooks : {};
      const tools = mod && typeof mod.tools === "object" ? mod.tools : {};
      const definitions = [];
      for (const [tname, t] of Object.entries(tools)) {
        if (!t || typeof t.run !== "function") continue;
        definitions.push({
          plugin: id,
          tool: safe(tname),
          description: String(t.description || tname).slice(0, 500),
          input_schema: t.inputSchema || { type: "object", properties: {} },
        });
      }
      const commands = [];
      for (const [cname, c] of Object.entries(mod.commands || {})) {
        if (!c || !c.template) continue;
        commands.push({
          name: 'plugin-' + id + '-' + safe(cname),
          description: String(c.description || cname).slice(0, 300),
          template: String(c.template).slice(0, 8000),
          plugin: id,
        });
      }
      const providers = [];
      const prov = mod.providers || {};
      for (const [pname, pr] of Object.entries(prov)) {
        if (!pr || !pr.base_url || !Array.isArray(pr.models)) continue;
        providers.push({
          id: 'plugin-' + id + '-' + safe(pname),
          name: String(pr.name || pname).slice(0, 120),
          base_url: String(pr.base_url).replace(/\/+$/, '').slice(0, 500),
          api_key: String(pr.api_key || '').slice(0, 500),
          models: pr.models.map((m) => String(m).slice(0, 120)).slice(0, 100),
          context: Number(pr.context) || 32768,
        });
      }
      const agents = [];
      for (const [aname, a] of Object.entries(mod.agents || {})) {
        if (!a) continue;
        agents.push(Object.assign({}, a, {
          id: 'plugin-' + id + '-' + safe(aname),
          name: String(a.name || aname).slice(0, 120),
          plugin: id,
        }));
      }
      out.push({ id, name: manifest.name || name, hooks, tools, definitions,
                 commands, agents, providers, dir: base,
                 timeoutMs: Math.max(100, Math.min(600000,
                   Number(manifest.timeout_ms) || 60000)) });
    }
  } catch (e) { console.error("[plugin] scan failed:", e.message); }
  const tools = out.flatMap((p) => p.definitions);
  const commands = out.flatMap((p) => p.commands || []);
  const agents = out.flatMap((p) => p.agents || []);
  const providers = out.flatMap((p) => p.providers || []);
  return {
    dir,
    plugins: out,
    tools,
    commands,
    agents,
    providers,
    catalog: () => ({
      tools: tools.map((t) => ({
        id: t.plugin, tool: t.tool, description: t.description,
        input_schema: t.input_schema,
      })),
      commands,
      agents,
      providers,
      plugins: out.map((p) => ({
        id: p.id, name: p.name, dir: p.dir,
        tools: (p.definitions || []).length,
        agents: (p.agents || []).length,
        providers: (p.providers || []).length,
      })),
    }),
    async runHook(hook, ctx) {
      for (const p of out) {
        const fn = p.hooks && p.hooks[hook];
        if (typeof fn !== "function") continue;
        try {
          const r = await fn(ctx || {});
          if (r && r.allow === false) return r;
        } catch (e) {
          console.error("[plugin]", p.id, hook, "failed:", e.message);
          return { allow: false, reason: `plugin ${p.id} hook failed: ${e.message}` };
        }
      }
      return { allow: true };
    },
    async runTransform(hook, payload) {
      let cur = Object.assign({}, payload || {});
      for (const p of out) {
        const fn = p.hooks && p.hooks[hook];
        if (typeof fn !== "function") continue;
        try {
          const r = await fn(cur);
          if (r && r.allow === false) return { allow: false, reason: r.reason || "blocked by plugin" };
          if (r && typeof r === "object") {
            if (typeof r.system === "string") cur.system = r.system;
            if (Array.isArray(r.messages)) cur.messages = r.messages;
            if (Array.isArray(r.tools)) cur.tools = r.tools;
          }
        } catch (e) {
          console.error("[plugin]", p.id, hook, "failed:", e.message);
          if (hook === "permission") return { allow: false, reason: `plugin ${p.id} hook failed` };
        }
      }
      return Object.assign({ allow: true }, cur);
    },
    async runToolHook(kind, input, output) {
      for (const p of out) {
        if (typeof p.runToolHook !== "function") continue;
        try { await p.runToolHook(kind, input, output); } catch (_) {}
      }
    },
    async emitEvent(event) {
      for (const p of out) {
        if (typeof p.emitEvent !== "function") continue;
        try { await p.emitEvent(event); } catch (_) {}
      }
    },
    async runTool(pluginId, toolName, args, ctx) {
      const p = out.find((x) => x.id === safe(pluginId));
      if (!p) throw new Error("plugin not found");
      const t = p.tools[toolName] || p.tools[Object.keys(p.tools).find(
        (k) => safe(k) === safe(toolName))];
      if (!t || typeof t.run !== "function") throw new Error("plugin tool not found");
      const timeout = p.timeoutMs || 60000;
      let timer = null;
      const timeoutP = new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("plugin tool timed out")), timeout);
      });
      try {
        const r = await Promise.race([
          Promise.resolve(t.run(args || {}, ctx || {})), timeoutP]);
        return r === undefined ? { content: "" } : r;
      } finally {
        if (timer) clearTimeout(timer);
      }
    },
  };
}

module.exports = { load, safe };
