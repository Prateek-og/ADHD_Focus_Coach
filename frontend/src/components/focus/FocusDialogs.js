'use client';
/** The three questions Focus can ask: what is tricky, still there, all done? */
import { useT } from '@/i18n';
import Dialog from '@/components/ui/Dialog';
import Buddy from '@/components/buddy/Buddy';
import { STUCK_REASONS } from '@/lib/focusSession';

export function StuckDialog({ open, onClose, onPick }) {
  const t = useT();
  return (
    <Dialog open={open} onClose={onClose} title={t('session.stuckTitle')}>
      <div className="opt-list">
        {STUCK_REASONS.map((r) => (
          <button key={r} type="button" className="opt-btn" onClick={() => onPick(r)}>{t(`session.reason.${r}`)}</button>
        ))}
      </div>
      <button type="button" className="cta cta-secondary cta--56 w100" onClick={onClose}>{t('session.never')}</button>
    </Dialog>
  );
}

export function IdleDialog({ open, onResume, onBreak, breaksLeft }) {
  const t = useT();
  return (
    <Dialog open={open} onClose={onResume} title={t('session.idleTitle')}>
      <div className="dlg-buddy"><Buddy mood="rest" size={110} /></div>
      <p className="dlg-text">{t('session.idleBody')}</p>
      <button type="button" className="cta cta-primary cta--60 w100" onClick={onResume}>{t('session.idleResume')}</button>
      {breaksLeft !== 0 && (
        <button type="button" className="cta cta-secondary cta--56 w100" onClick={onBreak}>{t('session.break')}</button>
      )}
    </Dialog>
  );
}

export function FinishDialog({ open, onClose, onYes, openCount }) {
  const t = useT();
  return (
    <Dialog open={open} onClose={onClose} title={t('session.finishTitle')}>
      <p className="dlg-text">{openCount === 1 ? t('session.finishBodyOne') : t('session.finishBody', { n: openCount })}</p>
      <button type="button" className="cta cta-primary cta--60 w100" onClick={onYes}>{t('session.finishYes')}</button>
      <button type="button" className="cta cta-secondary cta--56 w100" onClick={onClose}>{t('session.finishNo')}</button>
    </Dialog>
  );
}
