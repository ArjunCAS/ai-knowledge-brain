"""Data + API models.

A SQLModel class with table=True is a SQLAlchemy table AND a Pydantic model at once.

An Item is what you saved. A Chunk is a slice of it: small enough to embed well,
and what search and the answer prompt actually work with.
"""

from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from pgvector.sqlalchemy import Vector
from pydantic import BeforeValidator
from sqlalchemy import Column, DateTime, ForeignKey, Integer
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR
from sqlmodel import Field, SQLModel

from app.config import settings

Space = Literal["demo", "private"]
# What a note is about. A fixed list, because the map gives each one its own colour.
Subject = Literal["operations", "databases", "systems", "web", "code", "security", "ai", "everyday"]


def clean_text(value: Any) -> Any:
    """Drop null characters, which Postgres cannot store, and put a replacement sign for half an emoji.

    Both arrive for real: nulls in badly copied text, and half an emoji when a length limit cuts through one.
    """
    if not isinstance(value, str):
        return value
    return value.replace("\x00", "").encode("utf-16-le", "surrogatepass").decode("utf-16-le", "replace")


CleanText = Annotated[str, BeforeValidator(clean_text)]


def _now() -> datetime:
    return datetime.now(UTC)


def _created_at() -> Any:
    return Field(default_factory=_now, sa_column=Column(DateTime(timezone=True), nullable=False))


class Item(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    space: str = Field(index=True)  # 'demo' (public, read-only) or 'private'
    type: str = "note"  # 'note' or 'url'
    title: str
    content: str
    source: str | None = None  # the URL, when type == 'url'
    summary: str | None = None
    tags: list[str] = Field(default_factory=list, sa_column=Column(JSONB, nullable=False))
    subject: str | None = None  # one of Subject, chosen along with the tags
    # 'pending' = saved, but Gemini failed before it was summarised and embedded.
    status: str = "ready"
    created_at: datetime = _created_at()


class Chunk(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    item_id: int = Field(
        sa_column=Column(Integer, ForeignKey("item.id", ondelete="CASCADE"), index=True, nullable=False)
    )
    space: str = Field(index=True)  # copied from the item, so search filters without a join
    position: int
    start: int  # text == item.content[start:start + len(text)], so quotes can be located
    text: str
    embedding: Any = Field(default=None, sa_column=Column(Vector(settings.embed_dim), nullable=True))
    ts: Any = Field(default=None, sa_column=Column(TSVECTOR, nullable=True))  # full-text index


class LlmCall(SQLModel, table=True):
    """One row per call to the model: what it cost and how long it took."""

    id: int | None = Field(default=None, primary_key=True)
    created_at: datetime = _created_at()
    operation: str  # enrich | embed | embed_query | answer
    space: str | None = None  # who it was for; the demo's daily limit counts these
    model: str
    latency_ms: int  # whole call, including any retry waits
    first_token_ms: int | None = None  # streaming only: time until text appears
    input_tokens: int | None = None
    output_tokens: int | None = None  # the visible answer
    thinking_tokens: int | None = None  # hidden reasoning, billed as output
    ok: bool = True
    error: str | None = None
    prompt: str | None = None  # only stored when LOG_LLM_TEXT is on
    response: str | None = None


class Setting(SQLModel, table=True):
    """Small facts the app keeps about itself, such as which demo notes are loaded."""

    key: str = Field(primary_key=True)
    value: str


class ItemCreate(SQLModel):
    """What clients send to POST /api/items: a note needs content, a url needs source."""

    type: Literal["note", "url"] = "note"
    title: CleanText | None = Field(default=None, max_length=200)
    content: CleanText | None = Field(default=None, max_length=settings.max_note_chars)
    source: CleanText | None = Field(default=None, max_length=2000)


class ItemSummary(SQLModel):
    """An item without its full text, for lists."""

    id: int
    type: str
    title: str
    source: str | None
    summary: str | None
    tags: list[str]
    subject: str | None
    status: str
    created_at: datetime


class ItemDetail(ItemSummary):
    content: str


class SessionCreate(SQLModel):
    passcode: CleanText = Field(max_length=200)
