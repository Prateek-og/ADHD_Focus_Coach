"""
"What your buddy remembers", for the caregiver who owns the child. The child
can't read or delete these.

GET    /children/{child_id}/memories              in the caregiver's language
DELETE /children/{child_id}/memories/{memory_id}  forget one (hard delete)
DELETE /children/{child_id}/memories              forget everything
"""

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.ai.language import normalize
from app.core.database import get_db
from app.core.security import require_caregiver, verify_child_ownership
from app.models.user import User
from app.services import memory_store

router = APIRouter(prefix="/children/{child_id}/memories", tags=["Buddy memories"])


class MemoryResponse(BaseModel):
    id: int
    kind: str
    text: str
    source: str  # typed | answers
    created_at: datetime


class MemoriesResponse(BaseModel):
    items: list[MemoryResponse]
    # smaller | normal | bigger: how new tasks will be broken down.
    step_size: str


@router.get("", response_model=MemoriesResponse)
def list_memories(child_id: int, db: Session = Depends(get_db),
                  caregiver: User = Depends(require_caregiver)) -> MemoriesResponse:
    verify_child_ownership(child_id, caregiver, db)
    hindi = normalize(caregiver.language) == "hi"
    return MemoriesResponse(
        items=[
            MemoryResponse(id=m.id, kind=m.kind, text=m.text_hi if hindi else m.text_en,
                           source=m.source, created_at=m.created_at)
            for m in memory_store.memories_for_child(db, child_id)
        ],
        step_size=memory_store.step_size_hint(db, child_id),
    )


@router.delete("/{memory_id}", status_code=status.HTTP_204_NO_CONTENT)
def forget_one(child_id: int, memory_id: int, db: Session = Depends(get_db),
               caregiver: User = Depends(require_caregiver)) -> None:
    verify_child_ownership(child_id, caregiver, db)
    if not memory_store.forget(db, child_id, memory_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Memory not found")


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
def forget_all(child_id: int, db: Session = Depends(get_db),
               caregiver: User = Depends(require_caregiver)) -> None:
    verify_child_ownership(child_id, caregiver, db)
    memory_store.forget(db, child_id)
