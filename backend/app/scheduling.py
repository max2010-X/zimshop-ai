"""Smart rental scheduling, availability calendar, waiting queue, notifications and dashboard.

Rules enforced here:
- every item has its own calendar built from real holding bookings,
- overlapping bookings are never allowed,
- the first valid request for the same dates holds the dates,
- later overlapping requests join the waiting queue and are told the item is reserved,
- queue order is by requested start date (closest to the next available date first),
  then by the time the request was made,
- the queue is recalculated on every approve, decline, cancel, extend, return and completion,
- the next eligible person is notified when the item becomes free.
"""
from __future__ import annotations

import os
from datetime import date, datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .accounts import account_key, owner_public, require_account
from .database import get_session
from .models import (
    Conversation, Listing, Message, Notification, OwnerProfile, RentalQueueEntry, Report, Verification,
)
from .models import Booking
from .rental import DELIVERIES, MIN_DAYS, _get_listing
from .safety import get_standing, log_activity, notify, require_not_restricted, standing_status

router = APIRouter(prefix="/api", tags=["scheduling"])

# Statuses that hold the item's calendar. Legacy payment statuses are included so older records
# keep blocking their dates.
HOLDING_STATUSES = (
    "requested", "approved", "active", "return_pending", "paid", "dispatched", "received", "disputed",
)
QUEUE_OPEN = ("waiting", "paused", "notified")
QUEUE_LABELS = {
    "waiting": "Waiting",
    "paused": "Paused - item is being rented",
    "notified": "Item is free for your dates",
    "converted": "Booked",
    "withdrawn": "Withdrawn",
    "expired": "Expired",
}


class RequestPayload(BaseModel):
    listing_id: str
    start_date: date
    end_date: date
    delivery_method: str = Field(default="collection", max_length=20)
    delivery_address: str = Field(default="", max_length=300)
    note: str = Field(default="", max_length=500)


class ExtendPayload(BaseModel):
    new_end_date: date


class NotePayload(BaseModel):
    note: str = Field(default="", max_length=500)


def _uuid(value: str, label: str = "Rental") -> UUID:
    try:
        return UUID(value)
    except ValueError:
        raise HTTPException(status_code=404, detail=f"{label} not found.")


def _overlap(start: date, end: date, other_start: date, other_end: date) -> bool:
    return start < other_end and other_start < end


def holding_bookings(session: Session, listing_id: UUID, exclude_booking_id: UUID | None = None) -> list[Booking]:
    rows = list(session.scalars(select(Booking).where(
        Booking.listing_id == listing_id, Booking.status.in_(HOLDING_STATUSES),
    )).all())
    if exclude_booking_id is not None:
        rows = [row for row in rows if row.id != exclude_booking_id]
    return rows


def next_available_date(session: Session, listing_id: UUID, after: date | None = None) -> date:
    """Earliest day from `after` that is not inside any holding booking."""
    current = after or date.today()
    for booking in sorted(holding_bookings(session, listing_id), key=lambda row: row.start_date):
        if booking.end_date <= current:
            continue
        if booking.start_date <= current:
            current = booking.end_date
        else:
            break
    return current


def availability_calendar(session: Session, listing_id: UUID, days: int = 60) -> dict[str, Any]:
    today = date.today()
    days = max(7, min(int(days or 60), 120))
    bookings = sorted(holding_bookings(session, listing_id), key=lambda row: row.start_date)
    reserved: dict[date, str] = {}
    for booking in bookings:
        cursor = max(booking.start_date, today)
        while cursor < booking.end_date and cursor < today + timedelta(days=days):
            reserved[cursor] = booking.status
            cursor += timedelta(days=1)
    calendar = []
    for offset in range(days):
        day = today + timedelta(days=offset)
        calendar.append({
            "date": day.isoformat(),
            "available": day not in reserved,
            "status": reserved.get(day, "available"),
        })
    ranges = [{
        "start_date": row.start_date.isoformat(),
        "end_date": row.end_date.isoformat(),
        "status": row.status,
    } for row in bookings if row.end_date > today][:24]
    waiting = len(list(session.scalars(select(RentalQueueEntry).where(
        RentalQueueEntry.listing_id == listing_id, RentalQueueEntry.status.in_(QUEUE_OPEN),
    )).all()))
    return {
        "today": today.isoformat(),
        "next_available": next_available_date(session, listing_id, today).isoformat(),
        "days": calendar,
        "bookings": ranges,
        "queue_waiting": waiting,
    }


