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
    AccountSession, SavedProduct, ShopAccount, ShopOrder, ShopProduct, ShopProfile,
)

router = APIRouter(prefix="/api", tags=["accounts"])

SESSION_DAYS = 60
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


class LoginPayload(BaseModel):
    phone: str = Field(min_length=9, max_length=40)
    password: str = Field(min_length=1, max_length=128)


class SavedPayload(BaseModel):
    product_id: UUID
    alert_price: float | None = Field(default=None, ge=0)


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
    raw = request.headers.get("x-zimshop-client") or request.query_params.get("client") or "guest"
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
    return {
        "key": account_key(account),
        "name": account.name,
        "phone": account.phone,
        "role": account.role,
        "account_type": account.account_type or "business",
    }


def _clean_type(value: str | None) -> str | None:
    kind = (value or "").strip().casefold()
    return kind if kind in ACCOUNT_TYPES else None


def _role_for(kind: str) -> str:
    return "seller" if kind == "business" else "buyer"


@router.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    phone = normalize_phone(payload.phone)
    if len(phone) < 9:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Type a full phone number, like 0771 234 567.")
    if session.scalar(select(ShopAccount).where(ShopAccount.phone == phone)) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="That phone already has an account. Log in instead.")
    role = payload.role.strip().casefold() if payload.role.strip().casefold() in ROLES else "seller"
    kind = _clean_type(payload.account_type) or ("creator" if role == "buyer" else "business")
    account = ShopAccount(
        phone=phone,
        name=payload.name.strip() or "ZimShop user",
        role=_role_for(kind),
        account_type=kind,
        password_hash=hash_password(payload.password),
    )
    session.add(account)
    session.commit()
    session.refresh(account)
    _claim_browser(session, browser_key(request), account_key(account), account.role)
    token, key = _start_session(session, account)
    return {"token": token, "account": {**account_dict(account), "key": key}}


@router.post("/auth/login")
def login(payload: LoginPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    phone = normalize_phone(payload.phone)
    account = session.scalar(select(ShopAccount).where(ShopAccount.phone == phone))
    if account is None or not verify_password(payload.password, account.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="That phone and password do not match.")
    _claim_browser(session, browser_key(request), account_key(account), account.role)
    token, key = _start_session(session, account)
    return {"token": token, "account": {**account_dict(account), "key": key}}


@router.get("/auth/me")
def me(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = current_account(request, session)
    return {"account": account_dict(account) if account else None}


@router.patch("/auth/me")
def update_me(payload: AccountPatch, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    """Rename the account or switch between a business account and a creator account."""
    account = current_account(request, session)
    if account is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sign in first.")
    if payload.name is not None and payload.name.strip():
        account.name = payload.name.strip()
    if payload.account_type is not None:
        kind = _clean_type(payload.account_type)
        if kind is None:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Choose a business account or a creator account.")
        account.account_type = kind
        account.role = _role_for(kind)
    session.commit()
    return {"account": account_dict(account)}


@router.post("/auth/logout")
def logout(request: Request, session: Session = Depends(get_session)) -> dict[str, bool]:
    token = _bearer(request)
    if token:
        row = session.get(AccountSession, _token_hash(token))
        if row is not None:
            session.delete(row)
            session.commit()
    return {"ok": True}


def _product_photo(product: ShopProduct) -> str | None:
    photos = [str(item) for item in (product.photos or [])]
    return photos[0] if photos else None


def saved_dict(item: SavedProduct, product: ShopProduct | None, shop_name: str) -> dict[str, Any]:
    price = round(float(product.price or 0), 2) if product else 0.0
    alert = item.alert_price
    dropped = bool(product and alert is not None and price <= alert)
    return {
        "id": str(item.id),
        "product_id": str(item.product_id),
        "name": product.name if product else "Product removed",
        "price": price,
        "photo": _product_photo(product) if product else None,
        "town": product.town if product else "",
        "shop_name": shop_name,
        "status": product.status if product else "gone",
        "product_link": f"/product/{item.product_id}" if product else "",
        "alert_price": alert,
        "price_dropped": dropped,
        "saved_at": item.created_at.isoformat() if item.created_at else None,
    }


@router.get("/saved")
def list_saved(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    owner = owner_key(request, session)
    items = list(session.scalars(
        select(SavedProduct).where(SavedProduct.owner_key == owner).order_by(SavedProduct.created_at.desc())
    ))
    products = {}
    for item in items:
        products[item.product_id] = session.get(ShopProduct, item.product_id)
    shops = {
        product.client_id: (session.get(ShopProfile, product.client_id).shop_name if session.get(ShopProfile, product.client_id) else "")
        for product in products.values() if product is not None
    }
    return {
        "saved": [
            saved_dict(item, products[item.product_id], shops.get(products[item.product_id].client_id, "") if products[item.product_id] else "")
            for item in items
        ]
    }


@router.post("/saved", status_code=status.HTTP_201_CREATED)
def save_product(payload: SavedPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    owner = owner_key(request, session)
    product = session.get(ShopProduct, payload.product_id)
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This product is no longer available.")
    item = session.scalar(select(SavedProduct).where(
        SavedProduct.owner_key == owner, SavedProduct.product_id == product.id,
    ))
    if item is None:
        item = SavedProduct(owner_key=owner, product_id=product.id, alert_price=payload.alert_price)
        session.add(item)
    else:
        item.alert_price = payload.alert_price
    session.commit()
    session.refresh(item)
    profile = session.get(ShopProfile, product.client_id)
    return saved_dict(item, product, profile.shop_name if profile else "")


@router.delete("/saved/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def unsave_product(product_id: UUID, request: Request, session: Session = Depends(get_session)) -> None:
    owner = owner_key(request, session)
    item = session.scalar(select(SavedProduct).where(
        SavedProduct.owner_key == owner, SavedProduct.product_id == product_id,
    ))
    if item is not None:
        session.delete(item)
        session.commit()
