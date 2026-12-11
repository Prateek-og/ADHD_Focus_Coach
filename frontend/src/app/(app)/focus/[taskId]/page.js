'use client';
import { useParams } from 'next/navigation';
import AppGate from '@/components/app/AppGate';
import FocusScreen from '@/components/focus/FocusScreen';

/** /focus/{task}: focus time. Only the child's own account runs a session. */
export default function FocusPage() {
  const { taskId } = useParams();
  return (
    <AppGate role="child">
      <FocusScreen taskId={taskId} />
    </AppGate>
  );
}
