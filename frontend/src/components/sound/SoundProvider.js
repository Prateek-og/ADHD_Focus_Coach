'use client';
/**
 * Sounds for the child's screens (rules in src/lib/sounds.js). A tap on a button
 * plays its data-sound (or the soft tap); screens call play() for the moments that
 * are not taps (task done, "Still there?", a break running out, new points). Mute
 * is saved per child on the API. Caregivers: the soft tap on buttons and tabs, and the
 * grown-up moments (ding, pop, ping) through play(); off with the Settings switch
 * (users.sound_on, on by default). Never on page load: nothing before the first tap.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/components/app/AppProvider';
import { setSound } from '@/lib/api';
import { SOUND_FOR, SPARKLE_DELAY_MS, createPlayer, createSoundEngine, pointsSound, soundForTap } from '@/lib/sounds';

const SoundContext = createContext({ on: false, active: false, saving: false, failed: false, toggle: () => {}, play: () => 'silent', setFocusRunning: () => {}, confirmOn: () => {} });

export const useSound = () => useContext(SoundContext);

/**
 * The grown-up area's moments: sound('taskSaved') (ding), sound('settingSaved') (pop),
 * sound('newNote') (ping). Silent when the caregiver turned sounds off or has not tapped yet.
 */
export function useGrownSound() {
  const { play } = useSound();
  return useCallback((moment) => play(SOUND_FOR[moment]), [play]);
}

export default function SoundProvider({ children }) {
  const app = useApp();
  const active = app.role === 'child' && Boolean(app.child?.id); // the child's sounds
  const grownOn = app.role === 'caregiver' && app.soundOn !== false; // the caregiver's sounds (on by default)
  const childId = app.child?.id ?? null;
  const savedOn = app.child?.sound_on !== false; // on by default
  const engine = useRef(null);
  if (engine.current == null) {
    engine.current = createSoundEngine(createPlayer((src) => new Audio(src)));
  }
  const [on, setOn] = useState(savedOn);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  // The saved choice, whenever another child signs in or it is loaded again.
  useEffect(() => { setOn(savedOn); }, [childId, savedOn]);
  useEffect(() => { engine.current.setOn(active ? on : grownOn); }, [active, on, grownOn]);

  // Browser autoplay rules: nothing before the first tap or key press.
  const listening = active || grownOn;
  useEffect(() => {
    if (!listening) return undefined;
    const unlock = () => engine.current.unlock();
    const tap = (e) => {
      const name = soundForTap(e.target, { grownUp: !active });
      if (name) engine.current.play(name, { fromTap: true });
    };
    document.addEventListener('pointerdown', unlock, true);
    document.addEventListener('keydown', unlock, true);
    document.addEventListener('click', tap, true);
    return () => {
      document.removeEventListener('pointerdown', unlock, true);
      document.removeEventListener('keydown', unlock, true);
      document.removeEventListener('click', tap, true);
    };
  }, [listening, active]);

  // New points: a sparkle after the jingle (it waits if the focus timer runs).
  const lastPoints = useRef(null);
  useEffect(() => {
    if (!active) { lastPoints.current = null; return undefined; }
    const name = pointsSound(lastPoints.current, app.points);
    lastPoints.current = app.points;
    if (!name) return undefined;
    const id = setTimeout(() => engine.current.play(name, { later: true }), SPARKLE_DELAY_MS);
    return () => clearTimeout(id);
  }, [active, app.points]);

  const play = useCallback((name, opts) => engine.current.play(name, opts), []);
  const setFocusRunning = useCallback((running) => engine.current.setFocusRunning(running), []);
  /**
   * The caregiver just turned sounds on: the setting-saved pop says so. Called from that switch's
   * click (a tap, so the browser allows sound), which no listener saw while sounds were off.
   */
  const confirmOn = useCallback(() => {
    engine.current.unlock();
    engine.current.setOn(true);
    engine.current.play(SOUND_FOR.settingSaved, { fromTap: true });
  }, []);

  const toggle = useCallback(async () => {
    if (!childId || saving) return;
    const next = !on;
    setOn(next);
    engine.current.setOn(next);
    if (next) engine.current.play('tap', { fromTap: true }); // sound is back: a soft tap says so
    setFailed(false);
    setSaving(true);
    try {
      await setSound(app.getToken, childId, next);
    } catch (err) {
      console.warn('Could not save the sound setting:', err.message);
      setOn(!next);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }, [app.getToken, childId, on, saving]);

  const value = useMemo(() => ({ on: active && on, active, saving, failed, toggle, play, setFocusRunning, confirmOn }),
    [active, on, saving, failed, toggle, play, setFocusRunning, confirmOn]);
  return <SoundContext.Provider value={value}>{children}</SoundContext.Provider>;
}
