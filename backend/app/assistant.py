"""ZimShop AI chat endpoint.

POST /api/v1/chat streams the answer as Server-Sent Events. The model is called
with the ZimShop AI system prompt from ai_providers. When no AI provider is
configured the endpoint returns a clear setup message instead of faking an AI.
"""
from __future__ import annotations

import json
import logging
import os
from typing import Iterator

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from .ai_fallbacks import cloudflare_reply, gemini_reply
from .ai_providers import (
    NOT_CONFIGURED,
    SYSTEM_PROMPT,
    _openai_stream,
    ai_is_configured,
    provider_config,
)

router = APIRouter(tags=["assistant"])
logger = logging.getLogger(__name__)

MAX_MESSAGES = 40
MAX_CHARS = 8000


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=MAX_MESSAGES)


def clean_messages(messages: list[ChatMessage]) -> list[dict[str, str]]:
    cleaned: list[dict[str, str]] = []
    for message in messages[-MAX_MESSAGES:]:
        role = message.role if message.role in {"user", "assistant"} else "user"
        content = message.content.strip()[:MAX_CHARS]
        if content:
            cleaned.append({"role": role, "content": content})
    return cleaned


def _sse(event: str, data: dict) -> str:
    return f"data: {json.dumps({'type': event, **data})}\n\n"


def stream_answer(history: list[dict[str, str]]) -> Iterator[str]:
    messages = [{"role": "system", "content": SYSTEM_PROMPT}, *history]
    last_error = ""

    for name, base_url, api_key, model in provider_config():
        if not api_key:
            continue
        sent_any = False
        try:
            for delta in _openai_stream(base_url, api_key, model, messages):
                sent_any = True
                yield _sse("delta", {"text": delta})
            if sent_any:
                yield _sse("done", {"provider": name})
                return
            last_error = f"{name} returned an empty answer."
        except (OSError, ValueError, TimeoutError) as exc:
            logger.warning("AI provider %s failed: %s", name, exc)
            last_error = f"{name} could not answer right now."
            if sent_any:
                yield _sse("error", {"detail": "The answer stopped early. Please try again."})
                return

    try:
        text = cloudflare_reply(messages)
    except Exception as exc:  # noqa: BLE001 - provider errors vary
        logger.warning("Cloudflare AI failed: %s", exc)
        text = None
        last_error = "Cloudflare AI could not answer right now."
    if text:
        yield _sse("delta", {"text": text})
        yield _sse("done", {"provider": "Cloudflare AI"})
        return

    try:
        text = gemini_reply(history)
    except Exception as exc:  # noqa: BLE001 - provider errors vary
        logger.warning("Gemini failed: %s", exc)
        text = None
        last_error = "Gemini could not answer right now."
    if text:
        yield _sse("delta", {"text": text})
        yield _sse("done", {"provider": "Gemini"})
        return

    if not ai_is_configured():
        yield _sse("delta", {"text": NOT_CONFIGURED})
        yield _sse("done", {"provider": "setup"})
        return

    yield _sse("error", {"detail": last_error or "The AI service is unavailable. Please try again."})


@router.get("/api/v1/chat/status")
def chat_status() -> dict[str, str | bool]:
    configured = ai_is_configured()
    provider = ""
    if configured:
        for name, _, api_key, _ in provider_config():
            if api_key:
                provider = name
                break
        if not provider:
            provider = "Gemini" if os.getenv("GEMINI_API_KEY", "").strip() else "Cloudflare AI"
    return {"configured": configured, "provider": provider}


@router.post("/api/v1/chat")
def chat(body: ChatRequest) -> StreamingResponse:
    history = clean_messages(body.messages)
    if not history:
        history = [{"role": "user", "content": "Hello"}]
    return StreamingResponse(
        stream_answer(history),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
