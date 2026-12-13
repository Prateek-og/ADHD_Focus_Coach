# Buddus / ADHD Focus Coach

A focus coach for children with ADHD. A caregiver creates a child profile and
tasks. The child works through each task as small steps with a buddy avatar,
can say "I'm stuck" to get the current step simplified or split, earns points
and streaks, and gives short feedback after each task. AI breaks tasks into
micro-steps and adapts stuck steps.

## Non-negotiable rule: English and formal Hindi only

The shipped app supports **exactly two languages: English, and formal/standard
Hindi in Devanagari script.**

- **No Hinglish and no romanized Hindi anywhere.** That covers UI strings, AI
  prompts, AI responses shown to users, buddy messages, notifications and
  fallback text. "Chalo! Ek step karo!" is not allowed; write "चलो! एक कदम करो!"
  or an English string instead.
- Every user-facing AI call must state the target language, and Hindi outputs
  must be checked for Latin letters (reject and retry, never show).
- Fallback and template text needs both English and Hindi versions.
- All frontend text lives in `frontend/src/i18n/locales/en.mjs` and `hi.mjs` (reviewed
  formal Hindi). Components never contain text of their own: `npm run check:i18n`
  fails on hardcoded text or Latin letters in Hindi. Keep `TEMPORARY_EXCEPTIONS` empty.
- Hindi register: **तुम** for the child (gender-neutral, e.g. "फिर से स्वागत है", not "तुम लौट आए":
  the child's gender is not stored; the prompts ask for this, nothing checks it), **आप** for the caregiver. The AI follows the same rule (`app/ai/language.py`,
  audience "child" | "caregiver"); child-facing Hindi with आप or a polite verb form
  (करें, लिखिए; known verbs in `app/ai/hindi_register.py`) is rejected.
- Notifications store a message code + params (`app/services/notification_text.py`);
  the web app shows them from `notify.msg.*` in the reader's language.

## Tech stack

| Layer | Tech | Where |
|---|---|---|
| Web app | Next.js 16 (App Router), React 19, plain CSS in `src/app/globals.css` (Tailwind 4 is installed but not used), Clerk (`@clerk/nextjs`), Rive | `frontend/` (see `frontend/AGENTS.md`: Next 16 has breaking changes) |
| API | FastAPI, SQLAlchemy 2, Alembic, Pydantic v2 | `backend/app/` |
| DB | PostgreSQL (team: Supabase; local: see below). Postgres-only SQL is used (`INSERT … ON CONFLICT`), so **SQLite won't work** outside tests. | |
| Cache / queue | Redis + RQ (cache, idempotency, rate limits, notification queue) | `app/core/redis.py`, `app/workers/` |
| Auth | Clerk. Backend checks JWTs against Clerk JWKS. `User.role` is CAREGIVER or CHILD. Children get their own Clerk username/password account. | `app/core/security.py` |
| AI | Gemini only (owner's decision). `AIProvider` + registry (`app/ai/registry.py`) picked by `AI_PROVIDER`. NeMo Guardrails self-check rails use the same provider (set in code, not `config.yml`). On any AI/safety failure, fixed lines from `app/ai/fallbacks.py`. | `app/ai/`, `app/guardrails/` |
| Mobile | Expo / React Native shell (not wired to the API) | `mobile/` |

Frontend map (Phase 3, v2 design in `docs/design/v2/`): routes in `src/app/(app)/` behind `AppProvider`
(one data loader) and `AppGate` (role check). Child screens are in `src/components/{today,focus,done,me,market,lock}`,
the caregiver's Grown-up area (Overview `/`, Tasks, Settings) in `src/components/grownups`. The caregiver's OWN language
(`MyLanguage.js`, `users.language`) is changed only in Settings ("Your language" card), not in the sidebar or top bar; the
Overview card sets only the child's app language. One `Buddy` component
(`src/components/buddy/Buddy.js`, Rive since Phase 5a: see Phase 5 notes). Laptop layout (sidebar) at 1024 px and wider;
below that the mobile layout: on tablets (768 to 1023 px) the grown-ups' top bar has the sections as pills and the child has
bottom tabs; on phones (under 768 px) both have a slim top bar (logo, title, Lock: `.ctop` / `.ghead`) and the sections as a
bottom tab bar fixed to the window (`.ctabs` / `.gtabs`, iPhone safe areas via `viewportFit: 'cover'`). Focus, Done, Lock
and the privacy notice have no bars.
Phase 4 additions: Buddy's lines per task (`src/lib/buddyLines.js`; the API sends Rive mood numbers,
which `Buddy` uses as they are), the Done note box and "What helped?"
(`src/lib/doneScreen.js`), and on the Overview the urgent-note banner, "Worth a look" and "What your buddy
remembers" (`grownups/ChildNotes.js`) and "This week" (`grownups/WeeklyNotes.js`). The avatar store is
`src/lib/avatar.js` (saved per child on the API).

