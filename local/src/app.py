"""FastAPI app: web UI + JSON API for Llama RPC Farm.

Run: python src/app.py  (or uvicorn app:app --port 8199)
"""
import asyncio
import os

import sys
import tempfile
import time
import atexit
import signal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))



# Load per-install runtime.env BEFORE access/gateway modules read their
# module-level security constants. Frozen builds use the platform data dir,
# so this also covers packaged/systemd/launchd/scheduled-task installs.
# Standalone sidecar (FARM_MODE=standalone): loopback, random ports, its own
# data dir. Must run before runtime.env and before any module reads env; run
# again after runtime.env so a file in the data dir can never re-expose it.
import standalone
standalone.prepare_env()
from runtime_paths import load_runtime_env, data_dir
load_runtime_env()

_BOOT_START = time.time()
_BOOT_ID = str(int(_BOOT_START))
_DIAG_DIR = os.path.join(os.path.expanduser("~"), ".llama-rpc-farm")
_RLOG_PATH = os.path.join(_DIAG_DIR, "restart.log")


def _rlog(msg: str) -> None:
    try:
        os.makedirs(os.path.dirname(_RLOG_PATH), exist_ok=True)
        with open(_RLOG_PATH, "a", encoding="utf-8") as f:
            f.write("%s [pid %s] %s\n" % (
                time.strftime("%Y-%m-%dT%H:%M:%S"), os.getpid(), msg))
    except Exception:
        pass


def _parent_cmdline() -> str:
    try:
        with open("/proc/%d/cmdline" % os.getppid(), "rb") as f:
            return f.read().replace(b"\0", b" ").decode(
                "utf-8", "replace").strip()
    except Exception:
        return ""


def _boot_note() -> None:
    path = os.path.join(_DIAG_DIR, "last_boot")
    prev = {}
    try:
        with open(path, encoding="utf-8") as f:
            for line in f:
                if "=" in line:
                    k, v = line.split("=", 1)
                    prev[k.strip()] = v.strip()
    except Exception:
        prev = {}
    gap = ""
    try:
        if prev.get("start"):
            gap = " gap=%.1fs" % (_BOOT_START - float(prev["start"]))
            if _BOOT_START - float(prev["start"]) < 20:
                gap += " WARNING quick restart"
    except Exception:
        pass
    _rlog("[boot] start pid=%d ppid=%d parent=%r argv=%r cwd=%r boot=%s%s" % (
        os.getpid(), os.getppid(), _parent_cmdline(), sys.argv,
        os.getcwd(), _BOOT_ID, gap))
    try:
        with open(path, "w", encoding="utf-8") as f:
            f.write("start=%.3f\nready=0\npid=%d\nboot=%s\n" % (
                _BOOT_START, os.getpid(), _BOOT_ID))
    except Exception:
        pass


_boot_note()
atexit.register(lambda: _rlog("[exit] pid=%d uptime=%.1fs" % (
    os.getpid(), time.time() - _BOOT_START)))
standalone.prepare_env()

# Server-side Qdrant calls re-enter the PUBLIC proxy endpoint with the
# caller's auth, so app use and external clients share one path/activity.
from local_tls import loopback_base  # after load_runtime_env(): TLS env is set

if "PYTEST_CURRENT_TEST" not in os.environ:
    os.environ.setdefault(
        "FARM_QDRANT_PROXY_URL",
        loopback_base(os.environ.get("FARM_UI_PORT")
                      or os.environ.get("LLAMA_FARM_PORT") or "8199"))

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates

import features

from runtime_paths import asset_dir, data_dir, ensure_runtime_layout
BASE_DIR = data_dir()
ASSET_DIR = asset_dir()
templates = Jinja2Templates(directory=os.path.join(ASSET_DIR, "ui", "templates"))
templates.env.auto_reload = True  # pick up index.html edits without a restart

app = FastAPI(title="Llama RPC Farm",
              docs_url=None, redoc_url=None, openapi_url=None)

