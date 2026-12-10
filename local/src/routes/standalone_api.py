"""Standalone-only API behind Harness Settings → Local (phase 6).

Overview, diagnostics with actionable fixes, and local data backups. Every
route is absent (404) on a farm.
"""
from __future__ import annotations

import asyncio
import os
import shutil
import time

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from pydantic import BaseModel

import standalone
import standalone_backup


def _require_standalone():
    if not standalone.enabled():
        raise HTTPException(404, "not found")


router = APIRouter(prefix="/api/standalone",
                   dependencies=[Depends(_require_standalone)])


def _A():
    from routes import assistant
    return assistant


def _ident(request: Request):
    A = _A()
    return A._owner(request), A._store_key(request)


def _data_dir() -> str:
    return os.environ.get("LLAMA_FARM_DATA_DIR") or ""


def _counts() -> dict:
    out = {}
    try:
        from farm_addons import skills
        out["skills"] = len(skills.list_skills())
    except Exception:  # noqa: BLE001
        out["skills"] = 0
    try:
        from farm_addons.manager import manager
        out["mcp"] = len(manager.connections_allowed())
    except Exception:  # noqa: BLE001
        out["mcp"] = 0
    try:
        from farm_addons import prompts
        out["prompts"] = len(prompts.list_prompts())
    except Exception:  # noqa: BLE001
        out["prompts"] = 0
    try:
        from farm_addons import plugins_store
        out["plugins"] = len(plugins_store.list_plugins())
    except Exception:  # noqa: BLE001
        out["plugins"] = 0
    return out


def _permissions(owner: str, key: str) -> dict:
    A = _A()
    try:
        s = A._load_settings(owner, key)
    except Exception:  # noqa: BLE001
        s = {}
    try:
        rules = len(A._load_permissions(owner, key))
    except Exception:  # noqa: BLE001
        rules = 0
    return {"bypass": bool(s.get("bypass_permissions")),
            "terminal": bool(s.get("terminal_enabled") or s.get("terminal")),
            "rules": rules}


@router.get("/overview")
async def overview(request: Request):
    owner, key = _ident(request)
    A = _A()
    providers = A._public_providers(owner, key)
    ctx = await A.assistant_config(request)
    return {
        "profile": standalone.profile_info(),
        "url": standalone.base_url(),
        "data_dir": _data_dir(),
        "version": standalone._version(),
        "providers": [{"id": p.get("id"), "name": p.get("name"),
                       "models": len(p.get("models") or [])}
                      for p in providers],
        "chat_models": len(ctx.get("chat") or []),
        "embedding_models": ctx.get("embedding") or [],
        "memory": {"qdrant": bool(ctx.get("memory_available")),
                   "reason": ctx.get("memory_reason") or ""},
        "addons": await run_in_threadpool(_counts),
        "permissions": _permissions(owner, key),
        "backups": len(standalone_backup.list_backups()),
        "restore_pending": standalone_backup.pending(),
        "last_restore": standalone.LAST_RESTORE,
        "catalogs": _catalog_summary(),
        "memory_index": await run_in_threadpool(_memory_index),
    }


def _memory_index() -> dict:
    import memory_reindex
    st = memory_reindex.status()
    st["vault"] = standalone.notes_vault(create=True)
    return st


@router.get("/memory/index")
async def memory_index(request: Request):
    _ident(request)
    return await run_in_threadpool(_memory_index)


@router.post("/memory/reindex")
async def memory_reindex_now(request: Request):
    """Re-embed documents and the brain index now."""
    import memory_reindex
    _ident(request)
    with memory_reindex._COND:
        owner, key = standalone.local_owner()
        memory_reindex._PENDING[owner] = (owner, key)
    out = await run_in_threadpool(memory_reindex.run_once)
    return {"result": out, "status": await run_in_threadpool(_memory_index)}


def _catalog_summary() -> dict:
    import catalog_cache
    st = catalog_cache.status()
    good = [c for c in st if c["ok"] or c["bundled"]]
    bad = [c["name"] for c in st if c["status"] == "tampered"]
    return {"ok": not bad and bool(good), "items": st,
            "status": "tampered" if bad else ("verified" if good else "not cached"),
            "summary": f"{len(good)}/{len(st)} available offline"
                       + (f" · {', '.join(bad)} failed verification" if bad else "")}


@router.get("/catalogs")
async def catalogs():
    return await run_in_threadpool(_catalog_summary)


