'use client';
/**
 * The caregiver's frame (docs/design/v2 Laptop-Grownups / Mobile-Grownups):
 * a dark sidebar at 1024 px and up; below that a dark header with a Lock
 * button and the sections as pills. Both are in the page; CSS shows one.
 * "Lock and exit" hands the device to a child.
 */
import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useT } from '@/i18n';
import Icon from '@/components/Icon';
import Buddy from '@/components/buddy/Buddy';
import GrownData, { useGrown } from './GrownData';
import { HandOverDialog, PinDialog } from './GrownDialogs';

export const GROWN_NAV = [
  { href: '/', key: 'grown.nav.overview', icon: 'home' },
  { href: '/tasks', key: 'grown.nav.tasks', icon: 'list' },
  { href: '/settings', key: 'grown.nav.settings', icon: 'settings' },
];

function Frame({ children }) {
  const t = useT();
  const path = usePathname() || '/';
  const grown = useGrown();
  const [dialog, setDialog] = useState(null); // 'handover' | 'pin' | null
  const lock = () => setDialog('handover');
  return (
    <div className="gshell">
      <nav className="gnav" aria-label={t('grown.area')}>
        <div className="gnav-brand"><Buddy size={44} /><span>{t('grown.area')}</span></div>
        {GROWN_NAV.map((n) => (
          <Link key={n.href} href={n.href} className="gnav-item" aria-current={path === n.href ? 'page' : undefined}>
            <Icon name={n.icon} size={24} />{t(n.key)}
          </Link>
        ))}
        <div className="grow" />
        <button type="button" className="gnav-lock" onClick={lock}><Icon name="lock" size={22} />{t('grown.lockExit')}</button>
      </nav>
      <div className="gmain-wrap">
        <header className="ghead">
          <div className="ghead-row">
            <div className="ghead-brand"><Buddy size={36} /><span>{t('grown.area')}</span></div>
            <button type="button" className="ghead-lock" onClick={lock}><Icon name="lock" size={18} />{t('grown.lock')}</button>
          </div>
          <nav className="gpills" aria-label={t('grown.area')}>
            {GROWN_NAV.map((n) => (
              <Link key={n.href} href={n.href} className="gpill" aria-current={path === n.href ? 'page' : undefined}>{t(n.key)}</Link>
            ))}
          </nav>
        </header>
        <main className="gmain" id="main">{children}</main>
      </div>
      <HandOverDialog open={dialog === 'handover'} onClose={() => setDialog(null)} onSetPin={() => setDialog('pin')} />
      <PinDialog open={dialog === 'pin'} onClose={() => setDialog(null)} onSaved={grown.loadPin} />
    </div>
  );
}

export default function GrownShell({ children }) {
  return <GrownData><Frame>{children}</Frame></GrownData>;
}
