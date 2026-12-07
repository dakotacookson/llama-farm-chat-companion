"""Pytest config: make `src/` importable.

Most tests target pure logic (port allocation, command building, device
mapping, script generation) and never touch the network.
"""
import os
import sys
import types

# put src/ on the path so app modules import from the tests dir
SRC = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src")
if SRC not in sys.path:
    sys.path.insert(0, SRC)

import pytest

# Never let a developer's live config/runtime.env change test behavior.
os.environ.setdefault("FARM_SKIP_RUNTIME_ENV", "1")
# No background agent-token rotation during tests (would touch live peers).
os.environ["FARM_ROTATE_SHARED_AGENT_TOKENS"] = "0"
# IP-heal re-push must never write swap files from a unit test; the
# dedicated test re-enables it and stubs the push.
os.environ["FARM_IP_REPUSH_DISABLE"] = "1"
# Vault key files go to a throw-away dir, never the developer's ~/.config.
import tempfile as _tempfile
os.environ["FARM_VAULT_KEY_DIR"] = _tempfile.mkdtemp(prefix="farm-vault-key-")


@pytest.fixture(autouse=True)
def _isolate_settings_store(monkeypatch, tmp_path):
    """Keep settings_store away from the live settings.yaml."""
    import settings_store
    isolated = tmp_path / "settings-store.yaml"
    isolated.write_text("engine: llama_cpp\n", encoding="utf-8")
    monkeypatch.setattr(settings_store, "SETTINGS_FILE", str(isolated))


@pytest.fixture(autouse=True)
def _isolate_farm_addons(monkeypatch, tmp_path):
    """Never let tests write into the live Farm Addons stores.

    The skills store ignores FARM_ADDONS_CONFIG_DIR (it resolves via
    FARM_ADDONS_SKILLS_DIR / Settings / the app's real ``.skills``), so a
    test that only isolated the config dir still polluted the operator's
    skills (e.g. code-review-alpha/beta). Point every addon store at a
    per-test tmp dir instead.
    """
    base = tmp_path / "farm_addons"
    (base / "skills").mkdir(parents=True, exist_ok=True)
    (base / "logs").mkdir(parents=True, exist_ok=True)
    monkeypatch.setenv("FARM_ADDONS_CONFIG_DIR", str(base))
    monkeypatch.setenv("FARM_ADDONS_SKILLS_DIR", str(base / "skills"))
    monkeypatch.setenv("FARM_ADDONS_LOG_DIR", str(base / "logs"))


@pytest.fixture(autouse=True)
def _isolate_access_settings(monkeypatch, tmp_path):
    """Never let tests read the developer's live config/settings.yaml.

    Access keys, private-model flags, and theme state are per-install
    data; a test suite that silently changes behavior based on whose
    machine it runs on is not a test. Empty settings = pre-Access farm
    (gate open) for every test. A test that needs keys patches this
    fixture's file or access.access_keys directly."""
    import access
    isolated = tmp_path / "access-settings.yaml"
    isolated.write_text("{}\n", encoding="utf-8")
    monkeypatch.setenv("FARM_SETTINGS_FILE", str(isolated))
    monkeypatch.setattr(access, "_settings_path", lambda: str(isolated))

# The Harness only answers loopback requests that carry the app's launch
# token (there is no farm mode). Tests that exercise the HTTP API as the
# local app does use this client; tests about rejecting other callers build
# their own TestClient without it.
LOCAL_TEST_TOKEN = "local-test-token"


def local_client(app, **kw):
    import standalone
    from fastapi.testclient import TestClient
    os.environ[standalone.TOKEN_ENV] = LOCAL_TEST_TOKEN
    headers = {"Authorization": "Bearer " + LOCAL_TEST_TOKEN}
    headers.update(kw.pop("headers", {}) or {})
    return TestClient(app, base_url="http://127.0.0.1", headers=headers, **kw)
