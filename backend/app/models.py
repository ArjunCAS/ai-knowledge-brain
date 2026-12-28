"""Data + API models.

A SQLModel class with table=True is a SQLAlchemy table AND a Pydantic model at once.

An Item is what you saved. A Chunk is a slice of it: small enough to embed well,
and what search and the answer prompt actually work with.
"""

from datetime import datetime, timezone
from typing import Any, Literal, Optional

from pgvector.sqlalchemy import Vector
from sqlalchemy import Column, DateTime, ForeignKey, Integer
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR
from sqlmodel import Field, SQLModel

from app.config import settings

Space = Literal["demo", "private"]


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _created_at() -> Any:
    return Field(default_factory=_now, sa_column=Column(DateTime(timezone=True), nullable=False))


class Item(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    space: str = Field(index=True)  # 'demo' (public, read-only) or 'private'
    type: str = "note"  # 'note' or 'url'
    title: str
    content: str
    source: Optional[str] = None  # the URL, when type == 'url'
    summary: Optional[str] = None
    tags: list[str] = Field(default_factory=list, sa_column=Column(JSONB, nullable=False))
    # 'pending' = saved, but Gemini failed before it was summarised and embedded.
    status: str = "ready"
    created_at: datetime = _created_at()


class Chunk(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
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

    id: Optional[int] = Field(default=None, primary_key=True)
    created_at: datetime = _created_at()
    operation: str  # enrich | embed | embed_query | answer
    space: Optional[str] = None  # who it was for; the demo's daily limit counts these
    model: str
    latency_ms: int  # whole call, including any retry waits
    first_token_ms: Optional[int] = None  # streaming only: time until text appears
    input_tokens: Optional[int] = None
    output_tokens: Optional[int] = None  # the visible answer
    thinking_tokens: Optional[int] = None  # hidden reasoning, billed as output
    ok: bool = True
    error: Optional[str] = None
    prompt: Optional[str] = None  # only stored when LOG_LLM_TEXT is on
    response: Optional[str] = None


class Setting(SQLModel, table=True):
    """Small facts the app keeps about itself, such as which demo notes are loaded."""

    key: str = Field(primary_key=True)
    value: str


class ItemCreate(SQLModel):
    """What clients send to POST /api/items: a note needs content, a url needs source."""

    type: Literal["note", "url"] = "note"
    title: Optional[str] = Field(default=None, max_length=200)
    content: Optional[str] = Field(default=None, max_length=settings.max_note_chars)
    source: Optional[str] = Field(default=None, max_length=2000)


class ItemSummary(SQLModel):
    """An item without its full text, for lists."""

    id: int
    type: str
    title: str
    source: Optional[str]
    summary: Optional[str]
    tags: list[str]
    status: str
    created_at: datetime


class ItemDetail(ItemSummary):
    content: str


class SessionCreate(SQLModel):
    passcode: str = Field(max_length=200)
