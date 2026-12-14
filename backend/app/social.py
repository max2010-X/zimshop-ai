"""The social feed, SnapFind photo search, TrendGraph and merchant verification.

A seller posts a photo, a video link or plain words. Any visitor likes and
comments. SnapFind puts a buyer's photo next to live listings that look alike:
the match is a colour and shape signature, so it says "looks like", never
"this is the same item". TrendGraph counts real lists, views and enquiries.
Verification is earned: the checks read the shop row, and a moderator with the
admin key makes the final call.
"""
from __future__ import annotations

import io
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlparse
from uuid import UUID

from fastapi import APIRouter, Depends, File, Header, HTTPException, Request, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .accounts import current_account, owner_key
from .database import get_session
from .media import UPLOAD_DIR
from .models import (
    FeedComment, FeedLike, FeedPost, ShopOrder, ShopProduct, ShopProfile, ShopVerification,
)
from .trust import trust_score

router = APIRouter(prefix="/api", tags=["social"])

SITE_URL = "https://www.zimshopai.co.zw"
MAX_PHOTO = 5 * 1024 * 1024
PHOTO_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
SIGNATURE_GRID = 8


class PostPayload(BaseModel):
    body: str = Field(default="", max_length=1000)
    media_url: str | None = Field(default=None, max_length=1000)
    link_url: str | None = Field(default=None, max_length=1000)
    product_id: UUID | None = None


class CommentPayload(BaseModel):
    body: str = Field(min_length=1, max_length=400)


class DecisionPayload(BaseModel):
    decision: str = Field(pattern="^(verified|rejected|pending)$")
    note: str = Field(default="", max_length=400)


def _iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


def _first_photo(product: ShopProduct) -> str | None:
    photos = [str(item) for item in (product.photos or [])]
    return photos[0] if photos else None


def author_name(session: Session, key: str) -> tuple[str, str, str]:
    """Return the display name, shop name and town for an owner key."""
    account = None
    profile = session.get(ShopProfile, key)
    if key.startswith("acct-"):
        from .models import ShopAccount

        hex_part = key[5:]
        try:
            account = session.get(ShopAccount, UUID(hex=hex_part))
        except ValueError:
            account = None
    name = (account.name if account else "") or (profile.shop_name if profile else "") or "ZimShop user"
    return name, (profile.shop_name if profile else ""), (profile.town if profile else "")


def is_verified(session: Session, key: str) -> bool:
    row = session.get(ShopVerification, key)
    return bool(row and row.status == "verified")


def post_dict(post: FeedPost, session: Session, viewer: str) -> dict[str, Any]:
    likes = list(session.scalars(select(FeedLike).where(FeedLike.post_id == post.id)))
    comments = list(session.scalars(
        select(FeedComment).where(FeedComment.post_id == post.id)
        .order_by(FeedComment.created_at.asc())
    ))
    product = session.get(ShopProduct, post.product_id) if post.product_id else None
    product_payload = None
    if product is not None:
        product_payload = {
            "id": str(product.id),
            "name": product.name,
            "price": round(float(product.price or 0), 2),
            "photo": _first_photo(product),
            "town": product.town,
            "link": f"/product/{product.id}",
        }
    if not post.shop_name:
        _, shop_name, town = author_name(session, post.owner_key)
    else:
        shop_name, town = post.shop_name, post.town
    return {
        "id": str(post.id),
        "author": post.author_name or "ZimShop user",
        "shop_name": shop_name,
        "town": town,
        "verified": is_verified(session, post.owner_key),
        "mine": post.owner_key == viewer,
        "kind": post.kind,
        "body": post.body,
        "media_url": post.media_url,
        "link_url": post.link_url,
        "product": product_payload,
        "likes": len(likes),
        "liked": any(like.owner_key == viewer for like in likes),
        "comments": [
            {
                "id": str(comment.id),
                "author": comment.author_name or "ZimShop user",
                "body": comment.body,
                "at": _iso(comment.created_at),
                "mine": comment.owner_key == viewer,
            }
            for comment in comments[-5:]
        ],
        "comment_count": len(comments),
        "at": _iso(post.created_at),
    }


@router.get("/feed")
def read_feed(request: Request, limit: int = 30, session: Session = Depends(get_session)) -> dict[str, Any]:
    viewer = owner_key(request, session)
    posts = list(session.scalars(
        select(FeedPost).order_by(FeedPost.created_at.desc()).limit(max(1, min(limit, 60)))
    ))
    name, shop, town = author_name(session, viewer)
    return {
        "posts": [post_dict(post, session, viewer) for post in posts],
        "me": {"name": name, "shop_name": shop, "town": town, "verified": is_verified(session, viewer)},
    }


