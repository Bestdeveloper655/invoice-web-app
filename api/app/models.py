"""SQLAlchemy models.

Two conventions run through this file:

1. **Money is BIGINT in minor units.** Never float, never NUMERIC for amounts —
   the same rule as `services/money.py`.
2. **An invoice is a snapshot.** Sender and client details are copied onto the
   invoice at save time, and totals are stored rather than recomputed. A sent
   invoice is a record of what the customer was billed; it must not change
   because a rate was edited or the totals engine was fixed afterwards.
"""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

from app.config import settings


class Base(DeclarativeBase):
    pass


def _pk() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


def _created_at() -> Mapped[datetime]:
    return mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = _pk()
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(200), default="")

    # Null for an account that has only ever signed in with Google.
    password_hash: Mapped[str | None] = mapped_column(String(255), default=None)
    auth_provider: Mapped[str] = mapped_column(String(20), default="password")

    # Sessions are JWTs, which can't be revoked once handed out. Comparing a
    # token's issue time against this is what makes a password reset actually
    # end the sessions that were open when the account was compromised.
    # Null means the password has never been changed, so nothing to reject.
    password_changed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=None
    )

    # Pro given by an admin. Kept apart from Pro that is paid for, so that a
    # cancelled subscription can't take away a gift, nor a gift hide a lapsed
    # payment. Gate on `is_pro`, never on these columns.
    plan: Mapped[str] = mapped_column(String(20), default="free")
    # Null on a pro plan means it does not expire.
    plan_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=None
    )
    # Pro paid for, and until when. Worked out from `subscriptions` whenever one
    # changes; see services/billing.py.
    paid_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=None
    )
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False)

    # The default logo for new invoices. What a saved invoice prints is its own
    # `logo_id`, so changing this does not alter invoices already sent.
    logo_data_uri: Mapped[str | None] = mapped_column(Text, default=None)

    # Default sender block, so the "From" section is prefilled on every invoice.
    sender: Mapped[dict] = mapped_column(JSONB, default=dict)

    # The number most recently used for each document type, which the next one
    # counts on from. Kept here rather than read off the newest document so that
    # deleting one does not put its number back into circulation.
    last_numbers: Mapped[dict] = mapped_column(
        JSONB, default=dict, server_default="{}"
    )

    # Set while this person works in someone else's account. Their own data stays
    # on their own row and is there again when they leave. See services/teams.py.
    team_owner_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), default=None, index=True
    )

    created_at: Mapped[datetime] = _created_at()

    @property
    def is_pro(self) -> bool:
        if self.plan == "pro" and self.plan_expires_at is None:
            return True
        ends = [self.paid_until]
        if self.plan == "pro":
            ends.append(self.plan_expires_at)
        cutoff = datetime.now(UTC) - timedelta(days=settings.plan_grace_days)
        return any(end is not None and end > cutoff for end in ends)

    @property
    def has_password(self) -> bool:
        return self.password_hash is not None

    @property
    def effective_plan(self) -> str:
        return "pro" if self.is_pro else "free"

    clients: Mapped[list[Client]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    invoices: Mapped[list[Invoice]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class Subscription(Base):
    """A paid subscription, as last reported by the payment provider.

    The provider's copy is the real one. This is what we were last told, kept so
    that a page load doesn't depend on a call to them. The row outlives the
    account: it is a record of a sale.
    """

    __tablename__ = "subscriptions"

    id: Mapped[uuid.UUID] = _pk()
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), default=None, index=True
    )
    provider: Mapped[str] = mapped_column(String(20), default="paddle")
    provider_sub_id: Mapped[str] = mapped_column(String(64), unique=True)
    provider_customer_id: Mapped[str] = mapped_column(String(64), index=True)

    # active | trialing | past_due | paused | canceled
    status: Mapped[str] = mapped_column(String(20))
    # month | year
    interval: Mapped[str] = mapped_column(String(10), default="")
    current_period_end: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=None
    )
    # Set once the customer has cancelled but has paid time left.
    ends_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=None
    )
    # When renewal first failed. The grace period runs from here.
    past_due_since: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=None
    )

    # When the provider says this state came about. Events can arrive late and
    # out of order, and an older one must not overwrite a newer.
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    raw_payload: Mapped[dict] = mapped_column(JSONB, default=dict)
    created_at: Mapped[datetime] = _created_at()


