# Production readiness (Phase 6, 2026-12-13)

Checked on branch `rebuild/phase-4-ai-buddy` against `main` (`77a56a3`). Nothing was deployed and the
shared Supabase / Upstash were not touched.

## Secret scan of the whole git history

gitleaks 8.30.1 (`gitleaks git . --log-opts=--all --redact`), all 150 commits on every branch (142 with changes), plus a second
pass with `git grep` over every revision for Clerk secret keys (`sk_test_`/`sk_live_`), Google/Gemini keys
(`AIza…`), database or Redis URLs with a password, private keys, Svix secrets and JWTs.

| Finding | Where | Verdict |
|---|---|---|
| 4 × `generic-api-key` | `data-clerk-publishable-key="pk_test_…"` in `clerk_test/index.html` (3 commits) and `clerk_test/index_task_crud.html` | Clerk **publishable** key of the development instance: public by design (it is in every page the app serves). Not a secret. |
| 2 × `generic-api-key` | `OLD_KEY = 'focus-buddy-proto-v2'` (`frontend/src/lib/avatar.js`), `KEY='focus-buddy-proto-v2…'` (`frontend/src/app/page.js`) | A localStorage key name. Not a secret. |
| `postgresql+psycopg://user:pas…@host` | `README.md` | The placeholder `user:password@host`. Not a secret. |

No secret keys, API keys, passwords or private keys anywhere in the history. The only env file ever
committed is `backend/.env.example` (no values). History was not rewritten.

## Development-only parts in production

- `/dev/buddy` is `src/app/dev/buddy/page.dev.js`: `next.config.mjs` adds the `dev.js` page extension only
  for `next dev`, so a production build does not contain the page (checked: not in the build's route list,
  404 on `next start`, and `window.buddyTest` is in no production file).
- `NEXT_PUBLIC_DEMO_TIMER` and the development error details are ignored when `NODE_ENV` is production.
- Backend: `/docs`, `/redoc`, `/openapi.json` exist only when `APP_ENV` is development. The Docker image sets
  `APP_ENV=production` unless Render overrides it. Error details stay generic outside development.
- The local push fake (http://127.0.0.1) is refused outside development.
- `backend/scripts/` (e2e and key tools) is not copied into the image (`COPY` only `app/`, `alembic/`,
  `alembic.ini`, `requirements.txt`).
- Next's `X-Powered-By` header is off.

## CORS, debug, hosts

- CORS: only the origins in `FRONTEND_URL` (credentials allowed, so `*` would not work anyway). In production
  set it to the Vercel https origin(s) only; the API logs a warning at start-up for `*`, localhost or http.
- Debug: FastAPI runs with `debug=False`; uvicorn runs without `--reload`.
- Hosts: `ALLOWED_HOSTS` (new, optional) refuses other Host headers with 400. The API uses Bearer tokens, not
  cookies, so a wrong Host header has little effect; set it to the Render host name once Render's health check
  is confirmed to send that Host (or leave it empty: the API then logs a warning at start-up).

## Environment variables

### Render (backend)

| Name | Required | New in this branch |
|---|---|---|
| `DATABASE_URL` | yes | |
| `REDIS_URL` | yes | |
| `CLERK_SECRET_KEY` | yes | |
| `CLERK_JWKS_URL` | yes | |
| `FRONTEND_URL` | yes (the Vercel https origin) | |
| `GEMINI_API_KEY` | yes | new (`OPENAI_API_KEY` is still read as a fallback) |
| `GEMINI_MODEL` | yes in practice (same as local: `gemini-3.5-flash-lite`) | new |
| `APP_ENV` | no (`production`, the image's default) | new |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | for push | new |
| `ALLOWED_HOSTS` | no | new |
| `AI_PROVIDER` | no (`gemini`) | |
| `AI_TIMEOUT_SECONDS`, `SAFETY_RECHECK_SECONDS` | no | new |
| `AI_STUCK_DAILY_LIMIT`, `AI_BUDDY_LINES_DAILY_LIMIT`, `AI_MEMORY_DAILY_LIMIT`, `AI_INSIGHT_DAILY_LIMIT` | no | new |
| `AI_BREAKDOWN_DAILY_LIMIT`, `AI_RESPONSE_CACHE_TTL_SECONDS`, `AI_PROMPT_VERSION` | no | |
| `OPENAI_API_KEY` | no (legacy fallback for the Gemini key) | |

No longer read (on `main` only): `OPENAI_MODEL`, `OLLAMA_MODEL`; they can be removed from Render.
`PORT` is set by Render and used by the image's start command.

### Vercel (frontend)

| Name | Required | New in this branch |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | yes (the Render https URL) | |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | yes | |
| `CLERK_SECRET_KEY` | yes (used by Clerk's middleware) | |

Development only, never on Vercel: `NEXT_PUBLIC_DEMO_TIMER`, `NEXT_DIST_DIR` (both new). The live site needs
Clerk **production** keys (`pk_live_` / `sk_live_`) and the backend's matching `CLERK_JWKS_URL`.

## Migrations at the first deploy

The image's start command is `alembic upgrade head && uvicorn app.main:app …`: Render runs every pending
migration **before** the API starts, and if one fails the API does not start. `main` ends at
`c4f5a6b7d8e9`; assuming Supabase is there (not checked: no access from local work), these 19 run in order:

| # | Revision | What | Changes existing data |
|---|---|---|---|
| 1 | `e1a2b3c4d5f6` | columns the models use but the chain never created | |
| 2 | `f2b3c4d5e6a7` | caregiver PIN columns | |
| 3 | `a3c4d5e6f7b8` | `tasks.steps_source` | |
| 4 | `b7d8e9f0a1c2` | `children.language` | |
| 5 | `c8e9f0a1b2d3` | notification message codes | fills codes for existing notifications |
| 6 | `d9f0a1b2c3e4` | breaks per task | sets `breaks_used` for tasks with a break |
| 7 | `e0a1b2c3d4f5` | `tasks.safety_status` | |
| 8 | `f4a1c2d3e5b6` | per-child AI budget, caregiver language | |
| 9 | `a5b2c3d4e6f7` | avatar per child, read marks, completion time, one feedback per task | fills `completed_at`; **deletes duplicate feedback rows** |
| 10 | `b6c3d4e5f7a8` | Buddy line packs | |
| 11 | `c7d4e5f6a8b9` | child's note, child-text alerts | |
| 12 | `d8e5f6a7b9c0` | Buddy's memories | |
| 13 | `e9f6a7b8c0d1` | caregiver weekly notes | |
| 14 | `a1b2c3d4e5f7` | retire the old characters | rewrites other saved characters to `buddy` |
| 15 | `b2c3d4e5f6a8` | `children.sound_on` | |
| 16 | `c3d4e5f6a7b9` | consent time and notice version | |
| 17 | `d4e5f6a7b8c0` | `push_subscriptions` | |
| 18 | `e5f6a7b8c9d1` | `users.tap_sound` (caregiver's button sound, off) | |
| 19 | `f6a7b8c9d0e2` | renames it to `users.sound_on`, on by default | sets `sound_on` on for every user |

Back up Supabase first (Phase 7 checklist). After the deploy every existing caregiver must agree to the
privacy notice once before adding a child.
