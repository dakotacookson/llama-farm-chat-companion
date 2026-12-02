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
  const host = plugins.load(pluginDir());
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

test("disabled plugin is not loaded", () => {
  const host = plugins.load(pluginDir(), ["demo"]);
  assert.equal(host.catalog().tools.length, 0);
});
