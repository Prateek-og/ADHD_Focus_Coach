'use client';
/** Buddy's closet: the accessories unlocked so far (toggle buttons; one neck item at a time). */
import { useT } from '@/i18n';
import Icon from '@/components/Icon';
import Link from 'next/link';
import { closetItems, moreInMarket, toggleWear } from '@/lib/closet';
import { setAvatar } from '@/lib/avatar';
import { SOUND_FOR } from '@/lib/sounds';
import { getCharacter } from '@/lib/collectibles';

export default function Closet({ avatar, points, levels, wide }) {
  const t = useT();
  const items = closetItems(avatar, points, levels);
  return (
    <section className={`closet${wide ? ' closet--wide' : ''}`} aria-labelledby="closet-title">
      <h2 className="h-section" id="closet-title">{t('me.closet', { name: t(getCharacter(avatar.character).nameKey) })}</h2>
      {items.length ? (
        <>
          <p className="sr-only">{t('me.closetHint')}</p>
          <div className="closet-row" role="group" aria-labelledby="closet-title">
            {items.map((it) => (
              <button
                key={it.id} type="button" className="closet-btn" aria-pressed={it.on} data-sound={it.on ? SOUND_FOR.buttonTap : SOUND_FOR.wear}
                onClick={() => setAvatar({ accessories: toggleWear(avatar, it.id) })}
              >
                <Icon name={it.id} size={36} />
                {t(`accessory.${it.id}.name`)}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="muted-16">{t('me.closetNone')}</p>
      )}
      {moreInMarket(points, levels) && (
        <Link href="/market" className="link-btn closet-more"><Icon name="market" size={22} />{t('me.closetMore')}</Link>
      )}
    </section>
  );
}
