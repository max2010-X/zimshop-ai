"""Shared helpers for the chat shop modules: towns, tokens and product cards."""
from __future__ import annotations

import re
import unicodedata
from decimal import Decimal, InvalidOperation
from typing import Any
from urllib.parse import quote
from uuid import UUID

from sqlalchemy.orm import Session

from .models import BotProduct
from .phone import whatsapp_url

SITE_URL = "https://www.zimshopai.co.zw"
MAX_RESULTS = 3
MAX_LISTINGS = 400

TOWN_ALIASES = {
    "masvingo": "Masvingo",
    "gokomere": "Masvingo",
    "harare": "Harare",
    "gweru": "Gweru",
    "bulawayo": "Bulawayo",
    "mutare": "Mutare",
    "kwekwe": "Kwekwe",
    "kadoma": "Kadoma",
    "chinhoyi": "Chinhoyi",
    "chitungwiza": "Chitungwiza",
    "bindura": "Bindura",
    "marondera": "Marondera",
    "hwange": "Hwange",
    "victoria falls": "Victoria Falls",
    "chiredzi": "Chiredzi",
    "triangle": "Triangle",
    "ngundu": "Ngundu",
    "jerera": "Jerera",
    "zimbabwe": "Zimbabwe",
}

STOPWORDS = {
    "a", "an", "the", "i", "me", "my", "we", "you", "it", "is", "are", "am", "be", "do", "does",
    "want", "wanna", "need", "to", "for", "of", "in", "on", "at", "with", "and", "or", "some", "any",
    "please", "show", "give", "get", "find", "search", "searching", "look", "looking", "buy",
    "buying", "sell", "selling", "have", "has", "near", "around", "best", "cheap",
    "cheapest", "under", "below", "less", "than", "max", "maximum", "up", "price", "prices",
    "how", "much", "cost", "costs", "there", "here", "can", "could", "would", "will", "what",
    "where", "which", "that", "this", "tell", "about", "available", "stock", "new", "used",
}

PRODUCT_HINTS = {
    "laptop", "laptops", "computer", "phone", "phones", "smartphone", "tablet", "tv", "television",
    "fridge", "refrigerator", "freezer", "stove", "sofa", "bed", "mattress", "chair", "table",
    "shoes", "shoe", "sneakers", "dress", "dresses", "shirt", "trousers", "jeans", "jacket",
    "handbag", "bag", "watch", "speaker", "radio", "solar", "inverter", "battery", "generator",
    "tomatoes", "tomato", "onions", "maize", "mealie", "chicken", "eggs", "rice", "sugar",
    "cooking", "oil", "flour", "vegetables", "cabbage", "potatoes", "mangoes", "bananas",
    "wheelbarrow", "bicycle", "car", "tyre", "tiles", "cement", "paint", "door", "window",
    "couch", "wardrobe", "microwave", "kettle", "iron", "blender", "fan", "heater", "aircon",
}

SEARCH_VERBS = (
    "find", "search", "looking for", "look for", "buy", "do you have", "any ",
    "how much", "price of", "available", "i want a", "i want an", "i need a", "i need an",
)


def words_of(text: str) -> list[str]:
    normalized = unicodedata.normalize("NFKD", text.casefold())
    ascii_text = normalized.encode("ascii", "ignore").decode("ascii")
    return re.findall(r"[a-z0-9]+", ascii_text)


def find_town(text: str) -> str:
    lowered = f" {text.casefold()} "
    for alias, town in TOWN_ALIASES.items():
        if f" {alias} " in lowered or lowered.strip() == alias:
            return town
    return ""


def extract_budget(text: str) -> Decimal | None:
    match = re.search(
        r"(?:under|below|less than|max|maximum|up to|at most|not more than)\s*\$?\s*(\d+(?:[.,]\d+)?)",
        text.casefold(),
    ) or re.search(r"\$\s*(\d+(?:[.,]\d+)?)", text)
    if not match:
        return None
    try:
        return Decimal(match.group(1).replace(",", "."))
    except InvalidOperation:
        return None


def money(price: str, currency: str | None) -> str:
    cleaned = price.strip()
    if not cleaned:
        return "Price on request"
    symbol = "$" if (currency or "USD") == "USD" else "ZWG "
    return cleaned if cleaned.startswith(("$", "US$", "ZWG")) else f"{symbol}{cleaned}"


def enquiry_text(*, name: str, product_id: str, price: str, quantity: int = 1, variant: str = "", link: str = "") -> str:
    """The WhatsApp message for one product. It names the real product and price."""
    lines = [
        "Hello, I want to order this item from ZimShop AI:",
        "",
        f"Product: {name}",
    ]
    if product_id:
        lines.append(f"Product ID: {product_id}")
    if variant:
        lines.append(f"Variant: {variant}")
    lines.append(f"Price: {price}")
    lines.append(f"Quantity: {quantity}")
    if link:
        lines.append(f"Link: {link}")
    lines.append("")
    lines.append("Please confirm availability, final price and delivery. Thank you.")
    return "\n".join(lines)


def wa_link(phone: str, product_name: str, *, product_id: str = "", price: str = "", link: str = "") -> str:
    text = enquiry_text(name=product_name, product_id=product_id, price=price, link=link)
    return whatsapp_url(phone, text)


def _full_url(url: str) -> str:
    if not url:
        return ""
    return url if url.startswith("http") else f"{SITE_URL}{url}"


def make_card(
    *,
    product_id: str,
    source: str,
    name: str,
    price: str,
    currency: str | None,
    town: str,
    seller: str,
    phone: str,
    image_url: str | None,
    stock: str,
    buy_url: str,
    business_id: str = "",
    business_avatar: str | None = None,
    product_url: str = "",
) -> dict[str, Any]:
    business_url = f"/#/business/{business_id}" if business_id else ""
    item_url = product_url or buy_url
    if business_id and product_id and not item_url:
        item_url = f"/#/business/{business_id}?product={product_id}"
    return {
        "id": product_id,
        "source": source,
        "name": name,
        "price": money(price, currency),
        "currency": currency or "USD",
        "town": town,
        "seller": seller,
        "phone": phone,
        "image_url": image_url,
        "stock": stock,
        "buy_url": item_url,
        "product_url": item_url,
        "business_id": business_id,
        "business_avatar": business_avatar,
        "business_url": business_url,
        "chat_url": wa_link(phone, name, product_id=product_id, price=price, link=_full_url(item_url or business_url)),
    }


def catalog_buy_url(name: str) -> str:
    return f"{SITE_URL}/?ask={quote('Show me ' + name)}"


def cards_from_ids(session: Session, ids: list[str]) -> list[dict[str, Any]]:
    cards: list[dict[str, Any]] = []
    for raw in ids[:40]:
        value = raw.strip()
        if not value:
            continue
        try:
            product = session.get(BotProduct, UUID(value))
        except (ValueError, TypeError):
            continue
        if product is None or not product.active:
            continue
        interests = [str(item) for item in (product.interests or [])]
        cards.append(make_card(
            product_id=str(product.id),
            source="catalog",
            name=product.name,
            price=product.price,
            currency=None,
            town=interests[0].title() if interests else "",
            seller=interests[1].title() if len(interests) > 1 else "Your shop",
            phone="",
            image_url=product.image_url,
            stock=product.availability,
            buy_url=catalog_buy_url(product.name),
        ))
    return cards
