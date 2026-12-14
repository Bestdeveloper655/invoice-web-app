"""Teams.

A team is people working inside one Pro account. There is no separate team
object: the account that owns the invoices is the owner's, and a member's
`team_owner_id` points at it. Routes that touch invoices, clients or limits ask
for the `Account` dependency, which is the owner when a member calls, so every
existing "filter by user id" rule keeps working unchanged.

A member's own invoices stay on their own row, out of sight, and are back as
soon as they leave. If the owner's Pro ends, members drop back to their own
accounts until it is renewed.
"""

from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import User


async def account_for(session: AsyncSession, user: User) -> User:
    """Whose invoices this person is working on: their own, or their team's."""
    if user.team_owner_id is None:
        return user
    owner = await session.get(User, user.team_owner_id)
    return owner if owner is not None and owner.is_pro else user
