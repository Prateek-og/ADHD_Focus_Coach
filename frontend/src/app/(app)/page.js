'use client';
import dynamic from 'next/dynamic';
import { useApp } from '@/components/app/AppProvider';
import AppGate from '@/components/app/AppGate';
import ChildShell from '@/components/app/ChildShell';
import TodayScreen from '@/components/today/TodayScreen';

// TEMPORARY (Phase 3): caregivers keep the old dashboard until Grown-ups is
// rebuilt. Loaded on demand so its old styles never reach the child's screens.
const LegacyDashboard = dynamic(() => import('@/legacy/LegacyDashboard'), { ssr: false });

/** "/": Today for a child. */
export default function HomePage() {
  const app = useApp();
  if (app.status === 'ready' && app.role === 'caregiver') return <LegacyDashboard />;
  return (
    <AppGate>
      <ChildShell>
        <TodayScreen />
      </ChildShell>
    </AppGate>
  );
}
