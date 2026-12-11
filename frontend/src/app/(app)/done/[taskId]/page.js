'use client';
import { useParams } from 'next/navigation';
import AppGate from '@/components/app/AppGate';
import { useApp } from '@/components/app/AppProvider';
import LegacyDone from '@/legacy/LegacyDone';

function Done({ taskId }) {
  const app = useApp();
  return <LegacyDone taskId={taskId} getToken={app.getToken} />;
}

/** /done/{task}: after a task. TEMPORARY (Phase 3): the old questions until Done is rebuilt. */
export default function DonePage() {
  const { taskId } = useParams();
  return <AppGate role="child"><Done taskId={taskId} /></AppGate>;
}
