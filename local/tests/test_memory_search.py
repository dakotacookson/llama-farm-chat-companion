"""Memory Search in local mode: one list over brain, notes and Qdrant.

Local mode has one user (local memory_spaces.py), so the whole vault and every
collection are theirs and results carry no person label. Chunked Qdrant
documents are one result, open spliced together and delete as a whole; ids
can never reach outside the vault.
"""
import asyncio
import contextvars

import pytest
from starlette.requests import Request

import memory_search
import memory_spaces
from farm_addons import memory_brain, qdrant

TOKEN = "tok-local-user"


@pytest.fixture
def local(monkeypatch, tmp_path):
    monkeypatch.setenv("FARM_MEMORY_DIR", str(tmp_path / "brain"))
    vault = tmp_path / "obsidian-vault"
    vault.mkdir(exist_ok=True)
    monkeypatch.setattr(memory_spaces, "vault_root", lambda: str(vault))
    monkeypatch.setattr(qdrant, "collections", lambda: [])
    me = memory_spaces.owner_for_token(TOKEN)
    memory_brain.remember(me, scope="org", kind="fact", origin="owner",
                          text="likes fishing for bass")
    from farm_addons import memory_router
    memory_router.save_note(me, "Bass notes", "fishing lures that work",
                            vault=str(vault))
    return {"vault": vault, "me": me}


def _as(fn, token=TOKEN):
    req = Request({"type": "http", "method": "GET", "path": "/",
                   "headers": [(b"authorization", ("Bearer " + token).encode())],
                   "client": ("127.0.0.1", 0)})

    def run():
        res = fn(req)
        if asyncio.iscoroutine(res):
            res = asyncio.run(res)
        return res
    return contextvars.copy_context().run(run)


def _search(q="fishing", source="all"):
    return _as(lambda r: memory_search.search(r, q, source))


def test_finds_brain_and_notes_without_person_labels(local):
    d = _search()
    assert {it["source"] for it in d["items"]} == {"brain", "notes"}
    assert d["everyone"] is False
    assert all(not it.get("person") for it in d["items"])
    src = _as(memory_search.sources)
    assert src["everyone"] is False


def test_open_and_delete(local):
    items = _search()["items"]
    fact = next(it for it in items if it["source"] == "brain")
    got = _as(lambda r: memory_search.get_item(r, fact["id"]))
    assert "fishing" in got["text"]
    assert _as(lambda r: memory_search.delete_item(r, fact["id"]))["ok"]
    assert not [it for it in _search()["items"] if it["source"] == "brain"]
    note = next(it for it in items if it["source"] == "notes")
    assert _as(lambda r: memory_search.delete_item(r, note["id"]))["ok"]
    assert not (local["vault"] / note["id"][len("note:"):]).exists()


def test_note_ids_cannot_escape(local):
    for bad in ("note:../../etc/passwd", "note:notes/../../outside.md",
                "qdrant:c:pt:../../collections", "brain:", "nope:x"):
        with pytest.raises((memory_search.Denied, memory_search.NotFound)):
            _as(lambda r: memory_search.get_item(r, bad))


class _FakeQdrant:
    def __init__(self):
        self.deleted = []
        self.points = [
            {"id": 1, "payload": {"doc_id": "d1", "chunk_index": 0, "start": 0,
                                  "text": "fishing report part one ",
                                  "title": "report.md", "chunk_count": 2}},
            {"id": 2, "payload": {"doc_id": "d1", "chunk_index": 1, "start": 24,
                                  "text": "and part two", "title": "report.md",
                                  "chunk_count": 2}},
            {"id": 3, "payload": {"text": "loose fishing point"}},
        ]

    def request(self, method, path, body=None, track=True):
        if path.endswith("/points/scroll"):
            pts = self.points
            must = ((body or {}).get("filter") or {}).get("must") or []
            for m in must:
                pts = [p for p in pts
                       if p["payload"].get(m["key"]) == m["match"]["value"]]
            return 200, {"result": {"points": pts, "next_page_offset": None}}
        if path.endswith("/points/count"):
            return 200, {"result": {"count": 2}}
        if "/points/delete" in path:
            self.deleted.append(body)
            return 200, {"result": {}}
        return 404, {}


def test_qdrant_documents_group_splice_and_delete_whole(local, monkeypatch):
    fake = _FakeQdrant()
    monkeypatch.setattr(qdrant, "collections", lambda: ["docs", "research"])
    monkeypatch.setattr(qdrant, "request", fake.request)
    d = _search(source="qdrant:docs")
    docs = [it for it in d["items"] if it["kind"] == "document"]
    assert len(docs) == 1 and docs[0]["chunks"] == 2
    assert any(it["kind"] == "point" for it in d["items"])
    full = _as(lambda r: memory_search.get_item(r, docs[0]["id"]))
    assert full["text"] == "fishing report part one and part two"
    res = _as(lambda r: memory_search.delete_item(r, docs[0]["id"]))
    assert res["deleted"] == 2
    assert fake.deleted[-1] == {"filter": {"must": [
        {"key": "doc_id", "match": {"value": "d1"}}]}}
    # every collection is the user's own
    assert _search(source="qdrant:research")["items"] is not None
    with pytest.raises(memory_search.Denied):
        _search(source="qdrant:not-a-collection")
