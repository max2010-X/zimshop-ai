"""AI product duplicate detection.

Every listing is fingerprinted before it can be published:
- each photo gets a perceptual difference hash (dHash), so the same item is
  recognised even from a resized, recompressed or edited photo,
- the title, description and attributes become a text fingerprint (tokens and
  a normalised title), so the same item is recognised after a rename or a
  rewrite.

A submitted item is compared against every stored fingerprint, including
items that were deleted. A duplicate blocks publication and is saved for
admin review. Different items in the same category (for example two different
shirts) are allowed because a category match alone is never enough.
"""
from __future__ import annotations

import hashlib
import io
import re
from difflib import SequenceMatcher
from typing import Any

from PIL import Image
from sqlalchemy import select
from sqlalchemy.orm import Session

from .media_store import read_upload
from .models import FlaggedListing, Listing, ProductFingerprint

STOPWORDS = {
    "the", "a", "an", "and", "or", "for", "with", "of", "in", "on", "to", "from", "by", "at", "is", "are",
    "this", "that", "it", "its", "as", "be", "can", "will", "you", "your", "very", "size", "colour", "color",
    "condition", "good", "like", "new", "used", "wear", "worn", "piece", "item", "rent", "rental", "day",
    "days", "usd", "zimshop", "ai",
}


def _dhash(image: Image.Image) -> str:
    small = image.convert("L").resize((9, 8), Image.LANCZOS)
    pixels = list(small.getdata())
    bits = 0
    for row in range(8):
        for col in range(8):
            left = pixels[row * 9 + col]
            right = pixels[row * 9 + col + 1]
            bits = (bits << 1) | (1 if left > right else 0)
    return f"{bits:016x}"


def image_hash(photo: str | None) -> str | None:
    """Perceptual hash for an uploaded photo URL."""
    if not photo or not photo.startswith("/uploads/"):
        return None
    found = read_upload(photo[len("/uploads/"):])
    if found is None:
        return None
    data, _ = found
    try:
        with Image.open(io.BytesIO(data)) as image:
            image.load()
            return _dhash(image)
    except Exception:
        return None


def _hamming(left: str, right: str) -> int:
    try:
        return bin(int(left, 16) ^ int(right, 16)).count("1")
    except ValueError:
        return 64


def _normalise(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (text or "").casefold()).strip()


def _tokens(values: list[str]) -> list[str]:
    joined = " ".join(values)
    words = re.findall(r"[a-z0-9]{2,}", _normalise(joined))
    return sorted({word for word in words if word not in STOPWORDS})


def build_fingerprint(
    title: str, description: str, category: str, brand: str, colour: str, size: str,
    condition: str, photos: list[str],
) -> dict[str, Any]:
    tokens = _tokens([title, description, category, brand, colour, size, condition])
    title_text = _normalise(title)
    joined = " ".join(tokens)
    return {
        "title": (title or "").strip()[:140],
        "category": category or "",
        "brand": (brand or "").strip(),
        "colour": (colour or "").strip(),
        "size": (size or "").strip(),
        "condition": (condition or "").strip(),
        "title_text": title_text[:300],
        "tokens": tokens,
        "text_hash": hashlib.sha256(joined.encode("utf-8")).hexdigest(),
        "image_hashes": [h for h in (image_hash(photo) for photo in (photos or [])[:4]) if h],
    }


def _compare(candidate: dict[str, Any], row: ProductFingerprint) -> dict[str, Any] | None:
    cand_tokens = set(candidate.get("tokens") or [])
    row_tokens = set(row.tokens or [])
    union = cand_tokens | row_tokens
    jaccard = len(cand_tokens & row_tokens) / len(union) if union else 0.0
    title_sim = SequenceMatcher(None, candidate.get("title_text") or "", row.title_text or "").ratio()

    best_hamming = 64
    for left in candidate.get("image_hashes") or []:
        for right in row.image_hashes or []:
            best_hamming = min(best_hamming, _hamming(left, right))

    same_category = bool(candidate.get("category")) and (candidate.get("category") or "").casefold() == (row.category or "").casefold()
    same_brand = bool(candidate.get("brand")) and (candidate.get("brand") or "").casefold() == (row.brand or "").casefold()
    same_colour = bool(candidate.get("colour")) and (candidate.get("colour") or "").casefold() == (row.colour or "").casefold()
    same_size = bool(candidate.get("size")) and (candidate.get("size") or "").casefold() == (row.size or "").casefold()
    same_condition = bool(candidate.get("condition")) and (candidate.get("condition") or "").casefold() == (row.condition or "").casefold()
    attribute_matches = sum([same_brand, same_colour, same_size])

    reasons: list[str] = []
    visual = False
    if best_hamming <= 8:
        visual = True
        reasons.append("The photos match a product that is already on ZimShop AI")
    elif best_hamming <= 13 and (attribute_matches >= 1 or title_sim >= 0.5):
        visual = True
        reasons.append("The photos look very similar to a product that is already on ZimShop AI")

    text_duplicate = False
    if len(candidate.get("title_text") or "") >= 6 and title_sim >= 0.86:
        text_duplicate = True
        reasons.append("The product name matches an existing listing")
    if jaccard >= 0.72:
        text_duplicate = True
        reasons.append("The description matches an existing listing")
    if same_category and same_brand and same_colour and same_size and same_condition and (
        title_sim >= 0.45 or jaccard >= 0.4
    ):
        text_duplicate = True
        reasons.append("The brand, colour, size, condition and category match an existing listing")

    if not visual and not text_duplicate:
        return None

    image_score = max(0.0, 1.0 - best_hamming / 64.0)
    score = round(max(image_score if visual else 0.0, jaccard, title_sim), 3)
    if not reasons:
        reasons.append("This product is substantially the same as an existing listing")
    return {
        "fingerprint_id": str(row.id),
        "listing_id": str(row.listing_id) if row.listing_id else None,
        "title": row.title,
        "owner_key": row.owner_key,
        "status": row.status,
        "reasons": reasons,
        "score": score,
        "text_similarity": round(jaccard, 3),
        "title_similarity": round(title_sim, 3),
        "image_distance": best_hamming,
    }


