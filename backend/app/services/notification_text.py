"""
Notification text in English and formal Hindi.

A notification stores a message code (message_key) and its parameters
(message_params), so the web app can show it in the reader's language.
`message` keeps a ready-made sentence in the recipient's language for
channels that can't translate (push), and for older rows without a code.
The web app's copy of these sentences is in frontend/src/i18n/locales.
"""

from app.ai.language import normalize
from app.safety.replies import HELPLINES

TASK_REMINDER = "notify.msg.TASK_REMINDER"
TASK_BLOCKED = "notify.msg.TASK_BLOCKED"
CHILD_WORRY = "notify.msg.CHILD_WORRY"

# Web push for an urgent note (Phase 6). Never the child's words or name: lock screens show it.
URGENT_PUSH = {
    "en": ("Focus Buddy", "Please open the app. There is an important note."),
    "hi": ("फ़ोकस बडी", "कृपया ऐप खोलें। एक ज़रूरी नोट है।"),
}

_MESSAGES = {
    # Sent at the scheduled time, so no clock time is needed in the text.
    TASK_REMINDER: {
        "en": 'It\'s time for "{title}".',
        "hi": '"{title}" का समय हो गया है।',
    },
    # To the caregiver, when a delayed safety check refuses a task.
    TASK_BLOCKED: {
        "en": 'The safety check stopped "{title}". Your child can\'t see this task now. Please edit or delete it.',
        "hi": 'सुरक्षा जाँच ने "{title}" को रोक दिया है। यह काम अब आपके बच्चे को नहीं दिखता। कृपया इसे बदलें या हटाएँ।',
    },
    # To the caregiver, when the child's note matched an urgent phrase
    # (app/safety/child_text.py). The note itself is shown in the alert, not here.
    # The helplines are part of the text (app/safety/replies.py HELPLINES).
    CHILD_WORRY: {
        "en": "Your child wrote something in a note that may need your attention. "
              "Please read it in the Grown-up area and talk with your child calmly. "
              + HELPLINES["en"],
        "hi": "आपके बच्चे ने एक नोट में कुछ ऐसा लिखा है जिस पर ध्यान देना ज़रूरी हो सकता है। "
              "कृपया इसे बड़ों के हिस्से में पढ़ें और बच्चे से शांति से बात करें। "
              + HELPLINES["hi"],
    },
}


def render(key: str, params: dict | None, language: str | None) -> str:
    template = _MESSAGES[key][normalize(language)]
    return template.format(**(params or {}))


def urgent_push(language: str | None) -> dict:
    """Title and body of the urgent-note push, in the caregiver's language."""
    lang = normalize(language)
    title, body = URGENT_PUSH[lang]
    return {"title": title, "body": body, "lang": lang}


def task_reminder(title: str, language: str | None) -> tuple[str, dict, str]:
    """(message_key, message_params, message) for a task reminder."""
    params = {"title": title}
    return TASK_REMINDER, params, render(TASK_REMINDER, params, language)


def task_blocked(title: str, language: str | None) -> tuple[str, dict, str]:
    """(message_key, message_params, message) for a task refused by the safety check."""
    params = {"title": title}
    return TASK_BLOCKED, params, render(TASK_BLOCKED, params, language)


def child_worry(alert_id: int, language: str | None) -> tuple[str, dict, str]:
    """(message_key, message_params, message) for an urgent note from the child."""
    params = {"alert_id": alert_id}
    return CHILD_WORRY, params, render(CHILD_WORRY, params, language)
