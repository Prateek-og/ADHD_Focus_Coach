'use client';
/**
 * The caregiver's view of what the child typed and what Buddy remembers
 * (backend: app/api/alert_routes.py, app/api/memory_routes.py):
 * - AlertBanner: urgent notes not read yet, with the helplines, on top of the Overview;
 * - WorthALookCard: every note that needed a look, to mark read, "not a worry" or delete;
 * - MemoriesCard: "What your buddy remembers", each item can be deleted, or all of them.
 * A failed action is said, never hidden.
 */
import { useState } from 'react';
import { useT, useLanguage, dateLocale } from '@/i18n';
import { useApp } from '@/components/app/AppProvider';
import {
  markAlertSeen, markAlertNotAWorry, deleteAlert, deleteMemory, forgetMemories,
} from '@/lib/api';
import { showDateTime } from '@/lib/dates';
import { alertSourceKey, memorySourceKey, openUrgent, stepSizeKey } from '@/lib/grownups';
import Icon from '@/components/Icon';
import { useGrown } from './GrownData';
import { ConfirmDialog } from './GrownDialogs';
import { Card } from './GrownParts';

/** Run an alert action, then reload the alerts; false when it failed. */
function useAlertAction() {
  const app = useApp();
  const grown = useGrown();
  return async (fn, alert) => {
    try {
      await fn(app.getToken, app.child.id, alert.id);
      await grown.loadAlerts();
      return true;
    } catch (err) {
      console.warn('Alert action failed:', err.message);
      return false;
    }
  };
}

function Quote({ alert }) {
  const t = useT();
  const lang = useLanguage();
  return (
    <>
      <blockquote className="g-quote">{alert.text}</blockquote>
      <div className="g-row-sub">{t('grown.alert.wrote')} · {showDateTime(alert.created_at, dateLocale(lang))}</div>
    </>
  );
}

export function AlertBanner() {
  const t = useT();
  const grown = useGrown();
  const act = useAlertAction();
  const [failed, setFailed] = useState(false);
  const open = openUrgent(grown.alerts.list);
  if (!open.length) return null;
  const run = async (fn, alert) => setFailed(!(await act(fn, alert)));
  return (
    <section className="g-alert" role="alert" aria-labelledby="g-alert-title">
      <h2 className="g-alert-title" id="g-alert-title"><Icon name="bell" size={22} />{t('grown.alert.bannerTitle')}</h2>
      <p className="g-alert-body">{t('grown.alert.bannerBody')}</p>
      <ul className="g-list">
        {open.map((a) => (
          <li key={a.id} className="g-alert-item">
            <Quote alert={a} />
            <div className="g-actions g-actions--start">
              <button type="button" className="g-btn g-btn--dark" onClick={() => run(markAlertSeen, a)}>{t('grown.alert.seen')}</button>
              <button type="button" className="g-btn" onClick={() => run(markAlertNotAWorry, a)}>{t('grown.alert.notWorry')}</button>
            </div>
          </li>
        ))}
      </ul>
      {grown.alerts.helplines && <p className="g-alert-help">{grown.alerts.helplines}</p>}
      {failed && <p className="g-note" role="status">{t('grown.alert.failed')}</p>}
    </section>
  );
}

