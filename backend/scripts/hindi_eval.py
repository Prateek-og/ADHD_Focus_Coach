"""Run the backend's real prompts (app/ai/prompts.py) through the configured AI
provider (AI_PROVIDER in backend/.env, i.e. Gemini) in English and Hindi, and
score script purity of the returned text values.

Run from backend/ so .env is found:
    .venv/Scripts/python.exe scripts/hindi_eval.py . out.json
"""
import json
import re
import sys
import time

backend_dir, out_path = sys.argv[1:3]
sys.path.insert(0, backend_dir)
from app.ai import prompts as P  # noqa: E402  (the real prompt templates)
from app.ai.registry import create_provider  # noqa: E402
from app.core.config import settings  # noqa: E402

provider = create_provider()
models = [f"{settings.ai_provider}:{settings.ai_model}"]

# The same language rule the backend appends to every prompt.
from app.ai.language import language_instruction, matches  # noqa: E402
HINDI_RULE = language_instruction("hi")
ENGLISH_RULE = language_instruction("en")

CASES = {
    "en": [
        ("breakdown", P.BREAKDOWN_SYSTEM_PROMPT + ENGLISH_RULE, P.BREAKDOWN_USER_PROMPT.format(
            title="Finish maths homework",
            description="Do the 10 addition sums on page 12 and check the answers",
            age=8, preferences="loves dogs; gets overwhelmed by long lists")),
        ("refine", P.REFINE_SYSTEM_PROMPT + ENGLISH_RULE, P.REFINE_USER_PROMPT.format(
            step_description="Solve sums 1 to 5 on page 12", estimated_minutes=4,
            reason="too hard", age=8, preferences="loves dogs")),
        ("decompose", P.DECOMPOSE_SYSTEM_PROMPT + ENGLISH_RULE, P.DECOMPOSE_USER_PROMPT.format(
            step_description="Pack your school bag for tomorrow",
            reason="too many things", age=9, preferences="")),
    ],
    "hi": [
        ("breakdown", P.BREAKDOWN_SYSTEM_PROMPT + HINDI_RULE, P.BREAKDOWN_USER_PROMPT.format(
            title="गणित का गृहकार्य पूरा करना",
            description="पृष्ठ 12 पर जोड़ के 10 प्रश्न हल करना और उत्तर जाँचना",
            age=8, preferences="कुत्तों से प्यार है; लंबी सूचियों से घबरा जाता है")),
        ("refine", P.REFINE_SYSTEM_PROMPT + HINDI_RULE, P.REFINE_USER_PROMPT.format(
            step_description="पृष्ठ 12 पर प्रश्न 1 से 5 तक हल करो", estimated_minutes=4,
            reason="बहुत कठिन है", age=8, preferences="कुत्तों से प्यार है")),
        ("decompose", P.DECOMPOSE_SYSTEM_PROMPT + HINDI_RULE, P.DECOMPOSE_USER_PROMPT.format(
            step_description="कल के लिए अपना स्कूल बैग तैयार करो",
            reason="बहुत सारी चीज़ें हैं", age=9, preferences="")),
    ],
}

DEVA = re.compile(r"[ऀ-ॿ]")
LATIN = re.compile(r"[A-Za-z]")


def text_values(obj):
    if isinstance(obj, dict):
        for v in obj.values():
            yield from text_values(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from text_values(v)
    elif isinstance(obj, str):
        yield obj


results = []
for model in models:
    for lang, cases in CASES.items():
        for name, system, user in cases:
            t0 = time.perf_counter()
            row = {"model": model, "lang": lang, "case": name}
            try:
                data = provider.generate_json(system, user)
                row["seconds"] = round(time.perf_counter() - t0, 1)
                row["raw"] = data
                text = " ".join(text_values(data))
                d, l = len(DEVA.findall(text)), len(LATIN.findall(text))
                row["devanagari_share"] = round(d / (d + l), 3) if d + l else None
                row["latin_words"] = sorted(set(re.findall(r"[A-Za-z]{2,}", text)))
                row["json_ok"] = True
                row["passes_language_rule"] = all(matches(t, lang) for t in text_values(data))
            except Exception as e:  # keep going; record the failure
                row["seconds"] = round(time.perf_counter() - t0, 1)
                row["error"] = f"{type(e).__name__}: {e}"[:300]
                row["json_ok"] = False
            results.append(row)
            print(json.dumps({k: row.get(k) for k in ("model", "lang", "case", "seconds", "json_ok", "devanagari_share", "latin_words", "passes_language_rule", "error")}, ensure_ascii=False), flush=True)

with open(out_path, "w", encoding="utf-8") as f:
    json.dump(results, f, ensure_ascii=False, indent=2)
print("WROTE", out_path)
