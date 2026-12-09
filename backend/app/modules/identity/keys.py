import hashlib
import hmac
import re
import secrets

KEY_PATTERN = re.compile(r"kav_([0-9a-f]{24})_[A-Za-z0-9_-]{43}", re.ASCII)


def generate_key() -> tuple[str, str]:
    prefix = secrets.token_hex(12)
    return prefix, f"kav_{prefix}_{secrets.token_urlsafe(32)}"


def hash_key(key: str, secret: str) -> bytes:
    return hmac.digest(secret.encode(), key.encode(), hashlib.sha256)
