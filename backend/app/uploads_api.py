"""Photo uploads for listings, profile photos and ID checks.

Photos: JPEG, PNG or WebP up to 5 MB. Every upload needs a signed-in account.
"""
from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from sqlalchemy.orm import Session

from .accounts import require_account
from .database import get_session
from .media_store import save_upload

router = APIRouter(prefix="/api", tags=["uploads"])

PHOTO_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
MAX_PHOTO = 5 * 1024 * 1024


async def _save(file: UploadFile, folder: str, label: str) -> str:
    ext = PHOTO_TYPES.get(file.content_type or "")
    if ext is None:
        raise HTTPException(status_code=415, detail=f"Upload a {label} as JPEG, PNG or WebP.")
    data = await file.read(MAX_PHOTO + 1)
    if len(data) > MAX_PHOTO:
        raise HTTPException(status_code=413, detail="The photo must be 5 MB or smaller.")
    if not data:
        raise HTTPException(status_code=422, detail="That file is empty.")
    name = f"{secrets.token_hex(16)}{ext}"
    return save_upload(folder, name, data, file.content_type)


@router.post("/uploads/photo", status_code=status.HTTP_201_CREATED)
async def upload_photo(file: UploadFile = File(...), request: Request = None, session: Session = Depends(get_session)) -> dict[str, str]:
    require_account(request, session)
    return {"url": await _save(file, "listings", "clothing photo")}


@router.post("/uploads/avatar", status_code=status.HTTP_201_CREATED)
async def upload_avatar(file: UploadFile = File(...), request: Request = None, session: Session = Depends(get_session)) -> dict[str, str]:
    require_account(request, session)
    return {"url": await _save(file, "avatars", "profile photo")}


@router.post("/uploads/id-document", status_code=status.HTTP_201_CREATED)
async def upload_id_document(file: UploadFile = File(...), request: Request = None, session: Session = Depends(get_session)) -> dict[str, str]:
    require_account(request, session)
    return {"url": await _save(file, "ids", "government ID photo")}


@router.post("/uploads/selfie", status_code=status.HTTP_201_CREATED)
async def upload_selfie(file: UploadFile = File(...), request: Request = None, session: Session = Depends(get_session)) -> dict[str, str]:
    require_account(request, session)
    return {"url": await _save(file, "selfies", "selfie photo")}
