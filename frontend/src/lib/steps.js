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
