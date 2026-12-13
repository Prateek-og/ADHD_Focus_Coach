'use client';
/**
 * "This week" on the Overview: a few short notes about the child's week, in
 * the caregiver's language (backend app/api/insight_routes.py). They state
 * only what the numbers show. The backend never waits for AI: the first look
 * may get notes from a template while the AI ones are written, so a template
 * answer is asked for once more a little later. Notes in another language
 * than the page are never shown: right after the caregiver switches language
 * the backend may still answer in the old one, so it is asked again shortly.
 */
import { useEffect, useState } from 'react';
import { useT, useLanguage, dateLocale } from '@/i18n';
import { useApp } from '@/components/app/AppProvider';
import { getInsights } from '@/lib/api';
import { showDay } from '@/lib/dates';
import { Card } from './GrownParts';

export const RECHECK_MS = 8000;
export const LANGUAGE_RETRY_MS = 1000;
export const LANGUAGE_TRIES = 5;

/** The notes to show: only those in the page's language. */
export const notesFor = (data, lang) => (data && data.language && data.language !== lang ? null : data);

export default function WeeklyNotes() {
  const t = useT();
  const lang = useLanguage();
  const app = useApp();
  const childId = app.child?.id;
  const [state, setState] = useState({ status: 'loading', data: null });

  useEffect(() => {
    if (!childId) return undefined;
    let off = false;
    let timer = null;
    const load = async (again, tries = 0) => {
      try {
        const data = await getInsights(app.getToken, childId);
        if (off) return;
        if (!notesFor(data, lang)) { // the new language is still being saved
          if (tries < LANGUAGE_TRIES) timer = setTimeout(() => load(again, tries + 1), LANGUAGE_RETRY_MS);
          else setState({ status: 'error', data: null });
          return;
        }
        setState({ status: 'ready', data });
        if (again && data?.source === 'template') timer = setTimeout(() => load(false), RECHECK_MS);
      } catch (err) {
        console.warn('Could not load the weekly notes:', err.message);
        if (!off) setState((s) => ({ ...s, status: s.data ? 'ready' : 'error' }));
      }
    };
    load(true);
    return () => { off = true; clearTimeout(timer); };
  }, [app.getToken, childId, lang]);

  const data = notesFor(state.data, lang);
  return (
    <Card
      title={t('grown.week.title')}
      sub={data?.week_start ? t('grown.week.since', { date: showDay(data.week_start, dateLocale(lang)) }) : null}
    >
      {state.status === 'error' && <p className="g-note">{t('grown.week.failed')}</p>}
      {data && !data.notes?.length && <p className="g-note">{t('grown.week.empty')}</p>}
      {data?.notes?.length > 0 && (
        <ul className="g-week">
          {data.notes.map((n, i) => <li key={i}>{n}</li>)}
        </ul>
      )}
      {data?.notes?.length > 0 && <p className="g-muted">{t(data.source === 'ai' ? 'grown.week.byAi' : 'grown.week.byTemplate')}</p>}
    </Card>
  );
}
