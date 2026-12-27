"""Bookings, payments, reviews, ID verification and the admin controls.

No payment is ever marked paid by the app itself. A renter submits the payment
details, and an admin with ADMIN_KEY checks the money and verifies the payment.
"""
from __future__ import annotations

import os
from datetime import date, datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .accounts import account_key, owner_public, require_account
from .database import get_session
from .models import (
    AccountDetails, Booking, Conversation, Listing, Message, Payment, Review, Verification, WishlistItem,
)
from .rental import ACTIVE_BOOKING_STATUSES, DELIVERIES, MIN_DAYS, PAYMENT_METHODS

router = APIRouter(prefix="/api", tags=["bookings"])

PAID_STATUSES = ("paid", "dispatched", "received", "return_pending", "completed")


class BookingPayload(BaseModel):
    listing_id: str
    start_date: date
    end_date: date
    delivery_method: str = Field(default="collection", max_length=20)
    delivery_address: str = Field(default="", max_length=300)
    note: str = Field(default="", max_length=400)


class PaymentPayload(BaseModel):
    kind: str = Field(default="rental", max_length=12)
    method: str = Field(default="ecocash", max_length=24)
    reference: str = Field(min_length=3, max_length=80)


class ActionPayload(BaseModel):
    action: str = Field(max_length=30)
    evidence_url: str | None = Field(default=None, max_length=1000)
    note: str = Field(default="", max_length=400)


