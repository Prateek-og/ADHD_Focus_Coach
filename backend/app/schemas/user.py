
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, model_validator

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
    """The caregiver's own settings: app language and the tap sound in the grown-up area.
    A child's language and sounds are set on the child."""

    language: Literal["en", "hi"] | None = None
    tap_sound: bool | None = None

    @model_validator(mode="after")
    def _something(self):
        if self.language is None and self.tap_sound is None:
            raise ValueError("Give language or tap_sound.")
        return self


class CaregiverPinSet(BaseModel):
    """Exactly 4 digits, used only to switch back from a child's session."""

    pin: str


class CaregiverPinStatus(BaseModel):
    is_set: bool
    # Set before the 4-digit rule (length unknown): a new PIN is needed before the next switch.
    needs_new: bool = False


class CaregiverUnlockRequest(BaseModel):
    pin: str


class CaregiverUnlockResponse(BaseModel):
    """Single-use, 60-second Clerk ticket that signs the device in as the caregiver."""

    ticket: str
