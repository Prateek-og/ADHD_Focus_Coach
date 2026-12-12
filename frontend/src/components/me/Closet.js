'use client';
/** Buddy's closet: the accessories this character can wear now (toggle buttons). */
import { useT } from '@/i18n';
import Icon from '@/components/Icon';
import Link from 'next/link';
import { getCollectible } from '@/lib/collectibles';
import { closetItems, collectibleOf, moreInMarket, toggleWear } from '@/lib/closet';
import { setAvatar } from '@/lib/avatar';

export default function Closet({ avatar, points, levels, wide }) {
  const t = useT();
  const items = closetItems(avatar, points, levels);
  const character = getCollectible(collectibleOf(avatar));
  return (
    <section className={`closet${wide ? ' closet--wide' : ''}`} aria-labelledby="closet-title">
      <h2 className="h-section" id="closet-title">{t('me.closet')}</h2>
      {items.length ? (
        <>
          <p className="sr-only">{t('me.closetHint')}</p>
          <div className="closet-row" role="group" aria-labelledby="closet-title">
            {items.map((it) => (
              <button
                key={it.id} type="button" className="closet-btn" aria-pressed={it.on}
                onClick={() => setAvatar({ accessory: toggleWear(avatar, it.id) })}
              >
                <Icon name={it.id} size={36} />
                {t(`accessory.${it.id}.name`)}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="muted-16">{t('me.closetNone', { name: t(character.nameKey) })}</p>
      )}
      {moreInMarket(avatar, points, levels) && (
        <Link href="/market" className="link-btn closet-more"><Icon name="market" size={22} />{t('me.closetMore')}</Link>
      )}
    </section>
  );
}
