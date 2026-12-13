"""
A caregiver's own data: export it, or delete the account for good.

delete_caregiver_account removes the caregiver, every child profile they made (also
soft-deleted ones), the children's login accounts and everything that refers to any of
them. Clerk accounts are removed afterwards (best effort, after the database commit).
tests/test_account.py checks that every table that refers to users, children or tasks
is covered here, so a new table can't be forgotten.
"""
from __future__ import annotations

import logging
from datetime import date, datetime

from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.child import Child
from app.models.user import User

logger = logging.getLogger(__name__)

# Never exported: secrets and internal ids of the sign-in provider.
PRIVATE_COLUMNS = {"caregiver_pin_hash", "pin_failed_attempts", "pin_locked_until", "clerk_user_id"}


def _tables():
    from app.core.database import Base
    import app.models  # noqa: F401  (registers every model)

    return Base.metadata.tables


def _ids(db: Session, stmt) -> list[int]:
    return [r[0] for r in db.execute(stmt)]


def _scope(db: Session, caregiver: User) -> dict[str, list[int]]:
    t = _tables()
    children = t["children"]
    kids = _ids(db, select(children.c.id).where(children.c.caregiver_id == caregiver.id))
    child_users = [u for u in _ids(db, select(children.c.user_id).where(children.c.id.in_(kids))) if u]
    tasks = _ids(db, select(t["tasks"].c.id).where(t["tasks"].c.child_id.in_(kids))) if kids else []
    steps = _ids(db, select(t["task_steps"].c.id).where(t["task_steps"].c.task_id.in_(tasks))) if tasks else []
    feedback = _ids(db, select(t["feedback"].c.id).where(
        or_(t["feedback"].c.child_id.in_(kids), t["feedback"].c.task_id.in_(tasks)))) if kids else []
    return {"kids": kids, "users": [caregiver.id, *child_users], "tasks": tasks, "steps": steps, "feedback": feedback}


# (table, how its rows belong to the account), in an order that respects foreign keys.
def _plan(t, s):
    n = t["notifications"]
    notes = or_(n.c.user_id.in_(s["users"]), n.c.child_id.in_(s["kids"]), n.c.task_id.in_(s["tasks"]))
    plan = [
        ("notification_reads", or_(t["notification_reads"].c.user_id.in_(s["users"]),
                                   t["notification_reads"].c.notification_id.in_(select(n.c.id).where(notes)))),
        ("notifications", notes),
        ("telemetry_events", or_(t["telemetry_events"].c.user_id.in_(s["users"]), t["telemetry_events"].c.child_id.in_(s["kids"]),
                                 t["telemetry_events"].c.task_id.in_(s["tasks"]), t["telemetry_events"].c.task_step_id.in_(s["steps"]))),
        ("buddy_line_packs", t["buddy_line_packs"].c.task_id.in_(s["tasks"])),
        ("child_text_alerts", or_(t["child_text_alerts"].c.child_id.in_(s["kids"]), t["child_text_alerts"].c.feedback_id.in_(s["feedback"]))),
        ("buddy_memories", or_(t["buddy_memories"].c.child_id.in_(s["kids"]), t["buddy_memories"].c.feedback_id.in_(s["feedback"]))),
        ("feedback", t["feedback"].c.id.in_(s["feedback"])),
        ("task_steps", t["task_steps"].c.id.in_(s["steps"])),
        ("tasks", t["tasks"].c.id.in_(s["tasks"])),
        ("progress_snapshots", t["progress_snapshots"].c.child_id.in_(s["kids"])),
        ("ai_usage_child_daily", t["ai_usage_child_daily"].c.child_id.in_(s["kids"])),
        ("child_ai_context", t["child_ai_context"].c.child_id.in_(s["kids"])),
        ("caregiver_insights", t["caregiver_insights"].c.child_id.in_(s["kids"])),
        ("children", t["children"].c.id.in_(s["kids"])),
        ("devices", t["devices"].c.user_id.in_(s["users"])),
        ("ai_usage_daily", t["ai_usage_daily"].c.caregiver_id.in_(s["users"])),
    ]
    if "push_subscriptions" in t:
        plan.append(("push_subscriptions", t["push_subscriptions"].c.user_id.in_(s["users"])))
    plan.append(("users", t["users"].c.id.in_(s["users"])))
    return plan



def covered_tables() -> set[str]:
    t = _tables()
    empty = {"kids": [], "users": [], "tasks": [], "steps": [], "feedback": []}
    return {name for name, _ in _plan(t, empty)}


def delete_caregiver_account(db: Session, caregiver: User) -> dict:
    """Deletes everything; returns {counts, clerk_user_ids} (Clerk ids to remove next)."""
    t = _tables()
    s = _scope(db, caregiver)
    clerk_ids = _ids(db, select(t["users"].c.clerk_user_id).where(t["users"].c.id.in_(s["users"])))
    counts = {}
    for name, where in _plan(t, s):
        counts[name] = db.execute(delete(t[name]).where(where)).rowcount or 0
    db.commit()
    return {"counts": counts, "clerk_user_ids": clerk_ids}


def delete_clerk_users(clerk_user_ids: list[str]) -> int:
    """Removes the Clerk accounts; returns how many could not be removed (logged)."""
    if not clerk_user_ids:
        return 0
    if not settings.CLERK_SECRET_KEY:
        logger.error("Cannot delete Clerk accounts: CLERK_SECRET_KEY is not set")
        return len(clerk_user_ids)
    from clerk_backend_api import Clerk

    failed = 0
    with Clerk(bearer_auth=settings.CLERK_SECRET_KEY) as clerk:
        for clerk_id in clerk_user_ids:
            try:
                clerk.users.delete(user_id=clerk_id)
            except Exception as exc:  # noqa: BLE001 (an account may already be gone)
                if "not found" in str(exc).lower() or "404" in str(exc):
                    continue
                failed += 1
                logger.error("Could not delete a Clerk account: %s", type(exc).__name__)
    return failed


def _plain(value):
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if hasattr(value, "value"):  # enums
        return value.value
    return value


def _rows(db: Session, table, where) -> list[dict]:
    cols = [c for c in table.columns if c.name not in PRIVATE_COLUMNS]
    return [{c.name: _plain(v) for c, v in zip(cols, row)} for row in db.execute(select(*cols).where(where))]


def export_caregiver(db: Session, caregiver: User) -> dict:
    """Everything stored about the caregiver and their children, as plain JSON."""
    t = _tables()
    s = _scope(db, caregiver)
    data = {"account": _rows(db, t["users"], t["users"].c.id == caregiver.id)[0]}
    for name, where in _plan(t, s):
        if name in ("users", "devices", "telemetry_events", "ai_usage_daily", "ai_usage_child_daily", "notification_reads"):
            continue
        data[name] = _rows(db, t[name], where)
    data["child_accounts"] = _rows(db, t["users"], t["users"].c.id.in_([u for u in s["users"] if u != caregiver.id]))
    return data
