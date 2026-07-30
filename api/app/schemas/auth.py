import uuid

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.schemas.invoice import Party


class SignupRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)
    name: str = Field(default="", max_length=200)

    @field_validator("password")
    @classmethod
    def _not_trivial(cls, v: str) -> str:
        # A deliberately light check. Length is the property that actually
        # matters; long blocklists mostly annoy people into worse passwords.
        if v.strip() != v:
            raise ValueError("password cannot start or end with whitespace")
        return v


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: uuid.UUID
    email: EmailStr
    name: str
    plan: str
    is_admin: bool
    ai_quota_used: int
    logo_data_uri: str | None
    sender: Party

    @field_validator("sender", mode="before")
    @classmethod
    def _default_sender(cls, v):
        return v or Party()

    model_config = {"from_attributes": True}


class UpdateProfileRequest(BaseModel):
    name: str | None = Field(default=None, max_length=200)
    sender: Party | None = None
    logo_data_uri: str | None = None
