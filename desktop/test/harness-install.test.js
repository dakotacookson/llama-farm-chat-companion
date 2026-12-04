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

test("release lookup skips rolling releases without harness assets", () => {
  const releases = [
    { tag_name: "main-latest", assets: [] },
    { tag_name: "release-3.0.2", assets: [{ name: "harness-windows-amd64.exe" }] },
  ];
  const found = h.releaseForAsset(releases, "harness-windows-amd64.exe");
  assert.equal(found.data.tag_name, "release-3.0.2");
  assert.equal(found.entry.name, "harness-windows-amd64.exe");
  assert.equal(h.releaseForAsset([{ assets: [] }], "harness-windows-amd64.exe"), null);
});

test("terminal install path is per-user", () => {
  assert.equal(h.installPath("linux"), path.join(os.homedir(), ".local", "bin", "harness"));
});

test("terminal alias is lrf", () => {
  assert.equal(path.basename(h.aliasPath("linux")), "lrf");
  assert.equal(path.basename(h.aliasPath("win32")), "lrf.exe");
});


test("bundled harness lookup is available", () => {
  assert.equal(typeof h.bundledHarnessPath, "function");
});

test("release lookup prefers the newest release by date", () => {
  // API order can place an older stable release before a newer staging build.
  const releases = [
    { tag_name: "release-3.0.7", published_at: "2026-12-04T01:47:00Z",
      assets: [{ name: "harness-linux-amd64" }] },
    { tag_name: "stage-3.0.8-461", published_at: "2026-12-04T05:27:00Z",
      assets: [{ name: "harness-linux-amd64" }] },
  ];
  const found = h.releaseForAsset(releases, "harness-linux-amd64");
  assert.equal(found.data.tag_name, "stage-3.0.8-461");
});

test("release lookup ignores drafts when choosing newest", () => {
  const releases = [
    { tag_name: "draft-9", draft: true, published_at: "2026-12-04T09:00:00Z",
      assets: [{ name: "harness-linux-amd64" }] },
    { tag_name: "release-3.0.8", published_at: "2026-12-04T06:00:00Z",
      assets: [{ name: "harness-linux-amd64" }] },
  ];
  const found = h.releaseForAsset(releases, "harness-linux-amd64");
  assert.equal(found.data.tag_name, "release-3.0.8");
});

test("chooseRelease honors the pinned tag even when it is older", () => {
  const releases = [
    { tag_name: "release-3.0.8", published_at: "2026-12-04T05:47:00Z",
      assets: [{ name: "harness-linux-amd64" }] },
    { tag_name: "release-3.0.7", published_at: "2026-12-04T01:47:00Z",
      assets: [{ name: "harness-linux-amd64" }] },
  ];
  const found = h.chooseRelease(releases, "harness-linux-amd64", "release-3.0.7");
  assert.equal(found.data.tag_name, "release-3.0.7");
});

test("chooseRelease falls back to newest when the pin is absent", () => {
  const releases = [
    { tag_name: "release-3.0.7", published_at: "2026-12-04T01:47:00Z",
      assets: [{ name: "harness-linux-amd64" }] },
    { tag_name: "release-3.0.8", published_at: "2026-12-04T05:47:00Z",
      assets: [{ name: "harness-linux-amd64" }] },
  ];
  const found = h.chooseRelease(releases, "harness-linux-amd64", "release-9.9.9");
  assert.equal(found.data.tag_name, "release-3.0.8");
});

test("chooseRelease ignores a pinned tag that lacks the asset", () => {
  const releases = [
    { tag_name: "release-3.0.8", published_at: "2026-12-04T05:47:00Z",
      assets: [{ name: "harness-linux-amd64" }] },
    { tag_name: "release-3.0.7", published_at: "2026-12-04T01:47:00Z",
      assets: [{ name: "harness-windows-amd64.exe" }] },
  ];
  const found = h.chooseRelease(releases, "harness-linux-amd64", "release-3.0.7");
  assert.equal(found.data.tag_name, "release-3.0.8");
});