def find_duplicate(session: Session, candidate: dict[str, Any], exclude_listing_id: Any = None) -> dict[str, Any] | None:
    """Scan the whole fingerprint database (active and deleted) for a match."""
    rows = list(session.scalars(select(ProductFingerprint).order_by(ProductFingerprint.created_at.desc())).all())
    best: dict[str, Any] | None = None
    for row in rows:
        if exclude_listing_id is not None and row.listing_id == exclude_listing_id:
            continue
        match = _compare(candidate, row)
        if match is None:
            continue
        if best is None or match["score"] > best["score"]:
            best = match
    return best


def save_fingerprint(session: Session, listing: Listing, candidate: dict[str, Any] | None = None) -> ProductFingerprint:
    candidate = candidate or build_fingerprint(
        listing.title, listing.description, listing.category, listing.brand, listing.colour,
        listing.size, listing.condition, listing.photos or [],
    )
    row = session.scalar(select(ProductFingerprint).where(ProductFingerprint.listing_id == listing.id))
    if row is None:
        row = ProductFingerprint(listing_id=listing.id, owner_key=listing.owner_key)
        session.add(row)
    row.owner_key = listing.owner_key
    row.title = candidate["title"]
    row.category = candidate["category"]
    row.brand = candidate["brand"]
    row.colour = candidate["colour"]
    row.size = candidate["size"]
    row.condition = candidate["condition"]
    row.text_hash = candidate["text_hash"]
    row.tokens = candidate["tokens"]
    row.title_text = candidate["title_text"]
    row.image_hashes = candidate["image_hashes"]
    row.photo = (listing.photos or [None])[0]
    row.status = "active" if listing.is_active else "hidden"
    row.deleted_at = None
    session.flush()
    return row


def mark_fingerprint_deleted(session: Session, listing_id: Any) -> None:
    """Keep the fingerprint after a listing is deleted so re-uploading stays blocked."""
    from datetime import datetime, timezone

    row = session.scalar(select(ProductFingerprint).where(ProductFingerprint.listing_id == listing_id))
    if row is not None:
        row.status = "deleted"
        row.listing_id = None
        row.deleted_at = datetime.now(timezone.utc)


def flag_blocked_listing(session: Session, owner_key: str, payload: dict[str, Any], match: dict[str, Any]) -> FlaggedListing:
    row = FlaggedListing(
        owner_key=owner_key,
        payload=payload,
        title=str(payload.get("title") or "")[:140],
        category=str(payload.get("category") or "")[:40],
        photo=(payload.get("photos") or [None])[0],
        matched_listing_id=match.get("listing_id"),
        matched_title=match.get("title") or "",
        reasons=match.get("reasons") or [],
        similarity={
            "score": match.get("score"),
            "text_similarity": match.get("text_similarity"),
            "title_similarity": match.get("title_similarity"),
            "image_distance": match.get("image_distance"),
            "fingerprint_id": match.get("fingerprint_id"),
        },
        status="blocked",
    )
    session.add(row)
    session.flush()
    return row


def duplicate_message(match: dict[str, Any]) -> str:
    reason = (match.get("reasons") or ["This product is already listed"])[0]
    title = match.get("title") or "an existing listing"
    return (
        f"Duplicate product blocked. {reason}: \"{title}\". "
        "The same product cannot be published twice, even with new photos, a new name or another account. "
        "If this is a different product, change the photos or details so it is clearly different, or ask staff to review it."
    )
