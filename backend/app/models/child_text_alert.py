from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class AlertStatus:
    NEW = "new"
    SEEN = "seen"
    NOT_A_WORRY = "not_a_worry"
    ALL = (NEW, SEEN, NOT_A_WORRY)


class AlertSource:
    WORD_CHECK = "word_check"    # app/safety/child_text.py (urgent or watch)
    AI_CHECK = "ai_check"        # Gemini's concern flag on a note the word check passed (watch)
    SAFETY_RAIL = "safety_rail"  # the input safety check refused the note (watch)


class ChildTextAlert(Base):
    """
    Something the child typed that the caregiver should see. Keeps its own copy
    of the text: feedback rows are pruned (latest 10), alerts stay until the
    caregiver deletes them. Never sent to Gemini.
    """

    __tablename__ = "child_text_alerts"

    id: Mapped[int] = mapped_column(primary_key=True)
    child_id: Mapped[int] = mapped_column(ForeignKey("children.id"), nullable=False, index=True)
    feedback_id: Mapped[int | None] = mapped_column(
        ForeignKey("feedback.id", ondelete="SET NULL"), nullable=True
    )
    level: Mapped[str] = mapped_column(String(10), nullable=False)       # urgent | watch
    category: Mapped[str] = mapped_column(String(20), nullable=False)
    source: Mapped[str] = mapped_column(String(16), nullable=False)
    # Which phrase matched ("self_harm#3"), to count false alarms. Never the text.
    pattern: Mapped[str | None] = mapped_column(String(40), nullable=True)
    text: Mapped[str] = mapped_column(String(300), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default=AlertStatus.NEW)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False
    )


class SafetyFalseAlarm(Base):
    """How often the caregiver said "Not a worry" per phrase. No child text."""

    __tablename__ = "safety_false_alarms"

    id: Mapped[int] = mapped_column(primary_key=True)
    pattern: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
