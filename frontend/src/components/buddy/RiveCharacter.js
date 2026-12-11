'use client';
/**
 * A Rive companion from the Market (Ducky, Robo, Snek, Sobo) in place of the
 * drawn buddy. The .riv file is only fetched when one is chosen. It plays its
 * first animation; with reduced motion it shows a still first frame.
 * Accessories sit on top at the per-character anchors in src/lib/collectibles.js.
 */
import { useEffect, useRef } from 'react';
import { getAccessoryAnchor } from '@/lib/collectibles';
import { useReducedMotion } from '@/lib/useMedia';

/** The accessory drawings these anchors were tuned for (120 x 120). */
function OverlayArt({ id }) {
  if (id === 'cap') return (
    <g transform="translate(12,0)">
      <path d="M30 38C30 12 90 12 90 38Z" fill="#2F6FD6" />
      <path d="M28 38Q60 30 92 38L98 44Q60 35 24 44Z" fill="#3D8BFF" />
    </g>
  );
  if (id === 'glasses') return (
    <g transform="translate(12,0)" stroke="#1e293b" strokeWidth="3" fill="none">
      <circle cx="38" cy="50" r="8" /><circle cx="82" cy="50" r="8" />
      <path d="M46 49Q60 45 74 49" /><path d="M30 48L23 45" /><path d="M90 48L97 45" />
    </g>
  );
  if (id === 'scarf') return (
    <g>
      <path d="M38 88Q60 102 82 88L84 96Q60 110 36 96Z" fill="#E8524A" />
      <path d="M74 98L84 116L72 118L64 100Z" fill="#C93C35" />
    </g>
  );
  if (id === 'bow') return (
    <g>
      <path d="M49 100L60 106L49 112Z" fill="#7B5CD6" />
      <path d="M71 100L60 106L71 112Z" fill="#7B5CD6" />
      <circle cx="60" cy="106" r="3.5" fill="#5B3FA8" />
    </g>
  );
  return null;
}

export default function RiveCharacter({ collectible, size, accessory = 'none' }) {
  const canvasRef = useRef(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    let rive = null;
    let gone = false;
    (async () => {
      try {
        const { Rive } = await import('@rive-app/canvas');
        if (gone || !canvasRef.current) return;
        rive = new Rive({
          src: collectible.file,
          canvas: canvasRef.current,
          autoplay: !reduced,
          onLoad: () => { try { rive?.resizeDrawingSurfaceToCanvas(); } catch { /* canvas gone */ } },
        });
      } catch (err) {
        console.warn('Could not show the Rive character:', err?.message);
      }
    })();
    return () => { gone = true; try { rive?.cleanup(); } catch { /* already gone */ } };
  }, [collectible.file, reduced]);

  const anchor = accessory !== 'none' ? getAccessoryAnchor(collectible.id, accessory) : null;
  let overlay = null;
  if (anchor) {
    // The accessory art's head region is about 80 wide around (60, 55).
    const scale = (anchor.size * size) / 80;
    overlay = (
      <svg viewBox="0 0 120 120" aria-hidden="true" style={{
        position: 'absolute', pointerEvents: 'none',
        left: anchor.x * size - 60 * scale, top: anchor.y * size - 55 * scale,
        width: 120 * scale, height: 120 * scale,
      }}>
        <OverlayArt id={accessory} />
      </svg>
    );
  }
  return (
    <span style={{ position: 'relative', display: 'block', width: size, height: size }}>
      <canvas ref={canvasRef} width={size * 2} height={size * 2} style={{ width: size, height: size, display: 'block' }} />
      {overlay}
    </span>
  );
}
