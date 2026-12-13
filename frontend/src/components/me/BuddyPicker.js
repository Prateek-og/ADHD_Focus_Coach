'use client';
/** Me: choose the buddy (all four are free). Each is shown as its still picture. */
import { useT } from '@/i18n';
import Buddy from '@/components/buddy/Buddy';
import { CHARACTERS } from '@/lib/collectibles';
import { setAvatar } from '@/lib/avatar';

export default function BuddyPicker({ avatar }) {
  const t = useT();
  return (
    <section className="buddy-pick" aria-labelledby="buddy-pick-title">
      <h2 className="h-section" id="buddy-pick-title">{t('me.pickBuddy')}</h2>
      <div className="buddy-pick-row" role="group" aria-labelledby="buddy-pick-title">
        {CHARACTERS.map((c) => (
          <button
            key={c.id} type="button" className="buddy-pick-btn" aria-pressed={avatar.character === c.id}
            onClick={() => setAvatar({ character: c.id })}
          >
            <Buddy size={64} character={c.id} still />
            <span>{t(c.nameKey)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
