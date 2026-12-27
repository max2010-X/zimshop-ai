"""User safety: reports, moderation standing, bans, appeals and the admin controls."""
from __future__ import annotations

import hashlib
import os
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .accounts import account_key, key_to_uuid, owner_public, require_account, verify_password, normalize_phone
from .database import get_session
from .models import (
    AccountDetails, AccountStanding, ActivityLog, Appeal, BannedIdentity, Booking, Conversation,
    FlaggedListing, Listing, Message, Notification, Report, Review, ShopAccount, Verification,
)
from .duplicates import save_fingerprint

router = APIRouter(prefix="/api", tags=["safety"])

REPORT_CATEGORIES = {
    "item_not_returned": "Item not returned",
    "damaged_item": "Damaged item",
    "fraudulent": "Fraudulent behaviour",
    "harassment": "Harassment",
    "false_information": "False information",
    "inappropriate": "Inappropriate behaviour",
    "other": "Other",
}
STANDING_STATUSES = ("active", "flagged", "restricted", "suspended", "banned")


def _hash(value: str) -> str:
    return hashlib.sha256((value or "").strip().casefold().encode("utf-8")).hexdigest()


def log_activity(session: Session, actor_key: str, action: str, subject: str = "", detail: str = "") -> None:
    session.add(ActivityLog(actor_key=actor_key, action=action, subject=subject[:120], detail=detail[:1000]))


def notify(session: Session, account_key_target: str, kind: str, title: str, body: str = "", link: str = "") -> None:
    if not account_key_target:
        return
    session.add(Notification(account_key=account_key_target, kind=kind, title=title[:160], body=body, link=link[:200]))


def get_standing(session: Session, key: str) -> AccountStanding | None:
    row = session.get(AccountStanding, key)
    if row is None:
        return None
    if row.status in ("restricted", "suspended") and row.until is not None:
        until = row.until
        if until.tzinfo is None:
            until = until.replace(tzinfo=timezone.utc)
        if until <= datetime.now(timezone.utc):
            row.status = "active"
            row.until = None
            row.reason = ""
            session.flush()
    return row


def standing_status(session: Session, key: str) -> str:
    row = get_standing(session, key)
    if row is None:
        return "active"
    if row.status == "flagged":
        return "flagged"
    if row.status in ("restricted", "suspended") and row.until is not None:
        until = row.until if row.until.tzinfo else row.until.replace(tzinfo=timezone.utc)
        if until > datetime.now(timezone.utc):
            return row.status
        return "active"
    return row.status


def standing_block(session: Session, key: str) -> str | None:
    """Return a message when the account may not use actions or sign in."""
    row = get_standing(session, key)
    if row is None:
        return None
    status = standing_status(session, key)
    if status == "banned":
        return "This account is permanently banned for breaking ZimShop AI rules."
    if status == "suspended":
        until = row.until.strftime("%d %b %Y") if row.until else ""
        return f"This account is suspended{(' until ' + until) if until else ''}. You can send an appeal from the sign-in form."
    return None


def require_not_restricted(session: Session, key: str) -> None:
    block = standing_block(session, key)
    if block:
        raise HTTPException(status_code=403, detail=block)
    if standing_status(session, key) == "restricted":
        raise HTTPException(status_code=403, detail="Your account is restricted while a report is checked. You cannot list items, rent or send messages right now.")


def set_standing(session: Session, account_key_target: str, status: str, reason: str = "", days: int | None = None) -> AccountStanding:
    row = session.get(AccountStanding, account_key_target)
    if row is None:
        row = AccountStanding(account_key=account_key_target)
        session.add(row)
    row.status = status
    row.reason = (reason or "")[:1000]
    row.until = datetime.now(timezone.utc) + timedelta(days=days) if status in ("restricted", "suspended") and days else None
    row.updated_at = datetime.now(timezone.utc)
    session.flush()
    return row


