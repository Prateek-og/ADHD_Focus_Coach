'use client';
/**
 * Focus time (docs/design/v2 Laptop-Focus / Mobile-Focus): the step timer,
 * Buddy, the steps, "I am stuck", "Break" and "I am done". No navigation
 * here: the close button goes back to Today.
 */
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/i18n';
import { useApp } from '@/components/app/AppProvider';
import { StatusPage } from '@/components/app/AppGate';
import Link from 'next/link';
import Icon from '@/components/Icon';
import Buddy, { MOOD } from '@/components/buddy/Buddy';
import { SpeechBubble } from '@/components/ui/bits';
import { lineText, pickLine } from '@/lib/buddyLines';
import { useWide } from '@/lib/useMedia';
import { useAvatar, wornLook } from '@/lib/avatar';
import { clockText } from '@/lib/focusTimer';
import { stepDone } from '@/lib/tasks';
import { buddyState, leftText } from '@/lib/focusSession';
import useFocusSession from './useFocusSession';
import TimerDisc from './TimerDisc';
import FocusSteps from './FocusSteps';
import CurrentStepCard from './CurrentStepCard';
import { StuckDialog, IdleDialog, FinishDialog } from './FocusDialogs';
import { useSound } from '@/components/sound/SoundProvider';
import SoundToggle from '@/components/sound/SoundToggle';
import { SOUND_FOR, focusSounds } from '@/lib/sounds';

