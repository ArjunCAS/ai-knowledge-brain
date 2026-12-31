"""Who may do what: a passcode session for the private brain, and limits for the demo."""

import hashlib
import hmac
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, Response

from app.config import settings
from app.models import Space

COOKIE = "brain_session"
SESSION_SECONDS = 30 * 24 * 3600


def _sign(expires: str) -> str:
    # The passcode is part of the key, so changing it signs out every device.
    key = f"{settings.session_secret}:{settings.passcode}".encode()
    return hmac.new(key, expires.encode(), hashlib.sha256).hexdigest()


def start_session(response: Response) -> None:
    expires = str(int(time.time()) + SESSION_SECONDS)
    response.set_cookie(
        COOKIE,
        f"{expires}.{_sign(expires)}",
        max_age=SESSION_SECONDS,
        httponly=True,  # JavaScript cannot read it, so an XSS bug cannot steal it
        samesite="strict",  # other sites cannot send it, which stops CSRF
        secure=settings.secure_cookies,
    )


def end_session(response: Response) -> None:
    response.delete_cookie(COOKIE, httponly=True, samesite="strict", secure=settings.secure_cookies)


def signed_in(request: Request) -> bool:
    if not settings.private_enabled:
        return False
    expires, _, signature = request.cookies.get(COOKIE, "").partition(".")
    if not expires.isdigit() or not hmac.compare_digest(signature, _sign(expires)):
        return False
    return int(expires) > time.time()


def check_passcode(given: str) -> bool:
    return settings.private_enabled and hmac.compare_digest(given.encode(), settings.passcode.encode())


def readable_space(request: Request, space: Space = "demo") -> Space:
    """FastAPI dependency: the demo is open to everyone, the private brain is not."""
    if space == "private" and not signed_in(request):
        raise HTTPException(401, "Sign in to open your private brain.")
    return space


def require_owner(request: Request) -> None:
    """FastAPI dependency for everything that writes or shows usage."""
    if not signed_in(request):
        raise HTTPException(401, "Sign in to do that.")


def client_ip(request: Request) -> str:
    # Behind a proxy every connection comes from the proxy, so all visitors would share one
    # limit. Its header has the real address. Visitors can send that header too, so only the
    # last value counts: that is the one the proxy added.
    if settings.client_ip_header:
        sent = ",".join(request.headers.getlist(settings.client_ip_header))
        if address := sent.split(",")[-1].strip():
            return address
    return request.client.host if request.client else "unknown"


class RateLimiter:
    """At most `limit` hits per key in any `seconds` window. Kept in memory: one server."""

    def __init__(self, limit: int, seconds: int) -> None:
        self.limit, self.seconds = limit, seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        if len(self._hits) > 10_000:  # forget visitors who have gone quiet
            self._hits = defaultdict(deque, {k: h for k, h in self._hits.items() if h and h[-1] > now - self.seconds})
        hits = self._hits[key]
        while hits and hits[0] <= now - self.seconds:
            hits.popleft()
        if len(hits) >= self.limit:
            return False
        hits.append(now)
        return True


demo_limiter = RateLimiter(settings.demo_asks_per_minute, 60)
passcode_limiter = RateLimiter(5, 300)
