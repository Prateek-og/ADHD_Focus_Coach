"""
Child routes:
POST /children: Caregiver creates a child profile and a separate Clerk username/password account.
GET /children -> Caregiver only
GET /children/{child_id} -> Caregiver owning child OR child themselves
PATCH /children/{child_id} -> Caregiver owning child
DELETE /children/{child_id} -> Caregiver owning child
GET /children/{child_id}/export -> Caregiver owning child
GET /children/{child_id}/login -> Caregiver owning child (username only)
POST /children/{child_id}/reset-password -> Caregiver owning child (new password, shown once)
POST /children/{child_id}/sign-in-ticket -> Caregiver owning child (switch device to the child)
"""
from datetime import datetime, timezone
import logging
import re
import secrets

from clerk_backend_api import Clerk
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core import clerk_tickets
from app.core import pin as pin_policy
from app.core import privacy
from app.core.config import settings
from app.core.database import get_db
from app.core.security import (
    get_current_user,
    require_caregiver,
    verify_child_ownership,
    verify_child_access,
)
from app.models.child import Child
from app.models.task import Task, TaskStatus
from app.models.feedback import Feedback
from app.models.child_ai_context import ChildAIContext
from app.models.user import User, UserRole
from app.services.feedback_service import preference_codes
from app.services import memory_store
from app.schemas.child import (
    ChildCreate,
    ChildUpdate,
    ChildResponse,
    ChildExportResponse,
    ExportedMemory,
    ChildLoginResponse,
    ChildPasswordReset,
    ChildPasswordResetResponse,
    SignInTicketResponse,
)

router = APIRouter(prefix="/children", tags=["Children"])
logger = logging.getLogger(__name__)


def _create_clerk_user(username: str, password: str, name: str) -> str:
    """Create a Clerk user and return its Clerk user ID."""
    if not settings.CLERK_SECRET_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication provider is not configured",
        )

    try:
        with Clerk(bearer_auth=settings.CLERK_SECRET_KEY) as clerk:
            user = clerk.users.create(
                username=username,
                password=password,
                first_name=name,
                public_metadata={"app_role": "CHILD"},
            )
        return user.id
    except Exception as exc:
        error = str(getattr(exc, "message", "") or "")
        if not error:
            error = str(getattr(exc, "body", "") or "")
        if not error:
            error = str(exc)
        if getattr(exc, "status_code", None) == 422:
            logger.warning("Clerk rejected child account input: %s", error[:500])
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Clerk rejected the account details. Check password requirements and username settings.",
            ) from exc

        logger.warning(
            "Clerk user creation failed: %s",
            type(exc).__name__,
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not create the child authentication account",
        ) from exc

def _get_clerk_username(clerk_user_id: str) -> str:
    """Return the Clerk username of a child account."""
    if not settings.CLERK_SECRET_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication provider is not configured",
        )
    try:
        with Clerk(bearer_auth=settings.CLERK_SECRET_KEY) as clerk:
            user = clerk.users.get(user_id=clerk_user_id)
        return user.username or ""
    except Exception as exc:
        logger.warning("Clerk user lookup failed: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not load the child's login details",
        ) from exc


def _set_clerk_password(clerk_user_id: str, password: str) -> str:
    """Set a new password on a child account, sign it out elsewhere, return the username."""
    if not settings.CLERK_SECRET_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication provider is not configured",
        )
    try:
        with Clerk(bearer_auth=settings.CLERK_SECRET_KEY) as clerk:
            user = clerk.users.update(
                user_id=clerk_user_id,
                password=password,
                sign_out_of_other_sessions=True,
            )
        return user.username or ""
    except Exception as exc:
        if getattr(exc, "status_code", None) == 422:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Clerk rejected that password. Try a longer or less common one.",
            ) from exc
        logger.warning("Clerk password reset failed: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not reset the child's password",
        ) from exc


# Short, readable words so a caregiver can read the password out to a child.
_PASSWORD_WORDS = (
    "apple", "banana", "cloud", "dolphin", "eagle", "forest", "garden", "honey",
    "island", "jungle", "kitten", "lemon", "mango", "number", "orange", "panda",
    "pencil", "planet", "rabbit", "river", "rocket", "silver", "sunny", "tiger",
    "turtle", "violet", "water", "yellow", "zebra", "puzzle", "candle", "button",
)


