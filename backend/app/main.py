"""ZimShop AI API.

A clothing rental marketplace for Zimbabwe:
- accounts and sign-in (renter and lender are the same kind of account),
- listings, the discovery feed, the "Your Rotation" feed and natural-language search,
- bookings, payments, reviews and ID verification,
- in-app chat between renters and owners,
- people matching by town, interests and shared taste,
- the ZimShop AI rental assistant at /api/v1/chat,
- admin controls for payment checks and ID checks (X-Admin-Key).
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
from .feedback import router as feedback_router
from .assistant import router as assistant_router
from .bookings import router as bookings_router
from .database import Base, engine
from .media_store import read_upload
from .messages import router as messages_router
from .people import router as people_router
from .rental import router as rental_router
from .safety import router as safety_router
from .scheduling import router as scheduling_router
from .uploads_api import router as uploads_router

production_mode = os.getenv("APP_ENV", "production").strip().casefold() == "production"
logger = logging.getLogger(__name__)

app = FastAPI(
    title="ZimShop AI API",
    version="4.1.0",
    docs_url=None if production_mode else "/docs",
    redoc_url=None if production_mode else "/redoc",
    openapi_url=None if production_mode else "/openapi.json",
)

default_origins = "http://localhost:4176,http://localhost:5173"
SITE_ORIGINS = (
    "https://zimshopai.co.zw",
    "https://www.zimshopai.co.zw",
)
allowed_origins = list(dict.fromkeys([
    *SITE_ORIGINS,
    *[origin.strip() for origin in os.getenv("CORS_ORIGINS", default_origins).split(",") if origin.strip()],
]))
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(accounts_router)
app.include_router(feedback_router)
app.include_router(uploads_router)
app.include_router(rental_router)
app.include_router(scheduling_router)
app.include_router(safety_router)
app.include_router(bookings_router)
app.include_router(messages_router)
app.include_router(people_router)
app.include_router(assistant_router)


@app.get("/uploads/{relative:path}")
def serve_upload(relative: str, request: Request) -> Response:
    """Serve an uploaded photo, ID scan or selfie from the database (or local disk)."""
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


def _ensure_listing_type_column() -> None:
    """Add the listing_type column to old databases (SQLite and Postgres)."""
    from sqlalchemy import inspect, text
    try:
        columns = {row["name"] for row in inspect(engine).get_columns("rental_listings")}
    except Exception:
        columns = set()
    if "listing_type" in columns:
        return
    with engine.begin() as connection:
        connection.execute(text("ALTER TABLE rental_listings ADD COLUMN listing_type VARCHAR(10) NOT NULL DEFAULT 'rent'"))


# Tables kept when the old data tables are rebuilt: accounts, sign-in sessions,
# private account details, standing, profiles, checks and uploaded photos.
KEEP_TABLES = {
    "shop_accounts", "account_sessions", "media_blobs",
    "rental_account_details", "rental_account_standing",
    "rental_owner_profiles", "rental_verifications", "rental_interests",
}
SCHEMA_VERSION = 2


def _reset_old_tables() -> None:
    """Run once: drop old data tables, keep account tables, then create fresh tables."""
    from sqlalchemy import inspect, text
    from sqlalchemy.schema import CreateTable
    inspector = inspect(engine)
    with engine.begin() as connection:
        if "schema_versions" not in inspector.get_table_names():
            connection.execute(text("CREATE TABLE schema_versions (version INTEGER NOT NULL)"))
        row = connection.execute(text("SELECT version FROM schema_versions")).first()
        if row is not None and int(row[0]) >= SCHEMA_VERSION:
            return
        drop_suffix = " CASCADE" if engine.dialect.name == "postgresql" else ""
        for name in inspector.get_table_names():
            if name in KEEP_TABLES or name == "schema_versions" or name.startswith("sqlite_"):
                continue
            connection.execute(text(f'DROP TABLE IF EXISTS "{name}"{drop_suffix}'))
        for table in Base.metadata.sorted_tables:
            if table.name in KEEP_TABLES:
                continue
            connection.execute(CreateTable(table, if_not_exists=True))
        connection.execute(text("DELETE FROM schema_versions"))
        connection.execute(text("INSERT INTO schema_versions (version) VALUES (:version)"), {"version": SCHEMA_VERSION})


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
    _reset_old_tables()
    Base.metadata.create_all(bind=engine)
    _ensure_listing_type_column()


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
