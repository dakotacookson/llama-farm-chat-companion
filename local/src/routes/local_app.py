"""The few app-level routes the local Harness needs.

Replaces the farm's auth, install, models, hf and inference routers: there is
no sign-in (the launch token is the only credential), no app self-update, no
farm model catalog and no swap gateway. Voice input goes to Local Omni.
"""
from __future__ import annotations

import json
import re
import sys
import urllib.error
import urllib.request

import pydantic
from fastapi import APIRouter, HTTPException, Request, Response
from starlette.concurrency import run_in_threadpool

import access
import standalone

router = APIRouter()


@router.get("/api/auth/me")
async def auth_me(request: Request, response: Response):
    """Identity for the UI boot. The local Harness has one user: whoever
    holds the launch token (the desktop app or the terminal app)."""
    response.headers["Cache-Control"] = "no-store, max-age=0"
    feats = access.features_for_request(request)
    return {"name": "local", "user": "", "admin": True, "scoped": False,
            "mode": standalone.mode(),
            "capabilities": feats.get("capabilities") or {},
            "profile": standalone.profile_info(),
            "models": [], "logged_in": True, "features": feats,
            "trust_via": "local", "has_logins": False, "has_keys": False,
            "needs_setup": False, "setup_wizard_required": False}


@router.get("/api/app-version")
async def app_version():
    packaged = bool(getattr(sys, "frozen", False))
    return {"current": standalone._version() or "", "latest": None,
            "on_latest": True, "packaged": packaged, "source": not packaged,
            "dirty": False, "mode": standalone.mode()}


# ---------------- voice input -> Local Omni ----------------

# llama.cpp's decoder reads WAV/MP3/FLAC; the browser converts to WAV.
_AUDIO_FORMATS = {"wav": "wav", "x-wav": "wav", "wave": "wav",
                  "mpeg": "mp3", "mp3": "mp3", "flac": "flac"}


def audio_format(data_uri: str) -> str:
    m = re.match(r"^data:audio/([^;,\s]+)", str(data_uri or ""), re.I)
    sub = (m.group(1) if m else "").lower()
    fmt = _AUDIO_FORMATS.get(sub)
    if not fmt:
        raise HTTPException(400, f"unsupported audio format '{sub or 'unknown'}': "
                                 "send WAV, MP3 or FLAC")
    return fmt


def audio_models() -> list:
    from farm_addons import local_omni
    return [local_omni.MODEL_ID] if local_omni.installed() else []


@router.get("/api/audio/models")
async def list_audio_models():
    return [{"model_id": m} for m in audio_models()]


class AudioIn(pydantic.BaseModel):
    model: str = ""
    audio: str          # data:audio/wav;base64,...
    language: str = "English"


@router.post("/api/audio")
async def transcribe(v: AudioIn):
    """Transcribe recorded audio with Local Omni (never written to disk)."""
    from farm_addons import local_omni
    fmt = audio_format(v.audio)
    if not local_omni.installed():
        raise HTTPException(503, "Voice input needs Local Omni: install it in "
                                 "Harness Settings → Local.")

    def do():
        if not local_omni.running():
            r = local_omni.start()
            if not r.get("ok"):
                raise HTTPException(503, "Local Omni did not start: "
                                         + str(r.get("error") or "unknown error"))
        p = local_omni.provider()
        b64 = v.audio.split(",", 1)[1] if "," in v.audio else v.audio
        lang = "" if str(v.language).lower() in ("", "none", "auto") else v.language
        body = {"model": local_omni.MODEL_ID, "temperature": 0, "messages": [
            {"role": "system", "content": "Transcribe the audio exactly. Reply with "
             "the transcript only" + (f", in {lang}." if lang else ".")},
            {"role": "user", "content": [
                {"type": "input_audio", "input_audio": {"data": b64, "format": fmt}}]}]}
        req = urllib.request.Request(
            p["base_url"].rstrip("/") + "/chat/completions",
            data=json.dumps(body).encode(), method="POST",
            headers={"Content-Type": "application/json",
                     "Authorization": "Bearer " + (p.get("api_key") or "")})
        try:
            with urllib.request.urlopen(req, timeout=600) as r:
                return json.loads(r.read().decode())
        except urllib.error.HTTPError as he:
            raise HTTPException(he.code, he.read().decode(errors="replace")[:2000])
        except urllib.error.URLError as e:
            raise HTTPException(503, f"Local Omni is not answering: {e.reason}")
    return await run_in_threadpool(do)


# ---------------- text-to-speech (Local Omni) ----------------
def tts_models() -> list:
    """Speech output comes from Local Omni's llama-server (/v1/audio/speech)."""
    from farm_addons import local_omni
    return [local_omni.MODEL_ID] if local_omni.installed() else []


@router.get("/api/tts/models")
async def list_tts_models():
    return [{"model_id": m} for m in tts_models()]


class TtsIn(pydantic.BaseModel):
    model: str = ""
    input: str
    lang: str = "en"
    voice: str = ""
    response_format: str = "wav"


@router.post("/api/tts")
async def tts(v: TtsIn):
    """Synthesize speech with Local Omni and return the WAV as a data URI
    (same shape as the farm's /api/tts)."""
    import base64
    from farm_addons import local_omni
    if not local_omni.installed():
        raise HTTPException(404, "Local Omni is not installed")
    r = await run_in_threadpool(local_omni.start)
    if not r.get("ok"):
        raise HTTPException(503, r.get("error") or "Local Omni is not running")
    st = local_omni._state()
    body = {"model": local_omni.MODEL_ID, "input": v.input, "response_format": "wav"}
    if v.lang:
        body["lang"] = v.lang
    if v.voice:
        body["voice"] = v.voice

    def do():
        req = urllib.request.Request(
            local_omni.base_url() + "/audio/speech", data=json.dumps(body).encode(),
            headers={"Content-Type": "application/json",
                     "Authorization": "Bearer " + str(st.get("key") or "")},
            method="POST")
        try:
            with urllib.request.urlopen(req, timeout=600) as resp:
                data = resp.read()
                ctype = resp.headers.get("content-type") or "audio/wav"
        except urllib.error.HTTPError as he:
            raise HTTPException(he.code, he.read().decode("utf-8", "replace")[:500])
        except Exception as ex:  # noqa: BLE001
            raise HTTPException(502, str(ex))
        mime = ctype.split(";")[0].strip() or "audio/wav"
        return {"audio": "data:" + mime + ";base64," + base64.b64encode(data).decode(),
                "bytes": len(data), "mime": mime}
    return await run_in_threadpool(do)


class WarmIn(pydantic.BaseModel):
    models: list[str] = []
    chat_id: str = ""
    backend: str = ""


@router.post("/api/assistant/warm")
async def warm(w: WarmIn):
    """Voice mode asks for its model up front. Here the only local model
    server is Omni: start it if any requested model is Omni's."""
    from farm_addons import local_omni
    wanted = any(local_omni.MODEL_ID in str(m) for m in (w.models or []))
    if not wanted or not local_omni.installed():
        return {"ok": True, "warmed": []}
    r = await run_in_threadpool(local_omni.start)
    if not r.get("ok"):
        raise HTTPException(503, r.get("error") or "Local Omni did not start")
    return {"ok": True, "warmed": [local_omni.MODEL_ID]}