def ban_identities(session: Session, account: ShopAccount, reason: str) -> None:
    """Remember the phone, email and ID hash of a banned account to stop new sign-ups."""
    key = account_key(account)
    details = session.get(AccountDetails, key)
    identity = session.get(Verification, key)
    row = BannedIdentity(
        account_key=key,
        phone_hash=_hash(normalize_phone(account.phone)),
        email_hash=_hash(details.email) if details and details.email else None,
        id_hash=details.id_hash if details else None,
        name=identity.full_name if identity and identity.full_name else account.name,
        reason=reason[:1000],
    )
    session.add(row)


def identity_is_banned(session: Session, phone: str, email: str, id_hash: str | None) -> bool:
    checks = [BannedIdentity.phone_hash == _hash(normalize_phone(phone))]
    if email:
        checks.append(BannedIdentity.email_hash == _hash(email))
    if id_hash:
        checks.append(BannedIdentity.id_hash == id_hash)
    from sqlalchemy import or_

    return session.scalar(select(BannedIdentity).where(or_(*checks)).limit(1)) is not None


# ------------------------------------------------------------------ user report flow

class ReportPayload(BaseModel):
    reported_key: str | None = Field(default=None, max_length=64)
    listing_id: str | None = None
    booking_id: str | None = None
    message_id: str | None = None
    category: str = Field(default="other", max_length=40)
    details: str = Field(default="", max_length=1500)
    evidence_url: str | None = Field(default=None, max_length=1000)


class AppealPayload(BaseModel):
    phone: str = Field(min_length=9, max_length=40)
    password: str = Field(min_length=1, max_length=128)
    message: str = Field(min_length=10, max_length=1500)


def _uuid_or_none(value: str | None) -> UUID | None:
    if not value:
        return None
    try:
        return UUID(value)
    except ValueError:
        return None


def create_report(session: Session, key: str, payload: ReportPayload) -> Report:
    if payload.category not in REPORT_CATEGORIES:
        raise HTTPException(status_code=422, detail="Choose a report reason from the list.")
    reported_key = (payload.reported_key or "").strip()
    listing_id = _uuid_or_none(payload.listing_id)
    booking_id = _uuid_or_none(payload.booking_id)
    message_id = _uuid_or_none(payload.message_id)
    if message_id is not None:
        message = session.get(Message, message_id)
        if message is None:
            raise HTTPException(status_code=404, detail="Message not found.")
        conversation = session.get(Conversation, message.conversation_id)
        if conversation is None or key not in (conversation.renter_key, conversation.owner_key):
            raise HTTPException(status_code=404, detail="Message not found.")
        if message.sender_key != key:
            reported_key = message.sender_key
    elif booking_id is not None:
        booking = session.get(Booking, booking_id)
        if booking is None or key not in (booking.renter_key, booking.owner_key):
            raise HTTPException(status_code=404, detail="Rental not found.")
        reported_key = booking.owner_key if key == booking.renter_key else booking.renter_key
    elif listing_id is not None:
        listing = session.get(Listing, listing_id)
        if listing is None:
            raise HTTPException(status_code=404, detail="Listing not found.")
        if listing.owner_key != key:
            reported_key = listing.owner_key
    if not reported_key or reported_key == key:
        raise HTTPException(status_code=422, detail="Choose the person or item you want to report.")
    evidence = (payload.evidence_url or "").strip()
    if evidence and not (evidence.startswith("/uploads/") or evidence.startswith("https://")):
        raise HTTPException(status_code=422, detail="Upload the evidence photo first.")
    report = Report(
        reporter_key=key, reported_key=reported_key, listing_id=listing_id, booking_id=booking_id,
        message_id=message_id, category=payload.category, details=payload.details.strip(), evidence_url=evidence or None,
        status="open",
    )
    session.add(report)
    session.flush()
    current = standing_status(session, reported_key)
    if current in ("active", "flagged"):
        set_standing(session, reported_key, "flagged", "A report is being checked.")
    log_activity(session, key, "report_opened", reported_key, REPORT_CATEGORIES.get(payload.category, payload.category))
    notify(session, reported_key, "report", "A report was received about your account",
           "ZimShop AI staff will review it. You can reply through an appeal if action is taken.", "#/dashboard")
    session.commit()
    return report


@router.get("/reports/categories")
def report_categories() -> dict[str, Any]:
    return {"categories": [{"value": key, "label": label} for key, label in REPORT_CATEGORIES.items()]}


