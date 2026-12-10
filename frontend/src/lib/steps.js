/**
 * Honest wording about where a task's steps came from.
 * steps_source (backend): "ai" | "fallback" | "manual" | null.
 * Only "ai" may be credited to Buddy / the AI.
 * `t` is the translate function (src/i18n): t(key, vars).
 */

export function stepsIntro(t, source, count) {
  if (!count) return t('steps.intro.none');
  if (source === 'ai') return t('steps.intro.ai', { count });
  return t('steps.intro.other', { count });
}

export function stepsChip(t, source, count) {
  if (!count) return t('steps.chip.none');
  if (source === 'ai') return t('steps.chip.ai', { count });
  if (source === 'fallback') return t('steps.chip.fallback', { count });
  return t('steps.chip.other', { count });
}

/**
 * The caregiver's label for a task's safety check, or null when there is
 * nothing to say. safety_status (backend SafetyStatus): "pending" (visible to
 * the child), "held" and "blocked" (both hidden from the child).
 */
export function safetyLabel(t, status) {
  if (status === 'pending') return { text: t('safety.pending'), tone: 'warn' };
  if (status === 'held') return { text: t('safety.held'), tone: 'warn' };
  if (status === 'blocked') return { text: t('safety.blocked'), tone: 'bad' };
  return null;
}

/** The safety check still has to run (the backend does it by itself). */
export const safetyOpen = (status) => status === 'pending' || status === 'held';
