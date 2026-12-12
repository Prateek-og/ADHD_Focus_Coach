"""
AIService: handles task breakdown, step refinement, and step decomposition using the AIProvider abstraction.
Supports idempotency, child-scoped response caching, and PostgreSQL-backed AI quotas.
"""

import logging
import hashlib
import json
import time
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session
from fastapi import HTTPException, status
from app.guardrails.guardrails_service import GuardrailsService
from app.core.config import settings
from app.core.redis import (get_idempotent_result, store_idempotent_result, get_ai_response_cache, store_ai_response_cache)
from app.models.task import SafetyStatus, Task
from app.models.ai_usage_daily import AIUsageDaily
from app.models.task_step import TaskStep, TaskStepStatus
from app.models.child import Child
from app.ai import buddy_lines, circuit, fallbacks, insights, memories, privacy
from app.ai.language import (
    check_language,
    LanguageRuleError,
    language_instruction,
    RULE_VERSION as LANGUAGE_RULE_VERSION,
    matches as language_matches,
    normalize as normalize_language,
)
from app.ai.provider import AIProvider
from app.ai.registry import create_provider
from app.ai.prompts import (
    BREAKDOWN_SYSTEM_PROMPT,
    BREAKDOWN_USER_PROMPT,
    REFINE_SYSTEM_PROMPT,
    REFINE_USER_PROMPT,
    DECOMPOSE_SYSTEM_PROMPT,
    DECOMPOSE_USER_PROMPT,
)
from app.ai.validators import (
    validate_breakdown_output,
    validate_adapted_step_output,
    validate_decomposed_steps_output,
)
from app.schemas.ai import AITaskBreakdown, AITaskStep
from app.services import ai_budget
from app.services.ai_budget import Meter, india_today
from app.services import memory_store

logger = logging.getLogger(__name__)


def child_language(child: Child | None) -> str:
    """The language the child's AI text must be in ("en" or "hi")."""
    return normalize_language(child.language if child else None)


def task_safety_text(title: str, description: str | None, preferences: str = "") -> str:
    """The text of a task as the input safety check sees it."""
    return (
        f"Task title: {title}\n"
        f"Task description: {description or ''}\n"
        f"Child preferences: {preferences}"
    )


def get_ai_provider() -> AIProvider:
    """Instantiate the configured AI provider (see app/ai/registry.py)."""
    return create_provider(settings)


def child_names(child: Child | None) -> list[str]:
    """The words privacy.scrub() removes from everything sent to Gemini."""
    return privacy.name_words(child.name if child else None)


class AIUnavailable(Exception):
    """The provider call itself failed (outage, timeout): counts for the circuit breaker."""


