"""Default-port conflicts, reported to the user instead of failing silently.

The Harness keeps its default ports (provider bridge, Qdrant, Open Terminal).
Before a service starts, its port is checked; if another program holds it the
service does not start and a plain message says which port, for what, and how
to fix it. Settings > Local > Diagnostics lists every current conflict.
"""
from __future__ import annotations

import socket
import threading
import time

_LOCK = threading.Lock()
_CONFLICTS: dict[str, dict] = {}   # service id -> {port, label, message, at}


def in_use(port: int, host: str = "127.0.0.1") -> bool:
    """True when something already listens on host:port (we cannot bind)."""
    try:
        port = int(port)
    except (TypeError, ValueError):
        return False
    if not 0 < port < 65536:
        return False
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        # no SO_REUSEADDR: a live listener must make this fail on every OS
        s.bind((host, port))
        return False
    except OSError:
        return True
    finally:
        s.close()


def message(label: str, port: int) -> str:
    return (f"Port {port}, needed by {label}, is already in use by another "
            f"program. Close that program (or stop whatever uses port {port}) "
            f"and try again.")


def check(service: str, label: str, *ports: int) -> str:
    """'' when every port is free (and clears an old conflict), else the
    user-facing message (also recorded for Diagnostics)."""
    busy = [int(p) for p in ports if p and in_use(p)]
    with _LOCK:
        if not busy:
            _CONFLICTS.pop(service, None)
            return ""
        msg = message(label, busy[0]) if len(busy) == 1 else (
            f"Ports {', '.join(map(str, busy))}, needed by {label}, are already "
            f"in use by another program. Close that program and try again.")
        _CONFLICTS[service] = {"service": service, "label": label,
                               "ports": busy, "message": msg, "at": time.time()}
        return msg


def clear(service: str) -> None:
    with _LOCK:
        _CONFLICTS.pop(service, None)


def conflicts() -> list[dict]:
    with _LOCK:
        return [dict(v) for v in _CONFLICTS.values()]
