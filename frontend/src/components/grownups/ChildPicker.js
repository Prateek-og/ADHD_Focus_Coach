'use client';
/** Which child the Grown-up area shows; only there when there is more than one. */
import { useId } from 'react';
import { useT } from '@/i18n';
import { useApp } from '@/components/app/AppProvider';

export default function ChildPicker() {
  const t = useT();
  const app = useApp();
  const id = useId();
  if ((app.children || []).length < 2) return null;
  return (
    <div className="g-picker">
      <label htmlFor={id}>{t('grown.pickChild')}</label>
      <select id={id} className="g-input" value={String(app.child?.id ?? '')} onChange={(e) => app.selectChild(e.target.value)}>
        {app.children.map((c) => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
      </select>
    </div>
  );
}
