"""Fallback AI providers that do not stream: Cloudflare Workers AI and Gemini.

Cloudflare Workers AI also reads attached photos and creates outfit images.
"""
from __future__ import annotations

import base64
import json
import os
import secrets
from urllib import error, request

from .media_store import save_upload

# Strong model first, then the small model as a safety net.
CLOUDFLARE_TEXT_MODELS = (
    "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    "@cf/meta/llama-3.1-8b-instruct",
)
CLOUDFLARE_FAST_MODELS = (
    "@cf/meta/llama-3.1-8b-instruct",
    "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
)
CLOUDFLARE_VISION_MODELS = (
    "@cf/meta/llama-4-scout-17b-16e-instruct",
    "@cf/mistralai/mistral-small-3.1-24b-instruct",
)
CLOUDFLARE_IMAGE_MODELS = (
    "@cf/black-forest-labs/flux-1-schnell",
    "@cf/stabilityai/stable-diffusion-xl-base-1.0",
)


def _cloudflare_credentials() -> tuple[str, str] | None:
    token = os.getenv("CLOUDFLARE_API_TOKEN", "").strip()
    account_id = os.getenv("CLOUDFLARE_ACCOUNT_ID", "").strip()
    if not token or not account_id:
        return None
    return token, account_id


def _cloudflare_run(model: str, payload: dict, timeout: int = 75) -> tuple[bytes, str] | None:
    creds = _cloudflare_credentials()
    if creds is None:
        return None
    token, account_id = creds
    http_request = request.Request(
        f"https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{model}",
        data=json.dumps(payload).encode(),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with request.urlopen(http_request, timeout=timeout) as response:
            return response.read(), response.headers.get("Content-Type", "")
    except (error.HTTPError, error.URLError, OSError, TimeoutError):
        return None


def _cloudflare_text(body: bytes) -> str | None:
    try:
        data = json.loads(body.decode("utf-8", "replace"))
    except ValueError:
        return None
    result = data.get("result") if isinstance(data, dict) else None
    text = result.get("response") if isinstance(result, dict) else None
    if not (isinstance(text, str) and text.strip()):
        choices = result.get("choices") if isinstance(result, dict) else None
        if isinstance(choices, list) and choices and isinstance(choices[0], dict):
            message = choices[0].get("message") or {}
            text = message.get("content") if isinstance(message, dict) else None
    if isinstance(text, list):
        text = "\n".join(part.get("text", "") for part in text if isinstance(part, dict))
    return text.strip() if isinstance(text, str) and text.strip() else None


def cloudflare_reply(messages: list[dict], max_tokens: int = 1400, fast: bool = False) -> str | None:
    env_model = os.getenv("CLOUDFLARE_MODEL", "").strip()
    if fast:
        fast_model = os.getenv("CLOUDFLARE_FAST_MODEL", "").strip()
        models = ([fast_model] if fast_model else []) + [m for m in CLOUDFLARE_FAST_MODELS if m != fast_model]
    else:
        models = ([env_model] if env_model else []) + [m for m in CLOUDFLARE_TEXT_MODELS if m != env_model]
    for model in models:
        found = _cloudflare_run(model, {"messages": messages, "temperature": 0.6, "max_tokens": max_tokens})
        if found is None:
            continue
        text = _cloudflare_text(found[0])
        if text:
            return text
    return None


def expand_image_prompt(base_prompt: str, query: str, brief: str = "") -> str:
    """Write a detailed image prompt from the user request and web research."""
    if not base_prompt.strip():
        return base_prompt
    messages = [
        {
            "role": "system",
            "content": (
                "You write short photorealistic prompts for a fashion lookbook image generator. "
                "Use the web research to add accurate, current style details: colours, fabrics, cut, shoes and accessories. "
                "Output only the prompt in 45 to 75 words, one sentence. Do not use quotes, lists, text or logos. "
                "Always end with: no text, no watermark."
            ),
        },
        {
            "role": "user",
            "content": f"User request: {query}\n\nWeb research:\n{(brief or 'none')[:2600]}\n\nBase prompt: {base_prompt}",
        },
    ]
    text = None
    try:
        text = cloudflare_reply(messages, max_tokens=200, fast=True)
    except Exception:  # noqa: BLE001
        text = None
    if not text:
        return base_prompt
    clean = " ".join(text.split()).strip(" \"'")[:420]
    if not clean:
        return base_prompt
    if "no text" not in clean.casefold():
        clean += ", no text, no watermark."
    return clean


def cloudflare_vision(message: str, image_urls: list[str], system_prompt: str, extra: str = "", max_tokens: int = 1200) -> str | None:
    """Read attached outfit photos and answer the user's question about them."""
    if not image_urls:
        return None
    env_model = os.getenv("CLOUDFLARE_VISION_MODEL", "").strip()
    models = ([env_model] if env_model else []) + [m for m in CLOUDFLARE_VISION_MODELS if m != env_model]
    content: list[dict] = [{"type": "text", "text": message or "Describe this outfit and how I can style it."}]
    for url in image_urls:
        content.append({"type": "image_url", "image_url": {"url": url}})
    system = system_prompt + ("\n" + extra if extra else "")
    payload = {
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": content},
        ],
        "temperature": 0.5,
        "max_tokens": max_tokens,
    }
    for model in models:
        found = _cloudflare_run(model, payload, timeout=90)
        if found is None:
            continue
        text = _cloudflare_text(found[0])
        if text:
            return text
    return None


