"""Load the eval notes into the database under space 'eval'. Run from backend/: python -m evals.seed

The API only knows 'demo' and 'private', so eval notes can never show up in the app.
"""

from sqlalchemy import text

from app import db
from app.chunking import chunk_text
from app.config import settings
from app.models import Item
from app.saving import embedding_input
from evals.embedding_cache import embed
from evals.scoring import load_notes

SPACE = "eval"


def seed(notes: list[dict], space: str) -> None:
    db.init_db()
    with db.engine.begin() as conn:  # wipe first, so re-running never duplicates
        conn.execute(text("DELETE FROM item WHERE space = :s"), {"s": space})
    for note in notes:
        slices = chunk_text(note["content"])
        vectors = embed([embedding_input(note["title"], s.text) for s in slices], settings.embed_dim)
        db.add_item(Item(space=space, title=note["title"], content=note["content"]), slices, vectors)


def main():
    notes = load_notes()
    seed(notes, SPACE)
    print(f"{len(notes)} notes ready in space '{SPACE}'")


if __name__ == "__main__":
    main()
