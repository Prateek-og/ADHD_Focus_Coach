"""
Re-runs the safety check on tasks whose check is still open, for example
because Gemini was down when the task was made.

A small thread inside the API process does this every SAFETY_RECHECK_SECONDS
(no Redis needed). A task that fails is hidden from the child and the caregiver
gets a notification.
"""

import logging
import threading
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.child import Child
from app.models.task import SafetyStatus, Task
from app.services.ai_service import AIService, child_names, task_safety_text
from app.services.notification_service import NotificationService

logger = logging.getLogger(__name__)

# The caregiver's own request usually checks a new task; don't race it.
NEW_TASK_GRACE = timedelta(minutes=2)
BATCH = 10
# This many failed calls in one round mean Gemini is still down.
GIVE_UP_AFTER = 2


def recheck_open_tasks(db: Session) -> int:
    """One round. Returns how many tasks got a result."""
    rows = db.execute(
        select(Task.id, Task.title, Task.description, Child)
        .join(Child, Child.id == Task.child_id)
        .where(
            Task.safety_status.in_(SafetyStatus.OPEN),
            Task.is_deleted.is_(False),
            Child.is_deleted.is_(False),
            Task.created_at < datetime.now(timezone.utc) - NEW_TASK_GRACE,
        )
        # Random, so a task whose check always fails can't hold up the others.
        .order_by(func.random())
        .limit(BATCH)
    ).all()
    db.rollback()  # don't keep a transaction open during the AI calls

    done = failures = 0
    for task_id, title, description, child in rows:
        try:
            if not AIService._input_checked(task_safety_text(title, description), child_names(child)):
                failures += 1
                if failures >= GIVE_UP_AFTER:
                    break
                continue
            blocked = False
        except HTTPException:  # 400: the text was refused
            blocked = True
        done += _store_result(db, task_id, title, description, blocked)
    return done


def _store_result(db: Session, task_id: int, title: str, description: str | None, blocked: bool) -> bool:
    task = db.execute(
        select(Task).where(Task.id == task_id).with_for_update().execution_options(populate_existing=True)
    ).scalar_one()
    if (
        task.is_deleted
        or task.safety_status not in SafetyStatus.OPEN
        or (task.title, task.description) != (title, description)
    ):
        # Deleted, edited or already handled during the check: this result is out of date.
        db.rollback()
        return False
    task.safety_status = SafetyStatus.BLOCKED if blocked else SafetyStatus.PASSED
    if blocked:
        NotificationService.add_task_blocked(db, task, db.get(Child, task.child_id))
    db.commit()
    logger.info("Safety check for task %s: %s", task_id, task.safety_status)
    return True


def _loop(stop: threading.Event) -> None:
    while not stop.wait(settings.SAFETY_RECHECK_SECONDS):
        try:
            with SessionLocal() as db:
                recheck_open_tasks(db)
        except Exception:
            logger.exception("Safety re-check round failed; trying again later")


@contextmanager
def background_recheck():
    """Run the re-check thread while the app is up. SAFETY_RECHECK_SECONDS=0 turns it off."""
    if settings.SAFETY_RECHECK_SECONDS <= 0:
        yield
        return
    stop = threading.Event()
    threading.Thread(target=_loop, args=(stop,), name="safety-recheck", daemon=True).start()
    try:
        yield
    finally:
        stop.set()
