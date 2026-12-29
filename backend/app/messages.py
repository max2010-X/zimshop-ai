"""In-app chat between renters and owners, linked to a listing or a booking."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .accounts import account_key, key_to_uuid, owner_public, require_account
from .database import get_session
from .models import Booking, Conversation, Listing, Message, Notification, ShopAccount

router = APIRouter(prefix="/api", tags=["messages"])


class ConversationPayload(BaseModel):
    listing_id: str | None = None
    booking_id: str | None = None
    owner_key: str | None = None
    message: str = Field(default="", max_length=1000)


class MessagePayload(BaseModel):
    body: str = Field(default="", max_length=2000)
    image_url: str | None = Field(default=None, max_length=1000)


def _uuid(value: str | None, label: str) -> UUID | None:
    if not value:
        return None
    try:
        return UUID(value)
    except ValueError:
        raise HTTPException(status_code=404, detail=f"{label} not found.")


def _mine(session: Session, conversation_id: str, key: str) -> Conversation:
    try:
        row = session.get(Conversation, UUID(conversation_id))
    except ValueError:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    if row is None or key not in (row.renter_key, row.owner_key):
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return row


def conversation_dict(session: Session, row: Conversation, key: str) -> dict[str, Any]:
    other_key = row.owner_key if row.renter_key == key else row.renter_key
    messages = list(session.scalars(select(Message).where(Message.conversation_id == row.id).order_by(Message.created_at.asc())).all())
    unread = len([m for m in messages if m.sender_key != key and m.read_at is None])
    last = messages[-1] if messages else None
    listing = session.get(Listing, row.listing_id) if row.listing_id else None
    booking = session.get(Booking, row.booking_id) if row.booking_id else None
    return {
        "id": str(row.id),
        "other": owner_public(session, other_key),
        "listing_id": str(row.listing_id) if row.listing_id else None,
        "listing_title": (listing.title if listing else (booking.item_title if booking else "")),
        "listing_photo": (listing.photos[0] if listing and listing.photos else (booking.item_photo if booking else None)),
        "booking_id": str(row.booking_id) if row.booking_id else None,
        "booking_status": booking.status if booking else "",
        "booking_dates": (f"{booking.start_date.isoformat()} to {booking.end_date.isoformat()}" if booking else ""),
        "last_message": (last.body or ("Photo" if last.image_url else "")) if last else "",
        "last_at": (last.created_at.isoformat() if last and last.created_at else ""),
        "unread": unread,
        "updated_at": row.updated_at.isoformat() if row.updated_at else "",
    }


def _message_dict(row: Message, viewer_key: str = "") -> dict[str, Any]:
    return {
        "id": str(row.id), "sender_key": row.sender_key, "body": row.body,
        "image_url": row.image_url, "created_at": row.created_at.isoformat() if row.created_at else "",
        "read_at": row.read_at.isoformat() if row.read_at else None,
        "mine": row.sender_key == viewer_key,
    }


@router.get("/conversations")
def list_conversations(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    rows = list(session.scalars(select(Conversation).where(
        (Conversation.renter_key == key) | (Conversation.owner_key == key)
    ).order_by(Conversation.updated_at.desc())).all())
    return {"conversations": [conversation_dict(session, row, key) for row in rows]}


@router.post("/conversations", status_code=status.HTTP_201_CREATED)
def open_conversation(payload: ConversationPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    """Open or find the chat with an owner about a listing, or about a booking."""
    from .safety import require_not_restricted

    account = require_account(request, session)
    key = account_key(account)
    require_not_restricted(session, key)
    listing = None
    booking = None
    owner_key = (payload.owner_key or "").strip()
    listing_id = _uuid(payload.listing_id, "Listing")
    booking_id = _uuid(payload.booking_id, "Booking")
    if booking_id is not None:
        booking = session.get(Booking, booking_id)
        if booking is None or key not in (booking.owner_key, booking.renter_key):
            raise HTTPException(status_code=404, detail="Booking not found.")
        listing_id = booking.listing_id
        renter_key, owner_key = booking.renter_key, booking.owner_key
    elif listing_id is not None:
        listing = session.get(Listing, listing_id)
        if listing is None:
            raise HTTPException(status_code=404, detail="Listing not found.")
        renter_key, owner_key = key, listing.owner_key
    else:
        if not owner_key:
            raise HTTPException(status_code=422, detail="Choose a listing or an owner to chat with.")
        target_id = key_to_uuid(owner_key)
        if target_id is None or session.get(ShopAccount, target_id) is None:
            raise HTTPException(status_code=404, detail="That person is not on ZimShop AI.")
        renter_key = key
    if owner_key == key or renter_key == owner_key:
        raise HTTPException(status_code=422, detail="You cannot message yourself.")

    rows = list(session.scalars(select(Conversation).where(
        (Conversation.renter_key == key) | (Conversation.owner_key == key)).order_by(Conversation.created_at.asc())).all())
    found = None
    for row in rows:
        if booking is not None:
            if row.booking_id == booking.id:
                found = row
                break
        elif row.listing_id == listing_id and {row.renter_key, row.owner_key} == {renter_key, owner_key}:
            found = row
            break
    if found is None:
        found = Conversation(
            listing_id=listing_id, booking_id=booking.id if booking else None,
            renter_key=renter_key, owner_key=owner_key,
        )
        session.add(found)
        session.flush()
    if payload.message.strip():
        session.add(Message(conversation_id=found.id, sender_key=key, body=payload.message.strip()[:2000]))
        found.updated_at = datetime.now(timezone.utc)
    session.commit()
    session.refresh(found)
    return {"conversation": conversation_dict(session, found, key)}


@router.get("/conversations/{conversation_id}/messages")
def get_messages(conversation_id: str, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    row = _mine(session, conversation_id, key)
    messages = list(session.scalars(select(Message).where(Message.conversation_id == row.id).order_by(Message.created_at.asc())).all())
    changed = False
    for msg in messages:
        if msg.sender_key != key and msg.read_at is None:
            msg.read_at = datetime.now(timezone.utc)
            changed = True
    if changed:
        session.commit()
    return {"conversation": conversation_dict(session, row, key), "messages": [_message_dict(m, key) for m in messages]}


@router.post("/conversations/{conversation_id}/messages", status_code=status.HTTP_201_CREATED)
def send_message(conversation_id: str, payload: MessagePayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    from .safety import require_not_restricted

    account = require_account(request, session)
    key = account_key(account)
    require_not_restricted(session, key)
    row = _mine(session, conversation_id, key)
    body = " ".join(payload.body.replace("\x00", "").splitlines()).strip()[:2000]
    image = (payload.image_url or "").strip()
    if image and not image.startswith("/uploads/"):
        raise HTTPException(status_code=422, detail="Upload the photo first.")
    if not body and not image:
        raise HTTPException(status_code=422, detail="Type a message or add a photo.")
    message = Message(conversation_id=row.id, sender_key=key, body=body, image_url=image or None)
    session.add(message)
    row.updated_at = datetime.now(timezone.utc)
    session.commit()
    session.refresh(message)
    return {"message": _message_dict(message, key)}


@router.get("/messages/unread-count")
def unread_count(request: Request, session: Session = Depends(get_session)) -> dict[str, int]:
    """Unread chat messages and notifications for the header and bottom-nav badges."""
    account = require_account(request, session)
    key = account_key(account)
    conversations = list(session.scalars(select(Conversation).where(
        (Conversation.renter_key == key) | (Conversation.owner_key == key))).all())
    unread_messages = 0
    unread_chats = 0
    for conv in conversations:
        count = 0
        for msg in session.scalars(select(Message).where(Message.conversation_id == conv.id)).all():
            if msg.sender_key != key and msg.read_at is None:
                count += 1
        if count:
            unread_chats += 1
            unread_messages += count
    unread_notifications = len(list(session.scalars(select(Notification).where(
        Notification.account_key == key, Notification.read_at.is_(None)).limit(500)).all()))
    return {
        "unread_messages": unread_messages,
        "unread_chats": unread_chats,
        "unread_notifications": unread_notifications,
        "total": unread_messages + unread_notifications,
    }
