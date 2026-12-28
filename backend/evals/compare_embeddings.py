"""Which way of embedding notes finds the answers best? Meaning search only, in memory.

Run from backend/:  python -m evals.compare_embeddings
Changes one thing at a time from the row above it.
"""

import math

from app.chunking import chunk_text
from app.saving import embedding_input
from evals.embedding_cache import embed
from evals.scoring import load_notes, load_questions, rank_of, score

# Fair comparison: more text always finds more, so ask what a fixed amount of context finds.
BUDGETS = (1000, 2000, 3000)


def run(name: str, *, chunked: bool, titled: bool, dim: int, tasks: bool, max_chars: int = 900) -> dict:
    texts, inputs = [], []
    for note in load_notes():
        pieces = [c.text for c in chunk_text(note["content"], max_chars)] if chunked else [note["content"]]
        texts += pieces
        inputs += [embedding_input(note["title"], p) if titled else p for p in pieces]
    questions = load_questions()
    docs = embed(inputs, dim, "RETRIEVAL_DOCUMENT" if tasks else None)
    asks = embed([q["question"] for q in questions], dim, "RETRIEVAL_QUERY" if tasks else None)
    ranks, cost = [], []  # cost = characters of context sent before the answer is included
    for q, a in zip(questions, asks):
        order = sorted(range(len(docs)), key=lambda i: -sum(x * y for x, y in zip(a, docs[i])))
        ranked = [texts[i] for i in order]
        rank = rank_of(q["evidence"], ranked)
        ranks.append((q, rank if rank and rank <= 10 else None))
        cost.append(sum(map(len, ranked[:rank])) if rank else math.inf)
    result = score(ranks)
    sets = " ".join(
        f"{s}: {result[s]['hit@1']:>2}/{result[s]['hit@3']:>2}/{result[s]['hit@5']:>2} of {result[s]['n']} |"
        for s in ("short", "long")
    )
    within = [sum(c <= budget for c in cost) for budget in BUDGETS]
    print(f"{name:<32} {sets} {within[0]:>4} {within[1]:>6} {within[2]:>6}   {len(texts)} pieces")
    return {"ranks": ranks, **result}


def main():
    print("hit@1/hit@3/hit@5 per set, then answers found within 1000/2000/3000 characters (of 49)\n")
    run("whole notes, 3072 dims", chunked=False, titled=False, dim=3072, tasks=False)
    run("+ chunks", chunked=True, titled=False, dim=3072, tasks=False)
    run("+ title on every chunk", chunked=True, titled=True, dim=3072, tasks=False)
    run("+ 768 dims", chunked=True, titled=True, dim=768, tasks=False)
    run("+ query/document task types", chunked=True, titled=True, dim=768, tasks=True)
    print()
    for size in (350, 500, 700, 900):
        run(f"768 dims, {size}-char chunks", chunked=True, titled=True, dim=768, tasks=False, max_chars=size)


if __name__ == "__main__":
    main()