from routes.settings import router as settings_router
from routes.ui_state import router as ui_state_router
from routes.addons_mcp import router as addons_mcp_router
from routes.addons_status import router as addons_status_router
from routes.host_deps import router as host_deps_router
from routes.addons_skills import router as addons_skills_router
from routes.addons_prompts import router as addons_prompts_router
from routes.addons_agents import router as addons_agents_router
from routes.addons_item_groups import router as addons_item_groups_router
from routes.agents_host import router as agents_host_router
from routes.prompts_host import router as prompts_host_router
from routes.addons_qdrant import router as addons_qdrant_router
from routes.addons_graph import router as addons_graph_router
from routes.skills_host import router as skills_host_router
_IMPORT_ASST = time.time()
from routes.assistant import router as assistant_router
from routes.assistant_board import router as assistant_board_router
try:
    _rlog("[boot] assistant route imports %.2fs" % (time.time() - _IMPORT_ASST))
except Exception:
    pass
from routes.addons_terminal import router as addons_terminal_router
try:
    _rlog("[boot] all route imports %.2fs" % (time.time() - _IMPORT_T0))
except Exception:
    pass
from routes.addons_plugins import router as addons_plugins_router
from routes.standalone_api import router as standalone_api_router
from routes.local_app import router as local_app_router

for _router in (local_app_router, ui_state_router, settings_router, host_deps_router,
                addons_mcp_router, addons_status_router, addons_skills_router, addons_prompts_router,
                addons_agents_router, addons_item_groups_router, agents_host_router, prompts_host_router, addons_qdrant_router,
                addons_graph_router, skills_host_router, assistant_router, assistant_board_router,
                addons_terminal_router, addons_plugins_router, standalone_api_router):
    app.include_router(_router)


_GATEWAY_SERVER = None


@app.on_event("shutdown")
def _stop_standalone():
    try:
        import runtime_setup
        runtime_setup.stop_owned_services()
    except Exception:  # noqa: BLE001
        pass
    standalone.on_shutdown()


@app.on_event("startup")
def seed_local_master():
    """The machine running this app is the default master node."""
    _seed_t0 = time.time()
    _seed_last = [_seed_t0]

    def _seed_step(name):
        now = time.time()
        _rlog("[seed] %s %.2fs" % (name, now - _seed_last[0]))
        _seed_last[0] = now
    # Frozen/portable builds start with an empty data dir: create config/,
    # generated/, model/usage dirs and minimal defaults before anything
    # reads them. Best-effort, never blocks boot.
    ensure_runtime_layout()
    try:
        import settings_store
        import settings_persister
        settings_persister.ensure_private(settings_store.SETTINGS_FILE)
    except Exception:
        pass
    # The local Harness: create the local profile and publish the runtime
    # file (no master/peer registration, agent tokens, gateway, swap, RPC,
    # reaper, stats or HF cache work: those were the farm's).
    standalone.on_startup()
    # the app-owned runtime (uv/Node/Docker CLI on PATH, Laya's Python)
    try:
        import runtime_setup
        runtime_setup.apply_env()
    except Exception as e:  # noqa: BLE001
        print(f"[runtime] env setup failed: {e}", flush=True)


class NoCacheStaticFiles(StaticFiles):
    """Versioned app assets are immutable; other static files get a short cache.

    app.js/style.css carry ?v=<mtime>-<boot>, so their URL changes whenever
    either file or the daemon changes. Re-downloading ~1.3 MB of JS/CSS on every
    page load was the biggest perceived-slowness source.
    """
    def file_response(self, *args, **kwargs):
        resp = super().file_response(*args, **kwargs)
        path = kwargs.get("path") or (args[0] if args else "")
        name = os.path.basename(str(path)).lower()
        if name in ("app.js", "style.css"):
            resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            resp.headers["Cache-Control"] = "public, max-age=3600"
        return resp

app.mount("/static", NoCacheStaticFiles(directory=os.path.join(ASSET_DIR, "ui", "static")), name="static")

