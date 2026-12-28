"""Place notes on a 2-D chart so that close together means close in meaning.

Each note is the average of its chunk embeddings. Postgres computes how similar every
pair of notes is; classical MDS (PCA on that similarity table) then finds the two
directions that keep those similarities best. 768 dimensions squeezed into 2 loses a lot,
so the chart is for finding your way around. Search never uses it.
"""

from collections import defaultdict
from dataclasses import dataclass

from sqlalchemy import text

from app.db import engine
from app.retrieval import vector_literal

MAX_NOTES = 300  # the newest ones; the work grows with the square of this
MAX_REGIONS = 7

_NOTE_VECTORS = """
    WITH note AS (
        SELECT c.item_id, avg(c.embedding) AS v FROM chunk c
        WHERE c.space = :space AND c.embedding IS NOT NULL
        GROUP BY c.item_id ORDER BY c.item_id DESC LIMIT :max
    )
"""
_PAIRS = text(f"""{_NOTE_VECTORS}
    SELECT a.item_id, b.item_id, 1 - (a.v <=> b.v) FROM note a JOIN note b ON a.item_id <= b.item_id""")
_TO_QUERY = text(f"{_NOTE_VECTORS} SELECT item_id, 1 - (v <=> CAST(:qv AS vector)) FROM note")
_NOTES = text("SELECT id, title, tags FROM item WHERE space = :space")
_VERSION = text("SELECT count(*), coalesce(max(id), 0) FROM chunk WHERE space = :space AND embedding IS NOT NULL")


@dataclass
class Layout:
    version: tuple
    ids: list[int]
    axes: list[tuple[list[float], float]]  # the top two (eigenvector, eigenvalue)
    row_means: list[float]
    grand_mean: float

    def points(self) -> dict[int, tuple[float, float]]:
        (v1, l1), (v2, l2) = self.axes
        return {i: (v1[n] * l1**0.5, v2[n] * l2**0.5) for n, i in enumerate(self.ids)}

    def project(self, similarity: dict[int, float]) -> tuple[float, float]:
        """Where something new lands, given how similar it is to every note."""
        row = [similarity.get(i, 0.0) for i in self.ids]
        mean = sum(row) / len(row)
        centred = [s - mean - m + self.grand_mean for s, m in zip(row, self.row_means)]
        x, y = (sum(a * b for a, b in zip(axis, centred)) / size**0.5 if size > 0 else 0.0 for axis, size in self.axes)
        return x, y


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


_cache: dict[str, Layout] = {}


def layout(space: str) -> Layout | None:
    with engine.connect() as conn:
        version = tuple(conn.execute(_VERSION, {"space": space}).one())
        if space in _cache and _cache[space].version == version:
            return _cache[space]
        pairs = conn.execute(_PAIRS, {"space": space, "max": MAX_NOTES}).all()
    ids = sorted({a for a, _, _ in pairs})
    if len(ids) < 3:  # two notes do not make a map
        return None
    at = {item_id: n for n, item_id in enumerate(ids)}
    sim = [[0.0] * len(ids) for _ in ids]
    for a, b, s in pairs:
        sim[at[a]][at[b]] = sim[at[b]][at[a]] = s
    means = [sum(row) / len(ids) for row in sim]
    grand = sum(means) / len(ids)
    centred = [[s - means[i] - means[j] + grand for j, s in enumerate(row)] for i, row in enumerate(sim)]
    first = _top_axis(centred, [])
    second = _top_axis(centred, [first[0]])
    _cache[space] = Layout(version, ids, [first, second], means, grand)
    return _cache[space]


def regions(points: dict[int, tuple[float, float]], tags: dict[int, list[str]]) -> list[dict]:
    """Name areas of the chart after tags whose notes sit close together."""
    groups: dict[str, list[int]] = defaultdict(list)
    for item_id in points:
        for tag in tags.get(item_id, []):
            groups[tag].append(item_id)
    xs, ys = [p[0] for p in points.values()], [p[1] for p in points.values()]
    width = max(max(xs) - min(xs), max(ys) - min(ys)) or 1.0

    ranked = []
    for tag, ids in groups.items():
        if not 2 <= len(ids) <= max(3, len(points) // 3):
            continue
        cx = sum(points[i][0] for i in ids) / len(ids)
        cy = sum(points[i][1] for i in ids) / len(ids)
        spread = sum(((points[i][0] - cx) ** 2 + (points[i][1] - cy) ** 2) ** 0.5 for i in ids) / len(ids)
        if spread < 0.16 * width:
            ranked.append((len(ids) * (1 - spread / width), tag, cx, cy, set(ids)))
    out, taken = [], []
    for _, tag, cx, cy, ids in sorted(ranked, key=lambda r: (-r[0], r[1])):
        too_close = any(((cx - o["x"]) ** 2 + (cy - o["y"]) ** 2) ** 0.5 < 0.14 * width for o in out)
        if too_close or any(len(ids & t) > len(ids) / 2 for t in taken):
            continue
        out.append({"label": tag, "x": round(cx, 4), "y": round(cy, 4)})
        taken.append(ids)
        if len(out) == MAX_REGIONS:
            break
    return out


def chart(space: str) -> dict:
    found = layout(space)
    if found is None:
        return {"points": [], "regions": []}
    with engine.connect() as conn:
        notes = {row.id: row for row in conn.execute(_NOTES, {"space": space})}
    points = {i: p for i, p in found.points().items() if i in notes}
    return {
        "points": [
            {"id": i, "title": notes[i].title, "x": round(x, 4), "y": round(y, 4)} for i, (x, y) in points.items()
        ],
        "regions": regions(points, {i: notes[i].tags for i in points}),
    }


def locate(query_vector: list[float], space: str) -> dict | None:
    """Where a question lands on the chart."""
    found = layout(space)
    if found is None:
        return None
    with engine.connect() as conn:
        params = {"space": space, "max": MAX_NOTES, "qv": vector_literal(query_vector)}
        similarity = {item_id: s for item_id, s in conn.execute(_TO_QUERY, params)}
    x, y = found.project(similarity)
    return {"x": round(x, 4), "y": round(y, 4)}
