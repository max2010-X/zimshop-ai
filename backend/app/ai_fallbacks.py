"""Fallback AI providers that do not stream: Cloudflare Workers AI and Gemini."""
from __future__ import annotations

import json
import os

from urllib import request

from .ai_providers import SYSTEM_PROMPT


def cloudflare_reply(messages: list[dict[str, str]]) -> str | None:
    token = os.getenv("CLOUDFLARE_API_TOKEN", "").strip()
    account_id = os.getenv("CLOUDFLARE_ACCOUNT_ID", "").strip()
    if not token or not account_id:
        return None
    payload = {"messages": messages, "temperature": 0.6}
    model = os.getenv("CLOUDFLARE_MODEL", "@cf/meta/llama-3.1-8b-instruct").strip()
    http_request = request.Request(
        f"https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{model}",
        data=json.dumps(payload).encode(),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        method="POST",
    )
    with request.urlopen(http_request, timeout=60) as response:
        body = json.loads(response.read().decode())
    text = body.get("result", {}).get("response")
    return text if isinstance(text, str) and text.strip() else None


def gemini_reply(messages: list[dict[str, str]]) -> str | None:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    try:
        from google import genai
        from google.genai import types
    except ImportError:
        return None

    contents = [
        types.Content(
            role="user" if message["role"] == "user" else "model",
            parts=[types.Part(text=message["content"])],
        )
        for message in messages
    ]
    client = genai.Client(api_key=api_key)
    model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
    response = client.models.generate_content(
        model=model,
        contents=contents,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            temperature=0.6,
        ),
    )
    text = getattr(response, "text", None)
    return text if isinstance(text, str) and text.strip() else None
