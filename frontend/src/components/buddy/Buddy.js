'use client';
/**
 * The buddy. One component for every screen:
 *
 *   <Buddy mood="focus" size={120} accessory="cap" />
 *
 * mood: idle | wave | focus | cheer | encourage | think | rest
 *       (docs/design/v2/system/BuddyMoods.dc.html).
 * accessory: none | cap | glasses | scarf | bow (drawn on top of the buddy).
 * character: "buddy" (default) or a Rive companion from the Market
 *            (src/lib/collectibles.js), which replaces the drawn buddy.
 * label: give one when the buddy means something on its own; without it the
 *        buddy is decoration and hidden from screen readers.
 *
 * Phase 5 swaps BuddySvg for the Rive file: one state machine with a number
 * input "mood" (MOOD_NUMBER in src/lib/buddyMoods.js) and a trigger "tap". Screens only use this
 * component, so nothing else changes then.
 */
import BuddySvg from './BuddySvg';
import RiveCharacter from './RiveCharacter';
import { getCollectible, isAccessoryAllowed } from '@/lib/collectibles';
import { safeMood as toMood } from '@/lib/buddyMoods';

export { MOODS, MOOD_NUMBER } from '@/lib/buddyMoods';

export default function Buddy({ mood = 'idle', size = 120, accessory = 'none', character = 'buddy', label, className = '' }) {
  const safeMood = toMood(mood);
  const collectible = character && character !== 'buddy' ? getCollectible(character) : null;
  const wear = isAccessoryAllowed(collectible?.id || 'none', accessory) ? accessory : 'none';
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };

  if (collectible?.file) {
    return (
      <span className={`buddy-figure ${className}`} style={{ width: size, height: size }} {...a11y}>
        <RiveCharacter collectible={collectible} size={size} accessory={wear} />
      </span>
    );
  }
  return (
    <span className={`buddy-figure buddy--${safeMood} ${className}`} style={{ width: size, height: size }} {...a11y}>
      <BuddySvg mood={safeMood} size={size} accessory={wear} />
    </span>
  );
}
