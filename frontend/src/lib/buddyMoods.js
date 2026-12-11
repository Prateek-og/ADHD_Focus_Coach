/**
 * The buddy's moods (docs/design/v2/system/BuddyMoods.dc.html). The number is
 * the Rive state machine's "mood" input for Phase 5.
 */
export const MOODS = ['idle', 'wave', 'focus', 'cheer', 'encourage', 'think', 'rest'];
export const MOOD_NUMBER = Object.freeze(Object.fromEntries(MOODS.map((m, i) => [m, i])));
export const safeMood = (mood) => (MOODS.includes(mood) ? mood : 'idle');
