"""Native Qdrant for the local Harness: the release binary, no Docker.

The binary lives in the app-owned runtime folder (``runtime_setup.runtime_dir()``)
and runs as a child of the sidecar on 127.0.0.1 with its own API key. Storage
is the same directory the Docker container would bind-mount, so switching
between the two keeps collections.
"""
from __future__ import annotations

import os
import platform
import subprocess
import threading
import time

_LOCK = threading.Lock()
_PROC = None
_ERR = ""
_EXE = "qdrant.exe" if os.name == "nt" else "qdrant"
RELEASE = "https://github.com/qdrant/qdrant/releases/latest/download/"


def base_dir() -> str:
    import runtime_setup
    return os.path.join(runtime_setup.runtime_dir(), "qdrant")


def exe() -> str:
    p = os.path.join(base_dir(), _EXE)
    return p if os.path.isfile(p) else ""


def installed() -> bool:
    return bool(exe())


def asset_name() -> str:
    """Release asset for this OS/CPU ('' when Qdrant ships none)."""
    m = platform.machine().lower()
    arm = m in ("arm64", "aarch64")
    if os.name == "nt":
        return "" if arm else "qdrant-x86_64-pc-windows-msvc.zip"
    if platform.system() == "Darwin":
        return f"qdrant-{'aarch64' if arm else 'x86_64'}-apple-darwin.tar.gz"
    # musl builds are static: they run on any glibc version
    return f"qdrant-{'aarch64' if arm else 'x86_64'}-unknown-linux-musl.tar.gz"


def running() -> bool:
    return _PROC is not None and _PROC.poll() is None


def _hidden():
    try:
        from subprocess_hidden import hidden_kwargs
        return hidden_kwargs()
    except Exception:  # noqa: BLE001
        return {}


def start() -> dict:
    """Start the native server (idempotent). Port conflicts are reported,
    never worked around."""
    global _PROC, _ERR
    from farm_addons import qdrant
    with _LOCK:
        if running():
            return {"ok": True, "already": True}
        b = exe()
        if not b:
            return {"ok": False, "error": "Qdrant is not installed"}
        s = qdrant.settings()
        code = qdrant._probe(s["url"], s.get("api_key") or "")
        if code == 200:
            return {"ok": True, "already": True, "external": True}
        if code in (401, 403):
            _ERR = (f"Another Qdrant is using port {s['http_port']} with a different "
                    "key (an old Docker container?). Stop it, then restart Llama Harness.")
            return {"ok": False, "error": _ERR, "port_conflict": True}
        import port_check
        msg = port_check.check("qdrant", "Qdrant (memory store)",
                               s["http_port"], s["grpc_port"])
        if msg:
            _ERR = msg
            return {"ok": False, "error": msg, "port_conflict": True}
        key = s.get("api_key") or qdrant.ensure_api_key()
        storage = s["storage_dir"]
        os.makedirs(storage, exist_ok=True)
        snaps = os.path.join(os.path.dirname(storage), "snapshots")
        os.makedirs(snaps, exist_ok=True)
        env = dict(os.environ)
        env.update({
            "QDRANT__SERVICE__HOST": "127.0.0.1",
            "QDRANT__SERVICE__HTTP_PORT": str(s["http_port"]),
            "QDRANT__SERVICE__GRPC_PORT": str(s["grpc_port"]),
            "QDRANT__SERVICE__API_KEY": key,
            "QDRANT__STORAGE__STORAGE_PATH": storage,
            "QDRANT__STORAGE__SNAPSHOTS_PATH": snaps,
            "QDRANT__TELEMETRY_DISABLED": "true",
        })
        log = open(os.path.join(base_dir(), "qdrant.log"), "ab")
        try:
            _PROC = subprocess.Popen([b], cwd=base_dir(), env=env, stdout=log,
                                     stderr=subprocess.STDOUT,
                                     stdin=subprocess.DEVNULL, **_hidden())
        except OSError as e:
            _ERR = f"could not start Qdrant: {e}"
            return {"ok": False, "error": _ERR}
        finally:
            log.close()
    for _ in range(60):
        if not running():
            _ERR = "Qdrant exited at startup (see qdrant.log in the runtime folder)"
            return {"ok": False, "error": _ERR}
        if qdrant._probe(s["url"], key) in (200, 401, 403):
            _ERR = ""
            return {"ok": True, "started": True}
        time.sleep(0.5)
    _ERR = "Qdrant did not answer within 30s"
    return {"ok": False, "error": _ERR}


def stop() -> dict:
    global _PROC
    with _LOCK:
        p, _PROC = _PROC, None
    if p is not None and p.poll() is None:
        p.terminate()
        try:
            p.wait(timeout=10)
        except subprocess.TimeoutExpired:
            p.kill()
    return {"ok": True}


def logs(tail: int = 200) -> str:
    try:
        with open(os.path.join(base_dir(), "qdrant.log"), "rb") as f:
            lines = f.read().decode("utf-8", "replace").splitlines()
        return "\n".join(lines[-int(tail):])
    except OSError:
        return ""


def state() -> dict:
    return {"installed": installed(), "running": running(), "binary": exe(),
            "error": _ERR}
