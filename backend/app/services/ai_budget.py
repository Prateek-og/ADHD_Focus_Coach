"""
Daily AI budget per child (India days), and the token meter.

Each kind of AI use has a daily limit per child (settings). Over the limit, the
caller uses its fixed fallback lines: never an error for the child. A use is
counted only when real AI output was used (like the breakdown limit), so a
Gemini outage doesn't use up the day.

The check happens before the AI call and the count after it, so two requests at
the same moment can go one over the limit. That costs one call, not more.

Breakdowns keep their own per-caregiver limit (ai_usage_daily); they are also
counted here under "breakdown", without a limit, so that every AI use has its
token numbers in one table.
"""

from dataclasses import dataclass, field
from datetime import date, datetime, timezone

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.algorithms.streak import local_day
from app.core.config import settings
from app.models.ai_usage_child_daily import AIUsageChildDaily

BREAKDOWN = "breakdown"
STUCK = "stuck"
BUDDY_LINES = "buddy_lines"
MEMORY = "memory"
INSIGHT = "insight"
KINDS = (BREAKDOWN, STUCK, BUDDY_LINES, MEMORY, INSIGHT)


def india_today() -> date:
    return local_day(datetime.now(timezone.utc))


def daily_limit(kind: str) -> int | None:
    """None: no per-child limit (breakdowns have a per-caregiver one)."""
    return {
        STUCK: settings.AI_STUCK_DAILY_LIMIT,
        BUDDY_LINES: settings.AI_BUDDY_LINES_DAILY_LIMIT,
        MEMORY: settings.AI_MEMORY_DAILY_LIMIT,
        INSIGHT: settings.AI_INSIGHT_DAILY_LIMIT,
    }.get(kind)


@dataclass
class Meter:
    """Tokens of every Gemini call made for one use (retries included)."""

    input_tokens: int = 0
    output_tokens: int = 0
    calls: int = field(default=0)

    def add(self, usage: tuple[int, int] | None) -> None:
        self.calls += 1
        if usage:
            self.input_tokens += usage[0] or 0
            self.output_tokens += usage[1] or 0


def used_today(db: Session, child_id: int, kind: str) -> int:
    used = db.execute(
        select(AIUsageChildDaily.count).where(
            AIUsageChildDaily.child_id == child_id,
            AIUsageChildDaily.usage_date == india_today(),
            AIUsageChildDaily.kind == kind,
        )
    ).scalar_one_or_none()
    return used or 0


def has_left(db: Session, child_id: int, kind: str) -> bool:
    limit = daily_limit(kind)
    return limit is None or used_today(db, child_id, kind) < limit


def record(db: Session, child_id: int, kind: str, meter: Meter | None = None) -> None:
    """Count one use and its tokens. The caller commits."""
    meter = meter or Meter()
    values = dict(
        child_id=child_id, usage_date=india_today(), kind=kind, count=1,
        input_tokens=meter.input_tokens, output_tokens=meter.output_tokens,
    )
    stmt = pg_insert(AIUsageChildDaily).values(**values).on_conflict_do_update(
        index_elements=["child_id", "usage_date", "kind"],
        set_={
            "count": AIUsageChildDaily.count + 1,
            "input_tokens": AIUsageChildDaily.input_tokens + meter.input_tokens,
            "output_tokens": AIUsageChildDaily.output_tokens + meter.output_tokens,
        },
    )
    db.execute(stmt)
