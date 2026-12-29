from __future__ import annotations

import json
import uuid
from datetime import date, datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from .auth import get_current_user
from .db import get_db
from .models import User
from .models_rental import Listing, Owner, RentalRequest, Conversation, Message, Review
from .schemas import ListingCreate, ListingUpdate, ListingOut, OwnerOut, MetaOut
from .config import settings

router = APIRouter()


def _listing_to_dict(listing: Listing) -> dict:
    owner = listing.owner
    return {
        "id": listing.id,
        "title": listing.title,
        "description": listing.description,
        "category": listing.category,
        "size": listing.size,
        "colour": listing.colour,
        "brand": listing.brand,
        "condition": listing.condition,
        "listing_type": getattr(listing, "listing_type", "rent") or "rent",
        "price_per_day": listing.price_per_day,
        "deposit_amount": listing.deposit_amount,
        "retail_value": listing.retail_value,
        "city": listing.city,
        "suburb": listing.suburb,
        "delivery": listing.delivery,
        "photos": [p for p in (listing.photos or "").split(",") if p],
        "is_active": listing.is_active,
        "featured": listing.featured,
        "owner": {
            "key": owner.key,
            "name": owner.name,
            "kind": owner.kind,
            "kind_label": _kind_label(owner.kind),
            "city": owner.city,
            "avatar_url": owner.avatar_url,
            "verified": owner.verified,
            "rating": owner.rating,
            "reviews": owner.reviews,
            "whatsapp": owner.whatsapp,
        },
        "wishlisted": False,
        "following": False,
        "is_owner": False,
        "listing_reviews": [],
    }


def _kind_label(kind: str) -> str:
    return {"individual": "Individual lender", "boutique": "Boutique", "retailer": "Retailer"}.get(kind, "Lender")


@router.get("/api/meta")
def meta(db: Session = Depends(get_db)):
    return {
        "categories": ["Dresses", "Tops", "Bottoms", "Outerwear", "Shoes", "Bags", "Accessories", "Traditional", "Bridal", "Other"],
        "sizes": ["XS", "S", "M", "L", "XL", "XXL", "34", "36", "38", "40", "42", "One size"],
        "colours": ["Black", "White", "Red", "Blue", "Green", "Yellow", "Pink", "Purple", "Brown", "Grey", "Gold", "Silver", "Multicolour"],
        "conditions": ["New with tags", "Like new", "Good", "Fair"],
        "cities": ["Harare", "Bulawayo", "Mutare", "Gweru", "Masvingo", "Chitungwiza", "Victoria Falls", "Kwekwe"],
        "deliveries": [
            {"value": "collection", "label": "Collection in person"},
            {"value": "postal", "label": "Courier delivery"},
            {"value": "both", "label": "Collection or courier"},
        ],
        "max_photos": 4,
        "whatsapp_number": settings.whatsapp_number,
    }


@router.get("/api/listings")
def list_listings(
    category: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
    limit: int = Query(24, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query = db.query(Listing).filter(Listing.is_active == True)
    if category:
        query = query.filter(Listing.category == category)
    if q:
        like = f"%{q}%"
        query = query.filter((Listing.title.ilike(like)) | (Listing.description.ilike(like)))
    rows = query.order_by(Listing.created_at.desc()).limit(limit).all()
    return {"listings": [_listing_to_dict(r) for r in rows]}


@router.get("/api/listings/{listing_id}")
def get_listing(listing_id: str, db: Session = Depends(get_db)):
    listing = db.query(Listing).filter(Listing.id == listing_id).first()
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    data = _listing_to_dict(listing)
    # attach reviews
    reviews = db.query(Review).filter(Review.listing_id == listing_id).all()
    data["listing_reviews"] = [{"id": r.id, "rating": r.rating, "comment": r.comment, "author_name": r.author_name} for r in reviews]
    return {"listing": data}


@router.post("/api/listings")
def create_listing(payload: ListingCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    owner = db.query(Owner).filter(Owner.user_id == user.id).first()
    if not owner:
        owner = Owner(key=f"owner-{user.id}", name=user.name, kind=user.account_type or "individual", city=payload.city, whatsapp=user.phone, user_id=user.id)
        db.add(owner)
        db.commit()
        db.refresh(owner)
    listing_type = getattr(payload, "listing_type", "rent") or "rent"
    if listing_type not in ("rent", "sale"):
        listing_type = "rent"
    listing = Listing(
        id=str(uuid.uuid4()),
        owner_key=owner.key,
        title=payload.title,
        description=payload.description,
        category=payload.category,
        size=payload.size,
        colour=payload.colour,
        brand=payload.brand,
        condition=payload.condition,
        listing_type=listing_type,
        price_per_day=payload.price_per_day,
        deposit_amount=0.0 if listing_type == "sale" else payload.deposit_amount,
        retail_value=payload.retail_value,
        city=payload.city,
        suburb=payload.suburb,
        delivery=payload.delivery,
        photos=",".join(payload.photos),
        is_active=payload.is_active,
    )
    db.add(listing)
    db.commit()
    db.refresh(listing)
    return {"listing": _listing_to_dict(listing)}


@router.patch("/api/listings/{listing_id}")
def update_listing(listing_id: str, payload: ListingUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    listing = db.query(Listing).filter(Listing.id == listing_id).first()
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    owner = db.query(Owner).filter(Owner.key == listing.owner_key).first()
    if not owner or owner.user_id != user.id:
        raise HTTPException(status_code=403, detail="Not your listing")
    listing_type = getattr(payload, "listing_type", None)
    if listing_type is None:
        listing_type = getattr(listing, "listing_type", "rent") or "rent"
    if listing_type not in ("rent", "sale"):
        listing_type = "rent"
    listing.title = payload.title
    listing.description = payload.description
    listing.category = payload.category
    listing.size = payload.size
    listing.colour = payload.colour
    listing.brand = payload.brand
    listing.condition = payload.condition
    listing.listing_type = listing_type
    listing.price_per_day = payload.price_per_day
    listing.deposit_amount = 0.0 if listing_type == "sale" else payload.deposit_amount
    listing.retail_value = payload.retail_value
    listing.city = payload.city
    listing.suburb = payload.suburb
    listing.delivery = payload.delivery
    listing.photos = ",".join(payload.photos)
    listing.is_active = payload.is_active
    db.commit()
    db.refresh(listing)
    return {"listing": _listing_to_dict(listing)}


@router.delete("/api/listings/{listing_id}")
def delete_listing(listing_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    listing = db.query(Listing).filter(Listing.id == listing_id).first()
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    owner = db.query(Owner).filter(Owner.key == listing.owner_key).first()
    if not owner or owner.user_id != user.id:
        raise HTTPException(status_code=403, detail="Not your listing")
    db.delete(listing)
    db.commit()
    return {"ok": True}
