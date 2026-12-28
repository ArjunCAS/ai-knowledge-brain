"""Embeddings for evals, kept on disk: the same text always gives the same vector,
so re-running an eval costs no quota.

Only full 3072-number vectors are stored. Gemini's shorter sizes are the first numbers of
the full one (checked: cosine 1.0), so every size can be cut from the same cache."""

import hashlib
import json
import math
import time
from pathlib import Path

import httpx2
from google import genai
from google.genai import errors, types

from app.config import settings

FILE = Path(__file__).parent / "cache" / "embeddings.jsonl"
BATCH = 20
FULL = 3072

_memory: dict[str, list[float]] = {}
_client: genai.Client | None = None


def _key(text: str, task: str | None) -> str:
    return hashlib.sha256(f"{settings.embed_model}|{FULL}|{task}|{text}".encode()).hexdigest()


def _shorten(v: list[float], dim: int) -> list[float]:
    """Cut to dim numbers and scale back to length 1, so dot product equals cosine."""
    v = v[:dim]
    size = math.sqrt(sum(x * x for x in v))
    return [x / size for x in v]


def _load() -> None:
    if not _memory and FILE.exists():
        for line in FILE.read_text(encoding="utf-8").splitlines():
            row = json.loads(line)
            _memory[row["k"]] = row["v"]


def embed(texts: list[str], dim: int, task: str | None = None) -> list[list[float]]:
    global _client
    _load()
    missing = [t for t in dict.fromkeys(texts) if _key(t, task) not in _memory]
    if missing:
        _client = _client or genai.Client(api_key=settings.gemini_api_key)
        FILE.parent.mkdir(exist_ok=True)
    for i in range(0, len(missing), BATCH):
        batch = missing[i : i + BATCH]
        config = types.EmbedContentConfig(output_dimensionality=FULL, task_type=task)
        for wait in (5, 20, 60, None):
            try:
                resp = _client.models.embed_content(model=settings.embed_model, contents=batch, config=config)
                break
            except (errors.APIError, httpx2.HTTPError) as e:
                code = getattr(e, "code", "no connection")
                if wait is None or code == 400:
                    raise
                print(f"  waiting {wait}s ({code})")
                time.sleep(wait)
        with FILE.open("a", encoding="utf-8") as f:
            for text, e in zip(batch, resp.embeddings, strict=True):
                k = _key(text, task)
                _memory[k] = [round(x, 7) for x in e.values]
                f.write(json.dumps({"k": k, "v": _memory[k]}) + "\n")
    return [_shorten(_memory[_key(t, task)], dim) for t in texts]
