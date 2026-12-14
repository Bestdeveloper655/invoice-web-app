import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field


class Member(BaseModel):
    id: uuid.UUID
    name: str
    email: str


class Invite(BaseModel):
    id: uuid.UUID
    email: str
    expires_at: datetime


class Team(BaseModel):
    role: Literal["owner", "member"]
    # For a member, whose account they are working in.
    owner: Member
    members: list[Member]
    invites: list[Invite]
    limit: int


class InviteRequest(BaseModel):
    email: EmailStr


class NewInvite(Invite):
    # Shown once. Only its hash is kept, so it can't be looked up again.
    url: str
    emailed: bool


class InviteInfo(BaseModel):
    owner_name: str
    email: str


class JoinRequest(BaseModel):
    token: str = Field(min_length=1, max_length=200)
