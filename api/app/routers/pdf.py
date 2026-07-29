import re

from fastapi import APIRouter, Request, Response

from app.pdf.renderer import render_pdf
from app.schemas.invoice import RenderRequest, Totals
from app.services.totals import compute

router = APIRouter(tags=["invoice"])

_UNSAFE = re.compile(r"[^A-Za-z0-9_-]")


def safe_filename_stem(number: str) -> str:
    """Make a user-supplied invoice number safe for a Content-Disposition header.

    Dots are dropped entirely rather than allowed through: permitting them lets
    `..` survive, and the only thing a dot buys us in a filename stem is the
    risk of a misleading double extension.
    """
    stem = _UNSAFE.sub("_", number).strip("_")
    return stem[:80] or "invoice"


@router.post("/render", response_class=Response)
async def render(req: RenderRequest, request: Request) -> Response:
    """Render an invoice to PDF. The primary CTA of the whole product."""
    pdf = await render_pdf(request.app.state.browser, req.invoice, req.page_size)
    stem = safe_filename_stem(req.invoice.number)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{stem}.pdf"'},
    )


@router.post("/totals", response_model=Totals)
async def totals(req: RenderRequest) -> Totals:
    """Server-side totals.

    The editor computes optimistically for a snappy preview, but this is the
    authority — the frontend can reconcile against it so the number on screen
    can never disagree with the number in the PDF.
    """
    return compute(req.invoice)
