"""Default ports stay, but a port another program holds is reported."""
import socket

import port_check


def _listener():
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.bind(("127.0.0.1", 0))
    s.listen(1)
    return s, s.getsockname()[1]


def test_busy_port_is_reported_with_a_fix():
    s, port = _listener()
    try:
        msg = port_check.check("svc", "Qdrant (memory store)", port)
        assert f"Port {port}" in msg and "Qdrant" in msg and "another program" in msg
        assert [c["ports"] for c in port_check.conflicts() if c["service"] == "svc"] == [[port]]
    finally:
        s.close()
    assert port_check.check("svc", "Qdrant (memory store)", port) == ""
    assert not [c for c in port_check.conflicts() if c["service"] == "svc"]


def test_qdrant_start_refuses_a_taken_port(monkeypatch):
    from farm_addons import qdrant
    s, port = _listener()
    try:
        monkeypatch.setattr(qdrant, "container_state", lambda: {"exists": True, "running": False})
        monkeypatch.setattr(qdrant, "settings", lambda: {"container": "c", "http_port": port, "grpc_port": 0})
        ran = []
        monkeypatch.setattr(qdrant, "_run", lambda *a, **k: ran.append(a) or {"ok": True})
        r = qdrant.start()
        assert r["ok"] is False and r["port_conflict"] and str(port) in r["error"]
        assert ran == [], "docker start must not run on a conflict"
    finally:
        s.close()
        port_check.clear("qdrant")


def test_our_running_container_is_not_a_conflict(monkeypatch):
    from farm_addons import terminal
    s, port = _listener()
    try:
        monkeypatch.setattr(terminal, "container_state", lambda: {"exists": True, "running": True})
        monkeypatch.setattr(terminal, "settings", lambda: {"container": "c", "port": port})
        assert terminal._port_conflict() == ""
    finally:
        s.close()
