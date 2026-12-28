from google import genai
from app.config import settings
import time
from google.genai import errors
from app.tracking import track

client = genai.Client(api_key=settings.gemini_api_key)


def call_with_retry(make_call, attempts: int = 4):
    delay = 2.0
    for attempt in range(attempts):
        try:
            return make_call()
        except (errors.ServerError, errors.ClientError) as e:
            transient = getattr(e, "code", None) in (429, 503)
            if not transient or attempt == attempts - 1:
                raise
            time.sleep(delay)
            delay *= 2


def summarize(text: str) -> str:
    prompt = f"Summarize this in 2-3 clear sentenxes:\n\n{text}"
    with track("summarize", settings.gen_model, prompt) as call:
        resp = call_with_retry(
            lambda: client.models.generate_content(
                model=settings.gen_model, contents=prompt
            )
        )
        call.record_usage(resp)
        call.response = resp.text
    return resp.text.strip()


def generate_tags(text: str) -> list[str]:
    prompt = f"Generate 3-5 short lowercase topic tags for this text:\n\n{text}"
    with track("tags", settings.gen_model, prompt) as call:
        resp = call_with_retry(
            lambda: client.models.generate_content(
                model=settings.gen_model,
                contents=prompt,
                config={
                    "response_mime_type": "application/json",
                    "response_schema": list[str],
                },
            )
        )
        call.record_usage(resp)
        call.response = resp.text
    return resp.parsed


def embed(text: str) -> list[float]:
    with track("embed", settings.embed_model, text) as call:
        resp = call_with_retry(
            lambda: client.models.embed_content(
                model=settings.embed_model, contents=text
            )
        )
        call.record_usage(resp)
    return resp.embeddings[0].values


def cosine_similarity(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = sum(x * x for x in a) ** 0.5
    norm_b = sum(y * y for y in b) ** 0.5
    return dot / (norm_a * norm_b)


def _build_prompt(question: str, contexts: list[str]) -> str:
    context_block = "\n\n---\n\n".join(contexts)
    prompt = (
        "Answer the question using ONLY the context below. "
        "If the answer isn't the context, say you don't know.\n\n"
        f"CONTEXT:\n{context_block}\n\nQUESTION: {question}"
    )
    return prompt


def answer_question(question: str, contexts: list[str]) -> str:
    prompt = _build_prompt(question, contexts)
    with track("answer", settings.gen_model, prompt) as call:
        resp = call_with_retry(
            lambda: client.models.generate_content(
                model=settings.gen_model, contents=prompt
            )
        )
        call.record_usage(resp)
        call.response = resp.text
    return resp.text.strip()


def get_first(prompt):
    stream = client.models.generate_content_stream(
        model=settings.gen_model, contents=prompt
    )
    first = next(iter(stream), None)
    return stream, first


def answer_question_stream(question: str, contexts: list[str]):
    prompt = _build_prompt(question, contexts)
    with track("answer_stream", settings.gen_model, prompt) as call:
        stream, first = call_with_retry(lambda: get_first(prompt))
        if first:
            call.record_usage(first)
            if first.text:
                call.add_text(first.text)
                yield first.text
        for chunk in stream:
            call.record_usage(chunk)
            if chunk.text:
                call.add_text(chunk.text)
                yield chunk.text
