"""Place notes on a map so that close together means close in meaning.

Each note is the average of its chunk embeddings. Postgres computes how similar every
pair of notes is; classical MDS (PCA on that similarity table) then finds the two
directions that keep those similarities best. 768 dimensions squeezed into 2 loses a lot,
so the map is for finding your way around. Which notes are closest comes from the real
similarities, and search never uses the map.
"""

from sqlalchemy import text

from app.db import engine

MAX_NOTES = 300  # the newest ones; the work grows with the square of this
NEAREST = 4

_PAIRS = text("""
    WITH note AS (
        SELECT c.item_id, avg(c.embedding) AS v FROM chunk c
        WHERE c.space = :space AND c.embedding IS NOT NULL
        GROUP BY c.item_id ORDER BY c.item_id DESC LIMIT :max
    )
    SELECT a.item_id, b.item_id, 1 - (a.v <=> b.v) FROM note a JOIN note b ON a.item_id <= b.item_id
""")
_VERSION = text("SELECT count(*), coalesce(max(id), 0) FROM chunk WHERE space = :space AND embedding IS NOT NULL")


def _top_axis(matrix: list[list[float]], known: list[list[float]]) -> tuple[list[float], float]:
    """Largest eigenvector by power iteration, ignoring directions already found."""
    n = len(matrix)
    v = [((i * 7919) % 101) / 101 - 0.5 for i in range(n)]  # fixed start: same notes, same chart
    size = 0.0
    for _ in range(200):
        for u in known:
            dot = sum(a * b for a, b in zip(v, u))
            v = [a - dot * b for a, b in zip(v, u)]
        w = [sum(a * b for a, b in zip(row, v)) for row in matrix]
        size = sum(a * a for a in w) ** 0.5
        if size < 1e-9:
            return [0.0] * n, 0.0
        w = [a / size for a in w]
        moved = max(abs(a - b) for a, b in zip(v, w))
        v = w
        if moved < 1e-7:
            break
    if max(v, key=abs) < 0:  # an axis has no natural direction, so pick one and keep it
        v = [-a for a in v]
    return v, size


def layout(ids: list[int], sim: list[list[float]]) -> list[dict]:
    """[{id, x, y, near}], from how similar every pair of notes is."""
    means = [sum(row) / len(ids) for row in sim]
    grand = sum(means) / len(ids)
    centred = [[s - means[i] - means[j] + grand for j, s in enumerate(row)] for i, row in enumerate(sim)]
    v1, l1 = _top_axis(centred, [])
    v2, l2 = _top_axis(centred, [v1])
    out = []
    for n, item_id in enumerate(ids):
        nearest = sorted((m for m in range(len(ids)) if m != n), key=lambda m: -sim[n][m])[:NEAREST]
        x, y = round(v1[n] * l1**0.5, 4), round(v2[n] * l2**0.5, 4)
        out.append({"id": item_id, "x": x, "y": y, "near": [ids[m] for m in nearest]})
    return out


_cache: dict[str, tuple[tuple, list[dict]]] = {}


def points(space: str) -> list[dict]:
    with engine.connect() as conn:
        version = tuple(conn.execute(_VERSION, {"space": space}).one())
        if space in _cache and _cache[space][0] == version:
            return _cache[space][1]
        pairs = conn.execute(_PAIRS, {"space": space, "max": MAX_NOTES}).all()
    ids = sorted({a for a, _, _ in pairs})
    if len(ids) < 3:  # two notes do not make a map
        return []
    at = {item_id: n for n, item_id in enumerate(ids)}
    sim = [[0.0] * len(ids) for _ in ids]
    for a, b, s in pairs:
        sim[at[a]][at[b]] = sim[at[b]][at[a]] = s
    _cache[space] = (version, layout(ids, sim))
    return _cache[space][1]