Request flow: browser → `NEXT_PUBLIC_API_URL` (FastAPI :8001) with a Clerk
Bearer token → Clerk JWKS verification → Postgres; Redis optional; AI calls go
through guardrails, then the provider. Both use the same `AI_PROVIDER` (Gemini).

## Run locally (Windows, PowerShell)

Prerequisites: Python **3.12** (`requirements_win.txt` is a 3.12 freeze and won't
install on 3.11), Node 20+.

```powershell
# Database: local Postgres 16 from the pgserver wheel (EnterpriseDB downloads were blocked here).
$pgbin = "$env:LOCALAPPDATA\focusbuddy-pg\venv\Lib\site-packages\pgserver\pginstall\bin"
& "$pgbin\pg_ctl.exe" -D "$env:LOCALAPPDATA\focusbuddy-pg\data" -l "$env:LOCALAPPDATA\focusbuddy-pg\postgres.log" -o "-p 5432 -c listen_addresses=127.0.0.1" start
# (run it in its own terminal or from Git Bash with "&", because pg_ctl can hold a PowerShell pipe open)

# Backend (terminal 1). Always start from backend/, because Settings reads ./.env
cd backend
py -3.12 -m venv .venv                       # first time only
.\.venv\Scripts\python.exe -m pip install -r requirements_win.txt   # first time only
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8001
# check: http://127.0.0.1:8001/  and  http://127.0.0.1:8001/docs

# Frontend (terminal 2)
cd frontend
npm install                                  # first time only
npm run dev                                  # http://localhost:3000

# Tests
cd backend; .\.venv\Scripts\python.exe -m pytest tests -q   # 706 passed
cd frontend; npm test; npm run check:i18n                    # 223 passed; language check
cd frontend; npm run test:e2e    # 40 browser tests (Playwright, about 20 minutes; screenshots in
                                 # e2e/screenshots/, not committed); needs both servers running. Run it from
                                 # PowerShell: from Git Bash the browser fails to start ("spawn UNKNOWN").
# Browser tests sign in with Clerk's testing support (@clerk/testing: Testing Token + sign-in ticket,
# development keys from .env.local only). e2e/phase4.spec.mjs makes its own tasks and afterwards removes
# them for good and restores the accounts via backend/scripts/e2e_state.py (refuses a non-local database);
# Hindi screens go through its check-text (Latin letters, तुम/आप). Re-run it after every phase.
# e2e/avatars.spec.mjs tests the Rive buddies on /dev/buddy (development only) and uses a throwaway child
# ("E2E throwaway …", its own Clerk account), removed for good afterwards with e2e_state.py remove-child, which
# refuses any child whose name does not start with "E2E throwaway". Never run remove-child on a real child.
# One-time: sh scripts/install-hooks.sh  -> the pre-commit hook runs scripts/verify.sh
# (backend + frontend tests, language check, lint) and blocks the commit on failure.
```

