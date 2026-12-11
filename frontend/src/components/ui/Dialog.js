'use client';
/**
 * A modal dialog on the native <dialog> element: it keeps keyboard focus
 * inside, closes with Escape (unless `locked`) and gives focus back to the
 * button that opened it.
 */
import { useEffect, useId, useRef } from 'react';

export default function Dialog({ open, onClose, title, children, locked = false, tone = 'child', wide = false }) {
  const ref = useRef(null);
  const opener = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      opener.current = document.activeElement;
      d.showModal();
    }
    if (!open && d.open) {
      d.close();
      // The contents unmount before close(), so the browser may not restore
      // focus by itself: give it back to the opener.
      const back = opener.current;
      if (back?.isConnected && (document.activeElement === document.body || d.contains(document.activeElement))) back.focus();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`dlg dlg--${tone}${wide ? ' dlg--wide' : ''}`}
      aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); if (!locked) onClose?.(); }}
      onClick={(e) => { if (e.target === ref.current && !locked) onClose?.(); }}
    >
      {open && (
        <div className="dlg-body">
          <h2 id={titleId} className="dlg-title">{title}</h2>
          {children}
        </div>
      )}
    </dialog>
  );
}
