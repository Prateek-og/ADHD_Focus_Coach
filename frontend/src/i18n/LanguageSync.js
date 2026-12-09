'use client';
import { useEffect } from 'react';
import { useLanguage } from '@/i18n';

/** Keeps <html lang> in step with the chosen language (screen readers, fonts). */
export default function LanguageSync() {
  const lang = useLanguage();
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return null;
}
