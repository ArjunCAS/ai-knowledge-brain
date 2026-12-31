import json

import pytest

from app import db, saving
from app.config import settings
from app.llm import FakeLLM, LLMUnavailable


def events(response) -> list[tuple[str, dict]]:
    out = []
    for block in response.text.strip().split("\n\n"):
        name, data = block.split("\n", 1)
        out.append((name.removeprefix("event: "), json.loads(data.removeprefix("data: "))))
    return out


SECRET = "The launch code for the private project is marigold."


def test_a_visitor_cannot_reach_private_notes_by_any_route(visitor, add):
    for n in range(3):  # the chart stays empty with fewer than three notes
        add(f"Hello {n}", f"Demo note {n} talks about the launch of a project.")
    secret = add("Secret", SECRET, "private")
    assert visitor.get("/api/items?space=private").status_code == 401
    assert visitor.get(f"/api/items/{secret.id}?space=private").status_code == 401
    assert visitor.get("/api/map?space=private").status_code == 401
    assert visitor.post("/api/search?space=private", json={"q": "marigold"}).status_code == 401
    assert visitor.post("/api/ask?space=private", json={"q": "marigold"}).status_code == 401
    assert visitor.get("/api/stats").status_code == 401
    # and through the demo's own doors
    assert len(visitor.get("/api/map").json()["points"]) == 3
    assert visitor.get(f"/api/items/{secret.id}").status_code == 404
    for body in (
        visitor.get("/api/items").text,
        visitor.get("/api/map").text,
        visitor.post("/api/search", json={"q": "launch code marigold"}).text,
        visitor.post("/api/ask", json={"q": "launch code marigold"}).text,
    ):
        assert "marigold is" not in body and "Secret" not in body and SECRET not in body


def test_a_visitor_cannot_write(visitor, add):
    note = add("Hello", "World.")
    assert visitor.post("/api/items", json={"content": "x"}).status_code == 401
    assert visitor.delete(f"/api/items/{note.id}").status_code == 401
    assert visitor.post(f"/api/items/{note.id}/finish").status_code == 401


def test_the_owner_cannot_change_the_demo(owner, add):
    note = add("Hello", "World.", "demo")
    assert owner.delete(f"/api/items/{note.id}").status_code == 404


@pytest.mark.parametrize("cookie", ["", "junk", "9999999999.", "9999999999.deadbeef", "1.x"])
def test_forged_cookies_do_not_sign_in(visitor, cookie):
    visitor.cookies.set("brain_session", cookie)
    assert visitor.get("/api/session").json()["signed_in"] is False


def test_sign_in_and_out(owner):
    assert owner.get("/api/session").json() == {"signed_in": True, "private_enabled": True}
    owner.delete("/api/session")
    assert owner.get("/api/session").json()["signed_in"] is False


def test_passcode_guessing_is_slowed(visitor):
    codes = [visitor.post("/api/session", json={"passcode": f"guess {n}"}).status_code for n in range(7)]
    assert codes == [401] * 5 + [429] * 2


def guess(visitor, *addresses: str) -> int:
    headers = [("X-Real-IP", a) for a in addresses]
    return visitor.post("/api/session", json={"passcode": "wrong"}, headers=headers).status_code


def test_behind_a_proxy_each_visitor_has_their_own_limit(visitor, monkeypatch):
    monkeypatch.setattr(settings, "client_ip_header", "X-Real-IP")
    assert [guess(visitor, "203.0.113.1") for _ in range(6)] == [401] * 5 + [429]
    assert guess(visitor, "203.0.113.2") == 401


def test_sending_a_fake_address_does_not_reset_the_limit(visitor, monkeypatch):
    # No proxy: the header is never read.
    assert [guess(visitor, f"10.0.0.{n}") for n in range(6)] == [401] * 5 + [429]
    # Behind one: the visitor's own header comes first, the proxy's last.
    monkeypatch.setattr(settings, "client_ip_header", "X-Real-IP")
    assert [guess(visitor, f"10.0.0.{n}", "203.0.113.1") for n in range(6)] == [401] * 5 + [429]


