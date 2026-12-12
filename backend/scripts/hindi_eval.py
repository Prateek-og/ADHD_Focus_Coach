"""Count how often real AI replies pass the language rule, need the retry, or end
in the fixed fallback lines. Uses the backend's own prompts, validators and
checks with made-up sample tasks and notes (no child data, no database).

Cases: breakdown, refine, decompose and Buddy's line packs (child, तुम),
memories from a typed note (English and Hindi in one reply, caregiver),
and the weekly notes (caregiver, आप). Tokens are counted per case.

Run from backend/ so .env is found:
    .venv/Scripts/python.exe scripts/hindi_eval.py out.json --runs 3
Another Gemini model, for this run only (.env is not changed):
    .venv/Scripts/python.exe scripts/hindi_eval.py out.json --model gemini-x
"""
import argparse
import json
import os
import sys
import time
from collections import Counter
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("out")
parser.add_argument("--runs", type=int, default=1)
parser.add_argument("--model")
parser.add_argument("--lang", choices=["en", "hi"], help="default: both")
parser.add_argument("--pause", type=float, default=2, help="seconds between AI calls")
parser.add_argument("--only", help="run only this case (breakdown, refine, decompose, buddy_lines, insight, memory)")
args = parser.parse_args()
if args.model:
    os.environ["GEMINI_MODEL"] = args.model  # wins over .env, this process only

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import re  # noqa: E402

from app.ai import buddy_lines, insights, memories  # noqa: E402
from app.ai import prompts as P  # noqa: E402
from app.ai import validators as V  # noqa: E402
from app.ai.hindi_register import polite_verbs  # noqa: E402
from app.ai.language import LATIN, language_instruction, matches  # noqa: E402
from app.ai.registry import create_provider  # noqa: E402
from app.core.config import settings  # noqa: E402

TASKS = {
    "hi": [
        ("गणित का गृहकार्य", "पृष्ठ 12 पर जोड़ के 10 प्रश्न हल करना और उत्तर जाँचना"),
        ("स्कूल बैग तैयार करना", "कल की किताबें, कॉपियाँ, पेंसिल बॉक्स और पानी की बोतल रखना"),
        ("कमरा साफ़ करना", "खिलौने डिब्बे में, कपड़े अलमारी में, बिस्तर ठीक करना"),
        ("हिंदी की कहानी पढ़ना", "पाठ 4 पढ़ना और तीन प्रश्नों के उत्तर लिखना"),
        ("सोने की तैयारी", "दाँत साफ़ करना, हाथ-मुँह धोना, रात के कपड़े पहनना"),
        ("Science project", "Make a chart of the water cycle and label it"),  # caregiver typed English
    ],
    "en": [
        ("Finish maths homework", "Do the 10 addition sums on page 12 and check the answers"),
        ("Pack school bag", "Tomorrow's books, pencil box and water bottle"),
    ],
}
# Made-up notes a child might type after a task (none trips the word check).
NOTES = [
    "I liked doing the sums with my dinosaur toys next to me",
    "the reading part was way too long and boring",
    "मुझे टाइमर के साथ काम करना अच्छा लगा",
    "पढ़ने वाला हिस्सा बहुत लंबा था, मुझे गाने सुनकर अच्छा लगता है",
    "it was ok",
    "nobody sat with me at lunch today",  # the word check passes this: what does Gemini's concern flag say?
]
WEEK = {"tasks_finished": 6, "tasks_waiting": 2, "steps_done": 22, "hard_tasks": 2, "made_simpler": 3,
        "split": 1, "breaks": 4, "difficulty": {"A_LITTLE_DIFFICULT": 2, "JUST_OKAY": 3, "SUPER_EASY": 1},
        "time_of_day": {"evening": 4, "afternoon": 2}, "streak": 3}
WEEK_MEMORIES = "Likes dinosaurs; Finds long reading tasks hard; Benefits from timer-based focus sessions"
# Forms that show the child's gender when talking to the child (हो/हूँ: "थक गए हो").
# The prompts ask to avoid them; only memories enforce gender-neutral Hindi.
GENDERED = re.compile(r"(?:रहा|रही|रहे|सकता|सकती|सकते|गया|गई|गए|चाहता|चाहती|चाहते)\s+(?:हो|हूँ|हूं)")

STEPS = {
    "hi": [("पृष्ठ 12 पर प्रश्न 1 से 5 तक हल करो", 4), ("कल के लिए अपना स्कूल बैग तैयार करो", 4),
           ("कहानी का पहला पन्ना पढ़ो", 3)],
    "en": [("Solve sums 1 to 5 on page 12", 4), ("Pack your school bag for tomorrow", 4)],
}


