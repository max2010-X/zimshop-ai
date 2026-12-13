"""Phone numbers for WhatsApp links.

Zimbabwe numbers are often typed locally, like 0771 234 567. WhatsApp needs the
country code, so the server adds 263 before the link is built.
"""
from __future__ import annotations

import re


def international_phone(phone: str) -> str:
    digits = re.sub(r"\D", "", phone or "")
    if not digits:
        return ""
    if digits.startswith("00"):
        digits = digits[2:]
    elif digits.startswith("0"):
        digits = "263" + digits.lstrip("0")
    return digits


def whatsapp_url(phone: str, text: str) -> str:
    from urllib.parse import quote

    digits = international_phone(phone)
    if len(digits) < 9:
        return ""
    return f"https://wa.me/{digits}?text={quote(text)}"
