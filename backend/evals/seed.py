"""Load the eval notes into eval.db (never brain.db). Run from backend/: python -m evals.seed"""

import json
import os

os.environ["DATABASE_URL"] = "sqlite:///eval.db"  # must come BEFORE importing app.db

from sqlmodel import SQLModel  # noqa: E402
from app.api import embed  # noqa: E402
from app.db import add_item, engine, init_db  # noqa: E402
from app.models import Item  # noqa: E402

NOTES_FILE = "evals/notes.json"


def main():
    SQLModel.metadata.drop_all(engine)  # wipe the tables so re-running never duplicates
    init_db()

    with open(NOTES_FILE, encoding="utf-8") as f:
        notes = json.load(f)

    for i, note in enumerate(notes, start=1):
        item = Item(
            type="note",
            title=note["title"],
            content=note["content"],
            embedding=embed(note["content"]),
        )
        add_item(item)
        print(f"{i}/{len(notes)}  {note['title']}")


if __name__ == "__main__":
    main()
