'use client';
/**
 * Loads the signed-in account once and shares it with every screen:
 * role, the child (for a child account) or the caregiver's children, the
 * selected child's tasks with their steps, points and streak, the Market's
 * unlock levels and the buddy's look.
 *
 * Tasks: a child gets today's list (GET /tasks?day=, India day, unfinished
 * tasks from earlier days included). A caregiver gets every task (Tasks
 * screen) and `todayTasks` for the Overview.
 *
 * Only real API data is shown. Nothing is invented or kept "locally" when a
 * call fails: the failure is shown and logged.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth, useUser } from '@clerk/nextjs';
import {
  getMe, updateMe, listChildren, listTasks, getTaskSteps, getProgressSummary, getMarket, getAvatar, saveAvatar,
} from '@/lib/api';
import { uiRoleFor } from '@/lib/accountSwitch';
import { setLanguage } from '@/i18n';
import { LEGACY_LANG_KEY, LEGACY_READ_KEY } from '@/lib/grownups';
import { indiaDay } from '@/lib/dates';
import { unlockLevels } from '@/lib/collectibles';
import {
  forgetLegacyAvatar, fromApi, initAvatar, isDefault, legacyAvatar, toApi,
} from '@/lib/avatar';

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

const SESSION_KEY = 'focus-buddy-session';
const CHILD_KEY = 'focus-buddy-child';
const PICKED_KEY = 'focus-buddy-picked-task';

const asList = (d) => (Array.isArray(d) ? d : d?.items || d?.tasks || d?.children || []);

function readSessionRole() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY))?.role || null; } catch { return null; }
}

function readStored(key) {
  try { return localStorage.getItem(key); } catch { return null; } // private mode
}

function forget(key) {
  try { localStorage.removeItem(key); } catch { /* private mode */ }
}

/**
 * The caregiver's own language, saved on the backend. A value this browser
 * kept in Phase 3 is moved to the server once (only over the default "en").
 */
async function caregiverLanguage(token, me) {
  let lang = me?.language || 'en';
  const old = readStored(LEGACY_LANG_KEY);
  if (old && old !== lang && lang === 'en' && (old === 'en' || old === 'hi')) {
    try {
      lang = (await updateMe(token, { language: old }))?.language || old;
    } catch (err) {
      console.warn('Could not move the saved language to the server:', err.message);
      return lang;
    }
  }
  forget(LEGACY_LANG_KEY);
  forget(LEGACY_READ_KEY); // read marks now come from the API
  return lang;
}

/**
 * The child's buddy look from the backend. For a signed-in child, a look this
 * browser kept in Phase 3 is moved to the server once, if the server has none.
 */
