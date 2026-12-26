"""Kaen Zw API.

The API serves three things:
- the ChatGPT-style assistant at /api/v1/chat,
- the shop workspace (shop, products, saved items and WhatsApp enquiries),
- accounts, reviews and merchant TrustScore,
- the social feed, Reels, SnapFind photo search, TrendGraph and merchant verification,
- public product pages at /product/{id}.
"""
import logging
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from .accounts import router as accounts_router
from .accounts_saved import router as accounts_saved_router
from .assistant import router as assistant_router
from .database import Base, engine
from .media_store import read_upload
from .accounts_auth import router as accounts_auth_router
from .social_feed import router as social_feed_router
from .workspaces_shop import router as workspace_shop_router
from .product_page import router as product_page_router
from .reels import router as reels_router
from .social import router as social_router
from .social_extra import router as social_extra_router
from .store import router as store_router
from .trends import router as trends_router
from .trust import router as trust_router
from .uploads_api import router as uploads_router
from .verification import router as verification_router
from .workspaces import router as workspace_router
from .workspaces_orders import router as workspace_orders_router
from .workspaces_ai import router as workspaces_ai_router
from .workspaces_products import router as workspace_products_router

production_mode = os.getenv("APP_ENV", "production").strip().casefold() == "production"
logger = logging.getLogger(__name__)

app = FastAPI(
    title="Kaen Zw API",
    version="3.5.0",
    docs_url=None if production_mode else "/docs",
    redoc_url=None if production_mode else "/redoc",
    openapi_url=None if production_mode else "/openapi.json",
)

default_origins = "http://localhost:4176,http://localhost:5173"
# The public site is always allowed, even if CORS_ORIGINS was set before the
# domain existed. Buyers on kaenzw.co.zw must reach the API.
SITE_ORIGINS = (
    "https://kaenzw.co.zw",
    "https://www.kaenzw.co.zw",
    # Old address kept until the domain move is finished. Remove after that.
    "https://zimshopai.co.zw",
    "https://www.zimshopai.co.zw",
)
allowed_origins = list(dict.fromkeys([
    *SITE_ORIGINS,
    *[
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", default_origins).split(",")
        if origin.strip()
    ],
]))
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(assistant_router)
app.include_router(accounts_router)
app.include_router(accounts_saved_router)
app.include_router(workspace_router)
app.include_router(workspace_orders_router)
app.include_router(workspaces_ai_router)
app.include_router(workspace_products_router)
app.include_router(trust_router)
app.include_router(social_router)
app.include_router(social_extra_router)
app.include_router(reels_router)
app.include_router(store_router)
app.include_router(trends_router)
app.include_router(uploads_router)
app.include_router(verification_router)
app.include_router(accounts_auth_router)
app.include_router(social_feed_router)
app.include_router(workspace_shop_router)
app.include_router(product_page_router)

@app.get("/uploads/{relative:path}")
def serve_upload(relative: str, request: Request) -> Response:
    """Serve an uploaded photo, reel or sound from the database (or local disk)."""
    found = read_upload(relative)
    if found is None:
        raise HTTPException(status_code=404, detail="File not found.")
    data, content_type = found
    headers = {"Cache-Control": "public, max-age=86400", "Accept-Ranges": "bytes"}
    start, end, code = 0, len(data) - 1, 200
    asked = request.headers.get("range", "")
    if asked.startswith("bytes=") and data:
        left, _, right = asked[6:].split(",")[0].strip().partition("-")
        try:
            if left:
                start, end = int(left), int(right) if right else len(data) - 1
            else:
                start, end = max(0, len(data) - int(right or 0)), len(data) - 1
        except ValueError:
            start, end = 0, len(data) - 1
        if start >= len(data) or start > end:
            return Response(status_code=416, headers={"Content-Range": f"bytes */{len(data)}"})
        end = min(end, len(data) - 1)
        code = 206
        headers["Content-Range"] = f"bytes {start}-{end}/{len(data)}"
    body = data[start:end + 1]
    headers["Content-Length"] = str(len(body))
    return Response(content=body, status_code=code, media_type=content_type, headers=headers)


@app.on_event("startup")
def initialize_database() -> None:
    if production_mode:
        required = ["DATABASE_URL", "CORS_ORIGINS"]
        missing = [key for key in required if not os.getenv(key, "").strip()]
        if missing:
            raise RuntimeError(f"Missing required production settings: {', '.join(missing)}")
        if not os.getenv("DATABASE_URL", "").startswith(("postgresql://", "postgresql+")):
            raise RuntimeError("Production requires PostgreSQL; SQLite is not supported.")
        production_origins = [origin.strip() for origin in os.getenv("CORS_ORIGINS", "").split(",") if origin.strip()]
        if not production_origins or any(not origin.startswith("https://") for origin in production_origins):
            raise RuntimeError("Production CORS_ORIGINS must contain only explicit HTTPS origins.")
        if os.getenv("ALLOW_DEV_ORIGINS", "").strip().casefold() == "true":
            raise RuntimeError("ALLOW_DEV_ORIGINS must be off in production.")

    Base.metadata.create_all(bind=engine)
    from .migrations import (
        migrate_accounts_schema, migrate_bot_product_image_schema, migrate_orders_schema, migrate_profile_schema, migrate_sms_schema,
    )

    migrate_sms_schema(engine)
    migrate_accounts_schema(engine)
    migrate_orders_schema(engine)
    migrate_bot_product_image_schema(engine)
    migrate_profile_schema(engine)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
