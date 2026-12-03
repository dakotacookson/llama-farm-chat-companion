"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const h = require("../lib/harness-install");

test("terminal asset names match farm release assets", () => {
  assert.equal(h.assetName("linux", "x64"), "harness-linux-amd64");
  assert.equal(h.assetName("linux", "arm64"), "harness-linux-arm64");
  assert.equal(h.assetName("darwin", "x64"), "harness-darwin-amd64");
  assert.equal(h.assetName("darwin", "arm64"), "harness-darwin-arm64");
  assert.equal(h.assetName("win32", "x64"), "harness-windows-amd64.exe");
});

test("terminal install path is per-user", () => {
  assert.equal(h.installPath("linux"), path.join(os.homedir(), ".local", "bin", "harness"));
});

test("terminal alias is lrf", () => {
  assert.equal(path.basename(h.aliasPath("linux")), "lrf");
  assert.equal(path.basename(h.aliasPath("win32")), "lrf.exe");
});
