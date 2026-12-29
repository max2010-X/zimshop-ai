"""Site feedback: star rating plus what users need and do not need."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .accounts import account_key
from .database import get_session
from .models import SiteFeedback, ShopAccount

router = APIRouter(prefix="/api", tags=["feedback"])


class FeedbackPayload(BaseModel):
    rating: int = Field(default=5, ge=1, le=5)
    need_text: str = Field(default="", max_length=1500)
    dislike_text: str = Field(default="", max_length=1500)


@router.post("/feedback", status_code=201)
def submit_feedback(payload: FeedbackPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, object]:
    account = None
    try:
        from .accounts import require_account

        account = require_account(request, session)
    except Exception:
        account = None
    name = account.name if account is not None else ""
    key = account_key(account) if account is not None else None
    row = SiteFeedback(
        account_key=key,
        name=name,
        rating=payload.rating,
        need_text=payload.need_text.strip(),
        dislike_text=payload.dislike_text.strip(),
    )
    session.add(row)
    session.commit()
    return {"ok": True, "id": str(row.id)}
