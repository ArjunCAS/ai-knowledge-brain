"""Data + API models.

A SQLModel class is a SQLAlchemy table AND a Pydantic model at once:
- `Item` (table=True) is the stored row.
- `ItemCreate` is the shape clients POST (the server fills id + created_at).
"""

from datetime import datetime, timezone
from typing import Optional

from sqlmodel import Field, SQLModel
from sqlalchemy import JSON, Column


class Item(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    type: str = "note"  # 'note' or 'url'
    title: str
    content: str
    source: Optional[str] = None  # the URL, when type == 'url'
    summary: Optional[str] = None
    tags: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    embedding: list[float] = Field(default_factory=list, sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class ItemCreate(SQLModel):
    """What clients send to POST /items."""

    type: str = "note"
    title: Optional[str] = None  # derived from content if omitted
    content: Optional[str] = None  # required for a note
    source: Optional[str] = None  # required for a url


class LlmCall(SQLModel, table=True):
    """One row per call to Gemini: what it cost and how long it took."""

    id: Optional[int] = Field(default=None, primary_key=True)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    operation: str  # summarize | tags | embed | answer | answer_stream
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
