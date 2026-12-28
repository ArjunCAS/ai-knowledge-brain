"""LLM observability: record every model call (time, tokens, errors) in the llmcall table.

Usage:
    with track("enrich", model, prompt, space="demo") as call:
        resp = client.models.generate_content(...)
        call.record_usage(resp)
        call.response = resp.text
"""

import logging
import time
from collections.abc import Iterator
from contextlib import contextmanager
from statistics import quantiles

from app.config import settings
from app.db import add_llm_call, list_llm_calls
from app.models import LlmCall

log = logging.getLogger("brain")


class Call:
    """Collects what we learn about one call while it runs."""

    def __init__(self) -> None:
        self._start = time.perf_counter()
        self._parts: list[str] = []
        self.latency_ms: int | None = None
        self.first_token_ms: int | None = None
        self.input_tokens: int | None = None
        self.output_tokens: int | None = None
        self.thinking_tokens: int | None = None
        self.response: str | None = None

    def record_usage(self, resp) -> None:
        """Copy token counts from a response (or a streaming chunk) if present."""
        usage = getattr(resp, "usage_metadata", None)
        if usage is None:
            return
        # Streaming sends usage on the last chunks; later non-empty values win.
        self.input_tokens = getattr(usage, "prompt_token_count", None) or self.input_tokens
        self.output_tokens = getattr(usage, "candidates_token_count", None) or self.output_tokens
        self.thinking_tokens = getattr(usage, "thoughts_token_count", None) or self.thinking_tokens

    def add_text(self, piece: str) -> None:
        """Streaming: note when the first text arrived and keep the pieces."""
        if self.first_token_ms is None:
            self.first_token_ms = self.elapsed_ms()
        self._parts.append(piece)

    def text(self) -> str | None:
        return self.response if self.response is not None else ("".join(self._parts) or None)

    def elapsed_ms(self) -> int:
        return int((time.perf_counter() - self._start) * 1000)


@contextmanager
def track(operation: str, model: str, prompt: str | None = None, space: str | None = None) -> Iterator[Call]:
    call = Call()
    error: str | None = None
    try:
        yield call
    except BaseException as e:
        # GeneratorExit = the browser closed a stream early; not a model failure.
        error = "client disconnected" if isinstance(e, GeneratorExit) else f"{type(e).__name__}: {e}"[:300]
        raise
    finally:
        call.latency_ms = call.elapsed_ms()
        keep_text = settings.log_llm_text
        row = LlmCall(
            operation=operation,
            space=space,
            model=model,
            latency_ms=call.latency_ms,
            first_token_ms=call.first_token_ms,
            input_tokens=call.input_tokens,
            output_tokens=call.output_tokens,
            thinking_tokens=call.thinking_tokens,
            ok=error is None,
            error=error,
            prompt=prompt if keep_text else None,
            response=call.text() if keep_text else None,
        )
        try:
            add_llm_call(row)
        except Exception as log_error:  # logging must never break the request
            log.warning("could not save an llm call: %s", type(log_error).__name__)


def _avg(values: list[int | None]) -> int | None:
    nums = [v for v in values if v is not None]
    return round(sum(nums) / len(nums)) if nums else None


def _p95(values: list[int]) -> int | None:
    if len(values) < 2:
        return values[0] if values else None
    return round(quantiles(values, n=20)[-1])


def llm_stats() -> dict:
    """Aggregate the log per operation, plus the 10 most recent calls."""
    rows = list_llm_calls()
    by_op: dict[str, list[LlmCall]] = {}
    for r in rows:
        by_op.setdefault(r.operation, []).append(r)

    out = []
    for op, calls in sorted(by_op.items()):
        tin = sum(c.input_tokens or 0 for c in calls)
        tout = sum(c.output_tokens or 0 for c in calls)
        tthink = sum(c.thinking_tokens or 0 for c in calls)
        entry = {
            "operation": op,
            "calls": len(calls),
            "errors": sum(1 for c in calls if not c.ok),
            "avg_latency_ms": _avg([c.latency_ms for c in calls]),
            "p95_latency_ms": _p95([c.latency_ms for c in calls]),
            "avg_first_token_ms": _avg([c.first_token_ms for c in calls]),
            "input_tokens": tin,
            "output_tokens": tout,
            "thinking_tokens": tthink,
        }
        if settings.price_in_per_m or settings.price_out_per_m:
            # Thinking tokens are billed at the output rate.
            entry["est_cost_usd"] = round(
                (tin * settings.price_in_per_m + (tout + tthink) * settings.price_out_per_m) / 1e6, 6
            )
        out.append(entry)

    recent = [
        {
            "at": r.created_at.isoformat(timespec="seconds"),
            "operation": r.operation,
            "space": r.space,
            "latency_ms": r.latency_ms,
            "first_token_ms": r.first_token_ms,
            "in": r.input_tokens,
            "out": r.output_tokens,
            "thinking": r.thinking_tokens,
            "ok": r.ok,
            "error": r.error,
        }
        for r in rows[:10]
    ]
    return {"by_operation": out, "recent": recent}
