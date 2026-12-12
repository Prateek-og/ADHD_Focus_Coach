"""
The caregiver's weekly notes (GET /children/{id}/insights).

Stats come from the database, with no AI. A week runs Monday to Sunday,
India time. The stored notes are shown at once: template notes on the first
visit of a week, then Gemini's notes, made in the background. Gemini runs
again only when the data changed and the notes are older than 24 hours, and
at most once a day per child (ai_budget INSIGHT).
"""

import hashlib
import json
import logging
from collections import Counter
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.ai import insights as insight_rules
from app.ai.language import RULE_VERSION as LANGUAGE_RULE_VERSION, normalize
from app.algorithms.streak import CHILD_TIMEZONE, calculate_streak, local_day
from app.core import database
from app.core.config import settings
from app.models.caregiver_insight import CaregiverInsight
from app.models.child import Child
from app.models.feedback import Feedback
from app.models.task import Task, TaskStatus
from app.models.task_step import TaskStep, TaskStepStatus
from app.services import memory_store
from app.services.ai_budget import india_today
from app.services.ai_service import AIService
from app.services.buddy_service import task_was_hard

logger = logging.getLogger(__name__)

AI, TEMPLATE = "ai", "template"
REFRESH_AFTER = timedelta(hours=24)


def week_start(day: date | None = None) -> date:
    day = day or india_today()
    return day - timedelta(days=day.weekday())


def _india_hour(value: datetime) -> int:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(CHILD_TIMEZONE).hour


def _time_of_day(hour: int) -> str:
    if 5 <= hour < 12:
        return "morning"
    if 12 <= hour < 17:
        return "afternoon"
    if 17 <= hour < 21:
        return "evening"
    return "night"


def weekly_stats(db: Session, child: Child, start: date) -> dict:
    """Numbers and answer codes only: never task titles or typed notes."""
    end = start + timedelta(days=6)
    tasks = db.execute(
        select(Task).where(Task.child_id == child.id, Task.is_deleted.is_(False))
    ).scalars().all()

    def finished_at(task):
        return task.completed_at or task.last_activity_at

    finished = [t for t in tasks if t.status == TaskStatus.COMPLETED and finished_at(t)
                and start <= local_day(finished_at(t)) <= end]
    waiting = [t for t in tasks if t.status not in (TaskStatus.COMPLETED, TaskStatus.CANCELLED)
               and local_day(t.scheduled_at or t.created_at) <= end]
    finished_ids = [t.id for t in finished]
    steps_done = len(db.execute(
        select(TaskStep.id).where(TaskStep.task_id.in_(finished_ids),
                                  TaskStep.status == TaskStepStatus.COMPLETED)
    ).all()) if finished_ids else 0
    answers = [a for a, created in db.execute(
        select(Feedback.task_difficulty, Feedback.created_at).where(Feedback.child_id == child.id)
    ).all() if a and start <= local_day(created) <= end]
    all_done = [finished_at(t) for t in tasks if t.status == TaskStatus.COMPLETED and finished_at(t)]
    streak, _ = calculate_streak(all_done, today=min(end, india_today()))
    return {
        "tasks_finished": len(finished),
        "tasks_waiting": len(waiting),
        "steps_done": steps_done,
        "hard_tasks": sum(task_was_hard(db, t) for t in finished),
        "made_simpler": sum(t.refinement_count or 0 for t in finished),
        "split": sum(t.decomposition_count or 0 for t in finished),
        "breaks": sum(t.breaks_used or 0 for t in finished),
        "difficulty": dict(sorted(Counter(answers).items())),
        "time_of_day": dict(sorted(Counter(_time_of_day(_india_hour(finished_at(t))) for t in finished).items())),
        "streak": streak,
    }


def _has_activity(stats: dict) -> bool:
    return bool(stats["tasks_finished"] or stats["difficulty"] or stats["made_simpler"] or stats["split"])


def _inputs(db: Session, child: Child, start: date, language: str) -> tuple[dict, str, str, str]:
    """(stats, memories, step size, data hash)."""
    stats = weekly_stats(db, child, start)
    memories = memory_store.prompt_text(db, child.id)
    step_size = memory_store.step_size_hint(db, child.id)
    payload = {
        "stats": stats, "memories": memories, "step_size": step_size, "language": language,
        "prompt": insight_rules.PROMPT_VERSION, "model": settings.ai_model,
        "language_rule": LANGUAGE_RULE_VERSION,
    }
    data_hash = hashlib.sha256(json.dumps(payload, sort_keys=True).encode("utf-8")).hexdigest()
    return stats, memories, step_size, data_hash


def _row(db: Session, child_id: int, start: date, language: str) -> CaregiverInsight | None:
    return db.execute(select(CaregiverInsight).where(
        CaregiverInsight.child_id == child_id, CaregiverInsight.week_start == start,
        CaregiverInsight.language == language,
    )).scalar_one_or_none()


def current(db: Session, child: Child, language: str) -> tuple[CaregiverInsight, dict, bool]:
    """
    (stored notes, this week's stats, whether to ask Gemini in the background).
    Never waits for AI.
    """
    language = normalize(language)
    start = week_start()
    stats, _, step_size, data_hash = _inputs(db, child, start, language)
    now = datetime.utcnow()
    row = _row(db, child.id, start, language)
    if row is None:
        row = CaregiverInsight(child_id=child.id, week_start=start, language=language,
                               data_hash=data_hash, source=TEMPLATE, created_at=now, updated_at=now,
                               notes=insight_rules.template_notes(stats, step_size, language))
        db.add(row)
        try:
            db.commit()
        except IntegrityError:  # the same first visit twice at once
            db.rollback()
            row = _row(db, child.id, start, language)
        ask = _has_activity(stats)
    elif row.source == TEMPLATE:
        if row.data_hash != data_hash:
            row.notes = insight_rules.template_notes(stats, step_size, language)
            row.data_hash, row.updated_at = data_hash, now
            db.commit()
        ask = _has_activity(stats)
    else:
        ask = row.data_hash != data_hash and now - row.updated_at > REFRESH_AFTER
    return row, stats, ask


def refresh(child_id: int, start: date, language: str) -> None:
    """Background: Gemini's notes for the week, if the budget and the checks allow."""
    try:
        with database.background_session() as db:
            child = db.get(Child, child_id)
            if child is None:
                return
            stats, memories, step_size, data_hash = _inputs(db, child, start, language)
            row = _row(db, child_id, start, language)
            if row is None or (row.source == AI and row.data_hash == data_hash):
                return
            notes = AIService.insight_notes(db, child, stats, memories, step_size, language)
            if notes:
                row.notes, row.source = notes, AI
                row.data_hash, row.updated_at = data_hash, datetime.utcnow()
            db.commit()
    except Exception:
        logger.exception("Weekly notes for child %s failed; the stored notes stay.", child_id)
