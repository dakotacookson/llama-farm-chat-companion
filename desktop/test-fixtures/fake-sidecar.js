"use strict";
// Minimal stand-in for the farm app in FARM_MODE=standalone: serves the
// launch token on loopback and publishes the runtime file like
// src/standalone.py write_runtime().
const http = require("http");
const fs = require("fs");
const path = require("path");
const dir = process.env.LLAMA_FARM_DATA_DIR;
const token = process.env.FARM_STANDALONE_TOKEN;
if (process.env.FAKE_SIDECAR_EXIT) process.exit(Number(process.env.FAKE_SIDECAR_EXIT));
if (process.env.FARM_MODE !== "standalone" || !dir || !token) process.exit(2);
let syncs = 0;
const srv = http.createServer((req, res) => {
  const ok = req.headers.authorization === "Bearer " + token;
  res.writeHead(ok ? 200 : 401, { "content-type": "application/json" });
  if (ok && req.url === "/api/standalone/sync/now" && req.method === "POST") syncs += 1;
  if (ok && req.url === "/api/standalone/sync") {
    res.end(JSON.stringify({ paired: true, farm_url: "https://farm.example", syncs }));
    return;
  }
  res.end("{}");
});
srv.listen(0, "127.0.0.1", () => {
  const port = srv.address().port;
  const file = path.join(dir, "standalone-runtime.json");
  fs.writeFileSync(file, JSON.stringify({ url: `http://127.0.0.1:${port}`, port, token, pid: process.pid,
    started: Math.floor(Date.now() / 1000) }),
    { mode: 0o600 });
});
process.on("SIGTERM", () => process.exit(0));
