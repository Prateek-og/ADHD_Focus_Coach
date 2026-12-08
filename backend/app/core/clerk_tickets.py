"""
Short-lived Clerk sign-in tickets used to switch accounts on a shared device.

The backend decides *who* may get a ticket (a caregiver for their own child;
a child's device for its caregiver only after the caregiver PIN). The browser
then signs in with the ticket, so the resulting session is a real Clerk
session for that account and every API call carries that account's token.
"""

from __future__ import annotations

import logging

from clerk_backend_api import Clerk
from fastapi import HTTPException, status

from app.core.config import settings

logger = logging.getLogger(__name__)

# Long enough for a sign-out + sign-in round trip, short enough to be useless if leaked.
TICKET_TTL_SECONDS = 60


def create_sign_in_ticket(clerk_user_id: str) -> str:
    """Return a single-use Clerk sign-in token for ``clerk_user_id``."""
    if not settings.CLERK_SECRET_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication provider is not configured",
        )
    try:
        with Clerk(bearer_auth=settings.CLERK_SECRET_KEY) as clerk:
            token = clerk.sign_in_tokens.create(
                request={"user_id": clerk_user_id, "expires_in_seconds": TICKET_TTL_SECONDS}
            )
        return token.token
    except Exception as exc:
        logger.warning("Clerk sign-in token creation failed: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not start the account switch",
        ) from exc