@router.post("/catalogs/{name}/rollback")
async def catalog_rollback(name: str):
    import catalog_cache
    if name not in catalog_cache.NAMES:
        raise HTTPException(404, "no such catalog")
    try:
        out = catalog_cache.rollback(name)
    except ValueError as e:
        raise HTTPException(409, str(e))
    _drop_memory_caches(name)
    return out


def _drop_memory_caches(name: str) -> None:
    """In-process caches would keep serving the rolled-back generation."""
    try:
        if name == "plugins":
            from farm_addons import plugins_catalog
            plugins_catalog._CACHE.update({"ts": 0.0, "items": None})
        elif name == "mcp-registry":
            from routes import addons_mcp
            addons_mcp._CATALOG_CACHE.update({"key": None, "ts": 0, "data": None})
        elif name == "skills":
            from farm_addons import skills
            skills._CATALOG.update({"ts": 0.0, "items": None, "offset": 0,
                                    "complete": False})
    except Exception:  # noqa: BLE001
        pass


def _check(cid, label, status, detail="", fix=""):
    return {"id": cid, "label": label, "status": status,
            "detail": detail, "fix": fix}


async def _provider_check(client, p) -> dict:
    A = _A()
    urls = A._openai_models_urls(p.get("base_url") or "")
    headers = {"accept": "application/json"}
    if p.get("api_key"):
        headers["authorization"] = "Bearer " + p["api_key"]
    label = f"Provider {p.get('name') or p.get('id')}"
    last = "no models URL"
    for url in urls:
        try:
            r = await client.get(url, headers=headers)
        except Exception as e:  # noqa: BLE001
            last = f"{type(e).__name__}: {e}"[:200]
            continue
        if r.status_code == 200:
            return _check("provider:" + str(p.get("id")), label, "ok",
                          f"reachable at {p.get('base_url')}")
        last = f"HTTP {r.status_code}"
        if r.status_code in (401, 403):
            return _check("provider:" + str(p.get("id")), label, "fail",
                          f"{p.get('base_url')} rejected the key ({last})",
                          "Enter a valid API key in Harness Settings → Providers.")
    return _check("provider:" + str(p.get("id")), label, "fail",
                  f"{p.get('base_url')}: {last}",
                  "Start the server or fix the base URL in Harness Settings → "
                  "Providers.")


def _local_checks(owner: str) -> list:
    out = []
    root = _data_dir()
    writable = bool(root) and os.access(root, os.W_OK)
    out.append(_check("data_dir", "Profile folder", "ok" if writable else "fail",
                      root, "" if writable else
                      "Make the profile folder writable or set LLAMA_FARM_DATA_DIR."))
    try:
        free = shutil.disk_usage(root).free
        gb = free / 1e9
        out.append(_check("disk", "Free disk space", "ok" if gb >= 1 else "warn",
                          f"{gb:.1f} GB free", "" if gb >= 1 else
                          "Free some space; memory and backups need room."))
    except OSError:
        pass
    try:
        from farm_addons import memory_brain
        st = memory_brain.stats(owner)
        out.append(_check("brain", "File memory (always on)", "ok",
                          f"{st.get('records', st.get('total', 0))} records"))
    except Exception as e:  # noqa: BLE001
        out.append(_check("brain", "File memory (always on)", "fail", str(e)[:200]))
    try:
        from farm_addons import local_embed
        le = local_embed.status()
        out.append(_check("local_embed", "On-device embeddings",
                          "ok" if le["available"] else "warn",
                          le["model"] if le["available"] else "not downloaded",
                          "" if le["available"] else
                          "Optional: Harness Settings → Memory → Download local "
                          "embedding model, for document memory without a provider."))
    except Exception:  # noqa: BLE001
        pass
    try:
        from farm_addons import rerank
        mode = "onnx" if rerank.available() else "lexical"
        out.append(_check("rerank", "Recall reranker", "ok",
                          "ONNX model" if mode == "onnx" else "lexical fallback"))
    except Exception:  # noqa: BLE001
        pass
    try:
        from farm_addons import qdrant
        st = qdrant.status()
        dock = (st.get("docker") or {}).get("available")
        c = st.get("container") or {}
        if c.get("running"):
            out.append(_check("qdrant", "Vector memory (Qdrant)", "ok",
                              f"{c.get('name')} on {st.get('url')}"))
        elif (st.get("native") or {}).get("error"):
            out.append(_check("qdrant", "Vector memory (Qdrant)", "fail",
                              st["native"]["error"]))
        else:
            out.append(_check(
                "qdrant", "Vector memory (Qdrant)", "warn",
                ("Docker not found" if not dock else
                 f"{c.get('name')} is {'stopped' if c.get('exists') else 'not installed'}"),
                "Optional. File memory works without it; document collections "
                "need it. Install from Harness Settings → Local (uses Docker)."))
    except Exception:  # noqa: BLE001
        pass
    return out


