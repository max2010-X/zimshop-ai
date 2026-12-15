"""Where uploaded photos, videos and sounds are written."""
import os
from pathlib import Path

_env_dir = os.getenv("UPLOAD_DIR", "").strip()
UPLOAD_DIR = Path(_env_dir) if _env_dir else Path(__file__).resolve().parents[2] / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