@router.post("/reports", status_code=201)
def submit_report(payload: ReportPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    report = create_report(session, account_key(account), payload)
    return {"report": {"id": str(report.id), "status": report.status, "category": report.category}}


@router.post("/messages/{message_id}/report", status_code=201)
def report_message(message_id: str, payload: ReportPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    payload.message_id = message_id
    report = create_report(session, account_key(account), payload)
    return {"report": {"id": str(report.id), "status": report.status, "category": report.category}}


@router.get("/reports/mine")
def my_reports(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    rows = list(session.scalars(select(Report).where(Report.reporter_key == key).order_by(Report.created_at.desc()).limit(50)).all())
    return {"reports": [_report_dict(session, row) for row in rows]}


@router.post("/appeals", status_code=201)
def submit_appeal(payload: AppealPayload, session: Session = Depends(get_session)) -> dict[str, Any]:
    phone = normalize_phone(payload.phone)
    account = session.scalar(select(ShopAccount).where(ShopAccount.phone == phone))
    if account is None or not verify_password(payload.password, account.password_hash):
        raise HTTPException(status_code=401, detail="That phone and password do not match.")
    key = account_key(account)
    if standing_status(session, key) not in ("banned", "suspended", "restricted"):
        raise HTTPException(status_code=409, detail="Your account is not banned or suspended, so no appeal is needed.")
    open_appeal = session.scalar(select(Appeal).where(Appeal.account_key == key, Appeal.status == "open"))
    if open_appeal is not None:
        raise HTTPException(status_code=409, detail="You already have an appeal waiting for review.")
    appeal = Appeal(account_key=key, message=payload.message.strip())
    session.add(appeal)
    log_activity(session, key, "appeal_sent", key, payload.message.strip()[:300])
    session.commit()
    return {"ok": True, "message": "Your appeal was sent to ZimShop AI staff."}


def _report_dict(session: Session, row: Report) -> dict[str, Any]:
    listing = session.get(Listing, row.listing_id) if row.listing_id else None
    return {
        "id": str(row.id),
        "reporter_key": row.reporter_key,
        "reporter_name": owner_public(session, row.reporter_key)["name"],
        "reported_key": row.reported_key,
        "reported_name": owner_public(session, row.reported_key)["name"],
        "listing_id": str(row.listing_id) if row.listing_id else None,
        "listing_title": listing.title if listing else "",
        "booking_id": str(row.booking_id) if row.booking_id else None,
        "message_id": str(row.message_id) if row.message_id else None,
        "category": row.category,
        "category_label": REPORT_CATEGORIES.get(row.category, row.category),
        "details": row.details,
        "evidence_url": row.evidence_url,
        "status": row.status,
        "decision": row.decision,
        "admin_note": row.admin_note,
        "created_at": row.created_at.isoformat() if row.created_at else "",
        "decided_at": row.decided_at.isoformat() if row.decided_at else "",
    }


def _standing_dict(session: Session, key: str) -> dict[str, Any]:
    row = get_standing(session, key)
    return {
        "status": standing_status(session, key),
        "reason": row.reason if row else "",
        "until": row.until.isoformat() if row and row.until else "",
    }


# ------------------------------------------------------------------ admin controls

def _require_admin(request: Request) -> str:
    expected = os.getenv("ADMIN_KEY", "").strip()
    if not expected:
        raise HTTPException(status_code=503, detail="Admin is not set up. Add ADMIN_KEY on the server.")
    given = request.headers.get("x-admin-key", "").strip()
    if not given or given != expected:
        raise HTTPException(status_code=401, detail="Wrong admin key.")
    return "admin"


class StandingPayload(BaseModel):
    action: str = Field(max_length=20)
    days: int | None = Field(default=None, ge=1, le=3650)
    note: str = Field(default="", max_length=1000)


class ResolveReportPayload(BaseModel):
    action: str = Field(max_length=20)  # dismiss, warn, restrict, suspend, ban
    days: int | None = Field(default=None, ge=1, le=3650)
    note: str = Field(default="", max_length=1000)


class DecidePayload(BaseModel):
    action: str = Field(max_length=20)
    note: str = Field(default="", max_length=1000)


class FlaggedDecisionPayload(BaseModel):
    action: str = Field(max_length=20)  # approve or reject
    note: str = Field(default="", max_length=1000)


@router.get("/admin/overview")
def admin_overview(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    accounts = list(session.scalars(select(ShopAccount)).all())
    standings = [standing_status(session, account_key(acc)) for acc in accounts]
    bookings = list(session.scalars(select(Booking)).all())
    return {
        "accounts": len(accounts),
        "verified_accounts": len(list(session.scalars(select(Verification).where(Verification.status == "approved")).all())),
        "verifications_waiting": len(list(session.scalars(select(Verification).where(Verification.status == "pending")).all())),
        "listings": session.scalar(select(func.count()).select_from(Listing)) or 0,
        "active_listings": session.scalar(select(func.count()).select_from(Listing).where(Listing.is_active.is_(True))) or 0,
        "pending_requests": len([b for b in bookings if b.status == "requested"]),
        "active_rentals": len([b for b in bookings if b.status in ("approved", "active", "return_pending")]),
        "completed_rentals": len([b for b in bookings if b.status == "completed"]),
        "queue_waiting": _queue_count(session),
        "reports_open": len(list(session.scalars(select(Report).where(Report.status == "open")).all())),
        "flagged_duplicates": len(list(session.scalars(select(FlaggedListing).where(FlaggedListing.status == "blocked")).all())),
        "appeals_open": len(list(session.scalars(select(Appeal).where(Appeal.status == "open")).all())),
        "restricted": len([s for s in standings if s == "restricted"]),
        "suspended": len([s for s in standings if s == "suspended"]),
        "banned": len([s for s in standings if s == "banned"]),
    }


def _queue_count(session: Session) -> int:
    from .models import RentalQueueEntry

    return len(list(session.scalars(select(RentalQueueEntry).where(RentalQueueEntry.status.in_(("waiting", "paused", "notified")))).all()))


@router.get("/admin/users")
def admin_users(request: Request, session: Session = Depends(get_session), q: str = "", standing: str = "") -> dict[str, Any]:
    _require_admin(request)
    rows = list(session.scalars(select(ShopAccount).order_by(ShopAccount.created_at.desc()).limit(500)).all())
    results: list[dict[str, Any]] = []
    needle = q.strip().casefold()
    for account in rows:
        key = account_key(account)
        details = session.get(AccountDetails, key)
        verification = session.get(Verification, key)
        status = standing_status(session, key)
        if standing and status != standing:
            continue
        haystack = " ".join([account.name, account.phone, details.email if details else ""]).casefold()
        if needle and needle not in haystack:
            continue
        stand = get_standing(session, key)
        results.append({
            "key": key,
            "name": account.name,
            "phone": account.phone,
            "email": details.email if details else "",
            "residential_address": details.residential_address if details else "",
            "account_type": account.account_type,
            "avatar_url": account.avatar_url,
            "verification_status": verification.status if verification else "not_submitted",
            "id_type": details.id_type if details else "",
            "standing": status,
            "standing_reason": stand.reason if stand else "",
            "standing_until": stand.until.isoformat() if stand and stand.until else "",
            "listings": session.scalar(select(func.count()).select_from(Listing).where(Listing.owner_key == key)) or 0,
            "created_at": account.created_at.isoformat() if account.created_at else "",
        })
    return {"users": results, "count": len(results)}


@router.post("/admin/users/{key}/standing")
def admin_set_standing(key: str, payload: StandingPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    account = None
    uid = key_to_uuid(key)
    if uid is not None:
        account = session.get(ShopAccount, uid)
    if account is None:
        raise HTTPException(status_code=404, detail="Account not found.")
    action = payload.action
    note = payload.note.strip()
    if action == "restrict":
        set_standing(session, key, "restricted", note or "Restricted by staff.", payload.days or 7)
        notify(session, key, "standing", "Your account is restricted", "You cannot list, rent or send messages for now." + (f" Note: {note}" if note else ""), "#/dashboard")
    elif action == "suspend":
        set_standing(session, key, "suspended", note or "Suspended by staff.", payload.days or 14)
        notify(session, key, "standing", "Your account is suspended", (f"Note: {note} " if note else "") + "You can send an appeal from the sign-in form.", "#/profile")
    elif action == "ban":
        set_standing(session, key, "banned", note or "Permanently banned by staff.")
        ban_identities(session, account, note or "Permanently banned by staff.")
    elif action == "reinstate":
        set_standing(session, key, "active", "")
        notify(session, key, "standing", "Your account is active again", note or "Staff lifted the restriction.", "#/dashboard")
    elif action == "flag":
        set_standing(session, key, "flagged", note or "Under investigation by staff.")
    else:
        raise HTTPException(status_code=422, detail="Choose restrict, suspend, ban or reinstate.")
    log_activity(session, "admin", f"standing_{action}", key, note)
    session.commit()
    return {"key": key, "standing": _standing_dict(session, key)}


@router.get("/admin/reports")
def admin_reports(request: Request, session: Session = Depends(get_session), status: str = "") -> dict[str, Any]:
    _require_admin(request)
    stmt = select(Report).order_by(Report.created_at.desc()).limit(200)
    if status:
        stmt = select(Report).where(Report.status == status).order_by(Report.created_at.desc()).limit(200)
    rows = list(session.scalars(stmt).all())
    return {"reports": [_report_dict(session, row) for row in rows]}


@router.post("/admin/reports/{report_id}/resolve")
def admin_resolve_report(report_id: str, payload: ResolveReportPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    uid = _uuid_or_none(report_id)
    row = session.get(Report, uid) if uid else None
    if row is None:
        raise HTTPException(status_code=404, detail="Report not found.")
    if row.status != "open":
        raise HTTPException(status_code=409, detail="This report is already closed.")
    action = payload.action
    note = payload.note.strip()
    if action == "dismiss":
        row.status = "dismissed"
        row.decision = "dismissed"
        current = standing_status(session, row.reported_key)
        if current == "flagged":
            set_standing(session, row.reported_key, "active", "")
    elif action in ("warn", "restrict", "suspend", "ban"):
        row.status = "resolved"
        row.decision = action
        if action == "warn":
            notify(session, row.reported_key, "standing", "Warning from ZimShop AI", note or "Please follow the ZimShop AI rules.", "#/dashboard")
        elif action == "restrict":
            set_standing(session, row.reported_key, "restricted", note or "Restricted after a report.", payload.days or 7)
            notify(session, row.reported_key, "standing", "Your account is restricted", note or "You cannot list, rent or send messages for now.", "#/dashboard")
        elif action == "suspend":
            set_standing(session, row.reported_key, "suspended", note or "Suspended after a report.", payload.days or 14)
            notify(session, row.reported_key, "standing", "Your account is suspended", (f"Note: {note} " if note else "") + "You can send an appeal from the sign-in form.", "#/profile")
        else:
            set_standing(session, row.reported_key, "banned", note or "Permanently banned after a report.")
            account_id = key_to_uuid(row.reported_key)
            account = session.get(ShopAccount, account_id) if account_id else None
            if account is not None:
                ban_identities(session, account, note or "Permanently banned after a report.")
    else:
        raise HTTPException(status_code=422, detail="Choose dismiss, warn, restrict, suspend or ban.")
    row.admin_note = note
    row.decided_at = datetime.now(timezone.utc)
    notify(session, row.reporter_key, "report", "Your report was reviewed", f"Decision: {action}." + (f" {note}" if note else ""), "#/dashboard")
    log_activity(session, "admin", f"report_{action}", str(row.id), f"Reported {row.reported_key}. {note}")
    session.commit()
    return {"report": _report_dict(session, row), "standing": _standing_dict(session, row.reported_key)}


@router.get("/admin/appeals")
def admin_appeals(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    rows = list(session.scalars(select(Appeal).order_by(Appeal.created_at.desc()).limit(100)).all())
    return {"appeals": [{
        "id": str(row.id), "account_key": row.account_key, "name": owner_public(session, row.account_key)["name"],
        "message": row.message, "status": row.status, "admin_note": row.admin_note,
        "standing": standing_status(session, row.account_key),
        "created_at": row.created_at.isoformat() if row.created_at else "",
    } for row in rows]}


@router.post("/admin/appeals/{appeal_id}")
def admin_decide_appeal(appeal_id: str, payload: DecidePayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    uid = _uuid_or_none(appeal_id)
    row = session.get(Appeal, uid) if uid else None
    if row is None:
        raise HTTPException(status_code=404, detail="Appeal not found.")
    if row.status != "open":
        raise HTTPException(status_code=409, detail="This appeal is already closed.")
    if payload.action == "accept":
        row.status = "accepted"
        set_standing(session, row.account_key, "active", "")
        notify(session, row.account_key, "standing", "Your appeal was accepted", payload.note.strip() or "Your account is active again.", "#/dashboard")
    elif payload.action == "reject":
        row.status = "rejected"
        notify(session, row.account_key, "standing", "Your appeal was rejected", payload.note.strip() or "The decision stays the same.", "#/profile")
    else:
        raise HTTPException(status_code=422, detail="Choose accept or reject.")
    row.admin_note = payload.note.strip()
    row.decided_at = datetime.now(timezone.utc)
    log_activity(session, "admin", f"appeal_{row.status}", row.account_key, row.admin_note)
    session.commit()
    return {"id": appeal_id, "status": row.status}


@router.get("/admin/listings")
def admin_listings(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    rows = list(session.scalars(select(Listing).order_by(Listing.created_at.desc()).limit(200)).all())
    return {"listings": [{
        "id": str(row.id), "title": row.title, "owner_key": row.owner_key,
        "owner_name": owner_public(session, row.owner_key)["name"], "category": row.category,
        "price_per_day": float(row.price_per_day), "deposit_amount": float(row.deposit_amount),
        "city": row.city, "suburb": row.suburb, "photos": row.photos or [], "is_active": row.is_active,
        "created_at": row.created_at.isoformat() if row.created_at else "",
    } for row in rows]}


@router.post("/admin/listings/{listing_id}/visibility")
def admin_listing_visibility(listing_id: str, payload: DecidePayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    uid = _uuid_or_none(listing_id)
    row = session.get(Listing, uid) if uid else None
    if row is None:
        raise HTTPException(status_code=404, detail="Listing not found.")
    row.is_active = payload.action == "show"
    notify(session, row.owner_key, "listing", "A listing was reviewed by staff",
           f"\"{row.title}\" is now {'live' if row.is_active else 'hidden'}." + (f" {payload.note.strip()}" if payload.note.strip() else ""),
           f"#/listing/{row.id}")
    log_activity(session, "admin", "listing_" + ("show" if row.is_active else "hide"), str(row.id), payload.note.strip())
    session.commit()
    return {"id": listing_id, "is_active": row.is_active}


@router.get("/admin/flagged")
def admin_flagged(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    rows = list(session.scalars(select(FlaggedListing).order_by(FlaggedListing.created_at.desc()).limit(100)).all())
    return {"flagged": [{
        "id": str(row.id), "owner_key": row.owner_key, "owner_name": owner_public(session, row.owner_key)["name"],
        "title": row.title, "category": row.category, "photo": row.photo,
        "matched_listing_id": row.matched_listing_id, "matched_title": row.matched_title,
        "reasons": row.reasons or [], "similarity": row.similarity or {},
        "payload": row.payload or {}, "status": row.status, "admin_note": row.admin_note,
        "created_at": row.created_at.isoformat() if row.created_at else "",
    } for row in rows]}


@router.post("/admin/flagged/{flagged_id}")
def admin_decide_flagged(flagged_id: str, payload: FlaggedDecisionPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    uid = _uuid_or_none(flagged_id)
    row = session.get(FlaggedListing, uid) if uid else None
    if row is None:
        raise HTTPException(status_code=404, detail="Flagged listing not found.")
    if row.status != "blocked":
        raise HTTPException(status_code=409, detail="This flagged listing was already reviewed.")
    if payload.action == "approve":
        data = dict(row.payload or {})
        listing = Listing(
            owner_key=row.owner_key,
            title=str(data.get("title") or row.title)[:140],
            description=str(data.get("description") or "")[:2000],
            category=str(data.get("category") or "Dresses")[:40],
            size=str(data.get("size") or "")[:30],
            colour=str(data.get("colour") or "")[:40],
            brand=str(data.get("brand") or "")[:80],
            condition=str(data.get("condition") or "Good")[:30],
            price_per_day=float(data.get("price_per_day") or 0),
            deposit_amount=float(data.get("deposit_amount") or 0),
            retail_value=float(data.get("retail_value") or 0),
            city=str(data.get("city") or "Harare")[:80],
            suburb=str(data.get("suburb") or "")[:80],
            delivery=str(data.get("delivery") or "collection")[:20],
            photos=list(data.get("photos") or []),
            is_active=bool(data.get("is_active", True)),
        )
        session.add(listing)
        session.flush()
        save_fingerprint(session, listing)
        row.status = "approved"
        notify(session, row.owner_key, "listing", "Your listing was approved by staff", f"\"{listing.title}\" is now live.", f"#/listing/{listing.id}")
    elif payload.action == "reject":
        row.status = "rejected"
        notify(session, row.owner_key, "listing", "Your listing is still blocked", payload.note.strip() or "Staff agreed that it duplicates an existing product.", "#/studio")
    else:
        raise HTTPException(status_code=422, detail="Choose approve or reject.")
    row.admin_note = payload.note.strip()
    row.decided_at = datetime.now(timezone.utc)
    log_activity(session, "admin", f"flagged_{row.status}", str(row.id), payload.note.strip())
    session.commit()
    return {"id": flagged_id, "status": row.status}


@router.get("/admin/rentals")
def admin_rentals(request: Request, session: Session = Depends(get_session), status: str = "") -> dict[str, Any]:
    _require_admin(request)
    stmt = select(Booking).order_by(Booking.created_at.desc()).limit(200)
    if status:
        stmt = select(Booking).where(Booking.status == status).order_by(Booking.created_at.desc()).limit(200)
    rows = list(session.scalars(stmt).all())
    return {"rentals": [{
        "id": str(row.id), "listing_id": str(row.listing_id), "listing_title": row.item_title,
        "renter_key": row.renter_key, "renter": owner_public(session, row.renter_key)["name"],
        "owner_key": row.owner_key, "owner": owner_public(session, row.owner_key)["name"],
        "start_date": row.start_date.isoformat(), "end_date": row.end_date.isoformat(), "days": row.days,
        "daily_price": float(row.daily_price), "subtotal": float(row.subtotal), "deposit": float(row.deposit),
        "total": float(row.total), "status": row.status, "status_note": row.status_note,
        "delivery_method": row.delivery_method, "delivery_address": row.delivery_address, "note": row.note,
        "created_at": row.created_at.isoformat() if row.created_at else "",
    } for row in rows]}


@router.get("/admin/queue")
def admin_queue(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    from .models import RentalQueueEntry

    rows = list(session.scalars(select(RentalQueueEntry).order_by(RentalQueueEntry.created_at.desc()).limit(200)).all())
    return {"queue": [{
        "id": str(row.id), "listing_id": str(row.listing_id),
        "listing_title": (session.get(Listing, row.listing_id).title if session.get(Listing, row.listing_id) else ""),
        "renter_key": row.renter_key, "renter": owner_public(session, row.renter_key)["name"],
        "start_date": row.start_date.isoformat(), "end_date": row.end_date.isoformat(),
        "status": row.status, "created_at": row.created_at.isoformat() if row.created_at else "",
    } for row in rows]}


@router.get("/admin/activity")
def admin_activity(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _require_admin(request)
    rows = list(session.scalars(select(ActivityLog).order_by(ActivityLog.created_at.desc()).limit(100)).all())
    return {"activity": [{
        "id": str(row.id), "actor_key": row.actor_key, "action": row.action, "subject": row.subject,
        "detail": row.detail, "created_at": row.created_at.isoformat() if row.created_at else "",
    } for row in rows]}
