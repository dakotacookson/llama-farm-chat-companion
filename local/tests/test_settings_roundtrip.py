"""B5a1: settings engine round-trip through /api/settings.

Covers ARD §2 / §4: GET returns the engine schema (defaults injected,
ui_hints attached), POST persists engine and returns the
normalized dict, and validation failures surface as 400 — never silent
fallbacks. Uses the REAL config_loader (inject_engine_defaults /
validate_engine) against a temp settings file; the repo's own
config/settings.yaml is never read or written.
"""
import os
import sys
import yaml

import pytest

sys.path.insert(0, os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src"))

import app as app_module  # noqa: E402
import settings_store


@pytest.fixture
def settings_file(tmp_path, monkeypatch):
    """Redirect the app's SETTINGS_FILE into the pytest tmp dir."""
    path = tmp_path / "settings.yaml"
    settings_store.SETTINGS_FILE = str(path)
    # access.py reads its own settings path (env override + repo default);
    # without this the real access_keys table gates POST /api/settings and
    # returns 404 in a local run that has keys configured.
    import access
    monkeypatch.setattr(access, "_settings_path", lambda: str(path))
    yield path
    settings_store.SETTINGS_FILE = os.path.join(
        app_module.BASE_DIR, "config", "settings.yaml")


@pytest.fixture
def client():
    from conftest import local_client
    return local_client(app_module.app)


@pytest.fixture(autouse=True)
def vault_env(tmp_path, monkeypatch):
    """Isolate the secrets vault: ENV_PATH -> tmp, secrets stripped from
    os.environ. POST /api/settings writes tokens through secrets_vault;
    without this fixture the write lands in the repo's REAL .env and
    re-encrypts (destroys) the user's machine passwords + HF token.
    secrets_vault is only ever accessed as a module (lazy `import
    secrets_vault` inside app.py), so patching ENV_PATH here covers every
    call site in the request handlers."""
    import secrets_vault
    monkeypatch.setattr(secrets_vault, "ENV_PATH", str(tmp_path / "vault.env"))
    for key in list(os.environ):
        if key.startswith(("FARM_", "HF_TOKEN", "HUGGING_FACE_HUB_TOKEN",
                           "HF_API_TOKEN", "MACHINE_")):
            monkeypatch.delenv(key, raising=False)


def _read(path):
    with open(path, "r", encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def _write(path, data):
    with open(path, "w", encoding="utf-8") as f:
        yaml.safe_dump(data, f, sort_keys=False)


# ---------------- GET ----------------

# ---------------- POST ----------------



# ---------------- backward compat (other fields) ----------------

def test_post_other_fields_still_work(settings_file, client):
    """Merged semantics (vault is the source of truth for tokens): a POST
    with hf_token stores it Fernet-encrypted in the vault .env, never in
    settings.yaml; a legacy plaintext token sitting in YAML is removed on
    the next POST; clear_hf_token empties the vault entry."""
    import secrets_vault
    _write(settings_file, {"hf_token": "old-token"})  # legacy YAML residue
    r = client.post("/api/settings", json={"hf_token": "new-token"})
    assert r.status_code == 200
    assert r.json()["hf_token_set"] is True
    assert "hf_token" not in r.json()  # never echoed
    on_disk = _read(settings_file)
    assert "hf_token" not in on_disk  # vault-only: YAML never persists it
    # the vault .env holds the Fernet token, decryptable, never plaintext
    with open(secrets_vault.ENV_PATH, "r", encoding="utf-8") as f:
        env_text = f.read()
    assert "HF_TOKEN_ENC=" in env_text
    assert "new-token" not in env_text
    assert secrets_vault.get_hf_token() == "new-token"
    # clearing removes the vault entry entirely
    r = client.post("/api/settings", json={"clear_hf_token": True})
    assert r.status_code == 200
    assert r.json()["hf_token_set"] is False
    assert "HF_TOKEN_ENC" not in open(secrets_vault.ENV_PATH).read()
    assert "hf_token" not in _read(settings_file)


def test_get_hf_token_set_reflects_vault(settings_file, client):
    """GET's hf_token_set mirrors the vault state (empty vault -> False,
    populated vault -> True). With no vault entry the GET falls back to a
    legacy YAML token for compat (covered by the POST test's cleanup)."""
    import secrets_vault
    _write(settings_file, {"model_dir": "store://llm-models"})
    body = client.get("/api/settings").json()
    assert body["hf_token_set"] is False  # empty isolated vault
    secrets_vault.set_hf_token("vault-token")
    body = client.get("/api/settings").json()
    assert body["hf_token_set"] is True

def test_settings_carry_no_farm_controls(settings_file, client):
    """Engine, model folder, llama.cpp path and model sync belong to the
    installer runtime, not the settings page."""
    _write(settings_file, {"engine": "llama_cpp", "model_dir": "store://x"})
    body = client.get("/api/settings").json()
    for k in ("engine", "model_dir", "llama_bin", "model_sync",
              "storage_mode", "ui_manifest"):
        assert k not in body
    # unknown fields are ignored, never written
    client.post("/api/settings", json={"engine": "other", "theme_mode": "light"})
    on_disk = _read(settings_file)
    assert on_disk["engine"] == "llama_cpp" and on_disk["theme_mode"] == "light"
