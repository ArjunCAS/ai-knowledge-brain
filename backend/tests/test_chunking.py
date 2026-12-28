from app.chunking import MAX_CHARS, chunk_text, sentence_spans


def test_short_note_is_one_chunk():
    assert [c.text for c in chunk_text("One. Two.")] == ["One. Two."]


def test_empty_note_has_no_chunks():
    assert chunk_text("  \n ") == []


def test_chunks_are_exact_slices_and_cover_every_sentence():
    text = "\n\n".join(" ".join(f"Paragraph {p} sentence {s} says something." for s in range(8)) for p in range(9))
    chunks = chunk_text(text)
    assert len(chunks) > 3
    for c in chunks:
        assert text[c.start : c.start + len(c.text)] == c.text
        assert len(c.text) <= MAX_CHARS
    for start, end in sentence_spans(text):
        assert any(c.start <= start and end <= c.start + len(c.text) for c in chunks)


def test_neighbours_overlap_when_there_is_no_paragraph_to_break_at():
    text = " ".join(f"Sentence number {n} is here." for n in range(100))
    chunks = chunk_text(text)
    for a, b in zip(chunks, chunks[1:]):
        assert a.start < b.start < a.start + len(a.text)


def test_text_without_sentences_is_cut_hard():
    chunks = chunk_text("x" * (2 * MAX_CHARS + 70))
    assert [len(c.text) for c in chunks] == [MAX_CHARS, MAX_CHARS, 70]


def test_no_chunk_only_repeats_the_previous_one():
    text = " ".join(["Short one."] * 60 + ["y" * (MAX_CHARS - 20) + "."] + ["Tail."])
    chunks = chunk_text(text)
    for a, b in zip(chunks, chunks[1:]):
        assert b.start + len(b.text) > a.start + len(a.text)
