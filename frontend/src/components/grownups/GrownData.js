'use client';
/**
 * What the Grown-up area needs besides the child's tasks (AppProvider):
 * the child's feedback, the notifications, whether a caregiver PIN is set,
 * notes from the child that need a look (alerts) and what Buddy remembers.
 * Alerts and memories come in the caregiver's language, so they load again
 * when it changes. Also re-checks open safety checks, which the backend
 * finishes by itself, and looks for new notes every 30 s while the page is
 * visible: a note or alert that was not there before plays the ping (never
 * on the first load of the page, so no sound on page load).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useApp } from '@/components/app/AppProvider';
import {
  getChildFeedback, getNotifications, getCaregiverPinStatus, markAllNotificationsRead, getChildAlerts, getMemories,
} from '@/lib/api';
import { useLanguage } from '@/i18n';
import { pinStatus } from '@/lib/grownups';
import { safetyOpen } from '@/lib/steps';
import { arrived } from '@/lib/sounds';
import { useGrownSound } from '@/components/sound/SoundProvider';

const GrownContext = createContext(null);
export const useGrown = () => useContext(GrownContext);

const asList = (d) => (Array.isArray(d) ? d : d?.items || []);
const SAFETY_POLL_MS = 30000;
export const NOTES_POLL_MS = 30000;
const PING_GAP_MS = 3000; // a new urgent note comes as a notification and an alert: one ping

// The ids seen in this tab, kept while moving between grown-up pages (a page load starts again).
const seen = { notes: null, alerts: new Map(), pingAt: 0 };

/** Remembers `ids` as seen under `key`; true when one of them is new (not on the first look). */
function noteArrivals(get, set, ids) {
  const before = get();
  set(new Set([...(before || []), ...ids.map(String)]));
  return arrived(before, ids);
}

export default function GrownData({ children }) {
  const app = useApp();
  const childId = app.child?.id ?? null;
  const [feedback, setFeedback] = useState({ status: 'loading', list: [] });
  const [notes, setNotes] = useState({ status: 'loading', list: [] });
  const [pin, setPin] = useState(null); // true | 'old' (before the 4-digit rule) | false | null (unknown)
  const [alerts, setAlerts] = useState({ status: 'loading', list: [], helplines: '' });
  const [memories, setMemories] = useState({ status: 'loading', items: [], stepSize: 'normal' });
  const lang = useLanguage();
  const sound = useGrownSound();
  const ping = useCallback(() => {
    if (Date.now() - seen.pingAt < PING_GAP_MS) return;
    seen.pingAt = Date.now();
    sound('newNote');
  }, [sound]);

  const loadFeedback = useCallback(async () => {
    if (!childId) { setFeedback({ status: 'ready', list: [] }); return; }
    try {
      setFeedback({ status: 'ready', list: asList(await getChildFeedback(app.getToken, childId)) });
    } catch (err) {
      console.warn('Could not load the feedback:', err.message);
      setFeedback({ status: 'error', list: [] });
    }
  }, [app.getToken, childId]);

  const loadNotes = useCallback(async () => {
    try {
      const list = asList(await getNotifications(app.getToken));
      setNotes({ status: 'ready', list });
      if (noteArrivals(() => seen.notes, (v) => { seen.notes = v; }, list.map((n) => n.id))) ping();
    } catch (err) {
      console.warn('Could not load the notifications:', err.message);
      setNotes((n) => ({ ...n, status: 'error' }));
    }
  }, [app.getToken, ping]);

  const loadPin = useCallback(async () => {
    try { setPin(pinStatus(await getCaregiverPinStatus(app.getToken))); } catch (err) {
      console.warn('Could not load the PIN status:', err.message);
      setPin(null);
    }
  }, [app.getToken]);

  const loadAlerts = useCallback(async () => {
    if (!childId) { setAlerts({ status: 'ready', list: [], helplines: '' }); return; }
    try {
      const r = await getChildAlerts(app.getToken, childId);
      setAlerts({ status: 'ready', list: r?.alerts || [], helplines: r?.helplines || '' });
      const ids = (r?.alerts || []).map((a) => a.id);
      if (noteArrivals(() => seen.alerts.get(childId), (v) => seen.alerts.set(childId, v), ids)) ping();
    } catch (err) {
      console.warn('Could not load the notes that need a look:', err.message);
      setAlerts((a) => ({ ...a, status: 'error' }));
    }
  }, [app.getToken, childId, ping]);

  const loadMemories = useCallback(async () => {
    if (!childId) { setMemories({ status: 'ready', items: [], stepSize: 'normal' }); return; }
    try {
      const r = await getMemories(app.getToken, childId);
      setMemories({ status: 'ready', items: r?.items || [], stepSize: r?.step_size || 'normal' });
    } catch (err) {
      console.warn('Could not load what Buddy remembers:', err.message);
      setMemories((m) => ({ ...m, status: 'error' }));
    }
  }, [app.getToken, childId]);

  useEffect(() => { loadFeedback(); }, [loadFeedback]);
  // `lang`: the backend writes alerts' helplines and memories in the caregiver's saved language.
  useEffect(() => { loadAlerts(); loadMemories(); }, [loadAlerts, loadMemories, lang]);
  useEffect(() => { loadNotes(); loadPin(); }, [loadNotes, loadPin]);

  // A task waiting for its safety check: ask again every 30 s until it is done.
  const waiting = app.tasks.some((t) => safetyOpen(t.safety_status));
  const { refresh } = app;
  useEffect(() => {
    if (!waiting) return undefined;
    const id = setInterval(() => { refresh(); loadNotes(); }, SAFETY_POLL_MS);
    return () => clearInterval(id);
  }, [waiting, refresh, loadNotes]);

  // New notes while the page is open (only while it is visible).
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') loadNotes(); }, NOTES_POLL_MS);
    return () => clearInterval(id);
  }, [loadNotes]);

  // A new urgent note arrives as a notification: load the alerts with it.
  const worryCount = notes.list.filter((n) => n.message_key === 'notify.msg.CHILD_WORRY').length;
  useEffect(() => { if (worryCount) loadAlerts(); }, [worryCount, loadAlerts]);

  // Read marks are saved per reader on the backend (each notification has `read`).
  const read = useMemo(() => new Set(notes.list.filter((n) => n.read).map((n) => String(n.id))), [notes.list]);
  const [readError, setReadError] = useState(false);
  const markAllRead = useCallback(async () => {
    setReadError(false);
    try {
      await markAllNotificationsRead(app.getToken);
      setNotes((n) => ({ ...n, list: n.list.map((x) => ({ ...x, read: true })) }));
    } catch (err) {
      console.warn('Could not mark the notifications read:', err.message);
      setReadError(true);
    }
  }, [app.getToken]);

  const value = useMemo(() => ({
    feedback, notes, pin, read, readError, alerts, memories,
    loadFeedback, loadNotes, loadPin, markAllRead, loadAlerts, loadMemories,
  }), [feedback, notes, pin, read, readError, alerts, memories,
    loadFeedback, loadNotes, loadPin, markAllRead, loadAlerts, loadMemories]);
  return <GrownContext.Provider value={value}>{children}</GrownContext.Provider>;
}
