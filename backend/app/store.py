"""The public store: every live product from every business on ZimShop.

The store is read-only. A buyer opens a product and the order runs through the
same WhatsApp enquiry as the workspace (`POST /api/orders`), so an enquiry here
is never a sale and no payment goes through ZimShop.
"""
from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import case, or_, select
from sqlalchemy.orm import Session

from .database import get_session
from .models import ShopAccount, ShopProduct, ShopProfile
from .phone import whatsapp_url
from .shop_common import enquiry_text
from .social import author_avatar, author_name, is_verified

router = APIRouter(prefix="/api", tags=["store"])


@router.get("/store/products")
def store_products(
    q: str = "",
    category: str = "",
    limit: int = 60,
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    """Live products from all shops, with the shop name for the card."""
    # Show every live listing, even when stock is 0, so new shops show all their products.
    stmt = select(ShopProduct).where(ShopProduct.status == "live")
    needle = q.strip()
    if needle:
        like = f"%{needle}%"
        stmt = stmt.where(or_(
            ShopProduct.name.ilike(like),
            ShopProduct.category.ilike(like),
            ShopProduct.town.ilike(like),
            ShopProduct.description.ilike(like),
        ))
    wanted = category.strip()
    if wanted and wanted.casefold() not in {"all", "for you", "foryou"}:
        stmt = stmt.where(ShopProduct.category == wanted)

    rows = list(session.scalars(
        stmt.order_by(
            case((ShopProduct.stock > 0, 0), else_=1).asc(),
            ShopProduct.views.desc(),
            ShopProduct.created_at.desc(),
        ).limit(max(1, min(limit, 100)))
    ))
    products: list[dict[str, Any]] = []
    for product in rows:
        profile = session.get(ShopProfile, product.client_id)
        photos = [str(item) for item in (product.photos or []) if item]
        products.append({
            "id": str(product.id),
            "name": product.name,
            "price": round(float(product.price or 0), 2),
            "compare_price": round(float(product.compare_price), 2) if product.compare_price else None,
            "photo": photos[0] if photos else None,
            "town": product.town,
            "category": product.category,
            "stock": product.stock,
            "shop_id": product.client_id,
            "shop_name": profile.shop_name if profile else "ZimShop shop",
            "shop_avatar": (profile.logo_url if profile else None) or author_avatar(session, product.client_id),
            "verified": is_verified(session, product.client_id),
            "boosted": bool(product.boosted_until),
            "link": f"/product/{product.id}",
        })

    categories = sorted({product["category"] for product in products if product["category"]})
    return {"products": products, "categories": categories, "live": len(products)}


def _business_account(session: Session, client_id: str) -> ShopAccount | None:
    if not client_id.startswith("acct-"):
        return None
    try:
        return session.get(ShopAccount, UUID(hex=client_id[5:]))
    except (ValueError, TypeError):
        return None


@router.get("/business/{client_id}")
def business_page(client_id: str, session: Session = Depends(get_session)) -> dict[str, Any]:
    """One public business page: shop profile and every live product."""
    profile = session.get(ShopProfile, client_id)
    account = _business_account(session, client_id)
    if profile is None and account is None:
        raise HTTPException(status_code=404, detail="That business was not found.")

    resolved_name, _, _ = author_name(session, client_id)
    shop_name = (profile.shop_name if profile else "") or resolved_name
    town = (profile.town if profile else "") or ""
    phone = (profile.phone if profile else "") or (account.phone if account else "")
    avatar = (profile.logo_url if profile else None) or author_avatar(session, client_id)
    verified = is_verified(session, client_id)

    rows = list(session.scalars(
        select(ShopProduct)
        .where(ShopProduct.client_id == client_id, ShopProduct.status == "live")
        .order_by(ShopProduct.created_at.desc())
        .limit(100)
    ))
    products: list[dict[str, Any]] = []
    for product in rows:
        photos = [str(item) for item in (product.photos or []) if item]
        total = round(float(product.price or 0), 2)
        link = f"/#/business/{client_id}?product={product.id}"
        message = enquiry_text(
            name=product.name, product_id=str(product.id), price=f"${total:.2f}", link=link,
        )
        products.append({
            "id": str(product.id),
            "name": product.name,
            "price": total,
            "compare_price": round(float(product.compare_price), 2) if product.compare_price else None,
            "photo": photos[0] if photos else None,
            "town": product.town or town,
            "category": product.category,
            "stock": product.stock,
            "description": product.description or "",
            "link": link,
            "place_url": whatsapp_url(phone, message),
        })

    chat_message = f"Hello {shop_name}, I found your business on ZimShop AI and I want to ask about your products."
    return {
        "id": client_id,
        "shop_name": shop_name,
        "owner_name": resolved_name if resolved_name != "ZimShop user" else shop_name,
        "avatar_url": avatar,
        "verified": verified,
        "town": town,
        "phone": phone,
        "delivery": (profile.delivery if profile else "") or "Pickup",
        "hours": (profile.hours if profile else "") or "",
        "rating": round(float(profile.rating or 5), 1) if profile else 5.0,
        "sales": int(profile.sales or 0) if profile else 0,
        "chat_url": whatsapp_url(phone, chat_message),
        "products": products,
    }
