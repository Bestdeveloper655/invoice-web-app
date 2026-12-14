from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi import (
    APIRouter,
    BackgroundTasks,
    HTTPException,
    Request,
    Response,
    status,
)
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.deps import CurrentUser, SessionDep
from app.auth.rate_limit import (
    clear_failures,
    client_ip,
    enforce_login_limit,
    enforce_rate,
    record_attempt,
)
from app.auth.security import (
    hash_password,
    hash_reset_token,
    needs_rehash,
    new_reset_token,
    verify_password,
)
from app.auth.session import clear_session_cookie, set_session_cookie
from app.config import settings
from app.models import PasswordResetToken, User
from app.schemas.auth import (
    ForgotPasswordRequest,
    LoginRequest,
    ResetPasswordRequest,
    ResetTokenStatus,
    SignupRequest,
    UpdateProfileRequest,
    UserOut,
)
from app.schemas.invoice import Party
from app.services.events import EventName, track
from app.services.mailer import send_password_reset
from app.services.teams import account_for

router = APIRouter(prefix="/auth", tags=["auth"])


async def _profile(session: AsyncSession, user: User) -> UserOut:
    account = await account_for(session, user)
    return UserOut(
        id=user.id,
        email=user.email,
        name=user.name,
        plan=account.effective_plan,
        is_admin=user.is_admin,
        has_password=user.has_password,
        logo_data_uri=account.logo_data_uri,
        sender=Party(**(account.sender or {})),
        team_owner=None
        if account is user
        else (account.sender or {}).get("name") or account.name or account.email,
    )


@router.post("/signup", response_model=UserOut, status_code=status.HTTP_201_CREATED)
async def signup(
    body: SignupRequest,
    request: Request,
    response: Response,
    background: BackgroundTasks,
    session: SessionDep,
):
    # Accounts carry free AI and email allowances, so unlimited signups would
    # make both unlimited too.
    await enforce_rate(
        session,
        key=f"signup:{client_ip(request)}",
        limit=settings.signup_max_per_ip_per_hour,
        window=timedelta(hours=1),
    )
    email = body.email.lower()

    existing = await session.scalar(select(User).where(User.email == email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with that email already exists",
        )

    user = User(
        email=email,
        name=body.name.strip(),
        password_hash=hash_password(body.password),
        auth_provider="password",
    )
    session.add(user)
    await session.flush()
    background.add_task(track, EventName.SIGNUP, user.id)

    set_session_cookie(response, user)
    return await _profile(session, user)


@router.post("/login", response_model=UserOut)
async def login(
    body: LoginRequest, request: Request, response: Response, session: SessionDep
):
    email = body.email.lower()
    ip = client_ip(request)
    await enforce_login_limit(session, email=email, ip=ip)

    user = await session.scalar(select(User).where(User.email == email))

    # Verify even when the user is missing, so a wrong email and a wrong
    # password take the same time and can't be told apart by timing.
    if not verify_password(body.password, user.password_hash if user else None):
        await record_attempt(session, email=email, ip=ip, succeeded=False)
        # Commit the attempt even though the request fails. Raising rolls the
        # session back, and a failure the limiter never sees is a failure it
        # cannot count — the whole limit would be unenforceable.
        await session.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
        )
    assert user is not None

    # Transparently upgrade the stored hash if argon2's parameters have changed.
    if user.password_hash and needs_rehash(user.password_hash):
        user.password_hash = hash_password(body.password)

    await record_attempt(session, email=email, ip=ip, succeeded=True)
    await clear_failures(session, email=email)

    set_session_cookie(response, user)
    return await _profile(session, user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(response: Response) -> None:
    clear_session_cookie(response)


@router.post("/forgot-password", status_code=status.HTTP_202_ACCEPTED)
async def forgot_password(
    body: ForgotPasswordRequest,
    request: Request,
    background: BackgroundTasks,
    session: SessionDep,
) -> dict:
    """Start a reset.

    Always reports the same thing, whether or not the address is registered.
    Anything else turns this into a way to ask "does this person have an
    account here?" — and that is worth protecting even on an invoice tool,
    because people reuse addresses across services.
    """
    await enforce_rate(
        session,
        key=f"reset:{client_ip(request)}",
        limit=settings.reset_max_per_ip_per_hour,
        window=timedelta(hours=1),
    )
    email = body.email.lower()
    user = await session.scalar(select(User).where(User.email == email))

    # Includes accounts that only use Google: reading the inbox proves
    # ownership, and this is how they can add a password.
    if user is not None:
        await _issue_reset(session, user, background)

    return {"detail": "If that address has an account, a reset link is on its way."}


async def _issue_reset(
    session: AsyncSession, user: User, background: BackgroundTasks
) -> None:
    now = datetime.now(UTC)

    recent = await session.scalar(
        select(PasswordResetToken).where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
            PasswordResetToken.created_at
            > now - timedelta(seconds=settings.reset_resend_seconds),
        )
    )
    if recent is not None:
        # Already sent one moments ago. Silently do nothing rather than mail
        # them again — repeated requests must not become an inbox flood, and
        # the caller can't tell the difference anyway.
        return

    token, token_hash = new_reset_token()
    session.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=token_hash,
            expires_at=now + timedelta(minutes=settings.reset_token_ttl_minutes),
        )
    )

    # Send after the response, not before it. Waiting on SendGrid would add its
    # round trip only to the branch where the account exists, and a reply that
    # is reliably slower for real addresses is an enumeration oracle of its own
    # — the thing this endpoint's identical wording is there to prevent.
    background.add_task(
        send_password_reset, to=user.email, name=user.name, token=token
    )


