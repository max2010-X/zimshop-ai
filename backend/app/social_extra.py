"""SnapFind, TrendGraph and merchant verification (split from social.py)."""
from __future__ import annotations

import io
import secrets

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .accounts import owner_key
from .database import get_session
from .media_store import read_upload, save_upload
from .models import (
    FeedPost, ShopOrder, ShopProduct, ShopProfile, ShopVerification,
)
from .social import _first_photo, _iso, is_verified

# Signature helpers (moved from social.py so each file stays small).
def _local_path(url: str) -> bytes | None:
    """Turn /uploads/... into the file bytes from the database or disk."""
    if not url or not url.startswith("/uploads/"):
        return None
    found = read_upload(url[len("/uploads/"):])
    return found[0] if found else None

def _signature(data: bytes) -> list[float] | None:
    try:
        from PIL import Image
    except ImportError:
        return None
    try:
        image = Image.open(io.BytesIO(data)).convert("RGB")
    except Exception:
        return None
    small = image.resize((SIGNATURE_GRID, SIGNATURE_GRID))
    values: list[float] = []
    for red, green, blue in small.getdata():
        values.extend((red / 255, green / 255, blue / 255))
    return values

def _distance(left: list[float], right: list[float]) -> float:
    if len(left) != len(right):
        return 1.0
    return sum(abs(a - b) for a, b in zip(left, right)) / len(left)

router = APIRouter(prefix="/api", tags=["social-extra"])
SITE_URL = "https://www.zimshopai.co.zw"
MAX_PHOTO = 5 * 1024 * 1024
PHOTO_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
SIGNATURE_GRID = 8

# --------------------------------------------------------------------------
# SnapFind: find live products that look like an uploaded photo.
# --------------------------------------------------------------------------

@router.post("/snapfind", status_code=status.HTTP_201_CREATED)
async def snapfind(image: UploadFile = File(...), session: Session = Depends(get_session)) -> dict[str, Any]:
    extension = PHOTO_TYPES.get(image.content_type or "")
    if extension is None:
        raise HTTPException(status_code=415, detail="Upload a JPEG, PNG or WebP photo.")
    data = await image.read(MAX_PHOTO + 1)
    if len(data) > MAX_PHOTO:
        raise HTTPException(status_code=413, detail="The photo must be 5 MB or smaller.")
    signature = _signature(data)
    if signature is None:
        raise HTTPException(status_code=415, detail="The file is not a real image.")

    filename = f"{secrets.token_hex(16)}{extension}"
    photo_url = save_upload("snap", filename, data, image.content_type)

    products = [
        product
        for product in session.scalars(
            select(ShopProduct).where(ShopProduct.status == "live").order_by(ShopProduct.created_at.desc()).limit(240)
        )
    ]
    scored: list[tuple[float, ShopProduct]] = []
    for product in products:
        photo = _first_photo(product)
        raw = _local_path(photo) if photo else None
        if not raw:
            continue
        other = _signature(raw)
        if other is None:
            continue
        scored.append((_distance(signature, other), product))
    scored.sort(key=lambda row: row[0])

    matches = []
    for distance, product in scored[:8]:
        score = int(max(0, min(99, round((1 - distance) * 100))))
        profile = session.get(ShopProfile, product.client_id)
        matches.append({
            "id": str(product.id),
            "name": product.name,
            "price": round(float(product.price or 0), 2),
            "photo": _first_photo(product),
            "town": product.town,
            "category": product.category,
            "stock": product.stock,
            "shop_name": profile.shop_name if profile else "",
            "verified": is_verified(session, product.client_id),
            "look": score,
            "link": f"/product/{product.id}",
        })
    return {
        "photo": photo_url,
        "matches": matches,
        "compared": len(scored),
        "note": "Matched by colour and shape, not by name. Check the photo and the price with the seller.",
    }
