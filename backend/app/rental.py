"""Clothing listings, discovery, the "Your Rotation" feed, natural-language search and AI helpers."""
from __future__ import annotations

import re
from datetime import date, timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .accounts import MAX_PHOTOS, account_key, clean_url, current_account, owner_public, require_account
from .ai_providers import ai_is_configured, complete_text
from .database import get_session
from .duplicates import (
    build_fingerprint, duplicate_message, find_duplicate, flag_blocked_listing,
    mark_fingerprint_deleted, save_fingerprint,
)
from .models import AccountStanding, Booking, FeedDecision, Follow, Listing, Review, ShopAccount, WishlistItem

router = APIRouter(prefix="/api", tags=["rental"])

CATEGORIES = ["Dresses", "Suits", "Casual wear", "Traditional wear", "Shoes", "Bags", "Accessories"]
SIZES = ["XS", "S", "M", "L", "XL", "XXL", "One size", "Custom"]
COLOURS = ["Black", "White", "Red", "Blue", "Green", "Yellow", "Pink", "Purple", "Brown", "Beige", "Gold", "Silver", "Multi"]
CITIES = ["Harare", "Bulawayo", "Mutare", "Gweru", "Masvingo", "Kwekwe", "Kadoma", "Chinhoyi", "Victoria Falls", "Other"]
CONDITIONS = ["New with tags", "Like new", "Good", "Fair"]
DELIVERIES = {"collection": "Collection in person", "postal": "Courier delivery", "both": "Collection or courier"}
PAYMENT_METHODS = {"ecocash": "EcoCash", "onemoney": "OneMoney", "innbucks": "InnBucks", "bank": "Bank transfer"}
MIN_DAYS = 1
ACTIVE_BOOKING_STATUSES = ("requested", "approved", "paid", "dispatched", "received", "return_pending")


class ListingPayload(BaseModel):
    title: str = Field(min_length=3, max_length=140)
    description: str = Field(default="", max_length=2000)
    category: str = Field(default="Dresses", max_length=40)
    size: str = Field(default="", max_length=30)
    colour: str = Field(default="", max_length=40)
    brand: str = Field(default="", max_length=80)
    condition: str = Field(default="Good", max_length=30)
    listing_type: str = Field(default="rent", max_length=10)
    price_per_day: float = Field(gt=0, le=100000)
    deposit_amount: float = Field(default=0, ge=0, le=100000)
    retail_value: float = Field(default=0, ge=0, le=100000)
    city: str = Field(default="Harare", max_length=80)
    suburb: str = Field(default="", max_length=80)
    delivery: str = Field(default="collection", max_length=20)
    photos: list[str] = Field(default_factory=list, max_length=MAX_PHOTOS)
    is_active: bool = True


class DescribePayload(BaseModel):
    title: str = Field(default="", max_length=140)
    category: str = Field(default="", max_length=40)
    colour: str = Field(default="", max_length=40)
    brand: str = Field(default="", max_length=80)
    size: str = Field(default="", max_length=30)
    condition: str = Field(default="", max_length=30)
    notes: str = Field(default="", max_length=300)


class OutfitPayload(BaseModel):
    occasion: str = Field(min_length=2, max_length=80)
    budget: float | None = Field(default=None, ge=0, le=100000)
    size: str = Field(default="", max_length=30)


class SearchPayload(BaseModel):
    q: str = Field(min_length=2, max_length=300)


def listing_dict(session: Session, row: Listing, viewer_key: str | None = None) -> dict[str, Any]:
    owner = owner_public(session, row.owner_key)
    wished = False
    followed = False
    if viewer_key:
        wished = session.scalar(select(WishlistItem).where(
            WishlistItem.owner_key == viewer_key, WishlistItem.listing_id == row.id)) is not None
        followed = session.scalar(select(Follow).where(
            Follow.follower_key == viewer_key, Follow.owner_key == row.owner_key)) is not None or viewer_key == row.owner_key
    return {
        "id": str(row.id),
        "title": row.title,
        "description": row.description,
        "category": row.category,
        "size": row.size,
        "colour": row.colour,
        "brand": row.brand,
        "condition": row.condition,
        "listing_type": getattr(row, "listing_type", "rent") or "rent",
        "price_per_day": float(row.price_per_day),
        "deposit_amount": float(row.deposit_amount),
        "retail_value": float(row.retail_value),
        "city": row.city,
        "suburb": row.suburb,
        "delivery": row.delivery,
        "photos": row.photos or [],
        "is_active": row.is_active,
        "featured": row.featured,
        "owner": owner,
        "is_owner": bool(viewer_key and viewer_key == row.owner_key),
        "wishlisted": wished,
        "following": followed,
        "created_at": row.created_at.isoformat() if row.created_at else "",
    }


