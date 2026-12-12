"""
Deterministic feedback retention and preference derivation.

Rules:
- Retain only the latest 10 feedback submissions per child.
- Derive preferences only from the structured `helped_by` answer.
- An option must occur at least twice in the retained window.
- Rank by frequency, then most recent occurrence; keep at most 3.
- No LLM call or predictive inference is used.
"""

from collections import defaultdict
import logging

from fastapi import HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.feedback import Feedback
from app.models.child_ai_context import ChildAIContext
from app.models.task import Task
from app.models.child import Child
from app.schemas.feedback import FeedbackCreate
from app.models.child_text_alert import AlertSource
from app.safety import child_text
from app.services import child_alerts, memory_store

logger = logging.getLogger(__name__)

MAX_FEEDBACK_ROWS = 10
MIN_PATTERN_OCCURRENCES = 2
MAX_PREFERENCES = 3

# Feedback options are stored as stable uppercase IDs (see schemas.feedback.HelpedBy).
# Normalize with strip().upper() before lookup.
HELPED_BY_PREFERENCES = {
    "SMALL_STEPS": "Prefers tasks broken into small steps.",
    "ENCOURAGEMENT": "Benefits from encouragement during tasks.",
    "TIMER": "Benefits from timer-based focus sessions.",
    "SHORT_BREAKS": "Benefits from short breaks during tasks.",
    "QUIET_SPACE": "Benefits from a quiet workspace.",
    # "Something else" is intentionally omitted: it does not identify
    # which alternative support was useful.
}


def preference_codes(preference_text: str | None) -> list[str]:
    """
    The helped_by codes behind a stored preference text, in the same order.
    Lets the app show learned preferences in the child's language instead of
    the English sentences kept for the AI prompt.
    """
    by_sentence = {sentence: code for code, sentence in HELPED_BY_PREFERENCES.items()}
    parts = [p.strip() for p in (preference_text or "").split(";")]
    return [by_sentence[p] for p in parts if p in by_sentence]


def derive_preferences(feedback_rows: list[Feedback]) -> list[str]:
    """
    Derive up to three preference rules from newest-first feedback rows.

    The function is deterministic: for the same ordered rows it always
    returns the same preferences.
    """
    counts: dict[str, int] = defaultdict(int)
    latest_position: dict[str, int] = {}

    for position, row in enumerate(feedback_rows):
        answer = (row.helped_by or "").strip().upper()
        if answer not in HELPED_BY_PREFERENCES:
            continue

        counts[answer] += 1
        # Rows are newest-first, so the first occurrence is the most recent.
        latest_position.setdefault(answer, position)

    eligible = [
        answer
        for answer, count in counts.items()
        if count >= MIN_PATTERN_OCCURRENCES
    ]

    eligible.sort(
        key=lambda answer: (
            -counts[answer],
            latest_position[answer],
        )
    )

    return [
        HELPED_BY_PREFERENCES[answer]
        for answer in eligible[:MAX_PREFERENCES]
    ]


class FeedbackService:
    @staticmethod
    def submit_feedback(
        db: Session,
        task: Task,
        child: Child,
        data: FeedbackCreate,
    ) -> Feedback:
        """
        Save feedback, prune history to the latest 10 rows, and recalculate
        the child's current preferences in one database transaction.

        A note (comment) goes through the fixed word check first
        (app/safety/child_text.py); a match stores an alert for the caregiver
        in the same transaction. The result is on feedback.screen.
        """
        if task.child_id != child.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Task does not belong to child",
            )
        existing = FeedbackService.existing_feedback(db, child.id, task.id)
        if existing is not None:
            return existing

        try:
            # Serialize feedback submissions for this child. This prevents
            # concurrent requests from racing during pruning/recalculation.
            locked_child = db.execute(
                select(Child)
                .where(Child.id == child.id)
                .with_for_update()
            ).scalar_one_or_none()

            if locked_child is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Child not found",
                )

            feedback = Feedback(
                child_id=child.id,
                task_id=task.id,
                task_difficulty=data.task_difficulty,
                hardest_part=data.hardest_part,
                helped_by=data.helped_by,
                instruction_clarity=data.instruction_clarity,
                focus_level=data.focus_level,
                when_stuck=data.when_stuck,
                next_time=data.next_time,
                comment=data.comment,
            )
            db.add(feedback)
            db.flush()  # Assign ID and make the new row visible to this transaction.

            screen = child_text.screen(data.comment) if data.comment else child_text.Screen()
            if screen.level:
                child_alerts.add_alert(
                    db, child,
                    level=screen.level, category=screen.category, source=AlertSource.WORD_CHECK,
                    text=data.comment, pattern=screen.pattern, feedback_id=feedback.id,
                )

            latest_feedback = list(
                db.execute(
                    select(Feedback)
                    .where(Feedback.child_id == child.id)
                    .order_by(
                        Feedback.created_at.desc(),
                        Feedback.id.desc(),
                    )
                    .limit(MAX_FEEDBACK_ROWS)
                ).scalars().all()
            )

            retained_ids = [row.id for row in latest_feedback]

            # Delete all older feedback rows outside the rolling window.
            db.execute(
                delete(Feedback).where(
                    Feedback.child_id == child.id,
                    Feedback.id.not_in(retained_ids),
                )
            )

            preferences = derive_preferences(latest_feedback)
            memory_store.sync_answer_memories(
                db, child.id, preference_codes("; ".join(preferences))
            )

            context = db.execute(
                select(ChildAIContext)
                .where(ChildAIContext.child_id == child.id)
                .with_for_update()
            ).scalar_one_or_none()

            preference_text = "; ".join(preferences)

            if context is None:
                context = ChildAIContext(
                    child_id=child.id,
                    preferences=preference_text,
                )
                db.add(context)
            else:
                # Replace derived preferences; never append stale rules.
                context.preferences = preference_text

            db.commit()
            db.refresh(feedback)
            feedback.screen = screen
            return feedback

        except IntegrityError:
            # The same feedback arrived twice at the same moment.
            db.rollback()
            existing = FeedbackService.existing_feedback(db, child.id, task.id)
            if existing is None:
                raise
            return existing
        except Exception:
            db.rollback()
            raise

    @staticmethod
    def existing_feedback(db: Session, child_id: int, task_id: int) -> Feedback | None:
        return db.execute(
            select(Feedback).where(Feedback.child_id == child_id, Feedback.task_id == task_id)
        ).scalar_one_or_none()

    @staticmethod
    def get_feedback_for_child(
        db: Session,
        child_id: int,
    ) -> list[Feedback]:
        """
        Return the retained feedback history (at most 10 rows).
        Older rows are pruned during each successful submission.
        """
        return list(
            db.execute(
                select(Feedback)
                .where(Feedback.child_id == child_id)
                .order_by(
                    Feedback.created_at.desc(),
                    Feedback.id.desc(),
                )
                .limit(MAX_FEEDBACK_ROWS)
            ).scalars().all()
        )
