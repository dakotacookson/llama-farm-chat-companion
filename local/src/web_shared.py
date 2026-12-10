"""Shared HTTP helpers used by more than one route module.

Kept dependency-light and free of route registration so both ``app.py`` and
``routes/*`` can import the same identity/gateway policy.
"""
import os

import access

LOGIN_COOKIE = "farm_session"


def _gateway_url(path=""):
    """Local :8090 gateway URL; GATEWAY_PORT overrides for isolated tests."""
    port = (os.environ.get("GATEWAY_PORT") or "8090").strip()
    return f"http://127.0.0.1:{port}{path}"


def _gateway_headers(request=None):
    """Identity headers for a server-side call to the :8090 gateway.

    The browser's farm session cookie resolves (inside the gateway) to the
    logged-in user's access key, so usage/grants attribute to them without
    ever exposing the key to JS. An explicit Bearer key also rides along.
    """
    h = {"Content-Type": "application/json", "Accept": "application/json"}
    try:
        sid = request.cookies.get(LOGIN_COOKIE) if request is not None else ""
    except Exception:
        sid = ""
    if sid:
        h["Cookie"] = f"{LOGIN_COOKIE}={sid}"
    try:
        tok = access.request_key(request) if request is not None else ""
    except Exception:
        tok = ""
    if tok:
        h["Authorization"] = f"Bearer {tok}"
    return h


def _mask_token(tok: str) -> str:
    if len(tok) <= 8:
        return tok[:4] + "…"
    return tok[:8] + "…" + tok[-4:]
