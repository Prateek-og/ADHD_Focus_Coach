'use client';
/**
 * Development only: page.dev.js is a page only under `next dev` (next.config.mjs), so a
 * production build does not contain it (and it would 404 anyway). The real Buddy component with
 * props the browser tests set through window.buddyTest.set({...}). No text.
 * Used by e2e/avatars.spec.mjs.
 */
import { useEffect, useState } from 'react';
import { notFound } from 'next/navigation';
import Buddy from '@/components/buddy/Buddy';

const START = { character: 'buddy', mood: 0, accessories: [], saying: null, cue: null, size: 280 };

export default function DevBuddyPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  const [props, setProps] = useState(START);
  useEffect(() => {
    window.buddyTest = { set: (patch) => setProps((p) => ({ ...p, ...patch })) };
    return () => { delete window.buddyTest; };
  }, []);
  return (
    <main style={{ padding: 24, background: '#fff' }}>
      <Buddy key={props.character} {...props} label={props.character} />
    </main>
  );
}
