'use client';
/**
 * Today (child): the next task with its steps, today's path, Buddy, points and
 * streak. Laptop and mobile have their own layout (docs/design/v2).
 */
import { useEffect, useState } from 'react';
import { useLanguage, useT, dateLocale } from '@/i18n';
import Icon from '@/components/Icon';
import Buddy, { MOOD } from '@/components/buddy/Buddy';
import { useApp } from '@/components/app/AppProvider';
import { PointsPill, SpeechBubble, StreakCard } from '@/components/ui/bits';
import { useAvatar, wornLook } from '@/lib/avatar';
import { useWide } from '@/lib/useMedia';
import { getBuddyToday } from '@/lib/api';
import { moodNumber } from '@/lib/buddyMoods';
import { isDone, nextTask, orderTasks, partOfDay, todayBuddyLine } from '@/lib/tasks';
import NowCard from './NowCard';
import TodayPath from './TodayPath';
import SoundToggle from '@/components/sound/SoundToggle';
import PickTaskDialog from './PickTaskDialog';

/** Shown in place of the task card when there is nothing left to start. */
function RestCard({ empty }) {
  const t = useT();
  return (
    <section className="now-card now-card--rest">
      <h2 className="now-title">{t(empty ? 'today.emptyTitle' : 'today.allDoneTitle')}</h2>
      <p className="muted-16">{t(empty ? 'today.emptyBody' : 'today.allDoneBody')}</p>
    </section>
  );
}

export default function TodayScreen() {
  const t = useT();
  const lang = useLanguage();
  const wide = useWide();
  const app = useApp();
  const avatar = wornLook(useAvatar(), app.points, app.unlockLevels);
  const [picking, setPicking] = useState(false);
  const [hardDay, setHardDay] = useState(null); // Buddy's hard_day line after 2+ hard tasks today

  useEffect(() => {
    if (app.role !== 'child') return undefined;
    let off = false;
    getBuddyToday(app.getToken)
      .then((r) => { if (!off) setHardDay(r?.hard_day && r.line?.text ? r.line : null); })
      .catch((err) => console.warn('Could not check for a hard day:', err.message));
    return () => { off = true; };
  }, [app.role, app.getToken, app.tasks]);

  const tasks = orderTasks(app.tasks);
  const done = tasks.filter(isDone).length;
  const now = nextTask(tasks, app.pickedId);
  const others = tasks.filter((x) => !isDone(x) && x !== now).length;
  const usual = todayBuddyLine(tasks, now);
  const words = hardDay ? hardDay.text : t(usual.key, usual.vars);
  const mood = hardDay ? moodNumber(hardDay.mood) : tasks.length && !now ? MOOD.happy : MOOD.wave;
  const name = app.child?.name || '';
  const day = new Date().toLocaleDateString(dateLocale(lang), { weekday: 'long' });

  const card = now
    ? <NowCard task={now} steps={app.steps[now.id]} wide={wide} />
    : <RestCard empty={!tasks.length} />;
  const pick = others > 0 && (
    <button type="button" className="link-btn" onClick={() => setPicking(true)}>
      <Icon name="list" size={22} />
      {t('today.pick')}
    </button>
  );
  const dialog = (
    <PickTaskDialog
      open={picking}
      onClose={() => setPicking(false)}
      tasks={tasks}
      now={now}
      onPick={(id) => { app.setPickedId(id); setPicking(false); }}
    />
  );

  if (wide) {
    return (
      <div className="today today--wide">
        <header className="page-head">
          <div>
            <h1 className="h-page">{t(`today.greeting.${partOfDay()}`, { name })}</h1>
            <div className="page-sub">{t('today.dayLine', { day, done, total: tasks.length })}</div>
          </div>
          <div className="head-end"><SoundToggle /><PointsPill points={app.points} /></div>
        </header>
        <div className="today-cols">
          <div className="today-main">
            <div className="today-card-wrap">
              {card}
              {pick}
            </div>
            {tasks.length > 0 && <TodayPath tasks={tasks} now={now} steps={app.steps} wide />}
          </div>
          <aside className="today-side">
            <section className="buddy-panel">
              <Buddy mood={mood} size={132} {...avatar} saying={words} cue="wave" />
              <SpeechBubble tail="top" live>{words}</SpeechBubble>
            </section>
            <StreakCard streak={app.streak} />
          </aside>
        </div>
        {dialog}
      </div>
    );
  }

  return (
    <div className="today today--narrow">
      <div>
        <header className="page-head">
          <h1 className="h-page">{t('today.greeting.short', { name })}</h1>
          <div className="head-end"><SoundToggle /><PointsPill points={app.points} /></div>
        </header>
        {tasks.length > 0 && (
          <>
            <div className="muted-16 mt4">{t('today.doneLine', { done, total: tasks.length })}</div>
            <div className="seg-bar" aria-hidden="true">
              {tasks.map((task) => (
                <span key={task.id} className={`seg${isDone(task) ? ' seg--done' : task === now ? ' seg--now' : ''}`} />
              ))}
            </div>
          </>
        )}
      </div>
      <div className="buddy-row">
        <Buddy mood={mood} size={76} {...avatar} saying={words} cue="wave" />
        <SpeechBubble tail="left" size="sm" live>{words}</SpeechBubble>
      </div>
      {card}
      {pick}
      {tasks.length > 0 && <TodayPath tasks={tasks} now={now} steps={app.steps} />}
      <StreakCard streak={app.streak} compact />
      {dialog}
    </div>
  );
}
