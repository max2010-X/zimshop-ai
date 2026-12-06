from __future__ import annotations

import base64
import uuid
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import DateTime, ForeignKey, String, func, select
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, Session, mapped_column

from .database import Base, get_session
from .marketplace import _get_seller, router as marketplace_router
from .models import MarketplaceBusiness, MarketplaceProduct

router = APIRouter(tags=["product-links"])
VALID_SOURCES = {"tiktok", "facebook", "status", "whatsapp"}
PUBLIC_BASE_URL = "https://www.zimshopai.co.zw"


class ProductShareClick(Base):
    __tablename__ = "product_share_clicks"

    id: Mapped[uuid.UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    product_id: Mapped[uuid.UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("marketplace_products.id", ondelete="CASCADE"), nullable=False, index=True)
    seller_id: Mapped[uuid.UUID] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("marketplace_businesses.id", ondelete="CASCADE"), nullable=False, index=True)
    from_source: Mapped[str] = mapped_column(String(30), nullable=False, default="other")
    created_at: Mapped[Any] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)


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
    return f"{PUBLIC_BASE_URL}/alba-express/?p={compact_product_id(product_id)}&from={source}"


def handle_deep_link_product(product: dict[str, Any], seller_id: str, from_source: str) -> dict[str, Any]:
    greeting = (
        f"Hi! You came for {product['name']} - ${float(product['price']):g} from {product['seller_name']}. "
        "Want to order it? 1. Yes, order now 2. See details 3. Ask seller"
    )
    return {"product": product, "seller_id": seller_id, "from_source": from_source, "greeting": greeting}


@router.get("/api/products/{product_id}")
def get_product_link(
    product_id: str,
    ref: UUID | None = None,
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
    elif ref == seller.id:
        session.add(ProductShareClick(product_id=product.id, seller_id=seller.id, from_source=source))
        session.commit()

    data = {
        "id": str(product.id), "name": product.name, "description": product.description,
        "price": str(product.price), "currency": product.currency, "condition": product.condition,
        "image_url": product.image_url, "in_stock": product.in_stock,
        "seller_id": str(seller.id), "seller_name": seller.business_name,
        "seller_phone": seller.phone_number,
    }
    link_data = handle_deep_link_product(data, str(seller.id), source)
    return {**data, "greeting": link_data["greeting"], "from_source": source,
            "ref": str(ref) if ref else str(seller.id)}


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


# Importing this module from models registers these links before main includes marketplace_router.
marketplace_router.include_router(router)
