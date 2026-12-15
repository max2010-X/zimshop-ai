"""Feed like and comment endpoints. Split from social.py."""
from __future__ import annotations
from typing import Any
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from .accounts import owner_key, require_account
from .database import get_session
from .models import FeedComment, FeedLike, FeedPost
from .social import CommentPayload, author_avatar, author_name, post_dict
router = APIRouter(prefix="/api", tags=["feed-interactions"])
@router.post("/feed/{post_id}/like")
def toggle_like(post_id: UUID, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    require_account(request, session)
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
    require_account(request, session)
    viewer = owner_key(request, session)
    post = session.get(FeedPost, post_id)
    if post is None:
        raise HTTPException(status_code=404, detail="That post is gone.")
    name, _, _ = author_name(session, viewer)
    session.add(FeedComment(post_id=post.id, owner_key=viewer, author_name=name,
                            author_avatar=author_avatar(session, viewer), body=payload.body.strip()))
    session.commit()
    session.refresh(post)
    return post_dict(post, session, viewer)
