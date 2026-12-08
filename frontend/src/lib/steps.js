/**
 * Honest wording about where a task's steps came from.
 * steps_source (backend): "ai" | "fallback" | "manual" | null.
 * Only "ai" may be credited to Buddy / the AI.
 */

export function stepsIntro(source, count) {
  if (!count) return "This task doesn't have steps yet. Ask a grown-up to make them.";
  if (source === 'ai') return `Buddy split this into ${count} small steps.`;
  return `This task has ${count} steps.`;
}

export function stepsChip(source, count) {
  if (!count) return 'No steps yet';
  if (source === 'ai') return `${count} AI steps`;
  if (source === 'fallback') return `${count} generic steps (AI unavailable)`;
  return `${count} steps`;
}
