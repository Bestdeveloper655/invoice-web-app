from __future__ import annotations

from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import select

from app.auth.deps import CurrentUser, SessionDep
from app.auth.security import (
    create_access_token,
    hash_password,
    needs_rehash,
    verify_password,
)
from app.config import settings
from app.models import User
from app.schemas.auth import (
    LoginRequest,
    SignupRequest,
    UpdateProfileRequest,
    UserOut,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _set_session_cookie(response: Response, user: User) -> None:
    """Issue the JWT as an httpOnly cookie.

    httpOnly keeps the token out of reach of any injected script, which
    localStorage cannot do. SameSite=lax still allows the cross-port calls from
    the Next.js dev server, since cookies are scoped by host, not port.
    """
    response.set_cookie(
        key=settings.cookie_name,
        value=create_access_token(user.id),
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        domain=settings.cookie_domain,
        max_age=settings.access_token_ttl_hours * 3600,
        path="/",
    )


@router.post("/signup", response_model=UserOut, status_code=status.HTTP_201_CREATED)
async def signup(body: SignupRequest, response: Response, session: SessionDep):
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

    _set_session_cookie(response, user)
    return user


@router.post("/login", response_model=UserOut)
async def login(body: LoginRequest, response: Response, session: SessionDep):
    user = await session.scalar(select(User).where(User.email == body.email.lower()))

    # Verify even when the user is missing, so a wrong email and a wrong
    # password take the same time and can't be told apart by timing.
    if not verify_password(body.password, user.password_hash if user else None):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
        )
    assert user is not None

    # Transparently upgrade the stored hash if argon2's parameters have changed.
    if user.password_hash and needs_rehash(user.password_hash):
        user.password_hash = hash_password(body.password)

    _set_session_cookie(response, user)
    return user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(response: Response) -> None:
    response.delete_cookie(
        key=settings.cookie_name,
        path="/",
        domain=settings.cookie_domain,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
    )


@router.get("/me", response_model=UserOut)
async def me(user: CurrentUser):
    return user


@router.patch("/me", response_model=UserOut)
async def update_me(body: UpdateProfileRequest, user: CurrentUser, session: SessionDep):
    """Update the profile.

    `sender` and `logo_data_uri` live on the user so the From block and logo are
    prefilled on every new invoice instead of being retyped.
    """
    if body.name is not None:
        user.name = body.name.strip()
    if body.sender is not None:
        user.sender = body.sender.model_dump()
    if body.logo_data_uri is not None:
        # An empty string clears it; a data URI replaces it.
        user.logo_data_uri = body.logo_data_uri or None
    session.add(user)
    return user
