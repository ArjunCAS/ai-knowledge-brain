"""Database engine + CRUD helpers (SQLAlchemy runs under SQLModel)."""

from sqlmodel import Session, SQLModel, create_engine, select

from app.models import Item
from app.config import settings

# Flip echo=True any time you want to SEE the SQL SQLModel generates.
engine = create_engine(settings.database_url, echo=False)


def init_db() -> None:
    """Create tables for every SQLModel table=True class. Safe to call repeatedly."""
    SQLModel.metadata.create_all(engine)


def add_item(item: Item) -> Item:
    with Session(engine) as session:
        session.add(item)
        session.commit()
        session.refresh(item)  # reload to get the generated id + created_at
    return item


def list_items() -> list[Item]:
    with Session(engine) as session:
        statement = select(Item).order_by(Item.created_at.desc())
        return list(session.exec(statement).all())
