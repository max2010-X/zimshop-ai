"""ZimShop AI accounts, sign-in, owner profiles and public owner pages.

A person signs up with a phone number and a password. The same account can rent
clothes and lend clothes. The browser keeps the sign-in token.
"""
from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import get_session
from .models import (
    AccountSession, Booking, Conversation, FeedDecision, Follow, Listing, Message, OwnerProfile,
    Payment, RentalInterest, Review, ShopAccount, Verification, WishlistItem,
)

router = APIRouter(prefix="/api", tags=["accounts"])

SESSION_DAYS = 365
ACCOUNT_TYPES = {"individual", "boutique", "retailer"}
KIND_LABELS = {"individual": "Individual lender", "boutique": "Boutique", "retailer": "Retailer"}
MAX_PHOTOS = 4


class RegisterPayload(BaseModel):
    phone: str = Field(min_length=9, max_length=40)
    password: str = Field(min_length=6, max_length=128)
    name: str = Field(min_length=1, max_length=120)
    account_type: str = Field(default="individual", max_length=20)


class LoginPayload(BaseModel):
    phone: str = Field(min_length=9, max_length=40)
    password: str = Field(min_length=1, max_length=128)


class AccountPatch(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    account_type: str | None = Field(default=None, max_length=20)
    avatar_url: str | None = Field(default=None, max_length=1000)
    bio: str | None = Field(default=None, max_length=400)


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


def account_dict(account: ShopAccount, session: Session | None = None) -> dict[str, Any]:
    data: dict[str, Any] = {
        "key": account_key(account),
        "name": account.name,
        "phone": account.phone,
        "account_type": clean_kind(account.account_type),
        "avatar_url": account.avatar_url,
        "bio": account.bio or "",
    }
    if session is not None:
        data["profile"] = profile_dict(session, account)
    return data


@router.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterPayload, session: Session = Depends(get_session)) -> dict[str, Any]:
    phone = normalize_phone(payload.phone)
    if len(phone) < 9:
        raise HTTPException(status_code=422, detail="Type a full phone number, like 0771 234 567.")
    if session.scalar(select(ShopAccount).where(ShopAccount.phone == phone)) is not None:
        raise HTTPException(status_code=409, detail="That phone already has an account. Log in instead.")
    kind = clean_kind(payload.account_type)
    account = ShopAccount(
        phone=phone,
        name=payload.name.strip() or "ZimShop user",
        role="seller" if kind != "individual" else "buyer",
        account_type=kind,
        password_hash=hash_password(payload.password),
    )
    session.add(account)
    session.commit()
    session.refresh(account)
    profile_row(session, account_key(account)).kind = kind
    session.commit()
    token = _start_session(session, account)
    return {"token": token, "account": account_dict(account, session)}


@router.post("/auth/login")
def login(payload: LoginPayload, session: Session = Depends(get_session)) -> dict[str, Any]:
    phone = normalize_phone(payload.phone)
    account = session.scalar(select(ShopAccount).where(ShopAccount.phone == phone))
    if account is None or not verify_password(payload.password, account.password_hash):
        raise HTTPException(status_code=401, detail="That phone and password do not match.")
    token = _start_session(session, account)
    return {"token": token, "account": account_dict(account, session)}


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
    for model in (Verification, OwnerProfile):
        row = session.get(model, key)
        if row is not None:
            session.delete(row)
    for row in session.scalars(select(RentalInterest).where(RentalInterest.owner_key == key)):
        session.delete(row)
    for row in session.scalars(select(AccountSession).where(AccountSession.account_id == account.id)):
        session.delete(row)
    session.delete(account)
    session.commit()
    return {"ok": True}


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
