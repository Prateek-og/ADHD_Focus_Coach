"""
Learning from the child's Done note, after the response has been sent
(FastAPI BackgroundTasks). The child has already seen a fixed reply; nothing
here ever answers the child.

- A note the fixed word check flagged never comes here (and is checked again).
- Gemini's "concern" flag, or the input safety check refusing the note, adds a
  quiet "worth a look" item for the caregiver (watch level, no notification).
- Otherwise 0 to 2 items go to "What your buddy remembers".
"""

import logging

from app.core import database
from app.models.child import Child
from app.models.child_text_alert import AlertSource
from app.models.feedback import Feedback
from app.safety import child_text
from app.services import child_alerts, memory_store
from app.services.ai_service import AIService

logger = logging.getLogger(__name__)

# Not one of the word check's categories: the caregiver sees "worth a look".
WORTH_A_LOOK = "worth_a_look"


def learn_from_note(feedback_id: int) -> None:
    try:
        with database.background_session() as db:
            _learn(db, feedback_id)
    except Exception:
        logger.exception("Learning from note %s failed; nothing stored.", feedback_id)


def _learn(db, feedback_id: int) -> None:
    feedback = db.get(Feedback, feedback_id)
    if feedback is None or not feedback.comment:
        return
    if child_text.screen(feedback.comment).level:
        return  # flagged text never goes to Gemini
    child = db.get(Child, feedback.child_id)
    if child is None:
        return
    result, blocked = AIService.note_memories(db, child, feedback.comment)
    if blocked or (result is not None and result.concern):
        child_alerts.add_alert(
            db, child, level=child_text.WATCH, category=WORTH_A_LOOK,
            source=AlertSource.SAFETY_RAIL if blocked else AlertSource.AI_CHECK,
            text=feedback.comment, feedback_id=feedback.id,
        )
    elif result is not None and result.memories:
        memory_store.add_typed(db, child.id, result.memories, feedback.id)
    db.commit()
