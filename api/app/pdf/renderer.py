"""HTML -> PDF via headless Chromium.

The Jinja template here is interim. When the Next.js editor exists, `render_html`
gets replaced by Playwright navigating to the app's /print route, so one React
component drives both the live preview and the PDF. That swap touches only this
file — nothing else knows how the PDF is produced.
"""

from decimal import Decimal
from functools import partial
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, select_autoescape
from playwright.async_api import Browser

from app.config import settings
from app.schemas.invoice import Invoice, Party
from app.services.money import format_amount
from app.services.totals import compute

_env = Environment(
    loader=FileSystemLoader(Path(__file__).parent.parent / "templates"),
    autoescape=select_autoescape(["html"]),
)

# The @page rule in the template owns the margins; Chromium's must be zero or
# the two stack and the content sits too far inside the page.
_NO_MARGIN = {"top": "0", "bottom": "0", "left": "0", "right": "0"}


def _quantity(value: Decimal) -> str:
    """Trim trailing zeros: 3.00 -> '3', 1.50 -> '1.5'."""
    trimmed = value.normalize()
    return f"{trimmed:f}"


def _percent(value: Decimal) -> str:
    """Same trimming for a tax/discount rate: 17.0000 -> '17'."""
    return _quantity(value)


def _party_lines(party: Party) -> str:
    parts = [party.address, party.email, party.phone, party.tax_number]
    return "\n".join(p for p in parts if p)


def render_html(inv: Invoice) -> str:
    return _env.get_template("invoice.html").render(
        inv=inv,
        t=compute(inv),
        fmt=partial(format_amount, currency=inv.currency),
        qty=_quantity,
        pct=_percent,
        lines=_party_lines,
    )


async def render_pdf(browser: Browser, inv: Invoice, page_size: str) -> bytes:
    context = await browser.new_context()
    try:
        page = await context.new_page()
        page.set_default_timeout(settings.pdf_timeout_ms)
        await page.set_content(render_html(inv), wait_until="networkidle")
        return await page.pdf(
            format=page_size, print_background=True, margin=_NO_MARGIN
        )
    finally:
        await context.close()
