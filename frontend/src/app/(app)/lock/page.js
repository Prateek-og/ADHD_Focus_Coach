'use client';
import AppGate from '@/components/app/AppGate';
import LockScreen from '@/components/lock/LockScreen';

/** /lock: the child's way back to the caregiver, with the caregiver's PIN. */
export default function LockPage() {
  return <AppGate role="child"><LockScreen /></AppGate>;
}
