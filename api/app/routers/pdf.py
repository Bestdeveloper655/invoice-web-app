import re
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response

from app.auth.deps import resolve_user, token_from_request
from app.auth.rate_limit import MemoryLimiter, client_ip
from app.config import settings
from app.db import session_factory
from app.models import User
from app.pdf.renderer import render_pdf
from app.schemas.invoice import RenderRequest, Totals
from app.services.events import EventName, track
from app.services.plans import allowed_style, is_branded
from app.services.teams import account_for
from app.services.totals import compute

router = APIRouter(tags=["invoice"])

_UNSAFE = re.compile(r"[^A-Za-z0-9_-]")
_limiter = MemoryLimiter()


def safe_filename_stem(number: str) -> str:
    """Make a user-supplied invoice number safe for a Content-Disposition header.

    Dots are dropped entirely rather than allowed through: permitting them lets
    `..` survive, and the only thing a dot buys us in a filename stem is the
    risk of a misleading double extension.
    """
    stem = _UNSAFE.sub("_", number).strip("_")
    return stem[:80] or "invoice"


def pdf_response(pdf: bytes, number: str) -> Response:
    stem = safe_filename_stem(number)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{stem}.pdf"'},
    )


def limit_rendering(request: Request) -> None:
    _limiter.check(client_ip(request), settings.render_max_per_ip_per_minute)


async def _account_if_any(request: Request) -> User | None:
    """The signed-in account, without making the database a requirement.

    Guests can download a PDF with no account, and that has to keep working
    when the database is down or was never configured.
    """
    token = token_from_request(request)
    if token is None or not settings.database_configured:
        return None
    async with session_factory()() as session:
        user = await resolve_user(session, token)
        return await account_for(session, user) if user else None


@router.post(
    "/render", response_class=Response, dependencies=[Depends(limit_rendering)]
)
async def render(
    req: RenderRequest,
    request: Request,
    background: BackgroundTasks,
    user: Annotated[User | None, Depends(_account_if_any)],
) -> Response:
    """Render an invoice to PDF. The primary CTA of the whole product."""
    pdf = await render_pdf(
        request.app.state.browser,
        req.invoice,
        req.page_size,
        style=allowed_style(user, req.style),
        branded=is_branded(user),
    )
    background.add_task(track, EventName.PDF_DOWNLOADED, user.id if user else None)
    return pdf_response(pdf, req.invoice.number)


@router.post("/totals", response_model=Totals)
async def totals(req: RenderRequest) -> Totals:
    """Server-side totals.

    The editor computes optimistically for a snappy preview, but this is the
    authority — the frontend can reconcile against it so the number on screen
    can never disagree with the number in the PDF.
    """
    return compute(req.invoice)