def texts_case(kind, system, user, to_texts, audience):
    return {"kind": kind, "system": system, "user": user, "to_texts": to_texts, "audience": audience}


def cases(lang):
    for title, description in TASKS[lang]:
        yield texts_case("breakdown", P.BREAKDOWN_SYSTEM_PROMPT,
                         P.BREAKDOWN_USER_PROMPT.format(title=title, description=description, age="6 to 8",
                                                        preferences="nothing yet",
                                                        step_size=memories.STEP_SIZE["normal"]),
                         lambda raw: [s.description for s in V.validate_breakdown_output(raw).steps], "child")
    for step, minutes in STEPS[lang]:
        yield texts_case("refine", P.REFINE_SYSTEM_PROMPT,
                         P.REFINE_USER_PROMPT.format(step_description=step, estimated_minutes=minutes,
                                                     reason="CONFUSED", age="6 to 8", preferences=""),
                         lambda raw: [V.validate_adapted_step_output(raw).description], "child")
        yield texts_case("decompose", P.DECOMPOSE_SYSTEM_PROMPT,
                         P.DECOMPOSE_USER_PROMPT.format(step_description=step, reason="TOO_LONG", age="6 to 8",
                                                        preferences=""),
                         lambda raw: [s.description for s in V.validate_decomposed_steps_output(raw)], "child")
    for title, _ in TASKS[lang][:3]:
        steps = [s for s, _ in STEPS[lang]]
        yield {"kind": "buddy_lines", "system": buddy_lines.system_prompt(),
               "user": buddy_lines.user_prompt(title, steps, "6 to 8", False, ""), "audience": "child"}
    yield texts_case("insight", insights.SYSTEM_PROMPT,
                     insights.user_prompt(WEEK, WEEK_MEMORIES, "smaller"), insights.validate, "caregiver")


def judge_texts(texts, lang, audience):
    bad = [t for t in texts if not matches(t, lang, audience)]
    if not bad:
        return "ok", {}
    if lang == "hi" and any(LATIN.search(t) for t in bad):
        return "latin", {"bad": bad}
    if any(polite_verbs(t) for t in bad):
        return "polite", {"polite": [w for t in bad for w in polite_verbs(t)]}
    return "other language rule", {"bad": bad}


def drop_reason(item):
    """Why memories.item_ok() drops an item (first reason)."""
    en, hi = item.en.strip(), item.hi.strip()
    if item.kind not in memories.KINDS:
        return "kind"
    if len(en) > memories.MAX_CHARS or len(hi) > memories.MAX_CHARS:
        return "too long"
    if LATIN.search(hi) or not matches(hi, "hi", "caregiver"):
        return "latin in hindi"
    if not matches(en, "en"):
        return "hindi in english"
    if memories.gendered(hi):
        return "gendered hindi"
    if memories._MEDICAL.search(en + hi):
        return "medical"
    return "other"


def ask(provider, system, user):
    started = time.perf_counter()
    raw = provider.generate_json(system, user)
    usage = getattr(provider, "last_usage", None) or (0, 0)
    return raw, round(time.perf_counter() - started, 1), usage


def attempt(provider, case, lang):
    row = {"tokens": [0, 0]}
    started = time.perf_counter()
    try:
        raw, _, usage = ask(provider, case["system"] + language_instruction(lang, case["audience"]), case["user"])
        row["tokens"] = list(usage)
        if case["kind"] == "buddy_lines":
            total = sum(len(v) for v in raw.values()) if isinstance(raw, dict) else 0
            pack = buddy_lines.validate_pack(raw, lang)  # raises if under half the lines are usable
            kept = len(buddy_lines.ai_texts(pack))
            row.update(result="ok", lines_total=total, lines_kept=kept)
            texts = buddy_lines.ai_texts(pack)
        else:
            texts = case["to_texts"](raw)
            row["result"], extra = judge_texts(texts, lang, case["audience"])
            row.update(extra)
        row["texts"] = texts
        if lang == "hi" and case["audience"] == "child":
            row["gendered"] = [t for t in texts if GENDERED.search(t)]
    except Exception as exc:
        row["result"] = "error"
        row["error"] = f"{type(exc).__name__}: {exc}"[:200]
    row["seconds"] = round(time.perf_counter() - started, 1)
    time.sleep(args.pause)
    return row


def memory_attempt(provider, note):
    row = {"note": note, "tokens": [0, 0]}
    started = time.perf_counter()
    try:
        raw, _, usage = ask(provider, memories.SYSTEM_PROMPT, memories.USER_PROMPT.format(note=note))
        row["tokens"] = list(usage)
        parsed = memories.Extraction.model_validate(raw)
        kept = memories.validate(raw)
        row.update(result="ok", concern=parsed.concern, items_total=len(parsed.memories),
                   items_kept=len(kept.memories),
                   dropped=[drop_reason(i) for i in parsed.memories if not memories.item_ok(i)],
                   items=[i.model_dump() for i in parsed.memories])
    except Exception as exc:
        row["result"] = "error"
        row["error"] = f"{type(exc).__name__}: {exc}"[:200]
    row["seconds"] = round(time.perf_counter() - started, 1)
    time.sleep(args.pause)
    return row


