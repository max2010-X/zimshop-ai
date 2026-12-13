"""Seller mode: the step-by-step listing flow that publishes to Alba Express."""
from __future__ import annotations

import re
from typing import Any

from sqlalchemy.orm import Session

from .models import BotProduct
from .shop_common import catalog_buy_url, find_town, make_card, money, words_of

SELL_START = re.compile(
    r"\b(i want to sell|i wanna sell|i want sell|sell my|sell a|sell some|start selling|"
    r"list (a |an |my )?product|list product|add (a |an |my )?product|post (a |an |my )?product|"
    r"put (my |a )?product on|upload (a |my )?product|i am a seller|i'm a seller)\b"
)


def step_reply(step: str, data: dict[str, Any], text: str, products: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    return {"text": text, "listing": {"step": step, "data": data}, "products": products or [], "provider": "shop"}


def start_listing() -> dict[str, Any]:
    return step_reply(
        "photo",
        {},
        "Great! Let's put your product on Alba Express. I will ask one short question at a time.\n\n"
        "**Step 1 of 6:** Send me a photo of your product. Tap the paperclip and choose a picture, "
        "or type *skip*.",
    )


def preview_card(data: dict[str, Any]) -> dict[str, Any]:
    return make_card(
        product_id="",
        source="draft",
        name=str(data.get("name") or "Product"),
        price=str(data.get("price") or ""),
        currency="USD",
        town=str(data.get("town") or ""),
        seller=str(data.get("shop") or "My Shop"),
        phone="",
        image_url=data.get("image_url"),
        stock=f"{data.get('stock', 1)} in stock",
        buy_url="",
    )


def publish(session: Session, data: dict[str, Any]) -> dict[str, Any]:
    name = str(data.get("name") or "Product")[:120]
    town = str(data.get("town") or "")[:60]
    shop = str(data.get("shop") or "My Shop")[:60]
    stock = int(data.get("stock") or 1)
    product = BotProduct(
        name=name,
        description=f"{name} from {town}. Sold by {shop}. Listed in the ZimShop AI chat.",
        price=money(f"${data.get('price') or ''}", "USD"),
        availability=f"In stock: {stock}" if stock > 0 else "Out of stock",
        image_url=data.get("image_url") or None,
        purchase_url="",
        interests=[town.casefold(), shop.casefold(), *words_of(name)[:6]],
        active=True,
    )
    session.add(product)
    session.commit()
    session.refresh(product)
    return make_card(
        product_id=str(product.id),
        source="catalog",
        name=product.name,
        price=product.price,
        currency=None,
        town=town,
        seller=shop,
        phone="",
        image_url=product.image_url,
        stock=product.availability,
        buy_url=catalog_buy_url(product.name),
    )


def listing_turn(session: Session, state: dict[str, Any], message: str, photo_url: str | None) -> dict[str, Any]:
    step = str(state.get("step") or "")
    data = dict(state.get("data") or {})
    text = message.strip()
    lowered = text.casefold()

    if step == "photo":
        if photo_url:
            data["image_url"] = photo_url
        elif lowered not in {"skip", "no", "none", "later", "no photo"}:
            return step_reply(
                "photo", data,
                "I did not get a photo yet. Tap the paperclip and choose a picture, or type *skip*.",
            )
        return step_reply("name", data, "**Step 2 of 6:** What is the product name?")

    if step == "name":
        if len(text) < 2:
            return step_reply("name", data, "Send me the product name, like *Tomatoes* or *Dell laptop*.")
        data["name"] = text[:80]
        return step_reply("price", data, "**Step 3 of 6:** What is the price in $? Send a number, like 180.")

    if step == "price":
        match = re.search(r"\d+(?:[.,]\d{1,2})?", text)
        if not match:
            return step_reply("price", data, "Send the price as a number, like 180 or 12.50.")
        data["price"] = match.group(0).replace(",", ".")
        return step_reply(
            "town", data,
            "**Step 4 of 6:** What town are you in? Masvingo / Harare / Gweru / Bulawayo / Other.",
        )

    if step == "town":
        town = find_town(text) or text.title()[:60]
        if not town:
            return step_reply("town", data, "Which town are you in? Type the town name.")
        data["town"] = town
        return step_reply("shop", data, "**Step 5 of 6:** What is your shop name?")

    if step == "shop":
        data["shop"] = text[:60] or "My Shop"
        return step_reply("stock", data, "**Step 6 of 6:** How many do you have in stock?")

    if step == "stock":
        match = re.search(r"\d+", text)
        if not match:
            return step_reply("stock", data, "Send a number, like 5.")
        data["stock"] = int(match.group(0))
        return step_reply(
            "confirm", data,
            "Here is your product card. Check the photo, name, price, town and stock.\n\n"
            "Should I publish it on Alba Express? Reply **YES**.",
            [preview_card(data)],
        )

    if step == "confirm":
        if lowered.startswith(("yes", "yebo", "yep", "publish", "ok", "sure", "hongu")):
            card = publish(session, data)
            share = catalog_buy_url(str(data.get("name") or ""))
            return {
                "text": (
                    f"Done! **{card['name']}** is live now on Alba Express.\n\n"
                    f"Price: {card['price']}\nTown: {card['town']}\nStock: {card['stock']}\n\n"
                    f"Share link: {share}"
                ),
                "products": [card],
                "listing": {"step": "", "data": {}},
                "provider": "shop",
            }
        return step_reply(
            "confirm", data,
            "No problem. Reply **YES** to publish, or tell me what to change.",
        )

    return start_listing()
