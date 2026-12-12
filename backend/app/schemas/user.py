
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.models.user import UserRole


class UserOnboardRequest(BaseModel):
    role: UserRole


class UserCreate(BaseModel):
    # Keep for compatibility with existing internal code.
    # Do not expose this schema on a public signup endpoint.
    clerk_user_id: str
    role: UserRole


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    clerk_user_id: str
    role: UserRole
    created_at: datetime


class MeUpdate(BaseModel):
    """The caregiver's own app language. A child's language is set by the caregiver."""

    language: Literal["en", "hi"]


class CaregiverPinSet(BaseModel):
    """4-6 digit PIN used only to switch back from a child's session."""

    pin: str


class CaregiverPinStatus(BaseModel):
    is_set: bool


class CaregiverUnlockRequest(BaseModel):
    pin: str


class CaregiverUnlockResponse(BaseModel):
    """Single-use, 60-second Clerk ticket that signs the device in as the caregiver."""

    ticket: str
