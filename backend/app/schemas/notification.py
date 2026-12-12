from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.notification import (
    NotificationStatus,
    NotificationType,
)


class NotificationCreate(BaseModel):
    child_id: int
    task_id: int | None = None
    type: NotificationType
    message: str
    scheduled_at: datetime

class PushTokenRequest(BaseModel):
    expo_push_token: str


class NotificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    child_id: int
    task_id: int | None
    type: NotificationType
    message: str
    message_key: str | None = None
    message_params: dict | None = None
    scheduled_at: datetime
    status: NotificationStatus
    # Read by the user asking (per reader: a caregiver also sees the child's).
    read: bool = False