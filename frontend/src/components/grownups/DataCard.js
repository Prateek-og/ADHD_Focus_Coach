'use client';
/** Settings → Your data: download it all (JSON), or delete the account for good (after a confirm step). */
import { useState } from 'react';
import { useT } from '@/i18n';
import Dialog from '@/components/ui/Dialog';
import { useApp } from '@/components/app/AppProvider';
import { deleteMyAccount, exportMyData } from '@/lib/api';
import { Card } from './GrownParts';
import { ErrorLine } from './GrownDialogs';

function save(data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'focus-buddy-data.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function DataCard() {
  const t = useT();
  const app = useApp();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const [sure, setSure] = useState(false);
  const download = async () => {
    setBusy('download');
    setError('');
    try { save(await exportMyData(app.getToken)); } catch (err) {
      console.warn('Could not export the data:', err.message);
      setError(t('data.downloadFailed'));
    } finally { setBusy(''); }
  };
  const remove = async () => {
    setBusy('delete');
    setError('');
    try {
      await deleteMyAccount(app.getToken);
      await app.signOutTo('/login?deleted=1');
    } catch (err) {
      console.warn('Could not delete the account:', err.message);
      setError(t('data.deleteFailed'));
      setBusy('');
    }
  };
  const close = () => { if (busy !== 'delete') { setAsking(false); setSure(false); setError(''); } };
  return (
    <Card title={t('data.title')}>
      <p className="g-note">{t('data.body')}</p>
      <p><a className="g-link" href="/privacy" target="_blank" rel="noopener">{t('privacy.link')}</a></p>
      {!asking && <ErrorLine text={error} />}
      <div className="g-actions g-actions--start">
        <button type="button" className="g-btn" onClick={download} disabled={Boolean(busy)}>
          {busy === 'download' ? t('data.downloading') : t('data.download')}
        </button>
        <button type="button" className="g-btn g-btn--danger" onClick={() => setAsking(true)} disabled={Boolean(busy)}>{t('data.delete')}</button>
      </div>
      <Dialog open={asking} onClose={close} title={t('data.deleteTitle')} tone="grown">
        <p className="g-note">{t('data.deleteBody')}</p>
        <label className="consent-check">
          <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
          <span>{t('data.deleteCheck')}</span>
        </label>
        <ErrorLine text={error} />
        <div className="g-actions">
          <button type="button" className="g-btn" onClick={close} autoFocus>{t('common.cancel')}</button>
          <button type="button" className="g-btn g-btn--danger" onClick={remove} disabled={!sure || busy === 'delete'}>
            {busy === 'delete' ? t('data.deleting') : t('data.deleteYes')}
          </button>
        </div>
      </Dialog>
    </Card>
  );
}
