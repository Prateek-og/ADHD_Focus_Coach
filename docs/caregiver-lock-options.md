# Caregiver lock: options (Phase 0 draft — not implemented)

Status: proposal for Phase 2. Nothing here is built yet.

## The problem

A child uses the app on a device the caregiver also uses (often the caregiver's
own phone). The child must not be able to reach caregiver screens (add/edit
tasks, child profile, progress reports, export, delete).

## What the code does today

**Backend (`backend/app/core/security.py`, `models/user.py`, `models/child.py`,
`api/child_routes.py`) — already built for separate accounts:**

- `User` has one fixed `role`: `CAREGIVER` or `CHILD`, keyed by `clerk_user_id`.
- `POST /children` creates a **second Clerk user** for the child
  (username + password, `public_metadata.app_role = CHILD`) and links it via
  `Child.user_id`. A child profile is therefore a real, separate login.
- Endpoints are split by role: `require_caregiver` guards task CRUD, child
  CRUD, export, feedback viewing; `require_child_role` / `verify_task_child_only`
  guard the focus flow (`/tasks/{id}/start`, `/steps/{id}/complete`, `/stuck`,
  `/break`, `/resume`, `/lets-go`).
- `/auth/onboard` refuses to change a user's role once set (409).

**Frontend (`frontend/src/app/page.js`) — behaves like a shared login:**

- "Switch to Child / Switch to Caregiver" is a UI toggle (`S.role`, persisted
  in `localStorage`). There is no gate on switching back.
- It keeps sending the **caregiver's** Clerk token in child mode, so the
  child-only focus endpoints return `403 Child access required`.
  The frontend and backend currently disagree about which model they use.

**Verified locally on 2026-12-08:**

- Caregiver in "child mode": `POST /tasks/{id}/start` and `GET /focus-state`
  return `403 Child access required`. The UI falls back to "Working locally for
  this session" and step completion is never sent to the backend.
- Signed in as the **child's own Clerk account**: start → 200, step complete
  → 200, "Focus session synced". So the separate-account path already works
  end to end on the backend.
- But the child can't actually sign in today: the Family Profile form
  (`showOnboardingModal` in `page.js`) creates the child's Clerk username and
  password **randomly and never shows them** to the caregiver. To test, I set a
  known password through the Clerk Backend API.
- Child Clerk accounts have **no email address**. If Clerk's "new device"
  verification is triggered for a child sign-in, there's nowhere to send the
  code. It wasn't triggered in my test, but check the Clerk instance setting before Phase 2.

## Option A — One shared login + caregiver PIN gate

The caregiver signs in once. The device sits in child mode; entering caregiver
screens requires a 4–6 digit PIN.

| | |
|---|---|
| Child UX | Best: no passwords for the child; the device "just works". |
| Caregiver UX | Good: one account; PIN to unlock. |
| Security | PIN gate is client-side unless enforced server-side. A determined child with dev tools or the raw token can call caregiver APIs, because the token *is* the caregiver's. Needs a server-side "caregiver unlock" (PIN → short-lived elevated token/claim) to be meaningful. |
| Backend work | **Large.** Every child-only endpoint must accept a caregiver token acting on behalf of a child (`child_id` in the request), or roles must become per-session instead of per-user. Need: PIN hash storage + rate-limited verify endpoint + short-lived "caregiver mode" claim checked by `require_caregiver`. The current `POST /children` Clerk-account creation becomes unnecessary. |
| Multiple children | Need a child picker in child mode. |
| Data/audit | Can't tell child actions from caregiver actions by identity alone. |

## Option B — Separate child and caregiver logins

The child signs in with the username/password the caregiver set when creating
the profile. Caregiver signs in with their own account.

| | |
|---|---|
| Child UX | Worse: a child (age ~6–12, ADHD) must sign in. Mitigate with a long-lived session on the child's device and a caregiver-assisted first login. |
| Caregiver UX | Must sign out (or use another device) to reach caregiver screens; switching on a shared phone is clunky. |
| Security | Strong and server-enforced: the child's token can never call caregiver endpoints. Already enforced today. |
| Backend work | **Small — already supported.** Roles, account creation, and endpoint guards exist. Remaining: password reset by caregiver, Clerk username sign-in config, maybe a "switch account" helper. |
| Frontend work | Remove/replace the role toggle; route by `GET /auth/me` role; add a clean sign-out/sign-in switch. |
| Multiple children | Natural: one login per child. |

## Which one the backend supports more easily

**Option B.** The data model (`User.role`, `Child.user_id` unique FK), the
Clerk child-account creation, and every authorization guard are written for
separate accounts. Option A would require reworking the role model and most
guards in `security.py`.

## Recommendation

**Option B as the security base, with an Option-A-style convenience layer
on top, decided in Phase 2:**

1. Phase 2 core: separate logins (already server-enforced). Fix the frontend to
   use the child's real session in child mode and drop the unlocked toggle.
2. Optional convenience for shared devices: a caregiver PIN that, on the child's
   device, *switches the Clerk session* to the caregiver account (Clerk supports
   multiple sessions per browser) rather than unlocking caregiver screens with
   the child's token. The PIN is then UX, not the security boundary.

If shared single-device use turns out to be the dominant case and the child
login is a blocker in user testing, revisit Option A — but budget it as a
backend auth rework, not a UI feature.

Open questions for you:
- Is the typical setup one shared phone or a separate child device?
- Is a child username/password acceptable, or do you want PIN/picture sign-in
  for the child (would need Clerk custom flow or a backend-issued child token)?
