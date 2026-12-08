# AI provider decision (Phase 0)

Status: **open — local Hindi quality test not yet run.** Section 5 was paused
on 2026-12-08 because the dev machine ran out of memory (about 2.4 GB free of
15.7 GB) before any model finished downloading. Nothing below is a measured
Hindi quality result. The test harness is ready: see "How to run the Hindi test".

Project rule that constrains this decision: user-facing AI text must be either
English or formal/standard Hindi in Devanagari. No Hinglish, no romanized Hindi.

## What the AI does today (from code review)

| Feature | Where | Status |
|---|---|---|
| Task breakdown (3–5 micro-steps) | `app/ai/prompts.py` `BREAKDOWN_*`, `AIService.breakdown_task` | Backend endpoint exists. **The web UI never calls it**: the caregiver task form saves 3 hard-coded generic steps. |
| "I'm stuck" help (refine / split into 2) | `REFINE_*`, `DECOMPOSE_*`, `FocusService.handle_stuck` | Backend endpoint exists; child-only. |
| Buddy comments based on feedback | — | **No AI prompt exists.** Feedback only feeds `child_ai_context.preferences`, which is passed into breakdown. The buddy's lines are hard-coded frontend strings (currently Hinglish). |
| Safety guardrails (input + output check) | `app/guardrails/` (NeMo Guardrails) | Calls **Gemini** (`gemini-3.1-flash-lite` through the OpenAI-compatible endpoint). Every breakdown or stuck call fails with 503 without a Gemini key in the process environment. |

Provider wiring problems found:

- `AI_PROVIDER=openai` actually means **Gemini**: `openai_provider.py` uses
  `google-genai` and a hard-coded `gemini-3.1-flash-lite`. It reads the key from
  `OPENAI_API_KEY`. `OPENAI_MODEL` is ignored.
- The guardrails are hard-wired to Gemini regardless of `AI_PROVIDER`, so even an
  "Ollama-only" setup sends every child's task text to Google.
- No prompt has a language setting. All prompts are English-only and never ask
  for Hindi, and the validators don't check the script.
- If generation fails, breakdown falls back to English template steps
  ("Start by preparing what you need for …"), which would break the Hindi rule for Hindi users.

## Gemini terms (flagged for your decision, not decided here)

The Gemini API Additional Terms of Service, section **"Age Requirements"**
(document effective 23 March 2026, read at https://aistudio.google.com/docs/terms,
which `ai.google.dev/gemini-api/terms` redirects to), say:

> "You must be 18 years of age or older to use the APIs."
>
> "You also will not use the Services as part of a website, application, or
> other service … that is directed towards or is likely to be accessed by
> individuals under the age of 18."

There's no exception for paid tiers. Focus Buddy is designed for children,
so on its face this applies both to the Gemini **AI provider** and to the
**Gemini-backed guardrails**. I haven't checked whether Google offers different
terms through Vertex AI or an enterprise agreement. That's a question for whoever
owns the Google relationship, or for legal counsel.

## Options

| Option | Hindi quality | Terms for a children's app | Cost / ops | Notes |
|---|---|---|---|---|
| **Local / self-hosted open model via Ollama** (e.g. gemma3:4b, qwen2.5:7b, llama3.2:3b) | **Unmeasured.** Must be tested. Small models are generally weaker at clean Devanagari and prone to slipping into English words; that's a risk to measure, not a result. | No third-party API terms. Check each model's licence (Gemma terms, Qwen licence, Llama community licence) for commercial use. | Needs a GPU server in production; the dev laptop (4 GB VRAM, 16 GB RAM) is already memory-constrained. | Keeps child data on your own servers. Guardrails would need a local model too. |
| **Gemini API** | Not tested here. | **Age clause above.** | Cheap per call. | Currently wired in. |
| **Another hosted provider** | Not tested here. | Must check each provider's terms for child-directed apps before choosing. | Per-call cost. | The provider abstraction (`AIProvider.generate_json`) makes adding one small. |

## Recommendation (provisional)

1. **Don't ship Gemini (provider or guardrails) for this app unless legal review
   clears the age clause.** This is your call; I'm only flagging it.
2. **Decide between self-hosted and another hosted provider using measured Hindi
   results, not assumptions.** Run the harness below on at least `gemma3:4b` and
   `qwen2.5:7b` locally (when memory allows), and on any hosted candidate whose
   terms allow child-directed use. Judge each output by reading it: natural formal
   Hindi, Devanagari only, child-appropriate, and correct JSON.
3. **Whatever the provider, these changes are needed before Hindi ships:**
   - add a `language` (`en` | `hi`) parameter to every prompt and to the
     breakdown cache key;
   - add a validator that rejects Latin letters in Hindi responses and retries;
   - write Hindi versions of the fallback steps;
   - move the guardrails off Gemini (to the same provider as generation);
   - build the buddy-comment prompt, which doesn't exist yet.

## How to run the Hindi test

`backend/scripts/hindi_eval.py` runs the **real** prompts from
`app/ai/prompts.py`, with the backend's Ollama options, in English and in Hindi
(same prompt plus a "formal Devanagari Hindi only" instruction, with Hindi
inputs). For each answer it reports JSON validity, the share of Devanagari vs
Latin letters in the text values, and any Latin words found. Full outputs go to
a JSON file for reading.

```powershell
# Ollama installed at %LOCALAPPDATA%\Programs\Ollama; close memory-heavy apps first
ollama pull gemma3:4b
ollama pull qwen2.5:7b
cd backend
.\.venv\Scripts\python.exe scripts\hindi_eval.py . hindi_results.json gemma3:4b qwen2.5:7b
```

A Devanagari share of 1.0 and an empty Latin-words list are necessary but not
sufficient: someone fluent still has to read the Hindi for naturalness and
register (formal, not Hinglish word order or awkward literal translation).
