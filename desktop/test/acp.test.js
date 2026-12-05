"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  AcpBridge,
  buildChildEnv,
  detectBackends,
  isDangerousEnvKey,
} = require("../lib/acp");

function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error((label || "operation") + " timed out")), ms);
    Promise.resolve(promise).then(
      (value) => { clearTimeout(timer); resolve(value); },
      (err) => { clearTimeout(timer); reject(err); });
  });
}

test("feedLine parses newline-delimited JSON frames and forwards them", () => {
  const frames = [];
  const bridge = new AcpBridge({
    definition: "test", command: process.execPath, args: [],
    onFrame: (frame) => frames.push(frame),
  });
  assert.equal(bridge.feedLine('{"jsonrpc":"2.0","id":1,"result":{"ok":true}}'), true);
  assert.equal(bridge.feedLine("   "), false);
  assert.equal(bridge.feedLine("not json"), false);
  assert.equal(bridge.feedLine("[]"), false);
  assert.deepEqual(frames, [{ jsonrpc: "2.0", id: 1, result: { ok: true } }]);
});

test("chunked stdout lines are reassembled before forwarding", () => {
  const frames = [];
  const bridge = new AcpBridge({
    definition: "test", command: process.execPath, args: [],
    onFrame: (frame) => frames.push(frame),
  });
  bridge._onData(Buffer.from('{"a":1}\n{"b"'));
  bridge._onData(Buffer.from(':2}\r\n'));
  assert.deepEqual(frames, [{ a: 1 }, { b: 2 }]);
});

test("buildChildEnv uses an allowlist and denies dangerous names", () => {
  const env = buildChildEnv({
    FOO: "bar",
    SAFE_VALUE: "ok",
    LD_PRELOAD: "/tmp/evil.so",
    DYLD_INSERT_LIBRARIES: "/tmp/evil.dylib",
    BASH_ENV: "/tmp/evil.sh",
    NODE_OPTIONS: "--require /tmp/evil.js",
    PYTHONPATH: "/tmp/evil",
    PATH: "/tmp/evil-bin",
    OPENAI_API_KEY: "sk-not-a-real-secret",
  });
  assert.equal(env.FOO, "bar");
  assert.equal(env.SAFE_VALUE, "ok");
  assert.equal(env.LD_PRELOAD, undefined);
  assert.equal(env.DYLD_INSERT_LIBRARIES, undefined);
  assert.equal(env.BASH_ENV, undefined);
  assert.equal(env.NODE_OPTIONS, undefined);
  assert.equal(env.PYTHONPATH, undefined);
  assert.equal(env.PATH, process.env.PATH);
  assert.equal(env.OPENAI_API_KEY, undefined);
  assert.equal(isDangerousEnvKey("FOO"), false);
  assert.equal(isDangerousEnvKey("LD_PRELOAD"), true);
  assert.equal(isDangerousEnvKey("NODE_OPTIONS"), true);
  assert.equal(isDangerousEnvKey("PATH"), true);
});

test("detectBackends returns an empty array without throwing when absent", async () => {
  const list = await detectBackends({
    resolveCommand: () => null,
    probeVersion: async () => "1.2.3",
  });
  assert.ok(Array.isArray(list));
  assert.deepEqual(list, []);
});

test("detectBackends returns the advertised backend shape", async () => {
  const list = await detectBackends({
    resolveCommand: (name) =>
      name === "claude-agent-acp" ? "/fake/claude-agent-acp"
      : name === "claude" ? "/fake/claude" : null,
    probeVersion: async () => "1.2.3",
    authHint: () => "unknown",
  });
  assert.equal(list.length, 1);
  const backend = list[0];
  assert.equal(backend.definition, "claude-code");
  assert.equal(backend.version, "1.2.3");
  assert.equal(backend.auth, "unknown");
  assert.equal(typeof backend.capabilities, "object");
  assert.equal(typeof backend.command, "string");
  assert.ok(Array.isArray(backend.args));
});

test("codex is advertised only when codex-acp and codex are installed", async () => {
  const onlyAdapter = await detectBackends({
    resolveCommand: (name) => name === "codex-acp" ? "/fake/codex-acp" : null,
    probeVersion: async () => "",
  });
  assert.equal(onlyAdapter.length, 0);
  const both = await detectBackends({
    resolveCommand: (name) =>
      name === "codex-acp" ? "/fake/codex-acp"
        : name === "codex" ? "/fake/codex" : null,
    probeVersion: async () => "0.9.0",
  });
  assert.equal(both.length, 1);
  assert.equal(both[0].definition, "codex");
});

test("start sends ACP initialize without fs/terminal; args are not shell-split", async () => {
  const childScript = `
    let buf = "";
    process.stdin.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      let i;
      while ((i = buf.indexOf("\\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        if (!line.trim()) continue;
        const msg = JSON.parse(line);
        if (msg.method === "initialize") {
          process.stdout.write(JSON.stringify({
            jsonrpc: "2.0", id: msg.id, result: {
              protocolVersion: msg.params.protocolVersion,
              clientCapabilities: msg.params.clientCapabilities,
              argv: process.argv.slice(1),
            },
          }) + "\\n");
        } else if (msg.method === "session/new") {
          process.stdout.write(JSON.stringify({
            jsonrpc: "2.0", id: msg.id, result: { sessionId: "s1" },
          }) + "\\n");
        }
      }
    });
  `;
  let resolveInit;
  const init = new Promise((resolve) => { resolveInit = resolve; });
  const frames = [];
  const bridge = new AcpBridge({
    definition: "test",
    command: process.execPath,
    // A shell would split the final argument into "hello" and "world".
    args: ["-e", childScript, "hello world"],
    onFrame: (frame) => {
      frames.push(frame);
      if (frame && frame.id === 1) resolveInit(frame);
    },
  });
  try {
    await bridge.start();
    const frame = await withTimeout(init, 5000, "initialize");
    assert.equal(frame.result.protocolVersion, 1);
    assert.equal(frame.result.clientCapabilities.fs, undefined);
    assert.equal(frame.result.clientCapabilities.terminal, undefined);
    assert.deepEqual(frame.result.argv, ["hello world"]);
    const newSession = await bridge.newSession({ cwd: process.cwd(), mcpServers: [] });
    assert.equal(newSession && newSession.sessionId, "s1");
    await withTimeout(new Promise((resolve) => {
      const check = () => frames.some((f) => f && f.id === 2) ? resolve() : setTimeout(check, 10);
      check();
    }), 5000, "session/new response");
  } finally {
    await bridge.stop();
  }
});
