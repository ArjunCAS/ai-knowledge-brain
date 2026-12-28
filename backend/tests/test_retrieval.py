import pytest

from app.retrieval import Passage, by_words, fuse, pick, retrieve, words_weight


def p(chunk_id, item_id=None, **ranks):
    return Passage(chunk_id=chunk_id, item_id=item_id or chunk_id, title="", text="", start=0, **ranks)


def test_fusion_prefers_what_both_searches_found():
    meaning = [p(1, meaning_rank=1), p(2, meaning_rank=2)]
    words = [p(3, word_rank=1), p(2, word_rank=2)]
    assert [x.chunk_id for x in fuse(meaning, words, weight=1)] == [2, 1, 3]


def test_the_best_match_by_meaning_survives_noisy_words():
    meaning = [p(n, meaning_rank=n) for n in range(1, 21)]
    words = [p(n, word_rank=21 - n) for n in range(11, 21)]  # ten also-rans share common words
    top = [x.chunk_id for x in fuse(meaning, words, weight=0.5)][:12]
    assert 1 in top[:12] and fuse(meaning, words, weight=0)[0].chunk_id == 1


@pytest.mark.parametrize("q", ["What does PG-4107 mean?", "what is ef_search", "is a SEV1 bad?", "use toSignal here"])
def test_identifiers_make_exact_matches_count_more(q):
    assert words_weight(q) > words_weight("How do I roll back a bad release?")


def test_one_long_note_cannot_fill_the_prompt():
    ranked = [p(1, 10), p(2, 10), p(3, 10), p(4, 20)]
    assert [x.chunk_id for x in pick(ranked, k=3)] == [1, 2, 4]


def test_word_search_finds_codes_and_needs_only_some_words(add):
    add("Deploys", "If the build fails with E-RAIL-137 the container ran out of memory.")
    add("Cooking", "Boil the rice for ten minutes.")
    found = by_words("What on earth does error E-RAIL-137 mean?", "demo")
    assert [x.title for x in found] == ["Deploys"]


def test_question_made_of_stop_words_does_not_crash(add):
    add("Deploys", "Some text.")
    assert by_words("what is the", "demo") == []


def test_retrieve_never_crosses_spaces(add):
    add("Public", "The office wifi is slow.", "demo")
    add("Secret", "The office wifi password is hunter2.", "private")
    found = retrieve("office wifi password hunter2", "demo")
    assert {x.title for x in found.passages + found.candidates} == {"Public"}
