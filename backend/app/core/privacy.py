"""
The privacy notice the caregiver agrees to (frontend /privacy, src/i18n/locales privacy.*).

Change NOTICE_VERSION whenever the notice's meaning changes: every caregiver is then asked
to agree again before adding a child (GET /auth/me -> consent.needed).
"""

NOTICE_VERSION = "2026-12-13"


def consent_needed(user) -> bool:
    """A caregiver who has not agreed to the current notice."""
    return str(user.role).endswith("CAREGIVER") and user.consent_version != NOTICE_VERSION