class PasswordResetToken(Base):
    """Reset tokens. Only the hash is stored; the token itself is emailed."""

    __tablename__ = "password_reset_tokens"

    id: Mapped[uuid.UUID] = _pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    token_hash: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=None
    )
    created_at: Mapped[datetime] = _created_at()


class LoginAttempt(Base):
    """One row per credential attempt, used to throttle brute force.

    In the database rather than in process memory because more than one worker
    serves these routes, and a counter each worker keeps to itself multiplies
    the real limit by the worker count.

    Successful attempts are recorded too — they are what lets a limit reset on
    a genuine sign-in, so someone who mistypes a few times and then gets it
    right is not left locked out.
    """

    __tablename__ = "login_attempts"

    id: Mapped[uuid.UUID] = _pk()
    # Not a foreign key: attempts against addresses that have no account are
    # exactly the ones worth counting.
    email: Mapped[str] = mapped_column(String(320), index=True)
    ip: Mapped[str] = mapped_column(String(45), index=True)  # 45 = max IPv6
    succeeded: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = _created_at()

    __table_args__ = (
        # The two lookups the limiter makes, both bounded by a time window.
        Index("ix_login_attempts_email_created", "email", "created_at"),
        Index("ix_login_attempts_ip_created", "ip", "created_at"),
    )


class RateEvent(Base):
    """One counted request, for limits where every attempt counts."""

    __tablename__ = "rate_events"

    id: Mapped[uuid.UUID] = _pk()
    key: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = _created_at()

    __table_args__ = (Index("ix_rate_events_key_created", "key", "created_at"),)


class Logo(Base):
    """A logo some invoice was saved with.

    Stored once per distinct image and shared between invoices: a 2 MB copy on
    every invoice row would dominate the database, while one logo per user would
    redraw old invoices whenever it changed.
    """

    __tablename__ = "logos"

    id: Mapped[uuid.UUID] = _pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE")
    )
    sha256: Mapped[str] = mapped_column(String(64))
    data_uri: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = _created_at()

    __table_args__ = (UniqueConstraint("user_id", "sha256", name="uq_logos_user_sha"),)


class Client(Base):
    """A user's customer. Never a login — see `users` for that."""

    __tablename__ = "clients"

    id: Mapped[uuid.UUID] = _pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(200))
    address: Mapped[str] = mapped_column(Text, default="")
    email: Mapped[str] = mapped_column(String(320), default="")
    phone: Mapped[str] = mapped_column(String(50), default="")
    tax_number: Mapped[str] = mapped_column(String(100), default="")
    created_at: Mapped[datetime] = _created_at()

    user: Mapped[User] = relationship(back_populates="clients")
    invoices: Mapped[list[Invoice]] = relationship(back_populates="client")

    __table_args__ = (
        # Clicking a client prefills the editor, so the list is always read
        # per-user and ordered by name.
        Index("ix_clients_user_name", "user_id", "name"),
        UniqueConstraint("user_id", "name", name="uq_clients_user_name"),
    )


