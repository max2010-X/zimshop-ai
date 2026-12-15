"""Durable storage for uploads.

Every uploaded file is saved in the database (`media_blobs`) and on local disk.
The database copy keeps profile photos, product photos, reels and sounds alive
after a restart or redeploy on a host with a temporary disk.
"""
from __future__ import annotations

import mimetypes

from .database import SessionLocal
from .media import UPLOAD_DIR
from .models import MediaBlob


def _clean(relative: str) -> str:
    return relative.replace("\\", "/").lstrip("/").replace("..", "")


def save_upload(folder: str, filename: str, data: bytes, content_type: str | None = None) -> str:
    """Save one file and return its /uploads/... link."""
    relative = _clean(f"{folder}/{filename}")
    kind = content_type or mimetypes.guess_type(filename)[0] or "application/octet-stream"
    try:
        directory = UPLOAD_DIR / folder
        directory.mkdir(parents=True, exist_ok=True)
        (directory / filename).write_bytes(data)
    except OSError:
        pass
    try:
        with SessionLocal() as session:
            row = session.get(MediaBlob, relative)
            if row is None:
                session.add(MediaBlob(path=relative, content_type=kind, size=len(data), data=data))
            else:
                row.content_type = kind
                row.size = len(data)
                row.data = data
            session.commit()
    except Exception:
        pass
    return f"/uploads/{relative}"


def read_upload(relative: str) -> tuple[bytes, str] | None:
    """Return the file bytes and type from the database, then from local disk."""
    relative = _clean(relative)
    try:
        with SessionLocal() as session:
            row = session.get(MediaBlob, relative)
            if row is not None:
                return bytes(row.data), row.content_type or "application/octet-stream"
    except Exception:
        pass
    path = UPLOAD_DIR / relative
    try:
        if path.is_file():
            return path.read_bytes(), mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    except OSError:
        pass
    return None
