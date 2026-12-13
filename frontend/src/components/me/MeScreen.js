'use client';
/**
 * Me (docs/design/v2 Laptop-Me / Mobile-Me): the buddy wearing its
 * accessory, the closet, points and streak; plus the rewards list the old
 * Me screen had. On mobile, "For grown-ups" is here (the PIN screen).
 */
import { useT } from '@/i18n';
import { useApp } from '@/components/app/AppProvider';
import Link from 'next/link';
import Icon from '@/components/Icon';
import Buddy, { MOOD } from '@/components/buddy/Buddy';
import { PointsPill, StreakCard } from '@/components/ui/bits';
import { useWide } from '@/lib/useMedia';
import { useAvatar, wornLook } from '@/lib/avatar';
import { REWARDS, rewardState } from '@/lib/closet';
import Closet from './Closet';
import BuddyPicker from './BuddyPicker';

function pointsText(t, n) {
  return n === 1 ? t('me.pointOne') : t('me.points', { n });
}

function PointsCard({ points }) {
  const t = useT();
  return (
    <section className="me-card me-points">
      <div className="tile tile--60" style={{ background: '#FFE7C2' }}>
        <Icon name="star" size={34} color="#B8650A" />
      </div>
      <div>
        <div className="me-points-n">{pointsText(t, points)}</div>
        <div className="muted-16">{t('me.pointsBody')}</div>
      </div>
    </section>
  );
}

/** What is still to do for a reward, in the reward's own unit. */
function rewardTodo(t, r, s) {
  if (r.counts === 'points') return pointsText(t, r.goal);
  if (r.counts === 'steps') return t('me.reward.todo.firstStep');
  return t(`me.reward.todo.${r.counts}`, { have: s.have, goal: s.goal });
}

function Rewards({ summary }) {
  const t = useT();
  return (
    <section className="me-card" aria-labelledby="rewards-title">
      <h2 className="h-section" id="rewards-title">{t('me.rewards')}</h2>
      <ul className="rewards">
        {REWARDS.map((r) => {
          const s = rewardState(r, summary);
          const got = s.got;
          return (
            <li key={r.key} className={`reward${got ? ' reward--got' : ''}`} data-reward={r.id} data-earned={got}>
              <span className="tile tile--44 reward-tile"><Icon name={r.icon} size={22} /></span>
              <span className="grow">{t(r.key)}</span>
              <span className={`pill pill--sm ${got ? 'pill--done' : 'pill--later'}`}>
                {got ? <><Icon name="check" size={16} />{t('me.rewardEarned')}</> : rewardTodo(t, r, s)}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function MeScreen() {
  const t = useT();
  const app = useApp();
  const wide = useWide();
  const avatar = useAvatar();
  const look = wornLook(avatar, app.points, app.unlockLevels);
  const streakLine = app.streak === 1 ? t('today.streak.oneDay') : t('today.streak.days', { n: app.streak });

  if (wide) {
    return (
      <div className="me me--wide">
        <header className="page-head">
          <div>
            <h1 className="h-page">{t('nav.me')}</h1>
            <div className="page-sub">{t('me.sub')}</div>
          </div>
          <PointsPill points={app.points} />
        </header>
        <div className="me-cols">
          <div className="me-left">
            <section className="me-buddy">
              <Buddy mood={MOOD.idle} size={250} character={look.character} accessories={look.accessories} />
              <div className="me-buddy-title">{t('me.buddy')}</div>
            </section>
            <div className="me-card"><BuddyPicker avatar={avatar} /></div>
            <div className="me-card"><Closet avatar={avatar} points={app.points} levels={app.unlockLevels} wide /></div>
          </div>
          <div className="me-right">
            <div className="me-grid">
              <PointsCard points={app.points} />
              <StreakCard streak={app.streak} />
            </div>
            <Rewards summary={app.summary} />
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="me me--narrow">
      <header className="page-head">
        <h1 className="h-page">{t('nav.me')}</h1>
        <PointsPill points={app.points} />
      </header>
      <section className="me-buddy me-buddy--row">
        <Buddy mood={MOOD.idle} size={128} character={look.character} accessories={look.accessories} />
        <div className="min0 me-buddy-text">
          <div className="me-buddy-title">{t('me.buddy')}</div>
          <div className="me-buddy-sub">{pointsText(t, app.points)} · {app.streak ? streakLine : t('today.streak.none')}</div>
        </div>
      </section>
      <BuddyPicker avatar={avatar} />
      <Closet avatar={avatar} points={app.points} levels={app.unlockLevels} />
      <Rewards summary={app.summary} />
      <Link href="/lock" className="cta cta-secondary cta--56">
        <Icon name="lock" size={22} />{t('nav.grownups')}
      </Link>
    </div>
  );
}
