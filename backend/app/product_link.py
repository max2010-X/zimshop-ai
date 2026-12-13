from __future__ import annotations

import base64
import uuid
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import RedirectResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .database import get_session
from .marketplace import _get_seller
from urllib.parse import quote

from .models import MarketplaceBusiness, MarketplaceProduct, ProductShareClick, ShopProduct

router = APIRouter(tags=["product-links"])
VALID_SOURCES = {"tiktok", "facebook", "status", "whatsapp"}
PUBLIC_BASE_URL = "https://www.zimshopai.co.zw"


def compact_product_id(product_id: UUID | str) -> str:
    value = uuid.UUID(str(product_id))
    return base64.urlsafe_b64encode(value.bytes).decode("ascii").rstrip("=")


def parse_product_id(value: str) -> UUID:
    try:
        if len(value) == 22:
            padded = value + "=" * (-len(value) % 4)
            return UUID(bytes=base64.urlsafe_b64decode(padded.encode("ascii")))
        return UUID(value)
    except (ValueError, TypeError) as exc:
        raise HTTPException(status_code=404, detail="Product listing not found.") from exc


def make_product_share_link(product_id: UUID | str, source: str = "tiktok") -> str:
    return f"{PUBLIC_BASE_URL}/product/{product_id}?from={source}"


def handle_deep_link_product(product: dict[str, Any], seller_id: str, from_source: str) -> dict[str, Any]:
    greeting = (
        f"Hi! You came for {product['name']} - ${float(product['price']):g} from {product['seller_name']}. "
        "Want to order it? 1. Yes, order now 2. See details 3. Ask seller"
    )
    return {"product": product, "seller_id": seller_id, "from_source": from_source, "greeting": greeting}


@router.get("/api/products/{product_id}")
def get_product_link(
    product_id: str,
    ref: str | None = None,
    from_source: str | None = Query(default=None, alias="from"),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    parsed_id = parse_product_id(product_id)
    product = session.scalar(select(MarketplaceProduct).where(
        MarketplaceProduct.id == parsed_id, MarketplaceProduct.active.is_(True)
    ))
    if product is None:
        raise HTTPException(status_code=404, detail="Product listing not found.")
    seller = session.scalar(select(MarketplaceBusiness).where(
        MarketplaceBusiness.id == product.business_id, MarketplaceBusiness.active.is_(True)
    ))
    if seller is None:
        raise HTTPException(status_code=404, detail="Seller is unavailable.")

    source = (from_source or "direct").strip().casefold()
    if source not in VALID_SOURCES:
        source = "other"
    # The product determines its seller, so compact links need not carry the full seller UUID.
    if source in VALID_SOURCES:
        session.add(ProductShareClick(product_id=product.id, seller_id=seller.id, from_source=source))
        session.commit()
    elif ref and ref == str(seller.id):
        session.add(ProductShareClick(product_id=product.id, seller_id=seller.id, from_source=source))
        session.commit()

    data = {
        "id": str(product.id), "name": product.name, "description": product.description,
        "price": str(product.price), "currency": product.currency, "condition": product.condition,
        "image_url": product.image_url, "in_stock": product.in_stock,
        "seller_id": str(seller.id), "seller_name": seller.business_name,
        "seller_phone": seller.phone_number,
        "location": seller.location,
        "delivery_info": seller.delivery_areas if seller.delivery_available else "",
    }
    link_data = handle_deep_link_product(data, str(seller.id), source)
    return {**data, "share_link": make_product_share_link(product.id, source), "greeting": link_data["greeting"], "from_source": source,
            "ref": str(ref) if ref else str(seller.id)}


@router.get("/product/{product_id}")
def product_page(
    product_id: str,
    ref: str | None = None,
    from_source: str | None = Query(default=None, alias="from"),
    session: Session = Depends(get_session),
) -> RedirectResponse:
    """Short public product link: /product/{id}?ref={seller_id}.

    It records the click and sends the visitor to the live Alba Express page,
    which is where the product is actually shown and ordered.
    """
    try:
        data = get_product_link(product_id, ref=ref, from_source=from_source, session=session)
    except HTTPException as exc:
        if exc.status_code != 404:
            raise
        # A shop product made in the chat or a workspace has no marketplace row yet.
        shop_product = session.get(ShopProduct, parse_product_id(product_id))
        if shop_product is None or shop_product.status != "live":
            raise
        target = f"{PUBLIC_BASE_URL}/alba-express/?q={quote(shop_product.name)}&from=chat"
        return RedirectResponse(target, status_code=307)
    target = f"{PUBLIC_BASE_URL}/alba-express/?p={compact_product_id(data['id'])}&from={data['from_source']}"
    if data.get("seller_id"):
        target += f"&ref={data['seller_id']}"
    return RedirectResponse(target, status_code=307)


@router.get("/api/v1/marketplace/seller/share-analytics")
def seller_share_analytics(request: Request, session: Session = Depends(get_session)) -> list[dict[str, Any]]:
    _, business = _get_seller(request, session)
    rows = session.execute(
        select(ProductShareClick.product_id, ProductShareClick.from_source,
               func.count(ProductShareClick.id).label("clicks"))
        .where(ProductShareClick.seller_id == business.id)
        .group_by(ProductShareClick.product_id, ProductShareClick.from_source)
    ).all()
    names = {str(item.id): item.name for item in session.scalars(
        select(MarketplaceProduct).where(MarketplaceProduct.business_id == business.id)
    )}
    return [{"product_id": str(product_id), "product_name": names.get(str(product_id), "Product"),
             "from_source": source, "clicks": clicks}
            for product_id, source, clicks in rows]