export function WorthALookCard() {
  const t = useT();
  const grown = useGrown();
  const act = useAlertAction();
  const [failed, setFailed] = useState(false);
  const [del, setDel] = useState(null);
  const { status, list, helplines } = grown.alerts;
  const run = async (fn, alert) => setFailed(!(await act(fn, alert)));
  return (
    <Card title={t('grown.look.title')} sub={t('grown.look.sub')}>
      {status === 'error' && <p className="g-note">{t('grown.look.failed')}</p>}
      {status === 'ready' && !list.length && <p className="g-note">{t('grown.look.empty')}</p>}
      {list.length > 0 && (
        <ul className="g-list">
          {list.map((a) => (
            <li key={a.id} className="g-row g-look-row">
              <div className="grow">
                <div className="g-look-tags">
                  <span className={`g-chip ${a.level === 'urgent' ? 'g-chip--hard' : 'g-chip--okay'}`}>{t(`grown.look.${a.level}`)}</span>
                  <span className="g-chip g-chip--none">{t(`grown.look.status.${a.status}`)}</span>
                </div>
                <Quote alert={a} />
                {alertSourceKey(a) && <div className="g-row-sub">{t(alertSourceKey(a))}</div>}
                <div className="g-actions g-actions--start">
                  {a.status === 'new' && <button type="button" className="g-link" onClick={() => run(markAlertSeen, a)}>{t('grown.alert.seen')}</button>}
                  {a.status !== 'not_a_worry' && <button type="button" className="g-link" onClick={() => run(markAlertNotAWorry, a)}>{t('grown.alert.notWorry')}</button>}
                  <button type="button" className="g-link" onClick={() => setDel(a)}>{t('grown.alert.delete')}</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {list.some((a) => a.level === 'urgent') && helplines && <p className="g-note">{helplines}</p>}
      {failed && <p className="g-note" role="status">{t('grown.alert.failed')}</p>}
      <ConfirmDialog
        open={Boolean(del)} title={t('grown.alert.deleteTitle')} body={t('grown.alert.deleteBody')}
        yes={t('grown.alert.delete')} danger onClose={() => setDel(null)}
        onYes={async () => { const ok = await act(deleteAlert, del); setFailed(!ok); setDel(null); }}
      />
    </Card>
  );
}

export function MemoriesCard() {
  const t = useT();
  const lang = useLanguage();
  const app = useApp();
  const grown = useGrown();
  const [failed, setFailed] = useState(false);
  const [forgetOpen, setForgetOpen] = useState(false);
  const { status, items, stepSize } = grown.memories;
  const size = stepSizeKey(stepSize);

  const forget = async (id = null) => {
    try {
      if (id == null) await forgetMemories(app.getToken, app.child.id);
      else await deleteMemory(app.getToken, app.child.id, id);
      setFailed(false);
    } catch (err) {
      console.warn('Could not forget:', err.message);
      setFailed(true);
    }
    await grown.loadMemories();
  };

  return (
    <Card
      title={t('grown.mem.title')} sub={t('grown.mem.sub')}
      aside={items.length ? <button type="button" className="g-link" onClick={() => setForgetOpen(true)}>{t('grown.mem.forgetAll')}</button> : null}
    >
      {size && <p className="g-mem-size">{t(size)}</p>}
      {status === 'error' && <p className="g-note">{t('grown.mem.failed')}</p>}
      {status === 'ready' && !items.length && <p className="g-note">{t('grown.mem.empty')}</p>}
      {items.length > 0 && (
        <ul className="g-list">
          {items.map((m) => (
            <li key={m.id} className="g-row">
              <div className="grow">
                <div className="g-row-title">{m.text}</div>
                <div className="g-row-sub">{t(memorySourceKey(m))} · {showDateTime(m.created_at, dateLocale(lang))}</div>
              </div>
              <button type="button" className="g-icon g-icon--danger" onClick={() => forget(m.id)}
                aria-label={t('grown.mem.delete', { text: m.text })}>
                <Icon name="trash" size={20} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {items.some((m) => m.source === 'answers') && <p className="g-note">{t('grown.mem.answersNote')}</p>}
      {failed && <p className="g-note" role="status">{t('grown.mem.forgetFailed')}</p>}
      <ConfirmDialog
        open={forgetOpen} title={t('grown.mem.forgetTitle')} body={t('grown.mem.forgetBody')}
        yes={t('grown.mem.forgetAll')} danger onClose={() => setForgetOpen(false)}
        onYes={async () => { await forget(); setForgetOpen(false); }}
      />
    </Card>
  );
}
