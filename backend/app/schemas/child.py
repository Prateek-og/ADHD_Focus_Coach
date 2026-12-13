from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, SecretStr

# English, or formal Hindi in Devanagari. Nothing else is supported.
Language = Literal["en", "hi"]

class ChildCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    age: int = Field(ge=1, le=120)
    class_name: str = Field(min_length=1, max_length=50)
    description: str | None = None
    language: Language = "en"
    username: str = Field(min_length=4, max_length=64)
    password: SecretStr = Field(min_length=15)


class ChildUpdate(BaseModel):
    name: str | None = None
    age: int | None = None
    class_name: str | None = None
    description: str | None = None
    language: Language | None = None
    max_breaks: int | None = Field(default=None, ge=1, le=10)


class ChildResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    caregiver_id: int
    user_id: int | None = None
    name: str
    age: int
    class_name: str
    description: str | None = None
    language: Language = "en"
    max_breaks: int = 3
    sound_on: bool = True


class ChildLoginResponse(BaseModel):
    """The child's sign-in username. Passwords are never stored or returned here."""

    username: str


class ChildPasswordReset(BaseModel):
    """Optional caregiver-chosen password; omitted means the server generates one."""

    password: SecretStr | None = Field(default=None, min_length=8, max_length=72)


class ChildPasswordResetResponse(BaseModel):
    """Returned once, right after the reset. The password is not retrievable later."""

    username: str
    password: str


class SignInTicketResponse(BaseModel):
    """Single-use, short-lived Clerk sign-in ticket for switching accounts."""

    ticket: str


class ChildExportResponse(BaseModel):
    child: ChildResponse
    total_tasks: int
    completed_tasks: int
    total_feedback: int
    preferences: str | None = None
    # helped_by codes (SMALL_STEPS, TIMER, ...) for showing preferences in any language.
    preference_codes: list[str] = []
    # "What your buddy remembers", both languages.
    memories: list["ExportedMemory"] = []


class ExportedMemory(BaseModel):
    kind: str
    text_en: str
    text_hi: str
    source: str
    created_at: datetime


ChildExportResponse.model_rebuild()
