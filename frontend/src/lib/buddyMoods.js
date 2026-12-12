/**
 * The buddy's moods. Two sets:
 * - MOODS: what today's SVG Buddy can draw (docs/design/v2/system/BuddyMoods.dc.html);
 * - RIVE_MOODS: the numbers the API sends with Buddy's lines, which are the
 *   Phase 5 Rive input BuddyVM.mood (0 idle … 7 wave, see CLAUDE.md).
 * svgMoodFor() draws a Rive number with the SVG until Phase 5.
 */
export const MOODS = ['idle', 'wave', 'focus', 'cheer', 'encourage', 'think', 'rest'];
export const safeMood = (mood) => (MOODS.includes(mood) ? mood : 'idle');

export const RIVE_MOODS = ['idle', 'encouraging', 'happy', 'celebrate', 'thinking', 'supportive', 'calm', 'wave'];
const SVG_FOR_RIVE = ['idle', 'encourage', 'cheer', 'cheer', 'think', 'encourage', 'rest', 'wave'];

/** The SVG mood for a Rive mood number (anything unknown: idle). */
export const svgMoodFor = (n) => (Number.isInteger(n) && SVG_FOR_RIVE[n]) || 'idle';
