'use client';
/**
 * Market (docs/design/v2 Laptop-Market / Mobile-Market): things for the
 * buddy that unlock with points (levels from GET /market), and the buddy
 * characters the old Market offered, in the same card style.
 */
import { useT } from '@/i18n';
import { useApp } from '@/components/app/AppProvider';
import Icon from '@/components/Icon';
import Buddy from '@/components/buddy/Buddy';
import { PointsPill } from '@/components/ui/bits';
import { useWide } from '@/lib/useMedia';
import { setAvatar, useAvatar } from '@/lib/avatar';
import { COLLECTIBLES, getCollectible } from '@/lib/collectibles';
import { CLOSET_ORDER, collectibleOf, marketItem, toggleWear } from '@/lib/closet';

// Tile colours from the design (cap, scarf, glasses); the bow tie gets the green one.
const TILE = {
  cap: ['#E3F1FF', '#0B5C8C'],
  scarf: ['#FFE7D6', '#9A3412'],
  glasses: ['#F1E9FF', '#5B3FA8'],
  bow: ['#E3F6D8', '#2F6B00'],
};

function Price({ cost }) {
  const t = useT();
  return (
    <div className="m-price">
      <Icon name="star" size={18} color="#B8650A" />
      {cost ? <><span aria-hidden="true">{cost}</span><span className="sr-only">{t('me.points', { n: cost })}</span></> : t('market.free')}
    </div>
  );
}

function AccessoryCard({ item, avatar, wide }) {
  const t = useT();
  const [bg, ink] = TILE[item.id];
  const name = t(`accessory.${item.id}.name`);
  const character = t(getCollectible(collectibleOf(avatar)).nameKey);
  let action;
  if (item.state === 'unknown') {
    action = <button type="button" className="m-act m-act--off" disabled>{t('market.unavailable')}</button>;
  } else if (item.state === 'locked') {
    action = (
      <button type="button" className="m-act m-act--off" disabled>
        {item.missing === 1 ? t('market.moreOne') : t('market.more', { n: item.missing })}
      </button>
    );
  } else if (item.state === 'notFor') {
    action = <button type="button" className="m-act m-act--off" disabled>{t('market.notFor', { name: character })}</button>;
  } else {
    const on = item.state === 'wearing';
    action = (
      <button
        type="button" className={`m-act ${on ? 'm-act--on' : 'm-act--go'}`} aria-pressed={on}
        onClick={() => setAvatar({ accessory: toggleWear(avatar, item.id) })}
      >
        {on ? t('market.wearing') : t('market.wear')}
      </button>
    );
  }
  return (
    <li className="m-card">
      <div className={`tile ${wide ? 'tile--100' : 'tile--64'}`} style={{ background: bg }}>
        <Icon name={item.id} size={wide ? 52 : 33} color={ink} />
      </div>
      <div className="m-name">{name}</div>
      {item.cost !== null && <Price cost={item.cost} />}
      {action}
    </li>
  );
}

function BuddyCard({ c, avatar, wide }) {
  const t = useT();
  const id = c.id === 'none' ? 'buddy' : c.id;
  const on = avatar.character === id;
  return (
    <li className="m-card">
      <div className={`tile ${wide ? 'tile--100' : 'tile--64'} m-buddy-tile`}>
        <Buddy size={wide ? 92 : 60} character={id} />
      </div>
      <div className="m-name">{t(c.nameKey)}</div>
      <Price cost={0} />
      <button
        type="button" className={`m-act ${on ? 'm-act--on' : 'm-act--go'}`} aria-pressed={on}
        onClick={() => setAvatar({ character: id })}
      >
        {on ? t('market.chosen') : t('market.choose')}
      </button>
    </li>
  );
}

export default function MarketScreen() {
  const t = useT();
  const app = useApp();
  const wide = useWide();
  const avatar = useAvatar();
  const items = CLOSET_ORDER.map((id) => marketItem(avatar, app.points, id, app.unlockLevels));

  return (
    <div className={`market ${wide ? 'market--wide' : 'market--narrow'}`}>
      <header className="page-head">
        <div>
          <h1 className="h-page">{t('nav.market')}</h1>
          {wide && <div className="page-sub">{t('market.sub')}</div>}
        </div>
        <PointsPill points={app.points} />
      </header>
      <section className="m-section" aria-labelledby="m-acc">
        <div>
          <h2 className="h-section m-h2" id="m-acc">{t('market.forBuddy')}</h2>
          <div className="m-sub">{t('market.forBuddySub')}</div>
        </div>
        <ul className="m-grid">
          {items.map((it) => <AccessoryCard key={it.id} item={it} avatar={avatar} wide={wide} />)}
        </ul>
      </section>
      <section className="m-section" aria-labelledby="m-buddies">
        <div>
          <h2 className="h-section m-h2" id="m-buddies">{t('market.buddies')}</h2>
          <div className="m-sub">{t('market.buddiesSub')}</div>
        </div>
        <ul className="m-grid">
          {COLLECTIBLES.map((c) => <BuddyCard key={c.id} c={c} avatar={avatar} wide={wide} />)}
        </ul>
      </section>
      <div className="m-info">
        <Icon name="star" size={28} color="#B8650A" />
        <span>{t('market.info')}</span>
      </div>
    </div>
  );
}
