# Buddus: developer guide

How to run, test and build Buddus locally (Windows, PowerShell). Project rules, design decisions and known
issues are in [CLAUDE.md](../CLAUDE.md); production settings in [production.md](production.md).

## What it is

| Layer | Tech | Where |
|---|---|---|
| Web app | Next.js 16 (App Router), React 19, plain CSS (`src/app/globals.css`), Clerk, Rive | `frontend/` |
| API | FastAPI, SQLAlchemy 2, Alembic, Pydantic v2 | `backend/app/` |
| Database | PostgreSQL only (the code uses `INSERT … ON CONFLICT`; SQLite is for the backend tests only) | |
| Cache / queue | Redis + RQ (cache, idempotency, rate limits, reminders) | `app/core/redis.py`, `app/workers/` |
| Auth | Clerk: caregivers sign up; each child gets a username/password account made by the API | `app/core/security.py` |
| AI | Gemini only, through `app/ai/registry.py`, with NeMo Guardrails; fixed fallback lines on any failure | `app/ai/`, `app/guardrails/` |
| Mobile | Expo / React Native shell, not wired to the API | `mobile/` |

Two languages only: English and formal Hindi (Devanagari). All web app text is in
`frontend/src/i18n/locales/en.mjs` and `hi.mjs`; `npm run check:i18n` fails on hard-coded text or Latin letters in Hindi.

## Prerequisites

- **Python 3.12** (`backend/requirements_win.txt` is a 3.12 freeze; `backend/requirements.txt` is the Docker/Linux list)
- **Node.js 20+** and npm
- **PostgreSQL 16** on 127.0.0.1:5432 (here: the `pgserver` wheel, see below)
- A **Clerk** development instance (publishable key, secret key) and a **Gemini API key**
- Redis is optional locally (see `REDIS_URL` below)

## First-time setup

### Database

Local Postgres 16 from the `pgserver` wheel, with a `focusbuddy` role and database. Start it in its own terminal
(or from Git Bash with `&`), because `pg_ctl` can hold a PowerShell pipe open:

```powershell
$pgbin = "$env:LOCALAPPDATA\focusbuddy-pg\venv\Lib\site-packages\pgserver\pginstall\bin"
& "$pgbin\pg_ctl.exe" -D "$env:LOCALAPPDATA\focusbuddy-pg\data" -l "$env:LOCALAPPDATA\focusbuddy-pg\postgres.log" -o "-p 5432 -c listen_addresses=127.0.0.1" start
```

Never point local development at a shared or production database.

### Backend

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements_win.txt
```

Create `backend/.env` (gitignored; template `backend/.env.example`):

```dotenv
DATABASE_URL=postgresql+psycopg://focusbuddy:<password>@127.0.0.1:5432/focusbuddy
REDIS_URL=redis://127.0.0.1:6379/0
CLERK_SECRET_KEY=sk_test_...
CLERK_JWKS_URL=https://<instance>.clerk.accounts.dev/.well-known/jwks.json
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-3.5-flash-lite
```

- `REDIS_URL` must parse even with nothing listening: features then fail open, and reminders are not queued.
- `APP_ENV` defaults to `development` locally: the real cause in AI/safety errors, and the API docs at `/docs`.
  In `production` (the Docker image's default) `/docs`, `/redoc` and `/openapi.json` are off and errors are generic.
- Web push needs `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`: `.\.venv\Scripts\python.exe scripts\make_vapid_keys.py`
  writes a pair into `.env`. Every variable is described in CLAUDE.md ("Environment variables").

`Settings` reads `.env` from the current folder, so always run the API from `backend/`. Then migrate:

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m alembic check
```

Schema changes go through Alembic only. `alembic check` reports one known difference: the legacy column
`feedback.task_step_id`, which is in the database but not in the models.

### Web app

```powershell
cd frontend
npm install
```

Create `frontend/.env.local` (gitignored):

```dotenv
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
NEXT_PUBLIC_API_URL=http://127.0.0.1:8001
```

Optional, development only: `NEXT_PUBLIC_DEMO_TIMER=1` speeds up the focus timer.

