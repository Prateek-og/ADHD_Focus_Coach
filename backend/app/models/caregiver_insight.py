from datetime import date, datetime

from sqlalchemy import JSON, Date, DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class CaregiverInsight(Base):
    """
    The caregiver's weekly notes for one child (app/services/insight_service.py),
    one row per India week (Monday) and language. Shown at once; Gemini makes
    them again in the background at most once a day per child.
    """

    __tablename__ = "caregiver_insights"
    __table_args__ = (
        UniqueConstraint("child_id", "week_start", "language", name="uq_caregiver_insight_week"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    child_id: Mapped[int] = mapped_column(ForeignKey("children.id"), nullable=False, index=True)
    week_start: Mapped[date] = mapped_column(Date, nullable=False)
    language: Mapped[str] = mapped_column(String(2), nullable=False)
    # What the notes were made from (stats, memories, prompt version).
    data_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    notes: Mapped[list] = mapped_column(JSON, nullable=False)
    source: Mapped[str] = mapped_column(String(10), nullable=False)  # ai | template
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
