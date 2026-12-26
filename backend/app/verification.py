"""Merchant verification checks and admin decisions."""
from __future__ import annotations
import os, re, secrets
from datetime import datetime, timezone
from typing import Any
from uuid import UUID
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session
from .accounts import owner_key
from .database import get_session
from .models import ShopProduct, ShopProfile, ShopVerification
from .social import _iso
from .trust import trust_score
router = APIRouter(prefix="/api", tags=["verification"])

from pydantic import BaseModel, Field

class DecisionPayload(BaseModel):
    decision: str = Field(pattern="^(verified|rejected)$")
    note: str = Field(default="", max_length=300)
# --------------------------------------------------------------------------
# Merchant verification: the checks are real, the moderator decides.
# --------------------------------------------------------------------------

def verification_checks(session: Session, key: str) -> list[dict[str, Any]]:
    profile = session.get(ShopProfile, key)
    products = [
        product
        for product in session.scalars(select(ShopProduct).where(ShopProduct.client_id == key))
        if product.status == "live"
    ]
    trust = trust_score(session, key)
    digits = re.sub(r"\D", "", profile.phone if profile else "")
    account = None
    if key.startswith("acct-"):
        from .models import ShopAccount
        try:
            account = session.get(ShopAccount, UUID(hex=key[5:]))
        except ValueError:
            account = None
    return [
        {"name": "Your name on the account", "ok": bool(account and account.name.strip() and account.name.strip().lower() != "zimshop user")},
        {"name": "A profile picture", "ok": bool((account is not None and getattr(account, "avatar_url", None)) or (profile and profile.logo_url))},
        {"name": "3 friends invited on WhatsApp", "ok": bool(account and int(getattr(account, "invites_sent", 0) or 0) >= 3)},
        {"name": "A real shop name", "ok": bool(profile and profile.shop_name and profile.shop_name.strip().lower() != "my shop")},
        {"name": "A town in Zimbabwe", "ok": bool(profile and profile.town.strip())},
        {"name": "A phone number with 9 or more digits", "ok": len(digits) >= 9},
        {"name": "A shop logo", "ok": bool(profile and profile.logo_url)},
        {"name": "At least one live product", "ok": len(products) >= 1},
        {"name": "TrustScore of 40 or more", "ok": trust["score"] >= 40},
    ]


def verification_dict(session: Session, key: str) -> dict[str, Any]:
    row = session.get(ShopVerification, key)
    checks = verification_checks(session, key)
    moderator = bool(os.getenv("ADMIN_KEY", "").strip())
    return {
        "status": row.status if row else "none",
        "note": row.note if row else "",
        "requested_at": _iso(row.requested_at) if row else None,
        "decided_at": _iso(row.decided_at) if row else None,
        "checks": checks,
        "ready": (all(c["ok"] for c in checks[:3]) or all(c["ok"] for c in checks)),
        "moderator": moderator,
    }


@router.get("/verification")
def my_verification(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    return verification_dict(session, owner_key(request, session))


@router.post("/verification")
def request_verification(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    key = owner_key(request, session)
    result = verification_dict(session, key)
    if result["status"] == "verified":
        return result
    if not result["ready"]:
        raise HTTPException(
            status_code=409,
            detail="Finish the checks below before you ask for a badge.",
        )
    row = session.get(ShopVerification, key)
    if row is None:
        row = ShopVerification(owner_key=key)
        session.add(row)
    if result["moderator"]:
        row.status = "pending"
        row.note = ""
        row.decided_at = None
    else:
        # No moderator configured: the written checks are the rule.
        row.status = "verified"
        row.note = "Verified automatically against the shop checks."
        row.decided_at = datetime.now(timezone.utc)
    session.commit()
    return verification_dict(session, key)


def _require_admin(admin_key: str | None) -> None:
    expected = os.getenv("ADMIN_KEY", "").strip()
    if not expected:
        raise HTTPException(status_code=503, detail="Admin moderation is not set up.")
    if not admin_key or not secrets.compare_digest(admin_key, expected):
        raise HTTPException(status_code=403, detail="That admin key is not right.")


@router.get("/admin/verifications")
def admin_list(
    x_admin_key: str | None = Header(default=None),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    _require_admin(x_admin_key)
    rows = list(session.scalars(select(ShopVerification).order_by(ShopVerification.requested_at.desc())))
    return {
        "requests": [
            {
                "owner_key": row.owner_key,
                **verification_dict(session, row.owner_key),
            }
            for row in rows
        ]
    }


@router.post("/admin/verifications/{owner_key}")
def admin_decide(
    owner_key: str,
    payload: DecisionPayload,
    x_admin_key: str | None = Header(default=None),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    _require_admin(x_admin_key)
    row = session.get(ShopVerification, owner_key)
    if row is None:
        row = ShopVerification(owner_key=owner_key)
        session.add(row)
    row.status = payload.decision
    row.note = payload.note.strip()
    row.decided_at = datetime.now(timezone.utc) if payload.decision != "pending" else None
    session.commit()
    return verification_dict(session, owner_key)
