"""First-run runtime installer: folder layout, ordering, dependencies, env."""
import os

import pytest

import runtime_setup as rs


@pytest.fixture()
def root(tmp_path, monkeypatch):
    monkeypatch.setenv("LLAMA_FARM_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("LLAMA_HARNESS_RUNTIME_DIR", raising=False)
    (tmp_path / "data").mkdir()
    return tmp_path


def test_runtime_sits_next_to_data(root):
    assert rs.runtime_dir() == str(root / "runtime")
    assert os.path.isdir(rs.runtime_dir())


def test_runtime_env_override(root, monkeypatch):
    monkeypatch.setenv("LLAMA_HARNESS_RUNTIME_DIR", str(root / "elsewhere"))
    assert rs.runtime_dir() == str(root / "elsewhere")


def test_apply_env_puts_runtime_bins_first(root, monkeypatch):
    os.makedirs(rs._p("bin"))
    monkeypatch.setenv("PATH", "/usr/bin")
    rs.apply_env()
    assert os.environ["PATH"].split(os.pathsep)[0] == rs._p("bin")
    rs.apply_env()  # idempotent
    assert os.environ["PATH"].count(rs._p("bin")) == 1


def _fake(monkeypatch, ids_ok, installed=()):
    calls = []
    done = set(installed)
    rows = []
    for cid, label, detail, mb, _i, _c, needs in rs.COMPONENTS:
        def inst(cid=cid):
            calls.append(cid)
            yield {"id": cid, "event": "log", "message": "x"}
            if cid in ids_ok:
                done.add(cid)
            return rs._done(cid, cid in ids_ok, error="" if cid in ids_ok else "boom")
        rows.append((cid, label, detail, mb, inst, lambda cid=cid: cid in done, needs))
    monkeypatch.setattr(rs, "COMPONENTS", rows)
    monkeypatch.setattr(rs, "_BY_ID", {r[0]: r for r in rows})
    return calls


def test_install_runs_in_catalog_order_and_skips_installed(root, monkeypatch):
    calls = _fake(monkeypatch, {"uv", "node", "qdrant"}, installed={"node"})
    evs = list(rs.install_events(["qdrant", "node", "uv"]))
    assert calls == ["uv", "qdrant"]
    dones = [e for e in evs if e["event"] == "done"]
    assert [d["id"] for d in dones] == ["uv", "node", "qdrant"]
    assert dones[1].get("already") is True


def test_failed_dependency_skips_dependents(root, monkeypatch):
    calls = _fake(monkeypatch, set())
    evs = list(rs.install_events(["docker", "terminal"]))
    assert calls == ["docker"]
    term = [e for e in evs if e["id"] == "terminal" and e["event"] == "done"][0]
    assert not term["ok"] and "Docker" in term["error"]
    assert rs.state()["errors"]["docker"] == "boom"


def test_errors_clear_after_success(root, monkeypatch):
    _fake(monkeypatch, set())
    list(rs.install_events(["uv"]))
    assert "uv" in rs.state()["errors"]
    _fake(monkeypatch, {"uv"})
    list(rs.install_events(["uv"]))
    assert "uv" not in rs.state()["errors"]


def test_overview_reports_free_space_and_rows(root, monkeypatch):
    _fake(monkeypatch, set(), installed={"uv"})
    ov = rs.overview()
    assert ov["free_bytes"] > 0
    rows = {r["id"]: r for r in ov["components"]}
    assert rows["uv"]["installed"] and not rows["node"]["installed"]
    assert rows["terminal"]["needs"] == ["docker"]
    assert rows["docker"]["optional"]


def test_linux_docker_script_needs_no_sudo(monkeypatch):
    import host_deps
    monkeypatch.setattr(host_deps, "_linux_family", lambda: "debian")
    script = rs._linux_docker_script()
    assert "sudo" not in script
    assert "usermod -aG docker" in script


def test_qdrant_asset_names(monkeypatch):
    from farm_addons import qdrant_native as qn
    monkeypatch.setattr(qn.os, "name", "posix")
    monkeypatch.setattr(qn.platform, "system", lambda: "Linux")
    monkeypatch.setattr(qn.platform, "machine", lambda: "x86_64")
    assert qn.asset_name() == "qdrant-x86_64-unknown-linux-musl.tar.gz"
    monkeypatch.setattr(qn.platform, "system", lambda: "Darwin")
    monkeypatch.setattr(qn.platform, "machine", lambda: "arm64")
    assert qn.asset_name() == "qdrant-aarch64-apple-darwin.tar.gz"


def test_unknown_component_is_rejected():
    import asyncio
    from fastapi import HTTPException
    from routes import standalone_api
    with pytest.raises(HTTPException) as e:
        asyncio.run(standalone_api.setup_install_stream(None, ids="uv,nope"))
    assert e.value.status_code == 400


def test_defaults_fill_only_unset():
    from routes.standalone_api import _unset
    assert _unset({}, "memory_graph", True)
    assert not _unset({"memory_graph": False}, "memory_graph", True)  # user turned it off
    assert _unset({"decision_model": ""}, "decision_model", "local:laya")
    assert not _unset({"decision_model": "x"}, "decision_model", "local:laya")


def test_obsidian_prefers_users_open_vault(tmp_path, monkeypatch):
    import json as _json
    from farm_addons import obsidian
    mine = tmp_path / "nas" / "Vault"
    mine.mkdir(parents=True)
    cfg = tmp_path / "obsidian.json"
    cfg.write_text(_json.dumps({"vaults": {"a": {"path": str(tmp_path / "gone"), "ts": 9},
                                           "b": {"path": str(mine), "ts": 1, "open": True}}}))
    monkeypatch.setattr(obsidian, "_obsidian_config_file", lambda: str(cfg))
    obsidian._EXISTING.update(at=0.0, vault="")
    assert obsidian.existing_vault() == str(mine)


def test_omni_config_builds_args_and_guards_reserved_flags(tmp_path, monkeypatch):
    from farm_addons import local_omni
    monkeypatch.setattr(local_omni, "base_dir", lambda: str(tmp_path))
    cfg = local_omni.set_config({"ctx": 65536, "parallel": 2, "flash_attn": "on",
                                 "cache_k": "q8_0", "flags": "--temp 0.7"})
    assert cfg["ctx"] == 65536 and cfg["parallel"] == 2
    args = local_omni._config_args(local_omni.launch_config())
    assert args[:4] == ["-c", "65536", "-np", "2"] and "--jinja" in args
    assert "-fa" in args and "q8_0" in args and args[-2:] == ["--temp", "0.7"]
    for bad in ({"flags": "--host 0.0.0.0"}, {"flags": "--api-key=x"},
                {"ctx": 10}, {"cache_v": "nope"}, {"ngl": "lots"}):
        with pytest.raises(ValueError):
            local_omni.set_config(bad)
    assert local_omni.provider()["context"] == 65536
