"""Shared by the retrieval evals: load the questions and score a ranking.

A question counts as found only when a returned passage contains the exact sentence that
answers it (`evidence`). The right note is not enough: the model reads passages, not titles.
"""

import json
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).parent


def load_notes() -> list[dict]:
    return json.loads((HERE.parent / "demo" / "notes.json").read_text(encoding="utf-8"))


def load_questions(answerable: bool = True, file: str = "questions.json") -> list[dict]:
    """questions.json is for tuning. heldout.json was written after the settings were frozen."""
    rows = json.loads((HERE / file).read_text(encoding="utf-8"))
    return [q for q in rows if not answerable or q["expected"]]


def rank_of(evidence: str, passages: list[str]) -> int | None:
    return next((n for n, text in enumerate(passages, start=1) if evidence in text), None)


def score(ranks: list[tuple[dict, int | None]], k: int = 5) -> dict:
    def summary(rows):
        n = len(rows)
        return {
            "n": n,
            "hit@1": sum(r == 1 for _, r in rows),
            "hit@3": sum(bool(r and r <= 3) for _, r in rows),
            f"hit@{k}": sum(bool(r and r <= k) for _, r in rows),
            "mrr": round(sum(1 / r for _, r in rows if r) / n, 3),
        }

    groups = defaultdict(list)
    for q, r in ranks:
        groups[q["set"]].append((q, r))
    return {"all": summary(ranks), **{name: summary(rows) for name, rows in groups.items()}}