def test_no_passcode_means_no_private_brain(visitor, monkeypatch):
    monkeypatch.setattr(settings, "passcode", "")
    assert visitor.post("/api/session", json={"passcode": ""}).status_code == 404
    assert visitor.get("/api/items?space=private").status_code == 401


def test_save_read_and_delete(owner):
    made = owner.post("/api/items", json={"title": "SSE", "content": "Server-sent events go one way."})
    assert made.status_code == 201
    item = made.json()
    assert item["status"] == "ready" and item["summary"] and item["tags"] and item["subject"]
    assert owner.get(f"/api/items/{item['id']}?space=private").json()["content"].startswith("Server-sent")
    assert owner.delete(f"/api/items/{item['id']}").status_code == 204
    assert owner.get("/api/items?space=private").json() == []
    assert db.chunk_texts(item["id"]) == []


@pytest.mark.parametrize("body", [{"content": "   "}, {"type": "url"}, {"type": "url", "source": "ftp://x.com"}])
def test_nothing_to_save(owner, body):
    assert owner.post("/api/items", json=body).status_code == 422


def test_a_note_survives_gemini_being_down(owner, monkeypatch):
    def down(*args, **kwargs):
        raise LLMUnavailable("The free Gemini quota is used up for now. Try again later.")

    with monkeypatch.context() as m:
        m.setattr(FakeLLM, "enrich", down)
        made = owner.post("/api/items", json={"content": "Kafka keeps messages.\nMore text."})
        item = made.json()
        assert made.status_code == 201 and item["status"] == "pending" and item["title"] == "Kafka keeps messages."
        assert owner.post(f"/api/items/{item['id']}/finish").status_code == 503
    done = owner.post(f"/api/items/{item['id']}/finish").json()
    assert done["status"] == "ready" and done["summary"] and done["subject"]
    found = owner.post("/api/search?space=private", json={"q": "kafka messages"}).json()["results"]
    assert found[0]["similarity"] is not None


def test_ask_streams_in_order_and_quotes_the_note(visitor, add):
    add("Railway", "Raise the memory limit when the build is killed. Then deploy again.")
    got = events(visitor.post("/api/ask", json={"q": "build killed, what about memory?"}))
    names = [name for name, _ in got]
    assert names[0] == "passages" and names[-2:] == ["trace", "done"] and "cite" in names
    passages = got[0][1]["passages"]
    source = next(d for name, d in got if name == "cite")["sources"][0]
    quote = passages[source["n"] - 1]["text"][source["quote_start"] : source["quote_end"]]
    assert quote == "Raise the memory limit when the build is killed."
    trace = dict(got)["trace"]
    assert trace["candidates"][0]["read"] and trace["total_ms"] >= 0
    assert dict(got)["done"] == {"found": True, "cited": [1]}


def test_ask_with_no_notes_says_so_without_calling_the_model(visitor):
    got = dict(events(visitor.post("/api/ask", json={"q": "anything?"})))
    assert got["done"] == {"found": False, "cited": []}
    assert db.answers_last_24h("demo") == 0


def test_ask_reports_a_model_failure_inside_the_stream(visitor, add, monkeypatch):
    add("Note", "Text about memory.")

    def broken(self, system, prompt, call):
        yield "Half an "
        raise LLMUnavailable("The model stopped part-way through the answer. Ask again.")

    monkeypatch.setattr(FakeLLM, "stream", broken)
    got = events(visitor.post("/api/ask", json={"q": "memory?"}))
    assert got[-1] == ("problem", {"message": "The model stopped part-way through the answer. Ask again."})


