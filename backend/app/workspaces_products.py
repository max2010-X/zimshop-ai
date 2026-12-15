from __future__ import annotations
import re
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from .accounts import owner_key
from .database import get_session
from .models import ShopProduct
from .workspaces import PRODUCT_STATUSES, ProductPatch, _own_product, product_dict
router = APIRouter(prefix="/api", tags=["workspace-products"])
@router.patch("/products/{product_id}")
def update_product(
    product_id: UUID,
    payload: ProductPatch,
    request: Request,
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    product = _own_product(session, owner_key(request, session), product_id)
    values = payload.model_dump(exclude_unset=True)
    if "status" in values and values["status"] not in PRODUCT_STATUSES:
        values.pop("status")
    for key, value in values.items():
        setattr(product, key, value)
    session.commit()
    session.refresh(product)
    return product_dict(product)


@router.delete("/products/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_product(product_id: UUID, request: Request, session: Session = Depends(get_session)) -> None:
    session.delete(_own_product(session, owner_key(request, session), product_id))
    session.commit()


@router.post("/products/{product_id}/duplicate", status_code=status.HTTP_201_CREATED)
def duplicate_product(product_id: UUID, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    source = _own_product(session, owner_key(request, session), product_id)
    copy = ShopProduct(
        client_id=source.client_id,
        name=f"{source.name} (copy)"[:160],
        category=source.category,
        price=source.price,
        compare_price=source.compare_price,
        cost=source.cost,
        stock=source.stock,
        town=source.town,
        delivery=source.delivery,
        delivery_fee=source.delivery_fee,
        description=source.description,
        photos=list(source.photos or []),
        status="draft",
    )
    session.add(copy)
    session.commit()
    session.refresh(copy)
    return product_dict(copy)


@router.post("/products/{product_id}/boost")
def boost_product(product_id: UUID, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    product = _own_product(session, owner_key(request, session), product_id)
    product.boosted_until = datetime.now(timezone.utc) + timedelta(days=3)
    session.commit()
    session.refresh(product)
    return product_dict(product)


@router.get("/search")
def search_products(
    request: Request,
    q: str = "",
    town: str = "",
    session: Session = Depends(get_session),
) -> list[dict[str, Any]]:
    words = [word for word in re.findall(r"[a-z0-9]+", q.casefold()) if len(word) > 1][:8]
    products = list(session.scalars(
        select(ShopProduct).where(ShopProduct.status == "live").limit(400)
    ))
    place = town.strip().casefold()

    def matches(item: ShopProduct) -> bool:
        haystack = f" {item.name} {item.category} {item.description} ".casefold()
        if words and not any(word in haystack for word in words):
            return False
        if place and place not in f" {item.town} ".casefold():
            return False
        return True

    found = [item for item in products if matches(item)]
    found.sort(key=lambda item: (not bool(item.boosted_until), item.stock <= 0, -float(item.price or 0)))
    return [product_dict(item) for item in found[:24]]
