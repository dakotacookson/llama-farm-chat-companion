"""Local Omni (standalone mode): LiquidAI LFM3-Omni-2B on the local engine.

One small model for local vision and audio: text, image, video and 16 kHz
audio in; text out (speech out comes with llama.cpp's /v1/realtime and
llama-tts). It runs as a loopback llama-server on the shared local engine
(local_engine: an existing llama.cpp or a hardware-matched prebuilt), so
NVIDIA/AMD/Apple/Intel acceleration needs no per-model GPU stack.

Optional and off by default. Weights: Q4_K_M (1.10 GB) + Q8_0 projector
(0.51 GB) from LiquidAI/LFM3-Omni-2B-GGUF. License: LFM Open License v1.0
(free below USD 10M annual revenue); the UI states it before install.
"""
from __future__ import annotations

import json
import os
import secrets
import socket
import subprocess
import threading
import time
import urllib.request

from . import config, local_engine

REPO = "LiquidAI/LFM3-Omni-2B-GGUF"
MODEL_FILE = "LFM3-Omni-2B-Q4_K_M.gguf"
MMPROJ_FILE = "mmproj-LFM3-Omni-2B-Q8_0.gguf"
MODEL_ID = "lfm3-omni-2b"
PROVIDER_ID = "local-omni"
SIZE_NOTE = "about 1.6 GB (Q4_K_M model + Q8_0 vision/audio projector)"
LICENSE_NOTE = ("LFM Open License v1.0: free for individuals and organizations "
                "under USD 10M annual revenue.")
_LOCK = threading.Lock()
_PROC = None
_ERR = ""


def base_dir() -> str:
    return os.path.join(config.config_dir(), "omni")


def _path(name: str) -> str:
    return os.path.join(base_dir(), name)


