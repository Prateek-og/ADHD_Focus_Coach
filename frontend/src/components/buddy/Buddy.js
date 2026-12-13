'use client';
/**
 * The buddy, on every screen: one of the four Rive characters
 * (public/avatars/<id>.riv, artboard "Buddy", state machine "BuddySM",
 * view model "BuddyVM" bound automatically, Fit Contain).
 *
 *   <Buddy mood={MOOD.happy} size={120} character="momo" accessories={['cap']} saying={text} cue="celebrate" />
 *
 * mood:        a Rive mood number 0 to 7 (src/lib/buddyMoods.js), as the API sends it.
 * accessories: what the child wears (wornLook() in src/lib/avatar.js).
 * saying:      the text of Buddy's speech bubble; each new text makes Buddy talk for TALK_MS.
 * cue:         'celebrate' or 'wave', played once when the character is on screen.
 * still:       only the still picture, never animated (small logos).
 * label:       give one when the buddy means something on its own; without it
 *              the buddy is decoration and hidden from screen readers.
 *
 * The still picture (public/avatars/<id>.png) shows until the .riv has loaded
 * and stays if Rive fails, so there is never an empty box. With reduced motion
 * Buddy stays idle, never talks or plays a cue, and the file is paused once the
 * picture has settled. The animation pauses while the tab is hidden.
 */
import { useEffect, useRef, useState } from 'react';
import { getCharacter } from '@/lib/collectibles';
import { useReducedMotion } from '@/lib/useMedia';
import { SETTLE_MS, TALK_MS, characterShowing, cornerPoint, cueAllowed, riveValues } from '@/lib/buddyMoods';

export { MOOD, RIVE_MOODS } from '@/lib/buddyMoods';

const NONE = Object.freeze([]);
/** How long to wait for the character to appear on the canvas before timing things anyway. */
const SHOW_WAIT_MS = 10_000;

let runtime = null; // @rive-app/canvas, loaded once, its WebAssembly served by the app (scripts/copy-rive-wasm.mjs)
function loadRuntime() {
  runtime ||= import('@rive-app/canvas')
    .then((rive) => { rive.RuntimeLoader.setWasmUrl('/rive/rive.wasm'); return rive; })
    .catch((err) => { runtime = null; throw err; });
  return runtime;
}

function setValues(vm, values) {
  if (!vm) return;
  for (const [name, value] of Object.entries(values)) {
    const prop = name === 'mood' ? vm.number(name) : vm.boolean(name);
    if (prop && prop.value !== value) prop.value = value;
  }
}