async function loadAvatar(token, childId, role) {
  let avatar = fromApi(await getAvatar(token, childId));
  if (role !== 'child') return avatar;
  const old = legacyAvatar(localStorage);
  if (old && isDefault(avatar) && !isDefault(old)) {
    try {
      avatar = fromApi(await saveAvatar(token, childId, toApi(old)));
    } catch (err) {
      // An accessory that is no longer unlocked: keep the character at least.
      console.warn('Could not move the saved look to the server:', err.message);
      try { avatar = fromApi(await saveAvatar(token, childId, toApi({ ...old, accessories: [] }))); } catch { /* keep default */ }
    }
  }
  forgetLegacyAvatar(localStorage);
  return avatar;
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
    consent: null, // the caregiver's: {version, at, current, needed}
    soundOn: true, // the caregiver's sounds in the grown-up area (users.sound_on, on by default)
    children: [], // caregiver only
    tasks: [],
    todayIds: [], // ids of today's tasks (the same as `tasks` for a child)
    steps: {}, // task id -> steps
    summary: null,
    unlockLevels: null, // {cap: 0, glasses: 200, ...} from GET /market; null if it did not load
  });
  const [pickedId, setPickedIdState] = useState(null);
  const loadedFor = useRef(null);

  const loadTasks = useCallback(async (childId, role) => {
    const today = indiaDay(new Date());
    const [list, todayList] = await Promise.all([
      listTasks(token, childId, role === 'child' ? today : null),
      role === 'caregiver' ? listTasks(token, childId, today) : Promise.resolve(null),
    ]);
    const tasks = asList(list);
    const todayIds = (todayList ? asList(todayList) : tasks).map((t) => t.id);
    const stepLists = await Promise.all(tasks.map((t) => getTaskSteps(token, t.id).catch((err) => {
      console.warn(`Could not load the steps of task ${t.id}:`, err.message);
      return null;
    })));
    const steps = {};
    tasks.forEach((t, i) => { if (stepLists[i]) steps[t.id] = stepLists[i]; });
    return { tasks, todayIds, steps };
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
        // The caregiver's own language (a child signed in on this device may have changed the screen's).
        setLanguage(await caregiverLanguage(token, me));
        kids = asList(await listChildren(token));
        let saved = null;
        try { saved = localStorage.getItem(CHILD_KEY); } catch { /* private mode */ }
        child = kids.find((c) => String(c.id) === saved) || kids[0] || null;
      }
      const childId = role === 'caregiver' ? child?.id ?? null : null;
      const [{ tasks, todayIds, steps }, summary, market, avatar] = await Promise.all([
        child ? loadTasks(childId, role) : Promise.resolve({ tasks: [], todayIds: [], steps: {} }),
        getProgressSummary(token, childId).catch((err) => {
          console.warn('Could not load points and streak:', err.message);
          return null;
        }),
        child ? getMarket(token, childId).catch((err) => {
          console.warn('Could not load the Market:', err.message);
          return null;
        }) : Promise.resolve(null),
        child ? loadAvatar(token, child.id, role).catch((err) => {
          console.warn('Could not load the buddy\'s look:', err.message);
          return null;
        }) : Promise.resolve(null),
      ]);
      // A look that did not load is shown as the default and can't be saved over.
      initAvatar(avatar, avatar && child ? (a) => saveAvatar(token, child.id, toApi(a)) : null);
      setState({
        status: 'ready', role, child, children: kids, tasks, todayIds, steps, summary, consent: me?.consent || null,
        soundOn: me?.sound_on !== false,
        unlockLevels: market ? unlockLevels(market) : null,
      });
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
      const [{ tasks, todayIds, steps }, summary] = await Promise.all([
        loadTasks(childId, state.role),
        getProgressSummary(token, childId).catch(() => null),
      ]);
      setState((s) => ({ ...s, tasks, todayIds, steps, summary: summary ?? s.summary }));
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
  /** The caregiver's sounds switched on or off (saved by the Settings switch). */
  const setSoundOn = useCallback((on) => setState((s) => ({ ...s, soundOn: Boolean(on) })), []);

  const selectChild = useCallback((id) => {
    try { localStorage.setItem(CHILD_KEY, String(id)); } catch { /* private mode */ }
    loadedFor.current = null;
    load();
  }, [load]);

  /** Sign this device out and go to `url` (/login signs in with a waiting ticket). */
  const signOutTo = useCallback(async (url) => {
    try { localStorage.removeItem(SESSION_KEY); } catch { /* private mode */ }
    // Straight to `url`: without a redirect Clerk first opens "/" (its default after sign-out).
    try { await signOut({ redirectUrl: url }); } catch (err) { console.warn('Sign-out failed:', err?.message || err); }
    router.replace(url);
  }, [signOut, router]);

  const todayTasks = useMemo(() => {
    const ids = new Set(state.todayIds);
    return state.tasks.filter((t) => ids.has(t.id));
  }, [state.tasks, state.todayIds]);

  const value = useMemo(() => ({
    ...state, todayTasks, getToken: token, load, refresh, pickedId, setPickedId, selectChild, signOutTo, setSoundOn,
    points: state.summary?.points ?? 0,
    streak: state.summary?.current_streak ?? 0,
  }), [state, todayTasks, token, load, refresh, pickedId, setPickedId, selectChild, signOutTo, setSoundOn]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
