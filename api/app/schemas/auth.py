import uuid

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.schemas.invoice import Party, check_logo


def _check_password(v: str) -> str:
    """A deliberately light check. Length is the property that actually
    matters; long blocklists mostly annoy people into worse passwords.

    Shared so that signing up and resetting enforce the same rule — if they
    drift, a reset can set a password that signup would have rejected.
    """
    if v.strip() != v:
        raise ValueError("password cannot start or end with whitespace")
    return v


# The minimum lives here so the frontend hint and the server agree.
PASSWORD_MIN_LENGTH = 8


class SignupRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=PASSWORD_MIN_LENGTH, max_length=200)
    name: str = Field(default="", max_length=200)

    _validate_password = field_validator("password")(_check_password)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: uuid.UUID
    email: EmailStr
    name: str
    # What they are entitled to now, which is not always the stored plan.
    plan: str = Field(validation_alias="effective_plan")
    is_admin: bool
    has_password: bool
    logo_data_uri: str | None
    sender: Party

    @field_validator("sender", mode="before")
    @classmethod
    def _default_sender(cls, v):
        return v or Party()

    model_config = {"from_attributes": True}


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=1, max_length=500)
    password: str = Field(min_length=PASSWORD_MIN_LENGTH, max_length=200)

    _validate_password = field_validator("password")(_check_password)


class ResetTokenStatus(BaseModel):
    """Whether a link is still usable, so the page can say so before the user
    types a password rather than after."""

    valid: bool


class UpdateProfileRequest(BaseModel):
    name: str | None = Field(default=None, max_length=200)
    sender: Party | None = None
    logo_data_uri: str | None = None

    _check_logo = field_validator("logo_data_uri")(check_logo)


class DeleteAccountRequest(BaseModel):
    """The password, or the email address for an account without one."""

    confirm: str = Field(max_length=320)