@router.get("/reset-password", response_model=ResetTokenStatus)
async def check_reset_token(token: str, session: SessionDep):
    """Whether a link is still good, so the page can say 'this link expired'
    up front instead of after the user has typed a new password twice."""
    return ResetTokenStatus(valid=await _live_token(session, token) is not None)


@router.post("/reset-password", response_model=UserOut)
async def reset_password(
    body: ResetPasswordRequest, response: Response, session: SessionDep
):
    row = await _live_token(session, body.token)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="That reset link is invalid or has expired. Request a new one.",
        )

    user = await session.get(User, row.user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="That reset link is invalid or has expired. Request a new one.",
        )

    now = datetime.now(UTC)
    user.password_hash = hash_password(body.password)
    # Every session opened before this moment stops working — see optional_user.
    # This is the point of the whole flow: whoever caused the reset is out.
    user.password_changed_at = now
    row.used_at = now

    # Burn every other outstanding link too. Two requests in one inbox means
    # two working links, and only one of them was just used.
    await session.execute(
        update(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        )
        .values(used_at=now)
    )

    # Sign them in. They proved control of the inbox and just chose the
    # password; sending them to a login form to type it again adds nothing.
    await session.flush()
    set_session_cookie(response, user)
    return await _profile(session, user)


async def _live_token(session: AsyncSession, token: str) -> PasswordResetToken | None:
    """Look a token up by hash. Unused and unexpired, or nothing.

    The lookup is by hash because that is all the database holds — a dump of
    this table can't be used to reset anyone's password.
    """
    if not token:
        return None
    row = await session.scalar(
        select(PasswordResetToken).where(
            PasswordResetToken.token_hash == hash_reset_token(token)
        )
    )
    if row is None or row.used_at is not None:
        return None
    # Postgres hands these back timezone-aware; be defensive in case a future
    # backend doesn't, since comparing naive to aware raises rather than fails.
    expires_at = row.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    return None if expires_at <= datetime.now(UTC) else row


@router.get("/me", response_model=UserOut)
async def me(user: CurrentUser, session: SessionDep):
    return await _profile(session, user)


@router.patch("/me", response_model=UserOut)
async def update_me(body: UpdateProfileRequest, user: CurrentUser, session: SessionDep):
    """Update the profile.

    `sender` and `logo_data_uri` live on the user so the From block and logo are
    prefilled on every new invoice instead of being retyped.
    """
    if user.team_owner_id is not None and (
        body.sender is not None or "logo_data_uri" in body.model_fields_set
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the account owner can change the business details.",
        )
    if body.name is not None:
        user.name = body.name.strip()
    if body.sender is not None:
        user.sender = body.sender.model_dump()
    if "logo_data_uri" in body.model_fields_set:
        user.logo_data_uri = body.logo_data_uri  # null clears it
    return await _profile(session, user)
