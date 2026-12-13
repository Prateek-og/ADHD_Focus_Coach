"""
Helper for the browser tests in frontend/e2e/ (local database only).

  check-text   stdin: JSON [{"text": ..., "audience": "child"|"caregiver"}]; prints the lines
               that break the Hindi language rule (app/ai/language.py, app/ai/hindi_register.py):
               Latin or other scripts' letters; for a child आप or a polite verb form; for a
               caregiver तुम. Numbers and punctuation are fine.
  snapshot     --children 3,4 --out FILE: saves what the tests may change and the app can't
               put back itself: the children's feedback (the app keeps only the last 10 per
               child), alerts, memories (answer memories follow the feedback), weekly notes,
               learned context, the "not a worry" counts, and which notifications were read.
  cleanup      --snapshot FILE --tasks 1,2 --since ISO: removes the tests' own rows for good
               (their tasks, steps, feedback, alerts, memories, notifications, line packs, read
               marks made since the snapshot) and puts every saved row back exactly as it was.
  ai-left --child ID --kind K: read only, today's AI use of that kind and whether any is left
  account-rows --clerk-ids A,B --child ID: read only, how many rows of a deleted account are left
  remove-child --child ID: removes a throwaway test child for good, with its login user and
               every row that points at them. Only a child whose name starts with
               "E2E throwaway" (THROWAWAY_PREFIX), so never a real child.

The app deletes tasks only softly and keeps their points ("a child never loses points because
a caregiver tidied up"), so the tests' tasks are removed here instead. Refuses to run unless
DATABASE_URL points at this computer: never the shared Supabase.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # backend/, for "app"

LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}

# तुम, तुम्हारा/री/रे, तुम्हें, तुमको, तुमने, तुमसे, तू as whole words.
_TUM = re.compile(r"(?<![ऀ-ॿ])(?:तुम(?:्हारा|्हारी|्हारे|्हें|को|ने|से)?|तू)(?![ऀ-ॿ])")


def is_local(database_url: str) -> bool:
    try:
        host = urlparse(database_url.replace("+psycopg", "")).hostname
    except ValueError:
        return False
    return host in LOCAL_HOSTS


def hindi_problems(text: str, audience: str) -> list[str]:
    """The lines of `text` that break the Hindi rule for this reader, each with the reason."""
    from app.ai import language
    from app.ai.hindi_register import polite_verbs

    problems = []
    for line in (l.strip() for l in text.splitlines()):
        if not line:
            continue
        if language.LATIN.search(line):
            problems.append(f"Latin letters: {line}")
        elif language._foreign_letter(line, "hi"):
            problems.append(f"letters of another script: {line}")
        elif audience == "child" and (language._AAP.search(line) or polite_verbs(line)):
            problems.append(f"आप or a polite verb for the child: {line}")
        elif audience == "caregiver" and _TUM.search(line):
            problems.append(f"तुम for the caregiver: {line}")
    return problems


def _ids(value: str) -> list[int]:
    return [int(v) for v in value.split(",") if v.strip()]


def _engine():
    from app.core.config import settings
    from app.core.database import engine

    if not is_local(settings.DATABASE_URL):
        sys.exit("e2e_state.py: DATABASE_URL is not a local database; refusing.")
    return engine


THROWAWAY_PREFIX = "E2E throwaway"

# Rows of these tables are saved whole and put back by id (json_populate_record keeps every type).
RESTORED = ("feedback", "child_text_alerts", "buddy_memories", "caregiver_insights")


def snapshot(children: list[int], out: str) -> None:
    from sqlalchemy import text

    with _engine().connect() as c:
        rows = {
            table: [r[0] for r in c.execute(
                text(f"select row_to_json(t)::text from {table} t where child_id = any(:ids)"), {"ids": children})]
            for table in RESTORED
        }
        alarms = [dict(r._mapping) for r in c.execute(text("select pattern, count from safety_false_alarms"))]
        context = [
            {"child_id": r.child_id, "preferences": r.preferences}
            for r in c.execute(
                text("select child_id, preferences from child_ai_context where child_id = any(:ids)"), {"ids": children}
            )
        ]
        reads = [r[0] for r in c.execute(text("select id from notification_reads"))]
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"children": children, "false_alarms": alarms, "ai_context": context, "rows": rows, "read_ids": reads},
                  f, ensure_ascii=False, default=str)


def cleanup(snapshot_file: str, tasks: list[int], since: str) -> dict:
    from sqlalchemy import text

    with open(snapshot_file, encoding="utf-8") as f:
        snap = json.load(f)
    children = snap["children"]
    since_at = datetime.fromisoformat(since.replace("Z", "+00:00")).replace(tzinfo=None)  # the DB keeps UTC without a zone
    done = {}
    with _engine().begin() as c:
        own = [r[0] for r in c.execute(
            text("select id from tasks where id = any(:t) and child_id = any(:c)"), {"t": tasks, "c": children})]
        steps = [r[0] for r in c.execute(text("select id from task_steps where task_id = any(:t)"), {"t": own})]
        feedback = [r[0] for r in c.execute(text("select id from feedback where task_id = any(:t)"), {"t": own})]
        p = {"t": own, "s": steps, "f": feedback, "c": children, "since": since_at}
        new_rows = "(child_id = any(:c) and created_at >= :since)"
        notes = [r[0] for r in c.execute(text(
            f"select id from notifications where task_id = any(:t) or {new_rows}"), p)]
        p["n"] = notes
        for name, sql in [
            ("child_text_alerts", f"delete from child_text_alerts where feedback_id = any(:f) or {new_rows}"),
            ("buddy_memories", f"delete from buddy_memories where feedback_id = any(:f) or {new_rows}"),
            ("notification_reads", "delete from notification_reads where notification_id = any(:n)"),
            ("notifications", "delete from notifications where id = any(:n)"),
            ("telemetry_events", "delete from telemetry_events where task_id = any(:t) or task_step_id = any(:s)"),
            ("buddy_line_packs", "delete from buddy_line_packs where task_id = any(:t)"),
            ("feedback", "delete from feedback where id = any(:f)"),
            ("task_steps", "delete from task_steps where id = any(:s)"),
            ("tasks", "delete from tasks where id = any(:t)"),
        ]:
            done[name] = c.execute(text(sql), p).rowcount
        # Every saved row back as it was: feedback the window pruned, alerts and memories the
        # tests changed or the answers replaced, and the weekly notes.
        restored = 0
        for table in RESTORED:
            if table == "caregiver_insights":
                c.execute(text("delete from caregiver_insights where child_id = any(:c)"), p)
            for row in snap.get("rows", {}).get(table, []):
                rid = json.loads(row)["id"]
                if table != "feedback":
                    c.execute(text(f"delete from {table} where id = :id"), {"id": rid})
                elif c.execute(text("select 1 from feedback where id = :id"), {"id": rid}).first():
                    continue  # still there, unchanged
                c.execute(text(f"insert into {table} select * from json_populate_record(null::{table}, cast(:j as json))"),
                          {"j": row})
                restored += 1
        done["rows_restored"] = restored
        # Read marks made during the tests ("Mark all read" marks everything the caregiver sees).
        if "read_ids" in snap:
            done["new_read_marks"] = c.execute(
                text("delete from notification_reads where not (id = any(:keep))"), {"keep": snap["read_ids"]}).rowcount
        # Put back what the app can't: the "not a worry" counts and the children's learned context.
        c.execute(text("delete from safety_false_alarms"))
        for row in snap["false_alarms"]:
            c.execute(text("insert into safety_false_alarms (pattern, count) values (:pattern, :count)"), row)
        c.execute(text("delete from child_ai_context where child_id = any(:c)"), p)
        for row in snap["ai_context"]:
            c.execute(text(
                "insert into child_ai_context (child_id, preferences, updated_at) values (:child_id, :preferences, now())"),
                row)
    return done


def is_throwaway(name: str | None) -> bool:
    return (name or "").startswith(THROWAWAY_PREFIX)


def remove_child(child_id: int) -> dict:
    """Removes a throwaway test child, its login user and everything pointing at them."""
    from sqlalchemy import text

    with _engine().begin() as c:
        row = c.execute(text("select name, user_id from children where id = :id"), {"id": child_id}).first()
        if row is None:
            return {"removed": False}
        if not is_throwaway(row.name):
            raise SystemExit(f"Refusing to remove child {child_id}: not a throwaway test child.")
        p = {"c": child_id, "u": row.user_id}
        clerk = c.execute(text("select clerk_user_id from users where id = :u"), p).scalar()
        p["t"] = [r[0] for r in c.execute(text("select id from tasks where child_id = :c"), p)]
        p["n"] = [r[0] for r in c.execute(
            text("select id from notifications where child_id = :c or user_id = :u or task_id = any(:t)"), p)]
        done = {}
        for name, sql in [
            ("notification_reads", "delete from notification_reads where notification_id = any(:n) or user_id = :u"),
            ("notifications", "delete from notifications where id = any(:n)"),
            ("telemetry_events", "delete from telemetry_events where child_id = :c or user_id = :u or task_id = any(:t)"),
            ("buddy_line_packs", "delete from buddy_line_packs where task_id = any(:t)"),
            ("child_text_alerts", "delete from child_text_alerts where child_id = :c"),
            ("buddy_memories", "delete from buddy_memories where child_id = :c"),
            ("feedback", "delete from feedback where child_id = :c or task_id = any(:t)"),
            ("task_steps", "delete from task_steps where task_id = any(:t)"),
            ("tasks", "delete from tasks where id = any(:t)"),
            ("progress_snapshots", "delete from progress_snapshots where child_id = :c"),
            ("ai_usage_child_daily", "delete from ai_usage_child_daily where child_id = :c"),
            ("child_ai_context", "delete from child_ai_context where child_id = :c"),
            ("caregiver_insights", "delete from caregiver_insights where child_id = :c"),
            ("children", "delete from children where id = :c"),
            ("devices", "delete from devices where user_id = :u"),
            ("users", "delete from users where id = :u"),
        ]:
            done[name] = c.execute(text(sql), p).rowcount
    return {"removed": True, "clerk_user_id": clerk, **done}


def account_rows(clerk_ids: list[str], child_id: int) -> dict:
    """Read only: how many rows are left of an account (after "Delete my account")."""
    from sqlalchemy import text

    with _engine().connect() as c:
        one = lambda sql, **p: c.execute(text(sql), p).scalar()  # noqa: E731
        return {
            "users": one("select count(*) from users where clerk_user_id = any(:ids)", ids=clerk_ids),
            "children": one("select count(*) from children where id = :c", c=child_id),
            "tasks": one("select count(*) from tasks where child_id = :c", c=child_id),
            "feedback": one("select count(*) from feedback where child_id = :c", c=child_id),
            "notifications": one("select count(*) from notifications where child_id = :c", c=child_id),
        }


def ai_left(child_id: int, kind: str) -> dict:
    """Read only: whether the child has AI calls of this kind left today (app/services/ai_budget.py)."""
    from sqlalchemy.orm import Session

    from app.services import ai_budget

    with Session(_engine()) as db:
        return {"used": ai_budget.used_today(db, child_id, kind), "limit": ai_budget.daily_limit(kind),
                "left": ai_budget.has_left(db, child_id, kind)}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("check-text")
    s = sub.add_parser("snapshot")
    s.add_argument("--children", required=True)
    s.add_argument("--out", required=True)
    c = sub.add_parser("cleanup")
    c.add_argument("--snapshot", required=True)
    c.add_argument("--tasks", default="")
    c.add_argument("--since", required=True)
    r = sub.add_parser("remove-child")
    r.add_argument("--child", required=True, type=int)
    b = sub.add_parser("ai-left")
    b.add_argument("--child", required=True, type=int)
    b.add_argument("--kind", required=True)
    a = sub.add_parser("account-rows")
    a.add_argument("--clerk-ids", required=True)
    a.add_argument("--child", required=True, type=int)
    args = ap.parse_args(argv)

    if args.cmd == "check-text":
        items = json.loads(sys.stdin.buffer.read().decode("utf-8"))
        out = [{"problems": hindi_problems(i["text"], i.get("audience", "child"))} for i in items]
        sys.stdout.buffer.write(json.dumps(out, ensure_ascii=False).encode("utf-8"))
    elif args.cmd == "snapshot":
        snapshot(_ids(args.children), args.out)
    elif args.cmd == "ai-left":
        print(json.dumps(ai_left(args.child, args.kind)))
    elif args.cmd == "account-rows":
        print(json.dumps(account_rows([v for v in args.clerk_ids.split(",") if v], args.child)))
    elif args.cmd == "remove-child":
        print(json.dumps(remove_child(args.child)))
    else:
        print(json.dumps(cleanup(args.snapshot, _ids(args.tasks), args.since)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
