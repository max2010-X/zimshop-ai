from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .database import get_session
from .models import MarketplaceBusiness, MarketplaceProduct, ProductShareClick
from .marketplace import _get_seller, router as marketplace_router

router = APIRouter(tags=["product-links"])
VALID_SOURCES = {"tiktok", "facebook", "status", "whatsapp"}


def handle_deep_link_product(product: dict[str, Any], seller_id: str, from_source: str) -> dict[str, Any]:
    amount = float(product["price"])
    greeting = (
        f"Hi! You came for {product['name']} - ${amount:g} from {product['seller_name']}. "
        "Want to order it? 1. Yes, order now 2. See details 3. Ask seller"
    )
    return {"product": product, "seller_id": seller_id, "from_source": from_source, "greeting": greeting}


@router.get("/api/products/{product_id}")
def get_product_link(
    product_id: UUID,
    request: Request,
    ref: UUID | None = None,
    from_source: str | None = None,
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    product = session.scalar(select(MarketplaceProduct).where(MarketplaceProduct.id == product_id, MarketplaceProduct.active.is_(True)))
    if product is None:
        raise HTTPException(status_code=404, detail="Product listing not found.")
    seller = session.scalar(select(MarketplaceBusiness).where(MarketplaceBusiness.id == product.business_id, MarketplaceBusiness.active.is_(True)))
    if seller is None:
        raise HTTPException(status_code=404, detail="Seller is unavailable.")
    source = (from_source or request.query_params.get("from") or "direct").strip().casefold()
    if source not in VALID_SOURCES:
        source = "other"
    if ref == seller.id:
        session.add(ProductShareClick(product_id=product.id, seller_id=seller.id, from_source=source))
        session.commit()
    public_product = {
        "id": str(product.id), "name": product.name, "description": product.description,
        "price": str(product.price), "currency": product.currency, "condition": product.condition,
        "image_url": product.image_url, "in_stock": product.in_stock,
        "seller_id": str(seller.id), "seller_name": seller.business_name,
        "seller_phone": seller.phone_number,
    }
    link_data = handle_deep_link_product(public_product, str(seller.id), source)
    return {**link_data["product"], "greeting": link_data["greeting"], "from_source": source,
            "ref": str(ref) if ref else None}


@router.get("/api/v1/marketplace/seller/share-analytics")
def seller_share_analytics(request: Request, session: Session = Depends(get_session)) -> list[dict[str, Any]]:
    _, business = _get_seller(request, session)
    rows = session.execute(
        select(ProductShareClick.product_id, ProductShareClick.from_source, func.count(ProductShareClick.id).label("clicks"))
        .where(ProductShareClick.seller_id == business.id)
        .group_by(ProductShareClick.product_id, ProductShareClick.from_source)
    ).all()
    names = {str(product.id): product.name for product in session.scalars(select(MarketplaceProduct).where(MarketplaceProduct.business_id == business.id))}
    return [{"product_id": str(product_id), "product_name": names.get(str(product_id), "Product"), "from_source": source, "clicks": clicks}
            for product_id, source, clicks in rows]


# Return the share URL from the existing create-product API while keeping its product data/order flow intact.
@router.post("/api/v1/marketplace/seller/products")
def create_product_with_share_link(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    _, business = _get_seller(request, session)
    try:
        payload = request._json  # populated below from the request body
    except AttributeError:
        payload = None
    if payload is None:
        raise HTTPException(status_code=400, detail="Product payload is required.")
    product = MarketplaceProduct(business_id=business.id, **payload)
    session.add(product)
    session.commit()
    session.refresh(product)
    return {key: value for key, value in {
        "id": str(product.id), "business_id": str(product.business_id), "name": product.name,
        "description": product.description, "price": str(product.price), "currency": product.currency,
        "condition": product.condition, "image_url": product.image_url, "in_stock": product.in_stock,
        "active": product.active, "details_confirmed_at": product.details_confirmed_at,
        "created_at": product.created_at, "updated_at": product.updated_at,
        "share_link": f"https://www.zimshopai.co.zw/product/{product.id}?ref={business.id}&from=tiktok",
    }.items()}


# Keep the new public and analytics routes alongside the existing marketplace router.
marketplace_router.include_router(router)
# The create route must precede the existing POST handler at the same path.
for index, route in enumerate(marketplace_router.routes):
    if getattr(route, "path", None) == "/api/v1/marketplace/seller/products" and "POST" in getattr(route, "methods", set()):
        created = marketplace_router.routes.pop()
        marketplace_router.routes.insert(index, created)
        break

# Ensure this router is loaded before main.py includes marketplace_router.
