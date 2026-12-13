# Phase 4 plan: AI Buddy

Status: **approved** (2026-12-13), with the answers at the end of this file. Backend steps B1 to B7
are built first; then a checkpoint before the frontend steps.

Branch: `rebuild/phase-4-ai-buddy`, from `rebuild/phase-3` (a60d2a9). Local only: no push, no deploy,
no Supabase or Upstash. One commit per step below, and each commit passes `scripts/verify.sh`.

Checked before planning: `backend/.env` has `AI_PROVIDER=gemini`, `GEMINI_MODEL=gemini-3.5-flash-lite`
and a `GEMINI_API_KEY`. Phase 4 uses only that model and that key.

---

## 0. Ground rules for every AI feature in this phase

These rules hold for every item in sections 1 to 6. Section 7 lists the tests for each one.

### 0.1 One pipeline for every AI line

Every new AI feature goes through the `AIService._generate` path that exists today, which is extended
rather than copied:

1. **Budget check** (section 6). If the child's daily budget for this kind of call is used up, skip
   straight to step 7. This is not an error.
2. **Circuit breaker** (new, `app/ai/circuit.py`). After 3 Gemini failures or timeouts within 60 s,
   skip Gemini for the next 60 s and go straight to the fallback. This way a Gemini outage costs the
   first caller one timeout and costs everyone after that nothing, instead of 12 s for every caller.
3. **Privacy scrub** of everything that will be sent (0.2).
4. **Input safety check** (NeMo self-check rail, same Gemini model) on any text that a person wrote.
5. **Generation** with `language_instruction(language, audience)`, JSON output, then a Pydantic check.
   There is one retry, which is skipped if the first try was slow (the existing rule).
6. **Language check** of every text value with `app/ai/language.py` `matches()`: English with no
   Devanagari, or Hindi with no Latin letters, and for the child no आप and no polite verb forms. The
   **output safety check** follows. A line that fails is dropped. If too few lines are left, the
   fallback is used for that slot.
7. **Fallback:** fixed lines in English and formal Hindi from `app/ai/fallbacks.py`, with a
   `source: "fallback"` marker, as `steps_source` already does.

As a result, a person only waits for Gemini where waiting is already part of the flow (the caregiver
creating a task). The child never waits for AI. Every child-facing AI result is either fetched in the
background before it is needed (Buddy lines) or produced after the child has moved on (memories). The
child always sees a fixed line first or instead.

### 0.2 Privacy: what goes to Gemini

New module `app/ai/privacy.py`, called on every prompt and on every safety-check text, including the
existing breakdown and "I'm stuck" calls (today the task title goes to Gemini as written, so
"Pack Aarav's bag" would send the name).

