"""Score retrieval on the eval set. Run from backend/: python -m evals.run_eval"""

import json
import os
from collections import defaultdict

os.environ["DATABASE_URL"] = "sqlite:///eval.db"  # must come BEFORE importing app

from app.main import retrieve  # noqa: E402

QUESTIONS_FILE = "evals/questions.json"
K = 3


def rank_of(expected: str, titles: list[str]) -> int | None:
    """1-based position of the expected title in the results, or None if it's missing."""
    if expected in titles:
        return titles.index(expected) + 1
    return None


def main():
    with open(QUESTIONS_FILE, encoding="utf-8") as f:
        questions = json.load(f)

    hits1 = hits_k = 0
    rr_total = 0.0
    by_kind = defaultdict(lambda: [0, 0])  # kind -> [hits, total]

    for q in questions:
        titles = [item.title for item in retrieve(q["question"], K)]
        rank = rank_of(q["expected"], titles)

        if rank is not None:
            hits_k += 1
            rr_total += 1 / rank
            by_kind[q["kind"]][0] += 1
        if rank == 1:
            hits1 += 1
        by_kind[q["kind"]][1] += 1

        mark = "OK  " if rank else "MISS"
        print(f"{mark} rank={rank}  {q['question'][:60]}")
        if not rank:
            print(f"     expected: {q['expected']}\n     got:      {titles}")

    n = len(questions)
    print(f"\nhit@1 {hits1}/{n}   hit@{K} {hits_k}/{n}   MRR {rr_total / n:.2f}")
    for kind, (hit, total) in by_kind.items():
        print(f"  {kind:<10} hit@{K} {hit}/{total}")


if __name__ == "__main__":
    main()
