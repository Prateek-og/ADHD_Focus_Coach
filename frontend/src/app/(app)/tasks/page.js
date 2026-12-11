'use client';
import AppGate from '@/components/app/AppGate';
import GrownShell from '@/components/grownups/GrownShell';
import TasksScreen from '@/components/grownups/TasksScreen';

/** /tasks: the caregiver's tasks, with their AI steps. */
export default function TasksPage() {
  return <AppGate role="caregiver"><GrownShell><TasksScreen /></GrownShell></AppGate>;
}
