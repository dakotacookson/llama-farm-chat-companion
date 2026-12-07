"""Addon compatibility matrix: platform/arch/Docker gating."""
from farm_addons import compat


def _matrix(monkeypatch, platform="linux", arch="amd64", docker=True):
    monkeypatch.setattr(compat.runtimes, "host_os", lambda: platform)
    monkeypatch.setattr(compat, "_arch", lambda: arch)
    monkeypatch.setattr(compat, "_docker", lambda: docker)
    return {a["id"]: a for a in compat.matrix()["addons"]}


def test_docker_addons_require_docker(monkeypatch):
    m = _matrix(monkeypatch, docker=False)
    assert m["memory"]["supported"] is False
    assert m["terminals"]["supported"] is False
    assert "Docker" in m["memory"]["reason"]


def test_terminals_reject_arm_even_with_docker(monkeypatch):
    m = _matrix(monkeypatch, arch="arm64", docker=True)
    assert m["terminals"]["supported"] is False
    assert "ARM" in m["terminals"]["reason"]


def test_no_obsidian_or_pty_notices(monkeypatch):
    # the installer sets up Obsidian; the PTY terminal is not part of the app
    m = _matrix(monkeypatch, platform="windows", arch="amd64")
    assert "obsidian" not in m and "agent-terminal" not in m


def test_skills_and_mcp_are_cross_platform(monkeypatch):
    for plat in ("linux", "macos", "windows"):
        m = _matrix(monkeypatch, platform=plat)
        assert m["skills"]["supported"] is True
        assert m["mcp"]["supported"] is True


def test_docker_probe_delegates_to_host_deps(monkeypatch):
    """compat and the host-dependency panel must share one Docker probe."""
    import host_deps
    monkeypatch.setattr(host_deps, "docker_available", lambda: True)
    assert compat._docker() is True
    monkeypatch.setattr(host_deps, "docker_available", lambda: False)
    assert compat._docker() is False
