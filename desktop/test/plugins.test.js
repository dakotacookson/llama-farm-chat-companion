"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const plugins = require("../lib/plugins");

function pluginDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plugins-"));
  fs.mkdirSync(path.join(dir, "demo"));
  fs.writeFileSync(path.join(dir, "demo", "plugin.json"), JSON.stringify({ id: "demo", name: "Demo" }));
  fs.writeFileSync(path.join(dir, "demo", "index.js"), `
    module.exports = {
      hooks: {
        beforeChange: (ctx) => ctx.args && ctx.args.path === 'blocked.txt'
          ? { allow: false, reason: 'blocked by test' } : { allow: true },
        prompt: (ctx) => ({ system: (ctx.system || '') + ' [plugin]' }),
        permission: () => ({ allow: false, reason: 'no' }),
      },
      commands: {
        hello: { description: 'Hello', template: 'Say hello $ARGUMENTS' },
      },
      agents: {
        helper: { name: 'Helper', description: 'Helps', system: 'Be helpful.' },
      },
      tools: {
        greet: {
          description: 'Greet someone',
          inputSchema: { type: 'object', properties: { name: { type: 'string' } } },
          run: (args) => ({ content: 'hi ' + (args.name || '') }),
        },
      },
    };
  `);
  return dir;
}

test("loads plugin tools and hooks", async () => {
  const host = await plugins.load(pluginDir());
  assert.equal(host.catalog().tools[0].tool, "greet");
  assert.equal(host.catalog().commands[0].name, "plugin-demo-hello");
  assert.equal(host.catalog().agents[0].id, "plugin-demo-helper");
  const r = await host.runTool("demo", "greet", { name: "Ada" }, {});
  assert.equal(r.content, "hi Ada");
  assert.equal((await host.runHook("beforeChange", { args: { path: "blocked.txt" } })).allow, false);
  assert.equal((await host.runHook("beforeChange", { args: { path: "ok.txt" } })).allow, true);
  const tr = await host.runTransform("prompt", { system: "base" });
  assert.match(tr.system, /plugin/);
  assert.equal((await host.runTransform("permission", {})).allow, false);
});

test("disabled plugin is not loaded", async () => {
  const host = await plugins.load(pluginDir(), ["demo"]);
  assert.equal(host.catalog().tools.length, 0);
});


test("loads opencode-style plugin subset", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ocplugins-"));
  fs.mkdirSync(path.join(dir, "oc"));
  fs.writeFileSync(path.join(dir, "oc", "plugin.json"), JSON.stringify({
    id: "oc", name: "OpenCode Demo", format: "opencode",
  }));
  fs.writeFileSync(path.join(dir, "oc", "index.js"), `
    module.exports = {
      id: "oc-demo",
      async setup(ctx) {
        await ctx.tool.transform((editor) => editor.add({
          name: "echo",
          description: "Echo input",
          input: { type: "object", properties: { text: { type: "string" } } },
          async execute(args) { return { content: "oc:" + (args.text || "") }; },
        }));
        await ctx.agent.transform((editor) => editor.update("reviewer", (a) => {
          a.name = "Reviewer"; a.description = "Reviews code.";
        }));
        await ctx.provider.transform((editor) => editor.add({
          info: { id: "local", name: "Local", settings: { baseURL: "http://localhost:1/v1" } },
          models: [{ id: "m1" }],
        }));
        await ctx.session.hook("context", (event) => {
          event.system = (event.system || "") + " [oc]";
        });
      },
    };
  `);
  const host = await plugins.load(dir);
  assert.equal(host.catalog().tools[0].tool, "echo");
  assert.equal((await host.runTool("oc", "echo", { text: "x" }, {})).content, "oc:x");
  assert.equal(host.catalog().agents[0].name, "Reviewer");
  assert.equal(host.providers[0].base_url, "http://localhost:1/v1");
  assert.match((await host.runTransform("modelRequest", { system: "base" })).system, /\[oc\]/);
});


