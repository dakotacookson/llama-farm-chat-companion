"use strict";
const fs = require("fs");
const path = require("path");

function safe(s) { return String(s || "").replace(/[^A-Za-z0-9_-]+/g, "_"); }

function storageFor(dir) {
  const file = path.join(dir, ".opencode-plugin-storage.json");
  const read = () => {
    try { return JSON.parse(fs.readFileSync(file, "utf8")) || {}; }
    catch (_) { return {}; }
  };
  const write = (d) => {
    try { fs.writeFileSync(file, JSON.stringify(d)); } catch (_) {}
  };
  return {
    async get(key) { return read()[key]; },
    async set(key, value) { const d = read(); d[key] = value; write(d); },
    async remove(key) { const d = read(); delete d[key]; write(d); },
    async scan(opts = {}) {
      const d = read();
      const prefix = String(opts.prefix || "");
      const keys = Object.keys(d).filter((k) => k.startsWith(prefix)).sort();
      const after = String(opts.after || "");
      const start = after ? keys.findIndex((k) => k > after) : 0;
      const slice = keys.slice(start < 0 ? keys.length : start,
        (start < 0 ? keys.length : start) + (opts.limit || 100));
      return { entries: slice.map((key) => ({ key, value: d[key] })) };
    },
  };
}

function normalizeTool(def, pluginId) {
  if (!def || typeof def.execute !== "function") return null;
  const name = safe(def.name || def.id || "tool");
  if (!name) return null;
  return {
    plugin: pluginId,
    tool: name,
    description: String(def.description || name).slice(0, 500),
    input_schema: def.input && typeof def.input === "object"
      ? def.input : { type: "object", properties: {} },
    async run(args) {
      const r = await def.execute(args || {}, {});
      if (typeof r === "string") return { content: r };
      if (r && r.content !== undefined) return r;
      return { content: JSON.stringify(r) };
    },
  };
}

function noopClient(notify, pathBits = []) {
  const fn = function () { return Promise.resolve({}); };
  return new Proxy(fn, {
    get(_t, key) {
      if (key === "then") return undefined;
      if (pathBits.length === 1 && pathBits[0] === "tui" &&
          key === "showToast") {
        return (toast) => {
          try {
            notify({
              title: String((toast || {}).title || "Plugin"),
              message: String((toast || {}).message || ""),
              variant: String((toast || {}).variant || "info"),
            });
          } catch (_) {}
          return Promise.resolve({});
        };
      }
      if (key === "_client") return {};
      return noopClient(notify, pathBits.concat(String(key)));
    },
    apply() { return Promise.resolve({}); },
  });
}

function hooksTool(def, pluginId) {
  if (!def || typeof def.execute !== "function") return null;
  return normalizeTool({
    name: def.name || def.id,
    description: def.description,
    input: def.args || def.input || def.parameters,
    execute: (args, ctx) => def.execute(args, ctx),
  }, pluginId);
}

function toOpenCodeMessages(messages, sessionId) {
  const sid = String(sessionId || "farm");
  return (Array.isArray(messages) ? messages : []).map((m) => ({
    info: { role: m.role || "user", sessionID: m.session_id || sid },
    parts: [{ type: "text", text: String(m.content || "") }],
  }));
}

function fromOpenCodeMessages(messages) {
  return (Array.isArray(messages) ? messages : []).map((m) => {
    const info = m.info || {};
    const parts = Array.isArray(m.parts) ? m.parts : [];
    const text = parts.map((p) => p && p.type === "text" ? String(p.text || "") : "").join("");
    return { role: info.role || "user", content: text };
  });
}

