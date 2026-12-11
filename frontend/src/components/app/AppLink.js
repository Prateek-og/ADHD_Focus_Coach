'use client';
/**
 * A link inside the app. While Phase 3 is in progress, screens that are not
 * rebuilt yet open the old, working screen instead (INTERIM below), with a
 * full page load so the old styles never mix with the new ones. Each screen's
 * commit removes its line; when INTERIM is empty this is a plain next/link.
 */
import Link from 'next/link';

export const INTERIM = {
  '/focus': '/classic?screen=focus',
  '/me': '/classic?screen=me',
  '/market': '/classic?screen=market',
  // The child's way back to the caregiver: the old PIN dialog.
  '/lock': '/classic?switch=1',
};
// Old pages that still exist under their own address.
const INTERIM_PREFIXES = ['/focus/'];

/** Where `href` really goes now, and whether it needs a full page load. */
export function resolveHref(href) {
  if (INTERIM[href]) return { href: INTERIM[href], hard: true };
  if (INTERIM_PREFIXES.some((p) => href.startsWith(p))) return { href, hard: true };
  return { href, hard: false };
}

export default function AppLink({ href, children, ...props }) {
  const to = resolveHref(href);
  if (to.hard) return <a href={to.href} {...props}>{children}</a>;
  return <Link href={to.href} {...props}>{children}</Link>;
}