def _queue_order(session: Session, listing_id: UUID) -> list[RentalQueueEntry]:
    rows = list(session.scalars(select(RentalQueueEntry).where(
        RentalQueueEntry.listing_id == listing_id, RentalQueueEntry.status.in_(QUEUE_OPEN),
    )).all())
    rows.sort(key=lambda row: (row.start_date, row.created_at or datetime.min.replace(tzinfo=timezone.utc), str(row.id)))
    return rows


def recalculate_queue(session: Session, listing_id: UUID) -> list[RentalQueueEntry]:
    """Rebuild queue states: paused while dates are taken, notified for the next eligible person."""
    listing = session.get(Listing, listing_id)
    if listing is None:
        return []
    session.flush()  # make sure the latest booking status change is visible to the queue queries
    rows = _queue_order(session, listing_id)
    holdings = holding_bookings(session, listing_id)
    today = date.today()
    holder: RentalQueueEntry | None = None
    for entry in rows:
        if entry.end_date <= today or entry.start_date < today:
            entry.status = "expired"
            continue
        clashes = any(_overlap(entry.start_date, entry.end_date, b.start_date, b.end_date) for b in holdings)
        if clashes:
            entry.status = "paused"
            continue
        if holder is None:
            was = entry.status
            entry.status = "notified"
            holder = entry
            if was != "notified":
                entry.notified_at = datetime.now(timezone.utc)
                notify(
                    session, entry.renter_key, "queue",
                    f"\"{listing.title}\" is available for your dates",
                    f"{entry.start_date.isoformat()} to {entry.end_date.isoformat()} is free now. "
                    "Submit your rental request again from the item page to hold the dates.",
                    f"#/listing/{listing.id}",
                )
        else:
            entry.status = "waiting"
    session.flush()
    return rows


def _queue_entry_dict(session: Session, row: RentalQueueEntry, position: int | None = None) -> dict[str, Any]:
    listing = session.get(Listing, row.listing_id)
    return {
        "id": str(row.id),
        "listing_id": str(row.listing_id),
        "listing_title": listing.title if listing else "",
        "listing_photo": (listing.photos[0] if listing and listing.photos else None),
        "start_date": row.start_date.isoformat(),
        "end_date": row.end_date.isoformat(),
        "days": (row.end_date - row.start_date).days,
        "status": row.status,
        "status_label": QUEUE_LABELS.get(row.status, row.status),
        "position": position,
        "notified_at": row.notified_at.isoformat() if row.notified_at else "",
        "created_at": row.created_at.isoformat() if row.created_at else "",
    }


def _queue_position(session: Session, entry: RentalQueueEntry) -> int | None:
    rows = _queue_order(session, entry.listing_id)
    for index, row in enumerate(rows):
        if row.id == entry.id:
            return index + 1
    return None


def rental_dict(session: Session, booking: Booking, viewer_key: str) -> dict[str, Any]:
    listing = session.get(Listing, booking.listing_id)
    role = "owner" if viewer_key == booking.owner_key else "renter" if viewer_key == booking.renter_key else ""
    other_key = booking.owner_key if role == "renter" else booking.renter_key
    partner = owner_public(session, other_key) if other_key else None
    st = booking.status
    data: dict[str, Any] = {
        "id": str(booking.id),
        "ref": f"ZS-{str(booking.id)[:8].upper()}",
        "listing_id": str(booking.listing_id),
        "listing_title": listing.title if listing else booking.item_title,
        "listing_photo": (listing.photos[0] if listing and listing.photos else booking.item_photo) or None,
        "renter_key": booking.renter_key,
        "owner_key": booking.owner_key,
        "role": role,
        "other": partner,
        "owner_whatsapp": _owner_whatsapp(session, booking.owner_key),
        "start_date": booking.start_date.isoformat(),
        "end_date": booking.end_date.isoformat(),
        "days": booking.days,
        "daily_price": float(booking.daily_price),
        "subtotal": float(booking.subtotal),
        "deposit": float(booking.deposit),
        "total": float(booking.total),
        "delivery_method": booking.delivery_method,
        "delivery_label": DELIVERIES.get(booking.delivery_method, booking.delivery_method),
        "delivery_address": booking.delivery_address,
        "note": booking.note,
        "status": st,
        "status_note": booking.status_note,
        "created_at": booking.created_at.isoformat() if booking.created_at else "",
        "updated_at": booking.updated_at.isoformat() if booking.updated_at else "",
        "actions": {
            "approve": role == "owner" and st == "requested",
            "decline": role == "owner" and st == "requested",
            "cancel": role in ("owner", "renter") and st in ("requested", "approved"),
            "handover": role == "owner" and st == "approved",
            "return": role == "renter" and st == "active",
            "confirm_return": role == "owner" and st == "return_pending",
            "extend": role == "renter" and st in ("requested", "approved", "active"),
            "dispute": role in ("owner", "renter") and st in ("approved", "active", "return_pending"),
        },
        "can_review": st == "completed" and session.scalar(select(Booking.id).where(Booking.id == booking.id)) is not None,
    }
    return data