async function load(base, manifest, mod, pluginId, options = {}) {
  const tools = new Map();
  const agents = new Map();
  const providers = new Map();
  const hooks = { modelRequest: null, prompt: null, permission: null, session: null };
  const storage = storageFor(base);
  const editor = (items, normalize, prefix) => ({
    list: () => [...items.values()],
    get: (id) => items.get(String(id)),
    add: (v) => { const n = normalize(v); if (n) items.set(n.id || n.tool || n.name, n); },
    update: (id, fn) => { const cur = items.get(String(id)); if (cur) fn(cur); },
    remove: (id) => items.delete(String(id)),
    namespace: () => {},
  });
  const ctx = {
    app: { version: "companion" },
    location: { directory: base, project: { id: pluginId, directory: base } },
    options: {},
    storage,
    log: (...a) => console.log("[plugin]", pluginId, ...a),
    tool: {
      list: async () => [...tools.values()],
      get: async (id) => tools.get(String(id)),
      transform: async (fn) => {
        const ed = editor(tools, (v) => normalizeTool(v, pluginId));
        fn(ed);
        return { dispose: async () => {} };
      },
      reload: async () => {},
    },
    agent: {
      list: async () => [...agents.values()],
      get: async (id) => agents.get(String(id)),
      transform: async (fn) => {
        const ed = {
          list: () => [...agents.values()],
          get: (id) => agents.get(String(id)),
          update: (id, cb) => {
            let a = agents.get(String(id));
            if (!a) a = { id: "plugin-" + pluginId + "-" + safe(id), name: id };
            cb(a); agents.set(String(id), a);
          },
          remove: (id) => agents.delete(String(id)),
          default: () => {},
        };
        fn(ed);
        return { dispose: async () => {} };
      },
    },
    provider: {
      list: async () => [...providers.values()],
      get: async (id) => providers.get(String(id)),
      transform: async (fn) => {
        const ed = {
          list: () => [...providers.values()],
          get: (id) => providers.get(String(id)),
          add: (input) => {
            const info = (input && input.info) || {};
            const models = (input && input.models) || [];
            const baseUrl = info.settings && (info.settings.baseURL ||
              info.settings.base_url);
            if (!baseUrl) return;
            providers.set(String(info.id || info.name || "provider"), {
              id: "plugin-" + pluginId + "-" + safe(info.id || info.name),
              name: String(info.name || info.id || "Provider"),
              base_url: String(baseUrl).replace(/\/+$/, ""),
              api_key: String((info.settings || {}).apiKey || ""),
              models: models.map((m) => String(m.id || m).slice(0, 120)),
              context: 32768,
            });
          },
          update: () => {},
          remove: (id) => providers.delete(String(id)),
          models: { set: () => {}, update: () => {}, remove: () => {} },
        };
        fn(ed);
        return { dispose: async () => {} };
      },
    },
    command: { list: async () => [], transform: async () => ({ dispose: async () => {} }) },
    skill: { list: async () => [], transform: async () => ({ dispose: async () => {} }) },
    mcp: { list: async () => [], transform: async () => ({ dispose: async () => {} }) },
    event: { subscribe: () => (async function* () {})() },
    permission: { assert: async () => true, list: async () => [], get: async () => null },
    session: {
      list: async () => ({}),
      get: async () => ({}),
      hook: async (name, fn) => {
        if (name === "context") {
          hooks.modelRequest = async (event) => {
            const e = Object.assign({}, event);
            const r = await fn(e);
            return Object.assign({}, e, r || {});
          };
        } else if (name === "prompt") {
          hooks.prompt = async (event) => {
            const e = Object.assign({}, event);
            const r = await fn(e);
            return Object.assign({}, e, r || {});
          };
        } else {
          hooks.session = async (event) => {
            const e = Object.assign({}, event);
            return Object.assign({}, e || {});
          };
        }
        return { dispose: async () => {} };
      },
      create: async () => ({}),
      prompt: async () => ({}),
      update: async () => {},
    },
  };
  const plugin = (mod && (mod.default || mod.Plugin)) || mod;
  const pluginCommands = [];
  const eventHandlers = [];
  const toolBefore = [];
  const toolAfter = [];
  const notify = typeof options.notify === "function" ? options.notify : () => {};
  if (plugin && typeof plugin.setup === "function") {
    await plugin.setup(ctx);
  } else if (typeof plugin === "function") {
    const hooksOut = await plugin({
      client: noopClient(notify),
      app: ctx.app,
      project: { id: pluginId, directory: base },
      worktree: base,
      directory: base,
      $: noopClient(notify),
    });
    const out = hooksOut && typeof hooksOut === "object" ? hooksOut : {};
    for (const [name, def] of Object.entries(out.tool || {})) {
      const n = hooksTool(Object.assign({ name }, def), pluginId);
      if (n) tools.set(n.tool, n);
    }
    const msgTransform = out["experimental.chat.messages.transform"];
    if (typeof msgTransform === "function") {
      hooks.modelRequest = async (event) => {
        const e = Object.assign({}, event);
        const output = { messages: toOpenCodeMessages(e.messages, e.session_id) };
        await msgTransform({}, output);
        e.messages = fromOpenCodeMessages(output.messages);
        return e;
      };
    }
    if (typeof out.config === "function") {
      const cfgOut = { command: {} };
      try { await out.config(cfgOut); } catch (_) {}
      for (const [name, def] of Object.entries(cfgOut.command || {})) {
        if (!def || typeof def !== "object" || !def.template) continue;
        pluginCommands.push({
          name: "plugin-" + pluginId + "-" + safe(name),
          description: String(def.description || name).slice(0, 300),
          template: String(def.template).slice(0, 8000),
          plugin: pluginId,
        });
      }
    }
    if (typeof out.event === "function") eventHandlers.push(out.event);
    if (typeof out["tool.execute.before"] === "function") toolBefore.push(out["tool.execute.before"]);
    if (typeof out["tool.execute.after"] === "function") toolAfter.push(out["tool.execute.after"]);
  } else if (plugin && typeof plugin === "object") {
    for (const [name, def] of Object.entries(plugin.tool || {})) {
      const n = hooksTool(Object.assign({ name }, def), pluginId);
      if (n) tools.set(n.tool, n);
    }
  }
  const definitions = [...tools.values()];
  return {
    id: pluginId,
    name: manifest.name || pluginId,
    hooks: {
      modelRequest: hooks.modelRequest,
      prompt: hooks.prompt,
      permission: hooks.permission,
      session: hooks.session,
      beforeChange: null, afterChange: null,
      beforeCommand: null, afterCommand: null,
    },
    tools: Object.fromEntries(definitions.map((d) => [d.tool, {
      description: d.description, inputSchema: d.input_schema, run: d.run,
    }])),
    definitions,
    commands: pluginCommands,
    agents: [...agents.values()],
    async runToolHook(kind, input, output) {
      const fns = kind === "before" ? toolBefore : toolAfter;
      for (const fn of fns) {
        try { await fn(input, output); } catch (e) {
          console.error("[plugin]", pluginId, "tool hook failed:", e.message);
        }
      }
    },
    async emitEvent(event) {
      for (const fn of eventHandlers) {
        try { await fn({ event }); } catch (e) {
          console.error("[plugin]", pluginId, "event failed:", e.message);
        }
      }
    },
    providers: [...providers.values()],
    dir: base,
    timeoutMs: Number(manifest.timeout_ms) || 60000,
  };
}

module.exports = { load, safe };
