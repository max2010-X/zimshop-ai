"""Auth endpoints: register, login, me, logout. Split from accounts.py."""
from __future__ import annotations
from typing import Any
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from .accounts import (ROLES, AccountPatch, LoginPayload, RegisterPayload, _claim_browser, _clean_type,
    _role_for, _start_session, account_dict, account_key, browser_key, current_account, hash_password, normalize_phone, verify_password, _bearer, _token_hash)
from .database import get_session
from .models import (
    AccountInvite, AccountSession, FeedComment, FeedLike, FeedPost,
    SavedProduct, ShopAccount, ShopOrder, ShopOrderEvent, ShopProduct, ShopProfile, ShopReview, ShopVerification,
)
router = APIRouter(prefix="/api", tags=["accounts-auth"])


class DeleteAccountPayload(BaseModel):
    password: str = Field(min_length=1, max_length=128)
@router.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    phone = normalize_phone(payload.phone)
    if len(phone) < 9:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Type a full phone number, like 0771 234 567.")
    if session.scalar(select(ShopAccount).where(ShopAccount.phone == phone)) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="That phone already has an account. Log in instead.")
    role = payload.role.strip().casefold() if payload.role.strip().casefold() in ROLES else "seller"
    kind = _clean_type(payload.account_type) or ("creator" if role == "buyer" else "business")
    account = ShopAccount(
        phone=phone,
        name=payload.name.strip() or "ZimShop user",
        role=_role_for(kind),
        account_type=kind,
        password_hash=hash_password(payload.password),
    )
    session.add(account)
    session.commit()
    session.refresh(account)
    _claim_browser(session, browser_key(request), account_key(account), account.role)
    token, key = _start_session(session, account)
    return {"token": token, "account": {**account_dict(account), "key": key}}


@router.post("/auth/login")
def login(payload: LoginPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    phone = normalize_phone(payload.phone)
    account = session.scalar(select(ShopAccount).where(ShopAccount.phone == phone))
    if account is None or not verify_password(payload.password, account.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="That phone and password do not match.")
    _claim_browser(session, browser_key(request), account_key(account), account.role)
    token, key = _start_session(session, account)
    return {"token": token, "account": {**account_dict(account), "key": key}}


@router.get("/auth/me")
def me(request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    account = current_account(request, session)
    return {"account": account_dict(account) if account else None}


@router.patch("/auth/me")
def update_me(payload: AccountPatch, request: Request, session: Session = Depends(get_session)) -> dict[str, Any]:
    """Rename the account or switch between a business account and a creator account."""
    account = current_account(request, session)
    if account is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sign in first.")
    if payload.name is not None and payload.name.strip():
        account.name = payload.name.strip()
    if payload.avatar_url is not None:
        url = payload.avatar_url.strip()
        if url and not (url.startswith("/uploads/") or url.startswith("https://")):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Upload the photo first.")
        account.avatar_url = url or None
    if payload.bio is not None:
        account.bio = payload.bio.strip()[:160]
    if payload.account_type is not None:
        kind = _clean_type(payload.account_type)
        if kind is None:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Choose a business account or a creator account.")
        account.account_type = kind
        account.role = _role_for(kind)
    session.commit()
    return {"account": account_dict(account)}


@router.post("/auth/logout")
def logout(request: Request, session: Session = Depends(get_session)) -> dict[str, bool]:
    token = _bearer(request)
    if token:
        row = session.get(AccountSession, _token_hash(token))
        if row is not None:
            session.delete(row)
            session.commit()
    return {"ok": True}


@router.post("/auth/delete")
def delete_account(payload: DeleteAccountPayload, request: Request, session: Session = Depends(get_session)) -> dict[str, bool]:
    """Delete the signed-in account and its data. This cannot be undone."""
    account = current_account(request, session)
    if account is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sign in first.")
    if not verify_password(payload.password, account.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="That password is not correct.")

    key = account_key(account)

    # Orders (and their events) for this account as seller or buyer.
    orders = list(session.scalars(select(ShopOrder).where(
        (ShopOrder.seller_client_id == key) | (ShopOrder.buyer_client_id == key)
    )))
    order_ids = [order.id for order in orders]
    if order_ids:
        for event in session.scalars(select(ShopOrderEvent).where(ShopOrderEvent.order_id.in_(order_ids))):
            session.delete(event)
        for order in orders:
            session.delete(order)

    # Shop profile and products.
    profile = session.get(ShopProfile, key)
    if profile is not None:
        session.delete(profile)
    for product in session.scalars(select(ShopProduct).where(ShopProduct.client_id == key)):
        session.delete(product)

    # Saved products, reviews, verification.
    for row in session.scalars(select(SavedProduct).where(SavedProduct.owner_key == key)):
        session.delete(row)
    for row in session.scalars(select(ShopReview).where(
        (ShopReview.seller_client_id == key) | (ShopReview.buyer_key == key)
    )):
        session.delete(row)
    verification = session.get(ShopVerification, key)
    if verification is not None:
        session.delete(verification)

    # Feed posts by this account (likes/comments on them cascade). Also likes/comments made by this account.
    for row in session.scalars(select(FeedComment).where(FeedComment.owner_key == key)):
        session.delete(row)
    for row in session.scalars(select(FeedLike).where(FeedLike.owner_key == key)):
        session.delete(row)
    for row in session.scalars(select(FeedPost).where(FeedPost.owner_key == key)):
        session.delete(row)

    # Sessions and invites linked to the account, then the account.
    for row in session.scalars(select(AccountSession).where(AccountSession.account_id == account.id)):
        session.delete(row)
    for row in session.scalars(select(AccountInvite).where(AccountInvite.account_id == account.id)):
        session.delete(row)
    session.delete(account)
    session.commit()
    return {"ok": True}


