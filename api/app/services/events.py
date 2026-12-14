"""Counting what people do, for the admin dashboard.

Names and times only. This is here as well as any website analytics because
those miss visitors who block them, and can't tell a free account from a guest.
"""

from __future__ import annotations

import logging
import uuid
from enum import StrEnum

from app.config import settings
from app.db import session_factory
from app.models import Event

logger = logging.getLogger(__name__)


class EventName(StrEnum):
    SIGNUP = "signup"
    PDF_DOWNLOADED = "pdf_downloaded"
    DOCUMENT_SAVED = "document_saved"
    DOCUMENT_EMAILED = "document_emailed"
    LINK_OPENED = "link_opened"
    UPGRADED = "upgraded"


async def track(name: EventName, user_id: uuid.UUID | None = None) -> None:
    """Record an event on its own connection. Never raises: a count that fails
    must not take down the download it was counting. Run it in the background."""
    if not settings.database_configured:
        return
    try:
        async with session_factory()() as session:
            session.add(Event(name=name.value, user_id=user_id))
            await session.commit()
    except Exception:
        logger.warning("Could not record event %s", name, exc_info=True)
