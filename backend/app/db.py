"""Database engine + CRUD helpers (Postgres with pgvector, through SQLModel).

Every query that reads notes takes a `space`. That argument is what keeps private
notes out of the public demo, so it is never optional here.
"""

import ssl
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, func, text
from sqlalchemy.engine import make_url
from sqlmodel import Session, SQLModel, create_engine, select

from app.chunking import Slice
from app.config import settings
from app.models import Chunk, Item, LlmCall, Setting


def _make_engine(url: str):
    """Accept the postgres:// URL that hosts hand out and run it on the pg8000 driver.

    pg8000 is pure Python: psycopg's compiled DLL is blocked on some Windows setups.
    It takes an SSL context instead of libpq's ?sslmode=... query options.
    """
    parsed = make_url(url)
    wants_ssl = parsed.query.get("sslmode", "disable") not in ("disable", "allow", "prefer")
    parsed = parsed.set(drivername="postgresql+pg8000", query={})
    connect_args = {"ssl_context": ssl.create_default_context()} if wants_ssl else {}
    # pre_ping: free hosts drop idle connections, so check one before using it.
    return create_engine(parsed, connect_args=connect_args, pool_pre_ping=True, pool_recycle=280)


engine = _make_engine(settings.database_url)

MAX_ID = 2**31 - 1  # Postgres INTEGER. Asking for a bigger id is an error there, not an empty result.


def init_db() -> None:
    """Create the extension, tables and indexes. Safe to call repeatedly."""
    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
    SQLModel.metadata.create_all(engine)
    with engine.begin() as conn:
        conn.execute(text("CREATE INDEX IF NOT EXISTS chunk_ts_idx ON chunk USING gin (ts)"))
        # create_all makes missing tables, but never changes one that already exists.
        conn.execute(text("ALTER TABLE item ADD COLUMN IF NOT EXISTS subject VARCHAR"))


# --- items -----------------------------------------------------------------


def add_item(item: Item, slices: list[Slice], vectors: list[list[float]] | None) -> Item:
    """Save a note and its chunks in one transaction. vectors=None means not embedded yet."""
    with Session(engine, expire_on_commit=False) as session:
        session.add(item)
        session.flush()  # assigns item.id, which the chunks point at
        for n, piece in enumerate(slices):
            session.add(
                Chunk(
                    item_id=item.id,
                    space=item.space,
                    position=n,
                    start=piece.start,
                    text=piece.text,
                    embedding=vectors[n] if vectors else None,
                    ts=func.to_tsvector("english", f"{item.title}\n{piece.text}"),
                )
            )
        session.commit()
    return item


def finish_item(item: Item, vectors: list[list[float]]) -> None:
    """Fill in what was missing on a 'pending' note."""
    with Session(engine) as session:
        saved = session.get_one(Item, item.id)
        saved.summary, saved.tags, saved.subject, saved.status = item.summary, item.tags, item.subject, "ready"
        chunks = session.exec(select(Chunk).where(Chunk.item_id == item.id).order_by(Chunk.position))
        for chunk, vector in zip(chunks.all(), vectors, strict=True):
            chunk.embedding = vector
        session.commit()


def list_items(space: str) -> list[Item]:
    with Session(engine) as session:
        query = select(Item).where(Item.space == space).order_by(Item.created_at.desc(), Item.id.desc())
        return list(session.exec(query).all())


def get_item(item_id: int, space: str) -> Item | None:
    if item_id > MAX_ID:
        return None
    with Session(engine) as session:
        return session.exec(select(Item).where(Item.id == item_id, Item.space == space)).first()


def delete_item(item_id: int, space: str) -> bool:
    if item_id > MAX_ID:
        return False
    with Session(engine) as session:
        gone = session.exec(delete(Item).where(Item.id == item_id, Item.space == space))
        session.commit()
        return gone.rowcount > 0


def chunk_texts(item_id: int) -> list[str]:
    with Session(engine) as session:
        query = select(Chunk.text).where(Chunk.item_id == item_id).order_by(Chunk.position)
        return list(session.exec(query).all())


def get_setting(key: str) -> str | None:
    with Session(engine) as session:
        row = session.get(Setting, key)
        return row.value if row else None


def set_setting(key: str, value: str) -> None:
    with Session(engine) as session:
        session.merge(Setting(key=key, value=value))
        session.commit()


# --- llm call log ----------------------------------------------------------


def add_llm_call(call: LlmCall) -> None:
    with Session(engine) as session:
        session.add(call)
        session.commit()


def list_llm_calls(limit: int = 5000) -> list[LlmCall]:
    with Session(engine) as session:
        query = select(LlmCall).order_by(LlmCall.created_at.desc()).limit(limit)
        return list(session.exec(query).all())


def answers_last_24h(space: str) -> int:
    """How many answers this space has used today. Survives restarts, unlike a counter."""
    since = datetime.now(UTC) - timedelta(hours=24)
    with Session(engine) as session:
        query = select(func.count()).where(
            LlmCall.space == space, LlmCall.operation == "answer", LlmCall.created_at > since
        )
        return session.exec(query).one()
