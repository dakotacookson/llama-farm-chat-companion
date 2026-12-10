"use strict";
// Which half of the app runs: "farm" (connected to a Llama RPC Farm) or
// "local" (the Harness runs on this computer, offline-first). The two halves
// share no data, settings, keys or chats; switching saves the choice and
// restarts the app into the other half. Unset means first run: the farm half
// opens its connect screen, which offers local mode too.
const fs = require("fs");
const path = require("path");

const MODES = ["farm", "local"];
let FILE = "";

function init(userDataDir) {
  FILE = path.join(userDataDir, "mode.json");
}

function current() {
  try {
    const m = JSON.parse(fs.readFileSync(FILE, "utf8")).mode;
    return MODES.includes(m) ? m : "";
  } catch (_) {
    return "";
  }
}

function set(mode) {
  if (!MODES.includes(mode)) throw new Error("unknown mode: " + mode);
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify({ mode }, null, 2));
  fs.renameSync(tmp, FILE);
}

// Save the choice and restart into it (each half's quit handlers still run).
function switchTo(app, mode) {
  set(mode);
  app.relaunch({ args: process.argv.slice(1).filter((a) => a !== "--hidden") });
  app.quit();
}

module.exports = { init, current, set, switchTo, MODES };