def _state() -> dict:
    try:
        with open(_path("state.json"), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _save_state(st: dict):
    os.makedirs(base_dir(), exist_ok=True)
    tmp = _path("state.json.tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(st, f)
    os.replace(tmp, _path("state.json"))


# ------------------------------------------------------------ settings
# Like the farm's model editor: the common llama-server options as fields,
# plus free-form flags for anything else.
# The farm's known-good starting point (tuner.safe_defaults): flash
# attention on, q8_0 KV cache, jinja chat templates. GPU layers stay with
# llama.cpp's own fit; slots stay at its default so voice, chat and memory
# extraction do not queue behind each other.
DEFAULT_CONFIG = {"ctx": 32768, "parallel": 0, "ngl": "", "flash_attn": "on",
                  "cache_k": "q8_0", "cache_v": "q8_0", "jinja": True, "flags": ""}
_KV_BYTES = {"q8_0": 1.0625, "q4_0": 0.5625, "q4_1": 0.625, "iq4_nl": 0.5625,
             "q5_0": 0.6875, "q5_1": 0.75, "f16": 2.0, "bf16": 2.0, "f32": 4.0}
_CACHE_TYPES = ("", "f32", "f16", "bf16", "q8_0", "q4_0", "q4_1", "iq4_nl", "q5_0", "q5_1")
# owned by the app: binding, auth, the model files and its name
_RESERVED = {"-m", "--model", "--mmproj", "-mm", "--host", "--port", "--api-key",
             "--api-key-file", "--alias", "-a", "-c", "--ctx-size", "-np", "--parallel",
             "-ngl", "--n-gpu-layers", "--gpu-layers", "-fa", "--flash-attn",
             "-ctk", "--cache-type-k", "-ctv", "--cache-type-v", "--jinja", "--no-jinja"}


def launch_config() -> dict:
    cfg = dict(DEFAULT_CONFIG)
    cfg.update({k: v for k, v in (_state().get("config") or {}).items() if k in DEFAULT_CONFIG})
    return cfg


def _split_flags(text: str) -> list:
    import shlex
    try:
        return shlex.split(str(text or ""), posix=(os.name != "nt"))
    except ValueError as e:
        raise ValueError(f"flags: {e}")


def _check_flags(args: list) -> None:
    for a in args:
        name = a.split("=", 1)[0]
        if name in _RESERVED:
            raise ValueError(f"{name} is set by the app or by a field above")


def set_config(patch: dict) -> dict:
    """Validate and save; restart Omni if it is running. Returns the config."""
    cfg = launch_config()
    for k, v in (patch or {}).items():
        if k not in DEFAULT_CONFIG:
            continue
        if k in ("ctx", "parallel"):
            try:
                v = int(v or 0)
            except (TypeError, ValueError):
                raise ValueError(f"{k} must be a number")
            if k == "ctx" and not (512 <= v <= 1_048_576):
                raise ValueError("context must be between 512 and 1048576")
            if k == "ctx":
                mx = model_info().get("max_ctx") or 0
                if mx and v > mx:
                    raise ValueError(f"context {v} is above what Omni was trained for ({mx})")
            if k == "parallel" and not (0 <= v <= 64):
                raise ValueError("parallel must be between 0 (auto) and 64")
        elif k == "ngl":
            v = str(v or "").strip()
            if v and v not in ("auto", "all") and not v.isdigit():
                raise ValueError("GPU layers must be a number, auto or all")
        elif k == "flash_attn":
            v = str(v or "").strip().lower()
            if v not in ("", "on", "off", "auto"):
                raise ValueError("flash attention must be on, off or auto")
        elif k in ("cache_k", "cache_v"):
            v = str(v or "").strip().lower()
            if v not in _CACHE_TYPES:
                raise ValueError(f"unsupported cache type {v}")
        elif k == "jinja":
            v = bool(v)
        elif k == "flags":
            v = str(v or "").strip()
            _check_flags(_split_flags(v))
        cfg[k] = v
    st = _state()
    st["config"] = cfg
    _save_state(st)
    if _PROC is not None and _PROC.poll() is None:
        stop()
        start()
    return cfg


_INFO = {}


def model_info() -> dict:
    """From the GGUF header (like the farm's placement estimate): trained
    context, weight bytes and KV bytes per token at 1 byte/elem."""
    if _INFO.get("ok"):
        return _INFO
    try:
        import gguf_inspect
        path = _path(MODEL_FILE)
        meta = gguf_inspect.metadata(path)
        max_ctx = 0
        heads = klen = vlen = 0
        per_layer = None  # hybrid models (LFM): KV heads per layer, 0 = no attention
        for k, v in meta.items():
            kl = str(k).lower()
            if kl.endswith(("context_length", "n_ctx_train")) and isinstance(v, int) and v > 0:
                max_ctx = v if not max_ctx else min(max_ctx, v)
            if kl.endswith("attention.head_count_kv"):
                if isinstance(v, int):
                    heads = v
                elif isinstance(v, (list, tuple)):
                    per_layer = [int(x) for x in v if isinstance(x, int)]
            if kl.endswith("attention.key_length") and isinstance(v, int):
                klen = v
            if kl.endswith("attention.value_length") and isinstance(v, int):
                vlen = v
        try:
            n_full, _, _ = gguf_inspect.block_attention_kinds(path)
        except Exception:  # noqa: BLE001
            n_full = next((v for k, v in meta.items()
                           if str(k).endswith(".block_count") and isinstance(v, int)), 32)
        if not (klen and vlen):
            klen, vlen = 128, 128
        if per_layer:
            kv_elems = sum(per_layer) * (klen + vlen)
        else:
            kv_elems = n_full * (heads or 8) * (klen + vlen)
        weights = gguf_inspect.weight_bytes(path)
        mmproj = os.path.getsize(_path(MMPROJ_FILE)) if os.path.isfile(_path(MMPROJ_FILE)) else 0
        _INFO.update(ok=True, max_ctx=max_ctx, weights=int(weights) + int(mmproj),
                     kv_elems_per_token=int(kv_elems),
                     kv_bytes=_KV_BYTES)
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": str(e)}
    return _INFO


def estimate(cfg: dict) -> dict:
    """GB needed at this context: weights + K and V caches."""
    info = model_info()
    if not info.get("ok"):
        return {}
    half = info["kv_elems_per_token"] / 2
    bk = _KV_BYTES.get(cfg.get("cache_k") or "f16", 2.0)
    bv = _KV_BYTES.get(cfg.get("cache_v") or "f16", 2.0)
    kv = int(cfg.get("ctx") or 0) * half * (bk + bv)
    gb = 1024 ** 3
    return {"weights_gb": round(info["weights"] / gb, 2), "kv_gb": round(kv / gb, 2),
            "total_gb": round((info["weights"] + kv) / gb, 2), "max_ctx": info["max_ctx"]}


def _config_args(cfg: dict) -> list:
    out = ["-c", str(int(cfg.get("ctx") or 32768))]
    if int(cfg.get("parallel") or 0) > 0:
        out += ["-np", str(int(cfg["parallel"]))]
    if cfg.get("ngl"):
        out += ["-ngl", str(cfg["ngl"])]
    if cfg.get("flash_attn"):
        out += ["-fa", str(cfg["flash_attn"])]
    if cfg.get("cache_k"):
        out += ["-ctk", str(cfg["cache_k"])]
    if cfg.get("cache_v"):
        out += ["-ctv", str(cfg["cache_v"])]
    out.append("--jinja" if cfg.get("jinja", True) else "--no-jinja")
    extra = _split_flags(cfg.get("flags") or "")
    _check_flags(extra)
    return out + extra


def installed() -> bool:
    return all(os.path.isfile(_path(n)) for n in (MODEL_FILE, MMPROJ_FILE))


def _free_port(prefer: int = 0) -> int:
    for port in ([prefer] if prefer else []) + [0]:
        with socket.socket() as s:
            # keep the saved port across restarts: a just-closed server leaves
            # it in TIME_WAIT, which blocks a plain bind on POSIX (llama-server
            # itself binds with SO_REUSEADDR). Windows does not need this.
            if os.name != "nt":
                s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                s.bind(("127.0.0.1", port))
                return s.getsockname()[1]
            except OSError:
                continue
    raise RuntimeError("no free loopback port")


def _healthy(port: int, key: str, timeout=2.0) -> bool:
    req = urllib.request.Request(f"http://127.0.0.1:{port}/health",
                                 headers={"Authorization": f"Bearer {key}"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status == 200
    except Exception:  # noqa: BLE001
        return False


def running() -> bool:
    st = _state()
    return bool(_PROC is not None and _PROC.poll() is None
                and _healthy(st.get("port", 0), st.get("key", "")))


def base_url() -> str:
    st = _state()
    return f"http://127.0.0.1:{st['port']}/v1" if st.get("port") else ""


def machine_name() -> str:
    try:
        import local_node
        name = local_node.local_hostname()
    except Exception:  # noqa: BLE001
        name = ""
    return (name or socket.gethostname() or "this computer").split(".")[0]


def provider() -> dict:
    """The chat provider entry for the assistant store (OpenAI-compatible)."""
    st = _state()
    # named after the machine: providers sync to the farm account, and a
    # loopback URL only works on the computer that runs the server
    return {"id": PROVIDER_ID, "name": f"Local · {machine_name()}",
            "base_url": base_url(), "api_key": st.get("key", ""),
            "models": [MODEL_ID], "vision_models": [MODEL_ID],
            "model_contexts": {MODEL_ID: int(launch_config()["ctx"])}, "kind": "openai",
            "context": int(launch_config()["ctx"])}


def status() -> dict:
    eng = local_engine.status()
    return {"installed": installed(), "running": running(),
            "enabled": bool(_state().get("enabled")), "model": MODEL_ID,
            "base_url": base_url(), "machine": machine_name(),
            "engine": eng, "size": SIZE_NOTE,
            "license": LICENSE_NOTE, "error": _ERR}


def start(timeout: float = 180.0) -> dict:
    """Start (or adopt) the loopback llama-server for Omni."""
    global _PROC, _ERR
    with _LOCK:
        if not installed():
            return {"ok": False, "error": "Local Omni is not installed"}
        st = _state()
        if _PROC is not None and _PROC.poll() is None and \
                _healthy(st.get("port", 0), st.get("key", "")):
            return {"ok": True, "already": True}
        exe = local_engine.exe()
        if not exe:
            _ERR = f"needs llama.cpp b{local_engine.MIN_BUILD}+ (install the local engine)"
            return {"ok": False, "error": _ERR}
        st["key"] = st.get("key") or secrets.token_urlsafe(24)
        st["port"] = _free_port(int(st.get("port") or 0))
        st["enabled"] = True
        _save_state(st)
        cmd = [exe, "-m", _path(MODEL_FILE), "--mmproj", _path(MMPROJ_FILE),
               "--host", "127.0.0.1", "--port", str(st["port"]),
               "--api-key", st["key"], "--alias", MODEL_ID,
               "--reasoning", "off", "--no-webui"] + _config_args(launch_config())
        log = open(_path("server.log"), "ab")
        _PROC = subprocess.Popen(cmd, stdout=log, stderr=subprocess.STDOUT,
                                 stdin=subprocess.DEVNULL, cwd=os.path.dirname(exe),
                                 **local_engine._hidden())
        log.close()
        deadline = time.time() + timeout
        while time.time() < deadline:
            if _PROC.poll() is not None:
                _ERR = f"llama-server exited ({_PROC.returncode}); see {_path('server.log')}"
                return {"ok": False, "error": _ERR}
            if _healthy(st["port"], st["key"]):
                _ERR = ""
                return {"ok": True, "port": st["port"]}
            time.sleep(0.5)
        stop()
        _ERR = f"llama-server did not become ready in {int(timeout)}s"
        return {"ok": False, "error": _ERR}


def stop(disable: bool = False):
    global _PROC
    p, _PROC = _PROC, None
    if p is not None and p.poll() is None:
        p.terminate()
        try:
            p.wait(timeout=10)
        except Exception:  # noqa: BLE001
            p.kill()
    if disable:
        st = _state()
        st["enabled"] = False
        _save_state(st)


def autostart():
    """Sidecar startup: bring Omni back if the user had it on."""
    if installed() and _state().get("enabled"):
        threading.Thread(target=start, name="local-omni", daemon=True).start()


def install_events():
    """NDJSON-ready progress: engine (if needed), weights, then start."""
    global _ERR
    os.makedirs(base_dir(), exist_ok=True)
    try:
        if not local_engine.exe():
            yield {"event": "log", "message": "Setting up the local engine (llama.cpp) first…"}
            last = {}
            for ev in local_engine.install_events():
                last = ev
                if ev.get("event") != "done":
                    yield ev
            if not last.get("ok"):
                raise RuntimeError(last.get("error") or "local engine install failed")
        else:
            f = local_engine.find()
            yield {"event": "log", "message": f"Using llama.cpp b{f['build']} ({f['source']}): {f['exe']}"}
        for name in (MODEL_FILE, MMPROJ_FILE):
            if os.path.isfile(_path(name)):
                yield {"event": "log", "message": f"{name} already downloaded"}
                continue
            yield {"event": "log", "message": f"Downloading {name}…"}
            url = f"https://huggingface.co/{REPO}/resolve/main/{name}"
            yield from local_engine._download(url, _path(name))
        yield {"event": "log", "message": "Starting Local Omni…"}
        r = start()
        if not r.get("ok"):
            raise RuntimeError(r.get("error") or "start failed")
        _ERR = ""
        yield {"event": "log", "message": f"Local Omni is running at {base_url()}"}
        yield {"event": "done", "ok": True, "status": status()}
    except Exception as e:  # noqa: BLE001
        _ERR = str(e)
        yield {"event": "log", "message": f"Install failed: {e}"}
        yield {"event": "done", "ok": False, "error": _ERR, "status": status()}