def busy_listing_ids(session: Session, start: date, end: date) -> set:
    rows = session.scalars(select(Booking).where(
        Booking.status.in_(ACTIVE_BOOKING_STATUSES),
        Booking.start_date < end,
        Booking.end_date > start,
    )).all()
    return {row.listing_id for row in rows}


def query_listings(session: Session, params: dict[str, Any]) -> list[Listing]:
    stmt = select(Listing).where(Listing.is_active.is_(True))
    q = (params.get("q") or "").strip()
    if q:
        pattern = f"%{q}%"
        stmt = stmt.where(or_(
            Listing.title.ilike(pattern), Listing.description.ilike(pattern), Listing.brand.ilike(pattern),
            Listing.colour.ilike(pattern), Listing.category.ilike(pattern), Listing.city.ilike(pattern),
            Listing.suburb.ilike(pattern), Listing.size.ilike(pattern),
        ))
    for field in ("category", "size", "colour", "city", "owner"):
        value = (params.get(field) or "").strip()
        if value:
            column = Listing.owner_key if field == "owner" else getattr(Listing, field)
            if field == "size":
                stmt = stmt.where(column.ilike(value))
            elif field == "suburb":
                stmt = stmt.where(column.ilike(f"%{value}%"))
            else:
                stmt = stmt.where(column == value)
    suburb = (params.get("suburb") or "").strip()
    if suburb:
        stmt = stmt.where(Listing.suburb.ilike(f"%{suburb}%"))
    if params.get("min_price") is not None:
        stmt = stmt.where(Listing.price_per_day >= float(params["min_price"]))
    if params.get("max_price") is not None:
        stmt = stmt.where(Listing.price_per_day <= float(params["max_price"]))
    if params.get("featured"):
        stmt = stmt.where(Listing.featured.is_(True))
    if params.get("type"):
        stmt = stmt.where(Listing.listing_type == str(params["type"]).strip())
    start, end = params.get("available_from"), params.get("available_to")
    if start and end:
        stmt = stmt.where(Listing.id.notin_(busy_listing_ids(session, start, end)))
    sort = params.get("sort") or "newest"
    if sort == "price_low":
        stmt = stmt.order_by(Listing.price_per_day.asc())
    elif sort == "price_high":
        stmt = stmt.order_by(Listing.price_per_day.desc())
    elif sort == "featured":
        stmt = stmt.order_by(Listing.featured.desc(), Listing.created_at.desc())
    else:
        stmt = stmt.order_by(Listing.created_at.desc())
    limit = int(params.get("limit") or 40)
    offset = int(params.get("offset") or 0)
    return list(session.scalars(stmt.offset(offset).limit(min(limit, 100))).all())


def _clean_photos(photos: list[str]) -> list[str]:
    cleaned: list[str] = []
    for url in photos[:MAX_PHOTOS]:
        value = clean_url(url, "clothing photo")
        if value:
            cleaned.append(value)
    return cleaned


