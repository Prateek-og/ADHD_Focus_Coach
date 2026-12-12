"""
"What your buddy remembers" (app/models/buddy_memory.py) and the difficulty
answers that shape future steps. No AI in this module: Gemini's part is in
app/services/memory_service.py.
"""

import re
from datetime import datetime

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.ai import memories as memory_rules
from app.models.buddy_memory import BuddyMemory, MemorySource
from app.models.feedback import Feedback

MAX_MEMORIES = 20
PROMPT_ITEMS = 5
HARD_ANSWERS = ("A_LITTLE_DIFFICULT", "VERY_DIFFICULT")
EASY_ANSWERS = ("SUPER_EASY", "A_LITTLE_EASY")
_STOP = {"the", "a", "an", "to", "of", "and", "is", "are", "very", "really"}


def recent_answers(db: Session, child_id: int, n: int = 3) -> list[str]:
    """The child's last n difficulty answers, newest first."""
    return [a for a in db.execute(
        select(Feedback.task_difficulty)
        .where(Feedback.child_id == child_id, Feedback.task_difficulty.is_not(None))
        .order_by(Feedback.created_at.desc(), Feedback.id.desc())
        .limit(n)
    ).scalars().all()]


def step_size_hint(db: Session, child_id: int) -> str:
    """smaller (2+ of the last 3 answers hard), bigger (the last 3 easy) or normal."""
    answers = recent_answers(db, child_id)
    if sum(a in HARD_ANSWERS for a in answers) >= 2:
        return "smaller"
    if len(answers) == 3 and all(a in EASY_ANSWERS for a in answers):
        return "bigger"
    return "normal"


def memories_for_child(db: Session, child_id: int) -> list[BuddyMemory]:
    """Newest first (a merged repeat counts as new)."""
    return list(db.execute(
        select(BuddyMemory)
        .where(BuddyMemory.child_id == child_id)
        .order_by(BuddyMemory.updated_at.desc(), BuddyMemory.id.desc())
    ).scalars().all())


def prompt_text(db: Session, child_id: int) -> str:
    """Up to 5 recent English items for the AI prompts, as plain data."""
    return "; ".join(m.text_en.rstrip(".") for m in memories_for_child(db, child_id)[:PROMPT_ITEMS])


def _words(text: str) -> set[str]:
    """Content words, plural folded ("dinosaurs" = "dinosaur")."""
    return {w[:-1] if len(w) > 3 and w.endswith("s") else w
            for w in re.findall(r"[a-z]+", text.lower()) if w not in _STOP}


def _similar(a: str, b: str) -> bool:
    """Most words shared: "Likes dinosaurs" = "Likes dinosaurs a lot", not "Likes cats" = "Likes bats"."""
    a, b = _words(a), _words(b)
    return bool(a and b) and len(a & b) / len(a | b) >= 0.6


def _trim(db: Session, child_id: int) -> None:
    extra = memories_for_child(db, child_id)[MAX_MEMORIES:]
    for memory in extra:
        db.delete(memory)


def add_typed(db: Session, child_id: int, items: list[memory_rules.MemoryItem],
              feedback_id: int | None) -> list[BuddyMemory]:
    """Store items from a note; a repeat (same kind, similar English) is merged. The caller commits."""
    now = datetime.utcnow()
    existing = memories_for_child(db, child_id)
    stored = []
    for item in items:
        same = next((m for m in existing if m.kind == item.kind and _similar(m.text_en, item.en)), None)
        if same is not None:
            same.updated_at = now
            stored.append(same)
            continue
        memory = BuddyMemory(
            child_id=child_id, kind=item.kind, text_en=item.en, text_hi=item.hi,
            source=MemorySource.TYPED, feedback_id=feedback_id, created_at=now, updated_at=now,
        )
        db.add(memory)
        existing.append(memory)
        stored.append(memory)
    db.flush()
    _trim(db, child_id)
    return stored


def sync_answer_memories(db: Session, child_id: int, codes: list[str]) -> None:
    """
    Items from the "What helped?" answers mirror the current pattern
    (feedback_service.derive_preferences): a deleted one comes back while the
    answers keep showing it. The caller commits.
    """
    have = {m.code: m for m in db.execute(
        select(BuddyMemory).where(BuddyMemory.child_id == child_id,
                                  BuddyMemory.source == MemorySource.ANSWERS)
    ).scalars().all()}
    for code, memory in have.items():
        if code not in codes:
            db.delete(memory)
    now = datetime.utcnow()
    for code in codes:
        if code not in have and code in memory_rules.ANSWER_MEMORIES:
            kind, en, hi = memory_rules.ANSWER_MEMORIES[code]
            db.add(BuddyMemory(child_id=child_id, kind=kind, text_en=en, text_hi=hi,
                               source=MemorySource.ANSWERS, code=code, created_at=now, updated_at=now))
    db.flush()
    _trim(db, child_id)


def forget(db: Session, child_id: int, memory_id: int | None = None) -> int:
    """Hard delete one item, or all of them. Returns how many were deleted."""
    query = delete(BuddyMemory).where(BuddyMemory.child_id == child_id)
    if memory_id is not None:
        query = query.where(BuddyMemory.id == memory_id)
    count = db.execute(query).rowcount
    db.commit()
    return count
