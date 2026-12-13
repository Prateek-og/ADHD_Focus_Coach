"""
The Market and the buddy's look, per child (Phase 4 backlog).

GET /market?child_id=           -> points, accessories with unlock points, characters
GET /children/{child_id}/avatar -> the buddy's look
PUT /children/{child_id}/avatar -> save it (rules: app/core/collectibles.py)
GET /children/{child_id}/sound  -> whether the app plays its sounds for this child
PUT /children/{child_id}/sound  -> switch them on or off (the child's own mute button)

The child (own profile) and the owning caregiver may use all of them.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core import collectibles
from app.core.database import get_db
from app.core.security import get_authorized_child_ids, get_child_for_user, get_current_user
from app.models.child import Child
from app.models.user import User, UserRole
from app.services.progress_service import ProgressService

router = APIRouter(tags=["Market"])


class AccessoryItem(BaseModel):
    id: str
    unlock_points: int
    unlocked: bool


class CharacterItem(BaseModel):
    id: str
    accessories: list[str]


class MarketResponse(BaseModel):
    child_id: int
    points: int
    accessories: list[AccessoryItem]
    characters: list[CharacterItem]


class Avatar(BaseModel):
    character: str = Field(min_length=1, max_length=20)
    accessories: list[str] = Field(default_factory=list, max_length=4)


def _avatar_of(child: Child) -> Avatar:
    return Avatar(
        character=collectibles.character_of(child.avatar_character),
        accessories=list(child.avatar_accessories or []),
    )


@router.get("/market", response_model=MarketResponse)
def get_market(
    child_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MarketResponse:
    if child_id is None:
        ids = get_authorized_child_ids(user, db)
        if user.role != UserRole.CHILD or len(ids) != 1:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="child_id is required")
        child_id = ids[0]
    child = get_child_for_user(child_id, user, db)
    points = ProgressService.points_earned(db, child.id)
    return MarketResponse(
        child_id=child.id,
        points=points,
        accessories=[
            AccessoryItem(
                id=a,
                unlock_points=collectibles.ACCESSORY_UNLOCK_POINTS[a],
                unlocked=collectibles.is_unlocked(a, points),
            )
            for a in collectibles.ACCESSORIES
        ],
        characters=[
            CharacterItem(id=c, accessories=list(allowed))
            for c, allowed in collectibles.CHARACTERS.items()
        ],
    )


@router.get("/children/{child_id}/avatar", response_model=Avatar)
def get_avatar(
    child_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Avatar:
    return _avatar_of(get_child_for_user(child_id, user, db))


@router.put("/children/{child_id}/avatar", response_model=Avatar)
def put_avatar(
    child_id: int,
    data: Avatar,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Avatar:
    child = get_child_for_user(child_id, user, db)
    points = ProgressService.points_earned(db, child.id)
    try:
        accessories = collectibles.check_avatar(data.character, data.accessories, points)
    except collectibles.AvatarError as exc:
        code = status.HTTP_403_FORBIDDEN if exc.locked else status.HTTP_422_UNPROCESSABLE_CONTENT
        raise HTTPException(status_code=code, detail=str(exc)) from exc
    child.avatar_character = data.character
    child.avatar_accessories = accessories
    db.commit()
    return _avatar_of(child)


class Sound(BaseModel):
    on: bool


@router.get("/children/{child_id}/sound", response_model=Sound)
def get_sound(
    child_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Sound:
    return Sound(on=get_child_for_user(child_id, user, db).sound_on)


@router.put("/children/{child_id}/sound", response_model=Sound)
def put_sound(
    child_id: int,
    data: Sound,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Sound:
    child = get_child_for_user(child_id, user, db)
    child.sound_on = data.on
    db.commit()
    return Sound(on=child.sound_on)
