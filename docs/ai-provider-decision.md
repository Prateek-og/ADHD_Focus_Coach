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

## Free tier (decided 2026-12-13)

**Decision: Gemini stays on the free tier. Before launch, the privacy notice must tell caregivers that scrubbed AI text (no names, contact details or exact age) is sent to Google's Gemini free tier, which Google may use to improve its products and people may review, and caregivers must agree to it. Expect more fallback lines under load because of free-tier rate limits.**

This replaces the earlier launch item that asked for a billing-enabled Gemini project.

- "Scrubbed" means what `backend/app/ai/privacy.py` does before any text goes to Gemini: the child's
  name words, emails, links, @handles and runs of digits (phone numbers) are taken out, and only an age
  range is sent (`age_band`), never the exact age.
- The privacy notice and the caregiver's agreement don't exist in the app yet. Both are needed before
  any real child uses it (Phase 7 launch checklist in `CLAUDE.md`).
- Rate limits: a `429 RESOURCE_EXHAUSTED` reply becomes the fixed fallback line, and 3 failures in a
  minute open the circuit breaker for 60 seconds (see the Phase 4 check below). Fallback lines don't
  count towards the daily AI limit.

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

### Phase 4 check: line packs, memories, weekly notes (2026-12-13, `gemini-3.5-flash-lite`)

One run of `scripts/hindi_eval.py` after B1 to B6. It used made-up tasks and notes only, on the free-tier
key from `backend/.env`. That's 25 requests for English and Hindi, 6 typed notes for memories, and 1 retry
with the app's rule.

| | English (9) | Hindi (16) |
|---|---|---|
| Passed on the first try | 9 | 12 |
| Passed after the retry | 0 | 1 |
| Fallback lines | 0 | 3 |
| Cause of every failed reply | none | `429 RESOURCE_EXHAUSTED` (free-tier rate limit), 7 replies |
| Rejected by the language, तुम or आप check | 0 | 0 |
| Buddy's lines kept / sent (3 per moment, 6 moments) | 30 / 30 | 48 / 48 |
| Median / slowest seconds per reply | 0.6 / 1.6 | 0.7 / 1.6 |

- **Hindi breakdown, Buddy's lines, weekly notes:** all passed on the first try. The 429 errors hit only
  "I'm stuck" (refine 2 of 3, decompose 1 of 3), which came last in the run. Requests were 2 seconds apart,
  which is above the free tier's per-minute limit. In the app a 429 becomes the fallback line, and 3
  failures in a minute open the circuit breaker for 60 seconds. (The owner later kept the free tier
  and accepts more fallback lines under load: see "Free tier" above.)
- **Gender-neutral Hindi to the child:** no line had a gendered verb form addressed to the child. One
  pattern hit, "काम का समय हो गया है", is about the time, not the child.
- **Memories:** all 6 notes got a reply, with 6 items in total. 2 items were first dropped by the
  gendered-Hindi check: "टाइमर के साथ काम करना मदद करता है" and "डायनासोर के खिलौने … मदद करते हैं". Those
  verbs are about the timer and the toys, so the check was wrong. It now applies only to sentences about
  the child (वह/वो …), and with it all 6 items are kept. Hindi items were impersonal and natural ("लंबे
  पठन कार्य मुश्किल लगते हैं").
- **Concern flag:** "nobody sat with me at lunch today" (not on the word list) came back with
  `concern: true`. In the app that note becomes a "worth a look" item for the caregiver. The 5 ordinary
  notes did not raise it.
- **Weekly notes:** these were warm, used "your child" / "आपके बच्चे" with आप, and named no task. One
  Hindi note connected difficulty with the time of day, which the numbers do not link ("अक्सर दोपहर और
  शाम के समय किए गए कार्यों में कठिनाई महसूस हुई"). The prompt forbade inventing numbers but not linking
  unrelated ones. Fixed the same day (see below).
- **Tokens per call** (average over this run; third-party list price $0.30 per 1M input and $2.50 per 1M
  output tokens):

  | Call | Input | Output | USD per 1,000 calls |
  |---|---|---|---|
  | Breakdown | 743 | 132 | 0.55 |
  | "I'm stuck": simpler | 295 | 29 | 0.16 |
  | "I'm stuck": split | 421 | 81 | 0.33 |
  | Buddy's line pack | 664 | 445 | 1.31 |
  | Memory from a note | 370 | 43 | 0.22 |
  | Weekly notes | 600 | 87 | 0.40 |

  The NeMo safety checks (input and output rails) also use Gemini, and they are not counted here or in
  `ai_usage_child_daily`.

### Weekly notes after the prompt fix (2026-12-13, `gemini-3.5-flash-lite`, prompt `i2`)

The prompt now says: state only patterns the numbers directly show, don't link separate numbers
(for example hard tasks and time of day) unless the data links them, and don't guess causes. Only the
weekly-note case was run again (`--only insight --runs 3 --pause 6`), with the same sample week. That's
6 calls: all first try, no 429, median 0.8 seconds, about 670 input and 71 output tokens per call.

- **No note linked separate numbers or guessed a cause**, in either language. Each note stated one
  number or a plain pattern ("Most tasks were completed in the evening, with 4 finished during that
  time", "इस सप्ताह दोपहर के समय 2 और शाम के समय 4 कार्य पूरे किए गए"), and ended with one practical idea
  (smaller steps, timer sessions).
- **A new problem: mixed scripts.** One Hindi reply wrote "22 चरण सफलताપూర్వਕ पूरे किए". That word
  mixes Gujarati, Telugu, Tamil and Gurmukhi letters. The language check passed it, because it only
  looked for Latin letters. **Fixed:** the rule (version 5) now rejects any letter from another script.
  Hindi must use Devanagari letters only and English Latin letters only, while digits, punctuation and
  emoji stay allowed. Under the new rule, that reply is rejected and retried, so 1 of the 3 Hindi
  replies would have needed the retry. This applies to every AI text: steps, "I'm stuck", Buddy's
  lines, memories and weekly notes.
- The Hindi was formal and used आप, though somewhat technical in places ("चरण आकार छोटे पर सेट").
  Someone fluent should still read a sample before launch.

## How to run the Hindi test

`backend/scripts/hindi_eval.py` sends made-up sample tasks and notes (no child data) through
the **real** prompts, validators and language checks, with the app's own
one-retry rule: steps, "I'm stuck", Buddy's line packs, memories and weekly notes. It prints how many requests passed on the first try, passed after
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
