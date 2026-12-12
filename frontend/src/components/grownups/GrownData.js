'use client';
/**
 * What the Grown-up area needs besides the child's tasks (AppProvider):
 * the child's feedback, the notifications, and whether a caregiver PIN is
 * set. Also re-checks open safety checks, which the backend finishes by itself.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useApp } from '@/components/app/AppProvider';
import { getChildFeedback, getNotifications, getCaregiverPinStatus, markAllNotificationsRead } from '@/lib/api';
import { safetyOpen } from '@/lib/steps';

const GrownContext = createContext(null);
export const useGrown = () => useContext(GrownContext);

const asList = (d) => (Array.isArray(d) ? d : d?.items || []);
const SAFETY_POLL_MS = 30000;

export default function GrownData({ children }) {
  const app = useApp();
  const childId = app.child?.id ?? null;
  const [feedback, setFeedback] = useState({ status: 'loading', list: [] });
  const [notes, setNotes] = useState({ status: 'loading', list: [] });
  const [pin, setPin] = useState(null); // true | false | null (unknown)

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
      setNotes({ status: 'ready', list: asList(await getNotifications(app.getToken)) });
    } catch (err) {
      console.warn('Could not load the notifications:', err.message);
      setNotes((n) => ({ ...n, status: 'error' }));
    }
  }, [app.getToken]);

  const loadPin = useCallback(async () => {
    try { setPin(Boolean((await getCaregiverPinStatus(app.getToken))?.is_set)); } catch (err) {
      console.warn('Could not load the PIN status:', err.message);
      setPin(null);
    }
  }, [app.getToken]);

  useEffect(() => { loadFeedback(); }, [loadFeedback]);
  useEffect(() => { loadNotes(); loadPin(); }, [loadNotes, loadPin]);

  // A task waiting for its safety check: ask again every 30 s until it is done.
  const waiting = app.tasks.some((t) => safetyOpen(t.safety_status));
  const { refresh } = app;
  useEffect(() => {
    if (!waiting) return undefined;
    const id = setInterval(() => { refresh(); loadNotes(); }, SAFETY_POLL_MS);
    return () => clearInterval(id);
  }, [waiting, refresh, loadNotes]);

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
    feedback, notes, pin, read, readError, loadFeedback, loadNotes, loadPin, markAllRead,
  }), [feedback, notes, pin, read, readError, loadFeedback, loadNotes, loadPin, markAllRead]);
  return <GrownContext.Provider value={value}>{children}</GrownContext.Provider>;
}
