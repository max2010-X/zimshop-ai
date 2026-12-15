"""The public store: every live product from every business on ZimShop.

The store is read-only. A buyer opens a product and the order runs through the
same WhatsApp enquiry as the workspace (`POST /api/orders`), so an enquiry here
is never a sale and no payment goes through ZimShop.
"""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .database import get_session
from .models import ShopProduct, ShopProfile
from .social import author_avatar, is_verified

router = APIRouter(prefix="/api", tags=["store"])


@router.get("/store/products")
def store_products(
    q: str = "",
    category: str = "",
    limit: int = 60,
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    """Live products from all shops, with the shop name for the card."""
    stmt = select(ShopProduct).where(ShopProduct.status == "live", ShopProduct.stock > 0)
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
        stmt.order_by(ShopProduct.views.desc(), ShopProduct.created_at.desc()).limit(max(1, min(limit, 100)))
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
            "shop_name": profile.shop_name if profile else "ZimShop shop",
            "shop_avatar": (profile.logo_url if profile else None) or author_avatar(session, product.client_id),
            "verified": is_verified(session, product.client_id),
            "boosted": bool(product.boosted_until),
            "link": f"/product/{product.id}",
        })

    categories = sorted({product["category"] for product in products if product["category"]})
    return {"products": products, "categories": categories, "live": len(products)}
