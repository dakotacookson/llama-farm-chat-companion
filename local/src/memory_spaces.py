"""Memory scope for local mode: one person, so one memory space.

The farm's memory_spaces.py keeps each person's brain, Obsidian space
(<vault>/People/<person>/) and Qdrant collections apart. Local mode has a
single user, so this keeps the same function names (memory_search.py and
other code mirrored from the farm call them) with single-person answers:

- the caller's brain owner is the same id the Harness writes with;
- the whole Obsidian vault and every Qdrant collection are the user's;
- there is no "everyone" view and no other person to label results with.
"""
from __future__ import annotations

import os
import re

import access
from owner_ids import owner_id

PEOPLE_DIR = "People"
_SAFE = re.compile(r"[^A-Za-z0-9_-]+")


def safe(value, fallback="user") -> str:
    return _SAFE.sub("-", str(value or "")).strip("-_")[:100] or fallback


def _request_token(request) -> str:
    try:
        return (access.request_key(request)
                or access.request_token_from_scope(request.scope) or "").strip()
    except Exception:
        return ""


def owner_for_token(tok: str) -> str:
    tok = str(tok or "").strip()
    return owner_id(tok) if tok else "console"


def owner_for_request(request) -> str:
    """The brain owner id of this caller ("console" without a key)."""
    return owner_for_token(_request_token(request))


def person_for_owner(owner: str) -> str:
    """No other people in local mode: results carry no person label."""
    return ""


def sees_everything(request=None) -> bool:
    """Local mode has no management view of other people's memory."""
    return False


def vault_root() -> str:
    try:
        from farm_addons import obsidian
        value = str(obsidian.settings().get("vault_dir") or "").strip()
    except Exception:
        value = ""
    return value if value and os.path.isdir(value) else ""


def vault_space(owner: str, create: bool = True) -> str:
    """The user's space is the whole vault; "" when there is no vault."""
    return vault_root()


def vault_path_visible(request, rel: str) -> bool:
    root = vault_root()
    if not root:
        return False
    root = os.path.realpath(root)
    target = os.path.realpath(os.path.join(root, str(rel or "")))
    return target == root or target.startswith(root + os.sep)


def collection_allow(request):
    """None: every collection belongs to the one user."""
    return None