# Farm Addons: one aggregated MCP endpoint (farm access-key auth via
# IpGateMiddleware). Added as exact ASGI routes (not Mount) so clients can
# use /mcp without a trailing-slash 307 redirect.
from farm_addons.asgi import mcp_asgi as _farm_addons_mcp_asgi  # noqa: E402
from starlette.routing import Route as _StarletteRoute  # noqa: E402
for _mpath in ("/mcp", "/mcp/"):
    app.router.routes.append(
        _StarletteRoute(_mpath, endpoint=_farm_addons_mcp_asgi))


@app.on_event("startup")
async def _start_farm_addons():
    global _APP_READY
    import asyncio as _aio

    async def _bg(name, fn):
        import time as _t
        t0 = _t.monotonic()
        try:
            r = fn()
            if _aio.iscoroutine(r):
                await r
            dt = _t.monotonic() - t0
            print(f"[startup] {name} {dt:.1f}s", flush=True)
            _rlog("[startup] %s done %.1fs" % (name, dt))
        except Exception as e:
            print(f"[startup] {name} failed: {e}", flush=True)
            _rlog("[startup] %s failed: %s" % (name, e))

    if not _STARTUP_TASKS:
        def _farm():
            import farm_addons
            return farm_addons.startup()
        def _plain():
            return _plain_cfg.start()
        def _automation():
            import assistant_automation
            return assistant_automation.start()
        def _board():
            import assistant_board_scheduler
            assistant_board_scheduler.start()
        def _chief():
            import assistant_chief
            assistant_chief.start()
        def _autoindex():
            from farm_addons import memory_code
            memory_code.start_autoindex_watch(60)
        for name, fn in (("farm-addons", _farm), ("farm-addons-http", _plain),
                         ("automation", _automation),
                         ("board-scheduler", _board), ("chief", _chief),
                         ("autoindex", _autoindex)):
            _STARTUP_TASKS.append(_aio.create_task(_bg(name, fn)))
    _APP_READY = True
    _rlog("[boot] ready after %.2fs" % (time.time() - _BOOT_START))
    try:
        with open(os.path.join(_DIAG_DIR, "last_boot"), "w",
                  encoding="utf-8") as f:
            f.write("start=%.3f\nready=%.3f\npid=%d\nboot=%s\n" % (
                _BOOT_START, time.time(), os.getpid(), _BOOT_ID))
    except Exception:
        pass


@app.on_event("shutdown")
async def _stop_farm_addons():
    import asyncio as _aio
    global _APP_READY
    _SHUTDOWN_T0 = time.time()
    _rlog("[shutdown] begin pid=%d" % os.getpid())
    _APP_READY = False
    for t in list(_STARTUP_TASKS):
        try:
            t.cancel()
        except Exception:
            pass
    if _STARTUP_TASKS:
        try:
            await _aio.gather(*_STARTUP_TASKS, return_exceptions=True)
        except Exception:
            pass
    _STARTUP_TASKS.clear()
    try:
        import assistant_board_scheduler
        assistant_board_scheduler.stop()
    except Exception:
        pass
    try:
        import assistant_chief
        assistant_chief.stop()
    except Exception:
        pass
    try:
        from farm_addons import memory_code
        memory_code.stop_autoindex_watch()
    except Exception:
        pass
    try:
        await _aio.wait_for(_plain_cfg.stop(), timeout=8)
    except Exception as e:
        print(f"[farm-addons-http] shutdown failed: {e}")
    try:
        from routes import assistant as _A
        await _aio.wait_for(_A.close_local_acp(), timeout=8)
    except Exception as e:
        print(f"[assistant] ACP shutdown failed: {e}")
    try:
        import farm_addons
        await _aio.wait_for(farm_addons.shutdown(), timeout=8)
    except Exception as e:
        print(f"[farm-addons] shutdown failed: {e}")
    try:
        import assistant_automation
        await _aio.wait_for(assistant_automation.stop(), timeout=8)
    except Exception as e:
        print(f"[automation] shutdown failed: {e}")
    try:
        from farm_addons import qdrant_native
        qdrant_native.stop()
    except Exception as e:  # noqa: BLE001
        print(f"[qdrant] shutdown failed: {e}")


