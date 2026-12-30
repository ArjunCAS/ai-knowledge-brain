"""Load the sample notes into the public demo. Run from backend/:  python -m demo.seed

Safe to run on every deploy: it does nothing when the notes, the chunking and the embedding
model are the same as last time. Summaries, tags and subjects are stored in notes.json, so
this only costs a few embedding requests.
"""

import hashlib
import json
import sys
from pathlib import Path

from sqlalchemy import text

from app import db
from app.chunking import chunk_text
from app.config import settings
from app.llm import get_llm
from app.models import Item
from app.saving import embedding_input

NOTES = Path(__file__).parent / "notes.json"


def fingerprint(notes: list[dict]) -> str:
    """Changes when anything that affects the stored rows changes."""
    pieces = [
        [n["title"], [c.text for c in chunk_text(n["content"])], n["summary"], n["tags"], n["subject"]] for n in notes
    ]
    raw = json.dumps([get_llm().embed_model, settings.embed_dim, pieces], ensure_ascii=False)
    return hashlib.sha256(raw.encode()).hexdigest()[:16]


def seed(force: bool = False) -> str:
    notes = json.loads(NOTES.read_text(encoding="utf-8"))
    version = fingerprint(notes)
    db.init_db()
    if db.get_setting("demo_version") == version and not force:
        return f"demo is up to date ({len(notes)} notes)"

    # Embed everything first: if Gemini fails here, the old demo stays as it was.
    slices = [chunk_text(n["content"]) for n in notes]
    inputs = [embedding_input(n["title"], s.text) for n, parts in zip(notes, slices) for s in parts]
    vectors = iter(get_llm().embed(inputs, "demo", "note"))

    with db.engine.begin() as conn:
        conn.execute(text("DELETE FROM item WHERE space = 'demo'"))
    for note, parts in zip(notes, slices):
        item = Item(
            space="demo", title=note["title"], content=note["content"],
            summary=note["summary"], tags=note["tags"], subject=note["subject"],
        )  # fmt: skip
        db.add_item(item, parts, [next(vectors) for _ in parts])
    db.set_setting("demo_version", version)
    return f"demo loaded: {len(notes)} notes, {len(inputs)} passages"


if __name__ == "__main__":
    print(seed(force="--force" in sys.argv))
