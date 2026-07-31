"""Password hashing and JWT issuing.

Argon2id for passwords, per the spec's argon2/bcrypt requirement. HS256 JWTs
for sessions — symmetric is right here because the same service both issues and
verifies them.
"""

from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import NamedTuple

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.config import settings

_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    if not password_hash:
        return False
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def needs_rehash(password_hash: str) -> bool:
    """True when argon2's parameters have moved on since this hash was made."""
    try:
        return _hasher.check_needs_rehash(password_hash)
    except InvalidHashError:
        return False


def create_access_token(user_id: uuid.UUID) -> str:
    now = datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "iat": int(now.timestamp()),
        "exp": int(
            (now + timedelta(hours=settings.access_token_ttl_hours)).timestamp()
        ),
        # A fresh id per token, so a specific session could be revoked later
        # without invalidating every token for that user.
        "jti": secrets.token_urlsafe(16),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


class TokenClaims(NamedTuple):
    user_id: uuid.UUID
    issued_at: datetime


def decode_access_token(token: str) -> TokenClaims | None:
    """Return the token's claims, or None if it is invalid or expired.

    `issued_at` comes back because expiry alone is not enough to end a session.
    A JWT is self-contained, so the only way to reject one already in the wild
    is to compare when it was issued against something on the user — see
    `password_changed_at`.
    """
    try:
        payload = jwt.decode(
            token, settings.jwt_secret, algorithms=[settings.jwt_algorithm]
        )
        return TokenClaims(
            user_id=uuid.UUID(payload["sub"]),
            issued_at=datetime.fromtimestamp(payload["iat"], tz=UTC),
        )
    except (jwt.InvalidTokenError, KeyError, ValueError, TypeError, OSError):
        return None


def new_reset_token() -> tuple[str, str]:
    """Return (token to hand out, hash to store).

    Only the hash is persisted — a leaked database dump then can't be used to
    reset anyone's password.
    """
    token = secrets.token_urlsafe(32)
    return token, hashlib.sha256(token.encode()).hexdigest()


def hash_reset_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()
