'use client';
/**
 * Loads the signed-in account once and shares it with every screen:
 * role, the child (for a child account) or the caregiver's children, the
 * selected child's tasks with their steps, and points and streak.
 *
 * Only real API data is shown. Nothing is invented or kept "locally" when a
 * call fails: the failure is shown and logged.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth, useUser } from '@clerk/nextjs';
import { getMe, listChildren, listTasks, getTaskSteps, getProgressSummary } from '@/lib/api';
import { uiRoleFor } from '@/lib/accountSwitch';
import { setLanguage } from '@/i18n';
import { CAREGIVER_LANG_KEY } from '@/lib/grownups';

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

const SESSION_KEY = 'focus-buddy-session';
const CHILD_KEY = 'focus-buddy-child';
const PICKED_KEY = 'focus-buddy-picked-task';

const asList = (d) => (Array.isArray(d) ? d : d?.items || d?.tasks || d?.children || []);

function readSessionRole() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY))?.role || null; } catch { return null; }
}

export default function AppProvider({ children }) {
  const router = useRouter();
  const { isLoaded, isSignedIn, getToken, signOut } = useAuth();
  const { user } = useUser();
  // Clerk can hand out a new getToken on every token refresh: keep the latest
  // in a ref so a refresh never reloads the whole app.
  const tokenRef = useRef(getToken);
  useEffect(() => { tokenRef.current = getToken; }, [getToken]);
  const token = useCallback((...a) => tokenRef.current(...a), []);

  const [state, setState] = useState({
    status: 'loading', // loading | ready | error
    role: null, // 'child' | 'caregiver'
    child: null, // {id, name, language, ...}
    children: [], // caregiver only
    tasks: [],
    steps: {}, // task id -> steps
    summary: null,
  });
  const [pickedId, setPickedIdState] = useState(null);
  const loadedFor = useRef(null);

  const loadTasks = useCallback(async (childId) => {
    const tasks = asList(await listTasks(token, childId));
    const stepLists = await Promise.all(tasks.map((t) => getTaskSteps(token, t.id).catch((err) => {
      console.warn(`Could not load the steps of task ${t.id}:`, err.message);
      return null;
    })));
    const steps = {};
    tasks.forEach((t, i) => { if (stepLists[i]) steps[t.id] = stepLists[i]; });
    return { tasks, steps };
  }, [token]);

  /** quiet: keep the screen as it is while reloading (after an edit). */
  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setState((s) => ({ ...s, status: 'loading' }));
    try {
      const me = await getMe(token);
      const role = uiRoleFor(me?.role);
      if (!role) throw new Error('Unknown account role');
      let child = null;
      let kids = [];
      if (role === 'child') {
        child = me.child || null;
        // A child account always uses the language its caregiver chose.
        if (child?.language) setLanguage(child.language);
      } else {
        // The caregiver's own language: a child signed in on this device may have changed it.
        let own = null;
        try { own = localStorage.getItem(CAREGIVER_LANG_KEY); } catch { /* private mode */ }
        if (own) setLanguage(own);
        kids = asList(await listChildren(token));
        let saved = null;
        try { saved = localStorage.getItem(CHILD_KEY); } catch { /* private mode */ }
        child = kids.find((c) => String(c.id) === saved) || kids[0] || null;
      }
      const childId = role === 'caregiver' ? child?.id ?? null : null;
      const [{ tasks, steps }, summary] = await Promise.all([
        child ? loadTasks(childId) : Promise.resolve({ tasks: [], steps: {} }),
        getProgressSummary(token, childId).catch((err) => {
          console.warn('Could not load points and streak:', err.message);
          return null;
        }),
      ]);
      setState({ status: 'ready', role, child, children: kids, tasks, steps, summary });
    } catch (err) {
      console.error('Could not load the app data:', err.message);
      if (quiet) throw err;
      setState((s) => ({ ...s, status: 'error' }));
    }
  }, [token, loadTasks]);

  // Sign-in gate: Clerk session, then the backend registration done by /login.
  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) { router.replace('/login'); return; }
    if (!user?.id || loadedFor.current === user.id) return;
    if (!readSessionRole()) { router.replace('/login'); return; }
    loadedFor.current = user.id;
    try { setPickedIdState(sessionStorage.getItem(PICKED_KEY)); } catch { /* private mode */ }
    load();
  }, [isLoaded, isSignedIn, user?.id, router, load]);

  /** Reload tasks, steps and points (after a focus session, an edit, …). */
  const refresh = useCallback(async () => {
    const childId = state.role === 'caregiver' ? state.child?.id ?? null : null;
    if (!state.child) return;
    try {
      const [{ tasks, steps }, summary] = await Promise.all([
        loadTasks(childId),
        getProgressSummary(token, childId).catch(() => null),
      ]);
      setState((s) => ({ ...s, tasks, steps, summary: summary ?? s.summary }));
    } catch (err) {
      console.warn('Could not refresh the tasks:', err.message);
    }
  }, [state.role, state.child, loadTasks, token]);

  /** The task the child picked with "Pick a different task" (this tab only). */
  const setPickedId = useCallback((id) => {
    setPickedIdState(id == null ? null : String(id));
    try {
      if (id == null) sessionStorage.removeItem(PICKED_KEY);
      else sessionStorage.setItem(PICKED_KEY, String(id));
    } catch { /* private mode */ }
  }, []);

  /** Caregiver: show another child's data. */
  const selectChild = useCallback((id) => {
    try { localStorage.setItem(CHILD_KEY, String(id)); } catch { /* private mode */ }
    loadedFor.current = null;
    load();
  }, [load]);

  /** Sign this device out and go to `url` (/login signs in with a waiting ticket). */
  const signOutTo = useCallback(async (url) => {
    try { localStorage.removeItem(SESSION_KEY); } catch { /* private mode */ }
    try { await signOut(); } catch (err) { console.warn('Sign-out failed:', err?.message || err); }
    router.replace(url);
  }, [signOut, router]);

  const value = useMemo(() => ({
    ...state, getToken: token, load, refresh, pickedId, setPickedId, selectChild, signOutTo,
    points: state.summary?.points ?? 0,
    streak: state.summary?.current_streak ?? 0,
  }), [state, token, load, refresh, pickedId, setPickedId, selectChild, signOutTo]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
