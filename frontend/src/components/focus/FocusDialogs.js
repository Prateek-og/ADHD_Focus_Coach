'use client';
/** The three questions Focus can ask: what is tricky, still there, all done? */
import { useT } from '@/i18n';
import Dialog from '@/components/ui/Dialog';
import Buddy, { MOOD } from '@/components/buddy/Buddy';
import { STUCK_REASONS } from '@/lib/focusSession';
import { SOUND_FOR } from '@/lib/sounds';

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

/** "Still there?": Buddy's still_there line (from the line pack, else fixed), then the question. */
export function IdleDialog({ open, onResume, onBreak, breaksLeft, line, mood = MOOD.wave, look = null }) {
  const t = useT();
  return (
    <Dialog open={open} onClose={onResume} title={t('session.idleTitle')}>
      <div className="dlg-buddy">
        <Buddy mood={mood} size={110} character={look?.character} accessories={look?.accessories} saying={open ? line : null} />
      </div>
      {line && <p className="dlg-text">{line}</p>}
      <p className="dlg-text">{t('session.idleBody')}</p>
      <button type="button" className="cta cta-primary cta--60 w100" onClick={onResume}>{t('session.idleResume')}</button>
      {breaksLeft !== 0 && (
        <button type="button" className="cta cta-secondary cta--56 w100" onClick={onBreak} data-sound={SOUND_FOR.breakStart}>{t('session.break')}</button>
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
