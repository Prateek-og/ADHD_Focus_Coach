"""Count how often real AI replies pass the language rule, need the retry, or end
in the fixed fallback lines. Uses the backend's own prompts, validators and
checks with made-up sample tasks (no child data, no database).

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
args = parser.parse_args()
if args.model:
    os.environ["GEMINI_MODEL"] = args.model  # wins over .env, this process only

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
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
STEPS = {
    "hi": [("पृष्ठ 12 पर प्रश्न 1 से 5 तक हल करो", 4), ("कल के लिए अपना स्कूल बैग तैयार करो", 4),
           ("कहानी का पहला पन्ना पढ़ो", 3)],
    "en": [("Solve sums 1 to 5 on page 12", 4), ("Pack your school bag for tomorrow", 4)],
}


def cases(lang):
    for title, description in TASKS[lang]:
        yield ("breakdown", P.BREAKDOWN_SYSTEM_PROMPT,
               P.BREAKDOWN_USER_PROMPT.format(title=title, description=description, age="6 to 8", preferences="nothing yet",
                                              step_size="Normal: 3 to 5 steps of 1 to 4 minutes each."),
               lambda raw: [s.description for s in V.validate_breakdown_output(raw).steps])
    for step, minutes in STEPS[lang]:
        yield ("refine", P.REFINE_SYSTEM_PROMPT,
               P.REFINE_USER_PROMPT.format(step_description=step, estimated_minutes=minutes,
                                           reason="CONFUSED", age="6 to 8", preferences=""),
               lambda raw: [V.validate_adapted_step_output(raw).description])
        yield ("decompose", P.DECOMPOSE_SYSTEM_PROMPT,
               P.DECOMPOSE_USER_PROMPT.format(step_description=step, reason="TOO_LONG", age="6 to 8", preferences=""),
               lambda raw: [s.description for s in V.validate_decomposed_steps_output(raw)])


def attempt(provider, system, user, to_texts, lang):
    started = time.perf_counter()
    row = {}
    try:
        row["texts"] = to_texts(provider.generate_json(system, user))
        bad = [t for t in row["texts"] if not matches(t, lang)]
        if not bad:
            row["result"] = "ok"
        elif lang == "hi" and any(LATIN.search(t) for t in bad):
            row["result"] = "latin"
        elif any(polite_verbs(t) for t in bad):
            row["result"] = "polite"
            row["polite"] = [w for t in bad for w in polite_verbs(t)]
        else:
            row["result"] = "other language rule"
    except Exception as exc:
        row["result"] = "error"
        row["error"] = f"{type(exc).__name__}: {exc}"[:200]
    row["seconds"] = round(time.perf_counter() - started, 1)
    time.sleep(args.pause)
    return row


provider = create_provider()
results = []
for lang in [args.lang] if args.lang else ["en", "hi"]:
    outcomes, causes, seconds = Counter(), Counter(), []
    for _ in range(args.runs):
        for kind, system, user, to_texts in cases(lang):
            tries = [attempt(provider, system + language_instruction(lang), user, to_texts, lang)]
            # Same rule as AIService._generate: no retry after a slow error.
            slow_error = tries[0]["result"] == "error" and tries[0]["seconds"] > settings.AI_TIMEOUT_SECONDS / 2
            if tries[0]["result"] != "ok" and not slow_error:
                tries.append(attempt(provider, system + language_instruction(lang), user, to_texts, lang))
            outcome = "fallback" if tries[-1]["result"] != "ok" else ("first try", "after retry")[len(tries) - 1]
            outcomes[outcome] += 1
            causes.update(t["result"] for t in tries if t["result"] != "ok")
            seconds += [t["seconds"] for t in tries if t["result"] != "error"]
            results.append({"model": settings.ai_model, "lang": lang, "case": kind,
                            "outcome": outcome, "tries": tries})
    seconds.sort()
    print(json.dumps({
        "model": settings.ai_model, "lang": lang, "requests": sum(outcomes.values()), **outcomes,
        "rejected or failed replies": dict(causes),
        "median seconds": seconds[len(seconds) // 2] if seconds else None,
        "slowest": seconds[-1] if seconds else None,
    }, ensure_ascii=False), flush=True)

with open(args.out, "w", encoding="utf-8") as f:
    json.dump(results, f, ensure_ascii=False, indent=2)
