import socket

import pytest

from app import fetch
from app.fetch import FetchError, extract, fetch_page


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/",
        "http://localhost/",
        "http://169.254.169.254/latest/meta-data/",  # cloud credentials live here
        "http://10.0.0.5/",
        "http://192.168.1.1/",
        "http://[::1]/",
        "http://0.0.0.0/",
        "http://2130706433/",  # 127.0.0.1 written as one number
        "https://example.com:5432/",
        "file:///etc/passwd",
        "ftp://example.com/",
        "not a url",
    ],
)
def test_private_and_odd_addresses_are_refused(url):
    with pytest.raises(FetchError):
        fetch_page(url)


def test_a_name_with_any_private_address_is_refused(monkeypatch):
    def lookup(*args, **kwargs):
        return [(2, 1, 6, "", (ip, 443)) for ip in ("93.184.216.34", "10.0.0.1")]

    monkeypatch.setattr(socket, "getaddrinfo", lookup)
    with pytest.raises(FetchError, match="private network"):
        fetch._public_ip("sneaky.example", 443)


def test_extract_keeps_the_article_and_drops_the_chrome():
    page = extract(
        """<html><head><title>Site name</title><meta property="og:title" content="How SSE works"></head>
        <body><nav>Home About</nav><article><h1>How SSE works</h1><p>One <b>way</b> only.<br>Really.</p>
        <script>alert(1)</script><ul><li>First</li><li>Second</li></ul></article><footer>Cookies</footer></body></html>"""
    )
    assert page.title == "How SSE works"
    assert page.text == "How SSE works\n\nOne way only.\nReally.\n\nFirst\n\nSecond"
