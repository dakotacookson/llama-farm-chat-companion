"""Open Terminal addon: config, lifecycle args, users and artifacts."""
import os

from farm_addons import terminal


def test_settings_defaults(monkeypatch, tmp_path):
    monkeypatch.setattr(terminal, "_cfg", lambda: {})
    monkeypatch.setattr(terminal, "data_dir", lambda: str(tmp_path))
    s = terminal.settings()
    assert s["container"] == terminal.STANDALONE_CONTAINER
    assert s["image"] == terminal.DEFAULT_IMAGE
    assert s["port"] == terminal.STANDALONE_PORT
    assert s["url"].startswith("http://127.0.0.1:")


def test_install_hint_has_all_desktops():
    h = terminal.install_hint()
    assert h["linux"] and h["macos"] and h["windows"] and h["generic"]


def test_status_without_docker(monkeypatch, tmp_path):
    monkeypatch.setattr(terminal, "_cfg", lambda: {})
    monkeypatch.setattr(terminal, "docker_available", lambda: False)
    monkeypatch.setattr(terminal, "data_dir", lambda: str(tmp_path))
    st = terminal.status()
    assert st["docker"]["available"] is False
    assert st["container"]["status"] == "no-docker"
    assert st["multi_user"] is True


def test_install_without_docker_is_safe(monkeypatch):
    monkeypatch.setattr(terminal, "docker_available", lambda: False)
    r = terminal.install()
    assert r["ok"] is False
    assert "Docker" in r["error"]


def test_install_builds_locked_down_multiuser_container(monkeypatch, tmp_path):
    monkeypatch.setattr(terminal, "_port_conflict", lambda: "")  # host-independent
    monkeypatch.setattr(terminal, "docker_available", lambda: True)
    monkeypatch.setattr(terminal, "ensure_api_key", lambda: "test-key")
    monkeypatch.setattr(terminal, "container_state",
                        lambda: {"exists": False, "running": False})
    s = {
        "container": "farm-open-terminal", "image": "img:test", "port": 8100,
        "bind_host": "127.0.0.1", "storage_dir": str(tmp_path / "store"),
        "restart": "unless-stopped", "memory": "2g", "cpus": "1.0",
        "pids_limit": 256, "allowed_domains": ["example.com"],
        "extra_args": [], "api_key": "test-key",
        "url": "http://127.0.0.1:8100",
    }
    monkeypatch.setattr(terminal, "settings", lambda: s)
    calls = []

    def fake_run(args, timeout=600):
        calls.append(list(args))
        return {"ok": True, "code": 0, "out": "", "err": ""}

    monkeypatch.setattr(terminal, "_run", fake_run)
    r = terminal.install()
    assert r["ok"] is True
    joined = " ".join(calls[-1])
    assert "OPEN_TERMINAL_MULTI_USER=true" in joined
    assert "OPEN_TERMINAL_BROWSER_NO_SANDBOX=true" in joined
    assert "--pids-limit 256" in joined
    assert "--memory 2g" in joined
    assert "--cpus 1.0" in joined
    assert "OPEN_TERMINAL_ALLOWED_DOMAINS=example.com" in joined
    assert "127.0.0.1:8100:8000" in joined


def test_username_is_safe_and_bounded():
    assert terminal.username("Farm User!") == "u-farm-user"
    assert terminal.username("") == "u-user"
    assert len(terminal.username("x" * 100)) <= 30


def test_artifact_path_rejects_traversal():
    for bad in ("", ".", "..", "../x", "a/../../b", "/", "\\..\\x"):
        try:
            terminal._safe_artifact_path(bad)
        except ValueError:
            pass
        else:
            raise AssertionError(bad)
    assert terminal._safe_artifact_path("notes/a.txt") == "notes/a.txt"


def test_artifacts_list_parses_rows(monkeypatch):
    monkeypatch.setattr(terminal, "exec_command", lambda *a, **k: {
        "status": 200,
        "result": {"output": ["b.txt\t12\t100\n", "a.txt\t3\t200\n"]},
    })
    rows = terminal.artifacts_list("u")
    assert [r["path"] for r in rows] == ["a.txt", "b.txt"]
    assert rows[0]["size"] == 3


def _install_env(monkeypatch, tmp_path, image_ok):
    monkeypatch.setattr(terminal, "_port_conflict", lambda: "")
    monkeypatch.setattr(terminal, "docker_available", lambda: True)
    monkeypatch.setattr(terminal, "ensure_api_key", lambda: "k")
    monkeypatch.setattr(terminal, "container_state", lambda: {"exists": False, "running": False})
    s = {"container": "llama-harness-terminal", "image": "img:test", "port": 8110,
         "bind_host": "127.0.0.1", "storage_dir": str(tmp_path / "store"),
         "restart": "unless-stopped", "memory": "2g", "cpus": "1.0", "pids_limit": 256,
         "allowed_domains": [], "extra_args": [], "api_key": "k", "url": ""}
    monkeypatch.setattr(terminal, "settings", lambda: s)
    calls = []

    def fake_run(args, timeout=600):
        calls.append(list(args))
        ok = image_ok if args[:2] == ["image", "inspect"] else True
        return {"ok": ok, "code": 0 if ok else 1, "out": "", "err": ""}

    monkeypatch.setattr(terminal, "_run", fake_run)
    return calls


def test_install_reuses_a_downloaded_image(monkeypatch, tmp_path):
    # the container was removed but the ~7 GB image is still there: no pull
    calls = _install_env(monkeypatch, tmp_path, image_ok=True)
    assert terminal.install()["ok"] is True
    assert not any(c[0] == "pull" for c in calls)
    assert calls[-1][0] == "run"


def test_install_pulls_when_the_image_is_missing_or_asked(monkeypatch, tmp_path):
    calls = _install_env(monkeypatch, tmp_path, image_ok=False)
    terminal.install()
    assert ["pull", "img:test"] in calls
    calls = _install_env(monkeypatch, tmp_path, image_ok=True)
    terminal.install(update_image=True)
    assert ["pull", "img:test"] in calls


def test_a_downloaded_image_counts_as_installed(monkeypatch):
    import runtime_setup
    monkeypatch.setattr(terminal, "container_state", lambda: {"exists": False})
    monkeypatch.setattr(terminal, "image_present", lambda image="": True)
    assert runtime_setup.terminal_installed() is True
    monkeypatch.setattr(terminal, "image_present", lambda image="": False)
    assert runtime_setup.terminal_installed() is False
