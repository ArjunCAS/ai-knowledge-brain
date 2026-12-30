"""Write the summary, tags and subject of any sample note that has none. Run from backend/:  python -m demo.describe

They are saved in notes.json and committed, so a deploy never has to generate them. Notes that
already have a summary are skipped, so a run that hits the free quota can be continued.
"""

import json

from app import db
from app.llm import LLMUnavailable, get_llm
from demo.seed import NOTES


def describe() -> None:
    db.init_db()
    notes = json.loads(NOTES.read_text(encoding="utf-8"))
    for note in notes:
        if note.get("summary"):
            continue
        try:
            made = get_llm().enrich(f"{note['title']}\n\n{note['content']}", "demo")
        except LLMUnavailable as e:
            print(f"stopped at {note['title']!r}: {e}")
            break
        note["summary"], note["tags"], note["subject"] = made.summary, made.tags, made.subject
        NOTES.write_text(json.dumps(notes, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"{sum(1 for n in notes if n.get('summary'))} of {len(notes)} notes have a summary")


if __name__ == "__main__":
    describe()
