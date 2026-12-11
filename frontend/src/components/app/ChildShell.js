'use client';
/**
 * The child's frame: a sidebar with words at 1024 px and up, bottom tabs below
 * (docs/design/v2). Both are in the page; CSS shows one. Focus and Done don't
 * use this frame: they hide all navigation.
 */
import AppLink from './AppLink';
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
        <AppLink href="/" className="cnav-brand">
          <Buddy size={48} />
          <span>{t('app.name')}</span>
        </AppLink>
        {CHILD_NAV.map((n) => {
          const on = n.match(path);
          return (
            <AppLink key={n.href} href={n.href} className="cnav-item" aria-current={on ? 'page' : undefined}>
              <Icon name={n.icon} size={28} />
              {t(n.key)}
            </AppLink>
          );
        })}
        <div className="cnav-spacer" />
        <AppLink href="/lock" className="cnav-grown">
          <Icon name="lock" size={24} />
          {t('nav.grownups')}
        </AppLink>
      </nav>
      <div className="cmain-wrap">
        <main className="cmain" id="main">{children}</main>
        <nav className="ctabs" aria-label={t('nav.main')}>
          {CHILD_NAV.map((n) => {
            const on = n.match(path);
            return (
              <AppLink key={n.href} href={n.href} className="ctab" aria-current={on ? 'page' : undefined}>
                <Icon name={n.icon} size={27} />
                <span>{t(n.key)}</span>
              </AppLink>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
