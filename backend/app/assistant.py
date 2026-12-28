"""ZimShop AI rental assistant.

POST /api/v1/chat streams the answer as Server-Sent Events (delta, listings, done, error).
The assistant knows the rental rules. Real search results are added to the model context,
so the model never has to invent items, prices or availability.
"""
from __future__ import annotations

import json
import logging
import os
import re
import secrets
from typing import Any, Iterator

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .accounts import require_account
from .ai_fallbacks import cloudflare_reply, gemini_reply
from .ai_providers import SYSTEM_PROMPT, _openai_stream, ai_is_configured, provider_config
from .database import SessionLocal, get_session
from .media_store import save_upload
from .rental import _heuristic_search, listing_dict, query_listings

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


def _chunks(text: str, size: int = 120) -> Iterator[str]:
    rest = text
    while rest:
        cut = rest[:size]
        if len(rest) > size:
            space = cut.rfind(" ")
            if space > size // 2:
                cut = cut[:space + 1]
        yield cut
        rest = rest[len(cut):]


def find_listings(message: str) -> tuple[list[dict[str, Any]], str]:
    with SessionLocal() as session:
        filters, summary = _heuristic_search(message)
        rows = query_listings(session, {**filters, "limit": 6})
        if not rows:
            words = [w for w in re.findall(r"[a-z]{3,}", message.casefold()) if w not in {
                "what", "which", "where", "when", "does", "have", "with", "that", "this", "find", "show",
                "need", "want", "please", "shop", "help", "rent", "rental", "renting", "about", "how",
                "can", "you", "the", "and", "for", "from", "are", "there", "any", "outfit", "suggest",
            }]
            if words and ("category" in filters or "colour" in filters or "city" in filters or "suburb" in filters or "size" in filters or "max_price" in filters):
                base = {key: value for key, value in filters.items() if key != "q"}
                rows = query_listings(session, {**base, "limit": 6})
            elif words:
                rows = query_listings(session, {"q": " ".join(words[:4]), "limit": 6})
        listings = [listing_dict(session, row, None) for row in rows]
        return listings, summary


RULES_REPLY = (
    "Here is how renting works on ZimShop AI:\n"
    "1. The minimum rental is 3 days. Price = price per day x days, plus a refundable deposit.\n"
    "2. Create a free account with your email address and phone number, or sign in with Google and your phone number.\n"
    "3. Open an item, check its availability calendar, pick your collection and return dates, and submit a rental request.\n"
    "4. The first valid request holds the dates. If they are taken, you join the waiting queue and we notify you when the item is free.\n"
    "5. The owner approves or declines in their Dashboard. After you submit, WhatsApp opens with your request details.\n"
    "6. Collect or get the item delivered, wear it, then mark it returned. The owner confirms the return, and the deposit comes back after they check the item.\n\n"
    "ZimShop AI does not take online payments. Agree rent and deposit directly with the owner. Never send money before you are sure the item and the owner are real."
)


def rules_reply(message: str, listings: list[dict[str, Any]]) -> str:
    low = message.casefold()
    if any(word in low for word in ("deposit", "refund", "security")):
        text = (
            "The security deposit protects the owner. You pay it together with the rent before you receive the item. "
            "When you return the item and the owner confirms it is fine, the deposit is refunded to you. "
            "If there is damage or a late return, the deposit can be used to cover it."
        )
    elif any(word in low for word in ("return", "late", "damage")):
        text = (
            "Agree the return date with the owner on WhatsApp or by phone and return the item on or before that day. "
            "The owner checks the item. Late returns or damage can be charged from the deposit."
        )
    elif any(word in low for word in ("pay", "ecocash", "price", "cost", "fee")):
        text = (
            "You agree the rent and the refundable deposit with the owner on WhatsApp or by phone. ZimShop AI does not take payments. "
            "Never send money before you are sure the item and the owner are real, and never share your EcoCash PIN or a one-time code."
        )
    elif any(word in low for word in ("verify", "identity", "id", "sign up", "account", "register")):
        text = (
            "Create one free account with your email address, phone number and a password. "
            "You can also sign in with Google and add your phone number. One person, one account."
        )
    elif any(word in low for word in ("list", "lend", "earn", "owner", "sell")):
        text = (
            "To lend clothes, sign in and open Studio. Tap List an item, add up to 4 photos, a price per day and a deposit. "
            "You choose collection or courier. Renters send rental requests with dates from your item page. Approve or decline them in your Dashboard."
        )
    else:
        text = RULES_REPLY
    if listings:
        lines = [f"- {item['title']} (${item['price_per_day']:.0f} a day, {item['city']})" for item in listings]
        text += "\n\nReal items on ZimShop AI right now:\n" + "\n".join(lines)
    return text


def stream_answer(history: list[dict[str, str]], listings: list[dict[str, Any]]) -> Iterator[str]:
    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    if listings:
        context_lines = [
            f"- {item['id']}: {item['title']}, ${item['price_per_day']:.0f} a day, deposit ${item['deposit_amount']:.0f}, "
            f"{item['category']}, size {item['size'] or 'n/a'}, {item['colour']}, {item['city']} {item['suburb']}, "
            f"owner {item['owner']['name']} ({item['owner']['kind_label']})"
            for item in listings
        ]
        messages.append({
            "role": "system",
            "content": "Real listings from the ZimShop AI database for this message. Use only these items:\n" + "\n".join(context_lines),
        })
    messages.extend(history)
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
    for name, helper in (("Cloudflare AI", cloudflare_reply), ("Gemini", gemini_reply)):
        text = None
        for attempt in range(2):
            try:
                text = helper(messages)
            except Exception as exc:  # noqa: BLE001
                logger.warning("%s failed (try %d): %s", name, attempt + 1, exc)
                text = None
                last_error = f"{name} could not answer right now."
            if text:
                break
        if text:
            yield _sse("delta", {"text": text})
            yield _sse("done", {"provider": name})
            return
    yield _sse("delta", {"text": rules_reply(history[-1]["content"], listings)})
    yield _sse("done", {"provider": "rules"})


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
async def upload_chat_photo(image: UploadFile = File(...), request: Request = None, session: Session = Depends(get_session)) -> dict[str, str]:
    require_account(request, session)
    image_type = IMAGE_TYPES.get(image.content_type or "")
    if image_type is None:
        raise HTTPException(status_code=415, detail="Upload a JPEG, PNG or WebP photo.")
    contents = await image.read(MAX_IMAGE_SIZE + 1)
    if len(contents) > MAX_IMAGE_SIZE:
        raise HTTPException(status_code=413, detail="The photo must be 5 MB or smaller.")
    extension, valid_signature = image_type
    if not valid_signature(contents):
        raise HTTPException(status_code=415, detail="The file is not a real image.")
    filename = f"{secrets.token_hex(16)}{extension}"
    return {"url": save_upload("chat", filename, contents, image.content_type)}


@router.post("/api/v1/chat")
def chat(body: ChatRequest) -> StreamingResponse:
    history = clean_messages(body.messages)
    if not history:
        history = [{"role": "user", "content": "Hello"}]
    last_user = next((item["content"] for item in reversed(history) if item["role"] == "user"), "")
    listings, _summary = find_listings(last_user)

    def stream() -> Iterator[str]:
        if listings:
            yield _sse("listings", {"listings": listings})
        yield from stream_answer(history, listings)

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )
