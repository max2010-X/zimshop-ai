"""My Shop views and the business coach answers that need no AI model."""
from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from .shop_common import MAX_RESULTS, cards_from_ids

BUSINESS_WORDS = (
    "caption", "tiktok", "whatsapp status", "status update", "advert", "advertising", "marketing",
    "price my", "pricing", "customers", "more customers", "business", "business advice",
    "product photo", "take photos", "better photos", "promote", "promotion", "brand", "profit",
    "how do i sell", "help me sell", "grow my shop", "my shop is",
)

BUSINESS_HELP = [
    (
        ("price", "pricing", "cost", "profit"),
        "**Pricing your product**\n\n"
        "1. Add up your cost: stock + transport + packaging.\n"
        "2. Add 20% to 35% profit.\n"
        "3. Check 3 Alba Express sellers for the same item.\n"
        "4. Set one price in USD and one EcoCash price. Keep the EcoCash price a little higher "
        "to cover cash-out fees.\n\n"
        "Example: cost $10, add 30% then sell at $13.\n\n"
        "Want me to price one product for you? Send the cost.",
    ),
    (
        ("tiktok", "caption", "video", "status", "whatsapp"),
        "**Caption you can copy**\n\n"
        "1. TikTok: *Tomatoes fresh from Gokomere, $1 a bucket. Delivery in Masvingo today. "
        "Inbox me.*\n"
        "2. WhatsApp Status: *New stock today. Product $13. Free delivery in Masvingo. "
        "Reply BUY.*\n"
        "3. Keep it short. Show the price and the town in the first line.",
    ),
    (
        ("customer", "customers", "more people", "advert", "promote", "marketing"),
        "**Get more customers in your town**\n\n"
        "1. Post one product photo every day on WhatsApp Status.\n"
        "2. Ask every buyer to send your link to 2 friends.\n"
        "3. Put your shop name and phone on the product photo.\n"
        "4. Answer messages in under 5 minutes. Fast sellers win.\n"
        "5. List every product on Alba Express so buyers can find you.",
    ),
    (
        ("photo", "photos", "picture", "camera"),
        "**Take better product photos with your phone**\n\n"
        "1. Use daylight near a window. No lamp light.\n"
        "2. Put the product on a plain cloth or paper.\n"
        "3. Hold the phone steady. Take 3 photos: front, side, detail.\n"
        "4. Do not use flash.\n"
        "5. Show the real item. Real photos sell more than copied photos.",
    ),
]

BUSINESS_FALLBACK = (
    "**Business help**\n\n"
    "Tell me which one you need:\n"
    "1. How to price my product\n"
    "2. Write a TikTok or WhatsApp caption\n"
    "3. How to get more customers\n"
    "4. How to take good product photos\n"
    "5. List a new product on Alba Express"
)

LIST_PROMPT = (
    "Great! Let's put your product on Alba Express. I will ask one short question at a time.\n\n"
    "**Step 1 of 6:** Send me a photo of your product. Tap the paperclip and choose a picture, "
    "or type *skip*."
)


def business_reply(text: str) -> str:
    lowered = text.casefold()
    for keywords, answer in BUSINESS_HELP:
        if any(word in lowered for word in keywords):
            return answer
    if "list" in lowered or "sell" in lowered:
        return LIST_PROMPT
    return BUSINESS_FALLBACK


def my_products(session: Session, ids: list[str]) -> dict[str, Any]:
    cards = cards_from_ids(session, ids)
    if not cards:
        return {
            "text": (
                "You have no products yet.\n\n"
                "Type **I want to sell** and I will ask you 6 short questions. "
                "Your product goes on Alba Express."
            ),
            "products": [], "listing": None, "provider": "shop",
        }
    return {
        "text": f"You have **{len(cards)}** product(s) on Alba Express. Tap a card to buy or share it.",
        "products": cards, "listing": None, "provider": "shop",
    }


def my_shop(session: Session, ids: list[str]) -> dict[str, Any]:
    cards = cards_from_ids(session, ids)
    if not cards:
        return {
            "text": (
                "**My Shop**\n\n"
                "No products yet. Let's fix that.\n\n"
                "1. Sell a product (I ask 6 short questions)\n"
                "2. Get business help (price, caption, customers)\n"
                "3. Browse Alba Express"
            ),
            "products": [], "listing": None, "provider": "shop",
        }
    return {
        "text": (
            "**My Shop**\n\n"
            f"Products live: {len(cards)}\n"
            "1. Sell another product\n2. Open my products\n3. Business help"
        ),
        "products": cards[:MAX_RESULTS], "listing": None, "provider": "shop",
    }


def my_orders(orders: list[dict[str, Any]]) -> dict[str, Any]:
    if not orders:
        return {
            "text": (
                "**My Orders**\n\n"
                "No enquiries yet. An order here is an enquiry to the seller, not a payment.\n\n"
                "Search for a product, then tap **Buy on Alba Express**. The seller confirms price, "
                "delivery and payment."
            ),
            "products": [], "listing": None, "provider": "shop",
        }
    lines = [f"**My Orders** ({len(orders)} enquiries)\n"]
    for number, order in enumerate(orders[:10], start=1):
        name = str(order.get("name") or "Product")[:60]
        price = str(order.get("price") or "")
        seller = str(order.get("seller") or "")
        town = str(order.get("town") or "")
        lines.append(f"{number}. {name} · {price} · {town} · {seller}")
    lines.append("\nContact the seller to confirm the order. ZimShop AI does not take payment.")
    return {"text": "\n".join(lines), "products": [], "listing": None, "provider": "shop"}
