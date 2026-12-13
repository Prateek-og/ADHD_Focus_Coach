"""
Caregiver PIN hashing and lockout policy.

The PIN is a convenience for switching accounts on a shared device, not the
login itself. It is exactly 4 digits (owner's decision, 2026-12-13), which is
easy to brute-force, so:
- it is stored only as a salted scrypt hash (stdlib, no extra dependency);
- verification is constant-time;
- MAX_ATTEMPTS wrong tries lock it for LOCKOUT_MINUTES (tracked in Postgres,
  so it does not depend on Redis being available).

Hashes made since the 4-digit rule start with "scrypt4$". Older ones
("scrypt$") may hold a 5- or 6-digit PIN, and a hash can't tell, so they count
as "old": the caregiver is asked for a new PIN before the next switch to a
child. An old PIN that is 4 digits still unlocks, and is re-hashed as
"scrypt4$" right then (the PIN is known at that moment).
"""

from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from datetime import datetime, timedelta, timezone

PIN_LENGTH = 4
PIN_PATTERN = re.compile(r"[0-9]{4}")  # ASCII only: \d would also take "१२३४"
CURRENT = "scrypt4"   # an exactly-4-digit PIN
OLD = "scrypt"        # before the 4-digit rule: 4 to 6 digits
MAX_ATTEMPTS = 5
LOCKOUT_MINUTES = 15

_N, _R, _P = 2**14, 8, 1


def is_valid_pin(pin: str) -> bool:
    return bool(PIN_PATTERN.fullmatch(pin or ""))


def hash_pin(pin: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(pin.encode(), salt=salt, n=_N, r=_R, p=_P, dklen=32)
    return f"{CURRENT}${_N}${_R}${_P}${salt.hex()}${digest.hex()}"


def is_old(stored: str | None) -> bool:
    """A PIN from before the 4-digit rule (its length is unknown)."""
    return bool(stored) and not stored.startswith(f"{CURRENT}$")


def verify_pin(pin: str, stored: str | None) -> bool:
    if not stored or not is_valid_pin(pin):
        return False
    try:
        algo, n, r, p, salt_hex, digest_hex = stored.split("$")
        if algo not in (CURRENT, OLD):
            return False
        digest = hashlib.scrypt(
            pin.encode(), salt=bytes.fromhex(salt_hex), n=int(n), r=int(r), p=int(p), dklen=32
        )
        return hmac.compare_digest(digest.hex(), digest_hex)
    except (ValueError, TypeError):
        return False


def _aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def locked_seconds_left(locked_until: datetime | None, now: datetime | None = None) -> int:
    now = now or datetime.now(timezone.utc)
    until = _aware(locked_until)
    if until is None or until <= now:
        return 0
    return int((until - now).total_seconds()) + 1


def lockout_until(now: datetime | None = None) -> datetime:
    return (now or datetime.now(timezone.utc)) + timedelta(minutes=LOCKOUT_MINUTES)
