'use client';
/** The child's mute button (Today, Focus, Done). Saved per child on the API. */
import { useT } from '@/i18n';
import Icon from '@/components/Icon';
import { useSound } from './SoundProvider';

export default function SoundToggle({ className = '' }) {
  const t = useT();
  const sound = useSound();
  if (!sound.active) return null;
  const label = sound.on ? t('sound.turnOff') : t('sound.turnOn');
  return (
    <span className={`sound-toggle ${className}`}>
      <button type="button" className="sound-btn" onClick={sound.toggle} disabled={sound.saving}
        aria-label={label} title={label} data-sound="none" data-sound-on={sound.on}>
        <Icon name={sound.on ? 'sound' : 'soundOff'} size={24} />
      </button>
      {sound.failed && <span className="sound-failed" role="alert">{t('sound.failed')}</span>}
    </span>
  );
}