def _owner_whatsapp(session: Session, owner_key: str) -> str:
    profile = session.get(OwnerProfile, owner_key)
    return (profile.whatsapp if profile else "") or ""


def _public_base() -> str:
    return (os.getenv("PUBLIC_BASE_URL", "").strip() or "https://zimshopai.co.zw").rstrip("/")


def _formatted_request(session: Session, booking: Booking, listing: Listing, account_name: str, phone: str) -> str:
    base = _public_base()
    photo = (listing.photos or [None])[0]
    photo_link = f"{base}{photo}" if photo and photo.startswith("/") else (photo or "")
    lines = [
        "ZimShop AI rental request",
        f"Request ref: ZS-{str(booking.id)[:8].upper()}",
        f"Item: {listing.title}",
        f"Category: {listing.category}" + (f" | Size: {listing.size}" if listing.size else "") + (f" | Colour: {listing.colour}" if listing.colour else ""),
        f"Advert: {base}/#/listing/{listing.id}",
        f"Photo: {photo_link}" if photo_link else "",
        f"Renter: {account_name} ({phone})",
        f"Collection date: {booking.start_date.isoformat()}",
        f"Return date: {booking.end_date.isoformat()} ({booking.days} day{'s' if booking.days != 1 else ''})",
        f"Rent: ${float(booking.daily_price):.2f}/day x {booking.days} = ${float(booking.subtotal):.2f}",
        f"Refundable deposit: ${float(booking.deposit):.2f} (agreed directly with you)",
        f"Estimated total: ${float(booking.total):.2f}",
        f"Handover: {DELIVERIES.get(booking.delivery_method, booking.delivery_method)}",
        f"Delivery address: {booking.delivery_address}" if booking.delivery_address else "",
        f"Instructions: {booking.note}" if booking.note else "",
        "",
        f"Please approve or decline this request in your ZimShop AI Dashboard: {base}/#/dashboard",
        "ZimShop AI does not take online payments. Rent and deposit are agreed directly between renter and owner.",
    ]
    return "\n".join(line for line in lines if line is not None and line != "")


def _require_verified(session: Session, key: str) -> None:
    """Identity documents are no longer collected at sign-up, so renting is open to every active account."""
    return None


@router.get("/listings/{listing_id}/availability")
def listing_availability(listing_id: str, session: Session = Depends(get_session), days: int = 60) -> dict[str, Any]:
    listing = _get_listing(session, listing_id)
    data = availability_calendar(session, listing.id, days)
    data["listing_id"] = str(listing.id)
    return {"availability": data}


