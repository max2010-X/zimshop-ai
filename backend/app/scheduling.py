from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .db import get_db
from .models_rental import Listing, RentalRequest
from .auth import get_current_user
from .models import User

router = APIRouter()


def _listing_type(listing: Listing) -> str:
    return getattr(listing, "listing_type", "rent") or "rent"


@router.post("/api/rental-requests")
def create_rental_request(payload: dict, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    listing_id = payload.get("listing_id")
    listing = db.query(Listing).filter(Listing.id == listing_id).first()
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    if _listing_type(listing) == "sale":
        raise HTTPException(status_code=400, detail="This item is for sale. Order it on WhatsApp instead of sending a rental request.")
    start_date = payload.get("start_date")
    end_date = payload.get("end_date")
    request = RentalRequest(
        id=str(uuid.uuid4()),
        listing_id=listing_id,
        renter_key=f"user-{user.id}",
        renter_name=user.name,
        start_date=start_date,
        end_date=end_date,
        delivery_method=payload.get("delivery_method", "collection"),
        delivery_address=payload.get("delivery_address", ""),
        note=payload.get("note", ""),
        status="pending",
    )
    db.add(request)
    db.commit()
    db.refresh(request)
    return {"queued": False, "message": "Rental request submitted.", "booking": {"ref": request.id[:8].upper(), "id": request.id}}


@router.get("/api/listings/{listing_id}/availability")
def availability(listing_id: str, days: int = 42, db: Session = Depends(get_db)):
    listing = db.query(Listing).filter(Listing.id == listing_id).first()
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    today = date.today()
    out_days = []
    for i in range(days):
        d = today + timedelta(days=i)
        out_days.append({"date": d.isoformat(), "available": True})
    return {"availability": {"days": out_days, "next_available": today.isoformat(), "queue_waiting": 0}}


@router.get("/api/listings/{listing_id}/queue")
def queue(listing_id: str, db: Session = Depends(get_db)):
    return {"waiting": 0, "my_position": None, "is_owner": False, "queue": []}