def generate_child_password() -> str:
    """Readable random password, e.g. 'Tiger-Mango-4821' (always >= 15 chars)."""
    first, second = (secrets.choice(_PASSWORD_WORDS).capitalize() for _ in range(2))
    return f"{first}-{second}-{secrets.randbelow(9000) + 1000}"


def _delete_clerk_user(clerk_user_id: str) -> None:
    """Best-effort cleanup if local database creation fails."""
    if not settings.CLERK_SECRET_KEY:
        logger.error("Cannot clean up Clerk user: provider is not configured")
        return

    try:
        with Clerk(bearer_auth=settings.CLERK_SECRET_KEY) as clerk:
            clerk.users.delete(user_id=clerk_user_id)
    except Exception as exc:
        # Keep the original database error as the primary failure.
        logger.error(
            "Could not clean up Clerk user after database failure: %s",
            type(exc).__name__,
        )


@router.post("", response_model=ChildResponse, status_code=status.HTTP_201_CREATED)
def create_child(
    data: ChildCreate,
    db: Session = Depends(get_db),
    caregiver: User = Depends(require_caregiver),
) -> ChildResponse:
    """
    Caregiver creates a child profile and a separate Clerk account.
    The password is sent to Clerk and is never stored in our database.
    Needs the caregiver's agreement to the current privacy notice (403 consent_required).
    """
    if privacy.consent_needed(caregiver):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="consent_required")
    username = data.username.strip()

    # Clerk usernames should not contain spaces.
    if not re.fullmatch(r"[A-Za-z0-9_-]{4,64}", username):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Username must be 4–64 characters using letters, numbers, underscores, or hyphens.",
        )

    clerk_user_id = _create_clerk_user(
        username=username,
        password=data.password.get_secret_value(),
        name=data.name,
    )

    child_user = User(
        clerk_user_id=clerk_user_id,
        role=UserRole.CHILD,
    )

    try:
        db.add(child_user)
        db.flush()  # Obtain the local User.id before linking the child profile.

        child = Child(
            caregiver_id=caregiver.id,
            user_id=child_user.id,
            name=data.name,
            age=data.age,
            class_name=data.class_name,
            description=data.description,
            language=data.language,
        )
        db.add(child)
        db.commit()
        db.refresh(child)
        return ChildResponse.model_validate(child)

    
    except Exception as exc:
        logger.warning(
            "Clerk user creation failed: type=%s status=%r message=%s",
            type(exc).__name__,
            getattr(exc, "status_code", None),
            str(getattr(exc, "message", ""))[:500],
        )

        errors = getattr(exc, "errors", None)
        if errors:
            for error in errors[:5]:
                logger.warning(
                    "Clerk error details: code=%r message=%s",
                    getattr(error, "code", None),
                    str(getattr(error, "message", ""))[:300],
                )

        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not create the child authentication account",
        ) from exc



@router.get("", response_model=list[ChildResponse])
def list_children(
    db: Session = Depends(get_db),
    caregiver: User = Depends(require_caregiver),
) -> list[ChildResponse]:
    """Caregiver lists all their owned children."""
    children = db.execute(
        select(Child).where(
            Child.caregiver_id == caregiver.id,
            Child.is_deleted.is_(False),
        )
    ).scalars().all()
    return [ChildResponse.model_validate(child) for child in children]


@router.get("/{child_id}", response_model=ChildResponse)
def get_child(
    child_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ChildResponse:
    """Get child profile (caregiver owning child OR child themselves)."""
    child = verify_child_access(child_id, current_user, db)
    return ChildResponse.model_validate(child)


@router.patch("/{child_id}", response_model=ChildResponse)
def update_child(
    child_id: int,
    data: ChildUpdate,
    db: Session = Depends(get_db),
    caregiver: User = Depends(require_caregiver),
) -> ChildResponse:
    """Caregiver updates an owned child profile."""
    child = verify_child_ownership(child_id, caregiver, db)

    if data.name is not None:
        child.name = data.name
    if data.age is not None:
        child.age = data.age
    if data.class_name is not None:
        child.class_name = data.class_name
    if data.description is not None:
        child.description = data.description
    if data.language is not None:
        child.language = data.language
    if data.max_breaks is not None:
        child.max_breaks = data.max_breaks

    db.commit()
    db.refresh(child)
    return ChildResponse.model_validate(child)


@router.delete("/{child_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_child(
    child_id: int,
    db: Session = Depends(get_db),
    caregiver: User = Depends(require_caregiver),
) -> None:
    """Caregiver soft-deletes an owned child profile."""
    child = verify_child_ownership(child_id, caregiver, db)
    child.is_deleted = True
    child.deleted_at = datetime.now(timezone.utc)
    db.commit()
    return None


def _child_clerk_user_id(child: Child, db: Session) -> str:
    login_user = db.get(User, child.user_id) if child.user_id else None
    if login_user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="This child profile has no login account",
        )
    return login_user.clerk_user_id