class AIService:
    @staticmethod
    def _child_context(db: Session, task: Task) -> tuple[Child | None, str, list[str], str, str]:
        """
        (child, age band, name words, what Buddy remembers, language) for a
        task's prompts. "Remembers" is up to 5 English memory items
        (app/services/memory_store.py), in place of the old preference sentences.
        """
        child = db.execute(select(Child).where(Child.id == task.child_id)).scalar_one_or_none()
        return (
            child,
            privacy.age_band(child.age if child else None),
            child_names(child),
            memory_store.prompt_text(db, task.child_id),
            child_language(child),
        )

    @staticmethod
    def _stuck_ai_allowed(db: Session, task: Task, step: TaskStep, reason: str,
                          names: list[str]) -> bool:
        """
        "I'm stuck" may use AI: the task's own safety check is done, the child
        has stuck uses left today, and the step text passes the input check.
        """
        return (
            task.safety_status not in SafetyStatus.OPEN
            and ai_budget.has_left(db, task.child_id, ai_budget.STUCK)
            and AIService._input_checked(
                f"Current step: {step.description}\nReason: {reason}", names
            )
        )

    @staticmethod
    def _input_checked(text: str, names: list[str] | tuple[str, ...] = ()) -> bool:
        """
        Run the input safety check on the scrubbed text. Blocked input still
        raises 400. Returns False when the check itself is unavailable (or the
        circuit breaker is open): the caller then skips the AI call and uses
        the fixed fallback lines.
        """
        if not circuit.allow():
            logger.warning("Gemini circuit open: input safety check skipped, using fallback.")
            return False
        try:
            GuardrailsService.check_input(privacy.scrub(text, names))
            return True
        except HTTPException as exc:
            if exc.status_code == status.HTTP_400_BAD_REQUEST:
                raise
            circuit.record_failure()
            logger.error("Input safety check unavailable, using fallback: %s", exc.detail)
            return False

    @staticmethod
    def _output_checked(text: str) -> bool:
        """Output safety check. False when it refuses the text or is unavailable."""
        if not circuit.allow():
            return False
        try:
            GuardrailsService.check_output(text)
            return True
        except HTTPException as exc:
            if exc.status_code == status.HTTP_503_SERVICE_UNAVAILABLE:
                circuit.record_failure()
            logger.error("AI output not shown (%s); using fallback.", exc.detail)
            return False

    @staticmethod
    def _ask(system_prompt: str, user_prompt: str, meter: Meter | None) -> dict:
        """One provider call. Provider failures become AIUnavailable."""
        provider = get_ai_provider()
        try:
            raw = provider.generate_json(system_prompt, user_prompt)
        except Exception as exc:
            circuit.record_failure()
            raise AIUnavailable(str(exc)) from exc
        if meter is not None:
            meter.add(getattr(provider, "last_usage", None))
        return raw

    @staticmethod
    def _task_checked(db: Session, task: Task, preferences: str,
                      names: list[str] | tuple[str, ...] = ()) -> bool:
        """
        Safety check of a task's own text, recorded on the task. Refused text
        raises 400 and hides the task from the child. Returns False when the
        check is unavailable: the check stays open and is tried again later.
        """
        try:
            checked = AIService._input_checked(
                task_safety_text(task.title, task.description, preferences), names
            )
        except HTTPException:
            task.safety_status = SafetyStatus.BLOCKED
            db.commit()
            raise
        if checked:
            task.safety_status = SafetyStatus.PASSED
        else:
            task.reopen_safety_check()
        return checked

    @staticmethod
    def _generate(kind: str, system_prompt: str, user_prompt: str, validate, to_texts,
                  language: str | None, audience: str = "child", *,
                  names: list[str] | tuple[str, ...] = (), meter: Meter | None = None):
        """
        Ask the provider in the target language (one retry), validate the JSON
        and the language rule, then run the output safety check. Returns None
        on any failure so the caller uses its fixed fallback lines.

        The user prompt is scrubbed (app/ai/privacy.py) with the child's names.
        The system prompts are fixed text and never hold data.

        language None: the reply holds both languages, the system prompt says
        so, and validate() checks each text itself (app/ai/memories.py).
        """
        if not circuit.allow():
            logger.warning("Gemini circuit open: AI %s skipped, using fallback.", kind)
            return None
        if language is not None:
            system_prompt = system_prompt + language_instruction(language, audience)
        user_prompt = privacy.scrub(user_prompt, names)
        result = None
        broke_language_rule = False
        started = time.monotonic()
        for attempt in (1, 2):
            # A slow failure means the provider is overloaded: the child is
            # waiting, so don't make them wait for a second one. A reply in the
            # wrong language or register is always worth its one retry.
            slow = time.monotonic() - started > settings.AI_TIMEOUT_SECONDS / 2
            if attempt == 2 and slow and not broke_language_rule:
                break
            try:
                raw = AIService._ask(system_prompt, user_prompt, meter)
                candidate = validate(raw)
                if language is not None:
                    check_language(to_texts(candidate), language, audience)
                result = candidate
                break
            except Exception as exc:
                broke_language_rule = isinstance(exc, LanguageRuleError)
                logger.warning("AI %s attempt %d failed: %s", kind, attempt, exc)
                if not circuit.allow():
                    break
        if result is None:
            logger.error("AI %s failed; using fallback.", kind)
            return None
        shown = to_texts(result)
        if shown and not AIService._output_checked("\n".join(shown)):
            return None
        return result

    @staticmethod
    def _breakdown_cache_key(
        child_id: int, title: str, description: str, age: int, preferences: str,
        language: str = "en", step_size: str = "normal",
    ) -> str:
        """Child-scoped exact-match cache; never shared across children."""
        payload = {
            "child_id": child_id,
            "title": " ".join((title or "").lower().split()),
            "description": " ".join((description or "").lower().split()),
            "age": age,
            "preferences": " ".join((preferences or "").lower().split()),
            "step_size": step_size,
            "language": language,
            "provider": settings.ai_provider,
            "model": settings.ai_model,
            "prompt_version": settings.AI_PROMPT_VERSION,
            "language_rule": LANGUAGE_RULE_VERSION,
        }
        raw = json.dumps(payload, sort_keys=True, ensure_ascii=False)
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    @staticmethod
    def _check_daily_breakdowns_left(db: Session, caregiver_id: int) -> None:
        """Refuse early, before any AI call, without locking the usage row."""
        used = db.execute(
            select(AIUsageDaily.breakdown_count).where(
                AIUsageDaily.caregiver_id == caregiver_id,
                AIUsageDaily.usage_date == india_today(),
            )
        ).scalar_one_or_none()
        if (used or 0) >= settings.AI_BREAKDOWN_DAILY_LIMIT:
            raise AIService._daily_limit_error()

    @staticmethod
    def _daily_limit_error() -> HTTPException:
        return HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Daily AI breakdown limit reached ({settings.AI_BREAKDOWN_DAILY_LIMIT} per caregiver).",
        )

    @staticmethod
    def _reserve_daily_breakdown(db: Session, caregiver_id: int) -> None:
        """Atomically reserve one caregiver breakdown for the current India day."""
        today = india_today()
        limit = settings.AI_BREAKDOWN_DAILY_LIMIT
        stmt = (
            pg_insert(AIUsageDaily)
            .values(caregiver_id=caregiver_id, usage_date=today, breakdown_count=1)
            .on_conflict_do_update(
                constraint="uq_ai_usage_daily_caregiver_date",
                set_={"breakdown_count": AIUsageDaily.breakdown_count + 1},
                where=AIUsageDaily.breakdown_count < limit,
            )
            .returning(AIUsageDaily.breakdown_count)
        )
        reserved = db.execute(stmt).scalar_one_or_none()
        if reserved is None:
            raise AIService._daily_limit_error()

    @staticmethod
    def breakdown_task(
        db: Session,
        task: Task,
        idempotency_key: str | None = None,
    ) -> list[TaskStep]:
        """
        POST /tasks/{task_id}/breakdown:
        Initial breakdown is allowed ONLY when the task has no existing TaskSteps.
        If TaskSteps already exist -> 409 Conflict.
        """
        # Timing instrumentation for diagnosing breakdown latency.
        breakdown_started = time.perf_counter()

        def mark(stage: str) -> None:
            elapsed = time.perf_counter() - breakdown_started
            print(f"[BREAKDOWN] {stage}: {elapsed:.3f}s", flush=True)

        mark("Started")

        # Idempotency check
        if idempotency_key:
            cached = get_idempotent_result(
                f"breakdown:{task.id}:{idempotency_key}"
            )
            if cached:
                step_ids = cached.get("step_ids", [])
                return list(
                    db.execute(
                        select(TaskStep)
                        .where(TaskStep.id.in_(step_ids))
                        .order_by(TaskStep.position.asc())
                    ).scalars().all()
                )

        mark("Idempotency check")

        # Serialize initial breakdowns for this task.
        task = db.execute(
            select(Task).where(Task.id == task.id).with_for_update()
        ).scalar_one()
        mark("Task row lock")

        # Check existing steps
        existing_steps = db.execute(
            select(TaskStep).where(TaskStep.task_id == task.id)
        ).scalars().all()
        mark("Existing steps query")

        if existing_steps:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Task already has steps. Initial breakdown is only allowed when no steps exist.",
            )

        # Retrieve Child info & context
        child = db.execute(
            select(Child).where(Child.id == task.child_id)
        ).scalar_one_or_none()

        age = privacy.age_band(child.age if child else None)
        names = child_names(child)
        preferences = memory_store.prompt_text(db, task.child_id)
        step_size = memory_store.step_size_hint(db, task.child_id)
        language = child_language(child)
        caregiver_id = child.caregiver_id if child else None
        mark("Child and preferences queries")
        if caregiver_id is None:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Could not resolve the caregiver for this task.",
            )

        AIService._check_daily_breakdowns_left(db, caregiver_id)
        mark("Quota check")

        cache_key = AIService._breakdown_cache_key(
            task.child_id, task.title, task.description or "", age, preferences, language, step_size
        )
        cached_template = get_ai_response_cache(cache_key)
        mark("AI response cache lookup")

        breakdown_data: AITaskBreakdown | None = None
        steps_source = "ai"
        meter = Meter()

        if cached_template:
            # Cached entries passed the output safety check when stored.
            breakdown_data = validate_breakdown_output(cached_template)
            task.safety_status = SafetyStatus.PASSED
            mark("Cached response validation")
        elif AIService._task_checked(db, task, preferences, names):
            mark("Input guardrails")
            user_prompt = BREAKDOWN_USER_PROMPT.format(
                title=task.title,
                description=task.description or "",
                age=age,
                preferences=preferences or "nothing yet",
                step_size=memories.STEP_SIZE[step_size],
            )
            breakdown_data = AIService._generate(
                "breakdown",
                BREAKDOWN_SYSTEM_PROMPT,
                user_prompt,
                validate_breakdown_output,
                lambda b: [step.description for step in b.steps],
                language,
                names=names,
                meter=meter,
            )
            mark("AI generation and output guardrails")
            # Cache only real, safety-checked AI output (never the fallback,
            # which would otherwise be served as "AI" for 30 days).
            if breakdown_data is not None:
                store_ai_response_cache(
                    cache_key,
                    breakdown_data.model_dump(),
                    ttl=settings.AI_RESPONSE_CACHE_TTL_SECONDS,
                )

        if breakdown_data is None:
            steps_source = "fallback"
            breakdown_data = AITaskBreakdown(
                steps=[
                    AITaskStep(description=text, estimated_minutes=minutes)
                    for text, minutes in fallbacks.breakdown_steps(language)
                ]
            )
        # Reserve the quota only now: it locks the caregiver's usage row until
        # commit, and must not make their other requests wait for the AI.
        # Generic fallback steps are free: the caregiver got no AI steps.
        if steps_source == "ai":
            AIService._reserve_daily_breakdown(db, caregiver_id)
            ai_budget.record(db, task.child_id, ai_budget.BREAKDOWN, meter)
        mark("Quota reservation")

        # Persist generated steps
        created_steps: list[TaskStep] = []
        for idx, step_item in enumerate(breakdown_data.steps, start=1):
            step = TaskStep(
                task_id=task.id,
                position=idx,
                description=step_item.description,
                estimated_minutes=step_item.estimated_minutes,
                status=TaskStepStatus.PENDING,
                adaptation_count=0,
            )
            db.add(step)
            created_steps.append(step)

        # Set task current_step_position to 1 if not set
        if task.current_step_position is None:
            task.current_step_position = 1
        task.steps_source = steps_source

        db.commit()
        mark("Database commit")

        for s in created_steps:
            db.refresh(s)
        mark("Database refresh")

        if idempotency_key:
            store_idempotent_result(
                f"breakdown:{task.id}:{idempotency_key}",
                {"step_ids": [s.id for s in created_steps]},
            )
        mark("Idempotency result store")
        mark("TOTAL")

        return created_steps

    @staticmethod
    def refine_step(
        db: Session,
        task: Task,
        step: TaskStep,
        reason: str = "TOO_HARD",
        idempotency_key: str | None = None,
    ) -> TaskStep:
        """
        POST /tasks/{task_id}/steps/{step_id}/refine (Internal/orchestrated).
        Refines a single step to make it easier/simpler.
        Maximum 1 refinement across the entire task.
        """
        if idempotency_key:
            cached = get_idempotent_result(f"refine:{step.id}:{idempotency_key}")
            if cached:
                db.refresh(step)
                return step
        _, age, names, preferences, language = AIService._child_context(db, task)
        input_ok = AIService._stuck_ai_allowed(db, task, step, reason, names)
        # Lock the task row so concurrent requests cannot exceed the task-wide cap.
        locked_task = db.execute(
            select(Task).where(Task.id == task.id).with_for_update()
        ).scalar_one()
        if locked_task.refinement_count >= 1:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="This task has already used its one allowed refinement.",
            )

        user_prompt = REFINE_USER_PROMPT.format(
            step_description=step.description,
            estimated_minutes=step.estimated_minutes,
            reason=reason,
            age=age,
            preferences=preferences,
        )

        adapted = None
        meter = Meter()
        if input_ok:
            adapted = AIService._generate(
                "refine",
                REFINE_SYSTEM_PROMPT,
                user_prompt,
                validate_adapted_step_output,
                lambda a: [a.description],
                language,
                names=names,
                meter=meter,
            )
        if adapted is not None:
            ai_budget.record(db, task.child_id, ai_budget.STUCK, meter)
            step.description = adapted.description
            step.estimated_minutes = adapted.estimated_minutes
        else:
            # Only prefix when the step is already in the child's language, so
            # the result never mixes scripts. Politeness doesn't matter here: a
            # caregiver may have written the step with करें.
            if language_matches(step.description, language, "caregiver"):
                step.description = fallbacks.refine_prefix(language) + step.description
            step.estimated_minutes = min(step.estimated_minutes, fallbacks.REFINE_MINUTES)
        step.adaptation_count += 1  # legacy per-step metric only
        locked_task.refinement_count += 1
        db.commit()
        db.refresh(step)

        if idempotency_key:
            store_idempotent_result(
                f"refine:{step.id}:{idempotency_key}",
                {"step_id": step.id, "description": step.description},
            )

        return step

    @staticmethod
    def decompose_step(
        db: Session,
        task: Task,
        step: TaskStep,
        reason: str = "TOO_LONG",
        idempotency_key: str | None = None,
    ) -> list[TaskStep]:
        """
        POST /tasks/{task_id}/steps/{step_id}/decompose (Internal/orchestrated).
        Splits a step into 2 smaller micro-steps.
        Maximum 2 decompositions across the entire task.
        """
        if idempotency_key:
            cached = get_idempotent_result(
                f"decompose:{step.id}:{idempotency_key}"
            )
            if cached:
                step_ids = cached.get("new_step_ids", [])
                return list(
                    db.execute(
                        select(TaskStep)
                        .where(TaskStep.id.in_(step_ids))
                        .order_by(TaskStep.position.asc())
                    ).scalars().all()
                )
        _, age, names, preferences, language = AIService._child_context(db, task)
        input_ok = AIService._stuck_ai_allowed(db, task, step, reason, names)
        locked_task = db.execute(
            select(Task).where(Task.id == task.id).with_for_update()
        ).scalar_one()
        if locked_task.decomposition_count >= 2:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="This task has used both allowed decompositions.",
            )

        user_prompt = DECOMPOSE_USER_PROMPT.format(
            step_description=step.description,
            reason=reason,
            age=age,
            preferences=preferences,
        )

        decomposed_items = None
        meter = Meter()
        if input_ok:
            decomposed_items = AIService._generate(
                "decompose",
                DECOMPOSE_SYSTEM_PROMPT,
                user_prompt,
                validate_decomposed_steps_output,
                lambda items: [item.description for item in items],
                language,
                names=names,
                meter=meter,
            )
        if decomposed_items is not None:
            ai_budget.record(db, task.child_id, ai_budget.STUCK, meter)
        else:
            text, minutes = fallbacks.decompose_first_step(language)
            decomposed_items = [
                AITaskStep(description=text, estimated_minutes=minutes),
                AITaskStep(
                    description=step.description,
                    estimated_minutes=min(max(step.estimated_minutes, 1), 4),
                ),
            ]
        # Shift downstream steps right by (len(decomposed_items) - 1)
        original_position = step.position
        all_steps = list(
            db.execute(
                select(TaskStep)
                .where(TaskStep.task_id == task.id)
                .order_by(TaskStep.position.asc())
            ).scalars().all()
        )

        # Replace original step and re-index positions
        new_steps: list[TaskStep] = []
        # Update original step to first decomposed step
        step.description = decomposed_items[0].description
        step.estimated_minutes = decomposed_items[0].estimated_minutes
        step.adaptation_count += 1  # legacy per-step metric only
        locked_task.decomposition_count += 1
        new_steps.append(step)

        # Insert remaining decomposed steps
        shift = len(decomposed_items) - 1
        for s in all_steps:
            if s.position > original_position:
                s.position += shift

        for idx, sub_item in enumerate(decomposed_items[1:], start=1):
            inserted_step = TaskStep(
                task_id=task.id,
                position=original_position + idx,
                description=sub_item.description,
                estimated_minutes=sub_item.estimated_minutes,
                status=TaskStepStatus.PENDING,
                adaptation_count=step.adaptation_count,
            )
            db.add(inserted_step)
            new_steps.append(inserted_step)

        db.commit()
        for ns in new_steps:
            db.refresh(ns)

        if idempotency_key:
            store_idempotent_result(
                f"decompose:{step.id}:{idempotency_key}",
                {"new_step_ids": [ns.id for ns in new_steps]},
            )

        return new_steps

    @staticmethod
    def buddy_line_pack(db: Session, task: Task, child: Child | None, language: str,
                        recent_hard: bool = False) -> dict | None:
        """
        One Gemini call for Buddy's lines for this task (app/ai/buddy_lines.py).
        None means: use the fallback lines (no AI while the task's own safety
        check is open, no budget left, Gemini down, or the reply failed).
        """
        if child is None or task.safety_status in SafetyStatus.OPEN:
            return None
        if not ai_budget.has_left(db, child.id, ai_budget.BUDDY_LINES):
            return None
        _, age, names, preferences, _ = AIService._child_context(db, task)
        steps = [s.description for s in db.execute(
            select(TaskStep).where(TaskStep.task_id == task.id).order_by(TaskStep.position.asc())
        ).scalars().all()]
        user_prompt = buddy_lines.user_prompt(task.title, steps, age, recent_hard, preferences)
        # Steps the caregiver typed, and tasks from before the safety check,
        # have not been checked yet.
        if task.steps_source == "manual" or task.safety_status == SafetyStatus.UNCHECKED:
            try:
                if not AIService._input_checked(user_prompt, names):
                    return None
            except HTTPException:
                return None
        meter = Meter()
        pack = AIService._generate(
            "buddy_lines",
            buddy_lines.system_prompt(),
            user_prompt,
            lambda raw: buddy_lines.validate_pack(raw, language),
            buddy_lines.ai_texts,
            language,
            "child",
            names=names,
            meter=meter,
        )
        if pack is not None:
            ai_budget.record(db, child.id, ai_budget.BUDDY_LINES, meter)
            db.commit()
        return pack

    @staticmethod
    def note_memories(db: Session, child: Child, note: str) -> tuple[memories.Extraction | None, bool]:
        """
        What to remember from the child's Done note (app/ai/memories.py).
        Returns (result, blocked): result None means no AI this time (budget,
        circuit, safety check unavailable, or the reply failed); blocked means
        the input safety check refused the note. The caller has already run the
        fixed word check: a flagged note never comes here.
        """
        if not ai_budget.has_left(db, child.id, ai_budget.MEMORY):
            return None, False
        names = child_names(child)
        try:
            if not AIService._input_checked(note, names):
                return None, False
        except HTTPException:
            return None, True
        meter = Meter()
        result = AIService._generate(
            "memory",
            memories.SYSTEM_PROMPT,
            memories.USER_PROMPT.format(note=note),
            lambda raw: memories.validate(raw, names),
            memories.texts,
            None,
            names=names,
            meter=meter,
        )
        if meter.calls:
            ai_budget.record(db, child.id, ai_budget.MEMORY, meter)
        return result, False

    @staticmethod
    def insight_notes(db: Session, child: Child, stats: dict, memory_text: str, step_size: str,
                      language: str) -> list[str] | None:
        """
        The caregiver's weekly notes (app/ai/insights.py), in their language
        with आप. Only numbers, answer codes and memory items go to Gemini.
        None: no budget, Gemini down, or the reply failed a check.
        """
        if not ai_budget.has_left(db, child.id, ai_budget.INSIGHT):
            return None
        names = child_names(child)
        meter = Meter()
        notes = AIService._generate(
            "insight",
            insights.SYSTEM_PROMPT,
            insights.user_prompt(stats, memory_text, step_size),
            lambda raw: insights.validate(raw, names),
            lambda n: n,
            language,
            "caregiver",
            names=names,
            meter=meter,
        )
        if meter.calls:
            ai_budget.record(db, child.id, ai_budget.INSIGHT, meter)
        return notes
