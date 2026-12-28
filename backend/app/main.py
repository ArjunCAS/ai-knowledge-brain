"""AI Knowledge Brain — FastAPI entrypoint.

Phase 1: save & list items (SQLModel + SQLite).
Run:  uvicorn app.main:app --reload   (from the backend/ folder)
Docs: http://127.0.0.1:8000/docs
"""

import json
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from app.config import settings
from app.db import add_item, init_db, list_items
from app.models import Item, ItemCreate
from app.tracking import llm_stats
from app.api import (
    summarize,
    generate_tags,
    embed,
    cosine_similarity,
    answer_question,
    answer_question_stream,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()  # create tables on startup
    yield


app = FastAPI(title="AI Knowledge Brain", version="0.1.0", lifespan=lifespan)

# Allow the Angular dev server to call this API. (Moves to config in Phase 2.)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:4200"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {"app": "AI Knowledge Brain", "status": "running", "docs": "/docs"}


@app.get("/health")
def health():
    return {"ok": True, "gemini_configured": settings.gemini_configured}


@app.post("/items", response_model=Item)
def create_item(payload: ItemCreate):
    """Save a note or a URL."""
    content = payload.content
    if payload.type == "url":
        if not payload.source:
            raise HTTPException(status_code=400, detail="A url item needs 'source'.")
        content = content or payload.source  # Phase 1.4 will fetch the real page text
    else:
        if not content:
            raise HTTPException(status_code=400, detail="A note needs 'content'.")

    title = payload.title or content[:60]
    item = Item(type=payload.type, title=title, content=content, source=payload.source)
    item.summary = summarize(content)
    item.tags = generate_tags(content)
    item.embedding = embed(content)
    return add_item(item)


@app.get("/items", response_model=list[Item])
def get_items():
    """List saved items, newest first."""
    return list_items()


@app.get("/search")
def search(q: str, k: int = 5):
    query_vec = embed(q)
    results = []
    for item in list_items():
        if not item.embedding:
            continue
        score = cosine_similarity(query_vec, item.embedding)
        results.append(
            {
                "score": round(score, 3),
                "title": item.title,
                "summary": item.summary,
                "tags": item.tags,
            }
        )
    results.sort(key=lambda r: r["score"], reverse=True)
    return results[:k]


def retrieve(q: str, k: int) -> list[Item]:
    query_vec = embed(q)
    scored = []
    for item in list_items():
        if item.embedding:
            scored.append((cosine_similarity(query_vec, item.embedding), item))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    top = [item for _, item in scored[:k]]
    return top


@app.get("/ask")
def ask(q: str, k: int = 3):
    top = retrieve(q, k)
    answer = answer_question(q, [item.content for item in top])
    return {"answer": answer, "sources": [item.title for item in top]}


def events(q: str, contexts: list[str], titles: list[str]):
    for piece in answer_question_stream(q, contexts):
        payload = json.dumps({"text": piece})
        yield f"data: {payload}\n\n"
    yield f"event: sources\ndata: {json.dumps(titles)}\n\n"
    yield "event: done\ndata:{}\n\n"


@app.get("/ask/stream")
def ask_stream(q: str, k: int = 3):
    top = retrieve(q, k)
    contexts, titles = [item.content for item in top], [item.title for item in top]
    return StreamingResponse(
        events(q, contexts, titles), media_type="text/event-stream"
    )


@app.get("/stats")
def stats():
    """Latency, tokens and errors per Gemini operation, from the llmcall log."""
    return llm_stats()
