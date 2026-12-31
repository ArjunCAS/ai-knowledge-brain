"""App configuration: loads settings from the environment or a local .env file.

One place for all config (instead of scattered os.getenv calls): testable,
documented, and easy to swap later.
"""

import os

from dotenv import load_dotenv

load_dotenv()  # reads .env into environment variables


def _flag(name: str, default: str) -> bool:
    return os.getenv(name, default).lower() == "true"


class Settings:
    def __init__(self) -> None:
        # Gemini. LLM_PROVIDER=fake runs the whole app offline (tests, CI, UI work).
        self.llm_provider: str = os.getenv("LLM_PROVIDER", "gemini")
        self.gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
        self.gen_model: str = os.getenv("GEMINI_GEN_MODEL", "gemini-3.1-flash-lite")
        self.embed_model: str = os.getenv("GEMINI_EMBED_MODEL", "gemini-embedding-001")
        # Fixed when the chunk table is created. Changing it means re-embedding everything.
        self.embed_dim: int = int(os.getenv("EMBED_DIM", "768"))

        self.database_url: str = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@127.0.0.1:5433/postgres")

        # The private brain. With no passcode set it is switched off, not left open.
        self.passcode: str = os.getenv("BRAIN_PASSCODE", "")
        self.session_secret: str = os.getenv("SESSION_SECRET", "")
        self.secure_cookies: bool = _flag("SECURE_COOKIES", "false")  # true behind https

        # The header where the host's proxy puts the visitor's IP, which differs per host.
        # Empty = no proxy in front, so use the address of the connection.
        self.client_ip_header: str = os.getenv("CLIENT_IP_HEADER", "").strip()

        # Public demo limits: they protect the free Gemini quota.
        self.demo_asks_per_minute: int = int(os.getenv("DEMO_ASKS_PER_MINUTE", "6"))
        self.demo_asks_per_day: int = int(os.getenv("DEMO_ASKS_PER_DAY", "200"))  # all visitors
        self.max_question_chars: int = 500
        self.max_note_chars: int = 100_000

        # Keep prompt/response text in the llm call log. Turn off when deployed.
        self.log_llm_text: bool = _flag("LOG_LLM_TEXT", "true")
        # USD per 1M tokens. 0 = unknown, so /stats shows tokens but no cost.
        self.price_in_per_m: float = float(os.getenv("PRICE_IN_PER_M", "0"))
        self.price_out_per_m: float = float(os.getenv("PRICE_OUT_PER_M", "0"))

    @property
    def llm_configured(self) -> bool:
        """True once the app can call a model, so /api/health can report readiness."""
        return self.llm_provider == "fake" or bool(self.gemini_api_key)

    @property
    def private_enabled(self) -> bool:
        return bool(self.passcode and self.session_secret)


settings = Settings()
