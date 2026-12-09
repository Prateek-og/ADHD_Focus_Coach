"""
The AI language rule: user-facing AI text is English, or formal/standard Hindi
in Devanagari. No Hinglish, no romanized Hindi.

Every prompt states the target language (language_instruction), and every
reply is checked (check_language). A rejected reply is retried once, then the
fixed fallback lines in that language are used (app/ai/fallbacks.py).
"""

import re

SUPPORTED = ("en", "hi")
DEFAULT = "en"

LATIN = re.compile(r"[A-Za-z]")
DEVANAGARI = re.compile(r"[ऀ-ॿ]")

_INSTRUCTIONS = {
    "en": (
        "\n\nLanguage rule: write every text value in simple, clear English. "
        "Do not use Hindi, Hinglish or any other language. "
        "Keep the JSON keys exactly as specified."
    ),
    "hi": (
        "\n\nLanguage rule: write every text value in formal, standard Hindi "
        "(शुद्ध मानक हिंदी) using Devanagari script only. "
        "Do not use Hinglish, romanized Hindi, English words or any Latin letters "
        "(A-Z, a-z) in the text values. Write numbers as digits. "
        "Keep the JSON keys exactly as specified, in English."
    ),
}


class LanguageRuleError(ValueError):
    pass


def normalize(language: str | None) -> str:
    lang = (language or DEFAULT).strip().lower()
    return lang if lang in SUPPORTED else DEFAULT


def language_instruction(language: str) -> str:
    return _INSTRUCTIONS[normalize(language)]


def matches(text: str, language: str) -> bool:
    """True if text obeys the language rule for language."""
    if normalize(language) == "hi":
        return not LATIN.search(text) and bool(DEVANAGARI.search(text))
    return not DEVANAGARI.search(text)


def check_language(texts: list[str], language: str) -> None:
    for text in texts:
        if not matches(text, language):
            raise LanguageRuleError(
                f"AI reply broke the {normalize(language)!r} language rule: {text[:80]!r}"
            )
