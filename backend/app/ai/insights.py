"""
The caregiver's weekly notes. Gemini gets only numbers, answer codes and up
to 5 English memory items: no task titles, no typed notes, no name. When AI
is not available the caregiver sees template notes built from the same
numbers, in English or Hindi (आप register, app/ai/language.py).
"""

import json

from pydantic import BaseModel, ValidationError

from app.ai.memories import _MEDICAL

PROMPT_VERSION = "i2"
MIN_NOTES, MAX_NOTES, MAX_CHARS = 2, 4, 220

SYSTEM_PROMPT = """You write a short weekly summary for a parent about their child's week in a focus
app for children with attention difficulties. The child works through small task steps with
a buddy character. You get this week's numbers as JSON and a few things the app remembers
about the child.

What the numbers mean:
- tasks_finished, tasks_waiting (not finished yet), steps_done.
- hard_tasks: finished tasks that were hard (the child asked for help twice or more, used
  every break, or answered that the task was hard).
- made_simpler / split: times the child pressed "I'm stuck" and a step was made simpler or
  split in two.
- breaks: breaks taken. streak: days in a row with a finished task.
- difficulty: the child's answers to "How was it?" (SUPER_EASY, A_LITTLE_EASY, JUST_OKAY,
  A_LITTLE_DIFFICULT, VERY_DIFFICULT) with counts.
- time_of_day: when tasks were finished (morning, afternoon, evening, night) with counts.
- step_size: how new tasks will be broken down (smaller, normal, bigger).

Write 2 to 4 short notes (one sentence each, at most 200 characters):
- Only state patterns the numbers directly show, warmly and plainly.
- Each number stands on its own. Don't link separate numbers to each other (for example
  hard tasks and time of day, or breaks and difficulty): the data does not say which tasks
  were hard, when they were done or why. Only link two things if the data itself links them.
- Don't guess causes or reasons, for the child or the family.
- One note gives one small, practical idea for the coming week.
- Say "your child", never a name.
- No diagnosis, no medical or therapy advice, no comparison with other children.
- Don't invent numbers that are not in the data.

Return only JSON: {"notes": ["...", "..."]}
"""


def user_prompt(stats: dict, memories: str, step_size: str) -> str:
    return (
        "This week's numbers:\n"
        + json.dumps(stats, sort_keys=True)
        + f"\nstep_size: {step_size}"
        + f"\nWhat the app remembers about the child: {memories or 'nothing yet'}"
    )


class InsightReply(BaseModel):
    notes: list[str]


_OTHERS = ("other children", "other kids", "दूसरे बच्चों", "अन्य बच्चों")


def note_ok(note: str, names: list[str] | tuple[str, ...] = ()) -> bool:
    lowered = note.lower()
    return (
        0 < len(note) <= MAX_CHARS
        and not any(ch in note for ch in "[]{}")
        and not _MEDICAL.search(note)
        and not any(o in lowered for o in _OTHERS)
        and not any(name.lower() in lowered for name in names)
    )


def validate(raw, names: list[str] | tuple[str, ...] = ()) -> list[str]:
    """Notes that break a rule are dropped; fewer than 2 left is a failure (template notes)."""
    try:
        reply = InsightReply.model_validate(raw)
    except ValidationError as exc:
        raise ValueError(f"Insight reply has the wrong shape: {exc}") from exc
    notes = [n.strip() for n in reply.notes if note_ok(n.strip(), names)][:MAX_NOTES]
    if len(notes) < MIN_NOTES:
        raise ValueError(f"Only {len(notes)} usable insight notes")
    return notes


# ------------------------------------------------------------------ template notes

_TIME = {
    "en": {"morning": "in the morning", "afternoon": "in the afternoon",
           "evening": "in the evening", "night": "at night"},
    "hi": {"morning": "सुबह", "afternoon": "दोपहर में", "evening": "शाम को", "night": "रात में"},
}


def template_notes(stats: dict, step_size: str, language: str) -> list[str]:
    hi = language == "hi"
    done, hard = stats["tasks_finished"], stats["hard_tasks"]
    changed = stats["made_simpler"] + stats["split"]
    notes = []
    if done == 0:
        notes.append("इस हफ़्ते अभी तक कोई काम पूरा नहीं हुआ।" if hi else "No tasks were finished yet this week.")
    elif done == 1:
        notes.append("इस हफ़्ते 1 काम पूरा हुआ।" if hi else "1 task was finished this week.")
    else:
        notes.append(f"इस हफ़्ते {done} काम पूरे हुए।" if hi else f"{done} tasks were finished this week.")
    if done:
        if hard == 0:
            notes.append("इनमें से कोई भी काम बहुत मुश्किल नहीं लगा।" if hi else "None of them felt too hard.")
        elif hard == 1:
            notes.append("इनमें से 1 काम मुश्किल लगा।" if hi else "1 of them felt hard.")
        else:
            notes.append(f"इनमें से {hard} काम मुश्किल लगे।" if hi else f"{hard} of them felt hard.")
    if step_size == "smaller":
        notes.append("नए कामों में कदम छोटे होंगे।" if hi else "New tasks will get smaller steps.")
    elif step_size == "bigger":
        notes.append("नए कामों में कदम थोड़े बड़े होंगे।" if hi else "New tasks will get slightly bigger steps.")
    if changed == 1:
        notes.append("एक बार किसी कदम को आसान किया गया या बाँटा गया।" if hi
                     else "Once, a step was made simpler or split in two.")
    elif changed > 1:
        notes.append(f"{changed} बार किसी कदम को आसान किया गया या बाँटा गया।" if hi
                     else f"{changed} times, a step was made simpler or split in two.")
    times = stats["time_of_day"]
    if done >= 2 and times:
        most = max(sorted(times), key=lambda k: times[k])
        when = _TIME["hi" if hi else "en"][most]
        notes.append(f"ज़्यादातर काम {when} पूरे हुए।" if hi else f"Most tasks were finished {when}.")
    if stats["streak"] >= 2:
        notes.append(f"लगातार {stats['streak']} दिन से काम पूरे हो रहे हैं।" if hi
                     else f"Tasks have been finished {stats['streak']} days in a row.")
    return notes[:MAX_NOTES]