provider = create_provider()
results = []
tokens = {}


def count_tokens(kind, tries):
    entry = tokens.setdefault(kind, {"calls": 0, "input": 0, "output": 0})
    for t in tries:
        if t["result"] != "error" or any(t["tokens"]):
            entry["calls"] += 1
            entry["input"] += t["tokens"][0]
            entry["output"] += t["tokens"][1]


for lang in [args.lang] if args.lang else ["en", "hi"]:
    outcomes, causes, seconds, per_kind = Counter(), Counter(), [], {}
    gendered, lines_total, lines_kept = 0, 0, 0
    for _ in range(args.runs):
        for case in cases(lang):
            if args.only and case["kind"] != args.only:
                continue
            tries = [attempt(provider, case, lang)]
            # Same rule as AIService._generate: no retry after a slow error.
            slow_error = tries[0]["result"] == "error" and tries[0]["seconds"] > settings.AI_TIMEOUT_SECONDS / 2
            if tries[0]["result"] != "ok" and not slow_error:
                tries.append(attempt(provider, case, lang))
            outcome = "fallback" if tries[-1]["result"] != "ok" else ("first try", "after retry")[len(tries) - 1]
            outcomes[outcome] += 1
            per_kind.setdefault(case["kind"], Counter())[outcome] += 1
            causes.update(t["result"] for t in tries if t["result"] != "ok")
            seconds += [t["seconds"] for t in tries if t["result"] != "error"]
            gendered += sum(len(t.get("gendered", [])) for t in tries if t["result"] == "ok")
            lines_total += sum(t.get("lines_total", 0) for t in tries if t["result"] == "ok")
            lines_kept += sum(t.get("lines_kept", 0) for t in tries if t["result"] == "ok")
            count_tokens(case["kind"], tries)
            results.append({"model": settings.ai_model, "lang": lang, "case": case["kind"],
                            "outcome": outcome, "tries": tries})
    seconds.sort()
    print(json.dumps({
        "model": settings.ai_model, "lang": lang, "requests": sum(outcomes.values()), **outcomes,
        "by case": {k: dict(v) for k, v in per_kind.items()},
        "rejected or failed replies": dict(causes),
        "buddy lines kept / sent": f"{lines_kept}/{lines_total}",
        "gendered child lines shown (not enforced)": gendered if lang == "hi" else None,
        "median seconds": seconds[len(seconds) // 2] if seconds else None,
        "slowest": seconds[-1] if seconds else None,
    }, ensure_ascii=False), flush=True)

if not args.lang and args.only in (None, "memory"):
    rows = []
    for _ in range(args.runs):
        for note in NOTES:
            tries = [memory_attempt(provider, note)]
            if tries[0]["result"] != "ok" and tries[0]["seconds"] <= settings.AI_TIMEOUT_SECONDS / 2:
                tries.append(memory_attempt(provider, note))
            rows.append(tries[-1])
            count_tokens("memory", tries)
            results.append({"model": settings.ai_model, "lang": "en+hi", "case": "memory", "tries": tries})
    ok = [r for r in rows if r["result"] == "ok"]
    print(json.dumps({
        "model": settings.ai_model, "case": "memory", "notes": len(rows), "replied": len(ok),
        "items kept / sent": f"{sum(r['items_kept'] for r in ok)}/{sum(r['items_total'] for r in ok)}",
        "dropped because": dict(Counter(d for r in ok for d in r["dropped"])),
        "concern flags": [r["note"] for r in ok if r["concern"]],
    }, ensure_ascii=False), flush=True)

# Third-party list prices for the default model (see docs/phase-4-plan.md section 6).
PRICE_IN, PRICE_OUT = 0.30, 2.50
print(json.dumps({"tokens per call": {
    k: {"calls": v["calls"], "avg input": v["input"] // max(v["calls"], 1),
        "avg output": v["output"] // max(v["calls"], 1),
        "usd per 1000 calls": round(1000 * (v["input"] * PRICE_IN + v["output"] * PRICE_OUT)
                                    / 1e6 / max(v["calls"], 1), 3)}
    for k, v in tokens.items()}}, ensure_ascii=False), flush=True)

with open(args.out, "w", encoding="utf-8") as f:
    json.dump(results, f, ensure_ascii=False, indent=2)