def _apply_payload(row: Listing, payload: ListingPayload) -> None:
    if payload.category not in CATEGORIES:
        raise HTTPException(status_code=422, detail="Choose a clothing category from the list.")
    if payload.listing_type not in ("rent", "sale"):
        raise HTTPException(status_code=422, detail="Choose rent or sale.")
    if payload.delivery not in DELIVERIES:
        raise HTTPException(status_code=422, detail="Choose collection, courier or both.")
    photos = _clean_photos(payload.photos)
    if not photos:
        raise HTTPException(status_code=422, detail="Add at least one photo of the item.")
    row.title = payload.title.strip()
    row.description = payload.description.strip()
    row.category = payload.category
    row.size = payload.size.strip()
    row.colour = payload.colour.strip()
    row.brand = payload.brand.strip()
    row.condition = payload.condition.strip() or "Good"
    row.listing_type = payload.listing_type
    row.price_per_day = round(payload.price_per_day, 2)
    row.deposit_amount = 0.0 if payload.listing_type == "sale" else round(payload.deposit_amount, 2)
    row.retail_value = round(payload.retail_value, 2)
    row.city = payload.city.strip() or "Harare"
    row.suburb = payload.suburb.strip()
    row.delivery = payload.delivery
    row.photos = photos
    row.is_active = payload.is_active


@router.get("/meta")
def meta() -> dict[str, Any]:
    return {
        "categories": CATEGORIES, "sizes": SIZES, "colours": COLOURS, "cities": CITIES,
        "conditions": CONDITIONS,
        "deliveries": [{"value": key, "label": label} for key, label in DELIVERIES.items()],
        "listing_types": [{"value": "rent", "label": "For rent"}, {"value": "sale", "label": "For sale"}],
        "payment_methods": [{"value": key, "label": label} for key, label in PAYMENT_METHODS.items()],
        "min_days": MIN_DAYS, "max_photos": MAX_PHOTOS,
        "ecocash_number": __import__("os").getenv("ECOCASH_NUMBER", "").strip(),
        "cash_name": __import__("os").getenv("PAYMENT_ACCOUNT_NAME", "ZimShop AI").strip() or "ZimShop AI",
    }


