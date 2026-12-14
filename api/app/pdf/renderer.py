"""HTML -> PDF via headless Chromium.

The template shares its stylesheet with the web preview (see
templates/invoice.css), so the two can only differ in markup.
"""

import asyncio
from decimal import Decimal
from functools import partial
from pathlib import Path
from urllib.parse import urlsplit

from jinja2 import Environment, FileSystemLoader, select_autoescape
from markupsafe import Markup
from playwright.async_api import Browser

from app.config import settings
from app.schemas.invoice import Invoice, Party, Style, Totals
from app.services.documents import labels
from app.services.money import format_amount
from app.services.totals import compute

_TEMPLATES = Path(__file__).parent.parent / "templates"
_env = Environment(
    loader=FileSystemLoader(_TEMPLATES),
    autoescape=select_autoescape(["html"]),
)
_CSS = Markup((_TEMPLATES / "invoice.css").read_text())

# The @page rule in the template owns the margins; Chromium's must be zero or
# the two stack and the content sits too far inside the page.
_NO_MARGIN = {"top": "0", "bottom": "0", "left": "0", "right": "0"}

# Each render holds a Chromium page open. Beyond this many, wait in line
# instead of exhausting the machine's memory.
_slots = asyncio.Semaphore(settings.render_concurrency)


def _quantity(value: Decimal) -> str:
    """Trim trailing zeros: 3.00 -> '3', 1.50 -> '1.5', 17.0000 -> '17'."""
    trimmed = value.normalize()
    return f"{trimmed:f}"


def _party_lines(party: Party) -> str:
    parts = [party.address, party.email, party.phone, party.tax_number]
    return "\n".join(p for p in parts if p)


def on_accent(accent: str) -> str:
    """Black or white text, whichever is readable on the accent colour.

    Mirrored by `onAccent` in web/src/lib/invoice/style.ts.
    """
    r, g, b = (int(accent[i : i + 2], 16) for i in (1, 3, 5))
    return "#111113" if (r * 299 + g * 587 + b * 114) / 1000 > 150 else "#ffffff"


def render_html(
    inv: Invoice,
    *,
    style: Style | None = None,
    branded: bool = True,
    totals: Totals | None = None,
) -> str:
    style = style or Style()
    return _env.get_template("invoice.html").render(
        inv=inv,
        t=totals or compute(inv),
        w=labels(inv.language, inv.type),
        pay_host=urlsplit(inv.payment_url).hostname,
        css=_CSS,
        style=style,
        on_accent=on_accent(style.accent),
        branded=branded,
        product=settings.default_from_name,
        fmt=partial(format_amount, currency=inv.currency),
        qty=_quantity,
        lines=_party_lines,
    )


async def render_pdf(
    browser: Browser,
    inv: Invoice,
    page_size: str,
    *,
    style: Style | None = None,
    branded: bool = True,
    totals: Totals | None = None,
) -> bytes:
    """`totals` is passed for a saved invoice, so a document that was already
    sent keeps its stored figures instead of being recalculated."""
    html = render_html(inv, style=style, branded=branded, totals=totals)
    async with _slots:
        # No network and no scripts. The page is built from user input and
        # needs neither; the schema already refuses a logo that is a URL, and
        # this holds even if something gets past it.
        context = await browser.new_context(offline=True, java_script_enabled=False)
        try:
            page = await context.new_page()
            page.set_default_timeout(settings.pdf_timeout_ms)
            await page.set_content(html, wait_until="load")
            return await page.pdf(
                format=page_size, print_background=True, margin=_NO_MARGIN
            )
        finally:
            await context.close()
