"""Reels: short vertical videos with a product on screen.

A reel is a feed row with `kind="reel"`. The cover photo stays in
`media_url`, the MP4 link goes in `link_url`, and likes reuse the feed like
table. No new table is needed, so an older database keeps working.
"""
from __future__ import annotations

import re
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .accounts import owner_key, require_account
from .database import get_session
from .models import FeedComment, FeedLike, FeedPost, ShopProduct
from .social import CommentPayload, _first_photo, _iso, author_avatar, author_name, is_verified

router = APIRouter(prefix="/api", tags=["reels"])

REEL_KIND = "reel"
# A video posted on the home feed is also a reel, so it shows in Reels too.
REEL_KINDS = (REEL_KIND, "video")


class ReelPayload(BaseModel):
    caption: str = Field(default="", max_length=400)
    poster_url: str | None = Field(default=None, max_length=1000)
    video_url: str | None = Field(default=None, max_length=1000)
    audio_url: str | None = Field(default=None, max_length=1000)
    audio_title: str = Field(default="", max_length=120)
    product_id: UUID | None = None


def reel_dict(post: FeedPost, session: Session, viewer: str) -> dict[str, Any]:
    likes = list(session.scalars(select(FeedLike).where(FeedLike.post_id == post.id)))
    comments = list(session.scalars(
        select(FeedComment).where(FeedComment.post_id == post.id)
        .order_by(FeedComment.created_at.asc())
    ))
    product = session.get(ShopProduct, post.product_id) if post.product_id else None
    product_payload = None
    if product is not None:
        _, product_shop, _ = author_name(session, product.client_id)
        product_payload = {
            "id": str(product.id),
            "name": product.name,
            "price": round(float(product.price or 0), 2),
            "photo": _first_photo(product),
            "town": product.town,
            "link": f"/#/business/{product.client_id}?product={product.id}",
            "business_url": f"/#/business/{product.client_id}",
            "shop_name": product_shop,
            "shop_avatar": author_avatar(session, product.client_id),
        }
    if not post.shop_name:
        _, shop_name, town = author_name(session, post.owner_key)
    else:
        shop_name, town = post.shop_name, post.town
    return {
        "id": str(post.id),
        "author": post.author_name or "ZimShop user",
        "avatar_url": author_avatar(session, post.owner_key),
        "shop_name": shop_name,
        "town": town,
        "verified": is_verified(session, post.owner_key),
        "mine": post.owner_key == viewer,
        "caption": post.body,
        "poster_url": post.media_url,
        "video_url": post.link_url,
        "audio_url": getattr(post, "audio_url", None),
        "audio_title": getattr(post, "audio_title", "") or "",
        "business_url": f"/#/business/{post.owner_key}",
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
            for comment in comments[-30:]
        ],
        "comment_count": len(comments),
        "at": _iso(post.created_at),
    }


@router.get("/reels")
def read_reels(request: Request, limit: int = 30, session: Session = Depends(get_session)) -> dict[str, Any]:
    viewer = owner_key(request, session)
    rows = list(session.scalars(
        select(FeedPost)
        .where(FeedPost.kind.in_(REEL_KINDS))
        .order_by(FeedPost.created_at.desc())
        .limit(max(1, min(limit, 60)))
    ))
    name, shop, town = author_name(session, viewer)
    return {
        "reels": [reel_dict(row, session, viewer) for row in rows],
        "me": {"name": name, "shop_name": shop, "town": town, "verified": is_verified(session, viewer),
               "avatar_url": author_avatar(session, viewer)},
    }


@router.post("/reels", status_code=status.HTTP_201_CREATED)
def create_reel(payload: ReelPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    require_account(request, session)
    viewer = owner_key(request, session)
    caption = payload.caption.strip()
    poster = (payload.poster_url or "").strip() or None
    video = (payload.video_url or "").strip() or None
    audio = (payload.audio_url or "").strip() or None
    if not caption and not poster and not video:
        raise HTTPException(status_code=422, detail="Write a caption or add a photo or a video.")
    if video and not (video.startswith("/uploads/") or re.match(r"^https?://", video, re.IGNORECASE)):
        raise HTTPException(status_code=422, detail="Upload the video or paste an https:// link.")
    if poster and not (poster.startswith("/uploads/") or re.match(r"^https?://", poster, re.IGNORECASE)):
        raise HTTPException(status_code=422, detail="Upload the photo first.")
    if audio and not (audio.startswith("/uploads/") or re.match(r"^https?://", audio, re.IGNORECASE)):
        raise HTTPException(status_code=422, detail="Upload the sound first, or paste an https:// sound link.")
    product = session.get(ShopProduct, payload.product_id) if payload.product_id else None
    if payload.product_id and product is None:
        raise HTTPException(status_code=404, detail="That product no longer exists.")
    name, shop, town = author_name(session, viewer)
    reel = FeedPost(
        owner_key=viewer,
        author_name=name,
        shop_name=shop,
        town=town,
        kind=REEL_KIND,
        body=caption,
        media_url=poster,
        link_url=video,
        audio_url=audio,
        audio_title=payload.audio_title.strip()[:120],
        product_id=product.id if product else None,
    )
    session.add(reel)
    session.commit()
    session.refresh(reel)
    return reel_dict(reel, session, viewer)


@router.post("/reels/{reel_id}/like")
def toggle_reel_like(reel_id: UUID, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    require_account(request, session)
    viewer = owner_key(request, session)
    reel = session.get(FeedPost, reel_id)
    if reel is None or reel.kind not in REEL_KINDS:
        raise HTTPException(status_code=404, detail="That reel is gone.")
    like = session.scalar(select(FeedLike).where(FeedLike.post_id == reel.id, FeedLike.owner_key == viewer))
    if like is None:
        session.add(FeedLike(post_id=reel.id, owner_key=viewer))
    else:
        session.delete(like)
    session.commit()
    return reel_dict(reel, session, viewer)


@router.post("/reels/{reel_id}/comments", status_code=status.HTTP_201_CREATED)
def add_reel_comment(
    reel_id: UUID,
    payload: CommentPayload,
    request: Request,
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    require_account(request, session)
    viewer = owner_key(request, session)
    reel = session.get(FeedPost, reel_id)
    if reel is None or reel.kind not in REEL_KINDS:
        raise HTTPException(status_code=404, detail="That reel is gone.")
    body = payload.body.strip()
    if not body:
        raise HTTPException(status_code=422, detail="Write a comment first.")
    name, _, _ = author_name(session, viewer)
    session.add(FeedComment(post_id=reel.id, owner_key=viewer, author_name=name,
                            author_avatar=author_avatar(session, viewer), body=body))
    session.commit()
    session.refresh(reel)
    return reel_dict(reel, session, viewer)


@router.delete("/reels/{reel_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_reel(reel_id: UUID, request: Request, session: Session = Depends(get_session)) -> None:
    viewer = owner_key(request, session)
    reel = session.get(FeedPost, reel_id)
    if reel is None or reel.kind not in REEL_KINDS:
        return
    if reel.owner_key != viewer:
        raise HTTPException(status_code=403, detail="You can only delete your own reel.")
    for row in session.scalars(select(FeedLike).where(FeedLike.post_id == reel.id)):
        session.delete(row)
    for row in session.scalars(select(FeedComment).where(FeedComment.post_id == reel.id)):
        session.delete(row)
    session.delete(reel)
    session.commit()
