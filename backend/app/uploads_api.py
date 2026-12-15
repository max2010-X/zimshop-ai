"""Uploads for profile photos, reel videos and post sounds.

Photos: JPEG/PNG/WebP up to 5 MB. Videos: MP4/WebM/MOV up to 50 MB, made for
the 9:16 vertical reel screen. Sounds: MP3/M4A/OGG/WAV up to 10 MB, for music
on a photo post. Every upload needs a signed-in account.
"""
from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from sqlalchemy.orm import Session

from .accounts import require_account
from .database import get_session
from .media import UPLOAD_DIR

router = APIRouter(prefix="/api", tags=["uploads"])

PHOTO_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
VIDEO_TYPES = {"video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov"}
AUDIO_TYPES = {"audio/mpeg": ".mp3", "audio/mp3": ".mp3", "audio/mp4": ".m4a",
               "audio/x-m4a": ".m4a", "audio/ogg": ".ogg", "audio/wav": ".wav", "audio/x-wav": ".wav"}
MAX_PHOTO = 5 * 1024 * 1024
MAX_VIDEO = 50 * 1024 * 1024
MAX_AUDIO = 10 * 1024 * 1024


async def _save(file: UploadFile, kinds: dict, limit: int, folder: str, label: str) -> str:
    ext = kinds.get(file.content_type or "")
    if ext is None:
        raise HTTPException(status_code=415, detail=f"Upload a {label} file.")
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(status_code=413, detail=f"The {label} must be {limit // (1024*1024)} MB or smaller.")
    if not data:
        raise HTTPException(status_code=422, detail="That file is empty.")
    path = UPLOAD_DIR / folder
    path.mkdir(parents=True, exist_ok=True)
    name = f"{secrets.token_hex(16)}{ext}"
    (path / name).write_bytes(data)
    return f"/uploads/{folder}/{name}"


@router.post("/uploads/avatar", status_code=status.HTTP_201_CREATED)
async def upload_avatar(file: UploadFile = File(...), request: Request = None, session: Session = Depends(get_session)) -> dict[str, str]:
    require_account(request, session)
    return {"url": await _save(file, PHOTO_TYPES, MAX_PHOTO, "avatars", "JPEG, PNG or WebP photo")}


@router.post("/uploads/video", status_code=status.HTTP_201_CREATED)
async def upload_video(file: UploadFile = File(...), request: Request = None, session: Session = Depends(get_session)) -> dict[str, str]:
    require_account(request, session)
    return {"url": await _save(file, VIDEO_TYPES, MAX_VIDEO, "videos", "MP4, WebM or MOV video")}


@router.post("/uploads/audio", status_code=status.HTTP_201_CREATED)
async def upload_audio(file: UploadFile = File(...), request: Request = None, session: Session = Depends(get_session)) -> dict[str, str]:
    require_account(request, session)
    return {"url": await _save(file, AUDIO_TYPES, MAX_AUDIO, "audio", "MP3, M4A, OGG or WAV sound")}