# ---------------- client-IP view gate ----------------
# access.py decision, wired here: the app stays fully usable from every
# IP — what changes per peer is VISIBILITY of `private: true` configs.
# Raw-ASGI wrapper (not BaseHTTPMiddleware) so one pass covers http +
# websocket scopes. Starlette runs each request in its own asyncio task,
# so the contextvar the wrapper flips is scoped to that request alone —
# concurrent requests and background tasks never see each other's gate.
import access

async def _deny_feature(scope, receive, send, feature: str):
    if scope.get("type") == "websocket":
        await send({"type": "websocket.close", "code": 1008})
        return
    resp = JSONResponse(
        {"detail": f"'{feature}' is not enabled for this access key"},
        status_code=403)
    await resp(scope, receive, send)


def _with_security_headers(send):
    async def wrapped(message):
        if message.get("type") == "http.response.start":
            hdrs = list(message.get("headers") or [])
            have = {k.lower() for k, _ in hdrs}
            for k, v in access.SECURITY_HEADERS:
                if k not in have:
                    hdrs.append((k, v))
            message = {**message, "headers": hdrs}
        await send(message)
    return wrapped


async def _deny_cross_site(scope, receive, send):
    if scope.get("type") == "websocket":
        await send({"type": "websocket.close", "code": 1008})
        return
    resp = JSONResponse(
        {"detail": "cross-site request with a session cookie refused"},
        status_code=403)
    await resp(scope, receive, send)


async def _deny_admin(scope, receive, send):
    if scope.get("type") == "websocket":
        await send({"type": "websocket.close", "code": 1008})
        return
    resp = JSONResponse(
        {"detail": "this action needs an admin access key"}, status_code=403)
    await resp(scope, receive, send)


async def _deny_absent(scope, receive, send):
    if scope.get("type") == "websocket":
        await send({"type": "websocket.close", "code": 1008})
        return
    resp = JSONResponse({"detail": "not available in standalone mode"},
                        status_code=404)
    await resp(scope, receive, send)


async def _deny_foreign_host(scope, receive, send):
    if scope.get("type") == "websocket":
        await send({"type": "websocket.close", "code": 1008})
        return
    resp = JSONResponse({"detail": "host not allowed"}, status_code=403)
    await resp(scope, receive, send)


async def _deny_unauthenticated(scope, receive, send):
    """401 for HTTP, close(1008) for websockets."""
    if scope.get("type") == "websocket":
        await send({"type": "websocket.close", "code": 1008})
        return
    resp = JSONResponse(
        {"detail": "authentication required"}, status_code=401,
        headers={"WWW-Authenticate": "Bearer"})
    await resp(scope, receive, send)


class IpGateMiddleware:
    def __init__(self, asgi_app):
        self.app = asgi_app

    async def __call__(self, scope, receive, send):
        auth_hdrs = {}
        for k, v in (scope.get("headers") or []):
            name = (k.decode("latin-1") if isinstance(k, bytes) else k).lower()
            if name in ("authorization", "x-api-key", "x-farm-session",
                        "x-farm-chat", "x-farm-harness", "cookie", "origin", "host",
                        "x-forwarded-host"):
                auth_hdrs[name] = (v.decode("latin-1")
                                   if isinstance(v, bytes) else v)
        access.set_request_auth({k: v for k, v in auth_hdrs.items()
                                 if k not in ("origin", "host",
                                              "x-forwarded-host")})
        if (scope.get("type") in ("http", "websocket")
                and not standalone.host_allowed(auth_hdrs.get("host"))):
            # Standalone sidecar: a non-loopback Host means a rebinding
            # page, not a local client.
            access.reset_request_auth()
            await _deny_foreign_host(scope, receive, send)
            return
        try:
            access.set_request_peer(scope.get("client"))
        except Exception:
            pass
        authed = access.restrict_if_foreign(scope)
        try:
            # Strict auth: every /api and /ws path needs a real credential
            # (Bearer key or a session cookie that resolves to one), except a
            # small pre-login allowlist and the bootstrap window before any
            # key exists. This is the control-plane gate — visibility scoping
            # (restrict_if_foreign) is layered on top of it, not a substitute.
            if (scope.get("type") in ("http", "websocket")
                    and access.path_needs_auth(scope.get("path", ""))
                    and not authed and not access.first_run()):
                await _deny_unauthenticated(scope, receive, send)
                return
            if standalone.denied_capability(scope.get("path", "")):
                # Server-only capability: absent in standalone (404, not a
                # 403 that would advertise a feature this process lacks).
                await _deny_absent(scope, receive, send)
                return
            denied = access.feature_denial_for_path(
                scope.get("path", ""), access.current_key_record() or {},
                scope.get("method", ""))
            if denied:
                await _deny_feature(scope, receive, send, denied)
                return
            if access.admin_denial_for_path(
                    scope.get("path", ""), access.current_key_record() or {},
                    scope.get("method", "")):
                await _deny_admin(scope, receive, send)
                return
            if scope.get("type") in ("http", "websocket") and \
                    access.cross_site_cookie_request(
                        scope.get("method", ""), auth_hdrs,
                        websocket=scope.get("type") == "websocket"):
                await _deny_cross_site(scope, receive, send)
                return
            if scope.get("type") == "http":
                send = _with_security_headers(send)
            await self.app(scope, receive, send)
        finally:
            # request-local hygiene: in production each request is a
            # fresh task (contextvar dies with it), but a reset keeps
            # the gate clean even when callers drive scopes manually
            # (tests, in-process probes).
            access.set_view_allow(None)
            access.set_mcp_allow(None)
            access.set_restricted(False)
            access.reset_request_auth()

