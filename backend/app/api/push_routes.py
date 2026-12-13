"""
Web push for urgent-note alerts (Phase 6): the caregiver turns it on per device in
Settings. The browser's subscription (push service address + public keys) is stored per
caregiver; app/services/push_service.py sends the fixed text.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import get_current_user, require_caregiver
from app.models.user import User
from app.services import push_service

router = APIRouter(prefix="/push", tags=["push"])


class PushKeys(BaseModel):
    p256dh: str = Field(min_length=20, max_length=200)
    auth: str = Field(min_length=8, max_length=100)


class SubscriptionIn(BaseModel):
    endpoint: str = Field(min_length=10, max_length=2000)
    keys: PushKeys


class EndpointIn(BaseModel):
    endpoint: str = Field(min_length=10, max_length=2000)


@router.get("/key")
def push_key(_: User = Depends(get_current_user)):
    """The public VAPID key the browser subscribes with (none: push is off on this server)."""
    return {"enabled": settings.push_enabled, "public_key": settings.VAPID_PUBLIC_KEY.strip() or None}


@router.get("/subscriptions")
def my_devices(db: Session = Depends(get_db), caregiver: User = Depends(require_caregiver)):
    return {"devices": push_service.device_count(db, caregiver.id)}


@router.post("/subscriptions")
def subscribe(body: SubscriptionIn, db: Session = Depends(get_db), caregiver: User = Depends(require_caregiver)):
    if not settings.push_enabled:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "push_off")
    if not push_service.endpoint_allowed(body.endpoint):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "push_endpoint_not_allowed")
    push_service.save_subscription(db, caregiver, body.endpoint, body.keys.p256dh, body.keys.auth)
    return {"devices": push_service.device_count(db, caregiver.id)}


@router.delete("/subscriptions")
def unsubscribe(body: EndpointIn, db: Session = Depends(get_db), caregiver: User = Depends(require_caregiver)):
    push_service.remove_subscription(db, caregiver, body.endpoint)
    return {"devices": push_service.device_count(db, caregiver.id)}
