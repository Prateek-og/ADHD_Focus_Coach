from datetime import datetime
import enum

from sqlalchemy import Boolean, DateTime, Enum, Integer, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class UserRole(str, enum.Enum):
    CAREGIVER = "CAREGIVER"
    CHILD = "CHILD"


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    clerk_user_id: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        nullable=False,
    )
    role: Mapped[UserRole] = mapped_column(
        Enum(UserRole),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        nullable=False,
    )

    # Optional caregiver PIN for switching back from a child's session on a
    # shared device. Stored as a salted scrypt hash (see app/core/pin.py).
    caregiver_pin_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    pin_failed_attempts: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    pin_locked_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    # The caregiver's own app language ("en" or "hi"). Used for AI insights,
    # alerts and notification text. A child's language is children.language.
    language: Mapped[str] = mapped_column(
        String(2), nullable=False, default="en", server_default=text("'en'")
    )
    # The caregiver's agreement to the privacy notice (app/core/privacy.py): when, and which version.
    consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    consent_version: Mapped[str | None] = mapped_column(String(40), nullable=True)
    # The caregiver's own soft tap sound on buttons in the grown-up area (off by default).
    # A child's sounds are children.sound_on.
    tap_sound: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
