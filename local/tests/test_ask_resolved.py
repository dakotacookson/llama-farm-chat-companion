import asyncio

import assistant_events
from routes import assistant as A


def test_answering_a_question_tells_every_window():
    async def run():
        sub = assistant_events.subscribe("someone")
        q = asyncio.Queue()
        task = asyncio.create_task(A._ask_user({"question": "Pie?", "options": ["Apple", "Cherry"]}, "", q))
        _kind, ev = await q.get()
        qid = ev["ask_user"]["id"]
        assert qid in A._ASK_PENDING
        A._ASK_PENDING[qid]["future"].set_result({"answers": [{"selected": ["Apple"], "custom": ""}]})
        text = await task
        assert "Apple" in text and qid not in A._ASK_PENDING
        got = []
        while not sub.empty():
            got.append(sub.get_nowait())
        assistant_events.unsubscribe("someone", sub)
        assert {"type": "ask_user_resolved", "id": qid} in got

    asyncio.run(run())


def test_cancelled_question_also_closes_elsewhere():
    async def run():
        sub = assistant_events.subscribe("someone")
        q = asyncio.Queue()
        task = asyncio.create_task(A._ask_user({"question": "Pie?"}, "", q))
        _k, ev = await q.get()
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
        got = [sub.get_nowait() for _ in range(sub.qsize())]
        assistant_events.unsubscribe("someone", sub)
        assert {"type": "ask_user_resolved", "id": ev["ask_user"]["id"]} in got

    asyncio.run(run())


def test_farm_ask_user_returns_mcp_content_blocks(monkeypatch):
    from mcp import types
    from farm_addons import aggregator

    async def fake_ask(args, user, q):
        await q.put(("event", {"ask_user": {"id": "x", "title": "", "questions": []}}))
        return "Q1: What kind of pie?\nA1: selected: Apple"

    monkeypatch.setattr(A, "_ask_user", fake_ask)
    out = asyncio.run(aggregator.call_farm_tool("farm_ask_user", {"question": "Pie?"}))
    assert isinstance(out, list) and all(isinstance(b, types.TextContent) for b in out)
    assert out[0].text.endswith("Apple")
