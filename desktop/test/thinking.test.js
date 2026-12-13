"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeThinking, thinkingOption, thinkingTarget } = require("../lib/acp");

const CLAUDE = [
  { id: "model", category: "model", currentValue: "opus", options: [{ value: "opus" }] },
  { id: "effort", category: "thought_level", currentValue: "default",
    options: ["default", "low", "medium", "high", "xhigh", "max"].map((value) => ({ value })) },
];
const CODEX = [
  { id: "reasoning_effort", category: "thought_level", currentValue: "low",
    options: ["low", "medium", "high", "xhigh", "max", "ultra"].map((value) => ({ value })) },
];

test("normalizeThinking maps aliases", () => {
  assert.equal(normalizeThinking("NoThink"), "off");
  assert.equal(normalizeThinking("xhigh"), "max");
  assert.equal(normalizeThinking("nope"), "");
});

test("thinkingOption finds the thought_level option", () => {
  assert.equal(thinkingOption(CLAUDE).id, "effort");
  assert.equal(thinkingOption([{ id: "mode", category: "mode" }]), null);
});

test("thinkingTarget picks values and falls back to the agent default", () => {
  assert.deepEqual(thinkingTarget("max", CLAUDE, {}),
    { configId: "effort", value: "max", status: "effort=max" });
  const off = thinkingTarget("off", CLAUDE, {});
  assert.equal(off.configId, "");
  assert.match(off.status, /using its default/);
  assert.equal(thinkingTarget("high", [], {}).configId, "");
});

test("default restores the starting value on a reused session", () => {
  const st = {};
  const t = thinkingTarget("high", CODEX, st);
  assert.equal(t.value, "high");
  st.current = t.value; // what main-*.js records after sending
  assert.equal(thinkingTarget("high", CODEX, st).configId, "");
  const back = thinkingTarget("default", CODEX, st);
  assert.deepEqual([back.configId, back.value], ["reasoning_effort", "low"]);
});
