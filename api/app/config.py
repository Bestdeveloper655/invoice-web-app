from typing import Literal
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# libpq query parameters that asyncpg does not accept. Neon's copy-paste string
# includes them, so they are stripped and replaced with asyncpg's own `ssl`.
_LIBPQ_ONLY = {"sslmode", "channel_binding", "target_session_attrs", "options"}


def normalize_database_url(url: str) -> str:
    """Accept Neon's connection string verbatim and make it asyncpg-safe.

    Neon hands you `postgresql://...?sslmode=require&channel_binding=require`.
    asyncpg needs the `+asyncpg` dialect and rejects both of those parameters,
    so translate rather than asking anyone to remember the difference.
    """
    if not url:
        return url

    url = url.strip().strip("'\"")
    parts = urlsplit(url)

    scheme = parts.scheme
    if scheme in {"postgres", "postgresql"}:
        scheme = "postgresql+asyncpg"

    if scheme == "postgresql+asyncpg":
        params = [(k, v) for k, v in parse_qsl(parts.query) if k not in _LIBPQ_ONLY]
        # Neon requires TLS; asyncpg spells it `ssl`, not `sslmode`.
        if not any(k == "ssl" for k, _ in params):
            params.append(("ssl", "require"))
        parts = parts._replace(query=urlencode(params))

    return urlunsplit(parts._replace(scheme=scheme))


