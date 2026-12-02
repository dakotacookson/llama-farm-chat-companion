"use strict";
const fs = require("fs");
const path = require("path");

function safe(s) { return String(s || "").replace(/[^A-Za-z0-9_-]+/g, "_"); }

function load(dir) {
  const out = [];
  try {
    if (!fs.existsSync(dir)) return { dir, plugins: [], tools: [], catalog: () => [] };
    for (const name of fs.readdirSync(dir)) {
      const base = path.join(dir, name);
      if (!fs.statSync(base).isDirectory()) continue;
      const manifestPath = path.join(base, "plugin.json");
      let manifest = {};
      try { manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")); } catch (_) {}
      const main = path.join(base, manifest.main || "index.js");
      if (!fs.existsSync(main)) continue;
      let mod;
      try { mod = require(main); } catch (e) {
        console.error("[plugin]", name, "load failed:", e.message);
        continue;
      }
      const id = safe(manifest.id || name);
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
      out.push({ id, name: manifest.name || name, hooks, tools, definitions, dir: base });
    }
  } catch (e) { console.error("[plugin] scan failed:", e.message); }
  const tools = out.flatMap((p) => p.definitions);
  return {
    dir,
    plugins: out,
    tools,
    catalog: () => tools.map((t) => ({
      id: t.plugin, tool: t.tool, description: t.description,
      input_schema: t.input_schema,
    })),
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
    async runTool(pluginId, toolName, args, ctx) {
      const p = out.find((x) => x.id === safe(pluginId));
      if (!p) throw new Error("plugin not found");
      const t = p.tools[toolName] || p.tools[Object.keys(p.tools).find(
        (k) => safe(k) === safe(toolName))];
      if (!t || typeof t.run !== "function") throw new Error("plugin tool not found");
      const r = await t.run(args || {}, ctx || {});
      return r === undefined ? { content: "" } : r;
    },
  };
}

module.exports = { load, safe };
