"use strict";

const path = require("path");
const pkg = require("./package.json");
const build = pkg.build || {};
const mac = { ...(build.mac || {}) };

const teamId = String(process.env.APPLE_TEAM_ID || "").trim();
mac.hardenedRuntime = true;
mac.gatekeeperAssess = false;
mac.notarize = teamId ? { teamId } : false;

// Local mode: the local Harness service and the local TUI ship when the local
// build staged them (scripts/stage-sidecar.js, build-local.*). Without them the
// app still works; local mode then downloads the service on first switch.
const fs = require("fs");
const extraResources = [...(build.extraResources || [])];
const sidecarDir = path.join(__dirname, "resources", "sidecar");
if (["llama-harness-service", "llama-harness-service.exe"].some((f) => fs.existsSync(path.join(sidecarDir, f)))) {
  extraResources.push({ from: "resources/sidecar", to: "sidecar", filter: ["**/*"] });
}
if (fs.existsSync(path.join(__dirname, "resources", "harness-local", "manifest.json"))) {
  extraResources.push({ from: "resources/harness-local", to: "harness-local", filter: ["**/*"] });
}

// Builds from build-local.* are test builds: a real version number, marked
// so the updater never swaps them for a farm-only release.
let extraMetadata;
if (process.env.LLAMA_LOCAL_BUILD === "1") {
  let base = "0.0.0";
  try { base = fs.readFileSync(path.join(__dirname, "..", "VERSION"), "utf8").trim() || base; } catch (_) {}
  extraMetadata = { version: base + "-local", localBuild: true };
}

module.exports = {
  ...build,
  ...(extraMetadata ? { extraMetadata } : {}),
  extraResources,
  mac,
  afterSign: path.join(__dirname, "scripts", "after-sign.js"),
};