@router.get("/diagnostics")
async def diagnostics(request: Request):
    owner, key = _ident(request)
    A = _A()
    checks = [_check("sidecar", "Local Harness", "ok",
                     f"{standalone._version() or 'dev'} at {standalone.base_url()}")]
    import port_check
    for c in port_check.conflicts():
        checks.append(_check("port_" + c["service"], f"Port for {c['label']}",
                             "fail", f"port {', '.join(map(str, c['ports']))} in use",
                             c["message"]))
    providers = A._load_providers(owner, key)
    if not providers:
        checks.append(_check("providers", "Model provider", "fail",
                             "none configured",
                             "Add an OpenAI-compatible provider in Harness "
                             "Settings → Providers."))
    else:
        async with httpx.AsyncClient(timeout=httpx.Timeout(5.0)) as client:
            checks += await asyncio.gather(
                *[_provider_check(client, p) for p in providers])
    checks += await run_in_threadpool(_local_checks, owner)
    try:
        import secrets_vault
        secrets_vault._get_fernet()
        where = secrets_vault.VAULT_KEY_STORE or "file"
        checks.append(_check(
            "vault", "Secret storage", "ok" if "keychain" in where or
            where in ("secret-service", "dpapi-file") else "warn",
            {"macos-keychain": "macOS Keychain", "secret-service": "system keyring",
             "dpapi-file": "Windows data protection"}.get(where, "key file (0600)"),
            "" if "keychain" in where or where in ("secret-service", "dpapi-file")
            else "No system keyring found; saved keys are encrypted with a key "
                 "file only you can read. Install a keyring (e.g. gnome-keyring) "
                 "to use it."))
    except Exception:  # noqa: BLE001
        pass
    worst = ("fail" if any(c["status"] == "fail" for c in checks) else
             "warn" if any(c["status"] == "warn" for c in checks) else "ok")
    return {"status": worst, "checks": checks, "generated": int(time.time())}


_REDACT = [
    (r"(?i)(bearer\s+)[A-Za-z0-9._~+/=-]{8,}", r"\1[redacted]"),
    (r"\b(sk|lf|local|farm)-[A-Za-z0-9_-]{12,}", r"\1-[redacted]"),
    (r"(?i)(\"?(?:api_key|key|token|password|secret)\"?\s*[:=]\s*\"?)[^\s\",]{6,}",
     r"\1[redacted]"),
]


def redact(text: str) -> str:
    import re
    for pat, rep in _REDACT:
        text = re.sub(pat, rep, text)
    for secret in (standalone.launch_token(), standalone.profile_key()):
        if secret:
            text = text.replace(secret, "[redacted]")
    return text


