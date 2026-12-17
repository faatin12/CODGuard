"""OpenRouter JSON calls with one fallback model. Returns None on any failure, so callers degrade."""

import json
import logging

from django.conf import settings

log = logging.getLogger(__name__)

BASE_URL = "https://openrouter.ai/api/v1"


def enabled() -> bool:
    return bool(settings.OPENROUTER_API_KEY and settings.OPENROUTER_MODEL)


def _client():
    from openai import OpenAI  # imported lazily: the app runs without the package or a key

    return OpenAI(
        base_url=BASE_URL,
        api_key=settings.OPENROUTER_API_KEY,
        timeout=settings.LLM_TIMEOUT_SECONDS,
        max_retries=0,
    )


def json_call(system: str, user_text: str, schema: dict) -> dict | None:
    """Ask the primary model, then the fallback model once. None if both fail."""
    if not enabled():
        return None
    try:
        client = _client()
    except Exception:  # package missing or bad config
        log.exception("OpenRouter client unavailable")
        return None

    models = [m for m in (settings.OPENROUTER_MODEL, settings.OPENROUTER_FALLBACK_MODEL) if m]
    for model in models:
        try:
            resp = client.chat.completions.create(
                model=model,
                temperature=0,
                messages=[{"role": "system", "content": system}, {"role": "user", "content": user_text}],
                response_format={"type": "json_schema", "json_schema": schema},
            )
            return json.loads(resp.choices[0].message.content)
        except Exception as exc:
            log.warning("OpenRouter call failed on %s: %s", model, exc)
    return None
