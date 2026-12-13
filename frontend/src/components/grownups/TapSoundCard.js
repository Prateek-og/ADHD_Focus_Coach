'use client';
/**
 * Settings → "Button sounds": the caregiver's own soft tap on buttons in the
 * grown-up area (users.tap_sound, saved per caregiver, off by default). Turning
 * it on plays one tap to say so; turning it off is silent. A failed save puts
 * the setting back and says so. Never a sound on page load (src/lib/sounds.js).
 */
import { useState } from 'react';
import { useT } from '@/i18n';
import { useApp } from '@/components/app/AppProvider';
import { useSound } from '@/components/sound/SoundProvider';
import { updateMe } from '@/lib/api';
import { Card } from './GrownParts';

export default function TapSoundCard() {
  const t = useT();
  const app = useApp();
  const { tapNow } = useSound();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const on = app.tapSound === true;

  const change = async (next) => {
    setBusy(true);
    setFailed(false);
    app.setTapSound(next);
    if (next) tapNow();
    try {
      await updateMe(app.getToken, { tap_sound: next });
    } catch (err) {
      console.warn('Could not save the button sound setting:', err.message);
      app.setTapSound(!next);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={t('tapSound.title')}>
      <p className="g-note">{t('tapSound.body')}</p>
      <p className="tap-state" data-tap-sound={on ? 'on' : 'off'}>{t(on ? 'tapSound.isOn' : 'tapSound.isOff')}</p>
      {failed && <p className="g-error" role="alert">{t('tapSound.failed')}</p>}
      <div className="g-actions g-actions--start">
        {on
          ? <button type="button" className="g-btn" data-sound="none" onClick={() => change(false)} disabled={busy}>{t('tapSound.turnOff')}</button>
          : <button type="button" className="g-btn g-btn--dark" onClick={() => change(true)} disabled={busy}>{t('tapSound.turnOn')}</button>}
      </div>
    </Card>
  );
}
