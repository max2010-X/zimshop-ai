"""Shop and product listing endpoints. Split from workspaces.py."""
from __future__ import annotations
from typing import Any
from fastapi import APIRouter, Depends, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from .accounts import owner_key, require_account
from .database import get_session
from .models import ShopProduct
from .social import is_verified
from .trust import trust_score
from .workspaces import (PRODUCT_STATUSES, ProductPayload, ShopPayload, _own_product, _shop_for, client_of, product_dict, shop_dict)
router = APIRouter(prefix="/api", tags=["workspace-shop"])
@router.get("/shop")
def get_shop(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    profile = _shop_for(session, owner_key(request, session))
    return shop_dict(profile, trust_score(session, profile.client_id), is_verified(session, profile.client_id))


@router.put("/shop")
def update_shop(payload: ShopPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    profile = _shop_for(session, owner_key(request, session))
    for key, value in payload.model_dump().items():
        setattr(profile, key, value.strip() if isinstance(value, str) else value)
    session.commit()
    session.refresh(profile)
    return shop_dict(profile, trust_score(session, profile.client_id), is_verified(session, profile.client_id))


@router.get("/products")
def list_products(request: Request, session: Session = Depends(get_session)) -> list[dict[str, Any]]:
    client = owner_key(request, session)
    order_key = request.query_params.get("sort") or "new"
    products = list(session.scalars(
        select(ShopProduct).where(ShopProduct.client_id == client)
    ))
    if order_key == "price":
        products.sort(key=lambda item: float(item.price or 0))
    elif order_key == "stock":
        products.sort(key=lambda item: item.stock)
    elif order_key == "name":
        products.sort(key=lambda item: item.name.casefold())
    else:
        products.sort(key=lambda item: item.created_at, reverse=True)
    return [product_dict(item) for item in products]


@router.post("/products", status_code=status.HTTP_201_CREATED)
def create_product(payload: ProductPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    require_account(request, session)
    client = owner_key(request, session)
    profile = _shop_for(session, client)
    data = payload.model_dump()
    data["status"] = data["status"] if data["status"] in PRODUCT_STATUSES else "live"
    if not data["town"]:
        data["town"] = profile.town
    product = ShopProduct(client_id=client, **data)
    session.add(product)
    session.commit()
    session.refresh(product)
    return product_dict(product)


@router.post("/products/bulk", status_code=status.HTTP_201_CREATED)
def bulk_create_products(
    payload: list[ProductPayload],
    request: Request,
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    client = owner_key(request, session)
    _shop_for(session, client)
    created = 0
    for item in payload[:100]:
        data = item.model_dump()
        data["status"] = data["status"] if data["status"] in PRODUCT_STATUSES else "live"
        session.add(ShopProduct(client_id=client, **data))
        created += 1
    session.commit()
    return {"created": created}
