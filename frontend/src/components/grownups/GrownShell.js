'use client';
/**
 * The caregiver's frame (docs/design/v2 Laptop-Grownups / Mobile-Grownups):
 * a dark sidebar at 1024 px and up; below that a dark header with a Lock
 * button, with the sections as pills on tablets (768 to 1023 px) and as a
 * fixed bottom tab bar on phones (under 768 px). All are in the page; CSS
 * shows the right ones. "Lock and exit" hands the device to a child (a PIN is
 * created first if there is none). After "Forgot PIN?" on the child's Lock
 * screen and the password sign-in, it asks for a new PIN once. The caregiver's
 * own language is changed only in Settings ("Your language").
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useT } from '@/i18n';
import Icon from '@/components/Icon';
import Buddy from '@/components/buddy/Buddy';
import GrownData, { useGrown } from './GrownData';
import { takePinReset } from '@/lib/accountSwitch';
import { HandOverDialog, PinDialog } from './GrownDialogs';
import ConsentDialog from './ConsentDialog';
import { useApp } from '@/components/app/AppProvider';
import { consentNeeded } from '@/lib/privacy';

export const GROWN_NAV = [
  { href: '/', key: 'grown.nav.overview', icon: 'home' },
  { href: '/tasks', key: 'grown.nav.tasks', icon: 'list' },
  { href: '/settings', key: 'grown.nav.settings', icon: 'settings' },
];

function Frame({ children }) {
  const t = useT();
  const path = usePathname() || '/';
  const grown = useGrown();
  const app = useApp();
  const [dialog, setDialog] = useState(null); // 'handover' | 'reset' | null
  const lock = () => setDialog('handover');
  // Back from "Forgot PIN?": the grown-up has signed in with the password; now a new PIN.
  useEffect(() => { if (takePinReset(sessionStorage)) setDialog('reset'); }, []);
  return (
    <div className="gshell">
      <nav className="gnav" aria-label={t('grown.area')}>
        <div className="gnav-brand"><Buddy size={44} still /><span>{t('grown.area')}</span></div>
        {GROWN_NAV.map((n) => (
          <Link key={n.href} href={n.href} className="gnav-item" aria-current={path === n.href ? 'page' : undefined}>
            <Icon name={n.icon} size={24} />{t(n.key)}
          </Link>
        ))}
        <div className="grow" />
        <Link href="/privacy" className="gnav-small" target="_blank" rel="noopener"><Icon name="shield" size={20} />{t('privacy.link')}</Link>
        <button type="button" className="gnav-lock" onClick={lock}><Icon name="lock" size={22} />{t('grown.lockExit')}</button>
      </nav>
      <div className="gmain-wrap">
        <header className="ghead">
          <div className="ghead-row">
            <div className="ghead-brand"><Buddy size={32} still /><span>{t('grown.area')}</span></div>
            <button type="button" className="ghead-lock" onClick={lock}><Icon name="lock" size={18} />{t('grown.lock')}</button>
          </div>
          <nav className="gpills" aria-label={t('grown.area')}>
            {GROWN_NAV.map((n) => (
              <Link key={n.href} href={n.href} className="gpill" aria-current={path === n.href ? 'page' : undefined}>{t(n.key)}</Link>
            ))}
          </nav>
        </header>
        <main className="gmain" id="main">{children}</main>
        <nav className="gtabs" aria-label={t('grown.area')}>
          {GROWN_NAV.map((n) => (
            <Link key={n.href} href={n.href} className="gtab" aria-current={path === n.href ? 'page' : undefined}>
              <Icon name={n.icon} size={24} /><span>{t(n.key)}</span>
            </Link>
          ))}
        </nav>
      </div>
      <HandOverDialog open={dialog === 'handover'} onClose={() => setDialog(null)} />
      <PinDialog open={dialog === 'reset' && !consentNeeded(app.consent)} mode="reset" onClose={() => setDialog(null)} onSaved={grown.loadPin} />
      <ConsentDialog />
    </div>
  );
}

export default function GrownShell({ children }) {
  return <GrownData><Frame>{children}</Frame></GrownData>;
}