Don't run `npm run build` while `npm run dev` is running (they share `.next`); for a production build next to
it use another folder: `NEXT_DIST_DIR=.next-prod npm run build`, then `NEXT_DIST_DIR=.next-prod npx next start -p 3100`.

## Environment variables

`backend/.env` (gitignored; template `backend/.env.example`):

| Var | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | `postgresql+psycopg://…`. Local: `focusbuddy` role/db on 127.0.0.1:5432. **Never point local dev at the shared Supabase.** |
| `REDIS_URL` | yes (must parse) | `app/workers/queue.py` builds a client at import time, so an empty value crashes startup. Locally `redis://127.0.0.1:6379/0` with nothing listening: features fail open, notification scheduling logs a traceback. |
| `CLERK_SECRET_KEY` | yes | Dev instance `sk_test_…`. Used to create child accounts. |
| `CLERK_JWKS_URL` | yes | `https://<instance>.clerk.accounts.dev/.well-known/jwks.json`. App refuses to import without it. |
| `AI_PROVIDER` | no | `gemini` (default and only registered provider; `openai` = legacy alias). **Generation and the guardrails safety check both use it.** |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | yes / no | Model default `gemini-3.5-flash-lite` (since 2026-12-10). **At launch, the Render backend's environment must set the same model.** `OPENAI_API_KEY` is still read as a fallback key for old `.env` files. |
| `APP_ENV` | no | `development` (default locally) puts the real cause into AI/safety 503 errors and serves `/docs`; `production` (the Docker image's default) gives generic messages and no `/docs`, `/redoc`, `/openapi.json`. |
| `ALLOWED_HOSTS` | no | Production: the API's host name(s); other Host headers get 400. Empty: no check (a start-up warning in production). |
| `FRONTEND_URL` | no | Comma-separated CORS origins. Default `http://localhost:3000,http://127.0.0.1:3000`. |
| `AI_TIMEOUT_SECONDS` | no | Default 12, minimum 10 (Gemini's own). Longest wait for one AI call; then the fallback lines are used. |
| `SAFETY_RECHECK_SECONDS` | no | Default 60. How often open safety checks are tried again (thread in the API process); 0 = off. |
| `AI_BREAKDOWN_DAILY_LIMIT`, `AI_PROMPT_VERSION`, `AI_RESPONSE_CACHE_TTL_SECONDS` | no | |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | for push | Web push for urgent notes. Made by `scripts/make_vapid_keys.py` (writes them into `.env`; `--print` for a server). Keep one pair per deployment: new keys orphan every subscription. Without them push is off. |
| `VAPID_SUBJECT` | production, for push | `mailto:…` or an https URL. Development falls back to `https://localhost`; production has no fallback (push stays off). |
| `PG_SUPERUSER_PASSWORD` | local only | Password of the local `postgres` superuser (ignored by the app). |

`frontend/.env.local` (gitignored): `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`,
`CLERK_SECRET_KEY`, `NEXT_PUBLIC_API_URL=http://127.0.0.1:8001`. Optional, development only:
`NEXT_PUBLIC_DEMO_TIMER=1` speeds up the focus timer (off by default).

## Test accounts

Clerk **development** instance only (never production). Passwords are not written
down: reset a child's in the Grown-up area (Settings), the caregiver's in the Clerk dashboard.

| Username | Role | Notes |
|---|---|---|
| `test_caregiver` | Caregiver of both children | Reserved Clerk test email, so the new-device code is always `424242` |
| `test_child_en` | Child | App language: English |
| `test_child_hi` | Child | App language: Hindi |

## Decisions

- **AI provider: Gemini only** (decided 2026-12-09, see `docs/ai-provider-decision.md`).
  The owner is aware that Gemini's API terms forbid use in services "directed
  towards or … likely to be accessed by" under-18s. Ollama was removed from the
  project (not from the machine). Keep new providers behind `app/ai/registry.py`.
  Hindi quality test: `backend/scripts/hindi_eval.py`.
- **Caregiver lock:** see `docs/caregiver-lock-options.md`. Separate child and caregiver logins; the
  caregiver PIN switches the Clerk session on shared devices. **A PIN is required before child mode**
  (decided 2026-12-13): "Lock and exit" first asks for a 4-digit PIN, and `POST /children/{id}/sign-in-ticket`
  answers 409 without one. "Forgot PIN?" on the Lock screen signs the child out; after the password
  sign-in the Grown-up area asks for a new PIN (`markPinReset` in `src/lib/accountSwitch.js`, this tab only,
  15 minutes). **Switching back never shows the sign-in form** (fixed 2026-12-13): while a switch ticket waits or is
  used, `/login` shows only "Switching account…" (`hasPendingTicket`), never its page or Clerk's `<SignIn>` (which shared
  the sign-in attempt with the ticket), and sign-out goes straight to `/login` (`signOut({ redirectUrl })`; Clerk opened
  `/` first otherwise). `e2e/switch-back.spec.mjs` checks child → PIN → grown-ups, also after a reload in child mode.
  **The PIN is exactly 4 digits (0-9) everywhere** (decided 2026-12-13); the Lock screen
  ("Caregiver PIN") checks it by itself after the 4th digit and fits the window without scrolling. Hashes since
  then start with `scrypt4$`; an older `scrypt$` PIN may be longer and counts as "old" (`needs_new` in
  `GET /auth/caregiver-pin`): the next switch asks for a new one, and an old PIN that is 4 digits still unlocks
  and is re-hashed then.

## Working rules

- Branch per phase (`rebuild/phase-N-…`). Don't commit to `main` directly, and don't push or deploy unless asked.
- Don't touch the shared Supabase / Upstash data from local work.
- Don't invent credentials. Ask.
- Schema changes go through Alembic only. Run `alembic check` after model changes.

## Phase 4 (done on `rebuild/phase-4-ai-buddy`, 2026-12-13)

The Phase 3 backlog is on the API: unlock levels (`GET /children/{id}/market`), today's tasks
(`GET /tasks?day=today`), the avatar per child, notification read marks, the caregiver's language
(`PATCH /auth/me`), one feedback per task (a repeat returns the first, 200) and the difficulty answer
setting the step size of new tasks. Plus: Buddy's AI lines per task, the child's Done note with a fixed
word check and urgent/watch alerts for the caregiver, Buddy's memories (from typed notes and answers;
the caregiver can delete them) and weekly notes for the caregiver. Plan: `docs/phase-4-plan.md`.
Old browser keys (`focus-buddy-avatar`, `focus-buddy-read-notes`, `focus-buddy-caregiver-language`) are
moved to the API once and then removed.

