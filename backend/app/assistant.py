"""ZimShop AI chat endpoint.

POST /api/v1/chat streams the answer as Server-Sent Events.

Each message is first checked by the shop router in shop.py: product search,
the seller listing flow, my shop views and business help are answered from the
real database. Anything else goes to the AI model with the ZimShop AI system
prompt. When no AI provider is configured the endpoint says so instead of
faking an answer.
"""
from __future__ import annotations

import json
import logging
import os
import re
import secrets
from typing import Any, Iterator

from fastapi import APIRouter, File, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import shop
from .ai_fallbacks import cloudflare_reply, gemini_reply
from .ai_providers import (
    NOT_CONFIGURED,
    SYSTEM_PROMPT,
    _openai_stream,
    ai_is_configured,
    provider_config,
)
from .database import SessionLocal
from .marketplace import UPLOAD_DIR

router = APIRouter(tags=["assistant"])
logger = logging.getLogger(__name__)

MAX_MESSAGES = 40
MAX_CHARS = 8000
MAX_IMAGE_SIZE = 5 * 1024 * 1024
IMAGE_TYPES = {
    "image/jpeg": (".jpg", lambda data: data.startswith(b"\xff\xd8\xff")),
    "image/png": (".png", lambda data: data.startswith(b"\x89PNG\r\n\x1a\n")),
    "image/webp": (".webp", lambda data: len(data) >= 12 and data[4:8] == b"WEBP"),
}


class ChatMessage(BaseModel):
    role: str
    content: str


class ListingState(BaseModel):
    step: str = ""
    data: dict[str, Any] = Field(default_factory=dict)


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=MAX_MESSAGES)
    listing: ListingState | None = None
    photo_url: str | None = Field(default=None, max_length=1000)
    my_products: list[str] = Field(default_factory=list, max_length=40)
    orders: list[dict[str, Any]] = Field(default_factory=list, max_length=40)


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


def _chunks(text: str, size: int = 160) -> Iterator[str]:
    """Split text for a typing effect without breaking words."""
    rest = text
    while rest:
        cut = rest[:size]
        if len(rest) > size:
            space = cut.rfind(" ")
            if space > size // 2:
                cut = cut[:space + 1]
        yield cut
        rest = rest[len(cut):]


def shop_stream(plan: dict[str, Any]) -> Iterator[str]:
    for chunk in _chunks(str(plan.get("text") or "")):
        yield _sse("delta", {"text": chunk})
    if plan.get("products"):
        yield _sse("products", {"products": plan["products"]})
    yield _sse("done", {"provider": plan.get("provider") or "shop", "listing": plan.get("listing")})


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
        yield _sse("delta", {"text": shop.business_reply(history[-1]["content"])})
        yield _sse("done", {"provider": "shop"})
        return

    yield _sse("error", {"detail": last_error or "The AI service is unavailable. Please try again."})


def plan_turn(session, body: ChatRequest, message: str) -> dict[str, Any] | None:
    try:
        return shop.plan_turn(session, body, message)
    except Exception:  # noqa: BLE001 - never break chat on a shop error
        logger.exception("Shop routing failed")
        return None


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


@router.post("/api/v1/chat/photo", status_code=status.HTTP_201_CREATED)
async def upload_chat_photo(image: UploadFile = File(...)) -> dict[str, str]:
    image_type = IMAGE_TYPES.get(image.content_type or "")
    if image_type is None:
        raise HTTPException(status_code=415, detail="Upload a JPEG, PNG or WebP photo.")
    contents = await image.read(MAX_IMAGE_SIZE + 1)
    if len(contents) > MAX_IMAGE_SIZE:
        raise HTTPException(status_code=413, detail="The photo must be 5 MB or smaller.")
    extension, valid_signature = image_type
    if not valid_signature(contents):
        raise HTTPException(status_code=415, detail="The file is not a real image.")

    folder = UPLOAD_DIR / "chat"
    folder.mkdir(parents=True, exist_ok=True)
    filename = f"{secrets.token_hex(16)}{extension}"
    (folder / filename).write_bytes(contents)
    return {"url": f"/uploads/chat/{filename}"}


@router.post("/api/v1/chat")
def chat(body: ChatRequest) -> StreamingResponse:
    history = clean_messages(body.messages)
    if not history:
        history = [{"role": "user", "content": "Hello"}]

    last_user = next((item["content"] for item in reversed(history) if item["role"] == "user"), "")

    stream: Iterator[str] | None = None
    if re.sub(r"\s+", " ", last_user).strip():
        with SessionLocal() as session:
            plan = plan_turn(session, body, last_user)
        if plan is not None:
            stream = shop_stream(plan)

    if stream is None:
        stream = stream_answer(history)

    return StreamingResponse(
        stream,
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
