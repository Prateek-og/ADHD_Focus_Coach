'use client';
import AppGate from '@/components/app/AppGate';
import ChildShell from '@/components/app/ChildShell';
import MeScreen from '@/components/me/MeScreen';

/** /me: the child's buddy, closet, points and streak. */
export default function MePage() {
  return (
    <AppGate role="child">
      <ChildShell><MeScreen /></ChildShell>
    </AppGate>
  );
}
