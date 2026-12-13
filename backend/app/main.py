"""ZimShop AI API.

The API serves three things:
- the ChatGPT-style assistant at /api/v1/chat,
- the Alba Express marketplace at /api/v1/marketplace and /api/products,
- shared product links and the public subscription settings page.
"""
import asyncio
import logging
import os
import re
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .assistant import router as assistant_router
from .database import Base, SessionLocal, engine
from .marketplace import UPLOAD_DIR, purge_expired_search_queries, router as marketplace_router
from .product_link import router as product_link_router
from .subscriptions import router as subscriptions_router
from .workspaces import router as workspace_router

production_mode = os.getenv("APP_ENV", "production").strip().casefold() == "production"
logger = logging.getLogger(__name__)
search_query_cleanup_task: asyncio.Task[None] | None = None

app = FastAPI(
    title="ZimShop AI API",
    version="2.0.0",
    docs_url=None if production_mode else "/docs",
    redoc_url=None if production_mode else "/redoc",
    openapi_url=None if production_mode else "/openapi.json",
)

default_origins = "http://localhost:4176,http://localhost:5173"
allowed_origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", default_origins).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(assistant_router)
app.include_router(marketplace_router)
app.include_router(product_link_router)
app.include_router(subscriptions_router)
app.include_router(workspace_router)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="product-images")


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
        migrate_bot_product_image_schema,
        migrate_marketplace_terms_schema,
        migrate_sms_schema,
        migrate_subscription_schema,
    )

    migrate_sms_schema(engine)
    migrate_subscription_schema(engine)
    migrate_marketplace_terms_schema(engine)
    migrate_bot_product_image_schema(engine)
    with SessionLocal() as session:
        purge_expired_search_queries(session)
        session.commit()

    global search_query_cleanup_task
    if search_query_cleanup_task is None or search_query_cleanup_task.done():
        search_query_cleanup_task = asyncio.get_running_loop().create_task(
            search_query_retention_loop()
        )


async def search_query_retention_loop() -> None:
    while True:
        await asyncio.sleep(60 * 60 * 24)
        try:
            await asyncio.to_thread(purge_expired_search_queries_from_database)
        except Exception:
            logger.exception("Could not remove expired Smart Match search queries.")


def purge_expired_search_queries_from_database() -> None:
    with SessionLocal() as session:
        purge_expired_search_queries(session)
        session.commit()


@app.on_event("shutdown")
async def stop_search_query_retention_loop() -> None:
    global search_query_cleanup_task
    if search_query_cleanup_task is not None:
        search_query_cleanup_task.cancel()
        try:
            await search_query_cleanup_task
        except asyncio.CancelledError:
            pass
        search_query_cleanup_task = None


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
