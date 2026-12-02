#!/usr/bin/env node
/**
 * Local companion preview: proxies the farm UI and injects the same framing
 * CSS/JS the Electron/Android shells apply, so Playwright can test the
 * wrapped Assistant at phone/tablet sizes.
 *
 *   node tools/preview-server.js --farm http://127.0.0.1:8199 --port 8200
 *   FARM_URL=... PORT=... node tools/preview-server.js
 */
const http = require("http");
const { COMPANION_JS } = require("../desktop/lib/companion");

function arg(name, fallback) {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const FARM = new URL(arg("farm", process.env.FARM_URL || "http://127.0.0.1:8199"));
const PORT = Number(arg("port", process.env.PORT || 8200));
const HOST = arg("host", process.env.HOST || "127.0.0.1");

const SWITCH_SCRIPT = `
<script>
(function () {
  function go() { try { switchToTab('assistant'); } catch (e) {} }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(go, 80); }, { once: true });
  } else { setTimeout(go, 80); }
})();
</script>`;

function inject(html) {
  const safe = COMPANION_JS.replace(/<\/script>/gi, "<\\/script>");
  return html.replace(/<\/body>/i, `<script>${safe}</script>${SWITCH_SCRIPT}</body>`);
}

const server = http.createServer(async (req, res) => {
  try {
    const target = new URL(req.url, FARM);
    const headers = { ...req.headers };
    delete headers.host;
    headers["accept-encoding"] = "identity";
    let body;
    if (req.method !== "GET" && req.method !== "HEAD") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      body = Buffer.concat(chunks);
    }
    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body,
      redirect: "manual",
    });
    res.statusCode = upstream.status;
    for (const [name, value] of upstream.headers) {
      if (["content-encoding", "content-length", "transfer-encoding",
           "connection", "set-cookie"].includes(name.toLowerCase())) continue;
      res.setHeader(name, value);
    }
    const cookies = upstream.headers.getSetCookie
      ? upstream.headers.getSetCookie() : [];
    for (const cookie of cookies) res.appendHeader("set-cookie", cookie);
    const type = upstream.headers.get("content-type") || "";
    if (type.includes("text/html")) {
      const html = inject(await upstream.text());
      res.setHeader("content-length", Buffer.byteLength(html));
      res.end(html);
      return;
    }
    if (!upstream.body) {
      res.end();
      return;
    }
    for await (const chunk of upstream.body) res.write(chunk);
    res.end();
  } catch (err) {
    res.statusCode = 502;
    res.setHeader("content-type", "text/plain; charset=utf-8");
    res.end(`Preview proxy error: ${err.message}\n`);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Companion preview → http://${HOST}:${PORT}  (farm ${FARM.href})`);
  console.log("Farm UI is proxied with the companion framing injected.");
});
