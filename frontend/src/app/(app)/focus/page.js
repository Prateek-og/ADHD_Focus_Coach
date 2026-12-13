'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/i18n';
import { useApp } from '@/components/app/AppProvider';
import AppGate from '@/components/app/AppGate';
import ChildShell from '@/components/app/ChildShell';
import Link from 'next/link';
import Buddy, { MOOD } from '@/components/buddy/Buddy';
import { useAvatar, wornLook } from '@/lib/avatar';
import { nextTask } from '@/lib/tasks';

/** The Focus tab: opens the task to do now, or says there is none. */
function FocusTab() {
  const t = useT();
  const app = useApp();
  const router = useRouter();
  const task = nextTask(app.tasks, app.pickedId);
  const look = wornLook(useAvatar(), app.points, app.unlockLevels);
  useEffect(() => { if (task) router.replace(`/focus/${task.id}`); }, [task, router]);
  if (task) return null;
  return (
    <ChildShell>
      <section className="now-card now-card--rest focus-none">
        <Buddy mood={MOOD.calm} size={110} character={look.character} accessories={look.accessories} />
        <h1 className="now-title">{t('session.noTaskTitle')}</h1>
        <p className="muted-16">{t('session.noTaskBody')}</p>
        <Link href="/" className="cta cta-primary cta--60">{t('session.backToday')}</Link>
      </section>
    </ChildShell>
  );
}

export default function FocusIndexPage() {
  return <AppGate role="child"><FocusTab /></AppGate>;
}
