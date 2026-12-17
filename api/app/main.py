import asyncio
import logging
from contextlib import asynccontextmanager

import sentry_sdk
from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware
from playwright.async_api import async_playwright
from sqlalchemy import select

from app.config import settings
from app.db import dispose_engine, session_factory
from app.routers import (
    account,
    admin,
    ai,
    auth,
    billing,
    clients,
    google,
    invoices,
    pdf,
    public_api,
    recurring,
    share,
    team,
)
from app.services.cleanup import run_daily as clean_up_daily
from app.services.recurring import run_forever

if settings.sentry_dsn:
    # No personal data: request bodies here are people's invoices.
    sentry_sdk.init(
        dsn=settings.sentry_dsn,
        send_default_pii=False,
        max_request_body_size="never",
        include_local_variables=False,
    )

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """One browser per process, a fresh context per request.

    Launching Chromium costs 1-2s. Doing it per request would put that floor
    under every PDF download; the spec budgets under 5s for the whole thing.
    """
    if settings.is_public and settings.trusted_proxy_hops == 0:
        logger.warning(
            "TRUSTED_PROXY_HOPS is 0 on a public site. Every visitor arrives "
            "through the web app, so they all share one address and one person "
            "can use up the login limit for everyone. See .env.example."
        )
    playwright = await async_playwright().start()
    app.state.browser = await playwright.chromium.launch(args=["--no-sandbox"])
    timers = []
    if settings.database_configured and settings.recurring_poll_minutes > 0:
        timers.append(asyncio.create_task(run_forever(app.state.browser)))
    if settings.database_configured and settings.cleanup_every_hours > 0:
        timers.append(asyncio.create_task(clean_up_daily()))
    try:
        yield
    finally:
        for timer in timers:
            timer.cancel()
        await asyncio.gather(*timers, return_exceptions=True)
        await app.state.browser.close()
        await playwright.stop()
        await dispose_engine()


app = FastAPI(title=settings.app_name, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    # Required for the session cookie to be sent cross-origin from the Next.js
    # dev server. Note this forbids a wildcard origin — hence the explicit list.
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for module in (
    auth,
    google,
    account,
    team,
    pdf,
    invoices,
    share,
    clients,
    recurring,
    ai,
    billing,
    admin,
    public_api,
):
    app.include_router(module.router)
app.include_router(public_api.keys)


@app.get("/config")
async def public_config() -> dict:
    """Which optional features this server has credentials for, so the web app
    can leave out buttons that would only lead to an error."""
    return {
        "google": settings.google_configured,
        "email": settings.resolved_mail_backend == "resend",
    }


@app.get("/health")
async def health() -> dict:
    return {"status": "ok", "browser": app.state.browser.is_connected()}


@app.get("/ready")
async def ready(response: Response) -> dict:
    """For an uptime monitor: 503 unless the browser and database both work.

    Separate from /health, which a host uses to decide whether to restart the
    process. Restarting doesn't fix a database that is down.
    """
    database = False
    if settings.database_configured:
        try:
            async with asyncio.timeout(10), session_factory()() as session:
                await session.execute(select(1))
            database = True
        except Exception:
            logger.warning("Readiness check could not reach the database", exc_info=True)
    browser = app.state.browser.is_connected()
    if not (database and browser):
        response.status_code = 503
    return {"browser": browser, "database": database}
