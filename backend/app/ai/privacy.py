"""
What may go to Gemini. Owner's rule: never the child's name or other personal
details.

Every prompt and every safety-check text passes through scrub() first (see
AIService._ask and AIService._input_checked). It removes:
  - the child's name (each word of children.name, whole words, any case),
  - email addresses, links and @handles,
  - phone numbers (7 or more digits) and 6-digit PIN codes.
The child's exact age is never sent: age_band() gives a range instead.
children.description (the caregiver's notes) is never sent at all.

Known limit: a name spelled differently from the stored one (a Latin name
written in Devanagari) or another person's name is not caught. The prompts
ask Gemini not to keep names, and the caregiver can delete remembered items.
"""

import re

_DEVANAGARI = "ऀ-ॿ"
# Whole-word edges that also work for Devanagari (whose vowel signs are not \w).
_EDGE_BEFORE = rf"(?<![\w{_DEVANAGARI}])"
_EDGE_AFTER = rf"(?![\w{_DEVANAGARI}])"

_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_URL = re.compile(r"(?:https?://|www\.)\S+", re.IGNORECASE)
_HANDLE = re.compile(r"(?<![\w@])@\w{2,}")
# A run of digits with spaces, dots or dashes inside; replaced if it holds 6+ digits
# (phone numbers, PIN codes). Short numbers such as "page 12" stay.
_NUMBER_RUN = re.compile(r"\+?\d[\d\s.\-]*\d")

LINK = "[link]"
NUMBER = "[number]"
CHILD_EN = "the child"
CHILD_HI = "बच्चा"


def name_words(*names: str | None) -> list[str]:
    """The words of the given names that are worth looking for (2+ letters)."""
    words: set[str] = set()
    for name in names:
        for word in re.split(rf"[^\w{_DEVANAGARI}]+", name or ""):
            if len(word) >= 2 and not word.isdigit():
                words.add(word)
    # Longest first, so "Ann" never cuts into "Anna".
    return sorted(words, key=len, reverse=True)


def _replace_name(match: re.Match) -> str:
    return CHILD_HI if re.match(rf"[{_DEVANAGARI}]", match.group(0)) else CHILD_EN


def _numbers(match: re.Match) -> str:
    text = match.group(0)
    return NUMBER if sum(ch.isdigit() for ch in text) >= 6 else text


def scrub(text: str | None, names: list[str] | tuple[str, ...] = ()) -> str:
    """text without the child's name and other personal details."""
    text = text or ""
    text = _EMAIL.sub(LINK, text)
    text = _URL.sub(LINK, text)
    text = _HANDLE.sub(LINK, text)
    text = _NUMBER_RUN.sub(_numbers, text)
    if names:
        pattern = "|".join(re.escape(word) for word in names)
        text = re.sub(rf"{_EDGE_BEFORE}(?:{pattern}){_EDGE_AFTER}", _replace_name, text,
                      flags=re.IGNORECASE)
    return text


def age_band(age: int | None) -> str:
    """The age range sent to Gemini instead of the exact age (owner's decision)."""
    if age is None:
        return "6 to 11"
    if age < 6:
        return "under 6"
    for low, high in ((6, 8), (9, 11), (12, 14)):
        if age <= high:
            return f"{low} to {high}"
    return "15 or older"