## Phase 5 notes

### 5a: Rive avatars (done 2026-12-13)

- **Four buddies**, all free: Buddy, Momo, Tara, Golu (`character.*`; बडी, मोमो, तारा, गोलू). Files in
  `public/avatars/`: `<id>.riv` from the kit, `<id>.png` stills (480 x 560, transparent, placed where Rive draws
  the character) made from the idle tile of the kit's preview sheets (`<id>_preview.png`, kept but unused: they
  carry English labels). Ducky, Robo, Snek, Sobo, `BuddySvg.js` and `RiveCharacter.js` are gone; migration
  `a1b2c3d4e5f7` turns any other saved character into `buddy` (`collectibles.character_of` does the same on read).
- **Contract** of every file: artboard `Buddy` (240 x 280, Fit Contain), state machine `BuddySM`, view model
  `BuddyVM` (auto-bound): `mood` 0 to 7 (0 idle, 1 encouraging, 2 happy, 3 celebrate, 4 thinking,
  5 supportive, 6 calm, 7 wave), `isTalking`, triggers `celebrate` and `wave`, `hasCap`, `hasGlasses`,
  `hasScarf`, `hasBow`.
- **`Buddy` props:** `mood` (the number; `MOOD` in `src/lib/buddyMoods.js`), `character`, `accessories`,
  `saying` (a new line makes it talk for 1.5 s), `cue` (`celebrate` when a task is done, `wave` when Today
  opens), `still` (only the picture: logos, pickers). The still shows while the .riv loads and stays if Rive
  fails. Reduced motion: mood 0, no talking or cues, paused once drawn. Paused while the tab is hidden.
  `data-state`/`data-showing`/`data-mood`/`data-talking`/`data-wearing` on `.buddy-figure` are for tests.
