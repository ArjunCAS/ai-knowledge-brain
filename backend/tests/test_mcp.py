import pytest

import mcp_server
from app import saving
from app.models import ItemCreate


@pytest.fixture
def notes():
    saving.save(ItemCreate(type="note", title="Wifi", content="The wifi router is behind the bookshelf."), "private")
    saving.save(ItemCreate(type="note", title="Sample", content="The wifi router is in the demo lobby."), "demo")


def test_search_stays_in_its_own_space(notes, monkeypatch):
    assert "bookshelf" in mcp_server.search_notes("wifi router")
    assert "lobby" not in mcp_server.search_notes("wifi router")
    monkeypatch.setattr(mcp_server, "SPACE", "demo")
    assert "bookshelf" not in mcp_server.search_notes("wifi router")


def test_notes_are_handed_over_as_untrusted_text(notes):
    assert mcp_server.search_notes("wifi router").startswith(mcp_server.UNTRUSTED)
    assert mcp_server.read_note(1).startswith(mcp_server.UNTRUSTED)


def test_reading_a_note_from_the_other_space_finds_nothing(notes):
    assert mcp_server.read_note(2) == "There is no note 2."


def test_saving(monkeypatch):
    assert mcp_server.save_note(text="Dentist on Friday.").startswith("Saved as note 1")
    assert mcp_server.save_note(url="http://127.0.0.1/admin").startswith("Not saved:")
    assert mcp_server.save_note().startswith("Not saved:")
    monkeypatch.setattr(mcp_server, "SPACE", "demo")
    assert mcp_server.save_note(text="x") == "The sample notes are read-only."
