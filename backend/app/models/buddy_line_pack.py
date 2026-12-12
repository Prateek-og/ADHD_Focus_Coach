from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class BuddyLinePack(Base):
    """
    The AI-written Buddy lines for one task (app/ai/buddy_lines.py), kept so
    reopening the task needs no new AI call. Made again when the child's
    language or the prompt version changes. Fallback packs are not stored.
    """

    __tablename__ = "buddy_line_packs"

    id: Mapped[int] = mapped_column(primary_key=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id"), unique=True, nullable=False)
    language: Mapped[str] = mapped_column(String(2), nullable=False)
    prompt_version: Mapped[str] = mapped_column(String(40), nullable=False)
    # {moment: [{"text", "mood", "source": "ai" | "fallback"}]}
    lines: Mapped[dict] = mapped_column(JSON, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