app.add_middleware(IpGateMiddleware)

# ---------------------------------------------------------------------------
# Plain-HTTP addon surface (no TLS/CA) for local/LAN MCP, Skills, Prompts and
# Agents clients. The control plane and dashboard stay on the HTTPS app.
# Same IpGateMiddleware + per-key/addon grants apply here.
from farm_addons import plain_http as _plain_cfg  # noqa: E402

plain_addons_app = FastAPI(title="Farm Addons (plain HTTP)",
                           docs_url=None, redoc_url=None, openapi_url=None)
plain_addons_app.add_middleware(IpGateMiddleware)
plain_addons_app.include_router(skills_host_router)
plain_addons_app.include_router(prompts_host_router)
plain_addons_app.include_router(agents_host_router)
for _mpath in ("/mcp", "/mcp/"):
    plain_addons_app.router.routes.append(
        _StarletteRoute(_mpath, endpoint=_farm_addons_mcp_asgi))


@plain_addons_app.get("/health")
async def _plain_health():
    return {"ok": True, "service": "farm-addons-http"}


_plain_cfg.set_app(plain_addons_app)


@app.middleware("http")
async def _no_cache_static(request: Request, call_next):
    """Keep API responses live; static assets use the cache policy from
    NoCacheStaticFiles (versioned app.js/style.css are immutable)."""
    resp = await call_next(request)
    if request.url.path.startswith("/api/"):
        # API responses are live probes (agent/engine versions, jobs,
        # stats). Firefox will otherwise heuristically cache GETs and pin
        # buttons to stale "on latest"/disabled states after a release.
        resp.headers["Cache-Control"] = "no-store, max-age=0"
    return resp


import time as _time_mod
_DAEMON_BOOT = str(int(_time_mod.time()))  # per-boot unique

def _asset_version():
    """Cache buster: file mtimes + daemon boot time. The boot component
    guarantees a fresh URL after every daemon restart, so Firefox can
    never serve a stale cached app.js against a new index.html."""
    try:
        paths = [os.path.join(ASSET_DIR, "ui", "static", f)
                 for f in ("app.js", "style.css", "board.js")]
        paths = [p for p in paths if os.path.exists(p)]
        mt = str(int(max(os.path.getmtime(p) for p in paths))) if paths else "0"
    except OSError:
        mt = "0"
    return f"{mt}-{_DAEMON_BOOT}"


_APP_READY = False
_HEALTH_LAST = None
_STARTUP_TASKS: list = []


