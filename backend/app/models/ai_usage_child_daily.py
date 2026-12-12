from datetime import date

from sqlalchemy import BigInteger, Date, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class AIUsageChildDaily(Base):
    """
    AI uses per child, per India day and per kind (app/services/ai_budget.py),
    with the tokens Gemini reported for them. Fallback lines are not counted.
    """

    __tablename__ = "ai_usage_child_daily"

    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"),
        primary_key=True,
    )
    child_id: Mapped[int] = mapped_column(ForeignKey("children.id"), nullable=False)
    # Calendar day in Asia/Kolkata (app/algorithms/streak.py local_day).
    usage_date: Mapped[date] = mapped_column(Date, nullable=False)
    # One of ai_budget.KINDS.
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    input_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    __table_args__ = (
        UniqueConstraint(
            "child_id", "usage_date", "kind",
            name="uq_ai_usage_child_daily_child_date_kind",
        ),
    )
