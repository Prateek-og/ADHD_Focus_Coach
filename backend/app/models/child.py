from datetime import datetime
from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Child(Base):
    __tablename__ = "children"

    id: Mapped[int] = mapped_column(primary_key=True)

    caregiver_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"),
        nullable=False,
    )

    # The User record for the child (CHILD role).
    # Nullable because a child profile can exist before the child has a login.
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"),
        unique=True,
        nullable=True,
    )

    name: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
    )

    age: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    class_name: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
    )

    description: Mapped[str | None] = mapped_column(
        String(1000),
        nullable=True,
    )
    # UI and AI language for this child: "en" (English) or "hi" (formal Hindi).
    language: Mapped[str] = mapped_column(
        String(2),
        nullable=False,
        default="en",
        server_default=text("'en'"),
    )

    # How many short breaks the child may take in one task (caregiver setting).
    max_breaks: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=3,
        server_default=text("3"),
    )

    # The buddy's look (app/core/collectibles.py). None: the default buddy.
    avatar_character: Mapped[str | None] = mapped_column(String(20), nullable=True)
    avatar_accessories: Mapped[list | None] = mapped_column(JSON, nullable=True)

    # The app's sounds (Phase 5b): on unless the child switched them off.
    sound_on: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )

    is_deleted: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
    )

    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime,
        nullable=True,
    )