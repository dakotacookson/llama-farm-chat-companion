"use strict";

const path = require("path");
const pkg = require("./package.json");
const build = pkg.build || {};
const mac = { ...(build.mac || {}) };

const teamId = String(process.env.APPLE_TEAM_ID || "").trim();
mac.hardenedRuntime = true;
mac.gatekeeperAssess = false;
mac.notarize = teamId ? { teamId } : false;

module.exports = {
  ...build,
  mac,
  afterSign: path.join(__dirname, "scripts", "after-sign.js"),
};
