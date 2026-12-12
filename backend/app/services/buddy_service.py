"""
Buddy's lines for a task (stored line packs, app/ai/buddy_lines.py), and the
deterministic "hard task" / "hard day" rules. No AI in the rules.
"""

import logging
from datetime import date

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.ai import buddy_lines
from app.ai.language import RULE_VERSION as LANGUAGE_RULE_VERSION
from app.algorithms.streak import local_day
from app.core.config import settings
from app.models.buddy_line_pack import BuddyLinePack
from app.models.child import Child
from app.models.feedback import Feedback
from app.models.task import Task, TaskStatus
from app.services.ai_budget import india_today
from app.services.ai_service import AIService, child_language

logger = logging.getLogger(__name__)

HARD_ANSWERS = ("A_LITTLE_DIFFICULT", "VERY_DIFFICULT")
EASY_ANSWERS = ("SUPER_EASY", "A_LITTLE_EASY")
HARD_DAY_TASKS = 2


def pack_version() -> str:
    return f"{buddy_lines.PROMPT_VERSION}/{settings.AI_PROMPT_VERSION}/{LANGUAGE_RULE_VERSION}"


def task_was_hard(db: Session, task: Task) -> bool:
    """2+ "I'm stuck", every break used, or a Hard / Very hard answer."""
    stuck = (task.refinement_count or 0) + (task.decomposition_count or 0)
    child = db.get(Child, task.child_id)
    all_breaks = child is not None and (task.breaks_used or 0) >= child.max_breaks
    answer = db.execute(
        select(Feedback.task_difficulty).where(Feedback.task_id == task.id)
    ).scalar_one_or_none()
    return stuck >= 2 or all_breaks or answer in HARD_ANSWERS


def hard_day(db: Session, child: Child, day: date | None = None) -> bool:
    """2 or more hard tasks finished on the India day."""
    day = day or india_today()
    finished = db.execute(
        select(Task).where(
            Task.child_id == child.id,
            Task.status == TaskStatus.COMPLETED,
            Task.is_deleted.is_(False),
        )
    ).scalars().all()
    today = [t for t in finished if (t.completed_at or t.last_activity_at)
             and local_day(t.completed_at or t.last_activity_at) == day]
    return sum(task_was_hard(db, t) for t in today) >= HARD_DAY_TASKS


def recent_answers(db: Session, child_id: int, n: int = 3) -> list[str]:
    """The child's last n difficulty answers, newest first."""
    return [a for a in db.execute(
        select(Feedback.task_difficulty)
        .where(Feedback.child_id == child_id, Feedback.task_difficulty.is_not(None))
        .order_by(Feedback.created_at.desc(), Feedback.id.desc())
        .limit(n)
    ).scalars().all()]


def recent_tasks_hard(db: Session, child_id: int) -> bool:
    """2 of the last 3 difficulty answers were Hard or Very hard."""
    return sum(a in HARD_ANSWERS for a in recent_answers(db, child_id)) >= 2


def line_pack(db: Session, task: Task) -> tuple[dict, str, str]:
    """(lines, source, language) for a task: stored, newly made, or the fallback."""
    child = db.get(Child, task.child_id)
    language = child_language(child)
    version = pack_version()
    stored = db.execute(
        select(BuddyLinePack).where(BuddyLinePack.task_id == task.id)
    ).scalar_one_or_none()
    if stored is not None and stored.language == language and stored.prompt_version == version:
        return stored.lines, "ai", language

    lines = AIService.buddy_line_pack(db, task, child, language,
                                      recent_hard=recent_tasks_hard(db, task.child_id))
    if lines is None:
        return buddy_lines.fallback_pack(language), "fallback", language

    if stored is None:
        db.add(BuddyLinePack(task_id=task.id, language=language, prompt_version=version, lines=lines))
    else:
        stored.language, stored.prompt_version, stored.lines = language, version, lines
    try:
        db.commit()
    except IntegrityError:
        # Another request stored a pack for this task at the same moment.
        db.rollback()
        logger.info("Buddy line pack for task %s was stored by another request", task.id)
    return lines, "ai", language


def today_line(db: Session, child: Child) -> tuple[bool, dict | None]:
    """(hard_day, a hard_day line) for the Today screen; no AI call."""
    if not hard_day(db, child):
        return False, None
    language = child_language(child)
    latest = db.execute(
        select(BuddyLinePack)
        .join(Task, Task.id == BuddyLinePack.task_id)
        .where(Task.child_id == child.id, BuddyLinePack.language == language)
        .order_by(BuddyLinePack.created_at.desc())
        .limit(1)
    ).scalar_one_or_none()
    lines = latest.lines if latest is not None else buddy_lines.fallback_pack(language)
    return True, lines["hard_day"][0]
