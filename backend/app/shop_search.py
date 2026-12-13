"""Product search for buyer mode. Every card comes from the database."""
from __future__ import annotations

from decimal import Decimal, InvalidOperation
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import BotProduct, MarketplaceBusiness, MarketplaceProduct
from .product_link import compact_product_id
from .shop_common import (
    MAX_LISTINGS,
    MAX_RESULTS,
    PRODUCT_HINTS,
    SEARCH_VERBS,
    STOPWORDS,
    TOWN_ALIASES,
    catalog_buy_url,
    extract_budget,
    find_town,
    make_card,
    words_of,
)


def marketplace_cards(session: Session, terms: list[str], town: str, budget: Decimal | None) -> list[dict[str, Any]]:
    rows = session.execute(
        select(MarketplaceProduct, MarketplaceBusiness)
        .join(MarketplaceBusiness, MarketplaceProduct.business_id == MarketplaceBusiness.id)
        .where(MarketplaceProduct.active.is_(True), MarketplaceBusiness.active.is_(True))
        .order_by(MarketplaceProduct.created_at.desc())
        .limit(MAX_LISTINGS)
    ).all()

    scored: list[tuple[int, bool, dict[str, Any]]] = []
    for product, business in rows:
        try:
            price = Decimal(str(product.price))
        except InvalidOperation:
            continue
        if budget is not None and price > budget:
            continue
        name_words = set(words_of(product.name))
        text_words = set(words_of(f"{product.name} {product.description or ''}"))
        hits = sum(5 for word in terms if word in name_words)
        hits += sum(2 for word in terms if word in text_words)
        if not hits:
            continue
        local = bool(town) and town.casefold() in business.location.casefold()
        if local:
            hits += 4
        card = make_card(
            product_id=str(product.id),
            source="marketplace",
            name=product.name,
            price=str(price),
            currency=product.currency,
            town=business.location,
            seller=business.business_name,
            phone=business.phone_number,
            image_url=product.image_url,
            stock="In stock" if product.in_stock else "Confirm stock",
            buy_url=(
                f"https://www.zimshopai.co.zw/alba-express/?p={compact_product_id(product.id)}"
                f"&from=chat&ref={business.id}"
            ),
        )
        scored.append((hits, local, card))
    scored.sort(key=lambda item: (not item[1], -item[0]))
    return [card for _, _, card in scored]


def catalog_cards(session: Session, terms: list[str], town: str, budget: Decimal | None) -> list[dict[str, Any]]:
    products = session.scalars(
        select(BotProduct)
        .where(BotProduct.active.is_(True))
        .order_by(BotProduct.created_at.desc())
        .limit(MAX_LISTINGS)
    )
    scored: list[tuple[int, bool, dict[str, Any]]] = []
    for product in products:
        interests = [str(item) for item in (product.interests or [])]
        card_town = interests[0].title() if interests else ""
        haystack = set(words_of(f"{product.name} {product.description or ''} {' '.join(interests)}"))
        hits = sum(5 for word in terms if word in set(words_of(product.name)))
        hits += sum(2 for word in terms if word in haystack)
        if not hits:
            continue
        local = bool(town) and town.casefold() == card_town.casefold()
        if local:
            hits += 4
        scored.append((
            hits,
            local,
            make_card(
                product_id=str(product.id),
                source="catalog",
                name=product.name,
                price=product.price,
                currency=None,
                town=card_town,
                seller=interests[1].title() if len(interests) > 1 else "Chat listing",
                phone="",
                image_url=product.image_url,
                stock=product.availability,
                buy_url=catalog_buy_url(product.name),
            ),
        ))
    scored.sort(key=lambda item: (not item[1], -item[0]))
    return [card for _, _, card in scored]


def search(session: Session, text: str) -> list[dict[str, Any]]:
    town = find_town(text)
    budget = extract_budget(text)
    town_words = set(TOWN_ALIASES)
    terms = [
        word for word in words_of(text)
        if word not in STOPWORDS and word not in town_words and not word.isdigit()
    ]
    if not terms:
        return []
    cards = marketplace_cards(session, terms, town, budget) + catalog_cards(session, terms, town, budget)
    return cards[:MAX_RESULTS]


def looks_like_search(text: str) -> bool:
    lowered = text.casefold()
    words = set(words_of(text))
    if words & PRODUCT_HINTS:
        return True
    if find_town(text) or extract_budget(text) is not None:
        return True
    return any(verb in lowered for verb in SEARCH_VERBS)
