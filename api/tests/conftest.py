"""Fixtures for tests that need a real database.

Set TEST_DATABASE_URL to run them; they are skipped without it:

    createdb invoice_test
    TEST_DATABASE_URL='postgresql://localhost/invoice_test?ssl=disable' pytest

The schema is dropped and rebuilt, so never point it at a database you need.
"""

from __future__ import annotations

import os
import uuid
from types import SimpleNamespace

import httpx
import pytest
from sqlalchemy import delete, update

from app import db, main
from app.config import normalize_database_url, settings
from app.models import Base, LoginAttempt, RateEvent, User

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL", "")


@pytest.fixture
async def database(monkeypatch):
    if not TEST_DATABASE_URL:
        pytest.skip("TEST_DATABASE_URL is not set")
    monkeypatch.setattr(
        settings, "database_url", normalize_database_url(TEST_DATABASE_URL)
    )
    monkeypatch.setattr(settings, "app_base_url", "http://localhost:3000")
    await db.dispose_engine()
    async with db.engine().begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    yield
    await db.dispose_engine()


@pytest.fixture
def rendered(monkeypatch):
    """Replace Chromium. Returns the arguments of each render."""
    calls: list[SimpleNamespace] = []

    async def fake(browser, invoice, page_size, **kwargs):
        calls.append(SimpleNamespace(invoice=invoice, page_size=page_size, **kwargs))
        return b"%PDF-fake"

    for module in ("routers.pdf", "routers.share", "routers.public_api", "services.delivery"):
        monkeypatch.setattr(f"app.{module}.render_pdf", fake)
    main.app.state.browser = None
    return calls


@pytest.fixture
async def client_for(database, rendered):
    """Make API clients, each with its own cookies."""
    opened: list[httpx.AsyncClient] = []

    def make() -> httpx.AsyncClient:
        client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=main.app), base_url="http://test"
        )
        opened.append(client)
        return client

    yield make
    for client in opened:
        await client.aclose()


@pytest.fixture
def sign_up(client_for):
    """Create an account and return its signed-in client."""

    async def make(*, pro: bool = False, admin: bool = False) -> httpx.AsyncClient:
        client = client_for()
        email = f"{uuid.uuid4().hex}@example.com"
        response = await client.post(
            "/auth/signup", json={"email": email, "password": "correct-horse"}
        )
        assert response.status_code == 201, response.text
        client.email = email  # type: ignore[attr-defined]
        await set_user(email, plan="pro" if pro else "free", is_admin=admin)
        await reset_limits()
        return client

    return make


async def set_user(email: str, **values) -> None:
    async with db.session_factory()() as session:
        await session.execute(update(User).where(User.email == email).values(**values))
        await session.commit()


async def reset_limits() -> None:
    async with db.session_factory()() as session:
        await session.execute(delete(RateEvent))
        await session.execute(delete(LoginAttempt))
        await session.commit()


def invoice(**overrides) -> dict:
    return {
        "number": "INV-0001",
        "currency": "USD",
        "issue_date": "2026-01-10",
        "due_date": "2026-01-25",
        "sender": {"name": "Acme Studio"},
        "client": {"name": "Malik Traders"},
        "items": [{"description": "Design", "quantity": "2", "rate_minor": 15000}],
        "tax": {"type": "percent", "value": "10"},
        **overrides,
    }
