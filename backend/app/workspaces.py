"""Workspace API: My Shop, My Products and My Orders.

Every row below belongs to one owner key: the account when the seller is signed
in, else the browser id from the X-ZimShop-Client header. A buyer may stay a
guest. A merchant sees the same shop on any phone after login.
"""
from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .accounts import browser_key, owner_key, require_account
from .database import get_session
from .models import ShopOrder, ShopOrderEvent, ShopProduct, ShopProfile
from .phone import whatsapp_url
from .social import author_avatar, is_verified
from .trust import record_review, trust_score

router = APIRouter(prefix="/api", tags=["workspace"])
SITE_URL = "https://www.zimshopai.co.zw"
PRODUCT_STATUSES = {"live", "draft"}

# An enquiry only becomes an order when the merchant confirms it.
ENQUIRY_STATUSES = (
    "enquiry_sent",
    "awaiting_merchant",
    "confirmed",
    "preparing",
    "ready",
    "completed",
    "cancelled",
)
ORDER_STATUSES = set(ENQUIRY_STATUSES)
LEGACY_STATUSES = {"new": "enquiry_sent", "delivering": "ready", "delivered": "completed"}

# Who may move an enquiry to which status. A merchant never confirms for the buyer
# just because the buyer opened WhatsApp, and a buyer never confirms a booking.
MERCHANT_MOVES = {
    "enquiry_sent": {"awaiting_merchant", "confirmed", "cancelled"},
    "awaiting_merchant": {"confirmed", "cancelled"},
    "confirmed": {"preparing", "cancelled"},
    "preparing": {"ready", "cancelled"},
    "ready": {"completed", "cancelled"},
    "completed": set(),
    "cancelled": set(),
}
BUYER_MOVES = {
    "enquiry_sent": {"awaiting_merchant", "cancelled"},
    "awaiting_merchant": {"cancelled"},
    "ready": {"completed"},
}


class ShopPayload(BaseModel):
    shop_name: str = Field(default="My Shop", max_length=120)
    town: str = Field(default="", max_length=120)
    phone: str = Field(default="", max_length=40)
    logo_url: str | None = Field(default=None, max_length=1000)
    ecocash: str = Field(default="", max_length=40)
    delivery: str = Field(default="Pickup", max_length=40)
    hours: str = Field(default="", max_length=120)