@router.get("/listings")
def list_listings(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = current_account(request, session)
    viewer = account_key(account) if account else None
    raw = dict(request.query_params)
    params: dict[str, Any] = {key: value for key, value in raw.items() if value not in ("", None)}
    for key in ("min_price", "max_price"):
        if key in params:
            try:
                params[key] = float(params[key])
            except ValueError:
                params.pop(key)
    for key in ("available_from", "available_to"):
        if key in params:
            try:
                params[key] = date.fromisoformat(params[key][:10])
            except ValueError:
                params.pop(key, None)
    if params.get("available_from") and not params.get("available_to"):
        params["available_to"] = params["available_from"]
    rows = query_listings(session, params)
    return {"listings": [listing_dict(session, row, viewer) for row in rows], "count": len(rows)}


@router.get("/listings/feed")
def listings_feed(request: Request, session: Session = Depends(get_session), limit: int = 20) -> dict[str, Any]:
    """Discovery deck for "Your Rotation". Liked swipes push similar items up."""
    account = current_account(request, session)
    viewer = account_key(account) if account else None
    rows = list(session.scalars(
        select(Listing).where(Listing.is_active.is_(True)).order_by(Listing.created_at.desc()).limit(200)
    ).all())
    if viewer:
        rows = [row for row in rows if row.owner_key != viewer]
        decisions = list(session.scalars(select(FeedDecision).where(FeedDecision.owner_key == viewer)).all())
        swiped = {row.listing_id for row in decisions}
        fresh = [row for row in rows if row.id not in swiped]
        if fresh:
            rows = fresh
        likes = [row for row in decisions if row.liked]
        if likes:
            liked_rows = {row.id: row for row in session.scalars(
                select(Listing).where(Listing.id.in_([row.listing_id for row in likes]))
            ).all()}
            weights: dict[str, int] = {}
            for source in liked_rows.values():
                for token in (f"cat:{source.category}", f"col:{source.colour}", f"brand:{source.brand}",
                              f"city:{source.city}", f"owner:{source.owner_key}"):
                    weights[token] = weights.get(token, 0) + 1
            followed = {row.owner_key for row in session.scalars(
                select(Follow).where(Follow.follower_key == viewer)).all()}

            def score(row: Listing) -> float:
                value = weights.get(f"cat:{row.category}", 0) * 2 + weights.get(f"col:{source.colour}", 0)
                value += weights.get(f"brand:{row.brand}", 0) * 2 + weights.get(f"city:{row.city}", 0)
                value += weights.get(f"owner:{row.owner_key}", 0) + (3 if row.owner_key in followed else 0)
                return value + (1.5 if row.featured else 0)

            rows.sort(key=score, reverse=True)
    else:
        rows = [row for row in rows if row.featured] + [row for row in rows if not row.featured]
    rows = rows[:max(1, min(limit, 40))]
    return {"listings": [listing_dict(session, row, viewer) for row in rows], "signed_in": bool(viewer)}


@router.get("/wishlist")
def get_wishlist(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    rows = list(session.scalars(select(Listing).join(WishlistItem, WishlistItem.listing_id == Listing.id).where(
        WishlistItem.owner_key == key).order_by(WishlistItem.created_at.desc())).all())
    return {"listings": [listing_dict(session, row, key) for row in rows]}


@router.get("/following")
def get_following(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = require_account(request, session)
    key = account_key(account)
    rows = list(session.scalars(select(Follow).where(Follow.follower_key == key).order_by(Follow.created_at.desc())).all())
    return {"owners": [owner_public(session, row.owner_key) for row in rows]}


@router.get("/listings/{listing_id}")
def get_listing(listing_id: str, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    row = _get_listing(session, listing_id)
    account = current_account(request, session)
    viewer = account_key(account) if account else None
    data = listing_dict(session, row, viewer)
    reviews = list(session.scalars(select(Review).where(Review.listing_id == row.id).order_by(Review.created_at.desc())).all())
    data["listing_reviews"] = [{
        "id": str(r.id), "rating": r.rating, "comment": r.comment, "author_name": r.author_name,
        "created_at": r.created_at.isoformat() if r.created_at else "",
    } for r in reviews]
    return {"listing": data}


def _get_listing(session: Session, listing_id: str) -> Listing:
    from uuid import UUID

    try:
        uid = UUID(listing_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Listing not found.")
    row = session.get(Listing, uid)
    if row is None:
        raise HTTPException(status_code=404, detail="Listing not found.")
    return row


@router.post("/listings", status_code=status.HTTP_201_CREATED)
def create_listing(payload: ListingPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    from .safety import log_activity, require_not_restricted

    account = require_account(request, session)
    key = account_key(account)
    require_not_restricted(session, key)
    row = Listing(owner_key=key)
    _apply_payload(row, payload)
    # AI duplicate check runs over every stored product fingerprint before anything is published.
    candidate = build_fingerprint(
        row.title, row.description, row.category, row.brand, row.colour, row.size, row.condition, row.photos or [],
    )
    match = find_duplicate(session, candidate)
    if match is not None:
        flag_blocked_listing(session, key, payload.model_dump(), match)
        log_activity(session, key, "duplicate_blocked", str(match.get("listing_id") or ""), f"{row.title} ~ {match.get('title')}")
        session.commit()
        raise HTTPException(status_code=409, detail=duplicate_message(match))
    session.add(row)
    session.flush()
    save_fingerprint(session, row, candidate)
    log_activity(session, key, "listing_created", str(row.id), row.title)
    session.commit()
    session.refresh(row)
    return {"listing": listing_dict(session, row, key)}


@router.patch("/listings/{listing_id}")
def update_listing(listing_id: str, payload: ListingPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    from .safety import require_not_restricted

    account = require_account(request, session)
    key = account_key(account)
    require_not_restricted(session, key)
    row = _get_listing(session, listing_id)
    if row.owner_key != key:
        raise HTTPException(status_code=403, detail="That listing belongs to another owner.")
    _apply_payload(row, payload)
    candidate = build_fingerprint(
        row.title, row.description, row.category, row.brand, row.colour, row.size, row.condition, row.photos or [],
    )
    match = find_duplicate(session, candidate, exclude_listing_id=row.id)
    if match is not None:
        flag_blocked_listing(session, key, payload.model_dump(), match)
        session.commit()
        raise HTTPException(status_code=409, detail=duplicate_message(match))
    save_fingerprint(session, row, candidate)
    session.commit()
    return {"listing": listing_dict(session, row, key)}


@router.delete("/listings/{listing_id}")
def delete_listing(listing_id: str, request: Request, session: Session = Depends(get_session)) -> dict[str, bool]:
    account = require_account(request, session)
    row = _get_listing(session, listing_id)
    if row.owner_key != account_key(account):
        raise HTTPException(status_code=403, detail="That listing belongs to another owner.")
    active = session.scalar(select(Booking).where(
        Booking.listing_id == row.id, Booking.status.in_(ACTIVE_BOOKING_STATUSES))) is not None
    if active:
        raise HTTPException(status_code=409, detail="This item has an active booking. Finish or cancel it first, or hide the listing instead.")
    for model in (WishlistItem, FeedDecision):
        for item in session.scalars(select(model).where(model.listing_id == row.id)):
            session.delete(item)
    # Keep the product fingerprint so deleting and re-uploading the same item stays blocked.
    mark_fingerprint_deleted(session, row.id)
    session.delete(row)
    session.commit()
    return {"ok": True}


@router.post("/listings/{listing_id}/wishlist")
def toggle_wishlist(listing_id: str, request: Request, session: Session = Depends(get_session)) -> dict[str, bool]:
    account = require_account(request, session)
    key = account_key(account)
    row = _get_listing(listing_id)
    existing = session.scalar(select(WishlistItem).where(
        WishlistItem.owner_key == key, WishlistItem.listing_id == row.id))
    if existing is None:
        session.add(WishlistItem(owner_key=key, listing_id=row.id))
        wished = True
    else:
        session.delete(existing)
        wished = False
    session.commit()
    return {"wishlisted": wished}


@router.post("/listings/{listing_id}/swipe")
def swipe(listing_id: str, payload: dict[str, bool], request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    """Like (save) or pass on an item in the discovery deck."""
    account = require_account(request, session)
    key = account_key(account)
    row = _get_listing(listing_id)
    liked = bool(payload.get("liked"))
    if row.owner_key == key:
        raise HTTPException(status_code=422, detail="That is your own item.")
    existing = session.scalar(select(FeedDecision).where(FeedDecision.owner_key == key, FeedDecision.listing_id == row.id))
    if existing is None:
        session.add(FeedDecision(owner_key=key, listing_id=row.id, liked=liked))
    else:
        existing.liked = liked
    wished = session.scalar(select(WishlistItem).where(WishlistItem.owner_key == key, WishlistItem.listing_id == row.id))
    if liked and wished is None:
        session.add(WishlistItem(owner_key=key, listing_id=row.id))
    elif not liked and wished is not None:
        session.delete(wished)
    session.commit()
    return {"ok": True, "liked": liked}


@router.post("/owners/{key}/follow")
def toggle_follow(key: str, request: Request, session: Session = Depends(get_session)) -> dict[str, bool]:
    account = require_account(request, session)
    me = account_key(account)
    if me == key:
        raise HTTPException(status_code=422, detail="You cannot follow yourself.")
    existing = session.scalar(select(Follow).where(Follow.follower_key == me, Follow.owner_key == key))
    if existing is None:
        session.add(Follow(follower_key=me, owner_key=key))
        following = True
    else:
        session.delete(existing)
        following = False
    session.commit()
    return {"following": following}


@router.get("/studio/listings")
def studio_listings(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    """Every listing of the signed-in owner, including hidden ones."""
    account = require_account(request, session)
    key = account_key(account)
    rows = list(session.scalars(
        select(Listing).where(Listing.owner_key == key).order_by(Listing.created_at.desc())
    ).all())
    return {"listings": [listing_dict(session, row, key) for row in rows]}


@router.get("/studio/summary")
def studio_summary(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    """Real numbers for the owner's Studio: listings, requests and verified earnings."""
    account = require_account(request, session)
    key = account_key(account)
    listings = list(session.scalars(select(Listing).where(Listing.owner_key == key)).all())
    bookings = list(session.scalars(select(Booking).where(Booking.owner_key == key)).all())
    paid_rental = 0.0
    deposits_held = 0.0
    from .models import Payment

    for booking in bookings:
        for payment in session.scalars(select(Payment).where(Payment.booking_id == booking.id)).all():
            if payment.kind == "rental" and payment.status == "verified":
                paid_rental += float(payment.amount)
            if payment.kind == "deposit" and payment.status == "verified":
                deposits_held += float(payment.amount)
            if payment.kind == "deposit" and payment.status == "refunded":
                paid_rental += 0.0
    return {
        "listings_total": len(listings),
        "listings_active": len([row for row in listings if row.is_active]),
        "requests_waiting": len([row for row in bookings if row.status == "requested"]),
        "active_rentals": len([row for row in bookings if row.status in ("approved", "paid", "dispatched", "received", "return_pending")]),
        "completed": len([row for row in bookings if row.status == "completed"]),
        "earned_verified": round(paid_rental, 2),
        "deposits_held": round(deposits_held, 2),
    }


def _heuristic_search(text: str) -> tuple[dict[str, Any], str]:
    """Understand simple rental searches without an AI model."""
    low = " " + text.casefold() + " "
    filters: dict[str, Any] = {}
    notes: list[str] = []
    category_words = {
        "Dresses": ["dress", "gown", "frock"],
        "Suits": ["suit", "blazer", "tuxedo", "waistcoat"],
        "Casual wear": ["jeans", "t-shirt", "tshirt", "trouser", "shirt", "hoodie", "jacket", "casual"],
        "Traditional wear": ["traditional", "kitenge", "ankara", "shweshwe", "doek", "heritage"],
        "Shoes": ["shoe", "shoes", "sneaker", "heels", "boots", "sandal", "loafer"],
        "Bags": ["bag", "bags", "handbag", "clutch", "tote", "purse"],
        "Accessories": ["accessor", "jewel", "necklace", "watch", "earring", "hat", "scarf", "belt"],
    }
    for category, words in category_words.items():
        if any(re.search(rf"\b{re.escape(word)}", low) for word in words):
            filters["category"] = category
            notes.append(f"category {category}")
            break
    for colour in COLOURS:
        if colour != "Multi" and re.search(rf"\b{colour.casefold()}\b", low):
            filters["colour"] = colour
            notes.append(f"colour {colour}")
            break
    for city in CITIES:
        if city != "Other" and city.casefold() in low:
            filters["city"] = city
            notes.append(f"in {city}")
            break
    place = re.search(r"\bin\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)", text)
    if place and "city" not in filters:
        suburb = place.group(1).strip()
        if suburb.casefold() not in {"the", "a", "stock"}:
            filters["suburb"] = suburb
            notes.append(f"around {suburb}")
    budget = re.search(r"(?:under|below|less than|max(?:imum)?|up to|for below)\s*\$?\s*(\d+(?:\.\d+)?)", low)
    if budget:
        filters["max_price"] = float(budget.group(1))
        notes.append(f"up to ${budget.group(1)} a day")
    size = re.search(r"\bsize\s+(xxs|xs|s|m|l|xl|xxl|\d{1,2}|one size)\b", low)
    if size:
        value = size.group(1).upper() if not size.group(1).isdigit() else size.group(1)
        if value == "ONE SIZE":
            value = "One size"
        filters["size"] = value
        notes.append(f"size {value}")
    if "this weekend" in low or "weekend" in low:
        today = date.today()
        days_ahead = (5 - today.weekday()) % 7
        saturday = today + timedelta(days=days_ahead or 7)
        filters["available_from"] = saturday
        filters["available_to"] = saturday + timedelta(days=2)
        notes.append(f"available {saturday.strftime('%a %d %b')} to {(saturday + timedelta(days=2)).strftime('%a %d %b')}")
    elif "today" in low:
        filters["available_from"] = date.today()
        filters["available_to"] = date.today() + timedelta(days=3)
        notes.append("available from today")
    brand = re.search(r"\b(?:nike|adidas|zara|h&m|gucci|levi'?s?|prada|dior|chanel|louis vuitton|burberry|sungbo|michael kors)\b", low)
    if brand:
        filters["brand"] = brand.group(0).title()
        notes.append(f"brand {filters['brand']}")
    structured = any(key in filters for key in ("category", "colour", "city", "suburb", "max_price", "size", "brand"))
    if not structured:
        remaining = re.sub(r"\b(please|show me|find me|find|i want|i need|looking for|rent|renting|a|an|the|for|me|under|below|up to|in|this|weekend|today)\b", " ", low)
        remaining = re.sub(r"\$?\d+(?:\.\d+)?", " ", remaining)
        keywords = " ".join(word for word in re.findall(r"[a-z]{3,}", remaining) if word not in {c.casefold() for c in COLOURS} | {c.casefold() for c in CITIES})
        if keywords.strip():
            filters["q"] = keywords.strip()
            notes.append(f"words \"{keywords.strip()}\"")
    summary = "Search: " + ", ".join(notes) if notes else "Showing all available items"
    return filters, summary


@router.post("/ai/search")
def ai_search(payload: SearchPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    """Natural-language search."""
    account = current_account(request, session)
    viewer = account_key(account) if account else None
    filters, summary = _heuristic_search(payload.q)
    rows = query_listings(session, {**filters, "limit": 24})
    if not rows and "category" in filters:
        rows = query_listings(session, {k: v for k, v in filters.items() if k != "category"} | {"limit": 24})
        summary += " (also showing other categories)"
    return {
        "query": payload.q, "interpretation": summary,
        "filters": {key: (value.isoformat() if isinstance(value, date) else value) for key, value in filters.items()},
        "listings": [listing_dict(session, row, viewer) for row in rows],
        "count": len(rows),
    }


@router.post("/ai/describe")
def ai_describe(payload: DescribePayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    """Draft a listing description."""
    require_account(request, session)
    bits = [f"{payload.colour} {payload.brand} {payload.category or 'clothing item'}".strip()]
    if payload.size:
        bits.append(f"size {payload.size}")
    if payload.condition:
        bits.append(f"condition: {payload.condition}")
    title = payload.title or "this piece"
    template = (
        f"{title} in {bits[0]}" + (f", {', '.join(bits[1:])}" if bits else "") + ". "
        "A great pick for weddings, graduations, church, interviews and parties. "
        "Rent it for 1 day or more, collect or get it delivered, and return it when you are done. "
        "A refundable deposit keeps the item safe and comes back after a good return."
    )
    text = None
    if ai_is_configured():
        prompt = (
            "Write one short, warm listing description (50 to 80 words) for a Zimbabwean clothing rental app. "
            "Use simple English, no emojis, no made-up facts. End with a line about 1-day minimum rental and refundable deposit.\n"
            f"Item: {title}; category: {payload.category}; colour: {payload.colour}; brand: {payload.brand}; "
            f"size: {payload.size}; condition: {payload.condition}; owner notes: {payload.notes}"
        )
        text = complete_text("You write clear clothing rental listing descriptions. Never invent details.", prompt, 220)
    return {"description": text or template, "used_ai": bool(text)}


@router.post("/ai/outfit")
def ai_outfit(payload: OutfitPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    """Suggest an outfit for an occasion using only real listings."""
    account = current_account(request, session)
    viewer = account_key(account) if account else None
    filters: dict[str, Any] = {"limit": 30}
    if payload.size:
        filters["size"] = payload.size
    if payload.budget:
        filters["max_price"] = payload.budget
    rows = query_listings(session, filters)
    occasion = payload.occasion.casefold()
    wanted = ["Dresses", "Suits", "Traditional wear"] if any(word in occasion for word in ("wedding", "graduation", "church", "party", "gala", "birthday")) else []
    if any(word in occasion for word in ("interview", "work", "office", "meeting")):
        wanted = ["Suits", "Casual wear", "Shoes", "Bags"]
    if wanted:
        preferred = [row for row in rows if row.category in wanted]
        if preferred:
            rows = preferred + [row for row in rows if row.category not in wanted]
    picked = rows[:6]
    listings = [listing_dict(session, row, viewer) for row in picked]
    if not listings:
        return {"reply": "I could not find real listings that fit that yet. Try a higher budget, another size or search Browse.", "listings": []}
    lines = [f"- {item['title']} (${item['price_per_day']:.0f} a day, {item['category']}, size {item['size'] or 'n/a'}) from {item['owner']['name']} in {item['city']}" for item in listings]
    advice = (
        f"Theme idea for {payload.occasion}: pick one main piece, then add shoes or accessories from the same colour family. "
        "Keep one bold item and let the rest stay simple."
    )
    reply = advice + "\n\nReal items on ZimShop AI right now:\n" + "\n".join(lines)
    return {"reply": reply, "listings": listings}
