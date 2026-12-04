"use strict";

const { spawnSync } = require("child_process");
const path = require("path");

if (process.platform !== "darwin") process.exit(0);

const targets = [
  path.join(__dirname, "..", "node_modules", "electron"),
  path.join(__dirname, "..", "resources", "harness"),
];

for (const target of targets) {
  const res = spawnSync("xattr", ["-dr", "com.apple.quarantine", target], { stdio: "ignore" });
  if (res.error) {
    console.warn("[postinstall] could not clear quarantine on " + target + ": " + res.error.message);
  }
}
