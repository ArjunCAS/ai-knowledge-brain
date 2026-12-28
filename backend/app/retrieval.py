"""Find the passages that can answer a question.

Two searches run over the same chunks:
  - by meaning: cosine distance between embeddings. Finds paraphrases.
  - by words: Postgres full-text search. Finds exact names, codes and settings.

Their scores are not comparable (cosine is 0-1, text rank is open-ended), so they are
merged by position with reciprocal rank fusion: score = sum of weight / (60 + rank).

The weights matter. With equal weights, hybrid search did worse than meaning alone on
ordinary questions, because common words pull in noise. So word search counts half,
unless the question contains an identifier such as PG-4107 or ef_search. Embeddings blur
those together, and then the exact match should win. See evals/RESULTS.md.
"""

import re
import time
from collections import Counter
from dataclasses import asdict, dataclass, field

from sqlalchemy import text

from app.db import engine
from app.llm import get_llm

CANDIDATES = 20  # taken from each search before merging
PER_ITEM = 2  # so one long note cannot fill the whole prompt
RRF_K = 60  # from the original RRF paper; damps the gap between rank 1 and rank 2
WORDS_WEIGHT = 0.5
WORDS_WEIGHT_IDENTIFIER = 2.0

# Letters mixed with digits (PG-4107, SEV1), snake_case or camelCase.
_IDENTIFIER = re.compile(
    r"\b(?:[A-Za-z]+[-_.]?\d[\w.-]*|\d+[-_.]?[A-Za-z][\w.-]*|\w+_\w+|[a-z]+[A-Z]\w*)\b"
)


@dataclass
class Passage:
    chunk_id: int
    item_id: int
    title: str
    text: str
    start: int
    similarity: float | None = None  # cosine, when found by meaning
    meaning_rank: int | None = None
    word_rank: int | None = None
    score: float = 0.0  # fused

    def as_dict(self) -> dict:
        return asdict(self)


@dataclass
class Retrieved:
    passages: list[Passage]  # what the model gets to read
    candidates: list[Passage]  # everything considered, best first
    timings: dict[str, int] = field(default_factory=dict)  # milliseconds per step


_COLUMNS = "c.id AS chunk_id, c.item_id, i.title, c.text, c.start"

_BY_MEANING = text(f"""
    SELECT {_COLUMNS}, 1 - (c.embedding <=> CAST(:qv AS vector)) AS similarity
    FROM chunk c JOIN item i ON i.id = c.item_id
    WHERE c.space = :space AND c.embedding IS NOT NULL
    ORDER BY c.embedding <=> CAST(:qv AS vector), c.id
    LIMIT :limit
""")

# plainto_tsquery joins words with AND, but a question rarely repeats a note's every word,
# so turn it into OR and let ts_rank_cd sort by how many matched and how close together.
_BY_WORDS = text(f"""
    WITH q AS (SELECT CAST(replace(CAST(plainto_tsquery('english', :q) AS text), ' & ', ' | ') AS tsquery) AS words)
    SELECT {_COLUMNS}
    FROM q, chunk c JOIN item i ON i.id = c.item_id
    WHERE c.space = :space AND c.ts @@ q.words
    ORDER BY ts_rank_cd(c.ts, q.words) DESC, c.id
    LIMIT :limit
""")


def vector_literal(vector: list[float]) -> str:
    return "[" + ",".join(map(repr, vector)) + "]"


def by_meaning(query_vector: list[float], space: str, limit: int = CANDIDATES) -> list[Passage]:
    with engine.connect() as conn:
        rows = conn.execute(_BY_MEANING, {"qv": vector_literal(query_vector), "space": space, "limit": limit})
        return [Passage(**row, meaning_rank=n) for n, row in enumerate(rows.mappings(), start=1)]


def by_words(question: str, space: str, limit: int = CANDIDATES) -> list[Passage]:
    with engine.connect() as conn:
        rows = conn.execute(_BY_WORDS, {"q": question, "space": space, "limit": limit})
        return [Passage(**row, word_rank=n) for n, row in enumerate(rows.mappings(), start=1)]


def words_weight(question: str) -> float:
    return WORDS_WEIGHT_IDENTIFIER if _IDENTIFIER.search(question) else WORDS_WEIGHT


def fuse(meaning: list[Passage], words: list[Passage], weight: float) -> list[Passage]:
    """Weighted reciprocal rank fusion. `weight` is how much word search counts."""
    merged = {p.chunk_id: p for p in meaning}
    for p in words:
        if p.chunk_id in merged:
            merged[p.chunk_id].word_rank = p.word_rank
        else:
            merged[p.chunk_id] = p
    for p in merged.values():
        p.score = (1 / (RRF_K + p.meaning_rank) if p.meaning_rank else 0) + (
            weight / (RRF_K + p.word_rank) if p.word_rank else 0
        )
    return sorted(merged.values(), key=lambda p: (-p.score, p.chunk_id))


def pick(ranked: list[Passage], k: int, per_item: int = PER_ITEM) -> list[Passage]:
    """The top k, with at most per_item passages from any one note."""
    used: Counter[int] = Counter()
    out = []
    for p in ranked:
        if used[p.item_id] < per_item:
            used[p.item_id] += 1
            out.append(p)
        if len(out) == k:
            break
    return out


def search(question: str, query_vector: list[float], space: str) -> list[Passage]:
    """Both searches, merged, best first."""
    return fuse(by_meaning(query_vector, space), by_words(question, space), words_weight(question))


def retrieve(question: str, space: str, k: int = 5) -> Retrieved:
    t0 = time.perf_counter()
    query_vector = get_llm().embed([question], space, "query")[0]
    t1 = time.perf_counter()
    ranked = search(question, query_vector, space)
    t2 = time.perf_counter()
    timings = {"embed_ms": round((t1 - t0) * 1000), "search_ms": round((t2 - t1) * 1000)}
    return Retrieved(pick(ranked, k), ranked, timings)
