"""
The AI language rule: user-facing AI text is English, or formal/standard Hindi
in Devanagari. No Hinglish, no romanized Hindi.

Every prompt states the target language (language_instruction), and every
reply is checked (check_language). A rejected reply is retried once, then the
fixed fallback lines in that language are used (app/ai/fallbacks.py).

Hindi register depends on who reads the text: a child is addressed as तुम,
with gender-neutral phrasing (the child's gender is not stored); a caregiver
is addressed as आप. Child-facing Hindi that uses आप, or a polite verb form that
goes with आप (करें, लिखिए), is rejected.
"""

import re
import unicodedata

from app.ai.hindi_register import polite_verbs

SUPPORTED = ("en", "hi")
DEFAULT = "en"
AUDIENCES = ("child", "caregiver")

# Part of the AI cache key: bump when the rule changes, so replies written
# under an older rule are not served from the cache.
# 2: Hindi तुम for the child, आप for the caregiver
# 3: polite verb forms (करें, लिखिए) are rejected for the child too
# 4: the prompt asks more clearly for gender-neutral Hindi (not checked)
# 5: letters of any other script are rejected (Hindi: Devanagari only; English:
#    Latin only). Gemini once wrote "सफलताપూర్వਕ", mixing four Indian scripts.
RULE_VERSION = "5"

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


_HINDI_REGISTER = {
    "child": (
        " The reader is a child: address them as तुम (for example करो, लिखो, देखो), "
        "never आप or तू. Never use polite verb forms such as करें, लिखें, रखें, जाएँ or "
        "कीजिए: write करो, लिखो, रखो, जाओ, करो instead. The child may be a girl or a boy, so "
        "prefer gender-neutral phrasing about the child: short instructions (करो, देखो) and "
        "impersonal sentences. Avoid verb forms that show the child's gender, such as "
        "कर रहे हो, कर सकते हो, आए, गए, थक गए, चाहते हो. For example, write "
        "'फिर से स्वागत है' instead of 'तुम लौट आए', 'जो किताब चाहिए' instead of "
        "'जो किताब तुम पढ़ रहे हो', and 'यह काम आसान है' instead of 'तुम यह कर सकते हो'."
    ),
    "caregiver": (
        " The reader is a parent or caregiver: address them respectfully as आप "
        "(for example करें, देखें)."
    ),
}

# आप, आपका, आपकी, आपके, आपको, आपने, आपसे as whole words (not आपस, आपत्ति).
_AAP = re.compile(r"(?<![ऀ-ॿ])आप(?:का|की|के|को|ने|से)?(?![ऀ-ॿ])")


class LanguageRuleError(ValueError):
    pass


def normalize(language: str | None) -> str:
    lang = (language or DEFAULT).strip().lower()
    return lang if lang in SUPPORTED else DEFAULT


def normalize_audience(audience: str | None) -> str:
    return audience if audience in AUDIENCES else "child"


def language_instruction(language: str, audience: str = "child") -> str:
    lang = normalize(language)
    if lang == "hi":
        return _INSTRUCTIONS["hi"] + _HINDI_REGISTER[normalize_audience(audience)]
    return _INSTRUCTIONS[lang]


def _foreign_letter(text: str, language: str) -> bool:
    """A letter or vowel sign from a script other than the language's own."""
    for ch in text:
        if not unicodedata.category(ch).startswith(("L", "M")):
            continue  # digits, punctuation, spaces, symbols, emoji
        if language == "hi":
            if not ("\u0900" <= ch <= "\u097F" or "\uA8E0" <= ch <= "\uA8FF"):
                return True
        elif not unicodedata.name(ch, "").startswith("LATIN"):
            return True
    return False


def matches(text: str, language: str, audience: str = "child") -> bool:
    """True if text obeys the language rule for language and reader."""
    if normalize(language) == "hi":
        if LATIN.search(text) or not DEVANAGARI.search(text) or _foreign_letter(text, "hi"):
            return False
        if normalize_audience(audience) == "child":
            return not (_AAP.search(text) or polite_verbs(text))
        return True
    return not DEVANAGARI.search(text) and not _foreign_letter(text, "en")


def check_language(texts: list[str], language: str, audience: str = "child") -> None:
    for text in texts:
        if not matches(text, language, audience):
            raise LanguageRuleError(
                f"AI reply broke the {normalize(language)!r} language rule: {text[:80]!r}"
            )