class Invoice(Base):
    __tablename__ = "invoices"

    id: Mapped[uuid.UUID] = _pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    # Soft link for filtering and per-client reporting. The details the PDF
    # renders come from the `client` snapshot below, not from this row.
    client_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("clients.id", ondelete="SET NULL"), default=None, index=True
    )

    type: Mapped[str] = mapped_column(
        String(20), default="invoice", server_default="invoice"
    )
    language: Mapped[str] = mapped_column(
        String(5), default="en", server_default="en"
    )
    number: Mapped[str] = mapped_column(String(80))
    currency: Mapped[str] = mapped_column(String(3))
    issue_date: Mapped[date | None] = mapped_column(Date, default=None)
    due_date: Mapped[date | None] = mapped_column(Date, default=None)
    payment_terms: Mapped[str] = mapped_column(String(120), default="")
    po_number: Mapped[str] = mapped_column(
        String(80), default="", server_default=""
    )
    status: Mapped[str] = mapped_column(String(20), default="draft", index=True)

    # Frozen copies of both parties as printed.
    sender: Mapped[dict] = mapped_column(JSONB, default=dict)
    client_snapshot: Mapped[dict] = mapped_column(JSONB, default=dict)
    ship_to: Mapped[str] = mapped_column(Text, default="", server_default="")

    # Adjustment inputs, kept so the invoice can be reopened for editing.
    tax_type: Mapped[str] = mapped_column(String(10), default="none")
    # Wide because a flat adjustment is a whole amount in minor units.
    tax_value: Mapped[Decimal] = mapped_column(Numeric(28, 8), default=0)
    discount_type: Mapped[str] = mapped_column(String(10), default="none")
    discount_value: Mapped[Decimal] = mapped_column(Numeric(28, 8), default=0)

    # Frozen results. Never recomputed on read.
    subtotal_minor: Mapped[int] = mapped_column(BigInteger, default=0)
    discount_minor: Mapped[int] = mapped_column(BigInteger, default=0)
    tax_minor: Mapped[int] = mapped_column(BigInteger, default=0)
    shipping_minor: Mapped[int] = mapped_column(BigInteger, default=0)
    total_minor: Mapped[int] = mapped_column(BigInteger, default=0)
    amount_paid_minor: Mapped[int] = mapped_column(BigInteger, default=0)

    notes: Mapped[str] = mapped_column(Text, default="")
    terms: Mapped[str] = mapped_column(Text, default="")
    # Where the customer can pay. The user's own link from their own provider.
    payment_url: Mapped[str] = mapped_column(
        String(500), default="", server_default=""
    )

    # How it looks. Anything but the defaults only applies while on Pro.
    page_size: Mapped[str] = mapped_column(
        String(10), default="A4", server_default="A4"
    )
    style: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
    logo_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("logos.id", ondelete="SET NULL"), default=None
    )

    # Unguessable so a hosted invoice URL can't be enumerated.
    share_token: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), default=uuid.uuid4, unique=True, index=True
    )

    created_at: Mapped[datetime] = _created_at()
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    user: Mapped[User] = relationship(back_populates="invoices")
    client: Mapped[Client | None] = relationship(back_populates="invoices")
    items: Mapped[list[InvoiceItem]] = relationship(
        back_populates="invoice",
        cascade="all, delete-orphan",
        order_by="InvoiceItem.position",
    )
    logo: Mapped[Logo | None] = relationship()

    __table_args__ = (
        # The history list is "my most recent invoices", so this is the index
        # that matters most.
        Index("ix_invoices_user_created", "user_id", "created_at"),
        # Per type: an invoice and a quote may both be number 2026-001.
        UniqueConstraint(
            "user_id", "type", "number", name="uq_invoices_user_type_number"
        ),
    )


class InvoiceItem(Base):
    __tablename__ = "invoice_items"

    id: Mapped[uuid.UUID] = _pk()
    invoice_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("invoices.id", ondelete="CASCADE"), index=True
    )
    # Order is user-controlled via the reorder buttons, so it must be explicit
    # rather than inferred from insertion order.
    position: Mapped[int] = mapped_column(Integer, default=0)

    description: Mapped[str] = mapped_column(Text, default="")
    quantity: Mapped[Decimal] = mapped_column(Numeric(28, 8), default=1)
    rate_minor: Mapped[int] = mapped_column(BigInteger, default=0)
    amount_minor: Mapped[int] = mapped_column(BigInteger, default=0)

    invoice: Mapped[Invoice] = relationship(back_populates="items")


