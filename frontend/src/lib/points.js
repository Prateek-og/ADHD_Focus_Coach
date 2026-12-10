/**
 * Points for finishing a step and a task. The backend counts them the same way
 * (POINTS_PER_STEP / POINTS_PER_TASK in app/services/progress_service.py) and
 * its total replaces the browser's on every load.
 */
export const POINTS = { step: 10, task: 40 };