@router.get("/{child_id}/login", response_model=ChildLoginResponse)
def get_child_login(
    child_id: int,
    db: Session = Depends(get_db),
    caregiver: User = Depends(require_caregiver),
) -> ChildLoginResponse:
    """Owning caregiver sees the child's sign-in username (never the password)."""
    child = verify_child_ownership(child_id, caregiver, db)
    return ChildLoginResponse(username=_get_clerk_username(_child_clerk_user_id(child, db)))


@router.post("/{child_id}/reset-password", response_model=ChildPasswordResetResponse)
def reset_child_password(
    child_id: int,
    data: ChildPasswordReset | None = None,
    db: Session = Depends(get_db),
    caregiver: User = Depends(require_caregiver),
) -> ChildPasswordResetResponse:
    """
    Owning caregiver sets a new password for the child's account.
    The password is returned once in this response and is never stored by us.
    """
    child = verify_child_ownership(child_id, caregiver, db)
    password = (
        data.password.get_secret_value()
        if data is not None and data.password is not None
        else generate_child_password()
    )
    username = _set_clerk_password(_child_clerk_user_id(child, db), password)
    return ChildPasswordResetResponse(username=username, password=password)


@router.post("/{child_id}/sign-in-ticket", response_model=SignInTicketResponse)
def child_sign_in_ticket(
    child_id: int,
    db: Session = Depends(get_db),
    caregiver: User = Depends(require_caregiver),
) -> SignInTicketResponse:
    """
    Owning caregiver hands the device to the child: returns a 60-second,
    single-use Clerk ticket that signs the browser in as the child's account.
    The caregiver must have a 4-digit PIN first (409 otherwise, also for a PIN
    from before the 4-digit rule), so they can always come back from the
    child's account on this device.
    """
    child = verify_child_ownership(child_id, caregiver, db)
    clerk_user_id = _child_clerk_user_id(child, db)
    if caregiver.caregiver_pin_hash is None or pin_policy.is_old(caregiver.caregiver_pin_hash):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Set a caregiver PIN before switching to the child.",
        )
    ticket = clerk_tickets.create_sign_in_ticket(clerk_user_id)
    return SignInTicketResponse(ticket=ticket)


@router.get("/{child_id}/export", response_model=ChildExportResponse)
def export_child_data(
    child_id: int,
    db: Session = Depends(get_db),
    caregiver: User = Depends(require_caregiver),
) -> ChildExportResponse:
    """Caregiver exports all data for an owned child."""
    child = verify_child_ownership(child_id, caregiver, db)

    tasks = db.execute(
        select(Task).where(Task.child_id == child_id)
    ).scalars().all()
    completed_tasks = sum(
        1 for task in tasks if task.status == TaskStatus.COMPLETED
    )

    feedbacks = db.execute(
        select(Feedback).where(Feedback.child_id == child_id)
    ).scalars().all()
    context = db.execute(
        select(ChildAIContext).where(ChildAIContext.child_id == child_id)
    ).scalar_one_or_none()

    return ChildExportResponse(
        child=ChildResponse.model_validate(child),
        total_tasks=len(tasks),
        completed_tasks=completed_tasks,
        total_feedback=len(feedbacks),
        preferences=context.preferences if context else None,
        preference_codes=preference_codes(context.preferences if context else None),
        memories=[
            ExportedMemory.model_validate(m, from_attributes=True)
            for m in memory_store.memories_for_child(db, child_id)
        ],
    )
