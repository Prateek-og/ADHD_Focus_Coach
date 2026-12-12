"""
GET /children/{child_id}/insights: the caregiver's weekly notes, in their own
language. Never waits for AI: see app/services/insight_service.py.
"""

from datetime import date, datetime

from fastapi import APIRouter, BackgroundTasks, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import require_caregiver, verify_child_ownership
from app.models.user import User
from app.services import insight_service

router = APIRouter(prefix="/children/{child_id}/insights", tags=["Insights"])


class InsightsResponse(BaseModel):
    week_start: date
    language: str
    source: str  # ai | template
    notes: list[str]
    stats: dict
    updated_at: datetime


@router.get("", response_model=InsightsResponse)
def weekly_insights(child_id: int, background_tasks: BackgroundTasks, db: Session = Depends(get_db),
                    caregiver: User = Depends(require_caregiver)) -> InsightsResponse:
    child = verify_child_ownership(child_id, caregiver, db)
    row, stats, ask = insight_service.current(db, child, caregiver.language)
    if ask:
        background_tasks.add_task(insight_service.refresh, child.id, row.week_start, row.language)
    return InsightsResponse(week_start=row.week_start, language=row.language, source=row.source,
                            notes=row.notes, stats=stats, updated_at=row.updated_at)