@router.get("/diagnostics/bundle")
async def diagnostics_bundle(request: Request):
    """A zip to attach to a bug report: diagnostics, versions, redacted log
    tail. No profile data, no secrets."""
    import io
    import json
    import platform
    import zipfile
    from fastapi.responses import Response
    diag = await diagnostics(request)
    ov = await overview(request)
    ov.pop("data_dir", None)
    info = {"version": standalone._version(), "python": platform.python_version(),
            "os": platform.platform(), "device": standalone.profile_info().get("device"),
            "generated": int(time.time())}
    log = ""
    try:
        with open(os.path.join(_data_dir(), "sidecar.log"), encoding="utf-8",
                  errors="replace") as f:
            log = f.read()[-200_000:]
    except OSError:
        pass
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("info.json", json.dumps(info, indent=1))
        z.writestr("diagnostics.json", redact(json.dumps(diag, indent=1)))
        z.writestr("overview.json", redact(json.dumps(ov, indent=1, default=str)))
        z.writestr("sidecar.log", redact(log))
    name = f"local-harness-diagnostics-{time.strftime('%Y%m%d-%H%M%S')}.zip"
    return Response(buf.getvalue(), media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/backups")
async def list_backups():
    return {"backups": standalone_backup.list_backups(),
            "restore_pending": standalone_backup.pending()}


@router.post("/backups")
async def create_backup():
    try:
        return await run_in_threadpool(standalone_backup.create)
    except OSError as e:
        raise HTTPException(500, f"backup failed: {e}")


@router.get("/backups/{name}")
async def download_backup(name: str):
    try:
        p = standalone_backup.path_of(name)
    except (ValueError, FileNotFoundError):
        raise HTTPException(404, "no such backup")
    return FileResponse(p, media_type="application/zip", filename=name)


@router.delete("/backups/{name}")
async def delete_backup(name: str):
    try:
        standalone_backup.delete(name)
    except (ValueError, FileNotFoundError):
        raise HTTPException(404, "no such backup")
    return {"ok": True}


@router.post("/backups/{name}/restore")
async def restore_backup(name: str):
    try:
        return standalone_backup.stage_restore(name)
    except FileNotFoundError:
        raise HTTPException(404, "no such backup")
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.delete("/restore")
async def cancel_restore():
    standalone_backup.cancel_restore()
    return {"ok": True}


# ------------------------------------------------------------------ sync

@router.get("/laya")
async def laya_status():
    from farm_addons import local_laya
    return await run_in_threadpool(local_laya.status)


@router.post("/laya/install")
async def laya_install():
    from farm_addons import local_laya
    return await run_in_threadpool(local_laya.install)


@router.get("/laya/install/stream")
async def laya_install_stream():
    import json
    from fastapi.responses import StreamingResponse
    from farm_addons import local_laya

    def generate():
        for item in local_laya.install_events():
            yield json.dumps(item) + "\n"

    return StreamingResponse(generate(), media_type="application/x-ndjson")


# ------------------------------------------------- local engine + Omni

def _ndjson(events):
    import json
    from fastapi.responses import StreamingResponse

    def generate():
        for item in events:
            yield json.dumps(item) + "\n"
    return StreamingResponse(generate(), media_type="application/x-ndjson")


@router.get("/engine")
async def engine_status():
    from farm_addons import local_engine
    st = await run_in_threadpool(local_engine.status)
    st["hardware"] = await run_in_threadpool(local_engine.hardware)
    return st


class _BinaryIn(BaseModel):
    path: str = ""


@router.post("/engine/binary")
async def engine_choose_binary(k: _BinaryIn):
    """Use the llama-server the user picked (validated before it is saved)."""
    from farm_addons import local_engine
    return await run_in_threadpool(local_engine.set_binary, k.path)


@router.delete("/engine/binary")
async def engine_clear_binary():
    from farm_addons import local_engine
    return await run_in_threadpool(local_engine.clear_binary)


@router.get("/engine/install/stream")
async def engine_install_stream(force: bool = False):
    from farm_addons import local_engine
    return _ndjson(local_engine.install_events(force=force))


def _sync_omni_provider(owner: str, key: str, on: bool) -> None:
    """Keep the Local Omni entry in the saved providers in step with the
    server: present (current port/key) while it runs, absent when off."""
    from farm_addons import local_omni
    A = _A()
    rows = [p for p in A._load_providers(owner, key)
            if p.get("id") != local_omni.PROVIDER_ID]
    if on and local_omni.base_url():
        rows.insert(0, local_omni.provider())
    A._save_providers(owner, key, rows)


@router.get("/omni")
async def omni_status(request: Request):
    from farm_addons import local_omni
    st = await run_in_threadpool(local_omni.status)
    if st["installed"] and st["running"]:
        owner, key = _ident(request)
        saved = {p.get("id"): p for p in _A()._load_providers(owner, key)}
        if (saved.get(local_omni.PROVIDER_ID) or {}).get("base_url") != st["base_url"]:
            await run_in_threadpool(_sync_omni_provider, owner, key, True)
    return st


@router.get("/omni/install/stream")
async def omni_install_stream(request: Request):
    from farm_addons import local_omni
    owner, key = _ident(request)

    def events():
        for ev in local_omni.install_events():
            if ev.get("event") == "done" and ev.get("ok"):
                _sync_omni_provider(owner, key, True)
            yield ev
    return _ndjson(events())


@router.post("/omni/start")
async def omni_start(request: Request):
    from farm_addons import local_omni
    r = await run_in_threadpool(local_omni.start)
    if r.get("ok"):
        owner, key = _ident(request)
        await run_in_threadpool(_sync_omni_provider, owner, key, True)
    return r


@router.get("/omni/config")
async def omni_config():
    from farm_addons import local_omni
    cfg = local_omni.launch_config()
    info = local_omni.model_info()
    return {"config": cfg, "defaults": local_omni.DEFAULT_CONFIG,
            "cache_types": [t for t in local_omni._CACHE_TYPES if t],
            "estimate": local_omni.estimate(cfg),
            "model": {k: info.get(k) for k in ("max_ctx", "weights", "kv_elems_per_token", "kv_bytes")}
            if info.get("ok") else {}}


class OmniConfigIn(BaseModel):
    ctx: int | None = None
    parallel: int | None = None
    ngl: str | None = None
    flash_attn: str | None = None
    cache_k: str | None = None
    cache_v: str | None = None
    jinja: bool | None = None
    flags: str | None = None


@router.post("/omni/config")
async def omni_set_config(k: OmniConfigIn, request: Request):
    """Save Omni's llama-server settings and restart it if running."""
    from farm_addons import local_omni
    patch = {f: v for f, v in k.model_dump().items() if v is not None}
    try:
        cfg = await run_in_threadpool(local_omni.set_config, patch)
    except ValueError as e:
        raise HTTPException(400, str(e))
    owner, key = _ident(request)
    if local_omni.status().get("running"):
        await run_in_threadpool(_sync_omni_provider, owner, key, True)
    return {"ok": True, "config": cfg, "status": local_omni.status()}


@router.post("/omni/stop")
async def omni_stop(request: Request):
    from farm_addons import local_omni
    await run_in_threadpool(local_omni.stop, True)
    owner, key = _ident(request)
    await run_in_threadpool(_sync_omni_provider, owner, key, False)
    return {"ok": True}


# ------------------------------------------------- first-run runtime setup

@router.get("/setup")
async def setup_overview():
    import runtime_setup
    return await run_in_threadpool(runtime_setup.overview)


@router.get("/setup/install/stream")
async def setup_install_stream(request: Request, ids: str = ""):
    """Install the listed components (comma-separated ids) as NDJSON events.
    Whatever got installed becomes the default where nothing is chosen yet,
    so a component added later (e.g. Laya from Local) shows up selected."""
    import runtime_setup
    want = [x.strip() for x in ids.split(",") if x.strip()]
    unknown = [x for x in want if x not in runtime_setup._BY_ID]
    if unknown:
        raise HTTPException(400, f"unknown component(s): {', '.join(unknown)}")
    owner, key = _ident(request)

    def events():
        yield from runtime_setup.install_events(want)
        try:
            yield {"type": "defaults", "applied": _apply_defaults(owner, key)}
        except Exception as e:  # noqa: BLE001
            yield {"type": "defaults", "error": str(e)}
    return _ndjson(events())


def _unset(cur: dict, k: str, v) -> bool:
    # a bool the user switched off stays off; an empty string means "not chosen"
    if k not in cur or cur.get(k) is None:
        return True
    return not isinstance(v, bool) and cur.get(k) == ""


def _apply_defaults(owner: str, key: str) -> dict:
    import runtime_setup
    A = _A()
    want = runtime_setup.default_settings()
    cur = A._load_settings(owner, key)
    patch = {k: v for k, v in want.items() if _unset(cur, k, v)}
    if patch:
        A._save_settings(owner, dict(cur, **patch), key)
    if patch.get("chat_model"):
        from farm_addons import local_omni
        if local_omni.start().get("ok"):
            _sync_omni_provider(owner, key, True)
    return patch


@router.post("/setup/defaults")
async def setup_defaults(request: Request):
    """Point the Harness at what was installed: Omni for chat/vision/audio,
    the local embedder, Laya, the reranker, the Docker sandbox. Only fields
    the user has not set yet are filled."""
    import runtime_setup
    owner, key = _ident(request)
    patch = await run_in_threadpool(_apply_defaults, owner, key)
    runtime_setup.mark_defaults_applied()
    return {"ok": True, "applied": patch}


@router.post("/shutdown")
async def shutdown():
    """Quit from the desktop app: stop Omni, Qdrant and this app's Docker
    containers, then exit. (A forced kill on Windows skips the shutdown
    handlers, which would leave them running.)"""
    import runtime_setup
    import standalone as _sa
    stopped = await run_in_threadpool(runtime_setup.stop_owned_services)
    _sa.on_shutdown()

    def _exit():
        os._exit(0)
    asyncio.get_running_loop().call_later(0.3, _exit)
    return {"ok": True, "stopped": stopped}

