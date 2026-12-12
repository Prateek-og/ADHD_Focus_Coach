"""GET /buddy/today: is today a hard day for the child, and Buddy's line for it."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import require_child_role
from app.models.child import Child
from app.models.user import User
from app.schemas.buddy import BuddyLine, BuddyTodayResponse
from app.services import buddy_service

router = APIRouter(prefix="/buddy", tags=["Buddy"])


@router.get("/today", response_model=BuddyTodayResponse)
def buddy_today(
    db: Session = Depends(get_db),
    child_user: User = Depends(require_child_role),
) -> BuddyTodayResponse:
    child = db.execute(
        select(Child).where(Child.user_id == child_user.id, Child.is_deleted.is_(False))
    ).scalar_one_or_none()
    if child is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Child not found")
    hard, line = buddy_service.today_line(db, child)
    return BuddyTodayResponse(hard_day=hard, line=BuddyLine(**line) if line else None)