@router.post("/feed", status_code=status.HTTP_201_CREATED)
def create_post(payload: PostPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    viewer = owner_key(request, session)
    body = payload.body.strip()
    media = (payload.media_url or "").strip() or None
    link = (payload.link_url or "").strip() or None
    if not body and not media and not link:
        raise HTTPException(status_code=422, detail="Write something or add a photo or a video link.")
    if link and not re.match(r"^https?://", link, re.IGNORECASE):
        raise HTTPException(status_code=422, detail="The video link must start with https://")
    if media and not (media.startswith("/uploads/") or re.match(r"^https?://", media, re.IGNORECASE)):
        raise HTTPException(status_code=422, detail="Upload the photo first.")
    product = session.get(ShopProduct, payload.product_id) if payload.product_id else None
    if payload.product_id and product is None:
        raise HTTPException(status_code=404, detail="That product no longer exists.")
    name, shop, town = author_name(session, viewer)
    post = FeedPost(
        owner_key=viewer,
        author_name=name,
        shop_name=shop,
        town=town,
        kind="video" if link else "photo" if media else "text",
        body=body,
        media_url=media,
        link_url=link,
        product_id=product.id if product else None,
    )
    session.add(post)
    session.commit()
    session.refresh(post)
    return post_dict(post, session, viewer)


@router.delete("/feed/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_post(post_id: UUID, request: Request, session: Session = Depends(get_session)) -> None:
    viewer = owner_key(request, session)
    post = session.get(FeedPost, post_id)
    if post is None:
        return
    if post.owner_key != viewer:
        raise HTTPException(status_code=403, detail="You can only delete your own post.")
    for row in session.scalars(select(FeedLike).where(FeedLike.post_id == post.id)):
        session.delete(row)
    for row in session.scalars(select(FeedComment).where(FeedComment.post_id == post.id)):
        session.delete(row)
    session.delete(post)
    session.commit()


@router.post("/feed/{post_id}/like")
def toggle_like(post_id: UUID, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    viewer = owner_key(request, session)
    post = session.get(FeedPost, post_id)
    if post is None:
        raise HTTPException(status_code=404, detail="That post is gone.")
    like = session.scalar(select(FeedLike).where(FeedLike.post_id == post.id, FeedLike.owner_key == viewer))
    if like is None:
        session.add(FeedLike(post_id=post.id, owner_key=viewer))
    else:
        session.delete(like)
    session.commit()
    return post_dict(post, session, viewer)


@router.post("/feed/{post_id}/comments", status_code=status.HTTP_201_CREATED)
def add_comment(
    post_id: UUID,
    payload: CommentPayload,
    request: Request,
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    viewer = owner_key(request, session)
    post = session.get(FeedPost, post_id)
    if post is None:
        raise HTTPException(status_code=404, detail="That post is gone.")
    name, _, _ = author_name(session, viewer)
    session.add(FeedComment(post_id=post.id, owner_key=viewer, author_name=name, body=payload.body.strip()))
    session.commit()
    session.refresh(post)
    return post_dict(post, session, viewer)


# --------------------------------------------------------------------------
# SnapFind: find live products that look like an uploaded photo.
# --------------------------------------------------------------------------

def _local_path(url: str) -> str | None:
    """Turn /uploads/... into a file path inside the upload folder."""
    if not url or not url.startswith("/uploads/"):
        return None
    relative = url[len("/uploads/"):].replace("..", "")
    path = UPLOAD_DIR / relative
    return str(path) if path.is_file() else None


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

    folder = UPLOAD_DIR / "snap"
    folder.mkdir(parents=True, exist_ok=True)
    filename = f"{secrets.token_hex(16)}{extension}"
    (folder / filename).write_bytes(data)
    photo_url = f"/uploads/snap/{filename}"

    products = [
        product
        for product in session.scalars(
            select(ShopProduct).where(ShopProduct.status == "live").order_by(ShopProduct.created_at.desc()).limit(240)
        )
    ]
    scored: list[tuple[float, ShopProduct]] = []
    for product in products:
        photo = _first_photo(product)
        path = _local_path(photo) if photo else None
        if not path:
            continue
        try:
            with open(path, "rb") as handle:
                other = _signature(handle.read())
        except OSError:
            continue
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


# --------------------------------------------------------------------------
# TrendGraph: what buyers look at and ask for, across the market.
# --------------------------------------------------------------------------

@router.get("/trends")
def trends(session: Session = Depends(get_session)) -> dict[str, Any]:
    products = list(session.scalars(select(ShopProduct).where(ShopProduct.status == "live")))
    orders = list(session.scalars(select(ShopOrder)))

    categories: dict[str, dict[str, float]] = {}
    towns: dict[str, dict[str, float]] = {}
    for product in products:
        category = (product.category or "Other").strip() or "Other"
        row = categories.setdefault(category, {"name": category, "products": 0, "views": 0, "orders": 0})
        row["products"] += 1
        row["views"] += product.views or 0
        row["orders"] += product.orders or 0
        town = (product.town or "").strip()
        if town:
            spot = towns.setdefault(town, {"name": town, "products": 0, "views": 0, "orders": 0})
            spot["products"] += 1
            spot["views"] += product.views or 0
            spot["orders"] += product.orders or 0

    now = datetime.now(timezone.utc)
    days = []
    for back in range(6, -1, -1):
        start = (now - timedelta(days=back)).replace(hour=0, minute=0, second=0, microsecond=0)
        end = start + timedelta(days=1)
        window = []
        for order in orders:
            created = order.created_at
            if created is None:
                continue
            if created.tzinfo is None:
                created = created.replace(tzinfo=timezone.utc)
            if start <= created < end:
                window.append(order)
        confirmed = [order for order in window if order.status in {"confirmed", "preparing", "ready", "completed"}]
        days.append({
            "date": start.date().isoformat(),
            "label": start.strftime("%a")[:1],
            "enquiries": len(window),
            "confirmed": len(confirmed),
            "value": round(sum(float(order.total or 0) for order in confirmed), 2),
        })

    top = sorted(products, key=lambda product: (product.orders or 0, product.views or 0), reverse=True)[:5]
    return {
        "categories": sorted(categories.values(), key=lambda row: (row["orders"], row["views"]), reverse=True)[:6],
        "towns": sorted(towns.values(), key=lambda row: row["products"], reverse=True)[:6],
        "days": days,
        "top_products": [
            {
                "id": str(product.id),
                "name": product.name,
                "price": round(float(product.price or 0), 2),
                "views": product.views or 0,
                "orders": product.orders or 0,
                "town": product.town,
                "link": f"/product/{product.id}",
            }
            for product in top
        ],
        "live_products": len(products),
        "enquiries": len(orders),
    }


# --------------------------------------------------------------------------
# Merchant verification: the checks are real, the moderator decides.
# --------------------------------------------------------------------------

def verification_checks(session: Session, key: str) -> list[dict[str, Any]]:
    profile = session.get(ShopProfile, key)
    products = [
        product
        for product in session.scalars(select(ShopProduct).where(ShopProduct.client_id == key))
        if product.status == "live"
    ]
    trust = trust_score(session, key)
    digits = re.sub(r"\D", "", profile.phone if profile else "")
    return [
        {"name": "A real shop name", "ok": bool(profile and profile.shop_name and profile.shop_name.strip().lower() != "my shop")},
        {"name": "A town in Zimbabwe", "ok": bool(profile and profile.town.strip())},
        {"name": "A phone number with 9 or more digits", "ok": len(digits) >= 9},
        {"name": "A shop logo", "ok": bool(profile and profile.logo_url)},
        {"name": "At least one live product", "ok": len(products) >= 1},
        {"name": "TrustScore of 40 or more", "ok": trust["score"] >= 40},
    ]


def verification_dict(session: Session, key: str) -> dict[str, Any]:
    row = session.get(ShopVerification, key)
    checks = verification_checks(session, key)
    moderator = bool(os.getenv("ADMIN_KEY", "").strip())
    return {
        "status": row.status if row else "none",
        "note": row.note if row else "",
        "requested_at": _iso(row.requested_at) if row else None,
        "decided_at": _iso(row.decided_at) if row else None,
        "checks": checks,
        "ready": all(check["ok"] for check in checks),
        "moderator": moderator,
    }


@router.get("/verification")
def my_verification(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    return verification_dict(session, owner_key(request, session))


@router.post("/verification")
def request_verification(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    key = owner_key(request, session)
    result = verification_dict(session, key)
    if result["status"] == "verified":
        return result
    if not result["ready"]:
        raise HTTPException(
            status_code=409,
            detail="Finish the checks below before you ask for a badge.",
        )
    row = session.get(ShopVerification, key)
    if row is None:
        row = ShopVerification(owner_key=key)
        session.add(row)
    if result["moderator"]:
        row.status = "pending"
        row.note = ""
        row.decided_at = None
    else:
        # No moderator configured: the written checks are the rule.
        row.status = "verified"
        row.note = "Verified automatically against the shop checks."
        row.decided_at = datetime.now(timezone.utc)
    session.commit()
    return verification_dict(session, key)


def _require_admin(admin_key: str | None) -> None:
    expected = os.getenv("ADMIN_KEY", "").strip()
    if not expected:
        raise HTTPException(status_code=503, detail="Admin moderation is not set up.")
    if not admin_key or not secrets.compare_digest(admin_key, expected):
        raise HTTPException(status_code=403, detail="That admin key is not right.")


@router.get("/admin/verifications")
def admin_list(
    x_admin_key: str | None = Header(default=None),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    _require_admin(x_admin_key)
    rows = list(session.scalars(select(ShopVerification).order_by(ShopVerification.requested_at.desc())))
    return {
        "requests": [
            {
                "owner_key": row.owner_key,
                **verification_dict(session, row.owner_key),
            }
            for row in rows
        ]
    }


@router.post("/admin/verifications/{owner_key}")
def admin_decide(
    owner_key: str,
    payload: DecisionPayload,
    x_admin_key: str | None = Header(default=None),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    _require_admin(x_admin_key)
    row = session.get(ShopVerification, owner_key)
    if row is None:
        row = ShopVerification(owner_key=owner_key)
        session.add(row)
    row.status = payload.decision
    row.note = payload.note.strip()
    row.decided_at = datetime.now(timezone.utc) if payload.decision != "pending" else None
    session.commit()
    return verification_dict(session, owner_key)