@app.post("/client-log")
async def _client_log(request: Request):
    """Collect browser-side reconnect diagnostics (same-origin, size-capped)."""
    try:
        body = await request.body()
        if not body or len(body) > 65536:
            return {"ok": False}
        path = os.path.join(_DIAG_DIR, "client.log")
        try:
            if os.path.getsize(path) > 2_000_000:
                os.replace(path, path + ".1")
        except OSError:
            pass
        ip = ""
        try:
            ip = (request.client.host if request.client else "") or ""
        except Exception:
            pass
        with open(path, "a", encoding="utf-8") as f:
            f.write("%s ip=%s ua=%r %s\n" % (
                time.strftime("%Y-%m-%dT%H:%M:%S"), ip,
                (request.headers.get("user-agent") or "")[:120],
                body.decode("utf-8", "replace")[:60000]))
        return {"ok": True}
    except Exception:
        return {"ok": False}


@app.get("/health")
async def _app_health():
    """Unauthenticated readiness probe (used by the reconnect overlay/SW).

    ``ready`` flips true once the app can serve; heavy services start in the
    background so a restart does not hide the UI behind a long boot.
    """
    global _HEALTH_LAST
    if _HEALTH_LAST != _APP_READY:
        _rlog("[health] ready=%s" % _APP_READY)
        _HEALTH_LAST = _APP_READY
    return JSONResponse({"ok": True, "ready": bool(_APP_READY),
                         "pid": os.getpid(), "boot": _BOOT_ID},
                        status_code=200 if _APP_READY else 503)


@app.get("/sw.js")
async def _service_worker():
    """Service worker at root scope so it can cover navigation to any path."""
    path = os.path.join(ASSET_DIR, "ui", "static", "sw.js")
    try:
        with open(path, "r", encoding="utf-8") as f:
            body = f.read()
    except OSError:
        body = "/* service worker unavailable */\n"
    return Response(
        content=body, media_type="application/javascript",
        headers={"Service-Worker-Allowed": "/",
                 "Cache-Control": "no-cache, max-age=0"})


@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    # Never cache the shell page: a stale cached index.html with mismatched
    # element IDs used to silently break every button below the mismatch.
    # (app.js itself is versioned via ?v=mtime.)
    companion = (request.cookies.get("farm_companion") or "").strip() == "1"
    resp = templates.TemplateResponse(
        request, "index.html", {"asset_v": _asset_version(),
                                "assistant_enabled": features.assistant_enabled(),
                                "companion": companion,
                                # standalone sidecar loads no remote content
                                "standalone": standalone.enabled()})
    resp.headers["Cache-Control"] = "no-store, max-age=0"
    return resp


# ---------------- cluster ops ----------------

def _ensure_stdio():
    """Give a missing sys.stdout / sys.stderr a sink.

    A detached start (Restart App on Windows, pythonw, a service) can run
    with no standard streams; uvicorn's log formatter calls
    sys.stdout.isatty() and the app died with "'NoneType' object has no
    attribute 'isatty'" / "Unable to configure formatter 'default'".
    Missing streams append to the same llama-web.log the restart paths
    use, falling back to os.devnull."""
    for name in ("stdout", "stderr"):
        if getattr(sys, name) is not None:
            continue
        try:
            stream = open(os.path.join(tempfile.gettempdir(), "llama-web.log"),
                          "a", encoding="utf-8", buffering=1)
        except OSError:
            stream = open(os.devnull, "w", encoding="utf-8")
        setattr(sys, name, stream)


def _run_standalone():
    """Local Harness sidecar: one process per data dir (lock, not the :8199
    singleton probe), loopback only, plain HTTP on the profile's port."""
    from runtime_paths import data_dir as _dd
    if not standalone.acquire_lock(_dd()):
        print("[standalone] this data dir is already served — attach via "
              f"{standalone.runtime_path(_dd())}", file=sys.stderr, flush=True)
        raise SystemExit(standalone.EXIT_ALREADY_RUNNING)
    try:
        import provider_bridge
        provider_bridge.start()
    except Exception as _bridge_err:
        print("[farm] provider bridge unavailable: %s" % _bridge_err,
              file=sys.stderr, flush=True)
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=standalone.ui_port(),
                reload=False)


if __name__ == "__main__":
    _ensure_stdio()
    _run_standalone()