def test_demo_limits(visitor, owner, add, monkeypatch):
    add("Note", "Text about memory.")
    codes = [visitor.post("/api/ask", json={"q": "memory?"}).status_code for _ in range(7)]
    assert codes == [200] * 6 + [429]
    assert owner.post("/api/ask", json={"q": "memory?"}).status_code == 200  # the owner is not limited
    from app.security import demo_limiter

    demo_limiter._hits.clear()
    monkeypatch.setattr(settings, "demo_asks_per_day", 7)
    assert "resets within a day" in visitor.post("/api/ask", json={"q": "memory?"}).json()["detail"]


def test_long_questions_are_refused(visitor):
    assert visitor.post("/api/ask", json={"q": "x" * 501}).status_code == 422


def test_the_map_places_similar_notes_together(visitor, add):
    for n in range(3):
        add(f"Kafka {n}", f"kafka partition consumer offset broker {n}")
        add(f"Rice {n}", f"rice water boil kitchen salt {n}")
    titles = {n["id"]: n["title"] for n in visitor.get("/api/items").json()}
    points = {titles[p["id"]]: p for p in visitor.get("/api/map").json()["points"]}
    kafka, rice = [points[f"Kafka {n}"]["x"] for n in range(3)], [points[f"Rice {n}"]["x"] for n in range(3)]
    assert max(kafka) < min(rice) or max(rice) < min(kafka)
    assert {titles[i] for i in points["Kafka 0"]["near"][:2]} == {"Kafka 1", "Kafka 2"}


def test_finish_embeds_every_chunk_of_a_long_note(add, monkeypatch):
    def down(*args, **kwargs):
        raise LLMUnavailable("down")

    long = " ".join(f"Sentence number {n} is about topic {n}." for n in range(120))
    with monkeypatch.context() as m:
        m.setattr(FakeLLM, "embed", down)
        item = add("Long", long, "private")
        assert item.status == "pending"
    saving.finish(db.get_item(item.id, "private"))
    assert db.get_item(item.id, "private").status == "ready"


def test_unknown_api_routes_are_404_not_the_web_app(visitor):
    assert visitor.get("/api/nope").status_code == 404
    assert "default-src 'self'" in visitor.get("/api/health").headers["content-security-policy"]


def test_null_characters_are_dropped(visitor, owner, add):
    """Postgres cannot store \\x00, and it hides in badly copied text."""
    body = {"title": "Wi\x00fi", "content": "The router\x00 is behind the shelf.", "source": "a\x00b"}
    made = owner.post("/api/items", json=body)
    assert made.status_code == 201
    assert (made.json()["title"], made.json()["source"]) == ("Wifi", "ab")
    assert made.json()["content"] == "The router is behind the shelf."
    add("Hello", "The router is here.")
    assert events(visitor.post("/api/ask", json={"q": "the\x00 router?"}))[-1][0] == "done"
    assert visitor.post("/api/search", json={"q": "\x00router"}).status_code == 200
    assert visitor.post("/api/ask", json={"q": "a\x00"}).status_code == 422  # one real character is too short


@pytest.mark.parametrize("note_id", [0, -1, 2**31, 99999999999999999999])
def test_impossible_note_numbers_are_not_found(owner, note_id):
    assert owner.get(f"/api/items/{note_id}").status_code == 404
    assert owner.delete(f"/api/items/{note_id}").status_code == 404
    assert owner.post(f"/api/items/{note_id}/finish").status_code == 404


def test_half_an_emoji_does_not_break_anything(owner):
    """The question box stops at 500 characters, which can be the middle of an emoji."""
    body = b'{"content": "half \\ud83d here", "q": "half \\ud83d", "passcode": "\\ud83d"}'
    json_type = {"content-type": "application/json"}
    assert owner.post("/api/items", content=body, headers=json_type).json()["content"] == "half \ufffd here"
    assert events(owner.post("/api/ask?space=private", content=body, headers=json_type))[-1][0] == "done"
    assert owner.post("/api/session", content=body, headers=json_type).status_code == 401
