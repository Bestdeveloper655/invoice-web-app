"""Unit tests for hashing and tokens.

These deliberately avoid the database so they run in CI without Neon
credentials. The signup/login round trip is covered by integration testing
against the real database.
"""

import uuid
from datetime import UTC, datetime, timedelta

from app.auth.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    hash_reset_token,
    new_reset_token,
    verify_password,
)
from app.config import normalize_database_url


def test_password_hash_is_argon2id():
    assert hash_password("correct-horse-battery").startswith("$argon2id$")


def test_hash_is_salted_so_same_password_differs():
    a = hash_password("same-password")
    b = hash_password("same-password")
    assert a != b
    assert verify_password("same-password", a)
    assert verify_password("same-password", b)


def test_verify_rejects_wrong_password():
    assert not verify_password("wrong", hash_password("right"))


def test_verify_rejects_missing_hash():
    # Guards the OAuth-only case, where password_hash is null.
    assert not verify_password("anything", None)


def test_verify_rejects_garbage_hash():
    assert not verify_password("anything", "not-a-hash")


def test_token_round_trip():
    user_id = uuid.uuid4()
    claims = decode_access_token(create_access_token(user_id))
    assert claims is not None
    assert claims.user_id == user_id


def test_token_reports_when_it_was_issued():
    """`issued_at` is what lets a password reset invalidate open sessions, so
    it has to survive the round trip and be timezone-aware."""
    before = datetime.now(UTC)
    claims = decode_access_token(create_access_token(uuid.uuid4()))
    assert claims is not None
    assert claims.issued_at.tzinfo is not None
    # Whole-second `iat` can round down below `before`; a second covers it.
    assert before - timedelta(seconds=1) <= claims.issued_at <= datetime.now(UTC)


def test_token_without_issued_at_is_rejected():
    """A token missing `iat` can't be checked against `password_changed_at`,
    so it must not be treated as a valid session."""
    import jwt

    from app.config import settings

    forged = jwt.encode(
        {"sub": str(uuid.uuid4())}, settings.jwt_secret, algorithm="HS256"
    )
    assert decode_access_token(forged) is None


def test_tampered_token_is_rejected():
    token = create_access_token(uuid.uuid4())
    assert decode_access_token(token[:-2] + "xx") is None


def test_garbage_token_is_rejected():
    assert decode_access_token("not.a.token") is None
    assert decode_access_token("") is None


def test_token_signed_with_other_secret_is_rejected():
    import jwt

    forged = jwt.encode(
        {"sub": str(uuid.uuid4())}, "attacker-secret", algorithm="HS256"
    )
    assert decode_access_token(forged) is None


def test_reset_token_stores_only_the_hash():
    token, stored = new_reset_token()
    assert token != stored
    assert hash_reset_token(token) == stored


class TestDatabaseUrlNormalisation:
    """Neon's copy-paste string must work verbatim."""

    def test_adds_asyncpg_dialect(self):
        out = normalize_database_url("postgresql://u:p@h.neon.tech/db")
        assert out.startswith("postgresql+asyncpg://")

    def test_strips_libpq_only_params(self):
        out = normalize_database_url(
            "postgresql://u:p@h.neon.tech/db?sslmode=require&channel_binding=require"
        )
        assert "sslmode" not in out
        assert "channel_binding" not in out

    def test_forces_tls(self):
        out = normalize_database_url("postgresql://u:p@h.neon.tech/db")
        assert "ssl=require" in out

    def test_strips_surrounding_quotes(self):
        out = normalize_database_url("'postgresql://u:p@h.neon.tech/db'")
        assert out.startswith("postgresql+asyncpg://u:p@")

    def test_postgres_scheme_alias(self):
        assert normalize_database_url("postgres://u:p@h/db").startswith(
            "postgresql+asyncpg://"
        )

    def test_empty_stays_empty(self):
        assert normalize_database_url("") == ""
