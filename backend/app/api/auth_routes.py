
"""
Authentication routes.

POST /auth/onboard -> Create the application user after Clerk authentication.
GET  /auth/me      -> Return the current application user.
GET/PUT/DELETE /auth/caregiver-pin -> Caregiver manages an optional switch-back PIN.
POST   /auth/consent   -> The caregiver agrees to the current privacy notice (needed before adding a child).
GET    /auth/me/export -> The caregiver's and their children's data, as JSON.
DELETE /auth/me        -> The caregiver deletes their account and all their children's data for good.
POST /auth/caregiver-unlock -> From a child session: PIN -> caregiver sign-in ticket.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core import clerk_tickets
from app.core import pin as pin_policy
from app.core import privacy
from app.core.database import get_db
from app.core.security import (
    get_clerk_identity,
    get_current_user,
    require_caregiver,
    require_child_role,
)
from app.models.child import Child
from app.models.user import User
from app.services import account_service
from app.schemas.user import (
    CaregiverPinSet,
    CaregiverPinStatus,
    CaregiverUnlockRequest,
    CaregiverUnlockResponse,
    MeUpdate,
    UserOnboardRequest,
    UserResponse,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/onboard", response_model=UserResponse)
def onboard_user(
    request: UserOnboardRequest,
    clerk_user_id: str = Depends(get_clerk_identity),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Register a verified Clerk identity in the application."""

    existing_user = db.execute(
        select(User).where(User.clerk_user_id == clerk_user_id)
    ).scalar_one_or_none()

    if existing_user is not None:
        if existing_user.role != request.role:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "Your application role is already set and cannot "
                    "be changed through onboarding."
                ),
            )

        return UserResponse.model_validate(existing_user)

    user = User(
        clerk_user_id=clerk_user_id,
        role=request.role,
    )

    db.add(user)

    try:
        db.commit()
        db.refresh(user)
        return UserResponse.model_validate(user)

    except IntegrityError:
        # Another simultaneous request may have created this user first.
        db.rollback()

        existing_user = db.execute(
            select(User).where(User.clerk_user_id == clerk_user_id)
        ).scalar_one_or_none()

        if existing_user is not None:
            if existing_user.role != request.role:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Application role has already been assigned.",
                )

            return UserResponse.model_validate(existing_user)

        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Could not register user; retry the request.",
        )


# @router.get("/me", response_model=UserResponse)
# def get_me(
#     current_user: User = Depends(get_current_user),
# ) -> UserResponse:
#     """Return the authenticated application user's identity and role."""
#     return UserResponse.model_validate(current_user)
@router.get("/me")
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    me = {
        "id": current_user.id,
        "clerk_user_id": current_user.clerk_user_id,
        "role": str(current_user.role),
        # The caregiver's own language (a child's is in "child" below).
        "language": current_user.language or "en",
    }
    if str(current_user.role).endswith("CAREGIVER"):
        me["sound_on"] = current_user.sound_on is not False
        me["consent"] = {
            "version": current_user.consent_version,
            "at": current_user.consent_at.isoformat() if current_user.consent_at else None,
            "current": privacy.NOTICE_VERSION,
            "needed": privacy.consent_needed(current_user),
        }
    # A child account also gets its own profile basics, so the app can show
    # the child's language without caregiver-only endpoints.
    child = db.execute(
        select(Child).where(Child.user_id == current_user.id, Child.is_deleted.is_(False))
    ).scalar_one_or_none()
    if child is not None:
        me["child"] = {"id": child.id, "name": child.name, "language": child.language, "sound_on": child.sound_on}
    return me

@router.patch("/me")
def update_me(
    data: MeUpdate,
    db: Session = Depends(get_db),
    caregiver: User = Depends(require_caregiver),
):
    """The caregiver saves their own settings: app language (used for insights and alerts too)
    and sounds in the grown-up area (on by default). Only the fields given change."""
    if data.language is not None:
        caregiver.language = data.language
    if data.sound_on is not None:
        caregiver.sound_on = data.sound_on
    db.commit()
    return {"language": caregiver.language, "sound_on": caregiver.sound_on is not False}


# ---------------------------------------------------------------------------
# Optional caregiver PIN (switching back from a child's session)
#
# Separate logins stay the security boundary: a child's token can never call
# caregiver endpoints. The PIN only lets the caregiver get back to their own
# account on a shared device without typing their password. Without a PIN set,
# the caregiver signs in normally.
# ---------------------------------------------------------------------------


@router.get("/caregiver-pin", response_model=CaregiverPinStatus)
def get_caregiver_pin_status(caregiver: User = Depends(require_caregiver)) -> CaregiverPinStatus:
    return CaregiverPinStatus(is_set=caregiver.caregiver_pin_hash is not None,
                              needs_new=pin_policy.is_old(caregiver.caregiver_pin_hash))