def _fix_black_borders(data: bytes) -> bytes:
    """Trim pure black borders the image model sometimes draws and pad to a square."""
    try:
        import io

        from PIL import Image, ImageFilter
    except ImportError:
        return data
    try:
        with Image.open(io.BytesIO(data)) as raw_image:
            image = raw_image.convert("RGB")
        width, height = image.size
        probe = 96
        small = image.resize((probe, probe))
        pixels = small.load()
        left, top, right, bottom = probe, probe, -1, -1
        dark = 0
        for y in range(probe):
            for x in range(probe):
                red, green, blue = pixels[x, y]
                if red + green + blue < 30:
                    dark += 1
                    continue
                left = min(left, x)
                right = max(right, x)
                top = min(top, y)
                bottom = max(bottom, y)
        if right < left or bottom < top:
            return data
        dark_share = dark / float(probe * probe)
        box_width = (right - left + 1) / probe
        box_height = (bottom - top + 1) / probe
        if dark_share < 0.18 or (box_width > 0.9 and box_height > 0.9):
            return data
        margin_x = int((right - left + 1) * 0.03) + 1
        margin_y = int((bottom - top + 1) * 0.03) + 1
        crop_left = max(0, int((left - margin_x) * width / probe))
        crop_top = max(0, int((top - margin_y) * height / probe))
        crop_right = min(width, int((right + 1 + margin_x) * width / probe))
        crop_bottom = min(height, int((bottom + 1 + margin_y) * height / probe))
        cropped = image.crop((crop_left, crop_top, crop_right, crop_bottom))
        crop_width, crop_height = cropped.size
        if crop_width < 200 or crop_height < 200:
            return data
        side = max(crop_width, crop_height)
        canvas = cropped.resize((side, side)).filter(ImageFilter.GaussianBlur(28))
        canvas.paste(cropped, ((side - crop_width) // 2, (side - crop_height) // 2))
        out = io.BytesIO()
        canvas.save(out, format="JPEG", quality=92)
        return out.getvalue()
    except Exception:  # noqa: BLE001
        return data


def generate_outfit_image(prompt: str) -> str | None:
    """Create an outfit image and return its saved /uploads link."""
    creds = _cloudflare_credentials()
    if creds is None or not prompt.strip():
        return None
    env_model = os.getenv("CLOUDFLARE_IMAGE_MODEL", "").strip()
    models = ([env_model] if env_model else []) + [m for m in CLOUDFLARE_IMAGE_MODELS if m != env_model]
    clean = prompt.strip()[:400]
    for model in models:
        payload: dict = {"prompt": clean}
        if "flux" in model:
            payload["steps"] = 4
        found = _cloudflare_run(model, payload, timeout=90)
        if found is None:
            continue
        raw, content_type = found
        data: bytes | None = None
        if content_type.startswith("image/"):
            data = raw
        else:
            try:
                body = json.loads(raw.decode("utf-8", "replace"))
            except ValueError:
                body = None
            image = body.get("result", {}).get("image") if isinstance(body, dict) else None
            if isinstance(image, str) and image:
                if image.startswith("data:") and "," in image:
                    image = image.split(",", 1)[1]
                try:
                    data = base64.b64decode(image)
                except (ValueError, TypeError):
                    data = None
        if data and len(data) > 1000:
            data = _fix_black_borders(data)
            ext = ".png" if data.startswith(b"\x89PNG") else ".jpg"
            mime = "image/png" if ext == ".png" else "image/jpeg"
            filename = f"coral-{secrets.token_hex(12)}{ext}"
            return save_upload("coral", filename, data, mime)
    return None


def gemini_reply(messages: list[dict]) -> str | None:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    try:
        from google import genai
        from google.genai import types
    except ImportError:
        return None

    from .ai_providers import SYSTEM_PROMPT

    contents = []
    for message in messages:
        if message["role"] == "system":
            continue
        contents.append(
            types.Content(
                role="user" if message["role"] == "user" else "model",
                parts=[types.Part(text=message["content"])],
            )
        )
    if not contents:
        return None
    client = genai.Client(api_key=api_key)
    model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
    response = client.models.generate_content(
        model=model,
        contents=contents,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            temperature=0.6,
            max_output_tokens=1600,
        ),
    )
    text = getattr(response, "text", None)
    return text.strip() if isinstance(text, str) and text.strip() else None
