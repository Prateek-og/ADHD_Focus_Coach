'use client';
/** Shows the screen once the account has loaded; a calm loading or error page before. */
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/i18n';
import Buddy from '@/components/buddy/Buddy';
import { useApp } from './AppProvider';

export function StatusPage({ mood = 'idle', children }) {
  return (
    <main className="status-page">
      <Buddy mood={mood} size={132} />
      {children}
    </main>
  );
}

/**
 * role: "child" | "caregiver" | undefined (both). Someone on the other side
 * is sent to their own start screen.
 */
export default function AppGate({ role, children }) {
  const app = useApp();
  const t = useT();
  const router = useRouter();
  const wrongRole = app.status === 'ready' && role && app.role !== role;

  useEffect(() => {
    if (wrongRole) router.replace(app.role === 'child' ? '/' : '/grownups');
  }, [wrongRole, app.role, router]);

  if (app.status === 'error') {
    return (
      <StatusPage mood="think">
        <p className="status-text" role="alert">{t('app.loadFailed')}</p>
        <button type="button" className="cta cta-primary" onClick={app.load}>{t('app.retry')}</button>
      </StatusPage>
    );
  }
  if (app.status !== 'ready' || wrongRole) {
    return (
      <StatusPage>
        <p className="status-text" role="status">{t('common.loading')}</p>
      </StatusPage>
    );
  }
  return children;
}