@router.put("/caregiver-pin", response_model=CaregiverPinStatus)
def set_caregiver_pin(
    data: CaregiverPinSet,
    db: Session = Depends(get_db),
    caregiver: User = Depends(require_caregiver),
) -> CaregiverPinStatus:
    if not pin_policy.is_valid_pin(data.pin):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="PIN must be exactly 4 digits.",
        )
    caregiver.caregiver_pin_hash = pin_policy.hash_pin(data.pin)
    caregiver.pin_failed_attempts = 0
    caregiver.pin_locked_until = None
    db.commit()
    return CaregiverPinStatus(is_set=True)


@router.delete("/caregiver-pin", response_model=CaregiverPinStatus)
def remove_caregiver_pin(
    db: Session = Depends(get_db),
    caregiver: User = Depends(require_caregiver),
) -> CaregiverPinStatus:
    caregiver.caregiver_pin_hash = None
    caregiver.pin_failed_attempts = 0
    caregiver.pin_locked_until = None
    db.commit()
    return CaregiverPinStatus(is_set=False)


@router.post("/caregiver-unlock", response_model=CaregiverUnlockResponse)
def caregiver_unlock(
    data: CaregiverUnlockRequest,
    db: Session = Depends(get_db),
    child_user: User = Depends(require_child_role),
) -> CaregiverUnlockResponse:
    """From a child's session: the caregiver's PIN returns a caregiver sign-in ticket."""
    child = db.execute(
        select(Child).where(Child.user_id == child_user.id, Child.is_deleted.is_(False))
    ).scalar_one_or_none()
    caregiver = db.get(User, child.caregiver_id) if child else None
    if caregiver is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Caregiver not found")
    if caregiver.caregiver_pin_hash is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No caregiver PIN is set. Sign in with the caregiver password instead.",
        )

    wait = pin_policy.locked_seconds_left(caregiver.pin_locked_until)
    if wait:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many wrong PINs. Try again in {(wait + 59) // 60} minutes or sign in with the password.",
            headers={"Retry-After": str(wait)},
        )

    if not pin_policy.verify_pin(data.pin, caregiver.caregiver_pin_hash):
        caregiver.pin_failed_attempts = (caregiver.pin_failed_attempts or 0) + 1
        if caregiver.pin_failed_attempts >= pin_policy.MAX_ATTEMPTS:
            caregiver.pin_failed_attempts = 0
            caregiver.pin_locked_until = pin_policy.lockout_until()
        db.commit()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Wrong PIN.")

    caregiver.pin_failed_attempts = 0
    caregiver.pin_locked_until = None
    if pin_policy.is_old(caregiver.caregiver_pin_hash):
        # An old PIN that is 4 digits: now known to fit the rule, so keep it in the new form.
        caregiver.caregiver_pin_hash = pin_policy.hash_pin(data.pin)
    db.commit()
    return CaregiverUnlockResponse(ticket=clerk_tickets.create_sign_in_ticket(caregiver.clerk_user_id))


# ─── Privacy: consent, export, deleting the account ──────────────────

class ConsentRequest(BaseModel):
    version: str


@router.post("/consent")
def give_consent(
    data: ConsentRequest,
    db: Session = Depends(get_db),
    caregiver: User = Depends(require_caregiver),
):
    """The caregiver agrees to the notice they were shown; it must be the current one."""
    if data.version != privacy.NOTICE_VERSION:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="The privacy notice has changed; please read it again.")
    caregiver.consent_version = privacy.NOTICE_VERSION
    caregiver.consent_at = datetime.now(timezone.utc)
    db.commit()
    return {"version": caregiver.consent_version, "at": caregiver.consent_at.isoformat(), "needed": False}


@router.get("/me/export")
def export_my_data(
    db: Session = Depends(get_db),
    caregiver: User = Depends(require_caregiver),
):
    """Everything stored about the caregiver and their children (no PIN hash, no sign-in ids)."""
    data = account_service.export_caregiver(db, caregiver)
    return JSONResponse(data, headers={"Content-Disposition": 'attachment; filename="focus-buddy-data.json"'})


class DeleteAccountRequest(BaseModel):
    confirm: bool


@router.delete("/me")
def delete_my_account(
    data: DeleteAccountRequest,
    db: Session = Depends(get_db),
    caregiver: User = Depends(require_caregiver),
):
    """Deletes the caregiver, all their children's data and their sign-in accounts, for good."""
    if not data.confirm:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Confirm the deletion.")
    result = account_service.delete_caregiver_account(db, caregiver)
    failed = account_service.delete_clerk_users(result["clerk_user_ids"])
    return {"deleted": True, "rows": result["counts"], "sign_in_accounts_not_removed": failed}

