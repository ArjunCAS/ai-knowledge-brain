"""Fetch a web page and keep only its readable text.

The server makes this request, so a URL is untrusted input: without checks,
"http://169.254.169.254/" or "http://localhost:5432" would let someone read internal
services through us (SSRF). Every hop is resolved, checked, and then connected to by
that exact IP, so a second DNS answer cannot swap in a private address.
"""

import ipaddress
import re
import socket
from dataclasses import dataclass

import httpx
from bs4 import BeautifulSoup

from app.models import clean_text

MAX_BYTES = 3_000_000
MAX_REDIRECTS = 5
MIN_TEXT = 200
_HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; NoteFetcher/1.0)",
    "Accept": "text/html,text/plain;q=0.9",
}
_NOISE = [
    "script",
    "style",
    "noscript",
    "template",
    "nav",
    "header",
    "footer",
    "aside",
    "form",
    "svg",
    "iframe",
    "button",
]
_BLOCKS = ["p", "div", "section", "article", "li", "tr", "pre", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6"]


class FetchError(Exception):
    """The page could not be read. The message is shown to the user."""


@dataclass
class Page:
    title: str
    text: str


def _public_ip(host: str, port: int) -> str:
    try:
        found = [info[4][0] for info in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)]
    except OSError as e:
        raise FetchError(f"Couldn't find the site {host}. Check the address.") from e
    if not found or not all(ipaddress.ip_address(ip).is_global for ip in found):
        raise FetchError("That address points to a private network, so it can't be fetched.")
    return next((ip for ip in found if ":" not in ip), found[0])  # prefer IPv4


def _get(url: str) -> tuple[str, str]:
    """(content type, body), following redirects one checked hop at a time."""
    with httpx.Client(timeout=15, follow_redirects=False, trust_env=False) as client:
        for _ in range(MAX_REDIRECTS + 1):
            try:
                parsed = httpx.URL(url)
            except httpx.InvalidURL as e:
                raise FetchError("That doesn't look like a web address.") from e
            if parsed.scheme not in ("http", "https") or not parsed.host:
                raise FetchError("Only http and https addresses can be saved.")
            if parsed.port not in (None, 80, 443):
                raise FetchError("Only the standard web ports can be fetched.")
            ip = _public_ip(parsed.host, 443 if parsed.scheme == "https" else 80)
            request = client.build_request(
                "GET",
                parsed.copy_with(host=ip),
                headers={**_HEADERS, "Host": parsed.netloc.decode()},
                extensions={"sni_hostname": parsed.host},  # still verify the real site's certificate
            )
            response = client.send(request, stream=True)
            try:
                if response.is_redirect:
                    url = str(parsed.join(response.headers["location"]))
                    continue
                if response.status_code >= 400:
                    raise FetchError(f"The site answered with an error ({response.status_code}).")
                kind = response.headers.get("content-type", "").split(";")[0].strip().lower()
                if kind not in ("text/html", "application/xhtml+xml", "text/plain"):
                    raise FetchError("That link isn't a web page. Paste its text instead.")
                body = b""
                for part in response.iter_bytes():
                    body += part
                    if len(body) > MAX_BYTES:
                        raise FetchError("That page is too big. Paste the part you need instead.")
                return kind, clean_text(body.decode(response.charset_encoding or "utf-8", errors="replace"))
            finally:
                response.close()
    raise FetchError("That link redirects too many times.")


def extract(html: str) -> Page:
    soup = BeautifulSoup(html, "html.parser")
    og = soup.find("meta", property="og:title")
    title = (og.get("content") if og else None) or (soup.title.get_text() if soup.title else "")
    for tag in soup(_NOISE):
        tag.decompose()
    # The longest <article> or <main> is the content; many pages have neither.
    areas = soup.find_all("article") + soup.find_all("main")
    root = max(areas, key=lambda a: len(a.get_text()), default=None) or soup.body or soup
    for br in root.find_all("br"):
        br.replace_with("\n")
    for block in root.find_all(_BLOCKS):
        block.insert_after("\n\n")
    text = re.sub(r"[ \t\r\f\v\u00a0]+", " ", root.get_text())
    text = re.sub(r" ?\n ?", "\n", text)
    text = re.sub(r"\n{2,}", "\n\n", text).strip()
    return Page(title=re.sub(r"\s+", " ", title).strip()[:200], text=text)


def fetch_page(url: str) -> Page:
    try:
        kind, body = _get(url.strip())
    except httpx.HTTPError as e:
        raise FetchError("The site didn't respond. Try again, or paste the text instead.") from e
    page = Page(title="", text=body.strip()) if kind == "text/plain" else extract(body)
    if len(page.text) < MIN_TEXT:
        raise FetchError("There is almost no readable text on that page. Paste the text instead.")
    return page