test("shims @opencode-ai/plugin for package-style plugins", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ocshim-"));
  fs.mkdirSync(path.join(dir, "pkg"));
  fs.writeFileSync(path.join(dir, "pkg", "package.json"), JSON.stringify({
    name: "oc-shim", main: "index.js", keywords: ["opencode-plugin"],
  }));
  fs.writeFileSync(path.join(dir, "pkg", "index.js"), `
    const { Plugin } = require("@opencode-ai/plugin");
    module.exports = Plugin.define({
      id: "oc-shim",
      async setup(ctx) {
        await ctx.tool.transform((ed) => ed.add({
          name: "shimmed", description: "Shimmed",
          async execute() { return "ok"; },
        }));
      },
    });
  `);
  const host = await plugins.load(dir);
  assert.equal(host.catalog().tools[0].tool, "shimmed");
});

test("node runtime asset mapping covers desktop platforms", () => {
  const nr = require("../lib/node_runtime");
  assert.equal(nr.assetFor("linux", "x64").name, "node-v" + nr.VERSION + "-linux-x64");
  assert.equal(nr.assetFor("linux", "arm64").ext, "tar.gz");
  assert.equal(nr.assetFor("darwin", "arm64").name, "node-v" + nr.VERSION + "-darwin-arm64");
  assert.equal(nr.assetFor("win32", "x64").ext, "zip");
  assert.throws(() => nr.assetFor("android", "arm64"));
});

test("terminal shell selection covers Windows and Unix", () => {
  const t = require("../lib/terminal");
  assert.equal(t.shellSpec("win32", () => false).kind, "cmd");
  assert.equal(t.shellSpec("linux", (p) => p === "/bin/sh").args[0], "-c");
  assert.equal(t.shellSpec("darwin", (p) => p === "/bin/bash").args[0], "-lc");
  assert.match(t.shellSpec("win32", () => true).wrap("echo hi"), /UTF8/);
});

test("loads function-style OpenCode plugins", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ocfn-"));
  fs.mkdirSync(path.join(dir, "fn"));
  fs.writeFileSync(path.join(dir, "fn", "plugin.json"), JSON.stringify({
    id: "ocfn", name: "Function Plugin", format: "opencode",
  }));
  fs.writeFileSync(path.join(dir, "fn", "index.js"), `
    module.exports = async function plugin(input) {
      return {
        tool: {
          lookup: {
            description: "Lookup",
            args: { type: "object", properties: { q: { type: "string" } } },
            async execute(args) { return { content: "found:" + (args.q || "") }; },
          },
        },
        config: async (cfg) => {
          cfg.command = { hello: { description: "Hello", template: "Say hello $ARGUMENTS" } };
        },
        "experimental.chat.messages.transform": async (_i, out) => out,
      };
    };
  `);
  const host = await plugins.load(dir);
  assert.equal(host.catalog().tools[0].tool, "lookup");
  assert.equal((await host.runTool("ocfn", "lookup", { q: "x" }, {})).content, "found:x");
  assert.equal(host.catalog().commands[0].name, "plugin-ocfn-hello");
});

test("effective workspace defaults to home", () => {
  const { effectiveWorkspace } = require("../lib/util");
  assert.equal(effectiveWorkspace("", "/home/me"), "/home/me");
  assert.equal(effectiveWorkspace("  /work ", "/home/me"), "/work");
});

test("plugin events and toast notifications", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ocev-"));
  fs.mkdirSync(path.join(dir, "ev"));
  fs.writeFileSync(path.join(dir, "ev", "plugin.json"), JSON.stringify({
    id: "ev", name: "Events", format: "opencode",
  }));
  fs.writeFileSync(path.join(dir, "ev", "index.js"), `
    module.exports = async function plugin(input) {
      await input.client.tui.showToast({ title: "Hello", message: "World" });
      return {
        event: async ({ event }) => { globalThis.__pluginEvents = [event.type]; },
      };
    };
  `);
  const toasts = [];
  const host = await plugins.load(dir, [], { notify: (t) => toasts.push(t) });
  await host.emitEvent({ type: "worktree.created", properties: { path: "/w" } });
  assert.equal(toasts[0].title, "Hello");
  assert.equal(globalThis.__pluginEvents[0], "worktree.created");
});
