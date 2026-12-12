"""Feedback endpoints for child submissions and caregiver review."""

from fastapi import APIRouter, BackgroundTasks, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    get_child_for_user,
    require_caregiver,
    require_child_role,
    verify_child_ownership,
    verify_task_child_only,
)
from app.models.user import User
from app.schemas.feedback import ChildReply, FeedbackCreate, FeedbackResponse, FeedbackSubmitResponse
from app.safety import replies
from app.services.ai_service import child_language
from app.services import memory_service
from app.services.feedback_service import FeedbackService

router = APIRouter(tags=["Feedback"])


@router.post(
    "/tasks/{task_id}/feedback",
    response_model=FeedbackSubmitResponse,
    status_code=status.HTTP_201_CREATED,
)
def submit_task_feedback(
    task_id: int,
    data: FeedbackCreate,
    response: Response,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    child_user: User = Depends(require_child_role),
) -> FeedbackSubmitResponse:
    """
    201 for new feedback; 200 with the first one if this task already has
    feedback. A worrying note gets a fixed reply (never AI) in the child's
    language; the caregiver is alerted (app/services/child_alerts.py).
    Any other note is read by Gemini after the response, for "What your
    buddy remembers" (app/services/memory_service.py).
    """
    task = verify_task_child_only(db, task_id, child_user)
    child = get_child_for_user(task.child_id, child_user, db)
    existing = FeedbackService.existing_feedback(db, child.id, task.id)
    if existing is not None:
        response.status_code = status.HTTP_200_OK
        return FeedbackSubmitResponse.model_validate(existing)
    feedback = FeedbackService.submit_feedback(db, task, child, data)
    result = FeedbackSubmitResponse.model_validate(feedback)
    level = feedback.screen.level
    if level:
        result.reply = ChildReply(
            code=f"worry_{level}",
            text=replies.child_reply(level, child_language(child)),
            mood=replies.MOOD,
        )
    elif feedback.comment:
        background_tasks.add_task(memory_service.learn_from_note, feedback.id)
    return result


@router.get(
    "/children/{child_id}/feedback",
    response_model=list[FeedbackResponse],
)
def get_child_feedback(
    child_id: int,
    db: Session = Depends(get_db),
    caregiver: User = Depends(require_caregiver),
) -> list[FeedbackResponse]:
    verify_child_ownership(child_id, caregiver, db)
    feedbacks = FeedbackService.get_feedback_for_child(db, child_id)
    return [FeedbackResponse.model_validate(item) for item in feedbacks]
