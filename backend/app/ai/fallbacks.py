"""
Fixed fallback lines, used when the AI provider or the safety check fails, or
when the AI reply breaks the language rule (app/ai/language.py).

They never include caregiver or child text, so they are always safe to show
without a safety check. Every line exists in English and formal Hindi.
"""

from app.ai.language import normalize

_LINES = {
    "en": {
        "breakdown": [
            ("Get everything you need for this task ready.", 3),
            ("Do the first small part of the task.", 3),
            ("Check your work and finish the task.", 3),
        ],
        # "I'm stuck" (simplify): put in front of the step's own text
        # (which already passed the safety check when it was created).
        "refine_prefix": "Just start with the first tiny part: ",
        # "I'm stuck" (split): this line goes first, then the original step.
        "decompose_first": ("Get everything you need for this step ready.", 2),
    },
    "hi": {
        "breakdown": [
            ("इस काम के लिए ज़रूरी सारी चीज़ें तैयार कर लो।", 3),
            ("काम का पहला छोटा हिस्सा करो।", 3),
            ("अपना काम जाँचो और उसे पूरा करो।", 3),
        ],
        "refine_prefix": "बस पहला छोटा हिस्सा शुरू करो: ",
        "decompose_first": ("इस कदम के लिए ज़रूरी सारी चीज़ें तैयार कर लो।", 2),
    },
}

REFINE_MINUTES = 2


def breakdown_steps(language: str) -> list[tuple[str, int]]:
    return _LINES[normalize(language)]["breakdown"]


def refine_prefix(language: str) -> str:
    return _LINES[normalize(language)]["refine_prefix"]


def decompose_first_step(language: str) -> tuple[str, int]:
    return _LINES[normalize(language)]["decompose_first"]
