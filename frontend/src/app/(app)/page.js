'use client';
import { useApp } from '@/components/app/AppProvider';
import AppGate from '@/components/app/AppGate';
import ChildShell from '@/components/app/ChildShell';
import TodayScreen from '@/components/today/TodayScreen';
import GrownShell from '@/components/grownups/GrownShell';
import OverviewScreen from '@/components/grownups/OverviewScreen';

/** "/": Today for a child, the Grown-up area's Overview for a caregiver. */
export default function HomePage() {
  const app = useApp();
  if (app.status === 'ready' && app.role === 'caregiver') {
    return <GrownShell><OverviewScreen /></GrownShell>;
  }
  return (
    <AppGate>
      <ChildShell>
        <TodayScreen />
      </ChildShell>
    </AppGate>
  );
}