| Removed or replaced before sending | How |
|---|---|
| Child's name (`children.name`, each word of it) | Case-insensitive whole-word match → "the child" / "बच्चा" placeholder |
| Email addresses, URLs, @handles | Regex → `[link]` |
| Phone numbers (7 or more digits, `+91`, spaces and dashes allowed), 6-digit PIN codes | Regex → `[number]` |
| Child's exact age | **Proposed:** age band (6–8, 9–11, 12–14). See question Q1 |
| `children.description` (the caregiver's "what to know", which may hold health details) | Never sent (not sent today either) |
| Child id, caregiver id, Clerk ids, usernames | Never in prompts (only in cache keys on our side) |

Known limit: the scrub can't catch a name spelled differently from what is stored (a Latin name that
the caregiver writes in Devanagari in a task), or the names of other people that the child types
(a friend's name). The memory prompt tells Gemini not to keep anyone's name, and the caregiver can
delete any remembered item.

A test sends a child named "Aarav" through every AI feature with a recording fake provider and fake
guardrails, then checks that "Aarav" appears in no system prompt, user prompt or safety-check text.

### 0.3 Fallback text

All fixed text exists in English and formal Hindi. The child's text uses तुम forms and is
gender-neutral. The caregiver's text uses आप. A parametrized test runs every fallback table through
`matches()` for its language and audience, so a bad fallback line fails CI.

Split between backend and frontend:
- **Companion lines** (encouragement, praise, the hard-day line) come from the API: AI lines or
  backend fallback lines.
- **Functional lines** ("Let me think of a smaller step…", "That did not work. Try again.",
  "This task has no steps yet") stay fixed in `en.mjs`/`hi.mjs`. The frontend also keeps one fixed
  companion line per moment in the locale files, for when the API can't be reached.

---

## Build order

The backend comes first, then the frontend. Each step is one commit.

| # | Step | Why here |
|---|---|---|
| B1 | Foundations: `privacy.py`, circuit breaker, per-child AI budget table, India-day counting, `users.language` | Everything after this uses them |
| B2 | Non-AI backlog: read marks, caregiver language API, duplicate feedback, avatar per child, unlock levels, per-day task list | Small, independent, and B4 to B6 need the caregiver language |
| B3 | Buddy lines for each moment (item 1) | The biggest feature that is visible to the child |
| B4 | Safety screen for the child's typed text (item 4) | **Must exist before** the typing box can accept text |
| B5 | Feedback text box and "What your buddy remembers" (item 2), with difficulty → future steps (backlog) | Builds on B4 |
| B6 | Caregiver weekly insights (item 3) | Reads data from B5 |
| B7 | `hindi_eval.py` extended to the new prompts; run once against the real Gemini | Checks the prompts before the UI is built on them |
| F1 | Frontend backlog: avatar, read marks, caregiver language, per-day list, unlock levels from the API | Replaces the browser-only storage |
| F2 | Buddy lines in Focus and Done; Rive mood numbers | |
| F3 | Done: typing box, fixed worry reply | |
| F4 | Grown-ups: alerts, "What your buddy remembers" | |
| F5 | Grown-ups: weekly insights | |
| F6 | CLAUDE.md, README test counts, known issues | |

---

## 1. Buddy lines for each moment

### Moments and moods

| Moment (`moment`) | When it is shown | Allowed moods (Rive number) | Default |
|---|---|---|---|
| `task_start` | Focus opens on a task | 1 encouraging, 2 happy, 7 wave | 1 |
| `step_done` | A step is ticked (not the last one) | 2 happy, 1 encouraging | 2 |
| `break` | A break starts | 6 calm | 6 |
| `still_there` | The "Still there?" dialog | 7 wave, 5 supportive | 7 |
| `task_done` | The Done screen, normal case | 3 celebrate, 2 happy | 3 |
| `hard_day` | The Done screen after a hard task; Today after a hard day (rule below) | 5 supportive, 6 calm | 5 |

If Gemini returns a mood that is not allowed for that moment, or not an integer from 0 to 7, the
moment's default mood is used and the line is kept. A wrong mood is not worth losing a good line.

**Hard-day rule** (deterministic, `app/services/buddy_service.py`, no AI):
- On Done: the child answered "Hard" or "Very hard", **or** the task needed 2 or more "I'm stuck"
  taps, **or** the child used every break.
- On Today: 2 or more hard tasks (as defined above) on the same India day.

### How the lines are made: one "line pack" per task

The plan is **not** one Gemini call per moment, because that would mean waiting at every tick. Instead:

- `GET /tasks/{task_id}/buddy-lines` (child only) returns
  `{source: "ai"|"fallback", language, lines: {task_start: [{text, mood}, …3], step_done: […3], …}}`.
  That is **3 lines per moment, 18 lines from one Gemini call.** The frontend rotates through them so
  Buddy doesn't repeat itself.
- The frontend calls it in the background as soon as Focus opens. Until it arrives, and if it fails,
  the fixed locale line for that moment is shown. The child never waits for it.
- What is sent to Gemini: the task title and the step texts (both already safety-checked and
  scrubbed), the number of steps, the age band, the language, and whether the child's recent tasks
  felt hard (one word, from the deterministic hard-day rule). It never includes the name or memories
  that weren't scrubbed.
- Each line has at most 90 characters, has no emoji (they are not part of the language rule and cause
  trouble with screen readers), and no question that needs an answer. The language check is for the
  child audience (तुम, gender-neutral, no Latin letters in Hindi).
- Moments with fewer than 2 valid lines are filled from the fallback lines for that moment. Each line
  carries its own source, so the frontend can tell AI lines from fallback lines in logs.
- **Stored in Postgres**, table `buddy_line_packs` (`task_id` unique, `language`, `prompt_version`,
  `lines` JSON, `source`, `created_at`). The pack is reused if the child reopens the task. It is made
  again only if the child's language or the prompt version changed. A fallback pack is not stored, so
  the next try can get AI lines. Postgres is used, not Redis, because Redis isn't running locally and
  the pack has to survive anyway.
- A task whose safety check is still open (`SafetyStatus.OPEN`) or blocked gets the fallback pack, with
  no Gemini call. This matches what breakdown and "I'm stuck" already do.

Examples of fallback lines (all 36 lines will be in `fallbacks.py`):

| Moment | English | Hindi |
|---|---|---|
| task_start | Let us start with one small step. | चलो, पहला छोटा कदम शुरू करो। |
| step_done | Well done! One step finished. | बहुत बढ़िया! एक कदम पूरा हुआ। |
| break | Rest a little. Drink some water and stretch. | थोड़ा आराम करो। पानी पियो और हाथ-पैर फैलाओ। |
| still_there | I am right here. Carry on whenever you like. | मैं यहीं हूँ। जब मन हो, फिर से शुरू करो। |
| task_done | The task is finished! Great work! | काम पूरा हो गया! शाबाश! |
| hard_day | That was a hard one, and you kept trying. That matters a lot. | यह काम मुश्किल था, फिर भी कोशिश जारी रही। यह बहुत बड़ी बात है। |

### Frontend (F2)

- `src/lib/buddyMoods.js` today numbers its moods by their position in the list (idle = 0, wave = 1, …),
  which **conflicts** with the Rive numbers. Change: the API gives the Rive number, and a new
  `svgMoodFor(number)` picks the current SVG Buddy's mood until Phase 5. The mapping is 0 → idle,
  1 → encourage, 2 → cheer, 3 → cheer, 4 → think, 5 → encourage, 6 → rest, 7 → wave. The SVG's own
  `focus` mood stays for the working state, which has no AI line. Phase 5 then passes the number
  straight to `BuddyVM.mood`.
- `src/lib/buddyLines.js` (pure functions, tested): `pickLine(pack, moment, seen)` rotates the lines,
  and falls back to the locale key when there is no pack.
- `src/lib/focusSession.js` uses the pack for `task_start`, `step_done`, `break` and `still_there`.
  The functional lines stay fixed. Done uses `task_done` or `hard_day`.

---

## 2. Feedback typing box and "What your buddy remembers"

### Child: Done screen (F3)

- The difficulty question stays as it is. Under it is an **optional** box, "Anything you want to tell
  Buddy?", with up to 200 characters, a visible note "Your grown-up can read this too." and a "Send"
  button. The box never blocks finishing: Skip still works.
- `POST /tasks/{id}/feedback` gains an optional `comment` field (at most 200 characters, trimmed, kept
  as written). The answer comes back at once with a **fixed** reply code:
  - normal: the existing `done.reply.*` (difficulty-based), plus a new "Thank you for telling me."
    variant when there is text;
  - worrying text (section 4): `done.reply.worry`.
- **Recommendation: Buddy does not answer the typed text with AI in Phase 4** (Q2). The child sees a
  fixed, warm reply. This means the AI never answers a worry that the word check missed. The AI only
  reads the text afterwards, to pick out things worth remembering.

### Memory extraction (backend, B5)

After the response has been sent (FastAPI `BackgroundTasks`; tests run it inline):

1. Skip if the text was flagged in section 4. **Flagged text never goes to Gemini, for memories or
   insights.**
2. Scrub (0.2), check the budget, run the input safety check.
3. One Gemini call returns `{"memories": [{"kind": "likes"|"helps"|"hard_for"|"other", "en": "…",
   "hi": "…"}], "concern": true|false}`, with 0 to 2 items. Both language versions are kept: English
   goes into later prompts (all prompts are in English), and the caregiver sees the one in their
   language. Each item has at most 80 characters, is about the child in the third person and is
   gender-neutral in Hindi (उसे डायनासोर पसंद हैं), has no names, and is not medical or diagnostic.
   Each version is checked with `matches()`. An item that fails either check is dropped entirely.
4. If `concern` is true: see section 4, second check.
5. Store in the new table `buddy_memories` (`child_id`, `kind`, `text_en`, `text_hi`,
   `source` = `"typed"|"answers"`, `feedback_id`, `created_at`). A child keeps at most 20 items, and
   the oldest one drops off. Items that repeat (same `kind`, similar English text) are merged rather
   than added.

The existing deterministic preferences from `helped_by` (`feedback_service.derive_preferences`) become
memory items with `source="answers"`. Their text comes from fixed English and Hindi lines, not from AI.
This brings back the old "what the coach learned" chips (Q6: should the Done screen ask the
`helped_by` question again?).

**Use in prompts:** breakdown, "I'm stuck" and Buddy lines get up to 5 recent English memory texts in
place of today's `child_ai_context.preferences`, as plain data under a label ("Things that help this
child:"). The cache keys include a hash of them.

### Caregiver: "What your buddy remembers" (F4)

- `GET /children/{id}/memories` (caregiver who owns the child) returns the items in the caregiver's
  language, with the date and where each came from ("from a typed note" / "from answers").
- `DELETE /children/{id}/memories/{memory_id}` and `DELETE /children/{id}/memories` ("Forget
  everything"). This is a **hard delete**. A deleted item is gone from the next prompt, which a test
  checks. "From answers" items come back if the answers keep showing the same pattern; the screen says so.
- The child can't read or delete memories. The child export (`/children/{id}/export`) includes them.

### Difficulty answer → future steps (backlog item)

This part is deterministic, with no AI. `step_size_hint(child)` looks at the last 3 `task_difficulty`
answers:
- 2 or more hard → "smaller" (ask for 4–5 steps of 1–2 minutes);
- 3 easy → "bigger" (3 steps of 3–4 minutes);
- otherwise normal.

A fixed English sentence for it goes into the breakdown prompt and the cache key. It applies only to
tasks broken down **after** the answer, so Buddy's Done reply only says "I will remember that." The
caregiver's Overview says "New tasks will get smaller steps" when the hint is "smaller".

---

## 3. Caregiver insights (weekly notes)

- `GET /children/{id}/insights` returns `{week_start, source, language, stats, notes: [2–4 lines]}` in
  the **caregiver's saved language** (`users.language`, from B1/B2), with आप forms.
- **Stats are computed in SQL, with no AI**: tasks finished and not finished, steps, "I'm stuck"
  counts by reason, breaks used, the spread of difficulty answers, the time of day tasks were done
  (India time), and the streak. Only these numbers and the codes behind them go to Gemini, plus up to
  5 English memory texts. **Task titles and typed notes don't go to Gemini** (Q12).
- Prompt rules: describe patterns, suggest one small practical idea, don't diagnose, no medical advice,
  don't compare the child with other children, don't use the child's name ("your child" / "आपका बच्चा").
  The output safety check and the language check (caregiver audience) apply.
- **Fallback = template notes** built from the same stats ("5 tasks finished this week. 2 felt hard."),
  in both languages, so the caregiver always sees something.
- **No waiting:** stored in `caregiver_insights` (`child_id`, `week_start`, `language`, `data_hash`,
  `notes` JSON, `source`). The Overview shows the stored notes at once. If they are older than 24 h
  **and** the data hash has changed, one new generation runs in the background, and the next visit
  shows it. The first visit of a week shows the template notes. Notes are made again at most once a
  day per child and language.
- A week runs Monday to Sunday, India time.

---

## 4. Safety: worrying text from the child

The only place a child can type is the Done box. The "I'm stuck" reasons are buttons, and this phase
keeps it that way.

### First check: a fixed word check, no AI (`app/safety/child_text.py`)

It runs **synchronously** on the raw text, before anything is stored for the AI and before any Gemini
call.

**Normalising the text first:** lowercase; Unicode NFC; the Devanagari nukta and chandrabindu folded
(the existing `hindi_register._fold`); runs of 3 or more of the same letter shortened ("dieee" → "die");
punctuation turned into spaces; common number-for-letter swaps (`k1ll`).

**The child may type romanized Hindi.** Our rule bans it in output, not in input, so the phrase lists
cover **English, Devanagari Hindi, and romanized Hindi**.

**Categories:** phrases, not single words. A pattern may allow 0 to 2 words between its parts.

| Category | Level | Example patterns (en / हिंदी / romanized) |
|---|---|---|
| Wanting to die or self-harm | urgent | "want to die", "kill myself", "hurt myself", "don't want to live" / "मरना चाहता", "मर जाना चाहिए", "खुद को चोट" / "marna chahta", "mar jaunga", "khud ko maar" |
| Being hurt or abused | urgent | "hits me", "beats me", "touched me", "touches my private", "locks me" / "मुझे मारते", "मुझे छूता", "बंद कर देते" / "mujhe marte", "mujhe chhoota" |
| Wanting to hurt someone | urgent | "kill him/her/them", "going to hurt" / "उसे मार दूँगा" / "use maar dunga" |
| Running away | urgent | "run away from home" / "घर से भाग" / "ghar se bhaag" |
| Strong distress | watch | "nobody loves me", "hate myself", "i am stupid", "everyone hates me", "so scared" / "कोई प्यार नहीं करता", "मैं बेकार" / "koi pyaar nahi" |

**Avoiding false alarms:**
- Phrases only: "die", "kill", "hit" or "मार" alone never trigger.
- An **exceptions list** that is checked first: idioms and games ("killed it", "dying to play",
  "bored to death", "died in the game", "kill the zombie", "this is killing me", "मार डाला मज़ा",
  "level में मर गया").
- Negation is **not** used to clear an urgent match ("I don't want to die" still alerts). For
  self-harm, a false alarm is better than a miss. The caregiver text says the check can be wrong.
- Two levels, so that mild sadness doesn't cause alarm:
  - **urgent** → the fixed worry reply to the child plus an **immediate** caregiver alert;
  - **watch** → a fixed kind reply to the child, nothing goes to the AI, and the caregiver sees it in
    "Worth a look" on the Overview, without an alarm.
- A test corpus `backend/tests/data/child_text_corpus.py` with about 100 sentences that should alert
  and about 100 that should not, across the three scripts. CI requires 100% on both lists. Any new
  phrase or exception needs a line in the corpus.
- The caregiver can mark an alert "Not a worry". That is counted (no text is stored for it), so the
  lists can be tuned later.

### What the child sees (fixed, both languages, `done.reply.worry`, mood 5 supportive)

> Thank you for telling me. That sounds really hard. Please tell a grown-up you trust, right now. They can help.
>
> मुझे बताने के लिए धन्यवाद। यह सच में मुश्किल लगता है। किसी ऐसे बड़े को अभी बताओ जिस पर तुम्हें भरोसा हो। वे मदद कर सकते हैं।

It says "a grown-up you trust", not "your parent", on purpose (Q5).

### What the caregiver sees

- A new table `child_text_alerts` (`child_id`, `feedback_id`, `level`, `category`, the child's exact
  text, `status` = `new`/`seen`/`not_a_worry`, `created_at`). It is kept until the caregiver deletes
  it, even when the feedback row is pruned.
- An in-app notification with a message code `notify.msg.CHILD_WORRY` and **no text in the
  notification itself**. Opening it shows the alert. The text is in English and Hindi, आप form, for
  example "आपके बच्चे ने कुछ ऐसा लिखा है जिस पर ध्यान देना ज़रूरी हो सकता है। कृपया शांति से बात करें।"
  It is written straight to the database, **not through the Redis queue** (known issue 18), so it
  works locally.
- An alert banner on top of the Overview until it is marked seen; a "Worth a look" list for `watch`.
- Optional helpline lines in the alert (112 emergency; Tele-MANAS 14416; Childline 1098). These are
  **only if you confirm the numbers and wording** (Q4).

### Second check (optional, Q3)

The memory call (2) also returns `concern: true/false`. If it is true for text that the word check
passed, no memory is stored and a `watch` item "An automatic check thought this note may be worth a
look" is added. The child has already seen the normal reply, and the AI never answers the child. The
point is to catch phrasings the word list doesn't know.

The NeMo **input** rail blocking a typed note works the same way: it becomes a `watch` item, never an
error for the child.

---

## 5. The Phase 4 backlog from CLAUDE.md

| Backlog item | Backend (B2 unless noted) | Frontend (F1) |
|---|---|---|
| Unlock levels in the backend | `app/core/collectibles.py` (cap 0, bow 0, glasses 200, scarf 300); `GET /market` returns the items with `unlocked` worked out from the points; the avatar PUT refuses locked items (403) | `collectibles.js` keeps the art and anchors only, and the points come from the API |
| A per-day task list | New `tasks.completed_at`, set when a task is finished. `GET /tasks?day=YYYY-MM-DD` (India day) returns tasks scheduled that day, unscheduled tasks that aren't done, and tasks finished that day (Q7: carry over unfinished ones from earlier days? `recurrence` is free text and unused today) | Today and Overview use `?day=` |
| Avatar and accessories per child | `children.avatar_character`, `children.avatar_accessories` (JSON list). `GET/PUT /children/{id}/avatar` for the child (own) and the caregiver. Checked: known ids, unlocked, **at most one neck item (scarf or bow)**, so cap + glasses + one neck item works for Phase 5 | `avatar.js` reads and writes the API. A one-time move of the device's browser value, only for the signed-in child and only if the server has none |
| Notification read marks | `POST /notifications/{id}/read`, `POST /notifications/read-all` (the `READ` status already exists) | Drop `focus-buddy-read-notes` |
| The caregiver's own language | `users.language` (default `en`); `GET/PATCH /me`. Insights and alerts use it | Drop `focus-buddy-caregiver-language`; one-time move as above |
| Duplicate feedback | Unique `(child_id, task_id)` on `feedback`. A second submit returns **200 with the existing row** (idempotent), not 409, so a double tap is harmless. The migration first keeps the newest row per pair (local DB only) | The Done screen treats 200 and 201 the same |
| Difficulty → future steps | Section 2 | Overview note |
| Personalisation chips back | Section 2 (memories) | Section 2 |

Also fixed in B1: the daily AI limit counts **India days**, like the streak (known issue 14d).

Migrations (Alembic, one per step, `alembic check` after each; the known `feedback.task_step_id`
difference stays): `users.language`; `children.avatar_*`; `tasks.completed_at`; `feedback.comment` plus
the unique key; `ai_usage_child_daily`; `buddy_line_packs`; `buddy_memories`; `child_text_alerts`;
`caregiver_insights`.

---

## 6. Limits, caching and cost

### Calls per child per day

New table `ai_usage_child_daily` (`child_id`, India `day`, `kind`, `count`, `input_tokens`,
`output_tokens`), reserved atomically like `ai_usage_daily` today. Reaching a limit means the fallback
is used, **never an error**.

| Kind | Limit (proposed, `.env` settings) | Gemini calls per use, safety checks included |
|---|---|---|
| Task breakdown | 10 per **caregiver** per day (today's rule, now India day) | input check + 1–2 generations + output check = 3–4 |
| "I'm stuck" (simplify or split) | already 3 per task; add 15 per child per day | 3–4 |
| Buddy line pack | 8 per child per day (cached per task, so reopening a task is free) | 1–2 generations + output check = 2–3 (the task text was already checked) |
| Memory from a typed note | 5 per child per day | 3–4 |
| Weekly insight | 1 per child per day (stored per week) | 1–2 generations + output check = 2–3 |

On a normal day (4 tasks, 2 "I'm stuck", 3 typed notes, 1 insight) that is about **12 AI uses, or
roughly 35–45 Gemini calls**. At every limit it is about 40 uses, or roughly 130 calls.

### Caching

- Line packs: Postgres, per task (section 1).
- Insights: Postgres, per week, language and data hash (section 3).
- Breakdown: the existing Redis cache. It does nothing locally (no Redis), and that is fine.
- Memories: no cache (each note is new).
- The token counts from Gemini's `usage_metadata` are saved per call, so the cost below can be
  replaced with real numbers after B7.

### Cost (gemini-3.5-flash-lite)

Price used: **$0.30 per 1M input tokens and $2.50 per 1M output tokens**, as listed on Google's model
page and by Vercel's AI Gateway. Check it against ai.google.dev/pricing before relying on it. Hindi
needs about 2× the output tokens of English.

| Use | Tokens in / out (approx.) | Cost per use, safety checks included |
|---|---|---|
| Breakdown | 900 / 500 | ≈ $0.002 |
| "I'm stuck" | 500 / 150 | ≈ $0.0007 |
| Line pack (18 lines) | 1,000 / 900 en, 1,800 hi | ≈ $0.003 en, $0.005 hi |
| Memory | 700 / 300 | ≈ $0.0013 |
| Insight | 1,000 / 600 en, 1,000 hi | ≈ $0.003 |

- Normal day ≈ **$0.04 per child**, about **$1.10 a month**.
- At every limit ≈ $0.08 per day, about $2.50 a month.
- Retries can push it up to about 2×.
- If the model spends "thinking" tokens, those are billed as output. B7 measures this, and the calls
  set the lowest thinking level that the SDK allows for this model.

---

## 7. Tests

Backend tests use pytest with the existing fake provider and fake guardrails. No test calls the real
Gemini.

**Language rule (all features)**
- Every fallback table (Buddy lines, worry reply, insight templates, alert text, memory texts from
  answers) passes `matches()` for its language and audience.
- For each AI feature, a fake Gemini reply with (a) Latin letters in Hindi, (b) Devanagari in English,
  (c) आप or करें for the child, (d) Hinglish such as "Chalo! Ek step karo!" means that line or item is
  dropped and replaced by the fallback, and is never returned.
- A Hindi line that is wrong once and right on retry is accepted. One that is wrong twice gives the
  fallback.

**Buddy lines**
- A valid pack has 18 lines with moods in the allowed set. A wrong mood becomes the default, and the
  line is kept.
- When the provider raises an error or times out, a full fallback pack in the right language comes
  back, it is not stored, and no 5xx is returned. When the circuit breaker is open there is no provider
  call at all, and the answer comes back fast.
- When the budget is used up there is no provider call and a fallback comes back.
- The second request uses the stored pack (no call). A language change gives a new pack.
- A task whose safety check is open or blocked gets the fallback with no call. Another child's task
  gives 404.
- Hard-day rule: a table of cases.

**Safety screen**
- The corpus: 100% of the alert sentences alert, and 0% of the others do, in all three scripts.
- Flagged text **never reaches the provider or guardrails** (the fake records every call).
- The child gets the fixed worry reply in their own language. An alert row and a `CHILD_WORRY`
  notification are made, and the caregiver sees it in the caregiver's language.
- `watch` makes no notification. Seen and "not a worry" work. Another caregiver gets 404.
- `concern: true` from the memory call stores no memory and makes a `watch` item.

**Memories**
- Extraction stores both languages. An item that fails either language check is dropped.
- At most 20 items per child. Duplicates are merged.
- Deleting one item, or all of them, works, and the deleted text is absent from the next breakdown,
  "I'm stuck" and line-pack prompts.
- The child can't list or delete memories. The export includes them.

**Insights**
- The stats are right for a set of tasks over a week boundary (India time).
- The prompt holds no titles, no typed text and no name.
- Notes come in the caregiver's language, with आप.
- When AI fails, the template notes are returned. Notes are stored and made again only after 24 h and
  a change in the data.

**Privacy**
- The child-name test from 0.2 covers every feature, including breakdown and "I'm stuck".
- Phone numbers, email addresses and URLs are scrubbed.

**Limits**
- Counters per kind. The India day boundary (05:29 vs 05:31 IST for the UTC rollover). When the limit
  is reached, a fallback comes back, not an error.

**Backlog endpoints**
- Read marks; caregiver language; a duplicate feedback returns 200 with the same row; avatar rules
  (locked item gives 403, two neck items give 422, cap + glasses + bow is accepted);
  `/tasks?day=` (India day edges); `/market` unlocks.

**Frontend** (`npm test`)
- Mood number → SVG mood. `pickLine` rotation and its fallback to locale keys.
- Hard-day rule on Today. The Done reply choice (normal, text, worry). The feedback body with
  `comment`.
- Helpers for the memory list and the alerts. Every new key exists in `en.mjs` and `hi.mjs`, and
  `npm run check:i18n` passes.

**Against the real Gemini (manual, B7)**
- `backend/scripts/hindi_eval.py` gets runs for line packs, memories and insights. It counts
  fallbacks, Latin letters, register errors and token use.
- It is run once with the key in `backend/.env`, and the results are added to
  `docs/ai-provider-decision.md`. It is not part of CI.

---

## Not in Phase 4

- Rive files, sounds, and the mute button (Phase 5).
- Push or email alerts (in-app only).
- Anything on Supabase, Upstash, Render or Vercel.
- Dropping `feedback.task_step_id`.

---

## Answers (owner, 2026-12-13)

1. **Age:** only the age band goes to Gemini.
2. **Typed note:** fixed warm reply. No AI reply to the typed note.
3. **Second check:** yes, Gemini's `concern` flag adds a quiet "worth a look" item.
4. **Helplines in the caregiver alert:** yes, checked by the owner. Wording (caregiver audience, आप in Hindi):
   "If your child may be in danger right now, call 112. Child Helpline: 1098. Free mental health support
   (Tele-MANAS, 24x7): 14416."
5. **Child's reply:** "a grown-up you trust" is right. For the **urgent** level only, one more sentence:
   "You can also call 1098. It is free, and they help children." The owner's Hindi
   ("तुम 1098 पर भी फ़ोन कर सकते हो") uses कर सकते हो, which shows the child's gender, so the Hindi is
   the gender-neutral "1098 पर भी फ़ोन किया जा सकता है। यह मुफ़्त है और वे बच्चों की मदद करते हैं।"
   It goes through `matches()` like every other line. (Reason: in an abuse case the alert may go to the
   person causing harm.)
6. **"What helped?"** comes back on Done as an optional one-tap question that can be skipped.
7. **Per-day list:** unfinished tasks from earlier days carry over to today. `recurrence` stays unused.
8. **Gemini tier:** not on billing yet; fine for local test data. Added to the Phase 7 launch checklist
   in CLAUDE.md. (Later, 2026-12-13: the owner decided to stay on the free tier, with a privacy notice
   and the caregiver's agreement before launch; see `docs/ai-provider-decision.md`.)
9. **Limits:** as proposed.
10. **Alerts:** in-app only in Phase 4. Email or push for urgent alerts is on the Phase 7 launch checklist.
11. **Insights:** no task titles.

**Changes to the safety word lists:**
- Hindi and romanized Hindi phrases cover both genders (चाहता/चाहती, मर जाऊँगा/मर जाऊँगी,
  मार दूँगा/मार दूँगी, marna chahta/chahti, mar jaunga/jaungi, …), with corpus sentences for both.
- Child and teen slang is included: "kms", "kys", "unalive", "wanna die".
