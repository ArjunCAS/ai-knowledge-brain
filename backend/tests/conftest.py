"""Tests run against a real Postgres with pgvector and an offline fake model.

TEST_DATABASE_URL (CI) points at a server; without it, a throwaway PGlite is started.
"""

import os
import shutil
import socket
import subprocess
import time
from pathlib import Path

PORT = 5434
_server = None

if not os.getenv("TEST_DATABASE_URL"):
    devdb = Path(__file__).resolve().parents[2] / "devdb"
    if not (devdb / "node_modules").is_dir():
        raise RuntimeError("Run `npm install` in devdb/ first, or set TEST_DATABASE_URL.")
    with socket.socket() as s:
        if s.connect_ex(("127.0.0.1", PORT)) == 0:
            raise RuntimeError(f"Port {PORT} is busy: stop the old test database first.")
    _server = subprocess.Popen(
        [shutil.which("node"), "server.mjs", "memory://", str(PORT)], cwd=devdb, stdout=subprocess.DEVNULL
    )

# Must be set before anything imports app.config.
os.environ |= {
    "DATABASE_URL": os.getenv("TEST_DATABASE_URL", f"postgresql://postgres:postgres@127.0.0.1:{PORT}/postgres"),
    "LLM_PROVIDER": "fake",
    "BRAIN_PASSCODE": "open sesame",
    "SESSION_SECRET": "test-secret",
    "SECURE_COOKIES": "false",
    "BEHIND_PROXY": "false",
    "DEMO_ASKS_PER_MINUTE": "6",
    "DEMO_ASKS_PER_DAY": "200",
}

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app import brainmap, db, saving, security  # noqa: E402
from app.main import app  # noqa: E402
from app.models import ItemCreate  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def database():
    for _ in range(60):
        try:
            db.init_db()
            break
        except Exception:
            time.sleep(0.5)
    else:
        raise RuntimeError("The test database did not start.")
    yield
    db.engine.dispose()
    if _server:
        _server.kill()


@pytest.fixture(autouse=True)
def clean():
    with db.engine.begin() as conn:
        conn.execute(text("TRUNCATE item, chunk, llmcall, setting RESTART IDENTITY CASCADE"))
    brainmap._cache.clear()
    security.demo_limiter._hits.clear()
    security.passcode_limiter._hits.clear()


@pytest.fixture
def visitor():
    return TestClient(app)


@pytest.fixture
def owner():
    client = TestClient(app)
    assert client.post("/api/session", json={"passcode": "open sesame"}).status_code == 200
    return client


@pytest.fixture
def add():
    """add("title", "content", space="demo") saves a note directly."""

    def _add(title: str, content: str, space: str = "demo"):
        return saving.save(ItemCreate(title=title, content=content), space)

    return _add
