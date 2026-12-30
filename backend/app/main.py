"""AI Knowledge Brain: the HTTP API, plus the built Angular app when there is one.

Run:  uvicorn app.main:app --reload   (from the backend/ folder)
Docs: http://127.0.0.1:8000/docs
"""

import json
import logging
import re
from collections.abc import Iterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field

from app import brainmap, db, retrieval, saving
from app.answering import answer_events
from app.config import settings
from app.fetch import FetchError
from app.llm import LLMUnavailable, get_llm
from app.models import CleanText, ItemCreate, ItemDetail, ItemSummary, SessionCreate, Space
from app.security import (
    check_passcode,
    client_ip,
    demo_limiter,
    end_session,
    passcode_limiter,
    readable_space,
    require_owner,
    signed_in,
    start_session,
)
from app.tracking import llm_stats

log = logging.getLogger("brain")

FRONTEND = Path(__file__).resolve().parents[2] / "frontend" / "dist" / "frontend" / "browser"

ReadSpace = Annotated[Space, Depends(readable_space)]
Owner = Depends(require_owner)


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db()  # create tables on startup
    yield


app = FastAPI(title="AI Knowledge Brain", version="1.0.0", lifespan=lifespan)
api = APIRouter(prefix="/api")


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    if not request.url.path.startswith(("/docs", "/openapi")):  # Swagger loads its UI from a CDN
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
            "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
        )
    return response


class Question(BaseModel):
    q: CleanText = Field(min_length=2, max_length=settings.max_question_chars)


def guard_demo(request: Request, space: str) -> None:
    """Demo visitors share one free Gemini key, so stop before it runs dry."""
    if space != "demo" or signed_in(request):
        return
    if not demo_limiter.allow(client_ip(request)):
        raise HTTPException(429, "That's a lot of questions at once. Wait a minute, then ask again.")
    if db.answers_last_24h("demo") >= settings.demo_asks_per_day:
        raise HTTPException(429, "The demo has used today's free quota. It resets within a day.")


# --- status and sign-in ------------------------------------------------------


@api.get("/health")
def health():
    return {"ok": True, "llm_configured": settings.llm_configured}


@api.get("/session")
def get_session(request: Request):
    return {"signed_in": signed_in(request), "private_enabled": settings.private_enabled}


@api.post("/session")
def sign_in(payload: SessionCreate, request: Request, response: Response):
    if not settings.private_enabled:
        raise HTTPException(404, "The private brain is switched off on this server.")
    if not passcode_limiter.allow(client_ip(request)):
        raise HTTPException(429, "Too many tries. Wait five minutes.")
    if not check_passcode(payload.passcode):
        raise HTTPException(401, "That passcode isn't right.")
    start_session(response)
    return {"signed_in": True, "private_enabled": True}


@api.delete("/session")
def sign_out(response: Response):
    end_session(response)
    return {"signed_in": False, "private_enabled": settings.private_enabled}


# --- notes -------------------------------------------------------------------


@api.get("/items", response_model=list[ItemSummary])
def get_items(space: ReadSpace):
    """Saved notes, newest first."""
    return db.list_items(space)


@api.get("/items/{item_id}", response_model=ItemDetail)
def get_item(item_id: int, space: ReadSpace):
    item = db.get_item(item_id, space)
    if not item:
        raise HTTPException(404, "That note doesn't exist.")
    return item


@api.post("/items", response_model=ItemDetail, status_code=201, dependencies=[Owner])
def create_item(payload: ItemCreate):
    """Save a note or a web page to the private brain. The demo is read-only."""
    try:
        return saving.save(payload, "private")
    except (FetchError, ValueError) as e:
        raise HTTPException(422, str(e)) from e


@api.post("/items/{item_id}/finish", response_model=ItemDetail, dependencies=[Owner])
def finish_item(item_id: int):
    """Summarise and embed a note that was saved while Gemini was down."""
    item = db.get_item(item_id, "private")
    if not item:
        raise HTTPException(404, "That note doesn't exist.")
    if item.status == "pending":
        try:
            saving.finish(item)
        except LLMUnavailable as e:
            raise HTTPException(503, str(e)) from e
    return db.get_item(item_id, "private")


@api.delete("/items/{item_id}", status_code=204, dependencies=[Owner])
def delete_item(item_id: int):
    if not db.delete_item(item_id, "private"):
        raise HTTPException(404, "That note doesn't exist.")


# --- finding and asking --------------------------------------------------------


@api.get("/map")
def get_map(space: ReadSpace):
    """Where each note sits, and which notes are closest to it."""
    return {"points": brainmap.points(space)}


@api.post("/search")
def search(payload: Question, space: ReadSpace, request: Request):
    """The best passage of each note that fits."""
    guard_demo(request, space)
    try:
        vector = get_llm().embed([payload.q], space, "query")[0]
    except LLMUnavailable as e:
        raise HTTPException(503, str(e)) from e
    best = retrieval.pick(retrieval.search(payload.q, vector, space), 8, per_item=1)
    return {"results": [p.as_dict() for p in best]}


def sse(events: Iterator[tuple[str, dict]]) -> Iterator[str]:
    """Server-sent events. A failure after the stream has started becomes a 'problem' event,
    because by then the 200 status line is already on its way."""
    try:
        for name, data in events:
            yield f"event: {name}\ndata: {json.dumps(data)}\n\n"
    except LLMUnavailable as e:
        yield f"event: problem\ndata: {json.dumps({'message': str(e)})}\n\n"
    except Exception:
        log.exception("an answer failed part-way")
        yield f"event: problem\ndata: {json.dumps({'message': 'Something broke on the server. Ask again.'})}\n\n"


@api.post("/ask")
def ask(payload: Question, space: ReadSpace, request: Request):
    """Stream an answer: passages, then text and cite events, then trace and done."""
    guard_demo(request, space)
    return StreamingResponse(
        sse(answer_events(payload.q, space)),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},  # proxies must not hold it back
    )


@api.get("/stats", dependencies=[Owner])
def stats():
    """Latency, tokens and errors per model operation, from the llmcall log."""
    return llm_stats()


@api.api_route("/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
def unknown_api(path: str):
    raise HTTPException(404, "No such API route.")


app.include_router(api)


@app.get("/{path:path}", include_in_schema=False)
def frontend(path: str):
    """The Angular build. Unknown paths get index.html, so /notes/3 works on refresh."""
    file = (FRONTEND / path).resolve()
    if path and file.is_file() and file.is_relative_to(FRONTEND):
        # Files with a hash in their name never change. The rest (the icon) must be checked again.
        hashed = re.search(r"-[A-Z0-9]{8}\.", file.name)
        cache = "public, max-age=31536000, immutable" if hashed else "no-cache"
        return FileResponse(file, headers={"Cache-Control": cache})
    if not (FRONTEND / "index.html").is_file():
        raise HTTPException(404, "The web app isn't built. The API is at /docs.")
    return FileResponse(FRONTEND / "index.html", headers={"Cache-Control": "no-cache"})
