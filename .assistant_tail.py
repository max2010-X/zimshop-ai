def _cloudflare_reply(messages: list[dict[str, str]]) -> str | None:
    token = os.getenv("CLOUDFLARE_API_TOKEN", "").strip()
    account_id = os.getenv("CLOUDFLARE_ACCOUNT_ID", "").strip()
    if not token or not account_id:
        return None
    payload = {"messages": messages, "temperature": 0.6}
    http_request = request.Request(
        f"https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/"
        f"{os.getenv('CLOUDFLARE_MODEL', '@cf/meta/llama-3.1-8b-instruct').strip()}",
        data=json.dumps(payload).encode(),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        method="POST",
    )
    with request.urlopen(http_request, timeout=60) as response:
        body = json.loads(response.read().decode())
    text = body.get("result", {}).get("response")
    return text if isinstance(text, str) and text.strip() else None


def _gemini_reply(messages: list[dict[str, str]]) -> str | None:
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
    response = client.models.generate_content(
        model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash",
        contents=contents,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            temperature=0.6,
        ),
    )
    text = getattr(response, "text", None)
    return text if isinstance(text, str) and text.strip() else None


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
        except (error.HTTPError, error.URLError, ValueError, TimeoutError) as exc:
            logger.warning("AI provider %s failed: %s", name, exc)
            last_error = f"{name} could not answer right now."
            if sent_any:
                yield _sse("error", {"detail": "The answer stopped early. Please try again."})
                return

    for name, call in (("Cloudflare AI", _cloudflare_reply), ("Gemini", _gemini_reply)):
        try:
            if name == "Cloudflare AI":
                text = call(messages)
            else:
                text = call(history)
        except Exception as exc:  # noqa: BLE001 - provider errors vary
            logger.warning("AI provider %s failed: %s", name, exc)
            last_error = f"{name} could not answer right now."
            continue
        if text:
            yield _sse("delta", {"text": text})
            yield _sse("done", {"provider": name})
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
