"use strict";
const fs = require("fs");

function exists(p) { try { return !!p && fs.existsSync(p); } catch (_) { return false; } }

function shellSpec(platform = process.platform, existsFn = exists) {
  if (platform === "win32") {
    const root = process.env.SystemRoot || "C:\\Windows";
    const ps = root + "\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";
    if (existsFn(ps) || existsFn("powershell.exe")) {
      return {
        kind: "powershell",
        file: existsFn(ps) ? ps : "powershell.exe",
        args: ["-NoProfile", "-NonInteractive", "-Command"],
        wrap: (cmd) => "$OutputEncoding = [Console]::OutputEncoding = [Text.Encoding]::UTF8; " + cmd,
      };
    }
    return {
      kind: "cmd",
      file: process.env.ComSpec || "cmd.exe",
      args: ["/d", "/s", "/c"],
      wrap: (cmd) => "chcp 65001>nul & " + cmd,
    };
  }
  for (const [file, login] of [["/bin/bash", true], ["/usr/bin/bash", true],
    ["/bin/zsh", true], ["/bin/sh", false]]) {
    if (existsFn(file)) {
      return {
        kind: file.split("/").pop(),
        file,
        args: [login ? "-lc" : "-c"],
        wrap: (cmd) => String(cmd || ""),
      };
    }
  }
  return { kind: "sh", file: "/bin/sh", args: ["-c"], wrap: (cmd) => String(cmd || "") };
}

module.exports = { shellSpec, exists };