- **Runtime:** `@rive-app/canvas` 2.54.0, served by the app: `scripts/copy-rive-wasm.mjs` (`predev`,
  `prebuild`) copies the wasm into `public/rive/` (gitignored); no CDN. `src/proxy.js` skips .riv/.wasm.
  The old "No `stateMachine` was specified" warning is gone (`stateMachine: 'BuddySM'`).
- **Accessory rule** (web app and API): cap and glasses together, one neck item; the scarf takes the bow tie
  off and the other way round (`toggleAccessory`, `cleanAccessories`; the API answers 422).
- `/dev/buddy` (development only, 404 in production): one `Buddy` with `window.buddyTest.set(props)`.
- **The kit's .riv files show Rive's black "RIVE" watermark for about 2 to 3.5 s each time they load**
  (a free-plan export). The app does not hide it. Known issue 23.

### 5b: sounds (done 2026-12-13)

- **Eight sounds** in `public/sounds/` (Kenney "Interface Sounds" and "Music Jingles", CC0; licences and
  `CREDITS.md` with the original file names there): `tap` (button tap), `step` (step done), `task-done`
  (a rising pizzicato jingle), `sparkle` (new points), `pop` (an accessory goes on), `chime` (break start and
  end), `ping` ("Still there?"), `ding` (grown-ups: a task saved). Mono 64 kbit/s mp3, about -27 dB, under 1 s
  each, about 29 KB in all; played
  at volume 0.7 by the app (never inside the Rive files).
- **Rules** in `src/lib/sounds.js` (`decide`, `createSoundEngine`): child accounts only; nothing before the
  child's first tap or key press (autoplay rules); while the focus timer runs (`running` from
  `useFocusSession`) only the child's own taps and the ping play, and a sparkle waits until it stops; a file that
  fails to load or play is skipped silently.
- **Wiring:** `SoundProvider` (in `(app)/layout.js`) plays a tap's `data-sound` (`"none"` for silence) or the soft
  tap for any other button or link; Focus plays task done, the ping and a break running out by itself
  (`focusSounds`); new points sparkle (`pointsSound`).
- **Mute:** `SoundToggle` on Today, Focus and Done. Saved per child: `children.sound_on` (migration
  `b2c3d4e5f6a8`, on by default), `GET/PUT /children/{id}/sound` (the child or their caregiver), also in
  `/auth/me` and `GET /children`. A failed save puts the button back and says so.
- **Caregivers (grown-up area):** the soft tap on every button and tab (sidebar, phone bottom tabs), `ding` when a
  task is saved or added (`TaskForm`), `pop` when a setting is saved (profile, PIN, own language, a child's language,
  alerts, the Sounds switch), `ping` when a new note or alert appears while the page is open (`GrownData` looks every
  30 s while the page is visible; ids seen in the tab, so never on the first load). `useGrownSound()` plays them.
  Settings → "Sounds" switch (`SoundsCard`): `users.sound_on`, **on by default**, saved per caregiver (migrations
  `e5f6a7b8c9d1` added it as an off-by-default `tap_sound`, `f6a7b8c9d0e2` renamed it and turned it on; neither was
  deployed), in `/auth/me`, saved with `PATCH /auth/me {sound_on}`. Switching on pops; off is silent. Same rules as the
  child: nothing before the first tap, so never on page load; a file that fails is skipped. The Lock screen keypad is in
  the child's session, so its taps follow that child's sound setting. `e2e/grown-sounds.spec.mjs`.

