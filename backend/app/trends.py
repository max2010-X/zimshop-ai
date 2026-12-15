"""TrendGraph: what buyers look at and ask for, across the market."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import get_session
from .models import ShopOrder, ShopProduct

router = APIRouter(prefix="/api", tags=["trends"])

# --------------------------------------------------------------------------
# TrendGraph: what buyers look at and ask for, across the market.
# --------------------------------------------------------------------------

@router.get("/trends")
def trends(session: Session = Depends(get_session)) -> dict[str, Any]:
    products = list(session.scalars(select(ShopProduct).where(ShopProduct.status == "live")))
    orders = list(session.scalars(select(ShopOrder)))

    categories: dict[str, dict[str, float]] = {}
    towns: dict[str, dict[str, float]] = {}
    for product in products:
        category = (product.category or "Other").strip() or "Other"
        row = categories.setdefault(category, {"name": category, "products": 0, "views": 0, "orders": 0})
        row["products"] += 1
        row["views"] += product.views or 0
        row["orders"] += product.orders or 0
        town = (product.town or "").strip()
        if town:
            spot = towns.setdefault(town, {"name": town, "products": 0, "views": 0, "orders": 0})
            spot["products"] += 1
            spot["views"] += product.views or 0
            spot["orders"] += product.orders or 0

    now = datetime.now(timezone.utc)
    days = []
    for back in range(6, -1, -1):
        start = (now - timedelta(days=back)).replace(hour=0, minute=0, second=0, microsecond=0)
        end = start + timedelta(days=1)
        window = []
        for order in orders:
            created = order.created_at
            if created is None:
                continue
            if created.tzinfo is None:
                created = created.replace(tzinfo=timezone.utc)
            if start <= created < end:
                window.append(order)
        confirmed = [order for order in window if order.status in {"confirmed", "preparing", "ready", "completed"}]
        days.append({
            "date": start.date().isoformat(),
            "label": start.strftime("%a")[:1],
            "enquiries": len(window),
            "confirmed": len(confirmed),
            "value": round(sum(float(order.total or 0) for order in confirmed), 2),
        })

    top = sorted(products, key=lambda product: (product.orders or 0, product.views or 0), reverse=True)[:5]
    return {
        "categories": sorted(categories.values(), key=lambda row: (row["orders"], row["views"]), reverse=True)[:6],
        "towns": sorted(towns.values(), key=lambda row: row["products"], reverse=True)[:6],
        "days": days,
        "top_products": [
            {
                "id": str(product.id),
                "name": product.name,
                "price": round(float(product.price or 0), 2),
                "views": product.views or 0,
                "orders": product.orders or 0,
                "town": product.town,
                "link": f"/product/{product.id}",
            }
            for product in top
        ],
        "live_products": len(products),
        "enquiries": len(orders),
    }
