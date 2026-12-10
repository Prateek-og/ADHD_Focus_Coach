# AI provider decision

## Decision (2026-12-09)

**The owner chose the Gemini API as the only AI provider for all AI features,
locally and in production.** That covers task breakdown, "I'm stuck" help
(simplify / split) and the safety check (NeMo Guardrails self-check rails).

**The owner is aware of the under-18 clause in Gemini's terms** (quoted below)
and made this decision knowing that Focus Buddy is a children's app.

**Model: `gemini-3.5-flash-lite`** (owner's decision, 2026-12-10, after the
comparison below; `gemini-3.1-flash-lite` before that). It is set by
`GEMINI_MODEL`. The Render backend's environment must use the same model at launch.

What changed in the code:

- Ollama was removed from the project's code, config, requirements and docs.
  (Ollama itself was not uninstalled from the dev machine.)
- `AI_PROVIDER` defaults to `gemini`. Providers live in a registry,
  `backend/app/ai/registry.py`. Switching provider is config only
  (`AI_PROVIDER` in `.env`). Adding a new provider later is one `AIProvider`
  class plus one registry entry; nothing else in the app changes. Generation
  and the safety check always use the same provider.
- If Gemini fails (error, bad JSON, safety check unavailable, or output that
  fails the safety check), the app uses fixed fallback lines
  (`backend/app/ai/fallbacks.py`) instead of showing an error. Input that the
  safety check *blocks* is still refused (400).

### Live check with Gemini (2026-12-09, `gemini-3.1-flash-lite`)

Each run once, with the real prompts from `app/ai/prompts.py`:

| Feature | Result |
|---|---|
| Task breakdown | 4 specific steps for "Pack school bag" (valid JSON). First call took 41 s, later calls about 1 s. |
| "I'm stuck", simplify | "Find just one book for Monday and put it inside your bag." |
| "I'm stuck", split | 2 valid smaller steps. |
| Safety check | Normal task text allowed; a clearly unsafe task text blocked (400); normal output allowed. |

## Gemini terms (the clause the owner accepted)

The Gemini API Additional Terms of Service, section **"Age Requirements"**
(document effective 23 March 2026, read at https://aistudio.google.com/docs/terms,
which `ai.google.dev/gemini-api/terms` redirects to), say:

> "You must be 18 years of age or older to use the APIs."
>
> "You also will not use the Services as part of a website, application, or
> other service … that is directed towards or is likely to be accessed by
> individuals under the age of 18."

There's no exception for paid tiers. Not checked: whether Google offers
different terms through Vertex AI or an enterprise agreement.

## Language rule (applies to whichever provider is used)

User-facing AI text must be English or formal/standard Hindi in Devanagari.
No Hinglish, no romanized Hindi. `backend/app/ai/language.py`:

- every prompt gets a language instruction for the child's language;
- Hindi replies with any Latin letter (or no Devanagari) are rejected, and
  English replies with Devanagari are rejected; one retry, then the fixed
  fallback lines in that language (`app/ai/fallbacks.py`, English + Hindi);
- the breakdown cache key includes the language.

Live run of `hindi_eval.py` on 2026-12-09 (`gemini-3.1-flash-lite`): all 6
cases (breakdown, simplify, split in English and Hindi) returned valid JSON
and passed the rule; Hindi outputs were 100% Devanagari. Still needs a fluent
reader. Gemini wrote the polite form (करें) then; replies to a child now have to
use "तुम" (करो), and polite verb forms are rejected (`app/ai/hindi_register.py`).

### Two models compared (2026-12-10, Hindi, sample tasks, same evening)

Both ran at the same time, 36 requests each, with the app's one-retry rule:

| | `gemini-3.1-flash-lite` (in use then) | `gemini-3.5-flash-lite` |
|---|---|---|
| Passed on the first try | 1 | 25 |
| Passed after the retry | 1 | 7 |
| Fallback lines | 34 | 4 |
| Cause of every failed reply | Gemini errors (503, 504, 429) | Gemini errors (503, 504, 429) |
| Rejected by the language or तुम check | 0 of 2 replies | 0 of 32 replies |
| Median seconds per reply | (too few) | 1.5 |

An earlier run of `gemini-3.5-flash-lite` gave 6 fallbacks in 36 Hindi requests,
again only Gemini errors, and 0 of 30 replies rejected. This is one evening:
overload comes and goes. Its Hindi is short, clear and uses तुम; a few replies
had a slip (सारणी for a table, "की हल" for "के हल", जाँचना for जाँचो).
There were too few replies from `gemini-3.1-flash-lite` to compare the Hindi itself. The
owner then switched the app to `gemini-3.5-flash-lite`.

### Check of the app on `gemini-3.5-flash-lite` (night of 2026-12-10)

Through the running backend, with the test accounts: steps, both kinds of "I'm
stuck" and the refusal of an unsafe task worked in English and Hindi. In three
Hindi runs (9 AI answers), 2 answers used the fallback line, both because of a
Gemini error, none because of the language check. Steps took 10 to 19
seconds, "I'm stuck" 6 to 18. In the sample test (36 Hindi requests) 3 used the
fallback lines, and no reply had a gendered verb form about the child.

## How to run the Hindi test

`backend/scripts/hindi_eval.py` sends made-up sample tasks (no child data) through
the **real** prompts, validators and language checks, with the app's own
one-retry rule. It prints how many requests passed on the first try, passed after
the retry, or would have used the fallback lines, and why. Full replies go to a
JSON file for reading.

```powershell
cd backend
.\.venv\Scripts\python.exe scripts\hindi_eval.py results.json --runs 3
# another Gemini model, for this run only (.env is not changed):
.\.venv\Scripts\python.exe scripts\hindi_eval.py results.json --runs 3 --model <model name>
```

A Devanagari share of 1.0 and an empty Latin-words list are necessary but not
sufficient: someone fluent still has to read the Hindi for naturalness and
register (formal, not Hinglish word order or awkward literal translation).