## Phase 6: launch must-haves (2026-12-13)

### 6.1 Privacy notice, consent, export and deletion

- `/privacy` (public, `src/app/privacy/page.js`, text in `privacy.*`, Hindi with आप) is a **draft to be reviewed**
  (says so in the code; contact details still missing). Its version is `NOTICE_VERSION` in `src/lib/privacy.js` and
  `app/core/privacy.py` (a test keeps them equal); a new version asks every caregiver again.
- Consent: `users.consent_at` / `consent_version` (migration `c3d4e5f6a7b9`); `POST /auth/consent {version}`;
  `/auth/me` → `consent` for caregivers. Sign-up shows Clerk's form only after the box is ticked (saved after
  onboarding); everyone else gets `ConsentDialog` (can't be closed) in the Grown-up area. **`POST /children` answers
  403 `consent_required` without it.** The e2e helper agrees once for `test_caregiver`.
- Settings → Your data (`DataCard`): `GET /auth/me/export` (JSON, no PIN hash or Clerk ids) and
  `DELETE /auth/me {confirm: true}` after a confirm step: every row of the caregiver and their children
  (`app/services/account_service.py`; a test fails if a new table refers to a family and is not covered) and
  their Clerk users. The e2e tests use throwaway caregivers made on the Clerk development instance.

### 6.2 Installable app (PWA)

- `src/app/manifest.js` (`/manifest.webmanifest`: "Buddus", standalone, cream theme `#FFF8EC`), icons in
  `public/icons/` (192, 512, maskable 512, apple-touch 180) made from the Buddy still. `layout.js` adds the iPhone
  Home Screen tags (`appleWebApp`, apple-touch-icon) and `themeColor`.
- `public/sw.js` (registered by `components/app/ServiceWorker.js`, served with no-cache): pages always from the
  network; when that fails, `/offline.html` ("You're offline", the saved language). It caches only that page and its
  icon: **never API responses or pages**. `public/offline.html` is generated from `offline.*` by
  `scripts/make-offline-page.mjs` (predev/prebuild; gitignored).
- `e2e/pwa.spec.mjs` runs Chrome's own install check (`Page.getInstallabilityErrors`, a non-incognito profile).
  Real phones need the https site: Android Chrome "Install app"; iPhone Safari Share → "Add to Home Screen".

### 6.3 Web push for URGENT notes only

- `push_subscriptions` (migration `d4e5f6a7b8c0`): endpoint + browser keys per caregiver device, nothing else.
  `GET /push/key`, `GET|POST|DELETE /push/subscriptions` (caregiver only). Endpoints must be a known push service
  (FCM, Mozilla, Windows, Apple; `push_service.endpoint_allowed`); development also allows http://127.0.0.1 or
  localhost for the e2e fake.
- `child_alerts.add_alert` (URGENT only) → `push_service.send_urgent_after_commit`: after the commit, a thread sends
  the fixed text `notification_text.URGENT_PUSH` in the caregiver's language ("Buddus: please open the app.
  There is an important note." / आप in Hindi), never the child's words or name. 404/410 removes the device at once,
  5 other failures in a row too. The in-app banner is unchanged.
- Settings → "Urgent alerts on this device" (`AlertsCard`, `src/lib/push.js`): turn on/off per device. iPhone/iPad
  Safari outside the Home Screen app gets the "add to Home Screen" line; blocked or unsupported browsers say so.
- `e2e/push.spec.mjs`: a fake push service on 127.0.0.1 and a fake PushManager (headless Chromium can't subscribe);
  the test decrypts what the API sent (RFC 8291) and checks the text.

### 6.4 Production readiness

Details, the secret-scan result, the env variables for Render and Vercel and the 19 migrations of the first
deploy: `docs/production.md`. In short: no secrets in the git history (gitleaks + a `git grep` pass; only the
public Clerk `pk_test_` key and placeholders). Dev-only pages are `page.dev.js` (only `next dev` knows the
extension), so `/dev/buddy` is not in production builds. The API has `create_app(settings)`: no docs routes outside
development, optional `ALLOWED_HOSTS`, CORS from `FRONTEND_URL` only, start-up warnings for risky production
settings (`settings.production_warnings()`). The Docker image defaults to `APP_ENV=production` and runs
`alembic upgrade head &&` before uvicorn.

### 6.5 Phone-size pass

`e2e/phone.spec.mjs`: at 320 x 568, 360 x 640, 375 x 667, 390 x 844 and 412 x 915, the child screens (Today, Focus,
Done, Me, Market, Lock; English and Hindi child) and the caregiver's (Overview, Tasks, Settings, the PIN form, the notice;
both languages, put back afterwards), with a screenshot of each (`phone-<size>-<screen>-<lang>.png`). On each: nothing
sticks out, scrolls or is cut off sideways; tap targets are at least 44 x 44 px (links in running text excepted); in
the frames a top bar no higher than 72 px and a fixed tab bar that the end of the page clears; at 320 px, very long
words added to headings and names wrap (`overflow-wrap: anywhere` on the body). A failure names the element. The Me
closet wraps into rows instead of scrolling sideways. On phones the notice link is in Settings → Your data.

## Phase 7 launch checklist

- Decision: Gemini stays on the free tier. Before launch, the privacy notice must tell caregivers that
  scrubbed AI text (no names, contact details or exact age) is sent to Google's Gemini free tier, which
  Google may use to improve its products and people may review, and caregivers must agree to it. Expect
  more fallback lines under load because of free-tier rate limits. (Decided 2026-12-13, replacing the
  billing item; see `docs/ai-provider-decision.md`.) Done in Phase 6 as a **draft**: have `/privacy` reviewed,
  add the contact details, then drop "draft" (and change `NOTICE_VERSION` if the meaning changes).
- Urgent child-text alerts by push: done in Phase 6. Render needs `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and
  `VAPID_SUBJECT`; try it once on a real Android phone and an iPhone (Home Screen app) on the https site.
- The Render backend sets the same `GEMINI_MODEL` as local (see Environment variables).
- Reminders need a real Redis (Upstash): known issue 18.
- Back up the Supabase database before the first deploy of this branch; the B2 migration deletes
  duplicate feedback rows on start.
- Re-export the four .riv files without Rive's watermark (needs a paid Rive plan): known issue 23.

## Known issues (found in Phase 0, 2026-12-08)

Auth / child mode
1. ~~"Child mode" used the caregiver's token~~ Fixed: switching signs in as the child's own
   account; the caregiver returns with the PIN (5 wrong tries lock it for 15 minutes).
2. ~~Child username/password never shown~~ Fixed: shown once on creation and after a reset.
3. ~~No way to add a child later~~ Fixed: "Add a child" in Grown-ups → Settings.
4. ~~Child treated as a caregiver after sign-in~~ Fixed.
5. ~~New-device check might lock a child out~~ Tested: a child signs in from a new browser without a code.

AI
6. ~~"I'm stuck" returns 503~~ Fixed: Gemini key configured; on any AI/safety failure
   the backend now returns fixed fallback lines instead of 503.
7. ~~Guardrails hard-wired to Gemini~~ Fixed: guardrails use the registry provider.
8. ~~`OPENAI_MODEL` ignored~~ Removed; `openai` is only a legacy alias for `gemini`.
9. ~~Task form saved hard-coded steps~~ Fixed: it calls `/tasks/{id}/breakdown`; fallback steps are labelled as generic.
10. ~~No prompt has language control~~ Fixed (Phase 2): language + register rule, Hindi
    fallbacks. Still no feedback-based buddy-comment prompt.

Data / UI
11. ~~Prototype seed data on the dashboard~~ Fixed (Phase 2).
12. ~~`GET /progress/summary` 404 for a caregiver with no child~~ Fixed: empty report
    (`has_child: false`) and an "Add a child" empty state.
13. ~~Silent "saved locally" fallbacks~~ Fixed: failures are shown and logged.
14. ~~Hinglish UI strings~~ Fixed: locale files + check.
14a. API times are UTC without a zone marker; the web app reads them with
    `src/lib/dates.js` `apiDate()`. Use it for every API date.
14b. Clerk's forms follow the app language (`clerk-hi.mjs`: Clerk's `hi-IN` plus our corrections).
    Only Clerk's own footer ("Secured by", "Development mode") and some icon labels stay English.
14c. ~~Avatar, read marks and the caregiver's language stored only in the browser~~ Fixed (Phase 4): saved on
    the API. Points and streak come from the backend; a finished task's reward points are included.
14d. ~~Streak days are UTC days~~ Fixed: days in Asia/Kolkata (`app/algorithms/streak.py`, `indiaDay`).
    The daily AI limit still counts UTC days (it resets at 05:30 in India).
14e. When Gemini is overloaded (503) the fixed fallback lines are used within `AI_TIMEOUT_SECONDS` per call.
    These don't count towards the daily AI limit. The old model (`gemini-3.1-flash-lite`) was overloaded
    most of the evening of 2026-12-10; the comparison is in `docs/ai-provider-decision.md`.
14f. Safety check of a task's text: `tasks.safety_status` (`SafetyStatus` in `app/models/task.py`). While
    Gemini is down the task stays visible with generic steps and no AI ("Safety check pending" for the
    caregiver); `app/services/safety_recheck.py` tries again by itself. A refused task is hidden from the
    child and the caregiver is notified in the app. **So an unsafe title is visible to the child until
    Gemini is back (owner's decision).** Tasks from before this are "unchecked" and visible.
14g. Breaks: `children.max_breaks` per task (default 3, Grown-ups → Settings), each 1 to 5 minutes.
14h. `GET /children` has no fixed order, so the child the Grown-up area opens first can change
    (the last one picked on the device is remembered).

Setup / repo
15. `requirements_win.txt` needs Python ≥ 3.12 (`docs/development.md` says so). `google-genai` was missing (now pinned).
16. The Alembic chain on a fresh DB lacked 10 model columns (fixed by migration `e1a2b3c4d5f6`).
    Legacy `feedback.task_step_id` is still in the DB but not the model, so `alembic check`
    reports it. Dropping it on Supabase needs a decision.
17. ~~README/RUNBOOK test counts stale~~ Fixed: the README is now only the name and a short description; the
    developer guide (run, test, build) is `docs/development.md`, and RUNBOOK.md is gone.
18. Redis isn't really optional: see `REDIS_URL` above. `app/workers/queue.py` passes a TLS option that plain
    `redis://` rejects, so reminders are never queued with a local Redis. **For launch:** reminders
    need a real Redis (Upstash); not planned for local work.
19. A stray `C:\Users\akans\package-lock.json` makes Next warn about the workspace root.
20. npm audit: 0 critical, 0 high, 7 moderate (minimatch / typescript-eslint, lint tools only).
21. `uvicorn --reload` sometimes misses changes on Windows: restart the backend if a change seems ignored.
22. Deploys: the GitHub repo is public and connected to Vercel, which has built a feature branch as
    well as `main`, so a push probably starts a Vercel build. The live site calls a backend on Render.
    The backend image runs `alembic upgrade head` on start, so a backend deploy migrates Supabase.
23. The four .riv files from the kit play Rive's black "RIVE" watermark for about 2 to 3.5 s on every load
    before the buddy shows (and before a `wave` cue can play). Not hidden by the app. Needs a re-export without
    the watermark before launch.