class InvoiceEmail(Base):
    """One row per invoice emailed. This is what the monthly limit counts, so it
    outlives the invoice: deleting an invoice must not hand back the allowance.
    """

    __tablename__ = "invoice_emails"

    id: Mapped[uuid.UUID] = _pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE")
    )
    invoice_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("invoices.id", ondelete="SET NULL"), default=None
    )
    recipient: Mapped[str] = mapped_column(String(320))
    created_at: Mapped[datetime] = _created_at()

    __table_args__ = (Index("ix_invoice_emails_user_created", "user_id", "created_at"),)


class RecurringSchedule(Base):
    """Makes a copy of an invoice on a cadence, and can email it.

    See services/recurring.py for how the dates are worked out and what stops
    the same period being billed twice.
    """

    __tablename__ = "recurring_schedules"

    id: Mapped[uuid.UUID] = _pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    source_invoice_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("invoices.id", ondelete="CASCADE")
    )

    frequency: Mapped[str] = mapped_column(
        String(20)
    )  # weekly|monthly|quarterly|yearly
    # Each date is counted from the first, not from the one before, so a schedule
    # that starts on the 31st returns to the 31st after a short month.
    starts_on: Mapped[date] = mapped_column(Date, server_default=func.current_date())
    runs: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    next_run_at: Mapped[date] = mapped_column(Date, index=True)
    last_run_at: Mapped[date | None] = mapped_column(Date, default=None)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Blank means make the invoice but leave sending it to the user.
    email_to: Mapped[str] = mapped_column(String(320), default="", server_default="")
    # Why the last run didn't go to plan, in words for the user.
    last_error: Mapped[str | None] = mapped_column(Text, default=None)
    created_at: Mapped[datetime] = _created_at()

    source: Mapped[Invoice] = relationship()


class ApiKey(Base):
    """A key for the public API. Only its hash is stored."""

    __tablename__ = "api_keys"

    id: Mapped[uuid.UUID] = _pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(80))
    # The first few characters, so a user can tell their keys apart.
    prefix: Mapped[str] = mapped_column(String(20))
    key_hash: Mapped[str] = mapped_column(String(64), unique=True)
    last_used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=None
    )
    created_at: Mapped[datetime] = _created_at()


class TeamInvite(Base):
    """An invitation to work in someone's account. Deleted once accepted."""

    __tablename__ = "team_invites"

    id: Mapped[uuid.UUID] = _pk()
    owner_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE")
    )
    email: Mapped[str] = mapped_column(String(320))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created_at()

    __table_args__ = (
        UniqueConstraint("owner_id", "email", name="uq_team_invites_owner_email"),
    )


class Event(Base):
    """Something worth counting: a signup, a download. Never what was in it."""

    __tablename__ = "events"

    id: Mapped[uuid.UUID] = _pk()
    name: Mapped[str] = mapped_column(String(40))
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), default=None
    )
    created_at: Mapped[datetime] = _created_at()

    __table_args__ = (Index("ix_events_name_created", "name", "created_at"),)


class AiUsageLog(Base):
    """Per-call ledger for AI spend.

    Written even when a call fails: a refused or errored request can still
    consume input tokens, and an unrecorded cost is one you cannot explain
    when the bill arrives. The quota is counted from these rows too.
    """

    __tablename__ = "ai_usage_log"

    id: Mapped[uuid.UUID] = _pk()
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), default=None
    )
    feature: Mapped[str] = mapped_column(String(40))  # see app/routers/ai.py
    model: Mapped[str] = mapped_column(String(60))
    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    # Written at call time from the rate for that model. Not derived on read —
    # model prices change, and last month's numbers must not move.
    cost_usd: Mapped[Decimal] = mapped_column(Numeric(12, 6), default=0)
    succeeded: Mapped[bool] = mapped_column(Boolean, default=True)
    error: Mapped[str | None] = mapped_column(Text, default=None)
    created_at: Mapped[datetime] = _created_at()

    __table_args__ = (
        # Both dashboard queries: spend over time, and spend per user.
        Index("ix_ai_usage_created", "created_at"),
        Index("ix_ai_usage_user_created", "user_id", "created_at"),
    )
