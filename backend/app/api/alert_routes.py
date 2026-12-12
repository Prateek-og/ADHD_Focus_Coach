"""
The caregiver's view of worrying notes from the child (urgent alerts and
"Worth a look" items). Owning caregiver only.

GET    /children/{child_id}/alerts
POST   /children/{child_id}/alerts/{alert_id}/seen
POST   /children/{child_id}/alerts/{alert_id}/not-a-worry
DELETE /children/{child_id}/alerts/{alert_id}
"""

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import require_caregiver, verify_child_ownership
from app.models.child_text_alert import AlertStatus, ChildTextAlert
from app.models.user import User
from app.safety import replies
from app.services import child_alerts

router = APIRouter(prefix="/children/{child_id}/alerts", tags=["Child alerts"])


class AlertResponse(BaseModel):
    id: int
    level: str
    category: str
    source: str
    text: str
    status: str
    created_at: datetime


class AlertsResponse(BaseModel):
    # In the caregiver's own language (users.language).
    helplines: str
    alerts: list[AlertResponse]


def _alert(db: Session, child_id: int, alert_id: int) -> ChildTextAlert:
    alert = db.get(ChildTextAlert, alert_id)
    if alert is None or alert.child_id != child_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found")
    return alert


@router.get("", response_model=AlertsResponse)
def list_alerts(child_id: int, db: Session = Depends(get_db),
                caregiver: User = Depends(require_caregiver)) -> AlertsResponse:
    verify_child_ownership(child_id, caregiver, db)
    return AlertsResponse(
        helplines=replies.helplines(caregiver.language),
        alerts=[AlertResponse.model_validate(a, from_attributes=True)
                for a in child_alerts.alerts_for_child(db, child_id)],
    )


@router.post("/{alert_id}/seen", status_code=status.HTTP_204_NO_CONTENT)
def mark_seen(child_id: int, alert_id: int, db: Session = Depends(get_db),
              caregiver: User = Depends(require_caregiver)) -> None:
    verify_child_ownership(child_id, caregiver, db)
    child_alerts.set_status(db, _alert(db, child_id, alert_id), AlertStatus.SEEN)


@router.post("/{alert_id}/not-a-worry", status_code=status.HTTP_204_NO_CONTENT)
def mark_not_a_worry(child_id: int, alert_id: int, db: Session = Depends(get_db),
                     caregiver: User = Depends(require_caregiver)) -> None:
    verify_child_ownership(child_id, caregiver, db)
    child_alerts.set_status(db, _alert(db, child_id, alert_id), AlertStatus.NOT_A_WORRY)


@router.delete("/{alert_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_alert(child_id: int, alert_id: int, db: Session = Depends(get_db),
                 caregiver: User = Depends(require_caregiver)) -> None:
    verify_child_ownership(child_id, caregiver, db)
    db.delete(_alert(db, child_id, alert_id))
    db.commit()
