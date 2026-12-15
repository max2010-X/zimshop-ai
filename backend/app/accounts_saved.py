"""Saved products for a signed-in or guest owner."""
from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .accounts import account_dict, owner_key, require_account, normalize_phone
from .database import get_session
from .models import AccountInvite, SavedProduct, ShopProduct, ShopProfile

router = APIRouter(prefix="/api", tags=["saved"])


class InvitePayload(BaseModel):
    friend_phone: str = Field(default="", max_length=40)


class SavedPayload(BaseModel):
    product_id: UUID
    alert_price: float | None = Field(default=None, ge=0)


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
    require_account(request, session)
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

@router.post("/auth/invite")
def record_invite(payload: InvitePayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    """Count one friend the user sent the invite link to on WhatsApp."""
    account = require_account(request, session)
    seen = {row.friend_phone for row in session.scalars(
        select(AccountInvite).where(AccountInvite.account_id == account.id))}
    phone = normalize_phone(payload.friend_phone) if payload.friend_phone.strip() else ""
    if phone and len(phone) >= 9 and phone not in seen:
        session.add(AccountInvite(account_id=account.id, friend_phone=phone))
        account.invites_sent = int(account.invites_sent or 0) + 1
    elif not phone:
        # No number typed: still count the tap, capped at 3 by the client flow.
        account.invites_sent = int(account.invites_sent or 0) + 1
        session.add(AccountInvite(account_id=account.id, friend_phone=""))
    session.commit()
    return {"account": account_dict(account)}


