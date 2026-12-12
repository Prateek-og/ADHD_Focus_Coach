"""Notification history routes, and per-reader read marks."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.notification_read import NotificationRead
from app.models.user import User
from app.schemas.notification import NotificationResponse
from app.services.notification_service import NotificationService

router = APIRouter(prefix="/notifications", tags=["Notifications"])


def _read_ids(db: Session, user: User) -> set[int]:
    return set(db.execute(
        select(NotificationRead.notification_id).where(NotificationRead.user_id == user.id)
    ).scalars().all())


def _mark(db: Session, user: User, notification_ids: list[int]) -> None:
    for notification_id in set(notification_ids) - _read_ids(db, user):
        db.add(NotificationRead(notification_id=notification_id, user_id=user.id))
    db.commit()


@router.get("", response_model=list[NotificationResponse])
def get_notifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[NotificationResponse]:
    """List notifications accessible to the authenticated user."""
    notifications = NotificationService.get_user_notifications(db, current_user)
    read = _read_ids(db, current_user)
    return [
        NotificationResponse.model_validate(notification).model_copy(
            update={"read": notification.id in read}
        )
        for notification in notifications
    ]


@router.post("/read-all", status_code=status.HTTP_204_NO_CONTENT)
def mark_all_read(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    """Mark every notification this user can see as read (for this user only)."""
    visible = NotificationService.get_user_notifications(db, current_user)
    _mark(db, current_user, [n.id for n in visible])


@router.post("/{notification_id}/read", status_code=status.HTTP_204_NO_CONTENT)
def mark_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    visible = {n.id for n in NotificationService.get_user_notifications(db, current_user)}
    if notification_id not in visible:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    _mark(db, current_user, [notification_id])