class ProductPayload(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    category: str = Field(default="Other", max_length=60)
    price: float = Field(default=0, ge=0)
    compare_price: float | None = Field(default=None, ge=0)
    cost: float | None = Field(default=None, ge=0)
    stock: int = Field(default=0, ge=0)
    town: str = Field(default="", max_length=120)
    delivery: str = Field(default="Pickup", max_length=40)
    delivery_fee: float = Field(default=0, ge=0)
    description: str = Field(default="", max_length=4000)
    photos: list[str] = Field(default_factory=list, max_length=4)
    status: str = Field(default="live", max_length=10)


class ProductPatch(BaseModel):
    name: str | None = Field(default=None, max_length=160)
    category: str | None = Field(default=None, max_length=60)
    price: float | None = Field(default=None, ge=0)
    compare_price: float | None = Field(default=None, ge=0)
    cost: float | None = Field(default=None, ge=0)
    stock: int | None = Field(default=None, ge=0)
    town: str | None = Field(default=None, max_length=120)
    delivery: str | None = Field(default=None, max_length=40)
    delivery_fee: float | None = Field(default=None, ge=0)
    description: str | None = Field(default=None, max_length=4000)
    photos: list[str] | None = Field(default=None, max_length=4)
    status: str | None = Field(default=None, max_length=10)


class OrderPayload(BaseModel):
    product_id: UUID | None = None
    product_name: str = Field(default="", max_length=160)
    product_image: str | None = Field(default=None, max_length=1000)
    price: float = Field(default=0, ge=0)
    quantity: int = Field(default=1, ge=1, le=999)
    variant: str = Field(default="", max_length=60)
    payment: str = Field(default="WhatsApp", max_length=20)
    buyer_name: str = Field(default="", max_length=120)
    buyer_phone: str = Field(default="", max_length=40)
    buyer_town: str = Field(default="", max_length=120)
    shop_name: str = Field(default="", max_length=120)
    seller_phone: str = Field(default="", max_length=40)
    seller_client_id: str = Field(default="", max_length=64)


class StatusPayload(BaseModel):
    status: str = Field(max_length=30)
    rating: int | None = Field(default=None, ge=1, le=5)
    note: str = Field(default="", max_length=400)


class CopyPayload(BaseModel):
    product: str = Field(min_length=1, max_length=160)
    price: str = Field(default="", max_length=40)


class AdPayload(BaseModel):
    product: str = Field(min_length=1, max_length=160)
    platform: str = Field(default="TikTok", max_length=20)
    budget: str = Field(default="1", max_length=10)


class DescriptionPayload(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    price: str = Field(default="", max_length=40)
    town: str = Field(default="", max_length=120)
    category: str = Field(default="Other", max_length=60)


def client_of(request: Request) -> str:
    return browser_key(request)


def _iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


def shop_dict(
    profile: ShopProfile,
    trust: dict[str, Any] | None = None,
    verified: bool = False,
) -> dict[str, Any]:
    return {
        "shop_name": profile.shop_name,
        "town": profile.town,
        "phone": profile.phone,
        "logo_url": profile.logo_url,
        "rating": round(float(profile.rating or 0), 1),
        "sales": profile.sales,
        "ecocash": profile.ecocash,
        "delivery": profile.delivery,
        "hours": profile.hours,
        "trust": trust or {},
        "verified": verified,
    }


def product_dict(product: ShopProduct) -> dict[str, Any]:
    return {
        "id": str(product.id),
        "name": product.name,
        "category": product.category,
        "price": round(float(product.price or 0), 2),
        "compare_price": None if product.compare_price is None else round(float(product.compare_price), 2),
        "cost": None if product.cost is None else round(float(product.cost), 2),
        "stock": product.stock,
        "town": product.town,
        "delivery": product.delivery,
        "delivery_fee": round(float(product.delivery_fee or 0), 2),
        "description": product.description,
        "photos": [str(item) for item in (product.photos or [])],
        "status": product.status,
        "views": product.views,
        "orders": product.orders,
        "boosted": bool(product.boosted_until and product.boosted_until > datetime.now(timezone.utc)),
        "share_url": f"{SITE_URL}/product/{product.id}?ref={product.client_id}",
        "created_at": _iso(product.created_at),
    }


def enquiry_message(order: ShopOrder) -> str:
    """The WhatsApp text a buyer sends. It names the real product and price."""
    lines = [
        f"Hello {order.shop_name or 'seller'}, I want to order this item from ZimShop AI:",
        "",
        f"Product: {order.product_name or 'Product'}",
        f"Product ID: {order.product_id}",
    ]
    if order.variant:
        lines.append(f"Variant: {order.variant}")
    lines.append(f"Price: ${float(order.price or 0):.2f}")
    lines.append(f"Quantity: {order.quantity}")
    lines.append(f"Total: ${float(order.total or 0):.2f}")
    if order.product_link:
        lines.append(f"Link: {order.product_link}")
    lines.append("")
    lines.append(
        f"My name: {order.buyer_name or '-'}".rstrip()
    )
    lines.append(f"My town: {order.buyer_town or '-'}".rstrip())
    lines.append("Please confirm availability, final price and delivery. Thank you.")
    return "\n".join(lines)


def whatsapp_link(phone: str, text: str) -> str:
    return whatsapp_url(phone, text)


def order_dict(order: ShopOrder, events: list[ShopOrderEvent] | None = None) -> dict[str, Any]:
    status = LEGACY_STATUSES.get(order.status, order.status)
    message = order.enquiry_message or enquiry_message(order)
    return {
        "id": str(order.id),
        "product_id": str(order.product_id) if order.product_id else None,
        "product_name": order.product_name,
        "product_image": order.product_image,
        "price": round(float(order.price or 0), 2),
        "quantity": order.quantity,
        "variant": order.variant,
        "total": round(float(order.total or 0), 2),
        "payment": order.payment,
        "status": status,
        "product_link": order.product_link,
        "enquiry_message": message,
        "whatsapp_link": whatsapp_link(order.merchant_phone or order.seller_phone, message),
        "buyer_name": order.buyer_name,
        "buyer_phone": order.buyer_phone,
        "buyer_town": order.buyer_town,
        "shop_name": order.shop_name,
        "seller_phone": order.seller_phone,
        "rating": order.rating,
        "created_at": _iso(order.created_at),
        "history": [
            {"status": event.status, "actor": event.actor, "note": event.note, "at": _iso(event.created_at)}
            for event in (events or [])
        ],
    }


def _shop_for(session: Session, client: str) -> ShopProfile:
    profile = session.get(ShopProfile, client)
    if profile is None:
        profile = ShopProfile(client_id=client, shop_name="My Shop")
        session.add(profile)
        session.commit()
        session.refresh(profile)
    return profile


def _own_product(session: Session, client: str, product_id: UUID) -> ShopProduct:
    product = session.scalar(select(ShopProduct).where(
        ShopProduct.id == product_id, ShopProduct.client_id == client,
    ))
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")
    return product
