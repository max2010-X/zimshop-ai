"""People matching: suggest friends with the same town, shared interests and shared taste.

A simple, honest score built only from real profile details and real saves:
- same town (and same suburb),
- the same interest tags picked on the profile,
- the same clothing categories saved or liked.
"""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from .accounts import account_key, interests_for, owner_public, require_account
from .database import get_session
from .models import Follow, Listing, OwnerProfile, ShopAccount, WishlistItem, FeedDecision

router = APIRouter(prefix="/api", tags=["people"])


def _liked_categories(session: Session, key: str) -> set[str]:
    categories: set[str] = set()
    wishlist_ids = [row.listing_id for row in session.scalars(select(WishlistItem).where(WishlistItem.owner_key == key)).all()]
    liked_ids = [row.listing_id for row in session.scalars(
        select(FeedDecision).where(FeedDecision.owner_key == key, FeedDecision.liked.is_(True))
    ).all()]
    ids = list({*wishlist_ids, *liked_ids})
    if ids:
        for category in session.scalars(select(Listing.category).where(Listing.id.in_(ids))).all():
            if category:
                categories.add(category)
    return categories


@router.get("/people")
def people_suggestions(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    """People you may know: same town first, then shared interests and shared taste."""
    account = require_account(request, session)
    me = account_key(account)
    my_profile = session.get(OwnerProfile, me)
    my_city = (my_profile.city if my_profile else "").strip()
    my_suburb = (my_profile.suburb if my_profile else "").strip()
    my_interests = interests_for(session, me)
    my_interest_keys = {tag.casefold(): tag for tag in my_interests}
    my_categories = _liked_categories(session, me)

    followed = {row.owner_key for row in session.scalars(select(Follow).where(Follow.follower_key == me)).all()}

    everyone = list(session.scalars(select(ShopAccount).order_by(ShopAccount.created_at.desc()).limit(300)).all())
    candidates = [account_key(other) for other in everyone if account_key(other) != me]

    other_interests: dict[str, set[str]] = {}
    other_categories: dict[str, set[str]] = {}
    for key in candidates:
        other_interests[key] = {tag.casefold() for tag in interests_for(session, key)}
        categories: set[str] = set()
        for row in session.scalars(select(Listing.category).where(Listing.owner_key == key, Listing.is_active.is_(True))).all():
            if row:
                categories.add(row)
        categories |= _liked_categories(session, key)
        other_categories[key] = categories

    results: list[dict[str, Any]] = []
    for key in candidates:
        profile = session.get(OwnerProfile, key)
        city = (profile.city if profile else "").strip()
        suburb = (profile.suburb if profile else "").strip()
        same_town = bool(my_city and city and my_city.casefold() == city.casefold())
        same_suburb = bool(same_town and my_suburb and suburb and my_suburb.casefold() == suburb.casefold())
        shared_interests = sorted(my_interest_keys[tag] for tag in my_interest_keys if tag in other_interests.get(key, set()))
        shared_categories = sorted(my_categories & other_categories.get(key, set()))
        their_interests = interests_for(session, key)

        score = 12 if same_town else 0
        score += 10 if same_suburb else 0
        score += 14 * len(shared_interests)
        score += 7 * len(shared_categories)
        reason_bits: list[str] = []
        if same_suburb:
            reason_bits.append(f"Same area: {suburb}")
        elif same_town:
            reason_bits.append(f"Same town: {city}")
        if shared_interests:
            reason_bits.append("Both like: " + ", ".join(shared_interests[:3]))
        if shared_categories:
            reason_bits.append("Both love: " + ", ".join(shared_categories[:3]))

        public = owner_public(session, key)
        if public["verified"]:
            score += 2
        if key in followed:
            score -= 4
        results.append({
            **public,
            "interests": their_interests,
            "shared_interests": shared_interests,
            "shared_categories": shared_categories,
            "reasons": reason_bits or ["New on ZimShop AI"],
            "same_town": same_town,
            "same_suburb": same_suburb,
            "following": key in followed,
            "score": score,
        })

    results.sort(key=lambda item: (item["score"], -len(item["reasons"])), reverse=True)
    results = results[:30]
    return {
        "people": results,
        "count": len(results),
        "me": {"city": my_city, "suburb": my_suburb, "interests": my_interests},
    }
