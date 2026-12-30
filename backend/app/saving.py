"""Save a note: get its text, store it, then let the model describe and embed it.

The note is kept even when Gemini is down. It is marked 'pending', word search already
finds it, and finish() completes it later.
"""

from app import db
from app.chunking import chunk_text
from app.fetch import fetch_page
from app.llm import LLMUnavailable, get_llm
from app.models import Item, ItemCreate


def embedding_input(title: str, chunk: str) -> str:
    """A chunk from the middle of a note says "it" and "the service"; the title says what those are."""
    return f"{title}\n\n{chunk}"


def _embed(title: str, texts: list[str], space: str) -> list[list[float]]:
    return get_llm().embed([embedding_input(title, t) for t in texts], space, "note")


def save(payload: ItemCreate, space: str) -> Item:
    """Raises FetchError when a link cannot be read, ValueError when there is nothing to save."""
    title, content = (payload.title or "").strip(), (payload.content or "").strip()
    if payload.type == "url" and not content:
        if not payload.source:
            raise ValueError("Add the link you want to save.")
        page = fetch_page(payload.source)
        title, content = title or page.title, page.text
    if not content:
        raise ValueError("Write something to save.")

    llm = get_llm()
    summary, tags, subject, vectors, status = None, [], None, None, "pending"
    try:
        about = llm.enrich(content, space)
        title, summary, tags, subject = title or about.title, about.summary, about.tags, about.subject
    except LLMUnavailable:
        title = title or content.splitlines()[0][:80]
    slices = chunk_text(content)
    if summary is not None:
        try:
            vectors = _embed(title, [s.text for s in slices], space)
            status = "ready"
        except LLMUnavailable:
            pass
    item = Item(
        space=space, type=payload.type, title=title[:200], content=content,
        source=payload.source, summary=summary, tags=tags, subject=subject, status=status,
    )  # fmt: skip
    return db.add_item(item, slices, vectors)


def finish(item: Item) -> None:
    """Complete a pending note. Raises LLMUnavailable if the model is still down."""
    if item.summary is None:
        about = get_llm().enrich(item.content, item.space)
        item.summary, item.tags, item.subject = about.summary, about.tags, about.subject
    vectors = _embed(item.title, db.chunk_texts(item.id), item.space)
    db.finish_item(item, vectors)
