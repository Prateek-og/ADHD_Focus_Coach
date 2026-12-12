"""
Buddy's lines for each moment of a task, with a mood for the Rive avatar.

One Gemini call makes a "line pack" for a task: LINES_PER_MOMENT lines for each
moment. The frontend fetches it in the background and rotates the lines, so
the child never waits for AI. Lines that break a rule are dropped one by one;
a moment left with fewer lines is topped up from the fixed lines in
app/ai/fallbacks.py.

Moods are the Rive state machine's numbers (CLAUDE.md, Phase 5 notes):
0 idle, 1 encouraging, 2 happy, 3 celebrate, 4 thinking, 5 supportive, 6 calm,
7 wave. A mood not allowed for its moment becomes the moment's default; the
line is kept.
"""

import re
from dataclasses import dataclass

from app.ai import fallbacks
from app.ai.language import LanguageRuleError, matches

# Bump when the prompt or the rules change: stored packs are made again.
PROMPT_VERSION = "b1"

LINES_PER_MOMENT = 3
MAX_CHARS = 90


@dataclass(frozen=True)
class Moment:
    allowed: tuple[int, ...]
    default: int
    when: str  # for the prompt


MOMENTS: dict[str, Moment] = {
    "task_start": Moment((1, 2, 7), 1, "the child opens the task and is about to start"),
    "step_done": Moment((2, 1), 2, "the child has just finished one step (more steps follow)"),
    "break": Moment((6,), 6, "the child starts a short break"),
    "still_there": Moment((7, 5), 7, "the child has not tapped anything for a while"),
    "task_done": Moment((3, 2), 3, "the child has finished the whole task"),
    "hard_day": Moment((5, 6), 5, "the task (or the day) felt hard, but the child kept going"),
}

MOOD_NAMES = {0: "idle", 1: "encouraging", 2: "happy", 3: "celebrate", 4: "thinking",
              5: "supportive", 6: "calm", 7: "wave"}

# Emoji and pictographs (they are not text the language rule can check).
_EMOJI = re.compile("[\U0001F000-\U0001FAFF☀-➿⬀-⯿️‍]")
# Left by privacy.scrub(): such a line would read oddly ("Well done, the child!").
_PLACEHOLDER = re.compile(r"\[|\]|the child|बच्चा", re.IGNORECASE)


SYSTEM_PROMPT = """You are Buddy, a warm, calm companion for a child with ADHD who is
working through a small task, one step at a time.

Write short lines Buddy says at these moments:
{moments}

Rules for every line:
1. At most 90 characters. One or two short sentences.
2. Warm, simple and concrete. Praise effort, not talent. No pressure, no guilt.
3. Never ask a question. Never use emoji.
4. Never use any name, and never talk about the child in the third person.
5. Don't mention points, prizes, parents or other people.
6. Don't promise anything about the future.
7. Each line must be different. Fit the moment and, where natural, the task.
8. Each line has a mood number for Buddy's face: {moods}.
   Use only these moods per moment: {allowed}.

Return only JSON with exactly these keys, each a list of exactly 3 lines:
{{"task_start": [{{"text": "...", "mood": 1}}, ...], "step_done": [...], "break": [...],
 "still_there": [...], "task_done": [...], "hard_day": [...]}}
"""

USER_PROMPT = """Task: {title}
Steps: {steps}
Child age group: {age}
Recent tasks felt hard: {recent_hard}
Things that help this child: {helps}

Write the lines for this task."""


def system_prompt() -> str:
    return SYSTEM_PROMPT.format(
        moments="\n".join(f"- {name}: {m.when}" for name, m in MOMENTS.items()),
        moods=", ".join(f"{n} {name}" for n, name in MOOD_NAMES.items()),
        allowed="; ".join(f"{name} {list(m.allowed)}" for name, m in MOMENTS.items()),
    )


def user_prompt(title: str, steps: list[str], age: str, recent_hard: bool, helps: str) -> str:
    return USER_PROMPT.format(
        title=title,
        steps="; ".join(steps) or "(none yet)",
        age=age,
        recent_hard="yes" if recent_hard else "no",
        helps=helps or "(nothing known yet)",
    )


def line_ok(text: str, language: str) -> bool:
    """One line passes: length, no question, no emoji, no placeholder, language rule (child)."""
    return (
        0 < len(text) <= MAX_CHARS
        and "?" not in text
        and not _EMOJI.search(text)
        and not _PLACEHOLDER.search(text)
        and matches(text, language, "child")
    )


def _mood(raw, moment: Moment) -> int:
    try:
        mood = int(raw)
    except (TypeError, ValueError):
        return moment.default
    return mood if mood in moment.allowed else moment.default


def fallback_pack(language: str) -> dict[str, list[dict]]:
    return {
        name: [{"text": text, "mood": mood, "source": "fallback"}
               for text, mood in fallbacks.buddy_lines(language, name)]
        for name in MOMENTS
    }


def validate_pack(raw: dict, language: str) -> dict[str, list[dict]]:
    """
    The AI lines that pass, LINES_PER_MOMENT per moment, topped up from the
    fallback lines where fewer passed. Raises when fewer
    than half of all lines passed (so the call is retried): a reply mostly in
    the wrong language raises LanguageRuleError.
    """
    if not isinstance(raw, dict):
        raise ValueError("Line pack must be a JSON object.")
    pack: dict[str, list[dict]] = {}
    kept = wrong_language = 0
    for name, moment in MOMENTS.items():
        items = raw.get(name) if isinstance(raw.get(name), list) else []
        good = []
        for item in items:
            text = item.get("text") if isinstance(item, dict) else None
            if not isinstance(text, str):
                continue
            text = " ".join(text.split())
            if not matches(text, language, "child"):
                wrong_language += 1
                continue
            if line_ok(text, language) and text not in {g["text"] for g in good}:
                good.append({"text": text, "mood": _mood(item.get("mood"), moment), "source": "ai"})
        good = good[:LINES_PER_MOMENT]
        kept += len(good)
        if len(good) < LINES_PER_MOMENT:
            used = {g["text"] for g in good}
            good += [line for line in fallback_pack(language)[name] if line["text"] not in used]
            good = good[:LINES_PER_MOMENT]
        pack[name] = good
    if kept * 2 < LINES_PER_MOMENT * len(MOMENTS):
        if wrong_language:
            raise LanguageRuleError(f"{wrong_language} buddy lines broke the {language!r} language rule")
        raise ValueError(f"Only {kept} usable buddy lines")
    return pack


def ai_texts(pack: dict[str, list[dict]]) -> list[str]:
    return [line["text"] for lines in pack.values() for line in lines if line["source"] == "ai"]
