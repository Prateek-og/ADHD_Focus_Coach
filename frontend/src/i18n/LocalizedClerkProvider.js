'use client';
import { ClerkProvider } from '@clerk/nextjs';
import { useLanguage } from '@/i18n';
import clerkHindi from '@/i18n/locales/clerk-hi.mjs';

/** Clerk with its forms in the app's language; follows the language switch. */
export default function LocalizedClerkProvider({ children }) {
  const lang = useLanguage();
  return <ClerkProvider localization={lang === 'hi' ? clerkHindi : undefined}>{children}</ClerkProvider>;
}
