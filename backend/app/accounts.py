"""ZimShop AI accounts, sign-in, owner profiles and public owner pages.

A person signs up with an email address, a phone number and a password, or with
Google and a phone number. The same account can rent clothes and lend clothes.
The browser keeps the sign-in token.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import get_session
from .media_store import save_upload
from .models import (
    AccountDetails, AccountSession, AccountStanding, Appeal, BannedIdentity, Booking, Conversation,
    FeedDecision, Follow, Listing, Message, Notification, OwnerProfile, Payment, ProductFingerprint,
    RentalInterest, RentalQueueEntry, Review, ShopAccount, Verification, WishlistItem,
)

router = APIRouter(prefix="/api", tags=["accounts"])

SESSION_DAYS = 365
ACCOUNT_TYPES = {"individual", "boutique", "retailer"}
KIND_LABELS = {"individual": "Individual lender", "boutique": "Boutique", "retailer": "Retailer"}
MAX_PHOTOS = 4
ID_TYPES = {
    "national_id": "National ID",
    "passport": "Passport",
    "student_id": "Student ID",
    "selfie": "Selfie verification",
}
MAX_DATA_URL = 6 * 1024 * 1024


class RegisterPayload(BaseModel):
    # Required at registration: email address, phone number and password.
    email: str = Field(min_length=3, max_length=200)
    phone: str = Field(min_length=9, max_length=40)
    password: str = Field(min_length=6, max_length=128)
    name: str = Field(default="", max_length=120)
    account_type: str = Field(default="individual", max_length=20)


class LoginPayload(BaseModel):
    # Accepts an email address or a phone number in the same field.
    phone: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=1, max_length=128)


class GooglePayload(BaseModel):
    credential: str = Field(min_length=20, max_length=12000)
    phone: str = Field(default="", max_length=40)


class AccountPatch(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    account_type: str | None = Field(default=None, max_length=20)
    avatar_url: str | None = Field(default=None, max_length=1000)
    bio: str | None = Field(default=None, max_length=400)
    email: str | None = Field(default=None, max_length=200)
    residential_address: str | None = Field(default=None, max_length=300)


class ProfilePayload(BaseModel):
    kind: str | None = Field(default=None, max_length=20)
    city: str = Field(default="", max_length=80)
    suburb: str = Field(default="", max_length=80)
    whatsapp: str = Field(default="", max_length=40)
    bio: str | None = Field(default=None, max_length=400)
    interests: list[str] | None = Field(default=None, max_length=12)


class DeletePayload(BaseModel):
    password: str = Field(min_length=1, max_length=128)


def normalize_phone(phone: str) -> str:
    digits = re.sub(r"\D", "", phone or "")
    if digits.startswith("00"):
        digits = digits[2:]
    if digits.startswith("0"):
        digits = "263" + digits.lstrip("0")
    return digits


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), 120_000)
    return f"pbkdf2_sha256$120000${salt}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, rounds, salt, digest = (stored or "").split("$")
        if scheme != "pbkdf2_sha256":
            return False
        check = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), int(rounds))
        return hmac.compare_digest(check.hex(), digest)
    except (ValueError, AttributeError):
        return False


def account_key(account: ShopAccount) -> str:
    return f"acct-{account.id.hex}"


def key_to_uuid(key: str) -> UUID | None:
    if not key.startswith("acct-"):
        return None
    try:
        return UUID(key[5:])
    except ValueError:
        return None


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _bearer(request: Request) -> str:
    header = request.headers.get("authorization") or ""
    if header.casefold().startswith("bearer "):
        return header[7:].strip()
    return ""


def current_account(request: Request, session: Session) -> ShopAccount | None:
    token = _bearer(request)
    if not token:
        return None
    row = session.get(AccountSession, _token_hash(token))
    if row is None:
        return None
    expires = row.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires < datetime.now(timezone.utc):
        session.delete(row)
        session.commit()
        return None
    return session.get(ShopAccount, row.account_id)


def require_account(request: Request, session: Session) -> ShopAccount:
    account = current_account(request, session)
    if account is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sign in first. Tap Profile, then sign in.")
    from .safety import standing_block

    block = standing_block(session, account_key(account))
    if block:
        raise HTTPException(status_code=403, detail=block)
    return account


def clean_kind(value: str | None, fallback: str = "individual") -> str:
    kind = (value or "").strip().casefold()
    return kind if kind in ACCOUNT_TYPES else fallback


def clean_url(url: str | None, label: str = "photo") -> str | None:
    value = (url or "").strip()
    if not value:
        return None
    if not (value.startswith("/uploads/") or value.startswith("https://")):
        raise HTTPException(status_code=422, detail=f"Upload the {label} first.")
    return value


def clean_email(value: str | None) -> str:
    email = (value or "").strip().lower()
    if not email or not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$", email):
        raise HTTPException(status_code=422, detail="Enter a valid email address, like you@gmail.com.")
    return email[:200]


def id_hash_for(id_type: str, id_number: str) -> str | None:
    digits = re.sub(r"[^a-z0-9]", "", (id_number or "").casefold())
    if not digits:
        return None
    return hashlib.sha256(f"{id_type}:{digits}".encode("utf-8")).hexdigest()


def save_data_url(data: str, folder: str, label: str) -> str:
    """Store a registration photo sent as a base64 data URL. JPEG, PNG or WebP up to 5 MB."""
    value = (data or "").strip()
    match = re.match(r"^data:(image/(?:jpeg|jpg|png|webp));base64,(.+)$", value, re.DOTALL)
    if not match:
        raise HTTPException(status_code=422, detail=f"Add a clear {label} photo (JPEG, PNG or WebP).")
    mime = match.group(1).replace("jpg", "jpeg")
    try:
        raw = base64.b64decode(match.group(2), validate=True)
    except Exception:
        raise HTTPException(status_code=422, detail=f"The {label} photo is not valid. Try another photo.")
    if not raw:
        raise HTTPException(status_code=422, detail=f"The {label} photo is empty.")
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"The {label} photo must be 5 MB or smaller.")
    ext = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}[mime]
    return save_upload(folder, f"{secrets.token_hex(16)}{ext}", raw, mime)


def _start_session(session: Session, account: ShopAccount) -> str:
    token = secrets.token_urlsafe(32)
    session.add(AccountSession(
        token_hash=_token_hash(token),
        account_id=account.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=SESSION_DAYS),
    ))
    account.last_login_at = datetime.now(timezone.utc)
    session.commit()
    return token


def profile_row(session: Session, key: str) -> OwnerProfile:
    row = session.get(OwnerProfile, key)
    if row is None:
        row = OwnerProfile(owner_key=key, kind="individual")
        session.add(row)
        session.flush()
    return row


def clean_interests(values: list[str] | None) -> list[str]:
    """Keep short, unique interest tags. Empty tags are dropped."""
    tags: list[str] = []
    seen: set[str] = set()
    for value in values or []:
        tag = re.sub(r"\s+", " ", str(value or "")).strip()[:40]
        key = tag.casefold()
        if tag and key not in seen:
            seen.add(key)
            tags.append(tag)
    return tags[:12]


def interests_for(session: Session, key: str) -> list[str]:
    rows = session.scalars(select(RentalInterest).where(RentalInterest.owner_key == key).order_by(RentalInterest.created_at.asc())).all()
    return [row.tag for row in rows]


def profile_dict(session: Session, account: ShopAccount) -> dict[str, Any]:
    row = session.get(OwnerProfile, account_key(account))
    return {
        "kind": clean_kind(row.kind if row else account.account_type, clean_kind(account.account_type)),
        "city": row.city if row else "",
        "suburb": row.suburb if row else "",
        "whatsapp": row.whatsapp if row else "",
        "bio": account.bio or (row.bio if row else "") or "",
        "interests": interests_for(session, account_key(account)),
    }


def review_summary(session: Session, key: str) -> dict[str, Any]:
    rows = list(session.scalars(select(Review).where(Review.subject_key == key)))
    count = len(rows)
    avg = round(sum(r.rating for r in rows) / count, 2) if count else 0.0
    return {"rating": avg, "reviews": count}


def owner_public(session: Session, key: str) -> dict[str, Any]:
    account = None
    account_id = key_to_uuid(key)
    if account_id is not None:
        account = session.get(ShopAccount, account_id)
    profile = session.get(OwnerProfile, key)
    verification = session.get(Verification, key)
    summary = review_summary(session, key)
    kind = clean_kind(
        (profile.kind if profile else "") or (account.account_type if account else ""),
    )
    return {
        "key": key,
        "name": (account.name if account else "") or "ZimShop owner",
        "avatar_url": account.avatar_url if account else None,
        "account_type": kind,
        "kind_label": KIND_LABELS.get(kind, "Individual lender"),
        "city": profile.city if profile else "",
        "suburb": profile.suburb if profile else "",
        "whatsapp": profile.whatsapp if profile else "",
        "bio": ((account.bio if account else "") or (profile.bio if profile else "") or ""),
        "verified": bool(verification and verification.status == "approved"),
        "rating": summary["rating"],
        "reviews": summary["reviews"],
    }


def display_name_from_email(email: str) -> str:
    stem = email.split("@")[0] if "@" in email else email
    words = [part for part in re.split(r"[._\-+]+", stem) if part]
    name = " ".join(word[:1].upper() + word[1:] for word in words).strip()
    return (name or "ZimShop member")[:120]


def google_client_id() -> str:
    return os.getenv("GOOGLE_CLIENT_ID", "").strip()


def verify_google_credential(credential: str) -> dict[str, Any]:
    """Check a Google ID token with Google and return the profile it belongs to."""
    client_id = google_client_id()
    if not client_id:
        raise HTTPException(status_code=503, detail="Google sign-in is not set up yet. Add GOOGLE_CLIENT_ID on the server.")
    url = "https://oauth2.googleapis.com/tokeninfo?id_token=" + urllib.parse.quote(credential)
    try:
        with urllib.request.urlopen(url, timeout=8) as response:
            info = json.loads(response.read().decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=401, detail="Google sign-in could not be checked. Please try again.")
    if str(info.get("aud") or "") != client_id:
        raise HTTPException(status_code=401, detail="That Google sign-in is not for this site.")
    if str(info.get("email_verified", "")).casefold() not in ("true", "1"):
        raise HTTPException(status_code=401, detail="Your Google email address is not verified.")
    if not info.get("email"):
        raise HTTPException(status_code=401, detail="Google did not share an email address.")
    return info


def account_dict(account: ShopAccount, session: Session | None = None) -> dict[str, Any]:
    data: dict[str, Any] = {
        "key": account_key(account),
        "name": account.name,
        "phone": account.phone,
        "account_type": clean_kind(account.account_type),
        "avatar_url": account.avatar_url,
        "bio": account.bio or "",
        "email": "",
        "residential_address": "",
        "verification": {"status": "not_submitted", "note": "", "id_type": "", "id_last4": ""},
        "standing": {"status": "active", "reason": "", "until": ""},
    }
    if session is not None:
        key = account_key(account)
        data["profile"] = profile_dict(session, account)
        details = session.get(AccountDetails, key)
        if details is not None:
            data["email"] = details.email or ""
            data["residential_address"] = details.residential_address or ""
        verification = session.get(Verification, key)
        if verification is not None:
            data["verification"] = {
                "status": verification.status, "note": verification.note,
                "id_type": details.id_type if details else "", "id_last4": verification.id_last4,
            }
        from .safety import get_standing, standing_status

        standing = get_standing(session, key)
        data["standing"] = {
            "status": standing_status(session, key),
            "reason": standing.reason if standing else "",
            "until": standing.until.isoformat() if standing and standing.until else "",
        }
    return data


@router.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterPayload, session: Session = Depends(get_session)) -> dict[str, Any]:
    phone = normalize_phone(payload.phone)
    if len(phone) < 9:
        raise HTTPException(status_code=422, detail="Type a full phone number, like 0771 234 567.")
    email = clean_email(payload.email)
    if session.scalar(select(ShopAccount).where(ShopAccount.phone == phone)) is not None:
        raise HTTPException(status_code=409, detail="That phone number already has an account. Sign in instead.")
    if session.scalar(select(AccountDetails).where(AccountDetails.email == email)) is not None:
        raise HTTPException(status_code=409, detail="That email already has an account. Sign in instead.")
    from .safety import identity_is_banned, log_activity

    if identity_is_banned(session, phone, email, None):
        raise HTTPException(status_code=403, detail="This person cannot create a new account because a linked account was banned. Send an appeal from the sign-in form.")

    named = re.sub(r"\s+", " ", payload.name or "").strip()
    kind = clean_kind(payload.account_type)
    account = ShopAccount(
        phone=phone,
        name=(named or display_name_from_email(email))[:120],
        role="seller" if kind != "individual" else "buyer",
        account_type=kind,
        avatar_url=None,
        password_hash=hash_password(payload.password),
    )
    session.add(account)
    session.flush()
    key = account_key(account)
    profile_row(session, key).kind = kind
    session.add(AccountDetails(
        account_key=key, email=email, residential_address="",
        profile_photo_url="", id_type="", id_hash=None,
    ))
    log_activity(session, key, "account_registered", key, "Email and phone number")
    session.commit()
    session.refresh(account)
    token = _start_session(session, account)
    return {"token": token, "account": account_dict(account, session)}


@router.get("/auth/config")
def auth_config() -> dict[str, Any]:
    return {"google_client_id": google_client_id()}


@router.post("/auth/login")
def login(payload: LoginPayload, session: Session = Depends(get_session)) -> dict[str, Any]:
    raw = (payload.phone or "").strip()
    account: ShopAccount | None = None
    if "@" in raw:
        email = raw.lower()
        details = session.scalar(select(AccountDetails).where(AccountDetails.email == email))
        account_id = key_to_uuid(details.account_key) if details else None
        account = session.get(ShopAccount, account_id) if account_id else None
    else:
        phone = normalize_phone(raw)
        if len(phone) >= 9:
            account = session.scalar(select(ShopAccount).where(ShopAccount.phone == phone))
    if account is None:
        raise HTTPException(status_code=401, detail="That email or phone number and password do not match.")
    if (account.password_hash or "").startswith("google$"):
        raise HTTPException(status_code=400, detail="This account uses Google sign-in. Tap Continue with Google and add your phone number.")
    if not verify_password(payload.password, account.password_hash):
        raise HTTPException(status_code=401, detail="That email or phone number and password do not match.")
    from .safety import standing_block

    block = standing_block(session, account_key(account))
    if block:
        raise HTTPException(status_code=403, detail=block)
    token = _start_session(session, account)
    return {"token": token, "account": account_dict(account, session)}


@router.post("/auth/google")
def google_sign_in(payload: GooglePayload, session: Session = Depends(get_session)) -> dict[str, Any]:
    """Sign in with a Google ID token. New Google users add a phone number once."""
    info = verify_google_credential(payload.credential)
    email = clean_email(str(info.get("email") or ""))
    details = session.scalar(select(AccountDetails).where(AccountDetails.email == email))
    account_id = key_to_uuid(details.account_key) if details else None
    account = session.get(ShopAccount, account_id) if account_id else None
    from .safety import identity_is_banned, log_activity, standing_block

    if account is not None:
        block = standing_block(session, account_key(account))
        if block:
            raise HTTPException(status_code=403, detail=block)
        token = _start_session(session, account)
        return {"token": token, "account": account_dict(account, session), "created": False}

    phone = normalize_phone(payload.phone or "")
    if len(phone) < 9:
        raise HTTPException(status_code=422, detail="Add your phone number to finish creating your account with Google.")
    if session.scalar(select(ShopAccount).where(ShopAccount.phone == phone)) is not None:
        raise HTTPException(status_code=409, detail="That phone number already has an account. Sign in with your email or phone number. Or use another phone number for Google.")
    if identity_is_banned(session, phone, email, None):
        raise HTTPException(status_code=403, detail="This person cannot create a new account because a linked account was banned. Send an appeal from the sign-in form.")
    name = re.sub(r"\s+", " ", str(info.get("name") or "")).strip()[:120] or display_name_from_email(email)
    picture = str(info.get("picture") or "").strip()
    avatar = picture[:1000] if picture.startswith("https://") else None
    account = ShopAccount(
        phone=phone, name=name, role="buyer", account_type="individual", avatar_url=avatar,
        password_hash="google$" + secrets.token_hex(24),
    )
    session.add(account)
    session.flush()
    key = account_key(account)
    profile_row(session, key)
    session.add(AccountDetails(
        account_key=key, email=email, residential_address="",
        profile_photo_url="", id_type="", id_hash=None,
    ))
    log_activity(session, key, "account_registered", key, "Google sign-in with phone number")
    session.commit()
    session.refresh(account)
    token = _start_session(session, account)
    return {"token": token, "account": account_dict(account, session), "created": True}


@router.get("/auth/me")
def me(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = current_account(request, session)
    return {"account": account_dict(account, session) if account else None}


@router.patch("/auth/me")
def update_me(payload: AccountPatch, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    if payload.name is not None and payload.name.strip():
        account.name = payload.name.strip()[:120]
    if payload.avatar_url is not None:
        account.avatar_url = clean_url(payload.avatar_url, "profile photo")
    if payload.bio is not None:
        account.bio = payload.bio.strip()[:400]
    if payload.account_type is not None:
        kind = clean_kind(payload.account_type, "")
        if not kind:
            raise HTTPException(status_code=422, detail="Choose individual, boutique or retailer.")
        account.account_type = kind
        account.role = "seller" if kind != "individual" else "buyer"
        profile_row(session, account_key(account)).kind = kind
    key = account_key(account)
    details = session.get(AccountDetails, key)
    if (payload.email is not None or payload.residential_address is not None or payload.avatar_url is not None) and details is None:
        details = AccountDetails(account_key=key)
        session.add(details)
    if details is not None:
        if payload.email is not None and payload.email.strip():
            email = clean_email(payload.email)
            other = session.scalar(select(AccountDetails).where(AccountDetails.email == email))
            if other is not None and other.account_key != key:
                raise HTTPException(status_code=409, detail="That email is used by another account.")
            details.email = email
        if payload.residential_address is not None and payload.residential_address.strip():
            details.residential_address = payload.residential_address.strip()[:300]
        if payload.avatar_url is not None:
            details.profile_photo_url = account.avatar_url or ""
    session.commit()
    return {"account": account_dict(account, session)}


@router.post("/auth/logout")
def logout(request: Request, session: Session = Depends(get_session)) -> dict[str, bool]:
    token = _bearer(request)
    if token:
        row = session.get(AccountSession, _token_hash(token))
        if row is not None:
            session.delete(row)
            session.commit()
    return {"ok": True}


@router.post("/auth/delete")
def delete_account(payload: DeletePayload, request: Request, session: Session = Depends(get_session)) -> dict[str, bool]:
    account = require_account(request, session)
    if not verify_password(payload.password, account.password_hash):
        raise HTTPException(status_code=401, detail="That password is not correct.")
    key = account_key(account)
    booking_rows = list(session.scalars(select(Booking).where((Booking.owner_key == key) | (Booking.renter_key == key))))
    booking_ids = [row.id for row in booking_rows]
    for payment in session.scalars(select(Payment).where(Payment.booking_id.in_(booking_ids or [None]))):
        session.delete(payment)
    for review in session.scalars(select(Review).where((Review.author_key == key) | (Review.subject_key == key))):
        session.delete(review)
    for row in booking_rows:
        session.delete(row)
    for model, field in ((WishlistItem, WishlistItem.owner_key), (FeedDecision, FeedDecision.owner_key),
                         (Follow, Follow.follower_key), (Follow, Follow.owner_key)):
        for row in session.scalars(select(model).where(field == key)):
            session.delete(row)
    conversations = list(session.scalars(select(Conversation).where((Conversation.owner_key == key) | (Conversation.renter_key == key))))
    for conv in conversations:
        for msg in session.scalars(select(Message).where(Message.conversation_id == conv.id)):
            session.delete(msg)
        session.delete(conv)
    for listing in session.scalars(select(Listing).where(Listing.owner_key == key)):
        for model in (WishlistItem, FeedDecision):
            for row in session.scalars(select(model).where(model.listing_id == listing.id)):
                session.delete(row)
        session.delete(listing)
    for model in (Verification, OwnerProfile, AccountDetails):
        row = session.get(model, key)
        if row is not None:
            session.delete(row)
    for model, field in ((Notification, Notification.account_key), (RentalQueueEntry, RentalQueueEntry.renter_key),
                         (AccountStanding, AccountStanding.account_key)):
        for row in session.scalars(select(model).where(field == key)):
            session.delete(row)
    for row in session.scalars(select(RentalInterest).where(RentalInterest.owner_key == key)):
        session.delete(row)
    for row in session.scalars(select(AccountSession).where(AccountSession.account_id == account.id)):
        session.delete(row)
    session.delete(account)
    session.commit()
    return {"ok": True}


@router.get("/auth/registration-options")
def registration_options() -> dict[str, Any]:
    return {"id_types": [{"value": key, "label": label} for key, label in ID_TYPES.items()]}


@router.get("/profile")
def get_profile(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    return {"account": account_dict(account, session)}


@router.put("/profile")
def put_profile(payload: ProfilePayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    row = profile_row(session, account_key(account))
    if payload.kind is not None:
        kind = clean_kind(payload.kind, "")
        if not kind:
            raise HTTPException(status_code=422, detail="Choose individual, boutique or retailer.")
        row.kind = kind
        account.account_type = kind
        account.role = "seller" if kind != "individual" else "buyer"
    row.city = payload.city.strip()[:80]
    row.suburb = payload.suburb.strip()[:80]
    row.whatsapp = payload.whatsapp.strip()[:40]
    if payload.bio is not None:
        account.bio = payload.bio.strip()[:400]
        row.bio = account.bio
    if payload.interests is not None:
        tags = clean_interests(payload.interests)
        key = account_key(account)
        for existing in list(session.scalars(select(RentalInterest).where(RentalInterest.owner_key == key))):
            session.delete(existing)
        session.flush()
        for tag in tags:
            session.add(RentalInterest(owner_key=key, tag=tag))
    session.commit()
    return {"account": account_dict(account, session)}


@router.get("/owners/{key}")
def owner_page(key: str, session: Session = Depends(get_session)) -> dict[str, Any]:
    listing_rows = list(session.scalars(
        select(Listing).where(Listing.owner_key == key, Listing.is_active.is_(True)).order_by(Listing.created_at.desc())
    ).all())
    if session.get(OwnerProfile, key) is None and not listing_rows and key_to_uuid(key) is None:
        raise HTTPException(status_code=404, detail="Owner not found.")
    return {
        "owner": owner_public(session, key),
        "listings": [{
            "id": str(row.id), "title": row.title, "price_per_day": float(row.price_per_day),
            "category": row.category, "size": row.size, "colour": row.colour,
            "city": row.city, "suburb": row.suburb, "photos": row.photos or [],
            "deposit_amount": float(row.deposit_amount),
        } for row in listing_rows],
        "reviews": [{
            "id": str(r.id), "rating": r.rating, "comment": r.comment, "author_name": r.author_name,
            "created_at": r.created_at.isoformat() if r.created_at else "",
        } for r in session.scalars(select(Review).where(Review.subject_key == key).order_by(Review.created_at.desc())).all()],
    }
