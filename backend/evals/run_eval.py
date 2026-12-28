"""Score retrieval through the real database. Run from backend/:

python -m evals.seed          once, or after changing notes or chunking
python -m evals.run_eval      meaning only, words only, and both merged
python -m evals.run_eval heldout.json
"""

import sys

from app.config import settings
from app.retrieval import Passage, by_meaning, by_words, fuse, pick, search
from evals.embedding_cache import embed
from evals.scoring import load_questions, rank_of, score
from evals.seed import SPACE

K = 5


def rankings(question: str) -> dict[str, list[Passage]]:
    vector = embed([question], settings.embed_dim)[0]
    return {
        "meaning": by_meaning(vector, SPACE),
        "words": by_words(question, SPACE),
        "equal weights": fuse(by_meaning(vector, SPACE), by_words(question, SPACE), weight=1),
        "hybrid": search(question, vector, SPACE),
    }


def main():
    files = [a for a in sys.argv[1:] if a.endswith(".json")]
    questions = load_questions(file=files[0] if files else "questions.json")
    ranks: dict[str, list] = {"meaning": [], "words": [], "equal weights": [], "hybrid": []}
    for q in questions:
        for mode, ranked in rankings(q["question"]).items():
            ranks[mode].append((q, rank_of(q["evidence"], [p.text for p in pick(ranked, K)])))

    print(f"{'':<15}{'hit@1':>7}{'hit@3':>7}{'hit@5':>7}{'MRR':>8}   of {len(questions)}")
    for mode, rows in ranks.items():
        s = score(rows, K)["all"]
        print(f"{mode:<15}{s['hit@1']:>7}{s['hit@3']:>7}{s['hit@5']:>7}{s['mrr']:>8.3f}")

    print("\nHybrid, not ranked first:")
    for (q, rank), (_, m), (_, w) in zip(ranks["hybrid"], ranks["meaning"], ranks["words"]):
        if rank != 1 or "-v" in sys.argv:
            print(f"  rank {rank or '-'} (meaning {m or '-'}, words {w or '-'})  {q['question']}")


if __name__ == "__main__":
    main()
