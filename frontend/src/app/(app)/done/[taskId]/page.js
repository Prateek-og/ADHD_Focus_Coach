'use client';
import { useParams } from 'next/navigation';
import AppGate from '@/components/app/AppGate';
import DoneScreen from '@/components/done/DoneScreen';

/** /done/{task}: after a task. Only the child answers how it felt. */
export default function DonePage() {
  const { taskId } = useParams();
  return <AppGate role="child"><DoneScreen taskId={taskId} /></AppGate>;
}
