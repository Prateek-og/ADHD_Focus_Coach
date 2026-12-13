'use client';
/**
 * Settings → "Sounds": one switch for the caregiver's sounds in the grown-up area (taps, the
 * task-saved ding, the setting-saved pop, the new-note ping). Saved per caregiver on the API
 * (users.sound_on), on by default. Switching on confirms with the pop; switching off is silent.
 * A failed save puts the switch back and says so.
 */
import { useState } from 'react';
import { useT } from '@/i18n';
import { useApp } from '@/components/app/AppProvider';
import { useSound } from '@/components/sound/SoundProvider';
import { updateMe } from '@/lib/api';
import { Card } from './GrownParts';

export default function SoundsCard() {
  const t = useT();
  const app = useApp();
  const { confirmOn } = useSound();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const on = app.soundOn !== false;

  const change = async () => {
    const next = !on;
    setBusy(true);
    setFailed(false);
    app.setSoundOn(next);
    if (next) confirmOn();
    try {
      await updateMe(app.getToken, { sound_on: next });
    } catch (err) {
      console.warn('Could not save the sound setting:', err.message);
      app.setSoundOn(!next);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={t('grownSound.title')}>
      <p className="g-note">{t('grownSound.body')}</p>
      <button type="button" role="switch" aria-checked={on} className="g-switch" data-sound="none" onClick={change} disabled={busy}>
        <span className="g-switch-label">{t('grownSound.switch')}</span>
        <span className="g-switch-state" aria-hidden="true">{t(on ? 'grownSound.on' : 'grownSound.off')}</span>
        <span className="g-switch-track" aria-hidden="true"><span className="g-switch-thumb" /></span>
      </button>
      {failed && <p className="g-error" role="alert">{t('grownSound.failed')}</p>}
    </Card>
  );
}
