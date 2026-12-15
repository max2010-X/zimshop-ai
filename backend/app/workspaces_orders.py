"""Orders (WhatsApp enquiries) for the workspace. Split from workspaces.py."""
from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .accounts import owner_key, require_account
from .database import get_session
from .models import ShopOrder, ShopOrderEvent, ShopProduct, ShopProfile
from .phone import whatsapp_url
from .trust import record_review
from .workspaces import ENQUIRY_STATUSES, LEGACY_STATUSES, MERCHANT_MOVES, BUYER_MOVES, SITE_URL, OrderPayload, StatusPayload, _shop_for, enquiry_message, order_dict

router = APIRouter(prefix="/api", tags=["workspace-orders"])
ORDER_STATUSES = set(ENQUIRY_STATUSES)

@router.get("/orders")
def list_orders(
    request: Request,
    role: str = "seller",
    session: Session = Depends(get_session),
) -> list[dict[str, Any]]:
    client = owner_key(request, session)
    column = ShopOrder.seller_client_id if role == "seller" else ShopOrder.buyer_client_id
    orders = list(session.scalars(
        select(ShopOrder).where(column == client).order_by(ShopOrder.created_at.desc())
    ))
    if not orders:
        return []
    events = list(session.scalars(
        select(ShopOrderEvent)
        .where(ShopOrderEvent.order_id.in_([order.id for order in orders]))
        .order_by(ShopOrderEvent.created_at.asc())
    ))
    grouped: dict[Any, list[ShopOrderEvent]] = {}
    for event in events:
        grouped.setdefault(event.order_id, []).append(event)
    return [order_dict(order, grouped.get(order.id, [])) for order in orders]


@router.post("/orders", status_code=status.HTTP_201_CREATED)
def create_order(payload: OrderPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    """Start a WhatsApp enquiry for a real product.

    The price, name, photo and merchant phone come from the database, never from
    the browser. Opening WhatsApp is only an enquiry: the status stays
    `enquiry_sent` until the merchant answers.
    """
    require_account(request, session)
    buyer = owner_key(request, session)
    if payload.product_id is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Choose a product to order.")
    product = session.get(ShopProduct, payload.product_id)
    if product is None or product.status != "live":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This product is no longer available.")

    seller = product.client_id
    profile = _shop_for(session, seller)
    price = round(float(product.price or 0), 2)
    quantity = payload.quantity
    photos = [str(item) for item in (product.photos or [])]
    order = ShopOrder(
        seller_client_id=seller,
        buyer_client_id=buyer,
        product_id=product.id,
        product_name=product.name,
        product_image=photos[0] if photos else None,
        price=price,
        quantity=quantity,
        variant=payload.variant.strip(),
        total=round(price * quantity, 2),
        payment="WhatsApp",
        status="enquiry_sent",
        buyer_name=payload.buyer_name.strip(),
        buyer_phone=payload.buyer_phone.strip(),
        buyer_town=payload.buyer_town.strip() or product.town,
        shop_name=profile.shop_name,
        seller_phone=profile.phone,
        merchant_phone=profile.phone,
        product_link=f"{SITE_URL}/product/{product.id}?ref={seller}",
    )
    order.enquiry_message = enquiry_message(order)
    session.add(order)
    session.flush()
    session.add(ShopOrderEvent(
        order_id=order.id, status="enquiry_sent", actor="buyer",
        note="Buyer started a WhatsApp enquiry.",
    ))
    product.orders = (product.orders or 0) + 1
    session.commit()
    session.refresh(order)
    return order_dict(order)


@router.patch("/orders/{order_id}/status")
def update_order_status(
    order_id: UUID,
    payload: StatusPayload,
    request: Request,
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    client = owner_key(request, session)
    order = session.scalar(select(ShopOrder).where(
        ShopOrder.id == order_id,
        or_(ShopOrder.seller_client_id == client, ShopOrder.buyer_client_id == client),
    ))
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    if payload.status not in ORDER_STATUSES:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unknown order status.")

    is_seller = order.seller_client_id == client
    current = LEGACY_STATUSES.get(order.status, order.status)
    allowed = MERCHANT_MOVES if is_seller else BUYER_MOVES
    if payload.status not in allowed.get(current, set()):
        if is_seller and current == payload.status:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="The order is already in that state.")
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"This order cannot move from {current.replace('_', ' ')} to {payload.status.replace('_', ' ')}.",
        )

    order.status = payload.status
    if payload.rating is not None and (is_seller is False) and payload.status == "completed":
        record_review(session, order, payload.rating, payload.note)
    session.add(ShopOrderEvent(
        order_id=order.id,
        status=payload.status,
        actor="seller" if is_seller else "buyer",
        note=payload.note.strip(),
    ))
    session.commit()
    session.refresh(order)
    events = list(session.scalars(
        select(ShopOrderEvent).where(ShopOrderEvent.order_id == order.id).order_by(ShopOrderEvent.created_at.asc())
    ))
    return order_dict(order, events)
