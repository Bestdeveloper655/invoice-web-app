from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import field_validator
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

    # Cookie flags. `secure` must be True in production (HTTPS only); it is
    # False by default so login works over plain http on localhost.
    cookie_name: str = "invoice_session"
    cookie_secure: bool = False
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

    # "console" writes the link to the server log; there is no email provider
    # wired up yet. See app/services/mailer.py.
    mail_backend: str = "console"

    @field_validator("database_url")
    @classmethod
    def _normalize(cls, v: str) -> str:
        return normalize_database_url(v)

    @property
    def database_configured(self) -> bool:
        return bool(self.database_url)


settings = Settings()