## Run

```powershell
# Terminal 1: API on :8001
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8001

# Terminal 2: web app on :3000
cd frontend
npm run dev
```

| What | Address |
|---|---|
| Web app | http://localhost:3000 |
| API health check | http://127.0.0.1:8001/ (answers `{"message": "Buddus API is running"}`) |
| API docs (development only) | http://127.0.0.1:8001/docs |
| One buddy to try out (development only) | http://localhost:3000/dev/buddy |

`uvicorn --reload` sometimes misses a change on Windows: restart the API if a change seems ignored.

### Buddies, sounds and the offline page

- Four Rive buddies: `buddy`, `momo`, `tara`, `golu` (`frontend/public/avatars/<id>.riv`, with a `<id>.png` still
  shown while loading). `npm run dev` and `npm run build` first copy the Rive runtime into `public/rive/`
  (`scripts/copy-rive-wasm.mjs`) and generate `public/offline.html` (`scripts/make-offline-page.mjs`); both are gitignored.
- Eight CC0 sounds in `frontend/public/sounds/` (credits in `CREDITS.md` there).

## Test

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest tests -q   # 706 passed (offline: AI, guardrails and Clerk are stubbed)

cd ..\frontend
npm test                # 223 passed
npm run check:i18n      # English and formal Hindi only
npm run lint            # no errors
npm run test:e2e        # 40 browser tests, about 15 to 20 minutes
```

Browser tests (Playwright):

- Need the API and `npm run dev` running, and the Clerk **development** keys in `frontend/.env.local`; they sign in
  with Clerk's testing tokens and sign-in tickets as `test_caregiver`, `test_child_en` and `test_child_hi`.
- Run them from PowerShell: from Git Bash the browser fails to start ("spawn UNKNOWN").
- Screenshots go to `frontend/e2e/screenshots/` (not committed).
- Tests that make tasks or throwaway accounts clean up with `backend/scripts/e2e_state.py`, which refuses a
  non-local database.

One-time: `sh scripts/install-hooks.sh` installs a pre-commit hook that runs `scripts/verify.sh` (backend and
frontend tests, the language check and lint) and blocks the commit on a failure.

## Build

`npm run build` and `npm run dev` share `.next`. Never build while dev is running; build into another folder:

```powershell
cd frontend
$env:NEXT_DIST_DIR=".next-prod"; npm run build
$env:NEXT_DIST_DIR=".next-prod"; npx next start -p 3100
```

Development-only pages are named `page.dev.js` and are left out of production builds.

The API's Docker image (`backend/Dockerfile`, Python 3.12, `requirements.txt`) sets `APP_ENV=production` and runs
`alembic upgrade head` before uvicorn on `$PORT` (default 8000):

```powershell
cd backend
docker build -t buddus-api .
docker run --rm -p 8000:8000 --env-file .env -e APP_ENV=development buddus-api
```

## Project layout

```
backend/
  app/api/            FastAPI routers (auth, children, tasks, feedback, notifications, alerts, buddy lines,
                      insights, market, memories, progress, push, telemetry)
  app/ai/             Gemini provider, prompts, language and Hindi register checks, fallback lines
  app/guardrails/     NeMo Guardrails safety checks
  app/services/       business logic (focus, AI, alerts, push, account export and deletion, …)
  alembic/versions/   migrations
  scripts/            e2e_state.py, make_vapid_keys.py, hindi_eval.py
  tests/              pytest (SQLite, no network)
frontend/
  src/app/            routes: (app)/ for the signed-in app, login, signup, privacy, manifest
  src/components/     today, focus, done, me, market, lock (child); grownups (caregiver); buddy, sound, ui
  src/lib/            API client and app logic (sounds, account switch, push, dates, …)
  src/i18n/locales/   en.mjs, hi.mjs, clerk-hi.mjs
  public/             avatars/, sounds/, icons/, sw.js
  tests/              unit tests (node --test)
  e2e/                Playwright tests
docs/                 decisions, design (v2), production notes
```

The `device` router in `backend/app/main.py` is disabled on purpose.
