"use strict";

const path = require("path");
const pkg = require("./package.json");
const build = pkg.build || {};
const mac = { ...(build.mac || {}) };

const teamId = String(process.env.APPLE_TEAM_ID || "").trim();
mac.hardenedRuntime = true;
mac.gatekeeperAssess = false;
mac.notarize = teamId ? { teamId } : false;

// The local Harness sidecar ships when scripts/stage-sidecar.js staged it;
// builds without it still work (the app then offers only Connect to a farm
// unless LLAMA_FARM_SIDECAR or a sibling checkout provides one).
const fs = require("fs");
const extraResources = [...(build.extraResources || [])];
const sidecarDir = path.join(__dirname, "resources", "sidecar");
if (["llama-farm", "llama-farm.exe"].some((f) => fs.existsSync(path.join(sidecarDir, f)))) {
  extraResources.push({ from: "resources/sidecar", to: "sidecar", filter: ["**/*"] });
}

module.exports = {
  ...build,
  extraResources,
  mac,
  afterSign: path.join(__dirname, "scripts", "after-sign.js"),
};
