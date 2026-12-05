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
const HOST = arg("host", process.env.HOST || "0.0.0.0");
const ANDROID = process.argv.includes("--android") || process.env.ANDROID === "1";

const SWITCH_SCRIPT = `
<script>
(function () {
  function go() { try { switchToTab('assistant'); } catch (e) {} }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(go, 80); }, { once: true });
  } else { setTimeout(go, 80); }
})();
</script>`;

const ANDROID_CSS = `
<style>
  body { padding-top:48px !important; box-sizing:border-box !important; }
  main, #tab-assistant.active { height:calc(100vh - 48px) !important; }
  #android-chrome {
    position:fixed; inset:0 0 auto 0; height:48px; z-index:2147483647;
    display:flex; align-items:stretch; gap:0; padding:0;
    background:#11151c; border-bottom:1px solid #2a3342;
    font:13px/1.2 system-ui, sans-serif;
  }
  #android-chrome .ac-pill {
    display:flex; flex:1; height:100%; padding:0; border:0;
    border-radius:0; background:#1a202b;
  }
  #android-chrome button {
    flex:1; height:100%; padding:0 14px; border:1px solid transparent;
    border-radius:0; background:transparent; color:#7b87a3;
    font:inherit; font-weight:600;
  }
  #android-chrome button.active {
    color:#e2e8f3; background:#23324a; border-color:#82aaff;
  }
  .companion-actions {
    display:flex; gap:6px; padding:8px 10px;
    border-top:1px solid var(--border-soft); flex:0 0 auto;
  }
  .companion-actions button {
    flex:1; background:var(--inset); border:1px solid var(--border-soft);
    border-radius:8px; color:var(--muted); padding:7px 4px;
    font:inherit; font-size:11px;
  }
  .companion-actions button.danger { color:var(--bad); }
</style>`;

const ANDROID_JS = `
<script>
(function(){
  if (window.__llamaAndroidPreview) return;
  window.__llamaAndroidPreview = true;
  function start() {
  var bar = document.createElement('div');
  bar.id = 'android-chrome';
  bar.innerHTML = '<div class="ac-pill">'
    + '<button type="button" data-ac="chat" class="active">Chat</button>'
    + '<button type="button" data-ac="theme">Theme</button></div>';
  document.body.insertBefore(bar, document.body.firstChild);
  function setActive(theme){
    bar.querySelector('[data-ac=chat]').classList.toggle('active', !theme);
    bar.querySelector('[data-ac=theme]').classList.toggle('active', theme);
  }
  bar.querySelector('[data-ac=chat]').onclick = function(){
    try { switchToTab('assistant'); } catch(e) {}
    setActive(false);
  };
  bar.querySelector('[data-ac=theme]').onclick = function(){
    try { switchToTab('settings'); } catch(e) {}
    setTimeout(function(){
      var el = document.getElementById('theme-grid');
      if (el) el.scrollIntoView({ block:'start' });
    }, 350);
    setActive(true);
  };
  function addActions(){
    var side = document.getElementById('asst-side-window');
    if (!side) { setTimeout(addActions, 300); return; }
    if (document.getElementById('companion-actions')) return;
    var box = document.createElement('div');
    box.id = 'companion-actions';
    box.className = 'companion-actions';
    box.innerHTML = '<button type="button" data-ca="setup">Connection</button>'
      + '<button type="button" data-ca="reload">Reload</button>'
      + '<button type="button" class="danger" data-ca="logout">Log out</button>';
    box.onclick = function(e){
      var b = e.target.closest('[data-ca]'); if (!b) return;
      var a = b.getAttribute('data-ca');
      if (a === 'reload') location.reload();
      else if (a === 'logout') {
        try { localStorage.clear(); sessionStorage.clear(); } catch (_) {}
        location.reload();
      } else {
        alert('Native connection settings are available in the installed app.');
      }
    };
    side.appendChild(box);
  }
  addActions();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else { start(); }
})();
</script>`;

function inject(html) {
  const safe = COMPANION_JS.replace(/<\/script>/gi, "<\\/script>");
  const chrome = ANDROID ? ANDROID_CSS + ANDROID_JS : "";
  return html.replace(/<\/head>/i, chrome + "</head>")
             .replace(/<\/body>/i, `<script>${safe}</script>${SWITCH_SCRIPT}</body>`);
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
    for (const cookie of cookies) {
      // The preview is served over plain HTTP; strip Secure so a login
      // session from the HTTPS farm still persists in the browser.
      res.appendHeader("set-cookie", cookie.replace(/;\s*Secure/ig, ""));
    }
    const type = upstream.headers.get("content-type") || "";
    if (type.includes("text/html")) {
      // Emulate the companion shell's cookie so the farm applies its
      // embedded-companion layout (the same path old companion builds use).
      res.appendHeader("set-cookie",
        "farm_companion=1; Path=/; SameSite=Lax");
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
