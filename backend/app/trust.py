"""Reviews and the merchant TrustScore.

A buyer may review one completed order, once. The score mixes the review
stars, completed sales, cancelled enquiries and how complete the shop profile
is. A new shop starts low and has to earn a high score: no fake five stars.
"""
from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .accounts import account_key, current_account, owner_key
from .database import get_session
from .models import ShopOrder, ShopProduct, ShopProfile, ShopReview

router = APIRouter(prefix="/api", tags=["trust"])


class ReviewPayload(BaseModel):
    order_id: UUID
    rating: int = Field(ge=1, le=5)
    comment: str = Field(default="", max_length=600)


def _stars(session: Session, seller_key: str) -> tuple[float, int]:
    values = list(session.scalars(select(ShopReview.rating).where(ShopReview.seller_client_id == seller_key)))
    if not values:
        return 0.0, 0
    return round(sum(values) / len(values), 1), len(values)


def trust_score(session: Session, seller_key: str) -> dict[str, Any]:
    profile = session.get(ShopProfile, seller_key)
    stars, count = _stars(session, seller_key)
    orders = list(session.scalars(select(ShopOrder).where(ShopOrder.seller_client_id == seller_key)))
    completed = sum(1 for order in orders if order.status == "completed")
    cancelled = sum(1 for order in orders if order.status == "cancelled")
    decided = completed + cancelled

    score = 30.0
    if count:
        score += (stars / 5) * 45
    score += min(15, completed * 3)
    if decided:
        score -= min(20, (cancelled / decided) * 40)
    if profile is not None:
        filled = sum(1 for value in (profile.phone, profile.town, profile.hours, profile.logo_url) if value)
        score += (filled / 4) * 10
    points = int(max(5, min(100, round(score))))
    label = "Trusted" if points >= 80 else "Good" if points >= 60 else "New" if points >= 40 else "Low"
    return {
        "score": points,
        "label": label,
        "stars": stars,
        "reviews": count,
        "completed": completed,
        "cancelled": cancelled,
    }


def refresh_profile_rating(session: Session, seller_key: str) -> None:
    profile = session.get(ShopProfile, seller_key)
    if profile is None:
        return
    stars, count = _stars(session, seller_key)
    if count:
        profile.rating = stars
    profile.sales = sum(
        1
        for order in session.scalars(select(ShopOrder).where(ShopOrder.seller_client_id == seller_key))
        if order.status == "completed"
    )


def record_review(session: Session, order: ShopOrder, rating: int, comment: str = "") -> None:
    """One review per order. A second rating replaces the first."""
    review = session.scalar(select(ShopReview).where(ShopReview.order_id == order.id))
    if review is None:
        session.add(ShopReview(
            order_id=order.id,
            seller_client_id=order.seller_client_id,
            buyer_key=order.buyer_client_id,
            rating=rating,
            comment=comment.strip(),
        ))
    else:
        review.rating = rating
        if comment.strip():
            review.comment = comment.strip()
    order.rating = rating
    refresh_profile_rating(session, order.seller_client_id)


def review_dict(review: ShopReview) -> dict[str, Any]:
    return {
        "rating": review.rating,
        "comment": review.comment,
        "buyer": "Buyer" if not review.buyer_key else "Buyer",
        "at": review.created_at.isoformat() if review.created_at else None,
        "product": "",
    }


def reviews_for(session: Session, seller_key: str, limit: int = 6) -> list[dict[str, Any]]:
    rows = list(session.scalars(
        select(ShopReview)
        .where(ShopReview.seller_client_id == seller_key)
        .order_by(ShopReview.created_at.desc())
        .limit(limit)
    ))
    result = []
    for review in rows:
        order = session.get(ShopOrder, review.order_id)
        item = review_dict(review)
        item["product"] = order.product_name if order else ""
        result.append(item)
    return result


@router.get("/shops/{seller_key}")
def public_shop(seller_key: str, session: Session = Depends(get_session)) -> dict[str, Any]:
    profile = session.get(ShopProfile, seller_key)
    if profile is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shop not found.")
    live = sum(
        1
        for product in session.scalars(select(ShopProduct).where(ShopProduct.client_id == seller_key))
        if product.status == "live"
    )
    return {
        "shop_name": profile.shop_name,
        "town": profile.town,
        "phone": profile.phone,
        "logo_url": profile.logo_url,
        "delivery": profile.delivery,
        "hours": profile.hours,
        "rating": round(float(profile.rating or 0), 1),
        "sales": profile.sales,
        "products": live,
        "trust": trust_score(session, seller_key),
    }


@router.get("/shops/{seller_key}/reviews")
def shop_reviews(seller_key: str, session: Session = Depends(get_session)) -> dict[str, Any]:
    return {"reviews": reviews_for(session, seller_key), "trust": trust_score(session, seller_key)}


@router.post("/reviews", status_code=status.HTTP_201_CREATED)
def create_review(
    payload: ReviewPayload,
    request: Request,
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    owner = owner_key(request, session)
    account = current_account(request, session)
    keys = {owner, account_key(account)} if account else {owner}
    order = session.get(ShopOrder, payload.order_id)
    if order is None or order.buyer_client_id not in keys:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    if order.status != "completed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You can review an order after it is completed.",
        )
    record_review(session, order, payload.rating, payload.comment)
    session.commit()
    return {"review": review_dict(session.scalar(select(ShopReview).where(ShopReview.order_id == order.id))), "trust": trust_score(session, order.seller_client_id)}  # type: ignore[arg-type]
