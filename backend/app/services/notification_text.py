"""
Notification text in English and formal Hindi.

A notification stores a message code (message_key) and its parameters
(message_params), so the web app can show it in the reader's language.
`message` keeps a ready-made sentence in the recipient's language for
channels that can't translate (push), and for older rows without a code.
The web app's copy of these sentences is in frontend/src/i18n/locales.
"""

from app.ai.language import normalize

TASK_REMINDER = "notify.msg.TASK_REMINDER"

_MESSAGES = {
    # Sent at the scheduled time, so no clock time is needed in the text.
    TASK_REMINDER: {
        "en": 'It\'s time for "{title}".',
        "hi": '"{title}" का समय हो गया है।',
    },
}


def render(key: str, params: dict | None, language: str | None) -> str:
    template = _MESSAGES[key][normalize(language)]
    return template.format(**(params or {}))


def task_reminder(title: str, language: str | None) -> tuple[str, dict, str]:
    """(message_key, message_params, message) for a task reminder."""
    params = {"title": title}
    return TASK_REMINDER, params, render(TASK_REMINDER, params, language)
