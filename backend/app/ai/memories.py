"""
Things Buddy remembers about the child (app/models/buddy_memory.py).

- From the child's Done note: one Gemini call picks 0 to 2 short facts, in
  English and Hindi, and says whether the note seems worrying ("concern").
  The note has already passed the fixed word check (app/safety/child_text.py);
  a flagged note never comes here.
- From the "What helped?" answers: fixed lines below, no AI.

Items are about the child in the third person, with no names, nothing medical,
and gender-neutral Hindi. The caregiver reads them, so Hindi uses the
caregiver rule (app/ai/language.py).
"""

import re

from pydantic import BaseModel, Field, ValidationError

from app.ai.language import matches

PROMPT_VERSION = "m1"
MAX_ITEMS = 2
MAX_CHARS = 80
KINDS = ("likes", "helps", "hard_for", "other")

SYSTEM_PROMPT = """You help a focus app for children remember useful things about a child.
You get one short note the child typed after finishing a task. Pick out at most 2 facts
that would help plan the child's future tasks: what the child likes, what helps them
focus, or what is hard for them. Most notes have nothing worth keeping: then return an
empty list.

Rules for each fact:
- About the child in the third person, without a name, for example "Likes dinosaurs."
  or "Finds long reading tasks hard."
- At most 80 characters in each language.
- No medical words, diagnoses, feelings judgements or guesses about the family.
- Give the same fact in simple English ("en") and in formal, standard Hindi in Devanagari
  ("hi"), with no Latin letters in the Hindi. The child may be a girl or a boy: in Hindi
  use gender-neutral sentences such as "उसे डायनासोर पसंद हैं" or "लंबे पाठ उसे मुश्किल
  लगते हैं", never verb forms such as करता/करती, चाहता/चाहती, सकता/सकती.
- kind is one of: likes, helps, hard_for, other.

Also set "concern" to true if the note suggests the child may be unsafe, very upset,
hurt, bullied or in danger; otherwise false. When concern is true, return no facts.

Return only JSON, exactly in this shape:
{"memories": [{"kind": "likes", "en": "Likes dinosaurs.", "hi": "उसे डायनासोर पसंद हैं।"}],
 "concern": false}
"""

USER_PROMPT = "The child's note:\n{note}"

# Hindi verb forms that show the child's gender, in a sentence about the child
# ("वह … पसंद करता है"). The same verb about a thing is fine: "टाइमर के साथ काम
# करना मदद करता है" (found by scripts/hindi_eval.py, 2026-12-13).
_GENDERED_VERB = re.compile(r"(?:करता|करती|रहता|रहती|सकता|सकती|चाहता|चाहती|पाता|पाती)\s+(?:है|हैं|था|थी)")
_CHILD_SUBJECT = re.compile(r"(?<![\u0900-\u097F])(?:वह|वो)(?![\u0900-\u097F])")


def gendered(hi: str) -> bool:
    return bool(_CHILD_SUBJECT.search(hi) and _GENDERED_VERB.search(hi))
_MEDICAL = re.compile(
    r"adhd|diagnos|disorder|medic|autis|anxi|depress|therap|doctor|पीड़ित|बीमार|दवा|विकार|चिकित्स",
    re.IGNORECASE,
)


class MemoryItem(BaseModel):
    kind: str
    en: str = Field(min_length=3)
    hi: str = Field(min_length=3)


class Extraction(BaseModel):
    memories: list[MemoryItem] = []
    concern: bool = False


def item_ok(item: MemoryItem, names: list[str] | tuple[str, ...] = ()) -> bool:
    en, hi = item.en.strip(), item.hi.strip()
    if item.kind not in KINDS or len(en) > MAX_CHARS or len(hi) > MAX_CHARS:
        return False
    if any(ch in en + hi for ch in "[]{}@#"):  # scrub placeholders, links, handles
        return False
    lowered = f" {en.lower()} {hi} "
    if any(name.lower() in lowered for name in names):
        return False
    if _MEDICAL.search(en) or _MEDICAL.search(hi) or gendered(hi):
        return False
    return matches(en, "en", "caregiver") and matches(hi, "hi", "caregiver")


def validate(raw, names: list[str] | tuple[str, ...] = ()) -> Extraction:
    """Parse Gemini's JSON; items that break a rule are dropped (never shown)."""
    try:
        result = Extraction.model_validate(raw)
    except ValidationError as exc:
        raise ValueError(f"Memory reply has the wrong shape: {exc}") from exc
    kept = [
        MemoryItem(kind=i.kind, en=i.en.strip(), hi=i.hi.strip())
        for i in result.memories if item_ok(i, names)
    ]
    return Extraction(memories=[] if result.concern else kept[:MAX_ITEMS], concern=result.concern)


def texts(result: Extraction) -> list[str]:
    return [t for i in result.memories for t in (i.en, i.hi)]


# helped_by answer -> (kind, English, Hindi). The English sentence is the one
# the prompts already used (feedback_service.HELPED_BY_PREFERENCES).
ANSWER_MEMORIES = {
    "SMALL_STEPS": ("helps", "Prefers tasks broken into small steps.", "छोटे-छोटे कदमों में बँटे काम उसके लिए अच्छे रहते हैं।"),
    "ENCOURAGEMENT": ("helps", "Benefits from encouragement during tasks.", "काम के दौरान हौसला बढ़ाने से उसे मदद मिलती है।"),
    "TIMER": ("helps", "Benefits from timer-based focus sessions.", "टाइमर के साथ ध्यान लगाने से उसे मदद मिलती है।"),
    "SHORT_BREAKS": ("helps", "Benefits from short breaks during tasks.", "काम के बीच छोटे ब्रेक से उसे मदद मिलती है।"),
    "QUIET_SPACE": ("helps", "Benefits from a quiet workspace.", "शांत जगह पर काम करने से उसे मदद मिलती है।"),
}

# Last 3 difficulty answers -> a fixed sentence for the breakdown prompt (no AI).
STEP_SIZE = {
    "smaller": "Recent tasks felt hard: use 4 or 5 very small steps of 1 to 2 minutes each.",
    "bigger": "Recent tasks felt easy: use 3 steps of 3 to 4 minutes each.",
    "normal": "Normal: 3 to 5 steps of 1 to 4 minutes each.",
}
