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

from .accounts import current_account, owner_key, require_account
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
    audio_url: str | None = Field(default=None, max_length=1000)
    audio_title: str = Field(default="", max_length=120)
    product_id: UUID | None = None


class CommentPayload(BaseModel):
    body: str = Field(min_length=1, max_length=400)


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


def author_avatar(session: Session, key: str) -> str | None:
    """The profile photo shown on posts, reels, products and comments."""
    profile = session.get(ShopProfile, key)
    if profile is not None and profile.logo_url:
        return profile.logo_url
    if key.startswith("acct-"):
        from .models import ShopAccount
        try:
            account = session.get(ShopAccount, UUID(hex=key[5:]))
        except ValueError:
            account = None
        if account is not None:
            return getattr(account, "avatar_url", None)
    return None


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
        "avatar_url": author_avatar(session, post.owner_key),
        "audio_url": getattr(post, "audio_url", None),
        "audio_title": getattr(post, "audio_title", "") or "",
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
                "avatar_url": getattr(comment, "author_avatar", None) or author_avatar(session, comment.owner_key),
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
        "me": {"name": name, "shop_name": shop, "town": town, "verified": is_verified(session, viewer),
               "avatar_url": author_avatar(session, viewer)},
    }


@router.post("/feed", status_code=status.HTTP_201_CREATED)
def create_post(payload: PostPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    require_account(request, session)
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
    audio = (payload.audio_url or "").strip() or None
    if audio and not (audio.startswith("/uploads/") or re.match(r"^https?://", audio, re.IGNORECASE)):
        raise HTTPException(status_code=422, detail="Upload the sound first, or paste an https:// sound link.")
    post = FeedPost(
        owner_key=viewer,
        author_name=name,
        shop_name=shop,
        town=town,
        kind="video" if link else "photo" if media else "text",
        body=body,
        media_url=media,
        link_url=link,
        audio_url=audio,
        audio_title=payload.audio_title.strip()[:120],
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
