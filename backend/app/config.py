"""App configuration — loads settings from environment / a local .env file.

One place for all config (instead of scattered os.getenv calls): testable,
documented, and easy to swap later.
"""

import os

from dotenv import load_dotenv

load_dotenv()  # reads backend/.env into environment variables


class Settings:
    def __init__(self) -> None:
        self.gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
        self.gen_model: str = os.getenv("GEMINI_GEN_MODEL", "gemini-2.5-flash")
        self.embed_model: str = os.getenv("GEMINI_EMBED_MODEL", "text-embedding-004")
        self.database_url: str = os.getenv("DATABASE_URL", "sqlite:///brain.db")

    @property
    def gemini_configured(self) -> bool:
        """True once a key is present — so /health can report readiness."""
        return bool(self.gemini_api_key)


settings = Settings()
