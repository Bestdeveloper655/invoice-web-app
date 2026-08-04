from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from playwright.async_api import async_playwright

from app.config import settings
from app.db import dispose_engine
from app.routers import ai, auth, pdf


@asynccontextmanager
async def lifespan(app: FastAPI):
    """One browser per process, a fresh context per request.

    Launching Chromium costs 1-2s. Doing it per request would put that floor
    under every PDF download; the spec budgets under 5s for the whole thing.
    """
    playwright = await async_playwright().start()
    app.state.browser = await playwright.chromium.launch(args=["--no-sandbox"])
    try:
        yield
    finally:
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

app.include_router(auth.router)
app.include_router(pdf.router)
app.include_router(ai.router)


@app.get("/health")
async def health() -> dict:
    return {"status": "ok", "browser": app.state.browser.is_connected()}
