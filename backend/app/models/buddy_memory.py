from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class MemorySource:
    TYPED = "typed"      # picked out of the child's Done note by Gemini
    ANSWERS = "answers"  # fixed text from the "What helped?" answers (no AI)


class BuddyMemory(Base):
    """
    "What your buddy remembers": short facts about the child, in English (for
    prompts) and Hindi (for a caregiver reading Hindi). At most 20 per child.
    The caregiver can read and delete them; the child can't.
    """

    __tablename__ = "buddy_memories"

    id: Mapped[int] = mapped_column(primary_key=True)
    child_id: Mapped[int] = mapped_column(ForeignKey("children.id"), nullable=False, index=True)
    kind: Mapped[str] = mapped_column(String(10), nullable=False)  # likes | helps | hard_for | other
    text_en: Mapped[str] = mapped_column(String(120), nullable=False)
    text_hi: Mapped[str] = mapped_column(String(200), nullable=False)
    source: Mapped[str] = mapped_column(String(10), nullable=False)
    # For source "answers": the helped_by code it mirrors (SMALL_STEPS, ...).
    code: Mapped[str | None] = mapped_column(String(20), nullable=True)
    feedback_id: Mapped[int | None] = mapped_column(
        ForeignKey("feedback.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    # Set again when a repeat is merged in: "most recent" uses this.
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
