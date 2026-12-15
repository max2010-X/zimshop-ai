"""Chat router: choose an answer for each message.

Buyer search, the seller listing flow, the My Shop views and the business
coach are answered from the real database. Anything else returns None so the
caller can use the AI model.
"""
from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from .shop_help import BUSINESS_WORDS, business_reply, my_orders, my_products, my_shop
from .shop_listing import SELL_START, listing_turn, start_listing
from .shop_search import browse, looks_like_search, search
from .shop_common import extract_budget, find_town

__all__ = ["plan_turn", "business_reply", "start_listing"]

BROWSE_WORDS = (
    "product", "products", "buy", "browse", "store", "marketplace", "available",
    "show me", "what do you have", "for sale", "selling", "shop", "order",
)


def _shop(text: str) -> dict[str, Any]:
    return {"text": text, "products": [], "listing": None, "provider": "shop"}


def _cards_reply(cards: list[dict[str, Any]], town: str, intro: str = "") -> dict[str, Any]:
    lines = [intro or (f"I found {len(cards)} match(es)" + (f" near {town}" if town else "") + ":")]
    for number, card in enumerate(cards, start=1):
        place = f" · {card['town']}" if card.get("town") else ""
        lines.append(f"{number}. **{card['name']}** · {card['price']}{place} · {card['seller']}")
    lines.append(
        "\nTap **Place order** to message the business on WhatsApp. "
        "Tap **View business** to open the shop and its products."
    )
    return {"text": "\n".join(lines), "products": cards, "listing": None, "provider": "shop"}


def plan_turn(session: Session, body: Any, message: str) -> dict[str, Any] | None:
    text = message.strip()
    lowered = text.casefold()
    listing = getattr(body, "listing", None)
    step = str(getattr(listing, "step", "") or "") if listing is not None else ""
    data = dict(getattr(listing, "data", {}) or {}) if listing is not None else {}
    photo_url = getattr(body, "photo_url", None)
    my_ids = list(getattr(body, "my_products", []) or [])
    orders = list(getattr(body, "orders", []) or [])

    if step:
        return listing_turn(session, {"step": step, "data": data}, text, photo_url)

    plain = lowered.strip(" .!?")
    if plain in {"my shop", "my products", "my product", "my shop items"}:
        if "product" in lowered:
            return my_products(session, my_ids)
        return my_shop(session, my_ids)

    if plain in {"my orders", "my order", "orders", "show my orders"}:
        return my_orders(orders)

    if SELL_START.search(lowered):
        return start_listing()

    if any(word in lowered for word in BUSINESS_WORDS) and not SELL_START.search(lowered):
        return _shop(business_reply(text))

    if any(word in lowered for word in ("help my business", "business help", "help me sell", "advise me")):
        return _shop(business_reply(text))

    town = find_town(text)
    budget = extract_budget(text)
    browse_intent = any(word in lowered for word in BROWSE_WORDS)
    wants_search = looks_like_search(text)
    cards = search(session, text)

    if not cards and (browse_intent or wants_search):
        cards = browse(session, town, budget)
        if cards and not browse_intent:
            intro = "I did not find an exact match. Here are live products from businesses"
            intro += (f" near {town}" if town else "") + ":"
            return _cards_reply(cards, town, intro)

    if cards:
        return _cards_reply(cards, town)

    if wants_search:
        place = town or "your town"
        return _shop(
            f"I didn't find it, but I can ask sellers in {place} for you. Want me to post it?\n\n"
            "1. Search again with another name\n"
            "2. Sell a product\n"
            "3. Show me what is selling"
        )

    return None
