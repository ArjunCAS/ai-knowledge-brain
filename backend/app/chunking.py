"""Split a note into overlapping chunks.

Why: one embedding for a long note averages all its topics together, so a fact
buried in paragraph six barely moves the vector. Smaller pieces keep their meaning.

Every chunk is an exact slice of the note (text == content[start:end]), so a quote
found in a chunk can be pointed at in the original.
"""

import re
from dataclasses import dataclass

MAX_CHARS = 500  # about 110 tokens; measured against 350, 700 and 900 in evals/RESULTS.md
OVERLAP_CHARS = 150  # repeated from the previous chunk, so a fact on the border survives
SENTENCE_END = re.compile(r"(?<=[.!?।])\s+|\n+")  # । ends a sentence in Hindi


@dataclass(frozen=True)
class Slice:
    start: int
    text: str


def sentence_spans(text: str) -> list[tuple[int, int]]:
    """(start, end) of each sentence or line, without the whitespace between them."""
    spans, pos = [], 0
    for gap in SENTENCE_END.finditer(text):
        if text[pos : gap.start()].strip():
            spans.append((pos, gap.start()))
        pos = gap.end()
    if text[pos:].strip():
        spans.append((pos, len(text)))
    return spans


def _pieces(text: str, max_chars: int) -> list[tuple[int, int]]:
    """Sentence spans, with anything longer than a whole chunk (code, tables) cut hard."""
    out = []
    for start, end in sentence_spans(text):
        while end - start > max_chars:
            out.append((start, start + max_chars))
            start += max_chars
        out.append((start, end))
    return out


def chunk_text(text: str, max_chars: int = MAX_CHARS, overlap: int = OVERLAP_CHARS) -> list[Slice]:
    pieces = _pieces(text, max_chars)
    chunks: list[Slice] = []
    i = 0
    while i < len(pieces):
        start = pieces[i][0]
        j = i  # last piece in this chunk
        while j + 1 < len(pieces) and pieces[j + 1][1] - start <= max_chars:
            j += 1
        if j + 1 < len(pieces):
            # Prefer to stop at a paragraph break, if one leaves the chunk at least half full.
            for k in range(j, i, -1):
                if pieces[k][1] - start < max_chars // 2:
                    break
                if "\n\n" in text[pieces[k][1] : pieces[k + 1][0]]:
                    j = k
                    break
        chunks.append(Slice(start, text[start : pieces[j][1]]))
        if j + 1 >= len(pieces):
            break
        # Step back over whole sentences to build the overlap, but always move forward.
        nxt = j + 1
        while nxt - 1 > i and pieces[j][1] - pieces[nxt - 1][0] <= overlap:
            nxt -= 1
        # If the next sentence no longer fits after the overlap, start clean instead of
        # emitting a chunk that only repeats what we already have.
        if pieces[j + 1][1] - pieces[nxt][0] > max_chars:
            nxt = j + 1
        i = nxt
    return chunks