export default function Buddy({
  mood = 0, size = 120, character = 'buddy', accessories = NONE, saying = null, cue = null, still = false,
  label, className = '',
}) {
  const c = getCharacter(character);
  const reduced = useReducedMotion();
  const canvasRef = useRef(null);
  const riveRef = useRef(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [showing, setShowing] = useState(false); // the character is drawn (the kit's files open with Rive's splash)
  const [talking, setTalking] = useState(false);
  const wearing = accessories.join(',');

  // Load the character's file.
  useEffect(() => {
    if (still) return undefined;
    let gone = false;
    let rive = null;
    let poll = null;
    setLoaded(false);
    setFailed(false);
    setShowing(false);
    loadRuntime().then(({ Rive, Layout, Fit, Alignment }) => {
      if (gone || !canvasRef.current) return;
      rive = new Rive({
        src: c.file,
        canvas: canvasRef.current,
        artboard: 'Buddy',
        stateMachine: 'BuddySM',
        autoBind: true,
        autoplay: true,
        layout: new Layout({ fit: Fit.Contain, alignment: Alignment.Center }),
        enableRiveAssetCDN: false,
        shouldDisableRiveListeners: true, // not interactive; keeps touch scrolling working
        isTouchScrollEnabled: true,
        onLoad: () => {
          if (gone) return;
          rive.resizeDrawingSurfaceToCanvas();
          riveRef.current = rive;
          setLoaded(true);
          const canvas = canvasRef.current;
          // One pixel is copied to a tiny canvas and read there, never read back from Rive's own canvas.
          const probe = document.createElement('canvas');
          probe.width = 1;
          probe.height = 1;
          const ctx = probe.getContext('2d', { willReadFrequently: true });
          const started = Date.now();
          poll = setInterval(() => {
            let shown = Date.now() - started > SHOW_WAIT_MS;
            try {
              const { x, y } = cornerPoint(canvas.width, canvas.height);
              ctx.clearRect(0, 0, 1, 1);
              ctx.drawImage(canvas, x, y, 1, 1, 0, 0, 1, 1);
              shown ||= characterShowing(ctx.getImageData(0, 0, 1, 1).data);
            } catch { shown = true; }
            if (shown) { clearInterval(poll); poll = null; if (!gone) setShowing(true); }
          }, 150);
        },
        onLoadError: () => { if (!gone) setFailed(true); },
      });
    }).catch((err) => {
      console.warn('Could not load the Rive runtime:', err?.message);
      if (!gone) setFailed(true);
    });
    return () => {
      gone = true;
      clearInterval(poll);
      riveRef.current = null;
      try { rive?.cleanup(); } catch { /* already gone */ }
    };
  }, [c.file, still]);

  // A new size: redraw at the canvas's real resolution.
  useEffect(() => {
    if (loaded) riveRef.current?.resizeDrawingSurfaceToCanvas();
  }, [loaded, size]);

  // Talk while the speech bubble appears.
  useEffect(() => {
    if (!saying || reduced || still) return undefined;
    setTalking(true);
    const timer = setTimeout(() => setTalking(false), TALK_MS);
    return () => { clearTimeout(timer); setTalking(false); };
  }, [saying, reduced, still]);

  // Mood, talking and accessories.
  useEffect(() => {
    if (!loaded) return;
    setValues(riveRef.current?.viewModelInstance, riveValues({ mood, talking, accessories: wearing.split(','), reduced }));
  }, [loaded, mood, talking, wearing, reduced]);

  // A one-off animation, once the character is on screen.
  useEffect(() => {
    if (showing && cueAllowed(cue, reduced)) riveRef.current?.viewModelInstance?.trigger(cue)?.trigger();
  }, [showing, cue, reduced]);

  // Reduced motion: play until the picture has settled (after the splash, and after a change), then pause.
  useEffect(() => {
    const rive = riveRef.current;
    if (!loaded || !rive) return undefined;
    if (!reduced) {
      if (!document.hidden) rive.play();
      return undefined;
    }
    if (!showing) return undefined;
    rive.play();
    const timer = setTimeout(() => rive.pause(), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [loaded, showing, reduced, wearing]);

  // No animation while the tab is hidden.
  useEffect(() => {
    if (!loaded) return undefined;
    const onVisibility = () => {
      const rive = riveRef.current;
      if (!rive) return;
      if (document.hidden) rive.pause();
      else if (!reduced) rive.play();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [loaded, reduced]);

  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  const live = !still && !failed;
  const state = still ? 'still' : failed ? 'failed' : loaded ? 'live' : 'loading';
  const sent = riveValues({ mood, talking, accessories, reduced });
  return (
    <span
      className={`buddy-figure ${className}`} style={{ width: size, height: size }} {...a11y}
      data-character={c.id} data-state={state} data-showing={showing || undefined}
      data-mood={sent.mood} data-talking={sent.isTalking || undefined} data-wearing={wearing || undefined}
    >
      {!(live && loaded) && (
        // A plain image: it must show at once, before any script, and never be lazy-loaded.
        // eslint-disable-next-line @next/next/no-img-element
        <img className="buddy-still" src={c.still} alt="" width={size} height={size} draggable={false} />
      )}
      {live && <canvas ref={canvasRef} className={`buddy-canvas${loaded ? '' : ' buddy-canvas--wait'}`} />}
    </span>
  );
}