_INSECURE_SECRETS = {"", "change-me", "dev-only-insecure-secret"}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Invoice API"
    cors_origins: list[str] = ["http://localhost:3000"]
    pdf_timeout_ms: int = 15_000

    # Neon Postgres. Must use the asyncpg scheme:
    #   postgresql+asyncpg://user:pass@host.neon.tech/db?sslmode=require
    database_url: str = ""

    # Signs session tokens. Rotating this logs everyone out.
    jwt_secret: str = "dev-only-insecure-secret"
    jwt_algorithm: str = "HS256"
    access_token_ttl_hours: int = 24 * 7

    # Cookie flags. Left unset, `secure` follows APP_BASE_URL: on for https, off
    # for http so login still works on localhost. Read `use_secure_cookies`.
    cookie_name: str = "invoice_session"
    cookie_secure: bool | None = None
    cookie_domain: str | None = None

    # Where the app is served, used to build the link in a reset email. It has
    # to be configured rather than read off the request: trusting the Host
    # header lets an attacker point the link at their own server.
    app_base_url: str = "http://localhost:3000"

    # Short on purpose. A reset link is a bearer credential sitting in an inbox,
    # so its useful life should be about as long as it takes to read the mail.
    reset_token_ttl_minutes: int = 60

    # Ignore repeat requests inside this window, so the endpoint can't be used
    # to flood someone's inbox or fill the token table.
    reset_resend_seconds: int = 60

    # Brute-force limits on the credential routes, counted over a rolling
    # window. Two separate ceilings because they stop different attacks: the
    # per-email one stops guessing at a single account, the per-IP one stops
    # spraying one common password across many accounts, which never trips a
    # per-account counter at all.
    login_window_minutes: int = 15
    login_max_per_email: int = 8
    login_max_per_ip: int = 30

    # AI extraction. Empty key disables the feature rather than failing at
    # request time — the endpoints report it as unconfigured.
    anthropic_api_key: str = ""
    ai_model: str = "claude-opus-5-5"
    # Covers the model's thinking as well as its answer, so it has to be well
    # above what the JSON alone needs or a long invoice is cut off mid-way.
    ai_max_tokens: int = 16_000
    ai_timeout_seconds: float = 120.0
    # A taster for free accounts, counted over the life of the account. Pro gets
    # a monthly cap high enough to never notice and low enough to stop abuse.
    ai_free_lifetime_quota: int = 3
    ai_pro_monthly_quota: int = 100
    # Free accounts' monthly allowance for "Improve" and reminder drafts, kept
    # apart from their few lifetime invoice readings.
    ai_free_assist_monthly_quota: int = 20
    ai_max_per_minute: int = 5
    ai_max_text_chars: int = 2_000
    # Uploads are read fully into memory and base64'd for the API, so this caps
    # memory per request as much as it caps cost.
    ai_max_upload_bytes: int = 10 * 1024 * 1024

    # Plan limits.
    free_history_limit: int = 3
    free_emails_per_month: int = 5
    pro_emails_per_month: int = 200
    # People a Pro account can add, besides its owner.
    team_member_limit: int = 5
    team_invite_ttl_days: int = 7
    api_max_per_minute: int = 60
    # How often to look for recurring invoices that are due. They are dated by
    # the day, so this only decides how early in the day they appear. Each look
    # wakes a sleeping Neon database, which is why it isn't every minute. 0 turns
    # it off, for running `python -m app.cli run-recurring` from cron instead.
    recurring_poll_minutes: int = 60
    # How often to delete old sign-in attempts, rate-limit records, used reset
    # links and old invites. 0 turns it off, for `python -m app.cli purge` instead.
    cleanup_every_hours: int = 24
    # How long Pro keeps working after it expires, so a failed card payment does
    # not lock someone out the same day.
    plan_grace_days: int = 3

    # Abuse limits on routes that need no account.
    signup_max_per_ip_per_hour: int = 10
    reset_max_per_ip_per_hour: int = 20
    render_max_per_ip_per_minute: int = 30
    # Each render holds a Chromium page. More than this queue instead.
    render_concurrency: int = 4

    # Google sign-in. Both blank hides the button. The redirect URI to register
    # with Google is APP_BASE_URL + /api/auth/google/callback.
    google_client_id: str = ""
    google_client_secret: str = ""

    # Who sells Pro: "stripe" or "paddle". Blank follows whichever is set up, and
    # with neither Pro is not for sale: the app works as normal and an admin can
    # still grant it. This only decides where new customers go. Existing ones stay
    # with whoever they signed up through, so keep that provider's keys in place.
    billing_provider: str = ""

    # Stripe. Run `python -m app.cli setup-stripe` to make the product and prices.
    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""
    # Who deals with sales tax. "managed" makes Stripe the seller, which registers
    # and pays it for you, for a further fee; Stripe has to approve the account.
    # "automatic" has Stripe work it out where you have registered, and you pay it
    # over. "none" adds no tax. Managed is the default because we sell worldwide,
    # and because an account without approval then can't sell at all, rather than
    # selling with nobody looking after the tax.
    stripe_tax: Literal["none", "automatic", "managed"] = "managed"

    # Paddle. All six or none. Whether this is Paddle's sandbox or the real thing
    # follows from the key itself.
    paddle_api_key: str = ""
    paddle_client_token: str = ""
    paddle_webhook_secret: str = ""
    # The product every Pro price belongs to. Entitlement follows the product, so
    # that changing a price doesn't cut off people still paying the old one.
    paddle_product_id: str = ""
    paddle_price_monthly: str = ""
    paddle_price_yearly: str = ""

    # Error tracking. Blank disables it.
    sentry_dsn: str = ""

    # How many proxies add an entry to X-Forwarded-For on the way here. 0 means
    # take the client address from the socket. See .env.example for how to count.
    #
    # This must match the deployment: too high and a client can spoof its way
    # past the limiter by sending its own X-Forwarded-For, too low and every
    # request appears to come from the proxy, so one user's failures throttle
    # everyone.
    trusted_proxy_hops: int = 0

    # Leave unset and the backend follows the credentials: Resend once a key
    # and sender are configured, console until then. Set it explicitly to
    # "console" to keep mail off the wire even with a key present — useful in
    # staging, where real reset emails to real addresses are rarely wanted.
    mail_backend: str = ""

    resend_api_key: str = ""
    # On a domain verified in Resend. Any other is refused with a 403, however
    # valid the key is.
    default_from_email: str = ""
    default_from_name: str = "InvoiceKite"
    mail_timeout_seconds: float = 10.0

    @field_validator("database_url")
    @classmethod
    def _normalize(cls, v: str) -> str:
        return normalize_database_url(v)

    @model_validator(mode="after")
    def _refuse_default_secret_in_production(self):
        """Anyone can read the default secret in this file and sign themselves
        in as any user with it, so a public deployment must not start on it."""
        if self.is_public and (
            self.jwt_secret in _INSECURE_SECRETS or len(self.jwt_secret) < 32
        ):
            raise ValueError(
                "JWT_SECRET must be set to a random value of 32+ characters when "
                "APP_BASE_URL is https. See api/.env.example."
            )
        return self

    @model_validator(mode="after")
    def _paddle_is_all_or_nothing(self):
        """A half-configured checkout would take money and not deliver, or
        deliver without taking money, so refuse to start on one."""
        values = {
            "PADDLE_API_KEY": self.paddle_api_key,
            "PADDLE_CLIENT_TOKEN": self.paddle_client_token,
            "PADDLE_WEBHOOK_SECRET": self.paddle_webhook_secret,
            "PADDLE_PRODUCT_ID": self.paddle_product_id,
            "PADDLE_PRICE_MONTHLY": self.paddle_price_monthly,
            "PADDLE_PRICE_YEARLY": self.paddle_price_yearly,
        }
        missing = [name for name, value in values.items() if not value]
        if missing and len(missing) < len(values):
            raise ValueError(f"Paddle is only partly set up. Missing: {', '.join(missing)}")
        if self.paddle_configured and self.paddle_sandbox != (
            self.paddle_client_token.startswith("test_")
        ):
            raise ValueError(
                "PADDLE_API_KEY and PADDLE_CLIENT_TOKEN are from different places: "
                "one is Paddle's sandbox and the other is live."
            )
        return self

    @model_validator(mode="after")
    def _provider_is_usable(self):
        ready = {"stripe": self.stripe_configured, "paddle": self.paddle_configured}
        if self.billing_provider and not ready.get(self.billing_provider):
            raise ValueError(
                f"BILLING_PROVIDER is {self.billing_provider!r}, which isn't set up. "
                "Use 'stripe' or 'paddle', and fill in its settings."
            )
        if not self.billing_provider and all(ready.values()):
            raise ValueError(
                "Stripe and Paddle are both set up. Set BILLING_PROVIDER to the one "
                "new customers should use."
            )
        return self

    @property
    def stripe_configured(self) -> bool:
        # Without the webhook secret we would take money and never hear about it.
        return bool(self.stripe_secret_key and self.stripe_webhook_secret)

    @property
    def paddle_configured(self) -> bool:
        return bool(self.paddle_api_key)

    @property
    def selling_with(self) -> str | None:
        """Who new customers pay through, or None if Pro isn't for sale."""
        if self.billing_provider:
            return self.billing_provider
        if self.stripe_configured:
            return "stripe"
        return "paddle" if self.paddle_configured else None

    @property
    def paddle_sandbox(self) -> bool:
        return not self.paddle_api_key.startswith("pdl_live_")

    @property
    def is_public(self) -> bool:
        return self.app_base_url.startswith("https://")

    @property
    def use_secure_cookies(self) -> bool:
        return self.is_public if self.cookie_secure is None else self.cookie_secure

    @property
    def google_configured(self) -> bool:
        return bool(self.google_client_id and self.google_client_secret)

    @property
    def database_configured(self) -> bool:
        return bool(self.database_url)

    @property
    def resolved_mail_backend(self) -> str:
        """Which backend actually runs. Never read `mail_backend` directly."""
        if self.mail_backend:
            return self.mail_backend
        if self.resend_api_key and self.default_from_email:
            return "resend"
        return "console"


settings = Settings()
