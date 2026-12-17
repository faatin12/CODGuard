"""Phone number helpers: normalize, hash (lookup), encrypt (calls), mask (display).

The full phone leaves the database decrypted only in ai/retell.py, to place a call.
"""

import base64
import hashlib
import hmac
import re

from cryptography.fernet import Fernet
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

BN_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")

# BD mobile: optional +88/88, optional 0, then 1[3-9] + 8 digits. Spaces or dashes may sit between digits.
PHONE_RE = re.compile(r"(?<!\d)(?:\+?88[\s-]*)?0?[\s-]*1[3-9](?:[\s-]*\d){8}(?!\d)")


def to_ascii_digits(text: str) -> str:
    return text.translate(BN_DIGITS)


def normalize_phone(raw: str) -> str | None:
    """Return 01XXXXXXXXX, or None if raw is not a BD mobile number."""
    digits = re.sub(r"\D", "", to_ascii_digits(raw or ""))
    if digits.startswith("88"):
        digits = digits[2:]
    if not digits.startswith("0"):
        digits = "0" + digits
    if re.fullmatch(r"01[3-9]\d{8}", digits):
        return digits
    return None


def _key(name: str) -> str:
    value = getattr(settings, name, "")
    if value:
        return value
    if settings.DEBUG:
        return ""
    raise ImproperlyConfigured(f"{name} must be set when DEBUG=0")


def _fernet() -> Fernet:
    key = _key("PHONE_ENC_KEY")
    if not key:
        # Development only: derive a stable key from SECRET_KEY.
        key = base64.urlsafe_b64encode(hashlib.sha256(settings.SECRET_KEY.encode()).digest()).decode()
    return Fernet(key)


def hash_phone(phone: str) -> str:
    key = _key("PHONE_HASH_KEY") or settings.SECRET_KEY
    return hmac.new(key.encode(), phone.encode(), hashlib.sha256).hexdigest()


def encrypt_phone(phone: str) -> str:
    return _fernet().encrypt(phone.encode()).decode()


def decrypt_phone(token: str) -> str:
    return _fernet().decrypt(token.encode()).decode()


def mask_phone(phone: str) -> str:
    return f"01X****{phone[-3:]}"
