import httpx2
import pytest
from google.genai import errors

from app import llm
from app.llm import LLMUnavailable, clean_tags


@pytest.fixture(autouse=True)
def no_waiting(monkeypatch):
    waits = []
    monkeypatch.setattr(llm.time, "sleep", waits.append)
    return waits


def failing(*problems):
    """A call that raises each problem in turn, then succeeds."""
    left = list(problems)

    def call():
        if left:
            raise left.pop(0)
        return "ok"

    return call


def api_error(code: int) -> errors.APIError:
    return errors.APIError(code, {"error": {"message": "secret internal detail"}})


@pytest.mark.parametrize("problem", [api_error(429), api_error(503), httpx2.ConnectError("no network")])
def test_short_lived_problems_are_retried(problem, no_waiting):
    assert llm._call_with_retry(failing(problem, problem)) == "ok"
    assert no_waiting == [1.5, 3.0]


@pytest.mark.parametrize(
    ("problem", "message"),
    [(api_error(429), "free Gemini quota"), (httpx2.ReadTimeout("slow"), "didn't respond")],
)
def test_lasting_problems_become_a_clear_message(problem, message):
    with pytest.raises(LLMUnavailable, match=message) as caught:
        llm._call_with_retry(failing(*[problem] * 9), attempts=3)
    assert "secret" not in str(caught.value)


def test_our_own_mistakes_are_not_retried(no_waiting):
    with pytest.raises(LLMUnavailable):
        llm._call_with_retry(failing(api_error(400), api_error(400)))
    assert no_waiting == []


def test_clean_tags():
    assert clean_tags([" Kafka", "kafka", "#Redis ", "", "a  b", "c", "d", "e"]) == ["kafka", "redis", "a b", "c", "d"]
    assert clean_tags(["data-structures", "data structures", "data_structures"]) == ["data structures"]
