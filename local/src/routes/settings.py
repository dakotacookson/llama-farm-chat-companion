"""App settings for the local Harness.

Theme/background, the skills folder, the add-on plain-HTTP listener and the
Hugging Face token (for gated model downloads). Model storage, engine and
llama.cpp location belong to the installer's runtime, not to this page.
"""
import pydantic
from fastapi import APIRouter, HTTPException, Request

import settings_store
from settings_store import (_dump_settings_yaml_preserving,
                            _load_settings_yaml_preserving)

router = APIRouter()

UI_FIELDS = ("theme_family", "theme_mode", "ribbon_mode", "ribbon_random")


def _read() -> dict:
    with settings_store.SETTINGS_LOCK:
        return dict(_load_settings_yaml_preserving(settings_store.SETTINGS_FILE) or {})


def _public(cur: dict) -> dict:
    import secrets_vault as vault
    out = {"theme_family": cur.get("theme_family") or "nord",
           "theme_mode": cur.get("theme_mode") or "dark",
           "ribbon_mode": cur.get("ribbon_mode"),
           "ribbon_random": cur.get("ribbon_random"),
           "addons_plain_http": bool(cur.get("addons_plain_http", True)),
           "skills_dir": str(cur.get("skills_dir") or "").strip()}
    try:
        from farm_addons import config as addons_cfg
        out["skills_dir_effective"] = addons_cfg.skills_store_dir()
    except Exception:
        out["skills_dir_effective"] = ""
    try:
        out["hf_token_set"] = vault.hf_token_set()
        out["ollama_api_key_set"] = vault.ollama_api_key_set()
    except Exception:
        out["hf_token_set"] = out["ollama_api_key_set"] = False
    oc = cur.get("ollama_models")
    out["ollama_models"] = [str(x)[:160] for x in oc if str(x).strip()][:200] \
        if isinstance(oc, list) else []
    try:
        out["ollama_concurrency"] = max(1, min(64, int(cur.get("ollama_concurrency") or 3)))
    except (TypeError, ValueError):
        out["ollama_concurrency"] = 3
    return out


@router.get("/api/settings")
async def get_settings():
    return _public(_read())


class SettingsIn(pydantic.BaseModel):
    theme_family: str | None = None
    theme_mode: str | None = None
    ribbon_mode: str | None = None
    ribbon_random: bool | None = None
    hf_token: str | None = None       # only a non-empty value updates it
    clear_hf_token: bool = False
    addons_plain_http: bool | None = None
    skills_dir: str | None = None     # empty = default .skills


def _theme_event(r: Request):
    try:
        import assistant_events
        assistant_events.publish(assistant_events.owner_for_request(r),
                                 {"type": "theme",
                                  "client_id": assistant_events.client_id(r)})
    except Exception:
        pass


@router.post("/api/settings")
async def save_settings(s: SettingsIn, r: Request):
    if s.theme_mode is not None and s.theme_mode not in ("dark", "light"):
        raise HTTPException(400, "theme_mode must be dark or light")
    with settings_store.SETTINGS_LOCK:  # one writer at a time
        cur = _load_settings_yaml_preserving(settings_store.SETTINGS_FILE) or {}
        for k in UI_FIELDS:
            v = getattr(s, k)
            if v is not None:
                cur[k] = v
        if s.addons_plain_http is not None:
            cur["addons_plain_http"] = bool(s.addons_plain_http)
        if s.skills_dir is not None:
            sd = s.skills_dir.strip()
            if sd:
                cur["skills_dir"] = sd
            else:
                cur.pop("skills_dir", None)
        cur.pop("hf_token", None)   # the token lives only in the vault
        _dump_settings_yaml_preserving(cur, settings_store.SETTINGS_FILE)
        saved = dict(cur)
    import secrets_vault as vault
    if s.clear_hf_token:
        vault.set_hf_token("")
    elif (s.hf_token or "").strip():
        vault.set_hf_token(s.hf_token.strip())
    if s.addons_plain_http is not None:
        try:
            from farm_addons import plain_http
            await plain_http.restart()
        except Exception as exc:
            print(f"[addons-http] restart after settings save failed: {exc}")
    if any(getattr(s, k) is not None for k in UI_FIELDS):
        _theme_event(r)
    return _public(saved)


class ThemeIn(pydantic.BaseModel):
    theme_family: str = "nord"
    theme_mode: str = "dark"


@router.post("/api/settings/theme")
async def save_theme(t: ThemeIn, r: Request):
    """Theme-only write for the terminal app."""
    family = str(t.theme_family or "").strip()[:80]
    mode = str(t.theme_mode or "dark").strip().lower()
    if not family:
        raise HTTPException(400, "theme_family is required")
    if mode not in ("dark", "light"):
        raise HTTPException(400, "theme_mode must be dark or light")
    with settings_store.SETTINGS_LOCK:
        cur = _load_settings_yaml_preserving(settings_store.SETTINGS_FILE) or {}
        cur["theme_family"], cur["theme_mode"] = family, mode
        _dump_settings_yaml_preserving(cur, settings_store.SETTINGS_FILE)
    _theme_event(r)
    return {"ok": True, "theme_family": family, "theme_mode": mode}
