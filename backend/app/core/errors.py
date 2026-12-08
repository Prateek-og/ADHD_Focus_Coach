"""Helpers for error details that are informative in development only."""

from app.core.config import settings


def unavailable_detail(message: str, exc: BaseException) -> str:
    """
    In development, append the real cause so a failing AI or safety call is
    visible in the UI and logs instead of looking like a generic outage.
    In other environments, return only the generic message.
    """
    if not settings.is_dev:
        return message
    return f"{message} [{settings.ai_provider}: {type(exc).__name__}: {str(exc)[:240]}]"
