"""
Alerts about what the child typed (app/models/child_text_alert.py).

An urgent alert also gets an in-app notification to the caregiver, written
straight to the database (not through the Redis queue, CLAUDE.md known issue
18), so it works locally. Since Phase 6 an urgent alert also goes out as web push
(fixed text, never the child's words or name) to the caregiver's devices that turned
alerts on (app/services/push_service.py), once the alert is committed.
"""

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.child import Child
from app.models.child_text_alert import AlertStatus, ChildTextAlert, SafetyFalseAlarm
from app.models.notification import Notification, NotificationStatus, NotificationType
from app.models.user import User
from app.safety.child_text import URGENT
from app.services import notification_text, push_service


def add_alert(
    db: Session,
    child: Child,
    *,
    level: str,
    category: str,
    source: str,
    text: str,
    pattern: str | None = None,
    feedback_id: int | None = None,
) -> ChildTextAlert:
    """Store an alert (and for URGENT, notify the caregiver). The caller commits."""
    alert = ChildTextAlert(
        child_id=child.id,
        feedback_id=feedback_id,
        level=level,
        category=category,
        source=source,
        pattern=pattern,
        text=text[:300],
        status=AlertStatus.NEW,
    )
    db.add(alert)
    db.flush()
    if level == URGENT:
        caregiver = db.get(User, child.caregiver_id)
        key, params, message = notification_text.child_worry(
            alert.id, caregiver.language if caregiver else "en"
        )
        db.add(Notification(
            user_id=child.caregiver_id,
            child_id=child.id,
            task_id=None,
            type=NotificationType.CAREGIVER_UPDATE,
            message=message[:500],
            message_key=key,
            message_params=params,
            scheduled_at=datetime.utcnow(),
            status=NotificationStatus.SENT,
        ))
        push_service.send_urgent_after_commit(db, child.caregiver_id)
    return alert


def alerts_for_child(db: Session, child_id: int) -> list[ChildTextAlert]:
    return list(db.execute(
        select(ChildTextAlert)
        .where(ChildTextAlert.child_id == child_id)
        .order_by(ChildTextAlert.created_at.desc(), ChildTextAlert.id.desc())
    ).scalars().all())


def set_status(db: Session, alert: ChildTextAlert, new_status: str) -> None:
    """Seen, or "not a worry" (counted per phrase, without the text)."""
    if new_status == AlertStatus.NOT_A_WORRY and alert.status != AlertStatus.NOT_A_WORRY and alert.pattern:
        counter = db.execute(
            select(SafetyFalseAlarm).where(SafetyFalseAlarm.pattern == alert.pattern)
        ).scalar_one_or_none()
        if counter is None:
            db.add(SafetyFalseAlarm(pattern=alert.pattern, count=1))
        else:
            counter.count += 1
    alert.status = new_status
    db.commit()