class ReviewPayload(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str = Field(default="", max_length=600)


class VerificationPayload(BaseModel):
    full_name: str = Field(min_length=3, max_length=140)
    id_type: str = Field(default="national_id", max_length=24)
    id_number: str = Field(default="", max_length=40)
    id_photo_url: str = Field(default="", max_length=1000)
    selfie_url: str = Field(min_length=5, max_length=1000)


def _uuid(value: str, label: str = "Booking") -> UUID:
    try:
        return UUID(value)
    except ValueError:
        raise HTTPException(status_code=404, detail=f"{label} not found.")


def _booking_or_404(session: Session, booking_id: str) -> Booking:
    row = session.get(Booking, _uuid(booking_id))
    if row is None:
        raise HTTPException(status_code=404, detail="Booking not found.")
    return row


def _party(booking: Booking, key: str) -> str:
    if key == booking.owner_key:
        return "owner"
    if key == booking.renter_key:
        return "renter"
    return ""


def _load_relations(session: Session, booking: Booking) -> dict[str, Any]:
    listing = session.get(Listing, booking.listing_id)
    payments = list(session.scalars(select(Payment).where(Payment.booking_id == booking.id).order_by(Payment.created_at.asc())).all())
    reviews = list(session.scalars(select(Review).where(Review.booking_id == booking.id)).all())
    return {"listing": listing, "payments": payments, "reviews": reviews}


def booking_dict(session: Session, booking: Booking, viewer_key: str, detail: bool = False) -> dict[str, Any]:
    rel = _load_relations(session, booking)
    listing = rel["listing"]
    role = _party(booking, viewer_key)
    other_key = booking.owner_key if role == "renter" else booking.renter_key
    data: dict[str, Any] = {
        "id": str(booking.id),
        "listing_id": str(booking.listing_id),
        "listing_title": listing.title if listing else booking.item_title,
        "listing_photo": (listing.photos[0] if listing and listing.photos else booking.item_photo) or None,
        "renter_key": booking.renter_key,
        "owner_key": booking.owner_key,
        "role": role,
        "other": owner_public(session, other_key) if other_key else None,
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
        "status": booking.status,
        "status_note": booking.status_note,
        "created_at": booking.created_at.isoformat() if booking.created_at else "",
        "updated_at": booking.updated_at.isoformat() if booking.updated_at else "",
        "payments": [{
            "id": str(p.id), "kind": p.kind, "method": p.method, "reference": p.reference,
            "amount": float(p.amount), "status": p.status, "note": p.note,
            "decided_at": p.decided_at.isoformat() if p.decided_at else "",
        } for p in rel["payments"]],
        "my_review": next(({
            "rating": r.rating, "comment": r.comment,
        } for r in rel["reviews"] if r.author_key == viewer_key), None),
        "can_review": booking.status == "completed" and not any(r.author_key == viewer_key for r in rel["reviews"]),
    }
    if detail:
        data["reviews"] = [{
            "id": str(r.id), "rating": r.rating, "comment": r.comment, "author_name": r.author_name,
            "author_key": r.author_key, "created_at": r.created_at.isoformat() if r.created_at else "",
        } for r in rel["reviews"]]
        data["owner_payment_details"] = {
            "verified_rental": round(sum(float(p.amount) for p in rel["payments"] if p.kind == "rental" and p.status == "verified"), 2),
            "deposit_held": round(sum(float(p.amount) for p in rel["payments"] if p.kind == "deposit" and p.status == "verified"), 2),
            "deposit_refunded": round(sum(float(p.amount) for p in rel["payments"] if p.kind == "deposit" and p.status == "refunded"), 2),
        }
    return data


def _sync_paid(session: Session, booking: Booking) -> None:
    """Move an approved booking to paid only when every needed payment is verified."""
    payments = list(session.scalars(select(Payment).where(Payment.booking_id == booking.id)).all())
    rental_ok = any(p.kind == "rental" and p.status == "verified" for p in payments)
    deposit_ok = booking.deposit <= 0 or any(p.kind == "deposit" and p.status == "verified" for p in payments)
    if booking.status == "approved" and rental_ok and deposit_ok:
        booking.status = "paid"
        booking.status_note = "Payment verified. The owner can now hand over or dispatch the item."


@router.post("/bookings", status_code=status.HTTP_201_CREATED)
def create_booking(payload: BookingPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    listing = session.get(Listing, _uuid(payload.listing_id, "Listing"))
    if listing is None or not listing.is_active:
        raise HTTPException(status_code=404, detail="That listing is not available.")
    if listing.owner_key == key:
        raise HTTPException(status_code=422, detail="You cannot rent your own item.")
    if payload.end_date <= payload.start_date:
        raise HTTPException(status_code=422, detail="The return date must be after the start date.")
    if payload.start_date < date.today():
        raise HTTPException(status_code=422, detail="The start date cannot be in the past.")
    days = (payload.end_date - payload.start_date).days
    if days < MIN_DAYS:
        raise HTTPException(status_code=422, detail=f"The minimum rental is {MIN_DAYS} days.")
    if payload.delivery_method not in DELIVERIES:
        raise HTTPException(status_code=422, detail="Choose collection or courier delivery.")
    if listing.delivery != "both" and payload.delivery_method != listing.delivery:
        raise HTTPException(status_code=422, detail="The owner does not offer that delivery option.")
    if payload.delivery_method == "postal" and not payload.delivery_address.strip():
        raise HTTPException(status_code=422, detail="Add the delivery address, town and phone number.")
    clash = session.scalar(select(Booking).where(
        Booking.listing_id == listing.id,
        Booking.status.in_(ACTIVE_BOOKING_STATUSES),
        Booking.start_date < payload.end_date,
        Booking.end_date > payload.start_date,
    ))
    if clash is not None:
        raise HTTPException(status_code=409, detail="Those dates are already taken for this item. Pick other dates.")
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
    )
    session.add(booking)
    session.commit()
    session.refresh(booking)
    return {"booking": booking_dict(session, booking, key, detail=True)}


@router.get("/bookings")
def list_bookings(request: Request, session: Session = Depends(get_session), role: str = "") -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    stmt = select(Booking)
    if role == "renter":
        stmt = stmt.where(Booking.renter_key == key)
    elif role == "owner":
        stmt = stmt.where(Booking.owner_key == key)
    else:
        stmt = stmt.where((Booking.renter_key == key) | (Booking.owner_key == key))
    rows = list(session.scalars(stmt.order_by(Booking.created_at.desc())).all())
    return {"bookings": [booking_dict(session, row, key) for row in rows]}


@router.get("/bookings/{booking_id}")
def get_booking(booking_id: str, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    booking = _booking_or_404(session, booking_id)
    key = account_key(account)
    if key not in (booking.owner_key, booking.renter_key):
        raise HTTPException(status_code=403, detail="That booking belongs to someone else.")
    return {"booking": booking_dict(session, booking, key, detail=True)}


@router.post("/bookings/{booking_id}/approve")
def approve_booking(booking_id: str, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    booking = _booking_or_404(session, booking_id)
    key = account_key(account)
    if booking.owner_key != key:
        raise HTTPException(status_code=403, detail="Only the owner can approve a request.")
    if booking.status != "requested":
        raise HTTPException(status_code=409, detail="Only a new request can be approved.")
    clash = session.scalar(select(Booking).where(
        Booking.id != booking.id, Booking.listing_id == booking.listing_id,
        Booking.status.in_(ACTIVE_BOOKING_STATUSES),
        Booking.start_date < booking.end_date, Booking.end_date > booking.start_date,
    ))
    if clash is not None:
        raise HTTPException(status_code=409, detail="Another booking already holds those dates.")
    booking.status = "approved"
    booking.status_note = "Approved. The renter can now pay the rent and deposit."
    session.commit()
    return {"booking": booking_dict(session, booking, key, detail=True)}


@router.post("/bookings/{booking_id}/decline")
def decline_booking(booking_id: str, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    booking = _booking_or_404(session, booking_id)
    key = account_key(account)
    if booking.owner_key != key:
        raise HTTPException(status_code=403, detail="Only the owner can decline a request.")
    if booking.status != "requested":
        raise HTTPException(status_code=409, detail="Only a new request can be declined.")
    booking.status = "declined"
    booking.status_note = "Declined by the owner."
    session.commit()
    return {"booking": booking_dict(session, booking, key, detail=True)}


@router.post("/bookings/{booking_id}/payments", status_code=status.HTTP_201_CREATED)
def submit_payment(booking_id: str, payload: PaymentPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    """The renter sends payment details. The booking moves on only after an admin verifies the money."""
    account = require_account(request, session)
    booking = _booking_or_404(session, booking_id)
    key = account_key(account)
    if booking.renter_key != key:
        raise HTTPException(status_code=403, detail="Only the renter can pay for this booking.")
    if booking.status != "approved":
        raise HTTPException(status_code=409, detail="Payment can only be sent after the owner approves the request.")
    if payload.kind not in ("rental", "deposit"):
        raise HTTPException(status_code=422, detail="Choose rent or deposit.")
    if payload.kind == "deposit" and booking.deposit <= 0:
        raise HTTPException(status_code=422, detail="This booking has no deposit.")
    if payload.method not in PAYMENT_METHODS:
        raise HTTPException(status_code=422, detail="Choose a payment method from the list.")
    existing = session.scalar(select(Payment).where(
        Payment.booking_id == booking.id, Payment.kind == payload.kind, Payment.status.in_(("pending", "verified"))))
    if existing is not None:
        raise HTTPException(status_code=409, detail=f"The {payload.kind} payment is already submitted or verified.")
    amount = float(booking.subtotal) if payload.kind == "rental" else float(booking.deposit)
    payment = Payment(
        booking_id=booking.id, kind=payload.kind, method=payload.method,
        reference=payload.reference.strip(), amount=amount, status="pending",
    )
    session.add(payment)
    booking.status_note = f"{payload.kind.title()} payment sent. Waiting for the ZimShop team to verify it."
    session.commit()
    session.refresh(payment)
    return {"booking": booking_dict(session, booking, key, detail=True)}


@router.post("/bookings/{booking_id}/action")
def booking_action(booking_id: str, payload: ActionPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    booking = _booking_or_404(session, booking_id)
    key = account_key(account)
    role = _party(booking, key)
    if not role:
        raise HTTPException(status_code=403, detail="That booking belongs to someone else.")
    action = payload.action
    now_status = booking.status

    def need(allowed_roles: tuple[str, ...], from_status: tuple[str, ...]) -> None:
        if role not in allowed_roles:
            raise HTTPException(status_code=403, detail="You cannot do that for this booking.")
        if now_status not in from_status:
            raise HTTPException(status_code=409, detail=f"That action does not fit a booking in status {now_status}.")

    if action == "dispatch":
        need(("owner",), ("paid",))
        booking.status = "dispatched"
        booking.status_note = "Handed over or dispatched by the owner." + (f" Note: {payload.note.strip()}" if payload.note.strip() else "")
    elif action == "receive":
        need(("renter",), ("dispatched",))
        booking.status = "received"
        booking.status_note = "Renter confirmed they received the item."
    elif action == "request_return":
        need(("renter",), ("received",))
        booking.status = "return_pending"
        booking.status_note = "Renter marked the item as returned. Waiting for the owner to check it."
    elif action == "confirm_return":
        need(("owner",), ("return_pending",))
        booking.status = "completed"
        booking.status_note = "Owner confirmed the return. Deposit refund can now be processed."
    elif action == "cancel":
        need(("renter", "owner"), ("requested", "approved"))
        booking.status = "cancelled"
        booking.status_note = f"Cancelled by the {role}." + (f" Note: {payload.note.strip()}" if payload.note.strip() else "")
    elif action == "dispute":
        need(("renter", "owner"), ("paid", "dispatched", "received", "return_pending"))
        booking.status = "disputed"
        booking.status_note = f"Dispute opened by the {role}. ZimShop will review it." + (f" {payload.note.strip()}" if payload.note.strip() else "")
    else:
        raise HTTPException(status_code=422, detail="Unknown action.")
    session.commit()
    return {"booking": booking_dict(session, booking, key, detail=True)}


@router.post("/bookings/{booking_id}/review", status_code=status.HTTP_201_CREATED)
def review_booking(booking_id: str, payload: ReviewPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    booking = _booking_or_404(session, booking_id)
    key = account_key(account)
    role = _party(booking, key)
    if not role:
        raise HTTPException(status_code=403, detail="Only the renter and the owner can review this booking.")
    if booking.status != "completed":
        raise HTTPException(status_code=409, detail="You can review after the rental is completed.")
    existing = session.scalar(select(Review).where(Review.booking_id == booking.id, Review.author_key == key))
    if existing is not None:
        raise HTTPException(status_code=409, detail="You already reviewed this rental.")
    subject_key = booking.owner_key if role == "renter" else booking.renter_key
    subject = owner_public(session, subject_key)
    review = Review(
        booking_id=booking.id, listing_id=booking.listing_id, author_key=key, subject_key=subject_key,
        author_name=account.name or "ZimShop user", rating=payload.rating, comment=payload.comment.strip(),
    )
    session.add(review)
    session.commit()
    return {"review": {"rating": review.rating, "comment": review.comment, "subject_name": subject["name"]}}


@router.get("/verification")
def get_verification(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    row = session.get(Verification, account_key(account))
    if row is None:
        return {"verification": None}
    details = session.get(AccountDetails, account_key(account))
    return {"verification": {
        "status": row.status, "full_name": row.full_name, "id_last4": row.id_last4,
        "id_type": details.id_type if details else "", "email": details.email if details else "",
        "note": row.note, "created_at": row.created_at.isoformat() if row.created_at else "",
    }}


@router.post("/verification", status_code=status.HTTP_201_CREATED)
def submit_verification(payload: VerificationPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    existing = session.get(Verification, key)
    if existing is not None and existing.status == "approved":
        raise HTTPException(status_code=409, detail="Your identity is already verified.")
    from .accounts import id_hash_for, ID_TYPES
    from .safety import identity_is_banned, require_not_restricted

    require_not_restricted(session, key)
    id_type = (payload.id_type or "national_id").strip().casefold()
    if id_type not in ID_TYPES:
        raise HTTPException(status_code=422, detail="Choose National ID, Passport, Student ID or Selfie verification.")
    urls = [payload.selfie_url] + ([payload.id_photo_url] if id_type != "selfie" else [])
    for url in urls:
        if not (url.startswith("/uploads/") or url.startswith("https://")):
            raise HTTPException(status_code=422, detail="Upload the photo first.")
    digits = "".join(ch for ch in payload.id_number if ch.isalnum())
    if id_type != "selfie" and len(digits) < 4:
        raise HTTPException(status_code=422, detail="Type the number on your ID document.")
    id_hash = id_hash_for(id_type, payload.id_number) if id_type != "selfie" else None
    details = session.get(AccountDetails, key)
    if details is None:
        details = AccountDetails(account_key=key)
        session.add(details)
    if id_hash:
        other = session.scalar(select(AccountDetails).where(AccountDetails.id_hash == id_hash))
        if other is not None and other.account_key != key:
            raise HTTPException(status_code=409, detail="That ID document is already used by another account.")
    email = details.email or ""
    if identity_is_banned(session, account.phone, email, id_hash):
        raise HTTPException(status_code=403, detail="This identity cannot be verified because a linked account was banned.")
    details.id_type = id_type
    details.id_hash = id_hash
    if existing is None:
        existing = Verification(owner_key=key)
        session.add(existing)
    existing.status = "pending"
    existing.full_name = payload.full_name.strip()
    existing.id_last4 = digits[-4:] if id_type != "selfie" else ""
    existing.id_photo_url = payload.id_photo_url if id_type != "selfie" else ""
    existing.selfie_url = payload.selfie_url
    existing.note = ""
    existing.decided_at = None
    session.commit()
    return {"verification": {"status": "pending", "full_name": existing.full_name, "id_last4": existing.id_last4, "id_type": id_type}}


# ---------------------------------------------------------------- admin (ADMIN_KEY)

def _require_admin(request: Request) -> str:
    expected = os.getenv("ADMIN_KEY", "").strip()
    if not expected:
        raise HTTPException(status_code=503, detail="Admin is not set up. Add ADMIN_KEY on the server.")
    given = request.headers.get("x-admin-key", "").strip()
    if not given or given != expected:
        raise HTTPException(status_code=401, detail="Wrong admin key.")
    return "admin"


@router.get("/admin/summary")
def admin_summary(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    from .models import ShopAccount

    bookings = list(session.scalars(select(Booking)).all())
    payments = list(session.scalars(select(Payment)).all())
    return {
        "accounts": session.scalar(select(func.count()).select_from(ShopAccount)) or 0,
        "listings": session.scalar(select(func.count()).select_from(Listing)) or 0,
        "bookings_by_status": {name: len([b for b in bookings if b.status == name]) for name in sorted({b.status for b in bookings})},
        "payments_waiting": len([p for p in payments if p.status == "pending"]),
        "rent_verified": round(sum(float(p.amount) for p in payments if p.kind == "rental" and p.status == "verified"), 2),
        "deposits_held": round(sum(float(p.amount) for p in payments if p.kind == "deposit" and p.status == "verified"), 2),
        "deposits_refunded": round(sum(float(p.amount) for p in payments if p.kind == "deposit" and p.status == "refunded"), 2),
        "verifications_waiting": len(list(session.scalars(select(Verification).where(Verification.status == "pending")).all())),
        "disputes_open": len([b for b in bookings if b.status == "disputed"]),
    }


def _payment_dict(session: Session, payment: Payment) -> dict[str, Any]:
    booking = session.get(Booking, payment.booking_id)
    return {
        "id": str(payment.id), "booking_id": str(payment.booking_id), "kind": payment.kind,
        "method": payment.method, "reference": payment.reference, "amount": float(payment.amount),
        "status": payment.status, "note": payment.note, "created_at": payment.created_at.isoformat() if payment.created_at else "",
        "listing_title": booking.item_title if booking else "",
        "booking_status": booking.status if booking else "",
        "renter": owner_public(session, booking.renter_key)["name"] if booking else "",
        "owner": owner_public(session, booking.owner_key)["name"] if booking else "",
    }


@router.get("/admin/payments")
def admin_payments(request: Request, session: Session = Depends(get_session), status_filter: str = "") -> dict[str, Any]:
    _require_admin(request)
    stmt = select(Payment).order_by(Payment.created_at.desc())
    wanted = status_filter or request.query_params.get("status", "")
    if wanted:
        stmt = stmt.where(Payment.status == wanted)
    rows = list(session.scalars(stmt.limit(100)).all())
    return {"payments": [_payment_dict(session, row) for row in rows]}


@router.post("/admin/payments/{payment_id}/verify")
def admin_verify_payment(payment_id: str, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    payment = session.get(Payment, _uuid(payment_id, "Payment"))
    if payment is None:
        raise HTTPException(status_code=404, detail="Payment not found.")
    if payment.status != "pending":
        raise HTTPException(status_code=409, detail=f"Payment is already {payment.status}.")
    payment.status = "verified"
    payment.verified_by = "admin"
    payment.decided_at = datetime.now(timezone.utc)
    booking = session.get(Booking, payment.booking_id)
    if booking is not None:
        _sync_paid(session, booking)
    session.commit()
    return {"payment": _payment_dict(session, payment)}


@router.post("/admin/payments/{payment_id}/reject")
def admin_reject_payment(payment_id: str, payload: ActionPayload | None = None, request: Request = None, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    payment = session.get(Payment, _uuid(payment_id, "Payment"))
    if payment is None:
        raise HTTPException(status_code=404, detail="Payment not found.")
    if payment.status != "pending":
        raise HTTPException(status_code=409, detail=f"Payment is already {payment.status}.")
    payment.status = "rejected"
    payment.note = (payload.note if payload else "") or "Payment could not be matched."
    payment.verified_by = "admin"
    payment.decided_at = datetime.now(timezone.utc)
    booking = session.get(Booking, payment.booking_id)
    if booking is not None:
        booking.status_note = f"{payment.kind.title()} payment was not verified. {payment.note} Please check the reference and send it again."
    session.commit()
    return {"payment": _payment_dict(session, payment)}


@router.post("/admin/payments/{payment_id}/refund")
def admin_refund_deposit(payment_id: str, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    """Mark a held deposit as refunded after the owner confirmed a good return."""
    _require_admin(request)
    payment = session.get(Payment, _uuid(payment_id, "Payment"))
    if payment is None:
        raise HTTPException(status_code=404, detail="Payment not found.")
    if payment.kind != "deposit":
        raise HTTPException(status_code=422, detail="Only a deposit can be refunded.")
    if payment.status not in ("verified", "pending"):
        raise HTTPException(status_code=409, detail=f"Payment is already {payment.status}.")
    booking = session.get(Booking, payment.booking_id)
    if booking is None or booking.status != "completed":
        raise HTTPException(status_code=409, detail="Refund a deposit only after the owner confirmed the return.")
    payment.status = "refunded"
    payment.note = "Deposit refunded after a good return."
    payment.decided_at = datetime.now(timezone.utc)
    booking.status_note = "Return confirmed and deposit refunded."
    session.commit()
    return {"payment": _payment_dict(session, payment)}


@router.get("/admin/verifications")
def admin_verifications(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    rows = list(session.scalars(select(Verification).order_by(Verification.created_at.desc()).limit(100)).all())
    return {"verifications": [{
        "owner_key": row.owner_key, "name": owner_public(session, row.owner_key)["name"], "status": row.status,
        "full_name": row.full_name, "id_last4": row.id_last4, "id_photo_url": row.id_photo_url,
        "selfie_url": row.selfie_url, "note": row.note,
        "id_type": (session.get(AccountDetails, row.owner_key).id_type if session.get(AccountDetails, row.owner_key) else ""),
        "email": (session.get(AccountDetails, row.owner_key).email if session.get(AccountDetails, row.owner_key) else ""),
        "created_at": row.created_at.isoformat() if row.created_at else "",
    } for row in rows]}


@router.post("/admin/verifications/{owner_key}")
def admin_decide_verification(owner_key: str, payload: ActionPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    row = session.get(Verification, owner_key)
    if row is None:
        raise HTTPException(status_code=404, detail="Verification request not found.")
    if payload.action not in ("approve", "reject"):
        raise HTTPException(status_code=422, detail="Choose approve or reject.")
    row.status = "approved" if payload.action == "approve" else "rejected"
    row.note = payload.note.strip() or ("ID checked." if row.status == "approved" else "Photos were not clear. Please try again.")
    row.decided_at = datetime.now(timezone.utc)
    from .safety import log_activity, notify

    if row.status == "approved":
        notify(session, owner_key, "verification", "Your identity is verified", "You can now send rental requests and list items.", "#/profile")
    else:
        notify(session, owner_key, "verification", "Your identity check needs another try", row.note, "#/profile")
    log_activity(session, "admin", f"verification_{row.status}", owner_key, row.note)
    session.commit()
    return {"owner_key": owner_key, "status": row.status}


@router.post("/admin/bookings/{booking_id}/resolve")
def admin_resolve_booking(booking_id: str, payload: ActionPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    booking = _booking_or_404(session, booking_id)
    if booking.status != "disputed":
        raise HTTPException(status_code=409, detail="Only a disputed booking needs a decision.")
    if payload.action not in ("complete", "cancel"):
        raise HTTPException(status_code=422, detail="Choose complete or cancel.")
    booking.status = "completed" if payload.action == "complete" else "cancelled"
    booking.status_note = f"Dispute closed by ZimShop: {payload.note.strip() or payload.action}."
    session.commit()
    return {"booking_id": booking_id, "status": booking.status}


@router.get("/admin/bookings")
def admin_bookings(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    rows = list(session.scalars(select(Booking).order_by(Booking.created_at.desc()).limit(100)).all())
    return {"bookings": [{
        "id": str(row.id), "listing_title": row.item_title, "status": row.status, "renter": owner_public(session, row.renter_key)["name"],
        "owner": owner_public(session, row.owner_key)["name"], "start_date": row.start_date.isoformat(),
        "end_date": row.end_date.isoformat(), "total": float(row.total), "deposit": float(row.deposit),
        "status_note": row.status_note,
    } for row in rows]}
