'use client';
import AppGate from '@/components/app/AppGate';
import GrownShell from '@/components/grownups/GrownShell';
import SettingsScreen from '@/components/grownups/SettingsScreen';

/** /settings: children, sign-ins, PIN and languages. */
export default function SettingsPage() {
  return <AppGate role="caregiver"><GrownShell><SettingsScreen /></GrownShell></AppGate>;
}