@router.get("/listings/{listing_id}/queue")
def listing_queue(listing_id: str, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    listing = _get_listing(session, listing_id)
    recalculate_queue(session, listing.id)
    session.commit()
    rows = _queue_order(session, listing.id)
    is_owner = listing.owner_key == key
    queue = []
    my_position = None
    for index, row in enumerate(rows):
        if row.renter_key == key:
            my_position = index + 1
        if is_owner:
            partner = owner_public(session, row.renter_key)
            item = _queue_entry_dict(session, row, index + 1)
            item["renter"] = {"key": partner["key"], "name": partner["name"], "avatar_url": partner["avatar_url"]}
            queue.append(item)
        elif row.renter_key == key:
            queue.append(_queue_entry_dict(session, row, index + 1))
    return {
        "listing_id": str(listing.id),
        "is_owner": is_owner,
        "queue": queue,
        "waiting": len(rows),
        "my_position": my_position,
        "next_available": next_available_date(session, listing.id).isoformat(),
    }


@router.post("/rental-requests", status_code=status.HTTP_201_CREATED)
def create_rental_request(payload: RequestPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    require_not_restricted(session, key)
    _require_verified(session, key)
    listing = _get_listing(session, payload.listing_id)
    if not listing.is_active:
        raise HTTPException(status_code=404, detail="That listing is not available right now.")
    if getattr(listing, "listing_type", "rent") == "sale":
        raise HTTPException(status_code=422, detail="This item is for sale. Message the seller on WhatsApp to order it.")
    if listing.owner_key == key:
        raise HTTPException(status_code=422, detail="You cannot rent your own item.")
    if payload.end_date <= payload.start_date:
        raise HTTPException(status_code=422, detail="The return date must be after the collection date.")
    if payload.start_date < date.today():
        raise HTTPException(status_code=422, detail="The collection date cannot be in the past.")
    days = (payload.end_date - payload.start_date).days
    if days < MIN_DAYS:
        raise HTTPException(status_code=422, detail=f"The minimum rental is {MIN_DAYS} day.")
    if payload.delivery_method not in DELIVERIES:
        raise HTTPException(status_code=422, detail="Choose collection or courier delivery.")
    if listing.delivery != "both" and payload.delivery_method != listing.delivery:
        raise HTTPException(status_code=422, detail="The owner does not offer that handover option.")
    if payload.delivery_method == "postal" and not payload.delivery_address.strip():
        raise HTTPException(status_code=422, detail="Add the delivery address, town and phone number.")

    # The first valid request holds the dates. Overlapping requests go to the waiting queue.
    existing = list(session.scalars(select(Booking).where(
        Booking.listing_id == listing.id, Booking.renter_key == key,
        Booking.status.in_(HOLDING_STATUSES),
    )).all())
    for booking in existing:
        if _overlap(booking.start_date, booking.end_date, payload.start_date, payload.end_date):
            raise HTTPException(status_code=409, detail="You already have a rental request or booking that covers these dates.")

    clash = next((b for b in holding_bookings(session, listing.id)
                  if _overlap(payload.start_date, payload.end_date, b.start_date, b.end_date)), None)
    if clash is not None:
        entry = session.scalar(select(RentalQueueEntry).where(
            RentalQueueEntry.listing_id == listing.id, RentalQueueEntry.renter_key == key,
            RentalQueueEntry.status.in_(QUEUE_OPEN),
        ))
        if entry is None:
            entry = RentalQueueEntry(listing_id=listing.id, renter_key=key, start_date=payload.start_date, end_date=payload.end_date)
            session.add(entry)
        entry.start_date = payload.start_date
        entry.end_date = payload.end_date
        entry.note = payload.note.strip()
        entry.status = "paused"
        session.flush()
        recalculate_queue(session, listing.id)
        position = _queue_position(session, entry)
        notify(
            session, key, "queue", f"\"{listing.title}\" is reserved for your dates",
            f"Your dates {payload.start_date.isoformat()} to {payload.end_date.isoformat()} are already reserved by an earlier request. "
            f"You are number {position} in the waiting queue. We will notify you as soon as the item is free.",
            f"#/listing/{listing.id}",
        )
        log_activity(session, key, "queue_joined", str(listing.id), f"{payload.start_date} to {payload.end_date}, position {position}")
        session.commit()
        return {
            "queued": True,
            "reserved": True,
            "booking": None,
            "queue_entry": _queue_entry_dict(session, entry, position),
            "queue_position": position,
            "reserved_until": clash.end_date.isoformat(),
            "message": (
                f"Sorry, \"{listing.title}\" is already reserved for those dates "
                f"({clash.start_date.isoformat()} to {clash.end_date.isoformat()}). "
                f"You are number {position} in the waiting queue. We will notify you when the item is free."
            ),
        }

    subtotal = round(float(listing.price_per_day) * days, 2)
    deposit = round(float(listing.deposit_amount), 2)
    booking = Booking(
        listing_id=listing.id,
        renter_key=key,
        owner_key=listing.owner_key,
        start_date=payload.start_date,
        end_date=payload.end_date,
        days=days,
        daily_price=float(listing.price_per_day),
        subtotal=subtotal,
        deposit=deposit,
        total=round(subtotal + deposit, 2),
        item_title=listing.title,
        item_photo=(listing.photos[0] if listing.photos else None),
        delivery_method=payload.delivery_method,
        delivery_address=payload.delivery_address.strip(),
        note=payload.note.strip(),
        status="requested",
        status_note="Waiting for the owner to approve or decline.",
    )
    session.add(booking)
    session.flush()
    for entry in session.scalars(select(RentalQueueEntry).where(
        RentalQueueEntry.listing_id == listing.id, RentalQueueEntry.renter_key == key,
        RentalQueueEntry.status.in_(QUEUE_OPEN),
    )).all():
        entry.status = "converted"
        entry.booking_id = booking.id
    recalculate_queue(session, listing.id)
    notify(
        session, listing.owner_key, "request", f"New rental request for \"{listing.title}\"",
        f"{account.name} wants {payload.start_date.isoformat()} to {payload.end_date.isoformat()} ({days} days). "
        "Open your Dashboard to approve or decline.",
        "#/dashboard",
    )
    log_activity(session, key, "request_created", str(booking.id), f"{listing.title}: {payload.start_date} to {payload.end_date}")
    session.commit()
    session.refresh(booking)
    return {
        "queued": False,
        "reserved": False,
        "booking": rental_dict(session, booking, key),
        "whatsapp_text": _formatted_request(session, booking, listing, account.name, account.phone),
        "owner_whatsapp": _owner_whatsapp(session, listing.owner_key),
        "message": "Rental request submitted. The dates are held while the owner reviews your request.",
    }


def _booking_for_party(session: Session, booking_id: str, key: str, role_needed: tuple[str, ...] | None = None) -> tuple[Booking, str]:
    booking = session.get(Booking, _uuid(booking_id))
    if booking is None:
        raise HTTPException(status_code=404, detail="Rental not found.")
    role = "owner" if booking.owner_key == key else "renter" if booking.renter_key == key else ""
    if not role:
        raise HTTPException(status_code=403, detail="That rental belongs to someone else.")
    if role_needed and role not in role_needed:
        raise HTTPException(status_code=403, detail="You cannot do that for this rental.")
    return booking, role


def _status_note(booking: Booking, note: str) -> str:
    return f" Note: {note.strip()}" if note.strip() else ""


@router.get("/rentals/{booking_id}")
def get_rental(booking_id: str, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    booking, _role = _booking_for_party(session, booking_id, account_key(account))
    data = rental_dict(session, booking, account_key(account))
    data["conversation_id"] = _conversation_id(session, booking, account_key(account))
    return {"rental": data}


def _conversation_id(session: Session, booking: Booking, key: str) -> str | None:
    row = session.scalar(select(Conversation).where(Conversation.booking_id == booking.id))
    return str(row.id) if row else None


def _ensure_conversation(session: Session, booking: Booking) -> Conversation:
    """Make sure a renter and owner have a chat linked to this rental."""
    row = session.scalar(select(Conversation).where(Conversation.booking_id == booking.id))
    if row is None:
        row = Conversation(
            listing_id=booking.listing_id, booking_id=booking.id,
            renter_key=booking.renter_key, owner_key=booking.owner_key,
        )
        session.add(row)
        session.flush()
    return row


@router.post("/rentals/{booking_id}/approve")
def approve_rental(booking_id: str, request: Request, session: Session = Depends(get_session), payload: NotePayload | None = None) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    require_not_restricted(session, key)
    booking, _role = _booking_for_party(session, booking_id, key, ("owner",))
    if booking.status != "requested":
        raise HTTPException(status_code=409, detail=f"Only a new request can be approved (this one is {booking.status}).")
    clash = next((b for b in holding_bookings(session, booking.listing_id, exclude_booking_id=booking.id)
                  if _overlap(booking.start_date, booking.end_date, b.start_date, b.end_date)), None)
    if clash is not None:
        raise HTTPException(status_code=409, detail="Another booking already holds those dates.")
    booking.status = "approved"
    booking.status_note = "Approved by the owner. Arrange handover and payment directly with the renter." + _status_note(booking, payload.note if payload else "")
    chat = _ensure_conversation(session, booking)
    notify(session, booking.renter_key, "rental", f"Request approved for \"{booking.item_title}\"",
           f"{booking.start_date.isoformat()} to {booking.end_date.isoformat()} was approved. "
           "Open your requests to see it, and message the owner to arrange handover.", "#/dashboard?tab=requests")
    recalculate_queue(session, booking.listing_id)
    log_activity(session, key, "request_approved", str(booking.id), booking.item_title)
    session.commit()
    return {"rental": rental_dict(session, booking, key)}


@router.post("/rentals/{booking_id}/decline")
def decline_rental(booking_id: str, request: Request, session: Session = Depends(get_session), payload: NotePayload | None = None) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    booking, _role = _booking_for_party(session, booking_id, key, ("owner",))
    if booking.status != "requested":
        raise HTTPException(status_code=409, detail=f"Only a new request can be declined (this one is {booking.status}).")
    booking.status = "declined"
    booking.status_note = "Declined by the owner." + _status_note(booking, payload.note if payload else "")
    notify(session, booking.renter_key, "rental", f"Request declined for \"{booking.item_title}\"",
           "The owner declined these dates. The dates are now free for other renters." + _status_note(booking, payload.note if payload else ""), "#/dashboard?tab=requests")
    recalculate_queue(session, booking.listing_id)
    log_activity(session, key, "request_declined", str(booking.id), booking.item_title)
    session.commit()
    return {"rental": rental_dict(session, booking, key)}


@router.post("/rentals/{booking_id}/cancel")
def cancel_rental(booking_id: str, request: Request, session: Session = Depends(get_session), payload: NotePayload | None = None) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    booking, role = _booking_for_party(session, booking_id, key)
    if booking.status not in ("requested", "approved"):
        raise HTTPException(status_code=409, detail="Only a pending or approved rental can be cancelled.")
    booking.status = "cancelled"
    booking.status_note = f"Cancelled by the {role}." + _status_note(booking, payload.note if payload else "")
    other = booking.owner_key if role == "renter" else booking.renter_key
    notify(session, other, "rental", f"Rental cancelled for \"{booking.item_title}\"",
           f"The {role} cancelled the booking. The dates are free again.", "#/dashboard")
    recalculate_queue(session, booking.listing_id)
    log_activity(session, key, "rental_cancelled", str(booking.id), booking.item_title)
    session.commit()
    return {"rental": rental_dict(session, booking, key)}


@router.post("/rentals/{booking_id}/handover")
def handover_rental(booking_id: str, request: Request, session: Session = Depends(get_session), payload: NotePayload | None = None) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    booking, _role = _booking_for_party(session, booking_id, key, ("owner",))
    if booking.status != "approved":
        raise HTTPException(status_code=409, detail="Hand over the item only after the request is approved.")
    booking.status = "active"
    booking.status_note = "Item handed over or dispatched. The rental is now active." + _status_note(booking, payload.note if payload else "")
    notify(session, booking.renter_key, "rental", f"\"{booking.item_title}\" is on its way",
           "The owner handed over or dispatched the item. Confirm with the owner when you receive it.", "#/dashboard")
    log_activity(session, key, "rental_started", str(booking.id), booking.item_title)
    session.commit()
    return {"rental": rental_dict(session, booking, key)}


@router.post("/rentals/{booking_id}/return")
def return_rental(booking_id: str, request: Request, session: Session = Depends(get_session), payload: NotePayload | None = None) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    booking, _role = _booking_for_party(session, booking_id, key, ("renter",))
    if booking.status != "active":
        raise HTTPException(status_code=409, detail="Only an active rental can be marked as returned.")
    booking.status = "return_pending"
    booking.status_note = "Renter marked the item as returned. Waiting for the owner to check it." + _status_note(booking, payload.note if payload else "")
    notify(session, booking.owner_key, "rental", f"Return marked for \"{booking.item_title}\"",
           "The renter marked the item as returned. Check the item, then confirm the return in your Dashboard.", "#/dashboard")
    log_activity(session, key, "rental_return_marked", str(booking.id), booking.item_title)
    session.commit()
    return {"rental": rental_dict(session, booking, key)}


@router.post("/rentals/{booking_id}/confirm-return")
def confirm_return(booking_id: str, request: Request, session: Session = Depends(get_session), payload: NotePayload | None = None) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    booking, _role = _booking_for_party(session, booking_id, key, ("owner",))
    if booking.status not in ("active", "return_pending"):
        raise HTTPException(status_code=409, detail="Confirm a return only for an active rental.")
    booking.status = "completed"
    booking.status_note = "Owner confirmed the return. Rental completed." + _status_note(booking, payload.note if payload else "")
    notify(session, booking.renter_key, "rental", f"Return confirmed for \"{booking.item_title}\"",
           "The owner confirmed the item came back. The rental is complete. You can leave a review.", "#/dashboard")
    recalculate_queue(session, booking.listing_id)
    log_activity(session, key, "rental_completed", str(booking.id), booking.item_title)
    session.commit()
    return {"rental": rental_dict(session, booking, key)}


@router.post("/rentals/{booking_id}/extend")
def extend_rental(booking_id: str, payload: ExtendPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    booking, _role = _booking_for_party(session, booking_id, key, ("renter",))
    if booking.status not in ("requested", "approved", "active"):
        raise HTTPException(status_code=409, detail="This rental cannot be extended now.")
    if payload.new_end_date <= booking.end_date:
        raise HTTPException(status_code=422, detail="The new return date must be later than the current return date.")
    clash = next((b for b in holding_bookings(session, booking.listing_id, exclude_booking_id=booking.id)
                  if _overlap(booking.start_date, payload.new_end_date, b.start_date, b.end_date)), None)
    if clash is not None:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot extend to {payload.new_end_date.isoformat()}: another renter has the item from {clash.start_date.isoformat()}. "
                   "Return the item on your current return date or pick an earlier extension.",
        )
    booking.end_date = payload.new_end_date
    booking.days = (booking.end_date - booking.start_date).days
    booking.subtotal = round(float(booking.daily_price) * booking.days, 2)
    booking.total = round(booking.subtotal + float(booking.deposit), 2)
    booking.status_note = f"Extended to {booking.end_date.isoformat()} ({booking.days} days). New rent total ${float(booking.subtotal):.2f}."
    notify(session, booking.owner_key, "rental", f"Rental extended for \"{booking.item_title}\"",
           f"The renter extended the return date to {booking.end_date.isoformat()} ({booking.days} days).", "#/dashboard")
    recalculate_queue(session, booking.listing_id)
    log_activity(session, key, "rental_extended", str(booking.id), f"new end {booking.end_date}")
    session.commit()
    return {"rental": rental_dict(session, booking, key)}


@router.post("/rentals/{booking_id}/dispute")
def dispute_rental(booking_id: str, request: Request, session: Session = Depends(get_session), payload: NotePayload | None = None) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    booking, role = _booking_for_party(session, booking_id, key)
    if booking.status not in ("approved", "active", "return_pending"):
        raise HTTPException(status_code=409, detail="Open a dispute only during an approved or active rental.")
    booking.status = "disputed"
    booking.status_note = f"Dispute opened by the {role}. ZimShop AI staff will review it." + _status_note(booking, payload.note if payload else "")
    notify(session, "admin", "dispute", f"Dispute opened for \"{booking.item_title}\"", f"Booking {booking.id}", "#/admin")
    other = booking.owner_key if role == "renter" else booking.renter_key
    notify(session, other, "dispute", f"A dispute was opened for \"{booking.item_title}\"",
           "ZimShop AI staff will review the rental. Keep all messages and photos in the chat.", "#/dashboard")
    log_activity(session, key, "dispute_opened", str(booking.id), booking.item_title)
    session.commit()
    return {"rental": rental_dict(session, booking, key)}


@router.get("/rental-requests/mine")
def my_rentals(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    rows = list(session.scalars(select(Booking).where(
        (Booking.renter_key == key) | (Booking.owner_key == key)
    ).order_by(Booking.created_at.desc())).all())
    return {"rentals": [rental_dict(session, row, key) for row in rows]}


@router.get("/queue/mine")
def my_queue(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    rows = list(session.scalars(select(RentalQueueEntry).where(
        RentalQueueEntry.renter_key == key, RentalQueueEntry.status.in_(QUEUE_OPEN),
    ).order_by(RentalQueueEntry.created_at.desc())).all())
    return {"queue": [_queue_entry_dict(session, row, _queue_position(session, row)) for row in rows]}


@router.delete("/queue/{entry_id}")
def leave_queue(entry_id: str, request: Request, session: Session = Depends(get_session)) -> dict[str, bool]:
    account = require_account(request, session)
    key = account_key(account)
    row = session.get(RentalQueueEntry, _uuid(entry_id, "Queue entry"))
    if row is None or row.renter_key != key:
        raise HTTPException(status_code=404, detail="Queue entry not found.")
    if row.status not in QUEUE_OPEN:
        raise HTTPException(status_code=409, detail="This queue entry is already closed.")
    row.status = "withdrawn"
    recalculate_queue(session, row.listing_id)
    session.commit()
    return {"ok": True}


# ------------------------------------------------------------------ notifications

def notification_dict(row: Notification) -> dict[str, Any]:
    return {
        "id": str(row.id),
        "kind": row.kind,
        "title": row.title,
        "body": row.body,
        "link": row.link,
        "read": row.read_at is not None,
        "created_at": row.created_at.isoformat() if row.created_at else "",
    }


@router.get("/notifications")
def list_notifications(request: Request, session: Session = Depends(get_session), limit: int = 40) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    rows = list(session.scalars(select(Notification).where(Notification.account_key == key)
                                .order_by(Notification.created_at.desc()).limit(max(1, min(limit, 100)))).all())
    unread = len(list(session.scalars(select(Notification).where(
        Notification.account_key == key, Notification.read_at.is_(None)).limit(500)).all()))
    return {"notifications": [notification_dict(row) for row in rows], "unread": unread}


@router.post("/notifications/{notification_id}/read")
def read_notification(notification_id: str, request: Request, session: Session = Depends(get_session)) -> dict[str, bool]:
    account = require_account(request, session)
    row = session.get(Notification, _uuid(notification_id, "Notification"))
    if row is None or row.account_key != account_key(account):
        raise HTTPException(status_code=404, detail="Notification not found.")
    if row.read_at is None:
        row.read_at = datetime.now(timezone.utc)
        session.commit()
    return {"ok": True}


@router.post("/notifications/read-all")
def read_all_notifications(request: Request, session: Session = Depends(get_session)) -> dict[str, bool]:
    account = require_account(request, session)
    key = account_key(account)
    for row in session.scalars(select(Notification).where(
        Notification.account_key == key, Notification.read_at.is_(None),
    )).all():
        row.read_at = datetime.now(timezone.utc)
    session.commit()
    return {"ok": True}


# ------------------------------------------------------------------ central dashboard

@router.get("/dashboard")
def dashboard(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    bookings = list(session.scalars(select(Booking).where(
        (Booking.renter_key == key) | (Booking.owner_key == key)
    ).order_by(Booking.created_at.desc())).all())
    mine = [rental_dict(session, row, key) for row in bookings]
    listings = list(session.scalars(select(Listing).where(Listing.owner_key == key).order_by(Listing.created_at.desc())).all())
    queue = []
    for row in session.scalars(select(RentalQueueEntry).where(
        RentalQueueEntry.renter_key == key, RentalQueueEntry.status.in_(QUEUE_OPEN),
    ).order_by(RentalQueueEntry.created_at.desc())).all():
        queue.append(_queue_entry_dict(session, row, _queue_position(session, row)))
    notifications = list(session.scalars(select(Notification).where(Notification.account_key == key)
                                         .order_by(Notification.created_at.desc()).limit(20)).all())
    unread_notifications = len(list(session.scalars(select(Notification).where(
        Notification.account_key == key, Notification.read_at.is_(None)).limit(500)).all()))
    conversations = list(session.scalars(select(Conversation).where(
        (Conversation.renter_key == key) | (Conversation.owner_key == key))).all())
    unread_messages = 0
    for conv in conversations:
        for msg in session.scalars(select(Message).where(Message.conversation_id == conv.id)).all():
            if msg.sender_key != key and msg.read_at is None:
                unread_messages += 1
    reports = list(session.scalars(select(Report).where(Report.reporter_key == key).order_by(Report.created_at.desc()).limit(20)).all())
    verification = session.get(Verification, key)
    today = date.today()
    soon = today + timedelta(days=7)
    active_people_borrowing = [
        row for row in mine if row["role"] == "owner" and row["status"] in ("approved", "active", "return_pending")
    ]
    active_borrowing_from = [
        row for row in mine if row["role"] == "renter" and row["status"] in ("approved", "active", "return_pending")
    ]
    return {
        "me": {"key": key, "name": account.name},
        "standing": {"status": standing_status(session, key), "reason": (get_standing(session, key).reason if get_standing(session, key) else "")},
        "verification": {
            "status": verification.status if verification else "not_submitted",
            "note": verification.note if verification else "",
        },
        "my_rentals": [row for row in mine if row["role"] == "renter"],
        "listed_items": [{
            "id": str(row.id), "title": row.title, "category": row.category, "price_per_day": float(row.price_per_day),
            "deposit_amount": float(row.deposit_amount), "city": row.city, "suburb": row.suburb,
            "photos": row.photos or [], "is_active": row.is_active, "featured": row.featured,
            "created_at": row.created_at.isoformat() if row.created_at else "",
        } for row in listings],
        "people_borrowing": active_people_borrowing,
        "borrowing_from": active_borrowing_from,
        "pending_requests": {
            "incoming": [row for row in mine if row["role"] == "owner" and row["status"] == "requested"],
            "outgoing": [row for row in mine if row["role"] == "renter" and row["status"] == "requested"],
        },
        "approved": [row for row in mine if row["status"] == "approved"],
        "active": [row for row in mine if row["status"] in ("active", "return_pending")],
        "completed": [row for row in mine if row["status"] == "completed"],
        "cancelled": [row for row in mine if row["status"] in ("cancelled", "declined")],
        "rental_history": mine,
        "upcoming_returns": sorted(
            [row for row in mine if row["status"] in ("approved", "active", "return_pending") and row["end_date"] <= soon.isoformat()],
            key=lambda row: row["end_date"],
        ),
        "queue": queue,
        "notifications": [notification_dict(row) for row in notifications],
        "unread_notifications": unread_notifications,
        "unread_messages": unread_messages,
        "conversations": len(conversations),
        "reports": [{
            "id": str(row.id), "category": row.category, "details": row.details, "status": row.status,
            "decision": row.decision, "admin_note": row.admin_note,
            "created_at": row.created_at.isoformat() if row.created_at else "",
        } for row in reports],
        "counts": {
            "pending_incoming": len([row for row in mine if row["role"] == "owner" and row["status"] == "requested"]),
            "pending_outgoing": len([row for row in mine if row["role"] == "renter" and row["status"] == "requested"]),
            "approved": len([row for row in mine if row["status"] == "approved"]),
            "active": len([row for row in mine if row["status"] in ("active", "return_pending")]),
            "completed": len([row for row in mine if row["status"] == "completed"]),
            "cancelled": len([row for row in mine if row["status"] in ("cancelled", "declined")]),
            "listed": len(listings),
            "queue": len(queue),
            "unread_notifications": unread_notifications,
            "unread_messages": unread_messages,
        },
    }
