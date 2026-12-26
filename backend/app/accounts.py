"""Accounts, saved products and price alerts.

A seller signs up with a phone number and a password. After that the shop,
the products and the orders belong to the account, not to one browser, so the
merchant can log in on another phone. A buyer can make an account too, to keep
saved products and price alerts. A guest still works: the browser id is used
until someone signs in.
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
    AccountInvite, AccountSession, ShopAccount, ShopOrder, ShopProduct, ShopProfile,
)

router = APIRouter(prefix="/api", tags=["accounts"])

SESSION_DAYS = 365  # one sign-in stays for a year, like other apps
ROLES = {"seller", "buyer"}
# A business account sells products in My Shop. A creator account posts reels and
# videos. One phone holds one account, and the account can switch type at any time.
ACCOUNT_TYPES = {"business", "creator"}
PROFILE_FIELDS = ("shop_name", "town", "phone", "logo_url", "rating", "sales", "ecocash", "delivery", "hours")


class RegisterPayload(BaseModel):
    phone: str = Field(min_length=9, max_length=40)
    password: str = Field(min_length=6, max_length=128)
    name: str = Field(default="", max_length=120)
    role: str = Field(default="seller", max_length=10)
    account_type: str = Field(default="", max_length=20)


class AccountPatch(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    account_type: str | None = Field(default=None, max_length=20)
    avatar_url: str | None = Field(default=None, max_length=1000)
    bio: str | None = Field(default=None, max_length=160)


class LoginPayload(BaseModel):
    phone: str = Field(min_length=9, max_length=40)
    password: str = Field(min_length=1, max_length=128)



def normalize_phone(phone: str) -> str:
    """0771 234 567 and +263 771 234 567 become the same account."""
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


def browser_key(request: Request) -> str:
    # The old header name stays accepted so open tabs keep working after the rename.
    raw = (
        request.headers.get("x-kaenzw-client")
        or request.headers.get("x-zimshop-client")
        or request.query_params.get("client")
        or "guest"
    )
    cleaned = re.sub(r"[^A-Za-z0-9_-]", "", raw)[:64]
    return cleaned or "guest"


def account_key(account: ShopAccount) -> str:
    return f"acct-{account.id.hex}"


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


def owner_key(request: Request, session: Session) -> str:
    """The key that owns the data: the account when signed in, else the browser."""
    account = current_account(request, session)
    return account_key(account) if account else browser_key(request)


def require_account(request: Request, session: Session) -> ShopAccount:
    """Actions need a signed-in account: like, comment, post, order, save."""
    account = current_account(request, session)
    if account is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sign in first. Tap Profile, then Sign in.")
    return account


def _start_session(session: Session, account: ShopAccount) -> tuple[str, str]:
    token = secrets.token_urlsafe(32)
    session.add(AccountSession(
        token_hash=_token_hash(token),
        account_id=account.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=SESSION_DAYS),
    ))
    account.last_login_at = datetime.now(timezone.utc)
    session.commit()
    return token, account_key(account)


def _claim_browser(session: Session, guest: str, key: str, role: str) -> None:
    """Move the shop and orders made in this browser onto the new account."""
    if not guest or guest == "guest" or guest == key:
        return
    if session.get(ShopProfile, key) is not None:
        return
    profile = session.get(ShopProfile, guest)
    if profile is not None:
        values = {field: getattr(profile, field) for field in PROFILE_FIELDS}
        session.delete(profile)
        session.flush()
        session.add(ShopProfile(client_id=key, **values))
    for product in session.scalars(select(ShopProduct).where(ShopProduct.client_id == guest)):
        product.client_id = key
    for order in session.scalars(select(ShopOrder).where(ShopOrder.seller_client_id == guest)):
        order.seller_client_id = key
    if role == "buyer":
        for order in session.scalars(select(ShopOrder).where(ShopOrder.buyer_client_id == guest)):
            order.buyer_client_id = key
    session.commit()


def account_dict(account: ShopAccount) -> dict[str, Any]:
    sent = int(getattr(account, "invites_sent", 0) or 0)
    return {
        "key": account_key(account),
        "name": account.name,
        "phone": account.phone,
        "role": account.role,
        "account_type": account.account_type or "business",
        "avatar_url": getattr(account, "avatar_url", None),
        "bio": getattr(account, "bio", "") or "",
        "invites_sent": sent,
        "invites_needed": max(0, 3 - sent),
        "invites_done": sent >= 3,
    }


def _clean_type(value: str | None) -> str | None:
    kind = (value or "").strip().casefold()
    return kind if kind in ACCOUNT_TYPES else None


def _role_for(kind: str) -> str:
    return "seller" if kind == "business" else "buyer"
