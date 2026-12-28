"""ZimShop AI rental assistant.

POST /api/v1/chat streams the answer as Server-Sent Events (delta, listings, done, error).
The assistant knows the rental rules. Real search results are added to the model context,
so the model never has to invent items, prices or availability.
"""
from __future__ import annotations

import base64
import json
import logging
import os
import re
import secrets
from typing import Any, Iterator

from fastapi import APIRouter, File, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from .ai_fallbacks import cloudflare_reply, cloudflare_vision, gemini_reply, generate_outfit_image
from .ai_providers import SYSTEM_PROMPT, _openai_stream, ai_is_configured, provider_config
from .database import SessionLocal
from .media_store import read_upload, save_upload
from .rental import _heuristic_search, listing_dict, query_listings
from urllib import error as urlerror, request as urlrequest

router = APIRouter(tags=["assistant"])
logger = logging.getLogger(__name__)

MAX_MESSAGES = 40
MAX_CHARS = 8000
MAX_IMAGE_SIZE = 5 * 1024 * 1024
MAX_ATTACHED_IMAGES = 2
IMAGE_TYPES = {
    "image/jpeg": (".jpg", lambda data: data.startswith(b"\xff\xd8\xff")),
    "image/png": (".png", lambda data: data.startswith(b"\x89PNG\r\n\x1a\n")),
    "image/webp": (".webp", lambda data: len(data) >= 12 and data[4:8] == b"WEBP"),
}
IMAGE_PROMPT_RE = re.compile(
    r"\b(generate|create|make|draw|design|render|paint)\b[^.?!\n]{0,60}?"
    r"\b(image|picture|pic|photo|illustration|artwork|mood ?board|look ?book|outfit image|outfit picture|outfit photo)\b",
    re.I,
)
IMAGE_STRIP_RE = re.compile(
    r"^(please\s+)?(can you\s+)?(could you\s+)?(help me\s+)?(to\s+)?"
    r"(generate|create|make|draw|design|render|paint)\s+(me\s+)?"
    r"(an?\s+|some\s+)?(outfit\s+)?(high[ -]?quality\s+|realistic\s+|detailed\s+|professional\s+|beautiful\s+)?"
    r"(image|picture|pic|photo|illustration|artwork)\s*(of|showing|for|with)?\s*",
    re.I,
)


class ChatMessage(BaseModel):
    role: str
    content: str
    images: list[str] = Field(default_factory=list, max_length=4)


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=MAX_MESSAGES)


def clean_messages(messages: list[ChatMessage]) -> list[dict[str, Any]]:
    cleaned: list[dict[str, Any]] = []
    for message in messages[-MAX_MESSAGES:]:
        role = message.role if message.role in {"user", "assistant"} else "user"
        content = message.content.strip()[:MAX_CHARS]
        images = [
            url.strip() for url in (message.images or [])
            if isinstance(url, str) and url.strip().startswith("/uploads/chat/")
        ][:MAX_ATTACHED_IMAGES]
        if content or (role == "user" and images):
            cleaned.append({"role": role, "content": content or "Look at this outfit photo.", "images": images if role == "user" else []})
    return cleaned


def load_chat_images(urls: list[str]) -> list[str]:
    """Turn saved chat uploads into data URLs the vision model can read."""
    out: list[str] = []
    for url in urls[:MAX_ATTACHED_IMAGES]:
        found = read_upload(url[len("/uploads/"):])
        if not found:
            continue
        data, content_type = found
        if content_type not in IMAGE_TYPES or not data or len(data) > MAX_IMAGE_SIZE:
            continue
        out.append(f"data:{content_type};base64,{base64.b64encode(data).decode()}")
    return out


def image_prompt_from(message: str) -> str:
    """Return an image prompt when the user asks Coral to create a picture."""
    if not message or not IMAGE_PROMPT_RE.search(message):
        return ""
    prompt = IMAGE_STRIP_RE.sub("", message.strip()).strip(" .?!\n\t")
    if not prompt:
        prompt = "stylish outfit for a special occasion"
    return (
        f"Fashion lookbook photo of {prompt}. Full outfit on a clean studio background, "
        "soft natural light, sharp fabric detail, photorealistic, high resolution, no text, no watermark."
    )[:400]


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