export default function FocusScreen({ taskId }) {
  const t = useT();
  const app = useApp();
  const router = useRouter();
  const wide = useWide();
  const look = wornLook(useAvatar(), app.points, app.unlockLevels);
  const f = useFocusSession(taskId, app.getToken);
  const [stuckOpen, setStuckOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);

  const { play, setFocusRunning } = useSound();
  const idleOpen = f.idle && !stuckOpen && !finishOpen;
  const breakOver = f.mode === 'break' && f.breakLeft <= 0;

  // The focus rule: while the timer runs, only the child's own taps and the "Still there?" ping.
  useEffect(() => {
    setFocusRunning(f.running);
    return () => setFocusRunning(false);
  }, [setFocusRunning, f.running]);
  // The moments Focus sounds by itself: task done, "Still there?", a break that ran out.
  const moment = useRef(null);
  useEffect(() => {
    const next = { allDone: f.phase === 'ready' && f.allDone, idleOpen, breakOver };
    if (f.phase !== 'ready') return;
    focusSounds(moment.current, next).forEach((name) => play(name));
    moment.current = next;
  }, [play, f.phase, f.allDone, idleOpen, breakOver]);

  const toDone = () => { app.refresh(); router.push(`/done/${taskId}`); };
  // Opened a task that is already finished: show its Done page.
  useEffect(() => { if (f.phase === 'finished') router.replace(`/done/${taskId}`); }, [f.phase, router, taskId]);

  if (f.phase === 'loading' || f.phase === 'finished') {
    return <StatusPage mood={MOOD.idle}><p className="status-text" role="status">{t('common.loading')}</p></StatusPage>;
  }
  if (f.phase !== 'ready' && f.phase !== 'completed') {
    const key = f.phase === 'gone' ? 'task.gone' : f.phase === 'noSteps' ? 'session.line.noSteps' : 'app.loadFailed';
    return (
      <StatusPage mood={f.phase === 'noSteps' ? MOOD.thinking : MOOD.encouraging}>
        <p className="status-text" role="alert">{t(key)}</p>
        <Link href="/" className="cta cta-primary cta--60">{t('session.backToday')}</Link>
      </StatusPage>
    );
  }

  const done = f.steps.filter(stepDone).length;
  const stepLine = f.allDone ? t('session.allSteps') : t('session.stepOf', { n: done + 1, total: f.steps.length });
  const onBreak = f.mode === 'break';
  const lt = leftText(f.left, onBreak);
  const big = onBreak ? clockText(f.breakLeft) : t(lt.key, lt.vars);
  const state = buddyState({
    mode: f.mode, say: f.say, timeUp: f.left <= 0, breakOver: onBreak && f.breakLeft <= 0, allDone: f.allDone,
  });
  // Start, step done and break use the task's line pack once it has arrived.
  const buddy = state.moment && f.pack ? pickLine(f.pack, state.moment, f.sayCount) : { mood: state.mood, key: state.line };
  const stillThere = pickLine(f.pack, 'still_there', f.sayCount);

  const pressDone = () => {
    if (f.allDone) toDone();
    else setFinishOpen(true);
  };
  const stuckBtn = f.mode === 'stuck'
    ? <button type="button" className="cta cta-secondary fbtn" onClick={f.stuckHelped}><Icon name="check" size={22} />{t('session.helps')}</button>
    : (
      <button type="button" className="cta cta-secondary fbtn" onClick={() => setStuckOpen(true)}
        disabled={f.busy || onBreak || f.allDone || f.mode === 'thinking'}>
        <Icon name="stuck" size={22} />{t('session.stuck')}
      </button>
    );
  const breakBtn = (
    <button type="button" className="cta cta-secondary fbtn" onClick={f.toggleBreak}
      disabled={f.busy || f.allDone || f.mode === 'thinking'} data-sound={onBreak ? SOUND_FOR.breakEnd : SOUND_FOR.breakStart}>
      <Icon name={onBreak ? 'play' : 'break'} size={22} />{onBreak ? t('session.continue') : t('session.break')}
    </button>
  );
  const doneBtn = (
    <button type="button" className={`cta cta-primary ${wide ? 'cta--68' : 'cta--62'}`} onClick={pressDone} disabled={f.busy || onBreak || f.mode === 'thinking'}>
      <Icon name="check" size={22} color="#12330A" strokeWidth={3} />{t('session.done')}
    </button>
  );
  const breaksNote = onBreak && f.breaksLeft != null
    ? <div className="muted-16">{t('session.breaksLeft', { n: f.breaksLeft })}</div> : null;

  const header = (
    <header className="focus-head">
      <Link href="/" className="focus-close" aria-label={t('session.leave')}>
        <Icon name="close" size={wide ? 28 : 26} />
      </Link>
      <div className="min0">
        <div className="focus-label">{t('session.label')}</div>
        <h1 className="focus-title">{f.task?.title}</h1>
      </div>
      {wide ? <><div className="grow" /><div className="focus-stepline">{stepLine}</div></> : <div className="grow" />}
      <SoundToggle />
    </header>
  );

  const dialogs = (
    <>
      <StuckDialog open={stuckOpen} onClose={() => setStuckOpen(false)} onPick={(r) => { setStuckOpen(false); f.askStuck(r); }} />
      <IdleDialog open={idleOpen} onResume={f.wake} onBreak={f.breakFromIdle} breaksLeft={f.breaksLeft}
        line={lineText(t, stillThere)} mood={stillThere.mood} look={look} />
      <FinishDialog
        open={finishOpen} openCount={f.openCount} onClose={() => setFinishOpen(false)}
        onYes={async () => { setFinishOpen(false); if (await f.finishAll()) toDone(); }}
      />
    </>
  );

  const said = lineText(t, buddy);
  const bubble = <SpeechBubble size={wide ? 'md' : 'xs'} live>{said}</SpeechBubble>;
  // The last step ticked: Buddy celebrates once.
  const cue = f.allDone ? 'celebrate' : null;

  if (wide) {
    return (
      <div className="focus focus--wide">
        {header}
        <div className="focus-body">
          <div className="focus-timer">
            <TimerDisc left={f.left} total={f.total} />
            <div className="focus-left">{big}</div>
            {breaksNote}
          </div>
          <div className="focus-side">
            <div className="focus-buddy">
              <Buddy mood={buddy.mood} size={120} character={look.character} accessories={look.accessories} saying={said} cue={cue} />
              {bubble}
            </div>
            <FocusSteps steps={f.steps} current={f.cur} busy={f.busy || onBreak || f.mode === 'thinking'} onDone={f.completeCurrent} />
            <div className="focus-row">{stuckBtn}{breakBtn}</div>
            {doneBtn}
          </div>
        </div>
        {dialogs}
      </div>
    );
  }
  return (
    <div className="focus focus--narrow">
      {header}
      <div className="focus-timer">
        <TimerDisc left={f.left} total={f.total} />
        <div className="focus-left">{big}</div>
        {breaksNote}
      </div>
      <div className="buddy-row">
        <Buddy mood={buddy.mood} size={70} character={look.character} accessories={look.accessories} saying={said} cue={cue} />
        {bubble}
      </div>
      <CurrentStepCard
        steps={f.steps} current={f.allDone ? null : f.cur} stepLine={stepLine}
        busy={f.busy || onBreak || f.mode === 'thinking'} onDone={f.completeCurrent}
      />
      <div className="grow" />
      <div className="focus-row">{stuckBtn}{breakBtn}</div>
      {doneBtn}
      {dialogs}
    </div>
  );
}
