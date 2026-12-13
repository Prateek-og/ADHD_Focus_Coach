'use client';
/**
 * The child's frame: a sidebar with words at 1024 px and up, bottom tabs below
 * (docs/design/v2); on phones (under 768 px) also a slim top bar (logo, name,
 * the way to the grown-ups' Lock screen) and the tabs fixed to the bottom.
 * All are in the page; CSS shows the right ones. Focus and Done don't use
 * this frame: they hide all navigation.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useT } from '@/i18n';
import Icon from '@/components/Icon';
import Buddy from '@/components/buddy/Buddy';

export const CHILD_NAV = [
  { href: '/', key: 'nav.today', icon: 'today', match: (p) => p === '/' },
  { href: '/focus', key: 'nav.focus', icon: 'focus', match: (p) => p.startsWith('/focus') },
  { href: '/me', key: 'nav.me', icon: 'me', match: (p) => p === '/me' },
  { href: '/market', key: 'nav.market', icon: 'market', match: (p) => p === '/market' },
];

export default function ChildShell({ children }) {
  const t = useT();
  const path = usePathname() || '/';
  return (
    <div className="cshell">
      <nav className="cnav" aria-label={t('nav.main')}>
        <Link href="/" className="cnav-brand">
          <Buddy size={48} still />
          <span>{t('app.name')}</span>
        </Link>
        {CHILD_NAV.map((n) => {
          const on = n.match(path);
          return (
            <Link key={n.href} href={n.href} className="cnav-item" aria-current={on ? 'page' : undefined}>
              <Icon name={n.icon} size={28} />
              {t(n.key)}
            </Link>
          );
        })}
        <div className="cnav-spacer" />
        <Link href="/lock" className="cnav-grown">
          <Icon name="lock" size={24} />
          {t('nav.grownups')}
        </Link>
      </nav>
      <div className="cmain-wrap">
        <header className="ctop">
          <Link href="/" className="ctop-brand"><Buddy size={32} still /><span>{t('app.name')}</span></Link>
          <Link href="/lock" className="ctop-lock"><Icon name="lock" size={18} />{t('nav.grownups')}</Link>
        </header>
        <main className="cmain" id="main">{children}</main>
        <nav className="ctabs" aria-label={t('nav.main')}>
          {CHILD_NAV.map((n) => {
            const on = n.match(path);
            return (
              <Link key={n.href} href={n.href} className="ctab" aria-current={on ? 'page' : undefined}>
                <Icon name={n.icon} size={27} />
                <span>{t(n.key)}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