def stream_answer(history: list[dict[str, str]], listings: list[dict[str, Any]], extra_system: str = "") -> Iterator[str]:
    messages = [{"role": "system", "content": SYSTEM_PROMPT + ("\n\n" + extra_system if extra_system else "")}]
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
    else:
        messages.append({
            "role": "system",
            "content": (
                "The ZimShop AI search found no matching listings for this message. Do NOT name any shop, boutique, "
                "item, price or availability. You may give general styling advice, and tell the user you did not "
                "find matching items right now and suggest changing the size, colour, town or price."
            ),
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


@router.get("/api/v1/chat/vision-debug")
def vision_debug(path: str = "/uploads/chat/a9c56b44b29ae2341e7f6c3a0985858f.png") -> dict:
    urls = load_chat_images([path])
    token = os.getenv("CLOUDFLARE_API_TOKEN", "").strip()
    account_id = os.getenv("CLOUDFLARE_ACCOUNT_ID", "").strip()
    if not urls or not token or not account_id:
        return {"step": "setup", "ok": False, "has_url": bool(urls), "has_token": bool(token), "has_account": bool(account_id)}
    models = [
        "@cf/llava-hf/llava-1.5-7b-hf",
        "@cf/google/gemma-3-12b-it",
        "@cf/meta/llama-4-scout-17b-16e-instruct",
        "@cf/mistralai/mistral-small-3.1-24b-instruct",
    ]
    payload = {"messages": [{"role": "user", "content": [{"type": "text", "text": "Describe this image in one sentence."}, {"type": "image_url", "image_url": {"url": urls[0]}}]}], "max_tokens": 200}
    out: dict = {"step": "call"}
    for model in models:
        label = model.rsplit("/", 1)[-1]
        http_request = urlrequest.Request(
            f"https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{model}",
            data=json.dumps(payload).encode(),
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urlrequest.urlopen(http_request, timeout=60) as response:
                body = response.read().decode("utf-8", "replace")
            out[label] = {"ok": True, "body": body[:220]}
        except urlerror.HTTPError as exc:
            out[label] = {"ok": False, "status": exc.code, "body": exc.read().decode("utf-8", "replace")[:220]}
        except Exception as exc:  # noqa: BLE001
            out[label] = {"ok": False, "error": str(exc)[:160]}
    return out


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
    filename = f"{secrets.token_hex(16)}{extension}"
    return {"url": save_upload("chat", filename, contents, image.content_type)}


def listings_context(listings: list[dict[str, Any]]) -> str:
    if not listings:
        return ""
    lines = [
        f"- {item['id']}: {item['title']}, ${item['price_per_day']:.0f} a day, deposit ${item['deposit_amount']:.0f}, "
        f"{item['category']}, size {item['size'] or 'n/a'}, {item['colour']}, {item['city']} {item['suburb']}, "
        f"owner {item['owner']['name']} ({item['owner']['kind_label']})"
        for item in listings
    ]
    return (
        "Real listings from the ZimShop AI database for this message. Use only these items for prices, "
        "owners and availability; you may add general styling advice:\n" + "\n".join(lines)
    )


@router.post("/api/v1/chat")
def chat(body: ChatRequest) -> StreamingResponse:
    cleaned = clean_messages(body.messages)
    if not cleaned:
        cleaned = [{"role": "user", "content": "Hello", "images": []}]
    history = [{"role": item["role"], "content": item["content"]} for item in cleaned]
    last = next((item for item in reversed(cleaned) if item["role"] == "user"), cleaned[-1])
    last_user = last["content"]
    listings, _summary = find_listings(last_user)
    vision_images = load_chat_images(last.get("images") or [])
    image_prompt = image_prompt_from(last_user)

    def stream() -> Iterator[str]:
        if listings:
            yield _sse("listings", {"listings": listings})
        if vision_images:
            extra = listings_context(listings)
            reply = cloudflare_vision(last_user, vision_images, SYSTEM_PROMPT, extra=extra)
            if reply:
                for chunk in _chunks(reply):
                    yield _sse("delta", {"text": chunk})
                yield _sse("done", {"provider": "Cloudflare Vision"})
                return
        if image_prompt:
            url = generate_outfit_image(image_prompt)
            if url:
                yield _sse("image", {"url": url, "prompt": image_prompt})
                note = (
                    f"An outfit image was created and is shown above your reply. "
                    f"Give a short friendly caption for it with 2-3 styling tips. Do not say you cannot make images. "
                    f"Do not write markdown image links, URLs or the word image link."
                )
                yield from stream_answer(history, listings, extra_system=note)
                return
        yield from stream_answer(history, listings)

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )
