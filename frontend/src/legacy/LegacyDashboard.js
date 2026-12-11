'use client';
// TEMPORARY (Phase 3): the old dashboard. Caregivers use it at "/" and a child
// uses it at /classic for the screens that are not rebuilt yet (each one opens
// with a full page load, so these old styles never mix with the new ones).
// Removed when the Grown-ups screen is done.
import './legacy.css';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useAuth, useUser } from '@clerk/nextjs';
import { getMe, listChildren, createChild, updateChild, getNotifications,
         listTasks, getProgressSummary, getChildFeedback,
         createTask, updateTask, deleteTask, getTaskSteps, breakdownTask,
         startFocus, getFocusState, completeStep, handleStuck,
         takeBreak as apiTakeBreak, resumeFocus, letsGo, submitFeedback,
         getChildLogin, resetChildPassword, getChildSignInTicket,
         getCaregiverPinStatus, setCaregiverPin, removeCaregiverPin, caregiverUnlock, getTask } from '@/lib/api';
import { savePendingTicket, uiRoleFor } from '@/lib/accountSwitch';
import { isDev, backendErrorMessage, isNotFound } from '@/lib/devErrors';
import { stepsIntro, stepsChip, safetyLabel, safetyOpen } from '@/lib/steps';
import { indiaDay, localTime, showTime, timeToApi } from '@/lib/dates';
import { stepSeconds, idleSeconds, breakSeconds, clockText } from '@/lib/focusTimer';
import { POINTS } from '@/lib/points';
import { generateChildPassword, makeChildUsername } from '@/lib/childLogin';
import { t as tx, useT, getLanguage, setLanguage, onLanguageChange, LANGUAGES, LANGUAGE_NAMES, dateLocale } from '@/i18n';
import { COLLECTIBLES, ACCESSORIES, getCollectible, getAccessoryAnchor, isAccessoryAllowed, getAccessoryCost, isAccessoryUnlocked } from '@/lib/collectibles';

// Leave the old screens with a full page load, so these styles end with them.
const leaveTo = (url) => window.location.replace(url);

export default function FocusBuddyApp() {
  const router = useRouter();
  const { isSignedIn, isLoaded, getToken, signOut } = useAuth();
  const { user: clerkUser } = useUser();
  const tr = useT();
  // Clerk refreshes tokens periodically, which can change hook identities and
  // otherwise re-run this effect. Re-initialising would discard the in-memory
  // focus session and fire every hydration request again, so guard by user.
  const initKeyRef = useRef(null);
  // Ends the dashboard below: its listeners, timers and late redraws. Not the
  // effect's own cleanup, because that also runs on a Clerk token refresh.
  const stopRef = useRef(null);
  useEffect(() => () => {
    stopRef.current?.();
    stopRef.current = null;
    initKeyRef.current = null;
  }, []);

  // Redirect to login if not authenticated with Clerk
  useEffect(() => {
    if (isLoaded && !isSignedIn) {
      leaveTo('/login');
    }
  }, [isLoaded, isSignedIn, router]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !clerkUser?.id) return;
    if (initKeyRef.current === clerkUser.id) return;
    initKeyRef.current = clerkUser.id;
    stopRef.current?.();
    stopRef.current = null;

    // Session guard — redirect to login if no Clerk session
    const SES = 'focus-buddy-session';
    let sess = null;
    try { sess = JSON.parse(localStorage.getItem(SES)); } catch (e) {}
    if (!sess) {
      // Signed in with Clerk but not yet set up in this browser: /login does
      // the backend registration (GET /auth/me, POST /auth/onboard) and shows
      // any error. Never invent a local session here.
      leaveTo('/login');
      return;
    }
    // ============================================================
    // ICONS
    // ============================================================
    const P = {
      home:'M3 10.5 12 3l9 7.5V21H3z M9 21v-6h6v6',
      list:'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
      chart:'M3 21h18M7 21v-8M12 21V7M17 21v-5',
      user:'M20 21a8 8 0 1 0-16 0 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
      sun:'M12 3v2M12 19v2M5 12H3M21 12h-2M6 6 4.5 4.5M19.5 19.5 18 18M6 18l-1.5 1.5M19.5 4.5 18 6 M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
      target:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18 M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2',
      'arrow-left':'M19 12H5M11 18l-6-6 6-6',
      check:'M20 6 9 17l-5-5',
      bell:'M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8 M13.7 21a2 2 0 0 1-3.4 0',
      plus:'M12 5v14M5 12h14',
      trash:'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
      up:'M12 19V5M5 12l7-7 7 7',
      down:'M12 5v14M19 12l-7 7-7-7',
      x:'M18 6 6 18M6 6l12 12',
      clock:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18 M12 7v5l3 2',
      star:'M12 3l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.8 6.2 20.9l1.1-6.5L2.6 9.8l6.5-.9z',
      flame:'M12 22a7 7 0 0 0 7-7c0-5-4-6-4-10 0 0-3 1.5-3 5 0-2-2-3-2-3s-5 3-5 8a7 7 0 0 0 7 7z',
      pause:'M9 4v16M15 4v16',
      help:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18 M9.2 9.2a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4 M12 18h.01',
      edit:'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z',
      gift:'M20 12v9H4v-9M2 7h20v5H2zM12 7v14M12 7S10.5 3 8 3a2 2 0 0 0 0 4M12 7s1.5-4 4-4a2 2 0 0 1 0 4',
      arrow:'M5 12h14M13 6l6 6-6 6',
      swap:'M8 4l-4 4 4 4 M4 8h16 M16 20l4-4-4-4 M20 16H4'
    };
    const icon = (n, s=24) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"
      style="vertical-align: text-bottom" aria-hidden="true"><path d="${P[n]||''}"/></svg>`;

    // ============================================================
    // HYBRID AVATAR
    // Default = SVG dog. When a Rive collectible is picked, that character
    // REPLACES the dog as the avatar. Accessories are SVG overlays drawn on
    // top of whichever avatar is active.
    // ============================================================
    const accessorySvg = id => {
      if(id==='cap') return `<g class="acc acc-cap" transform="translate(12,0)">
        <path d="M30 38 C30 12 90 12 90 38 Z" fill="var(--primary-dark)"/>
        <path d="M28 38 Q60 30 92 38 L98 44 Q60 35 24 44 Z" fill="var(--accent)"/>
      </g>`;
      if(id==='glasses') return `<g class="acc acc-glasses" transform="translate(12,0)" stroke="#1e293b" stroke-width="3" fill="none">
        <circle cx="38" cy="50" r="8"/><circle cx="82" cy="50" r="8"/>
        <path d="M46 49 Q60 45 74 49"/><path d="M30 48 L23 45"/><path d="M90 48 L97 45"/>
      </g>`;
      if(id==='scarf') return `<g class="acc acc-scarf">
        <path d="M38 88 Q60 102 82 88 L84 96 Q60 110 36 96 Z" fill="#ef4444"/>
        <path d="M74 98 L84 116 L72 118 L64 100 Z" fill="#dc2626"/>
      </g>`;
      if(id==='bow') return `<g class="acc acc-bow">
        <path d="M49 100 L60 106 L49 112 Z" fill="#f472b6"/>
        <path d="M71 100 L60 106 L71 112 Z" fill="#f472b6"/>
        <circle cx="60" cy="106" r="3.5" fill="#db2777"/>
      </g>`;
      return '';
    };
    const BUDDY = (mood='idle') => `
    <svg class="buddy dog ${mood}" viewBox="0 0 120 120" role="img" aria-label="${esc(tx('focus.buddyAlt'))}">
      <ellipse cx="60" cy="112" rx="35" ry="6" fill="currentColor" opacity="0.1" />
      <g class="dog-body">
        <!-- Ears -->
        <path class="ear l-ear" d="M30 45 C15 25 5 50 15 75 Q25 65 35 60 Z" fill="var(--accent)"/>
        <path class="ear r-ear" d="M90 45 C105 25 115 50 105 75 Q95 65 85 60 Z" fill="var(--accent)"/>
        <!-- Head Base -->
        <path d="M30 45 C30 15 90 15 90 45 C100 75 85 95 60 95 C35 95 20 75 30 45 Z" fill="#FFE4B5"/>
        <!-- Eye Patch -->
        <path d="M25 45 C25 35 50 35 50 50 C50 65 30 65 25 45 Z" fill="var(--accent)"/>
        <!-- Eyes -->
        <circle cx="38" cy="48" r="5" fill="#451A03"/>
        <circle cx="82" cy="48" r="5" fill="#451A03"/>
        <!-- Catchlights -->
        <circle cx="36.5" cy="46" r="1.5" fill="#FFF"/>
        <circle cx="80.5" cy="46" r="1.5" fill="#FFF"/>
        <!-- Blinking lids -->
        <rect class="lid" x="30" y="42" width="16" height="13" fill="var(--accent)"/>
        <rect class="lid" x="74" y="42" width="16" height="13" fill="#FFE4B5"/>
        <!-- Snout Base -->
        <ellipse cx="60" cy="72" rx="22" ry="16" fill="#FFF8DC"/>
        <!-- Nose -->
        <path d="M52 65 Q60 62 68 65 C68 76 52 76 52 65" fill="#451A03"/>
        <!-- Mouth -->
        <path class="mouth" d="M50 78 C55 86 65 86 70 78" stroke="#451A03" stroke-width="2.5" stroke-linecap="round" fill="none"/>
        <!-- Tongue -->
        <path class="tongue" d="M55 81 C55 96 65 96 65 81 Z" fill="#FF8FA8"/>
      </g>
    </svg>`;

    // Accessory overlay is a separate SVG so it works on the SVG dog AND on
    // the Rive canvas. Each Rive buddy has its own head anchor + size because
    // their artboards place the character differently inside the canvas.
    const accessoryOverlay = (accessory, anchor=null, dim=120, shiftX=0) => {
      let pos = 'left:0; top:0; width:100%; height:100%;';
      if(anchor){
        // Design head region inside the 120x120 SVG is ~80x90 around (60,55).
        const designW=80, cx=60, cy=55;
        const scale=(anchor.size*dim)/designW;
        const size=120*scale;
        pos=`left:${anchor.x*dim-cx*scale}px; top:${anchor.y*dim-cy*scale}px; width:${size}px; height:${size}px;`;
      }
      return `
      <svg class="acc-overlay" viewBox="0 0 120 120" aria-hidden="true"
        style="position:absolute; ${pos} pointer-events:none; z-index:2; transform:translateX(${shiftX}px);">
        ${accessorySvg(accessory)}
      </svg>`;
    };

    // The selected Rive character becomes the avatar itself; the dog is only
    // shown when "Just Buddy" is selected.
    const AVATAR_STAGE = (mood='idle', size='large') => {
      const chosen = getCollectible(S.collectible);
      const dim = size === 'small' ? 48 : 120;
      const isRive = !!chosen.file;
      // Dog's cap and glasses sit slightly right of the face — nudge them left.
      const shiftX = !isRive && (S.accessory === 'cap' || S.accessory === 'glasses') ? -7 : 0;
      return `
      <div class="avatar-stage ${size}" style="position:relative; width:${dim}px; height:${dim}px; ${size==='large'?'transform:scale(1.5); margin:auto;':''}">
        ${isRive
          ? `<div data-collectible style="position:absolute; inset:0; z-index:1;" aria-label="${esc(tx(chosen.nameKey))}"></div>`
          : BUDDY(mood)}
        ${isAccessoryAllowed(chosen.id, S.accessory) && isAccessoryUnlocked(S.accessory, S.points)
          ? accessoryOverlay(S.accessory, isRive ? getAccessoryAnchor(chosen.id, S.accessory) : null, dim, shiftX)
          : ''}
      </div>`;
    };

    // ---- Lazy Rive avatar mounting (replaces the dog when selected) ----
    let riveInstances = [];
    let mountedCollectible = null;
    function cleanupCollectible(){
      riveInstances.forEach(r=>{ try{ r.cleanup(); }catch(e){} });
      riveInstances = [];
      mountedCollectible = null;
    }

    async function maybeMountCollectible(){
      const chosen = getCollectible(S.collectible);
      const hosts = document.querySelectorAll('[data-collectible]');
      if(!hosts.length || !chosen.file){
        if(mountedCollectible) cleanupCollectible();
        return;
      }
      const allMounted = Array.from(hosts).every(el => el.querySelector('canvas[data-rive-mounted]'));
      if(mountedCollectible === chosen.id && allMounted) return;
      cleanupCollectible();
      try {
        // Large files (Sobo/Snek) are only fetched if actually selected.
        const { Rive } = await import('@rive-app/canvas');
        // We intentionally play the first linear animation; state-machine
        // inputs are not wired yet (inputs are not confirmed for all files).
        if(Rive.suppressDeprecationWarnings) Rive.suppressDeprecationWarnings = ['default-state-machine'];
        hosts.forEach(el=>{
          el.innerHTML = '';
          const canvas = document.createElement('canvas');
          canvas.width = 128; canvas.height = 128;
          canvas.dataset.riveMounted = '1';
          canvas.style.width = '100%'; canvas.style.height = '100%';
          el.appendChild(canvas);
          try {
            const r = new Rive({
              src: chosen.file,
              canvas,
              autoplay: true,
              onLoad: () => { try{ r.resizeDrawingSurfaceToCanvas(); }catch(e){} },
            });
            riveInstances.push(r);
          } catch(e){ console.warn('Could not mount Rive collectible:', e.message); }
        });
        mountedCollectible = chosen.id;
      } catch(e){
        console.warn('Rive runtime could not be loaded:', e.message);
      }
    }

    // ============================================================
    // STATE
    // ============================================================
    const KEY='focus-buddy-proto-v2';
    const todayKey=()=>indiaDay(new Date());

    // Only real data from the backend is shown. No sample tasks, updates,
    // feedback or counts. v4: answers, priorities and repeats are codes
    // (text comes from the locale files), not English labels.
    const DATA_VERSION = 4;
    function seed(){
      return {
        dataVersion: DATA_VERSION,
        role:'child', screen:null, band:'young',
        collectible:'none', accessory:'none',
        childId:null,
        child:{name:'', age:8, klass:'', description:'', language:'en', maxBreaks:3},
        prefs:[],
        points:0,
        tasks:[],
        nextId:1,
        notes:[],
        feedback:[],
        done:{},
        summary:null,
      };
    }
    let S = load() || seed();
    // Older saves hold sample data or English labels: drop that data and
    // keep only the avatar choices. Tasks and the rest reload from the backend.
    if(S.dataVersion !== DATA_VERSION){
      const keep = {collectible:S.collectible, accessory:S.accessory, childId:S.childId,
                    marketTab:S.marketTab};
      S = {...seed(), ...Object.fromEntries(Object.entries(keep).filter(([,v])=>v!==undefined))};
      save();
    }
    // Additive defaults for saved prototypes created before the hybrid avatar.
    if(S.collectible === undefined) S.collectible = 'none';
    if(S.accessory === undefined) S.accessory = 'none';
    if(S.childId === undefined) S.childId = null;
    // Additive: older saves may carry an accessory that is now point-gated.
    if(!isAccessoryUnlocked(S.accessory, S.points) || !isAccessoryAllowed(S.collectible, S.accessory)) S.accessory = 'none';
    let session = null;
    const life = new AbortController();
    const { signal } = life;
    stopRef.current = () => { life.abort(); endSession(); };
    let safetyPoll = null;
    signal.addEventListener('abort', () => clearInterval(safetyPoll));
    function load(){ try{const r=localStorage.getItem(KEY); return r?JSON.parse(r):null;}catch(e){return null;} }
    function save(){ try{localStorage.setItem(KEY, JSON.stringify(S));}catch(e){} }

    // ============================================================
    // BACKEND SYNC HELPERS
    // ============================================================
    const isBackendTask = t => Boolean(t && t.backendId);
    const priorityValue = p => ({LOW:1, NORMAL:2, HIGH:3}[p] || 2);
    const rewardPoints = reward => {
      const m = String(reward||'').match(/\d+/);
      return m ? Math.min(100, Number(m[0])) : null;
    };
    const stepStatus = s => String(s?.status || '').split('.').pop().toUpperCase();
    const mapStep = s => ({
      t: s.description, m: s.estimated_minutes || 5,
      id: s.id, pos: s.position, status: stepStatus(s),
    });
    const unfinishedSteps = steps => (steps || []).filter(
      s => !['COMPLETED','SKIPPED'].includes(stepStatus(s))
    );
    const applyBackendSteps = (t, steps) => {
      const mapped = (steps || []).map(mapStep);
      t.backendSteps = steps || [];
      t.steps = mapped; // never invent a placeholder step
      t.stepsLoaded = true;
      return mapped;
    };
    // acc holds answer codes (see FB below).
    const feedbackPayload = acc => {
      const payload = {};
      if(acc.feel) payload.task_difficulty = acc.feel;
      if(acc.helped && acc.helped !== 'OTHER') payload.helped_by = acc.helped;
      // The child picks the hardest part directly: nothing is guessed.
      if(acc.hard) payload.hardest_part = acc.hard;
      return payload;
    };
    const rebuildSessionItems = (t, steps, state) => {
      if(!session) return [];
      const unfinished = unfinishedSteps(steps);
      const total = steps.length || unfinished.length || 1;
      const done = Math.max(0, total - unfinished.length);
      let aligned = unfinished;
      const pos = state?.current_step_position;
      if(pos != null){
        const idx = unfinished.findIndex(s => s.position === pos);
        if(idx > 0) aligned = unfinished.slice(idx);
        else if(idx === -1) aligned = unfinished.filter(s => s.position >= pos);
      }
      if(!aligned.length) aligned = unfinished;
      session.items = aligned.map(s => ({
        id:'s'+s.id, backendStepId:s.id, pos:s.position,
        text:s.description, min:s.estimated_minutes || 5, weight:1/total,
      }));
      session.progress = Math.min(1, done/total);
      if(t){
        t.backendSteps = steps;
        t.steps = steps.map(mapStep);
        t.stepsLoaded = true;
      }
      return session.items;
    };

    // Labels come from nav.<k> in the locale files.
    const NAV = {
      child:[{k:'me',i:'user'},{k:'today',i:'sun'},{k:'focus',i:'target'},{k:'market',i:'gift'}],
      caregiver:[{k:'home',i:'home'},{k:'tasks',i:'list'},{k:'progress',i:'chart'},{k:'child',i:'user'}]
    };
    const say = t => { const el = document.getElementById('live'); if(el) el.textContent = t; };
    // The UI mode follows the signed-in account (set by /login from GET /auth/me).
    // There is no client-side "pretend to be the child" mode any more.
    {
      let sessRole = null;
      try { sessRole = JSON.parse(localStorage.getItem(SES))?.role || null; } catch (e) {}
      if (sessRole === 'child' || sessRole === 'caregiver') {
        S.role = sessRole;
        if (!NAV[S.role].some(n => n.k === S.screen)) S.screen = NAV[S.role][0].k;
      }
    }
    // Links from other pages: /?screen=tasks, /?screen=child&add=1. Used once.
    const link = new URLSearchParams(window.location.search);
    if (NAV[S.role].some(n => n.k === link.get('screen'))) { S.screen = link.get('screen'); S.history = []; }
    if (link.size) window.history.replaceState(null, '', window.location.pathname);

    // ============================================================
    // DIALOG
    // ============================================================
    const scrim=document.getElementById('scrim'), dlg=document.getElementById('dialog');
    let lastFocus=null, onClose=null;
    function openDialog(html, {onclose=null, focus='button'}={}){
      lastFocus=document.activeElement; onClose=onclose;
      dlg.classList.remove('left', 'wide'); delete dlg.dataset.locked;
      dlg.innerHTML=html; scrim.classList.add('open');
      // Dialogs can contain the avatar stage too; mount the selected Rive
      // collectible there instead of leaving an empty canvas host.
      maybeMountCollectible();
      const f=dlg.querySelector(focus)||dlg.querySelector('button'); if(f) f.focus();
    }
    // Something didn't save: say so plainly (nothing is kept "locally").
    function showSaveError(message){
      openDialog(`<h2 id="dlg-title">${tx('dash.notSaved')}</h2><p>${esc(message)}</p>
        <button class="btn block" id="save-err-ok">${tx('common.ok')}</button>`, { focus: '#save-err-ok' });
      dlg.querySelector('#save-err-ok').onclick = closeDialog;
    }
    function closeDialog(){
      if(!scrim.classList.contains('open')) return;
      scrim.classList.remove('open'); dlg.innerHTML='';
      if(lastFocus&&lastFocus.isConnected) lastFocus.focus();
      const cb=onClose; onClose=null; if(cb) cb();
    }
    document.addEventListener('keydown', e=>{
      if(!scrim.classList.contains('open')) return;
      if(e.key==='Escape'){ e.preventDefault(); if(!dlg.dataset.locked) closeDialog(); return; }
    }, { signal });
    scrim.addEventListener('mousedown', e=>{ if(e.target===scrim && !dlg.dataset.locked) closeDialog(); }, { signal });

    // ============================================================
    // SESSION
    // ============================================================

    async function startSession(taskId){
      const t=S.tasks.find(x=>x.id===taskId); if(!t || t.done) return;
      let items=null, progress=0, backend=false, breaksLeft=0;

      if(t.backendId){
        try {
          let steps = (t.backendSteps && t.backendSteps.length) ? t.backendSteps : [];
          if(!steps.length){
            steps = await getTaskSteps(getToken, t.backendId);
            applyBackendSteps(t, steps);
          }
          if(!steps.length){
            // Steps are made by the caregiver (AI breakdown). Don't invent any.
            say(stepsIntro(tx, t.stepsSource, 0));
            return;
          }

          // Reconcile the prototype focus screen with the authoritative FSM.
          let state = null;
          try { state = await getFocusState(getToken, t.backendId); } catch(err) { /* try start below */ }
          if(state){
            if(stepStatus({status:state.task_status}) === 'COMPLETED' || state.focus_state === 'COMPLETED'){
              t.done = true; save(); render(); say(tx('dash.alreadyDone')); return;
            }
            if(state.focus_state === 'INITIATED'){
              await startFocus(getToken, t.backendId);
              state = await getFocusState(getToken, t.backendId);
            } else if(state.focus_state === 'INACTIVE'){
              await letsGo(getToken, t.backendId);
              state = await getFocusState(getToken, t.backendId);
            } else if(state.focus_state === 'BREAK'){
              await resumeFocus(getToken, t.backendId);
              state = await getFocusState(getToken, t.backendId);
            }
          } else {
            await startFocus(getToken, t.backendId);
            state = await getFocusState(getToken, t.backendId);
          }

          const unfinished = unfinishedSteps(steps);
          if(!unfinished.length){
            t.done = true; save(); render(); say(tx('dash.alreadyDone')); return;
          }
          const total = steps.length || unfinished.length;
          const done = Math.max(0, total - unfinished.length);
          let aligned = unfinished;
          const pos = state?.current_step_position;
          if(pos != null){
            const idx = unfinished.findIndex(s => s.position === pos);
            if(idx > 0) aligned = unfinished.slice(idx);
            else if(idx === -1) aligned = unfinished.filter(s => s.position >= pos);
          }
          if(!aligned.length) aligned = unfinished;
          items = aligned.map(s => ({
            id:'s'+s.id, backendStepId:s.id, pos:s.position,
            text:s.description, min:s.estimated_minutes || 5, weight:1/total,
          }));
          progress = Math.min(1, done/total);
          backend = true;
          breaksLeft = state?.breaks_left ?? 0;
          say(tx('dash.synced'));
        } catch(err) {
          console.error('Could not start the focus session:', err.message);
          if (isNotFound(err)) { taskGone(taskId); return; }
          if (isDev()) {
            openDialog(`<h2 id="dlg-title">${tx('dash.dev.startFailed')}</h2><p class="small">${esc(backendErrorMessage(err))}</p>
              <button class="btn block" id="start-err-ok">${tx('common.ok')}</button>`, { focus: '#start-err-ok' });
            dlg.querySelector('#start-err-ok').onclick = closeDialog;
          } else {
            say(tx('dash.startFailed'));
          }
          return;
        }
      }

      if(!items){
        // Local-only (never synced) task. Use its own steps; never invent one.
        const source = t.steps || [];
        if(!source.length){ say(stepsIntro(tx, null, 0)); return; }
        const w=1/source.length;
        items=source.map((s,i)=>({id:'s'+i,text:s.t,min:s.m,weight:w}));
        progress=0;
      }
      session={
        taskId, backend, backendId: t.backendId || null, breaksLeft,
        fsm:'INITIATED', items, progress,
        left:0, tick:null, idle:null, stuck:[], overtime:false,
        totalSteps: items.length,
      };
      go('focus');
    }
    // The task was deleted, or hidden by the safety check, while the child had
    // it on screen: take it off the list kindly instead of "try again".
    function taskGone(taskId){
      endSession();
      S.tasks=S.tasks.filter(x=>x.id!==taskId);
      go('today');
      openDialog(`<h2 id="dlg-title">${tx('task.gone')}</h2>
        <button class="btn block" id="gone-ok">${tx('common.ok')}</button>`, { focus: '#gone-ok' });
      dlg.querySelector('#gone-ok').onclick = closeDialog;
    }
    function beginStep(){
      session.fsm='ACTIVE'; session.overtime=false;
      session.left=stepSeconds(session.items[0].min);
      session.total=session.left;
      clearInterval(session.tick);
      session.tick=setInterval(()=>{
        if(session.fsm!=='ACTIVE') return;
        session.left--;
        if(session.left<=0 && !session.overtime){ session.overtime=true; paintRing(); say(tx('dash.timerDone')); }
        paintRing();
      },1000);
      touch(); render();
    }
    function touch(){
      clearTimeout(session.idle);
      if(session.fsm!=='ACTIVE') return;
      const ms=idleSeconds(session.items[0].min)*1000;
      session.idle=setTimeout(goQuiet, ms);
    }
    function goQuiet(){
      if(!session||session.fsm!=='ACTIVE') return;
      session.fsm='INACTIVE'; render();
      const resume = () => {
        if(!session) return;
        session.fsm='ACTIVE'; touch(); render();
        if(session.backend){
          // The prototype's idle timer can fire before the backend marks the
          // task INACTIVE; LETS_GO is only valid from INACTIVE.
          getFocusState(getToken, session.backendId).then(state => {
            if(state?.focus_state === 'INACTIVE') return letsGo(getToken, session.backendId);
            return null;
          }).catch(err => {
            console.warn('Could not resume backend focus session:', err.message);
          });
        }
      };
      openDialog(`
        <h2 id="dlg-title">${tx(kid()?'dash.idle.kidTitle':'dash.idle.adultTitle')}</h2>
        <div style="margin:20px 0;">${AVATAR_STAGE('wait')}</div>
        <p class="muted" style="font-size:1.1rem; margin-bottom:24px;">${tx(kid()?'dash.idle.kidBody':'dash.idle.adultBody')}</p>
        <div class="actions">
          <button class="btn lg block" data-a="resume">${tx(kid()?'dash.idle.kidResume':'dash.idle.adultResume')}</button>
          <button class="btn quiet block" data-a="break">${tx('dash.takeBreak')}</button>
        </div>`, {onclose:()=>{ if(session&&session.fsm==='INACTIVE') resume(); }});
      dlg.querySelector('[data-a="resume"]').onclick=()=>{ resume(); closeDialog(); };
      dlg.querySelector('[data-a="break"]').onclick=()=>{ closeDialog(); takeBreak(); };
    }
    function takeBreak(){
      if(!session) return;
      // The caregiver sets how many breaks a task has. Say so instead of
      // showing a break that the backend refuses.
      if(session.backend && session.breaksLeft<=0){
        openDialog(`<h2 id="dlg-title">${tx('dash.breakUsed.title')}</h2><p>${tx('dash.breakUsed.body')}</p>
          <button class="btn block" id="break-used-ok">${tx('common.ok')}</button>`, { focus: '#break-used-ok' });
        dlg.querySelector('#break-used-ok').onclick = closeDialog;
        return;
      }
      session.breaksLeft--;
      session.fsm='BREAK'; clearTimeout(session.idle);
      session.breakEnds=Date.now()+breakSeconds(session.items[0].min)*1000;
      clearInterval(session.breakTick);
      session.breakTick=setInterval(paintBreak,1000);
      render(); say(tx('dash.onBreak'));
      if(session.backend){
        apiTakeBreak(getToken, session.backendId).catch(err => {
          console.warn('Could not save break to backend:', err.message);
        });
      }
    }
    // The break clock. At zero it invites the child back; it never forces them.
    function paintBreak(){
      const el=document.getElementById('break-clock');
      if(!el || !session || session.fsm!=='BREAK') return;
      const left=Math.ceil((session.breakEnds-Date.now())/1000);
      if(left>0){ el.textContent=clockText(left); return; }
      clearInterval(session.breakTick);
      el.textContent=tx('break.over'); el.style.fontSize='1.2rem'; say(tx('break.over'));
    }
    function resumeBreak(){
      if(!session) return;
      clearInterval(session.breakTick);
      session.fsm='ACTIVE'; touch(); render();
      if(session.backend){
        resumeFocus(getToken, session.backendId).catch(err => {
          console.warn('Could not resume focus on backend:', err.message);
        });
      }
    }

    async function doneStep(){
      if(!session || session.busy) return;
      const s=session.items[0];
      if(!s) return;
      session.busy=true;

      if(session.backend && s.backendStepId){
        try {
          const res = await completeStep(getToken, session.backendId, s.backendStepId, s.pos);
          if(res?.result === 'TASK_COMPLETED'){
            session.items.shift();
            session.progress=1;
            earn(POINTS.step);
            session.busy=false;
            return finishSession(true);
          }
        } catch(err) {
          console.error('Could not save step completion:', err.message);
          if (isNotFound(err)) { taskGone(session.taskId); return; }
          session.busy=false;
          showSaveError(tx('dash.stepNotSaved'));
          return;
        }
      }

      session.items.shift();
      session.progress=Math.min(1, session.progress+s.weight);
      earn(POINTS.step);
      session.busy=false;
      if(!session.items.length) return finishSession(false);
      beginStep();
    }
    function deferStep(){
      // "Later" ends this run without completing the task. No points are
      // awarded and the task stays incomplete, so starting it again begins
      // from the first step exactly like a fresh start.
      const t=S.tasks.find(x=>x.id===session.taskId);
      endSession();
      go('today');
      say(t ? tx('dash.deferred', {title:t.title}) : tx('dash.deferredPlain'));
    }
    function askStuck(){
      openDialog(`
        <h2 id="dlg-title">${tx(kid()?'dash.stuck.kidTitle':'dash.stuck.adultTitle')}</h2>
        <div class="opts" style="margin: 16px 0;">
          <button class="opt" data-r="big">
            <span style="background:var(--primary-wash); color:var(--primary-dark); padding:12px; border-radius:12px;">${icon('list',24)}</span>
            ${tx('dash.stuck.big')}
          </button>
          <button class="opt" data-r="unclear">
            <span style="background:var(--primary-wash); color:var(--primary-dark); padding:12px; border-radius:12px;">${icon('help',24)}</span>
            ${tx('dash.stuck.unclear')}
          </button>
        </div>
        <button class="btn quiet block" data-a="close">${tx('dash.stuck.never')}</button>`);
      dlg.querySelectorAll('[data-r]').forEach(b=>b.onclick=async()=>{
        const r=b.dataset.r; session.stuck.push(r); closeDialog();
        const current=session.items[0];
        if(session.backend && current?.backendStepId){
          openDialog(`
            <div style="padding:40px 0; display:flex; flex-direction:column; align-items:center; gap:32px;">
              ${AVATAR_STAGE('spin')}
              <h2 id="dlg-title">${tx('focus.stuck.thinking')}</h2>
            </div>`);
          dlg.dataset.locked = '1';
          try {
            const res = await handleStuck(
              getToken, session.backendId, current.backendStepId,
              r==='big' ? 'TOO_LONG' : 'CONFUSED', current.pos
            );
            closeDialog();
            if(res?.outcome === 'BREAK'){
              session.fsm='BREAK'; render();
              say(tx('dash.takingBreak')); // res.message is English API text
              return;
            }
            const steps = await getTaskSteps(getToken, session.backendId);
            let state = null;
            try { state = await getFocusState(getToken, session.backendId); } catch(e){}
            const t = S.tasks.find(x=>x.id===session.taskId);
            if(t) applyBackendSteps(t, steps);
            rebuildSessionItems(t, steps, state);
            beginStep();
            say(tx('dash.stepChanged'));
          } catch(err) {
            closeDialog();
            if (isNotFound(err)) { taskGone(session.taskId); return; }
            if (isDev()) {
              // Show the real failure (e.g. AI provider or safety check down)
              // instead of faking an AI answer with a local split.
              console.error('Stuck help failed on the backend:', err.message);
              openDialog(`<h2 id="dlg-title">${tx('dash.dev.stuckFailed')}</h2>
                <p class="small">${esc(backendErrorMessage(err))}</p>
                <button class="btn block" id="stuck-err-ok">${tx('common.ok')}</button>`, { focus: '#stuck-err-ok' });
              dlg.querySelector('#stuck-err-ok').onclick = closeDialog;
              return;
            }
            console.error('Stuck help failed:', err.message);
            showSaveError(tx('dash.stuckFailed'));
          }
        }
      });
      dlg.querySelector('[data-a="close"]').onclick=closeDialog;
    }

    function finishSession(){
      if(!session) return;
      session.fsm='COMPLETED'; clearInterval(session.tick); clearTimeout(session.idle);
      const t=S.tasks.find(x=>x.id===session.taskId);
      if(t){
        t.done=true; t.status='COMPLETED'; t.focusState='COMPLETED';
        const k=todayKey(); S.done[k]=(S.done[k]||0)+1;
        S.notes.unshift({id:Date.now(),type:'CAREGIVER_UPDATE', key:'dash.note.finished', vars:{name:S.child.name, title:t.title}, when:'', read:false});
      }
      earn(POINTS.task + (rewardPoints(t?.reward) || 0));
      save(); render(); if(t) celebrate(t);
    }
    function endSession(){ if(session){clearInterval(session.tick); clearInterval(session.breakTick); clearTimeout(session.idle);} session=null; }

    function celebrate(task){
      const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
      const cols=['#6366f1','#ec4899','#10b981','#f59e0b','#8b5cf6'];
      const bits=reduce?'':Array.from({length:30},(_,i)=>{
        const a=(i/30)*Math.PI*2;
        return `<i style="background:${cols[i%5]};--dx:${Math.cos(a)*180|0}px;--dy:${(Math.sin(a)*180+60)|0}px;--rot:${i*47}deg;animation-delay:${(Math.random()*150)|0}ms"></i>`;
      }).join('');
      openDialog(`
        <div class="burst">${bits}</div>
        <div style="margin:20px 0;">${AVATAR_STAGE('cheer')}</div>
        <h2 id="dlg-title" style="font-size:2.5rem; color:var(--primary-dark)">${tx(kid()?'dash.celebrate.kidTitle':'focus.completed.title')}</h2>
        <p class="muted" style="font-size:1.2rem">${esc(tx('dash.celebrate.body', {title:task.title}))}${task.reward?`<br><strong style="color:var(--text-main)">${esc(tx('dash.celebrate.reward', {reward: tx('common.points', {n:task.reward})}))}</strong>`:''}</p>
        <div class="row" style="justify-content:center; margin-bottom:24px;">
          <span class="chip brand">${tx('dash.celebrate.points', {n:session.earned})}</span>
          <span class="chip warn">${icon('flame',16)} <span id="cel-streak">${tx('dash.streakDays', {n:Math.max(1, streak())})}</span></span>
        </div>
        <button class="btn lg block" data-a="fb">${tx(kid()?'dash.celebrate.kidFeedback':'dash.celebrate.adultFeedback')}</button>`,
        {onclose:()=>{ endSession(); go('today'); }});
      dlg.querySelector('[data-a="fb"]').onclick=()=>{ onClose=null; askFeedback(task); };
      // The streak loaded with the page doesn't include this task yet.
      if(task.backendId) getProgressSummary(getToken, S.childId).then(r => {
        S.backendStreak = r.current_streak || 0; S.points = r.points || 0; save();
        const el = document.getElementById('cel-streak');
        if(el) el.textContent = tx('dash.streakDays', {n:S.backendStreak});
      }).catch(err => console.warn('Could not refresh the streak:', err.message));
    }

    // Answers are codes; the text comes from the locale files.
    const FB=[
      {k:'feel', qKey:'dash.fb.feel', a:['SUPER_EASY','JUST_OKAY','A_LITTLE_DIFFICULT','VERY_DIFFICULT'],
       label:c=>tx(`feedback.task_difficulty.${c}`)},
      {k:'helped', qKey:'feedbackQ.helped_by', a:['SMALL_STEPS','ENCOURAGEMENT','TIMER','OTHER'],
       label:c=>c==='OTHER' ? tx('dash.fb.other') : tx(`feedback.helped_by.${c}`)},
      {k:'hard', qKey:'feedbackQ.hardest_part',
       a:['GETTING_STARTED','UNDERSTANDING','STAYING_FOCUSED','REMEMBERING_NEXT_STEP','NOTHING_DIFFICULT'],
       label:c=>tx(`feedback.hardest_part.${c}`)},
    ];
    function askFeedback(task, i=0, acc={}){
      const q=FB[i];
      openDialog(`
        <p class="lbl">${tx('dash.fb.question', {n:i+1, total:FB.length})}</p>
        <h2 id="dlg-title" style="margin-bottom:24px;">${esc(tx(q.qKey))}</h2>
        <div class="opts">${q.a.map(a=>`<button class="opt" data-v="${a}">${esc(q.label(a))}</button>`).join('')}</div>`,
        {onclose:()=>{ endSession(); go('today'); }});
      dlg.dataset.locked='1';
      dlg.querySelectorAll('[data-v]').forEach(b=>b.onclick=()=>{
        acc[q.k]=b.dataset.v;
        if(i+1<FB.length) askFeedback(task,i+1,acc);
        else{
          S.feedback.unshift({task:task.title,...acc,date:todayKey()}); learnPrefs(); save();
          if(task?.backendId){
            const payload = feedbackPayload(acc);
            if(Object.keys(payload).length){
              submitFeedback(getToken, task.backendId, payload).catch(err => {
                console.error('Could not save feedback to backend:', err.message);
                closeDialog();
                showSaveError(tx('dash.fb.notSaved'));
              });
            }
          }
          openDialog(`
            <div style="margin:20px 0;">${AVATAR_STAGE('cheer')}</div>
            <h2 id="dlg-title">${tx('dash.fb.thanks')}</h2>
            <p class="muted" style="margin-bottom:24px;">${tx('dash.fb.remember')}</p>
            <button class="btn lg block" data-a="ok">${tx('common.done')}</button>`,
            {onclose:()=>{ endSession(); go('today'); }});
          dlg.querySelector('[data-a="ok"]').onclick=closeDialog;
        }
      });
    }
    function learnPrefs(){
      const c={}; S.feedback.forEach(f=>{ if(f.helped&&f.helped!=='OTHER') c[f.helped]=(c[f.helped]||0)+1; });
      const top=Object.entries(c).sort((a,b)=>b[1]-a[1]).slice(0,3).map(e=>e[0]);
      if(top.length) S.prefs=top;
    }
    function earn(n){ session.earned = (session.earned || 0) + n; addPoints(n); }
    function addPoints(n){
      const before=S.points;
      S.points+=n; save();
      // Announce accessories that crossed their unlock threshold just now.
      const newlyUnlocked = ACCESSORIES.filter(a =>
        getAccessoryCost(a.id) > before && getAccessoryCost(a.id) <= S.points && isAccessoryAllowed(S.collectible, a.id)
      );
      // Refresh immediately so newly affordable accessories lose their lock
      // in the Market without needing a page reload.
      render();
      if(newlyUnlocked.length) say(tx('dash.unlocked', {names:newlyUnlocked.map(a=>tx(a.nameKey)).join(', ')}));
    }

    // ============================================================
    // DERIVED DATA
    // ============================================================
    function streak(){
      // Prefer the authoritative backend streak once hydrated.
      if(typeof S.backendStreak === 'number') return S.backendStreak;
      let n=0, d=new Date();
      if(!S.done[todayKey()]) d.setDate(d.getDate()-1);
      for(;;){ const k=indiaDay(d); if(S.done[k]){n++; d.setDate(d.getDate()-1);} else break; }
      return n;
    }
    const unread=()=>S.notes.filter(n=>!n.read).length;
    const kid=()=>S.role==='child';
    const esc=s=>String(s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
    const BADGES=[{n:'dash.badge.firstStep',p:50,i:'check'},{n:'dash.badge.streak3',p:150,i:'flame'},
                  {n:'dash.badge.tenTasks',p:300,i:'star'},{n:'dash.badge.helper',p:500,i:'gift'}];
    const langOptions = sel => LANGUAGES.map(l =>
      `<option value="${l}" lang="${l}" ${l===sel?'selected':''}>${LANGUAGE_NAMES[l]}</option>`).join('');
    // Old saves and older tasks stored repeats as English words.
    const RECUR_CODES = {'Daily':'DAILY','Weekdays':'WEEKDAYS','Weekly':'WEEKLY','3x a week':'THRICE_WEEKLY'}; // i18n-ignore
    const recurCode = r => RECUR_CODES[r] || String(r || 'DAILY').toUpperCase();
    const noteText = n => n.key ? tx(n.key, n.vars) : (n.msg || '');
    // Backend notification -> feed item. Text comes from its message code when it
    // has one (shown in the current language); older rows keep their stored text.
    const fromBackendNote = n => ({
      id: n.id, type: n.type, msg: n.message, at: n.scheduled_at,
      key: n.message_key || null, vars: n.message_params || null,
    });
    const noteWhen = n => {
      return showTime(n.at, dateLocale()) || n.when || tx('dash.justNow');
    };

    async function showNotificationsModal() {
      S.notes.forEach(n => { n.read = true; });
      save();

      let backendNotes = [];
      try {
        backendNotes = await getNotifications(getToken);
      } catch (err) {
        console.warn('Could not fetch notifications from backend:', err);
      }

      const allNotes = (Array.isArray(backendNotes) && backendNotes.length > 0)
        ? backendNotes.map(n => ({ ...fromBackendNote(n), read: true }))
        : S.notes;

      openDialog(`
        <div style="text-align:left; max-width:420px; width:100%;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:18px;">
            <h2 style="font-size:1.4rem; font-weight:800; margin:0; display:flex; align-items:center; gap:8px;">
              <span>🔔</span> ${tx('dash.notifications')}
            </h2>
            <button id="notif-close-x" class="btn sm quiet" style="font-size:0.85rem; padding:4px 10px;">${tx('dash.notes.close')}</button>
          </div>

          <div style="max-height:360px; overflow-y:auto; display:flex; flex-direction:column; gap:10px; padding-right:4px;">
            ${allNotes.length === 0 ? `
              <div style="text-align:center; padding:32px 16px; color:var(--text-muted, #94a3b8);">
                <div style="font-size:2rem; margin-bottom:8px;">🔕</div>
                <div style="font-weight:700; color:var(--text-main, #ffffff);">${tx('dash.notes.empty')}</div>
                <div style="font-size:0.85rem; margin-top:4px;">${tx('dash.notes.emptyBody')}</div>
              </div>
            ` : allNotes.map(n => `
              <div style="padding:14px 16px; border-radius:16px; background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.12); display:flex; gap:12px; align-items:flex-start;">
                <span style="font-size:1.2rem; line-height:1; margin-top:2px;">
                  ${n.key === 'notify.msg.TASK_BLOCKED' ? '⚠️' : n.type === 'TASK_REMINDER' ? '⏰' : n.type === 'CAREGIVER_UPDATE' ? '🎉' : '🔔'}
                </span>
                <div style="flex:1;">
                  <div style="font-size:0.95rem; font-weight:700; color:var(--text-main, #ffffff); line-height:1.4;">${esc(noteText(n))}</div>
                  <div style="font-size:0.75rem; color:var(--text-muted, #94a3b8); font-weight:600; margin-top:4px;">${esc(noteWhen(n))}</div>
                </div>
              </div>
            `).join('')}
          </div>

          <div style="margin-top:20px; display:flex; justify-content:flex-end;">
            <button id="notif-close-btn" class="btn block" style="background:#6366f1; color:white; border:none; padding:12px 20px; border-radius:12px; font-weight:700; cursor:pointer;">
              ${tx('common.done')}
            </button>
          </div>
        </div>
      `, { focus: '#notif-close-btn' });

      if (dlg.querySelector('#notif-close-x')) dlg.querySelector('#notif-close-x').onclick = closeDialog;
      if (dlg.querySelector('#notif-close-btn')) dlg.querySelector('#notif-close-btn').onclick = closeDialog;

      render();
    }

    // ============================================================
    // RENDER
    // ============================================================
    function go(screen){ 
      // The child's rebuilt screens are the new ones (full load: new styles).
      if(kid() && screen === 'today'){ leaveTo('/'); return; }
      if(kid() && screen === 'focus'){ leaveTo('/focus'); return; }
      if(kid() && screen === 'me'){ leaveTo('/me'); return; }
      if(kid() && screen === 'market'){ leaveTo('/market'); return; }
      if(!S.history) S.history = [];
      if(S.screen && S.screen !== screen && S.screen !== 'login') S.history.push(S.screen);
      S.screen=screen; 
      save(); 
      render(); 
    }
    function goBack(){
      if(S.history && S.history.length > 0) {
        S.screen = S.history.pop();
        save();
        render();
      }
    }

    // Side menu on wide screens, bottom tabs on narrow ones.
    function layoutNav(){
      const wide = window.innerWidth >= 900;
      document.getElementById('side').style.display = wide ? 'block' : 'none';
      document.getElementById('tabs').style.display = wide ? 'none' : 'grid';
      document.querySelector('.body').style.gridTemplateColumns = wide ? '260px 1fr' : '1fr';
    }
    window.addEventListener('resize', layoutNav, { signal });

    function render(){
      if(signal.aborted) return; // the dashboard is no longer on screen
      document.body.dataset.audience = kid() ? 'kid' : 'adult';
      const appbar = document.querySelector('.appbar');
      const side = document.getElementById('side');
      const tabs = document.getElementById('tabs');
      appbar.style.display = 'flex';
      layoutNav();

      const nav=NAV[S.role]; if(!nav.some(n=>n.k===S.screen)) S.screen=nav[0].k;

      const navHtml=nav.map(n=>`<button class="tab" data-go="${n.k}" ${S.screen===n.k?'aria-current="page"':''}>
        <span class="ic">${icon(n.i,24)}</span><span style="margin-top:4px">${tx(`nav.${n.k}`)}</span></button>`).join('');
      side.innerHTML=`<p class="navlbl">${tx(kid()?'dash.nav.kid':'dash.nav.caregiver')}</p>${navHtml}`;
      tabs.innerHTML=navHtml;
      tabs.style.gridTemplateColumns=`repeat(${nav.length},1fr)`;

      document.getElementById('ab-avatar').innerHTML = kid()
        ? `<span class="ab-av" style="display:flex;align-items:center;justify-content:center;background:#312e81;border-radius:50%;width:48px;height:48px;overflow:hidden;">${AVATAR_STAGE('idle','small')}</span>`
        : `<span style="width:48px;height:48px;border-radius:50%;background:#312e81;color:#a5b4fc;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(49,46,129,0.3)">${icon('user',24)}</span>`;
      document.getElementById('ab-title').textContent = kid() ? tx('dash.hiName', {name:S.child.name}) : tx('dash.coachTitle');
      document.getElementById('ab-sub').textContent = kid() ? tx(`nav.${S.screen}`) : [S.child.name, S.child.klass].filter(Boolean).join(' · ');

      const roleToggle = document.getElementById('role-toggle');
      if (roleToggle) {
        if (kid()) {
          roleToggle.innerHTML = `${icon('user', 20)} <span class="role-text">${tx('dash.role.child')}</span>`;
          roleToggle.setAttribute('title', tx('dash.role.toGrownUp'));
          roleToggle.setAttribute('aria-label', tx('dash.role.toGrownUp'));
        } else {
          roleToggle.innerHTML = `${icon('home', 20)} <span class="role-text">${tx('dash.role.caregiver')}</span>`;
          roleToggle.setAttribute('title', tx('dash.role.toChild'));
          roleToggle.setAttribute('aria-label', tx('dash.role.toChild'));
        }
      }
      
      const bell=document.getElementById('bell');
      bell.innerHTML=icon('bell',24)+(unread()?`<span class="badge">${unread()}</span>`:'');
      bell.style.display = kid() ? 'none' : '';
      bell.onclick = () => showNotificationsModal();

      const backBtn = document.getElementById('backBtn');
      const screenEl = document.getElementById('screen');
      if(S.history && S.history.length > 0 && S.screen !== 'login') {
          backBtn.style.display = '';
          backBtn.innerHTML = icon('arrow-left', 24);
          screenEl.style.paddingLeft = '48px';
      } else {
          backBtn.style.display = 'none';
          screenEl.style.paddingLeft = '0';
      }

      document.getElementById('screen').innerHTML = ({
        today:scToday, focus:scFocus, me:scMe, market:scMarket,
        home:scHome, tasks:scTasks, progress:scProgress, child:scChild
      })[S.screen]();


      document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go));
      document.querySelectorAll('[data-real]').forEach(b=>b.onclick=()=>router.push(b.dataset.real));
      wire();
      maybeMountCollectible();
      if(S.screen==='focus'&&session&&session.fsm!=='INITIATED') paintRing();
      if(S.screen==='focus') paintBreak();
    }

    /* ---------- CHILD: Today ---------- */
    function scToday(){
      const left=S.tasks.filter(t=>!t.done);
      return `
      <div class="today-layout">
        <div class="glass-card full-height-card hero">
          <h2 style="align-self:flex-start; width:100%; text-align:left;">${tx('dash.avatar')}</h2>
          ${AVATAR_STAGE(left.length?'idle':'cheer')}
          <div style="text-align:center; margin-top:103px;">
             <h3>${left.length ? tx('dash.today.left', {n:left.length}) : tx('dash.today.allDone')}</h3>
          </div>
        </div>
        <div class="glass-card full-height-card">
          <h2>${tx('dash.today.title')}</h2>
          <div class="tasklist flex-1" style="margin-top:20px;">
            ${S.tasks.map(t=>`
              <div class="task">
                <span class="icon ${t.done?'done':''}">${icon(t.done?'check':'target',28)}</span>
                <div class="meta">
                  <div class="t">${esc(t.title)}</div>
                  <div class="s">${tx('common.minutesShort', {n:t.minutes})}</div>
                </div>
                ${t.done?`<span class="chip ok">${tx('dash.doneChip')}</span>`:`<button class="btn" data-start="${t.id}">${tx('dash.start')}</button>`}
              </div>`).join('')}
          </div>
        </div>
      </div>`;
    }

    /* ---------- CHILD: Focus ---------- */
    function scFocus(){
      if(!session){
        const left=S.tasks.filter(t=>!t.done);
        return `<div class="focus-layout" style="display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding-bottom:25vh;">
          <h2>${tx('dash.focus.nothing')}</h2>
          <p style="font-size:1.15rem; margin:16px 0 24px;">${tx(left.length?'dash.focus.choose':'dash.focus.allFinished')}</p>
          <button class="btn" data-go="today">${tx('dash.focus.goToday')}</button>
        </div>`;
      }
      const t=S.tasks.find(x=>x.id===session.taskId);

      if(session.fsm==='COMPLETED' || !session.items.length){
        return `<div class="focus-layout" style="display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding-bottom:25vh;">
          ${AVATAR_STAGE('cheer')}
          <h2>${esc(tx('dash.focus.finished', {title:t.title}))}</h2>
          <p style="font-size:1.15rem; margin:16px 0 24px;">${tx('dash.focus.everyStep')}</p>
          <button class="btn" data-go="today">${tx('dash.focus.backToday')}</button></div>`;
      }
      if(session.fsm==='INITIATED'){
        return `<div class="focus-layout">
          <div class="glass-card full-height-card hero">
            <h2 style="align-self:flex-start; width:100%; text-align:left;">${tx('dash.avatar')}</h2>
            ${AVATAR_STAGE('idle')}
          </div>
          <div class="focus-main">
            <h1>${esc(t.title)}</h1>
            <p class="muted" style="font-size:1.15rem; margin-bottom: 20px;">${esc(stepsIntro(tx, t.stepsSource, session.items.length))}</p>
            <div class="stack flex-1" style="width:100%;max-width:420px; overflow-y:auto; margin-bottom: 20px;">
              ${session.items.map((s,i)=>`<div class="rowitem">
                <span class="chip brand">${i+1}</span><span class="push" style="font-weight:700;">${esc(s.text)}</span>
                <span class="small muted tnum">${tx('common.minutesLetter', {n:s.min})}</span></div>`).join('')}
            </div>
            <div class="actions">
              <button class="btn lg block" data-a="begin">${tx('dash.focus.letsGo')}</button>
              <button class="btn quiet block" data-a="quit">${tx('dash.focus.notNow')}</button>
            </div>
          </div>
        </div>`;
      }
      if(session.fsm==='BREAK'){
        return `<div class="focus-layout">
          <div class="glass-card full-height-card hero">
            <h2 style="align-self:flex-start; width:100%; text-align:left;">${tx('dash.avatar')}</h2>
            ${AVATAR_STAGE('wait')}
          </div>
          <div class="focus-main">
            <h1>${tx('dash.focus.breakTitle')}</h1>
            <p class="muted" style="font-size:1.15rem; margin-bottom: 20px;">${tx('dash.focus.breakBody')} ${tx('break.tip')}</p>
            <p id="break-clock" class="tnum" style="font-size:2.5rem; font-weight:800; margin-bottom:12px;"></p>
            ${session.backend ? `<p class="small muted" style="margin-bottom:20px;">${tx('break.left', {n:session.breaksLeft})}</p>` : ''}
            <div class="card flat" style="width:100%;max-width:420px; margin-bottom: 20px;">
              <p class="lbl">${tx('dash.focus.waiting')}</p><p style="font-size:1.2rem; font-weight:700;">${esc(session.items[0].text)}</p>
            </div>
            <div class="actions"><button class="btn lg block" data-a="resume">${tx('dash.focus.ready')}</button></div>
          </div>
        </div>`;
      }
      const doneCount=Math.round(session.progress*100);
      return `<div class="focus-layout focus-active">
        <div class="glass-card full-height-card hero">
          <h2 style="align-self:flex-start; width:100%; text-align:left;">${tx('dash.avatar')}</h2>
          ${AVATAR_STAGE('idle')}
        </div>
        <div class="focus-main">
          <div class="ring" id="ring" style="margin:auto; transform: scale(1.2);">
            <svg viewBox="0 0 120 120"><circle class="track" cx="60" cy="60" r="52"/><circle class="prog" id="prog" cx="60" cy="60" r="52"/></svg>
            <span class="inner"><span class="time tnum" id="tleft">0:00</span><span class="cap" id="tcap">${tx('dash.focus.timeLeft')}</span></span>
          </div>
          <div class="focus-prog">
            <div style="text-align:center; margin-bottom:8px; font-weight:bold;">${tx('dash.focus.progress')}</div>
            <p class="step-text" style="text-align:center; margin-bottom:12px; font-size:1.2rem;">${esc(session.items[0].text)}</p>
            <div class="bar"><i style="width:${doneCount}%"></i></div>
            <div class="actions" style="margin-top: 20px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
               <button class="btn" data-a="done">${icon('check',24)} ${tx('dash.focus.stepDone')}</button>
               <button class="btn quiet" data-a="stuck">${tx('dash.focus.stuck')}</button>
               <button class="btn quiet" data-a="break">${icon('pause',20)} ${tx('dash.focus.break')}</button>
               <button class="btn soft" data-a="defer">${tx('dash.focus.later')}</button>
            </div>
          </div>
        </div>
      </div>`;
    }

    function paintRing(){
      const c=document.getElementById('prog'), t=document.getElementById('tleft'),
            cap=document.getElementById('tcap'), ring=document.getElementById('ring');
      if(!c||!session) return;
      const C=2*Math.PI*52;
      const frac=session.overtime?0:Math.max(0,Math.min(1,session.left/session.total));
      c.style.strokeDasharray=C; c.style.strokeDashoffset=C*(1-frac);
      const s=Math.abs(session.left);
      t.textContent=`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
      if(session.overtime){ ring.classList.add('over'); cap.textContent=tx('dash.focus.noRush'); }
      else{ ring.classList.remove('over'); cap.textContent=tx('dash.focus.timeLeft'); }
      const buddy = document.querySelector('.focus-layout .buddy');
      if (buddy) {
          if (session.overtime) buddy.setAttribute('class', 'buddy dog wait');
          else if (session.left < 10) buddy.setAttribute('class', 'buddy dog cheer');
          else buddy.setAttribute('class', 'buddy dog idle');
      }
    }

    /* ---------- CHILD: Me ---------- */
    function scMe(){
      return `
      <div class="me-layout">
        <div class="glass-card hero full-height-card">
          <div style="position:absolute; top: 20px; right: 20px; font-size: 1.2rem; font-weight: bold;">${esc(S.child.name)}</div>
          <h2 style="align-self:flex-start; width:100%; text-align:left;">${tx('dash.avatar')}</h2>
          ${AVATAR_STAGE('idle')}
        </div>
        <div class="glass-card streak-card">
          <h2>${tx('dash.me.streak')}</h2>
          <div class="stats" style="margin-top: 10px;">
            <div class="stat"><div class="v tnum">${streak()}</div><div class="k">${tx('dash.me.dayStreak')}</div></div>
          </div>
        </div>
        <div class="glass-card rewards-card full-height-card">
          <h2 style="text-align:center;">${tx('dash.me.rewards')}</h2>
          <div class="badges flex-1" style="margin-top: 20px; display:flex; flex-direction:column; gap:10px;">
            ${BADGES.map(b=>`<div class="badge-t ${S.points>=b.p?'':'locked'}" style="width:100%; flex-direction:row; padding:10px; justify-content:flex-start;">
              <span class="m" style="width:40px;height:40px;flex:none;">${icon(b.i,20)}</span>
              <span class="n" style="flex:1;text-align:left;padding-left:10px;">${tx(b.n)}</span>
              <span class="small muted tnum">${tx('common.points', {n:b.p})}</span></div>`).join('')}
          </div>
        </div>
      </div>`;
    }

    /* ---------- CHILD: Market ---------- */
    function marketNote(tab, buddy){
      if(tab === 'buddies') return tx('dash.market.pickBuddy');
      const name = tx(buddy.nameKey);
      if(buddy.allowedAccessories && buddy.allowedAccessories.length === 0) return tx('dash.market.noAccessories', {name});
      const limit = buddy.id === 'robo' ? tx('dash.market.noGlasses', {name})
        : buddy.id === 'sobo' ? tx('dash.market.noCap', {name}) : '';
      const costs = tx('dash.market.costs', {
        cap: tx('accessory.cap.name'), bow: tx('accessory.bow.name'),
        glasses: tx('accessory.glasses.name'), g: getAccessoryCost('glasses'),
        scarf: tx('accessory.scarf.name'), s: getAccessoryCost('scarf'),
        points: S.points,
      });
      return limit ? `${limit} ${costs}` : costs;
    }
    function scMarket(){
      const tab = S.marketTab || 'buddies';
      const chosenBuddy = getCollectible(S.collectible);
      const gridItems = tab === 'buddies'
        ? COLLECTIBLES
        : ACCESSORIES.filter(a => a.id === 'none' || isAccessoryAllowed(chosenBuddy.id, a.id));
      return `
      <div class="market-layout">
        <div class="glass-card full-height-card">
          <div class="row" style="border-bottom: 2px solid var(--border); padding-bottom: 10px; margin-bottom: 20px;">
            <h3 class="push mtab" data-mtab="buddies" style="cursor:pointer; border-right: 2px solid var(--border); text-align:center; ${tab==='buddies'?'color:var(--text-main); font-weight:800;':'color:var(--text-muted); font-weight:600;'}">${tx('dash.market.buddies')}</h3>
            <h3 class="push mtab" data-mtab="accessories" style="cursor:pointer; text-align:center; ${tab==='accessories'?'color:var(--text-main); font-weight:800;':'color:var(--text-muted); font-weight:600;'}">${tx('dash.market.accessories')}</h3>
          </div>
          <div class="grid2 flex-1" style="grid-template-columns: repeat(3, 1fr); align-content: start;">
             ${gridItems.map(item=>{
               const active = tab === 'buddies' ? S.collectible === item.id : S.accessory === item.id;
               const attr = tab === 'buddies' ? 'data-collectible-pick' : 'data-accessory-pick';
               const cost = tab === 'accessories' ? getAccessoryCost(item.id) : 0;
               const locked = tab === 'accessories' && !isAccessoryUnlocked(item.id, S.points);
               const earned = tab === 'accessories' && cost > 0 && !locked;
               const description = tx(item.descriptionKey);
               const hint = locked ? tx('dash.market.unlockAt', {description, n:cost}) : description;
               return `<button ${attr}="${item.id}" title="${esc(hint)}"
                 style="aspect-ratio:1; background:${active?'var(--primary)':'var(--sunken)'}; color:${active?'#fff':'var(--text-muted)'}; border:2px solid ${active?'var(--primary-dark)':'var(--border)'}; border-radius:16px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:6px; cursor:pointer; ${locked?'opacity:0.55; filter:grayscale(70%);':''}">
                 <span style="font-size:1.8rem;">${item.icon}</span>
                 <span style="font-weight:bold; font-size:0.85rem;">${esc(tx(item.nameKey))}</span>
                 ${locked ? `<span class="small tnum" style="font-size:0.72rem;">${tx('dash.market.locked', {n:cost})}</span>`
                   : earned ? `<span class="small tnum" style="font-size:0.72rem;">${tx('dash.market.unlocked')}</span>` : ''}
               </button>`;
             }).join('')}
          </div>
          <p class="small muted" style="margin-top:12px;">${esc(marketNote(tab, chosenBuddy))}</p>
        </div>
        <div class="glass-card full-height-card hero" style="position:relative;">
          <div class="chip brand market-points">${tx('dash.market.points', {n:S.points})}</div>
          <h2 style="align-self:flex-start; width:100%; text-align:left;">${tx('dash.avatar')}</h2>
          ${AVATAR_STAGE('idle')}
        </div>
      </div>`;
    }

    /* ---------- CAREGIVER: Home ---------- */
    const safetyNote = t => {
      const label = safetyLabel(tx, t.safety);
      return label ? `<span class="small" data-safety="${t.safety}" style="display:block; margin-top:6px; font-weight:700; color:var(--${label.tone}-ink);">${esc(label.text)}</span>` : '';
    };
    function scHome(){
      const done=S.tasks.filter(t=>t.done).length;
      return `
      <div class="home-layout" style="padding: 0 40px;">
        <div class="home-header" style="margin-bottom: var(--s10); min-height: var(--tap);">
          <h1 class="push">${tx('nav.today')}</h1>
          <button class="btn sm quiet" data-real="/tasks">${tx('nav.tasks')}</button>
          <button class="btn sm quiet" data-real="/progress">${tx('dash.home.fullReport')}</button>
        </div>
        <div class="stat"><div class="v tnum">${streak()}</div><div class="k">${tx('dash.home.dayStreak')}</div></div>
        <div class="stat"><div class="v tnum">${S.summary ? S.summary.tasks_completed : '–'}</div><div class="k">${tx('dash.home.tasksFinished')}</div></div>
        <div class="stat"><div class="v tnum">${S.tasks.length-done}</div><div class="k">${tx('dash.home.stillToDo')}</div></div>
        <div class="glass-card home-card home-card-wide" style="margin-top: var(--s6);">
          <div class="row" style="margin-bottom:var(--s6);flex:none;"><h2 class="push">${tx('dash.home.todaysTasks')}</h2>
            <button class="btn sm soft" data-go="tasks">${tx('dash.home.manage')}</button></div>
          <div class="card-body">
            ${S.tasks.map(t=>`<div class="rowitem" style="padding:16px; margin-bottom:var(--s3);">
              ${t.at?`<span class="chip ${t.done?'ok':''}">${esc(t.at)}</span>`:''}
              <span class="push" style="font-weight:700;">${esc(t.title)}${safetyNote(t)}</span>
              ${t.done?`<span class="chip ok">${tx('common.done')}</span>`:`<span class="chip">${tx(`priority.${t.priority}`)}</span>`}
            </div>`).join('')}
          </div>
        </div>
        <div class="glass-card home-card" style="margin-top: var(--s6);">
          <div class="row" style="margin-bottom:var(--s6);flex:none;"><h2 class="push">${tx('dash.home.updates')}</h2>
            ${unread()?`<button class="btn sm quiet" data-a="readall">${tx('dash.home.markRead')}</button>`:''}</div>
          <div class="card-body">
            ${S.notes.slice(0,4).map(n=>`<div class="note ${n.read?'read':''}">
              <span class="dot"></span>
              <div><div style="font-weight:700; margin-bottom:4px;">${esc(noteText(n))}</div>
              <div class="small muted">${esc(tx(`notify.${n.type}`))} · ${esc(noteWhen(n))}</div></div>
            </div>`).join('')}
          </div>
        </div>
      </div>`;
    }

    /* ---------- CAREGIVER: Tasks ---------- */
    function scTasks(){
      return `
      <div style="padding: 0 40px;">
        <div class="row" style="margin-bottom: var(--s10);"><h1 class="push">${tx('nav.tasks')}</h1>
          <button class="btn" data-a="new">${icon('plus',20)} ${tx('dash.tasks.new')}</button></div>
        <div id="task-form-container" style="margin-bottom: 24px;"></div>
        <div class="tasklist">
          ${S.tasks.map(t=>`
            <div class="task">
              <div class="meta">
                <div class="t">${esc(t.title)}</div>
                <div class="s">${[esc(t.at), tx('common.minutesShort', {n:t.minutes}), tx(`recurrence.${recurCode(t.recur)}`),
                  tx('dash.tasks.priority', {p: tx(`priority.${t.priority}`)}),
                  t.reward ? tx('common.points', {n:t.reward}) : ''].filter(Boolean).join(' • ')}</div>
                <div class="s" style="margin-top:8px;"><span class="chip">${esc(stepsChip(tx, t.stepsSource, t.steps.length))}</span>${t.backendId && !t.steps.length ? ` <button class="btn sm soft" data-mksteps="${t.id}">${tx('dash.tasks.makeSteps')}</button>` : ''}${t.desc?` <span style="margin-left:8px;">${esc(t.desc)}</span>`:''}</div>
                ${safetyNote(t)}
              </div>
              <div class="row" style="gap:12px;">
                <button class="iconbtn" style="min-width:40px;min-height:40px" data-edit="${t.id}" aria-label="${tx('dash.tasks.edit')}">${icon('edit',18)}</button>
                <button class="iconbtn" style="min-width:40px;min-height:40px;color:var(--bad);" data-del="${t.id}" aria-label="${tx('common.delete')}">${icon('trash',18)}</button>
              </div>
            </div>`).join('')}
        </div>
        ${S.tasks.length?'':`<div class="empty">${icon('list',48)}<h2 style="margin-top:16px;">${tx('dash.tasks.empty')}</h2>
           <p style="margin:16px 0 0;">${tx('dash.tasks.emptyBody')}</p></div>`}
      </div>`;
    }
    // Ask the backend AI to break a task into steps. Never invents steps locally.
    async function makeStepsWithAI(taskBackendId){
      try {
        const steps = await breakdownTask(getToken, taskBackendId, `create-${taskBackendId}`);
        const fresh = await getTask(getToken, taskBackendId).catch(() => null);
        return { steps: steps || [], source: fresh?.steps_source || null, safety: fresh?.safety_status || null, error: null };
      } catch (err) {
        console.error('AI breakdown failed:', err.message);
        const fresh = await getTask(getToken, taskBackendId).catch(() => null);
        return { steps: [], source: null, safety: fresh?.safety_status || null, error: backendErrorMessage(err) };
      }
    }
    function showStepsError({error: reason, safety}){
      if (safety === 'blocked') {
        openDialog(`<h2 id="dlg-title">${tx('safety.blockedTitle')}</h2>
          <p>${tx('safety.blocked')}</p>
          <button class="btn block" id="steps-err-ok">${tx('common.ok')}</button>`, { focus: '#steps-err-ok' });
        dlg.querySelector('#steps-err-ok').onclick = closeDialog;
        return;
      }
      openDialog(`<h2 id="dlg-title">${tx('dash.tasks.noStepsTitle')}</h2>
        <p>${tx('dash.tasks.noStepsBody')}</p>
        ${isDev() ? `<p class="small">${esc(reason)}</p>` : ''}
        <button class="btn block" id="steps-err-ok">${tx('common.ok')}</button>`, { focus: '#steps-err-ok' });
      dlg.querySelector('#steps-err-ok').onclick = closeDialog;
    }

    function taskForm(t){
      const d=t||{title:'',desc:'',minutes:10,at:'17:00',priority:'NORMAL',recur:'DAILY',reward:''};
      const html = `
        <div class="glass-card stack" style="text-align:left; border: 2px solid var(--primary); padding: var(--s6);">
          <h2 style="margin-bottom: 8px;">${tx(t?'dash.tasks.edit':'dash.tasks.new')}</h2>
          <div class="grid2">
            <div class="field"><label for="f-t">${tx('dash.form.title')}</label><input id="f-t" value="${esc(d.title)}" placeholder="${esc(tx('dash.form.titlePlaceholder'))}"></div>
            <div class="field"><label for="f-d">${tx('dash.form.description')}</label><input id="f-d" value="${esc(d.desc)}" placeholder="${esc(tx('dash.form.descriptionPlaceholder'))}"></div>
          </div>
          <div class="grid2">
            <div class="field"><label for="f-at">${tx('dash.form.startTime')}</label><input id="f-at" type="time" value="${d.at}"></div>
            <div class="field"><label for="f-m">${tx('dash.form.minutes')}</label><input id="f-m" type="number" min="1" max="90" value="${d.minutes}"></div>
            <div class="field"><label for="f-p">${tx('dash.form.priority')}</label><select id="f-p">
              ${['LOW','NORMAL','HIGH'].map(p=>`<option value="${p}" ${p===d.priority?'selected':''}>${tx(`priority.${p}`)}</option>`).join('')}</select></div>
            <div class="field"><label for="f-r">${tx('dash.form.repeats')}</label><select id="f-r">
              ${['NONE','DAILY','WEEKDAYS','WEEKLY','THRICE_WEEKLY'].map(r=>`<option value="${r}" ${r===recurCode(d.recur)?'selected':''}>${tx(`recurrence.${r}`)}</option>`).join('')}</select></div>
          </div>
          <div class="field"><label for="f-rw">${tx('dash.form.reward')}</label><input id="f-rw" type="number" min="0" max="100" value="${esc(d.reward)}"></div>
          <div style="display:flex; justify-content:flex-end; gap:16px; margin-top:24px;">
            <button class="btn quiet" id="inline-cancel">${tx('common.cancel')}</button>
            <button class="btn" id="inline-save">${tx('dash.form.save')}</button>
          </div>
        </div>`;
      const container = document.getElementById('task-form-container');
      if(!container) return;
      container.innerHTML = html;
      container.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const titleInput = document.getElementById('f-t');
      if(titleInput) titleInput.focus();
      document.getElementById('inline-cancel').onclick = () => { container.innerHTML = ''; };
      document.getElementById('inline-save').onclick=async()=>{
        const btn=document.getElementById('inline-save');
        const v=id=>document.getElementById(id).value;
        const title=v('f-t').trim(); if(!title){ document.getElementById('f-t').focus(); return; }
        const rec={title,desc:v('f-d').trim(),minutes:+v('f-m')||10,at:v('f-at'), priority:v('f-p'),recur:v('f-r'),reward:v('f-rw').trim()};
        const backendBody={
          title: rec.title,
          description: rec.desc || null,
          scheduled_at: timeToApi(rec.at, t?.scheduledAt),
          priority: priorityValue(rec.priority),
          estimated_minutes: rec.minutes,
          recurrence: rec.recur,
          reward_points: rewardPoints(rec.reward),
        };
        if(btn){ btn.disabled=true; btn.textContent=tx('common.saving'); }
        try{
          if(t){
            const saved = await updateTask(getToken, t.backendId, backendBody);
            Object.assign(t, rec, { scheduledAt: backendBody.scheduled_at, safety: saved?.safety_status || null });
            save(); render(); say(tx('dash.task.saved'));
          } else {
            let created=null, backendSteps=[], stepsSource=null;
            let childId=S.childId;
            if(!childId){
              try{
                const children=await listChildren(getToken);
                const list=Array.isArray(children)?children:children?.items||children?.children||[];
                childId=list[0]?.id||null;
                if(childId) S.childId=childId;
              }catch(e){ /* handled below */ }
            }
            if(!childId){
              showSaveError(tx('dash.task.needChild'));
              return;
            }
            // Throws on failure: handled below, nothing is kept locally.
            created=await createTask(getToken,{ child_id:childId, ...backendBody });
            const made = await makeStepsWithAI(created.id);
            backendSteps = made.steps; stepsSource = made.source;
            const localSteps = backendSteps.map(mapStep);
            S.tasks.push({
              id: created.id,
              backendId: created.id,
              childId,
              status: created?.status || 'PENDING',
              focusState: created?.focus_state || 'INITIATED',
              currentStepPosition: created?.current_step_position ?? null,
              ...rec, scheduledAt: backendBody.scheduled_at, done:false,
              steps: localSteps,
              stepsSource,
              safety: made.safety,
              backendSteps: backendSteps.length ? backendSteps : [],
              stepsLoaded: true,
            });
            save(); render();
            say(tx('dash.task.added'));
            if (made.error) showStepsError(made);
          }
        }catch(err){
          console.error('Task save failed:', err.message);
          showSaveError(tx('dash.task.saveFailed'));
        }finally{
          if(btn && btn.isConnected){ btn.disabled=false; btn.textContent=tx('dash.form.save'); }
        }
      };
    }

    /* ---------- CAREGIVER: Progress ---------- */
    function scProgress(){
      const sum=S.summary;
      if(!S.childId){
        // A caregiver without a child: nothing to report yet.
        return `
        <div style="padding: 0 40px;">
          <h1 style="margin-bottom: var(--s10);">${tx('nav.progress')}</h1>
          <div class="empty">${icon('user',48)}<h2 style="margin-top:16px;">${tx('progress.empty.title')}</h2>
            <p style="margin:16px 0;">${tx('progress.empty.body')}</p>
            <button class="btn" data-a="addchild">${tx('progress.empty.action')}</button></div>
        </div>`;
      }
      return `
      <div style="padding: 0 40px; padding-bottom: 40px;">
        <div class="row" style="margin-bottom: var(--s10); min-height: var(--tap);"><h1 class="push">${tx('nav.progress')}</h1>
          <button class="btn sm soft" data-real="/progress">${tx('dash.home.fullReport')}</button></div>
        ${sum ? `<div class="stats" style="margin-bottom: 24px;">
          <div class="stat"><div class="v tnum">${sum.tasks_completed}</div><div class="k">${tx('dash.home.tasksFinished')}</div></div>
          <div class="stat"><div class="v tnum">${sum.current_streak}</div><div class="k">${tx('dash.home.dayStreak')}</div></div>
          <div class="stat"><div class="v tnum">${sum.longest_streak}</div><div class="k">${tx('dash.home.longestStreak')}</div></div>
        </div>` : `<div class="empty"><p>${tx('dash.home.noProgress')}</p></div>`}
      </div>`;
    }

    /* ---------- CAREGIVER: Child ---------- */
    function scChild(){
      return `
      <div class="child-profile">
        <div class="row child-profile-header"><h1 class="push">${tx('dash.child.title')}</h1>
          ${(S.children||[]).length > 1 ? `<label class="sr" for="c-pick">${tx('dash.child.choose')}</label>
            <select id="c-pick">${S.children.map(c=>`<option value="${c.id}" ${String(c.id)===String(S.childId)?'selected':''}>${esc(c.name)}</option>`).join('')}</select>` : ''}
          <button class="btn soft" data-a="addchild">${tx('dash.child.add')}</button></div>
        <div class="glass-card stack">
          <h3>${tx('dash.myLang.title')}</h3>
          <p class="small muted">${tx('dash.myLang.body')}</p>
          <select id="my-lang" style="align-self:flex-start;" aria-label="${tx('dash.myLang.title')}">${langOptions(getLanguage())}</select>
        </div>
        ${S.childId ? `<div class="glass-card stack">
          <h3>${esc(tx('dash.child.signIn', {name:S.child.name}))}</h3>
          <p>${tx('dash.child.username')}: <strong id="child-username">${tx('common.loading')}</strong></p>
          <p class="small muted">${tx('dash.child.passwordNote')}</p>
          <button class="btn quiet" style="align-self:flex-start;" data-a="resetpw">${tx('dash.child.resetPassword')}</button>
        </div>` : ''}
        <div class="glass-card stack">
          <h3>${tx('dash.pin.title')}</h3>
          <p class="small muted">${tx('dash.pin.body')}</p>
          <p>${tx('dash.pin.status')} <strong id="pin-status">${tx('dash.pin.checking')}</strong></p>
          <div class="row wrap">
            <button class="btn quiet" data-a="setpin">${tx('dash.pin.setOrChange')}</button>
            <button class="btn quiet" data-a="rmpin">${tx('dash.pin.remove')}</button>
          </div>
        </div>
        ${S.childId ? `<div class="glass-card stack">
          <div class="grid2">
            <div class="field"><label for="c-n">${tx('dash.child.name')}</label><input id="c-n" value="${esc(S.child.name)}"></div>
            <div class="field"><label for="c-a">${tx('dash.child.age')}</label><input id="c-a" type="number" min="5" max="16" value="${S.child.age}"></div>
            <div class="field"><label for="c-c">${tx('dash.child.class')}</label><input id="c-c" value="${esc(S.child.klass)}"></div>
            <div class="field"><label for="c-lang">${tx('dash.child.language')}</label><select id="c-lang">${langOptions(S.child.language || 'en')}</select></div>
            <div class="field"><label for="c-br">${tx('dash.child.maxBreaks')}</label><select id="c-br" aria-describedby="c-br-note">
              ${Array.from({length:10},(_,i)=>i+1).map(n=>`<option value="${n}" ${n===(S.child.maxBreaks||3)?'selected':''}>${n}</option>`).join('')}</select>
              <p class="small muted" id="c-br-note">${tx('dash.child.maxBreaksNote')}</p></div>
          </div>
          <div class="field"><label for="c-d">${tx('dash.child.coachKnow')}</label>
            <textarea id="c-d">${esc(S.child.description)}</textarea></div>
          <button class="btn" style="align-self:flex-start;" data-a="savechild">${tx('dash.child.save')}</button>
        </div>
        <div class="glass-card stack">
          <h3>${tx('dash.child.learned')}</h3>
          <div class="row wrap">${S.prefs.map(p=>`<span class="chip grape" style="padding-right:8px;">${esc(tx(`feedback.helped_by.${p}`))}
            <button class="iconbtn" data-rmpref="${esc(p)}" aria-label="${esc(tx('dash.child.removePref', {name: tx(`feedback.helped_by.${p}`)}))}"
              style="min-width:24px;min-height:24px;border-radius:50%;margin-left:6px;background:rgba(255,255,255,0.2);color:white;border:none;box-shadow:none;">${icon('x',14)}</button></span>`).join('')}</div>
          <p class="small muted">${tx('dash.child.learnedNote')}</p>
        </div>` : ''}
      </div>`;
    }

    // ============================================================
    // WIRING
    // ============================================================
    function wire(){
      const on=(sel,fn)=>document.querySelectorAll(sel).forEach(fn);
      on('[data-start]',b=>b.onclick=()=>startSession(+b.dataset.start));
      on('[data-mtab]',b=>b.onclick=()=>{S.marketTab=b.dataset.mtab; save(); render();});
      on('[data-collectible-pick]',b=>b.onclick=()=>{
        S.collectible=b.dataset.collectiblePick;
        // Drop any accessory the new buddy is not allowed to wear.
        if(!isAccessoryAllowed(S.collectible, S.accessory)) S.accessory='none';
        save(); render();
        say(tx('dash.market.selected', {name: tx(getCollectible(S.collectible).nameKey)}));
      });
      on('[data-accessory-pick]',b=>b.onclick=()=>{
        if(!isAccessoryAllowed(S.collectible, b.dataset.accessoryPick)) return;
        if(!isAccessoryUnlocked(b.dataset.accessoryPick, S.points)){
          const cost=getAccessoryCost(b.dataset.accessoryPick);
          say(tx('dash.market.needPoints', {cost, points:S.points}));
          return;
        }
        S.accessory=b.dataset.accessoryPick; save(); render();
        say(tx('dash.market.selected', {name: tx(`accessory.${S.accessory}.name`)}));
      });
      on('[data-edit]',b=>b.onclick=()=>taskForm(S.tasks.find(t=>t.id===+b.dataset.edit)));
      on('[data-del]',b=>b.onclick=()=>{
        const t=S.tasks.find(x=>x.id===+b.dataset.del);
        openDialog(`<h2 id="dlg-title">${tx('dash.task.deleteTitle')}</h2>
          <p class="muted" style="margin-bottom:24px;">${esc(tx('dash.task.deleteBody', {title:t.title}))}</p>
          <div class="actions"><button class="btn danger lg block" data-a="yes">${tx('common.delete')}</button>
          <button class="btn quiet block" data-a="no">${tx('dash.task.keep')}</button></div>`);
        dlg.querySelector('[data-a="no"]').onclick=closeDialog;
        dlg.querySelector('[data-a="yes"]').onclick=async()=>{
          const btn=dlg.querySelector('[data-a="yes"]');
          if(btn){ btn.disabled=true; btn.textContent=tx('dash.task.deleting'); }
          try{ await deleteTask(getToken, t.backendId); }
          catch(err){
            console.error('Task delete failed:', err.message);
            closeDialog();
            showSaveError(tx('dash.task.deleteFailed'));
            return;
          }
          S.tasks=S.tasks.filter(x=>x.id!==t.id); if(session&&session.taskId===t.id) endSession();
          save(); closeDialog(); render();
          say(tx('dash.task.deleted'));
        };
      });
      on('[data-mksteps]',b=>b.onclick=async()=>{
        const t=S.tasks.find(x=>String(x.id)===b.dataset.mksteps); if(!t?.backendId) return;
        b.disabled=true; b.textContent=tx('dash.tasks.makingSteps');
        const made = await makeStepsWithAI(t.backendId);
        if (made.safety) t.safety = made.safety;
        if (made.error) { save(); render(); showStepsError(made); return; }
        t.backendSteps = made.steps; t.steps = made.steps.map(mapStep); t.stepsSource = made.source;
        save(); render(); say(tx('dash.tasks.stepsReady'));
      });
      on('[data-rmpref]',b=>b.onclick=()=>{ S.prefs=S.prefs.filter(p=>p!==b.dataset.rmpref); save(); render(); });

      const act=a=>document.querySelector(`.page [data-a="${a}"]`);
      const bind=(a,fn)=>{const el=act(a); if(el) el.onclick=fn;};
      
      bind('addchild', () => showOnboardingModal(true));
      bind('resetpw', () => {
        openDialog(`<h2 id="dlg-title">${esc(tx('dash.reset.title', {name:S.child.name}))}</h2>
          <p>${esc(tx('dash.reset.body', {name:S.child.name}))}</p>
          <div id="rp-err" class="small" style="display:none;color:#9f1239;"></div>
          <button class="btn block" id="rp-go">${tx('dash.child.resetPassword')}</button>
          <button class="btn quiet block" id="rp-cancel">${tx('common.cancel')}</button>`, { focus: '#rp-cancel' });
        dlg.querySelector('#rp-cancel').onclick = closeDialog;
        dlg.querySelector('#rp-go').onclick = async () => {
          const go = dlg.querySelector('#rp-go'); go.disabled = true; go.textContent = tx('dash.reset.resetting');
          try {
            const res = await resetChildPassword(getToken, S.childId);
            showChildCredentials(S.child.name, res.username, res.password);
          } catch (err) {
            console.error('Password reset failed:', err.message);
            go.disabled = false; go.textContent = tx('dash.child.resetPassword');
            const e = dlg.querySelector('#rp-err'); e.textContent = tx('dash.reset.failed'); e.style.display = 'block';
          }
        };
      });
      const pinStatusEl = document.getElementById('pin-status');
      if (pinStatusEl) {
        getCaregiverPinStatus(getToken)
          .then(r => { pinStatusEl.textContent = tx(r.is_set ? 'dash.pin.on' : 'dash.pin.off'); })
          .catch(err => { pinStatusEl.textContent = tx('common.unavailable'); console.warn('Could not load PIN status:', err.message); });
      }
      bind('setpin', () => {
        openDialog(`<h2 id="dlg-title">${tx('dash.pin.setTitle')}</h2>
          <div class="field"><label for="pin-new">${tx('dash.pin.new')}</label>
            <input id="pin-new" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6"></div>
          <div class="field"><label for="pin-again">${tx('dash.pin.again')}</label>
            <input id="pin-again" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6"></div>
          <div id="pin-err" class="small" style="display:none;color:#9f1239;"></div>
          <button class="btn block" id="pin-save">${tx('dash.pin.save')}</button>
          <button class="btn quiet block" id="pin-cancel">${tx('common.cancel')}</button>`, { focus: '#pin-new' });
        dlg.querySelector('#pin-cancel').onclick = closeDialog;
        dlg.querySelector('#pin-save').onclick = async () => {
          const a = dlg.querySelector('#pin-new').value, b = dlg.querySelector('#pin-again').value;
          const errEl = dlg.querySelector('#pin-err');
          const fail = m => { errEl.textContent = m; errEl.style.display = 'block'; };
          if (!/^[0-9]{4,6}$/.test(a)) return fail(tx('dash.pin.digits'));
          if (a !== b) return fail(tx('dash.pin.mismatch'));
          try { await setCaregiverPin(getToken, a); closeDialog(); render(); say(tx('dash.pin.saved')); }
          catch (err) { console.error('PIN save failed:', err.message); fail(tx('dash.pin.saveFailed')); }
        };
      });
      bind('rmpin', async () => {
        try { await removeCaregiverPin(getToken); render(); say(tx('dash.pin.removed')); }
        catch (err) { console.error('Could not remove PIN:', err.message); say(tx('dash.pin.removeFailed')); }
      });
      const pickChild = document.getElementById('c-pick');
      if (pickChild) pickChild.onchange = () => {
        // Tasks, progress and feedback are loaded per child; reload to re-hydrate.
        S.childId = +pickChild.value; save(); window.location.reload();
      };
      const unameEl = document.getElementById('child-username');
      if (unameEl && S.childId) {
        getChildLogin(getToken, S.childId)
          .then(r => { unameEl.textContent = r.username || tx('dash.child.none'); })
          .catch(err => { unameEl.textContent = tx('common.unavailable'); console.warn('Could not load child login:', err.message); });
      }
      // The caregiver's own screen language (this browser only).
      const myLang = document.getElementById('my-lang');
      if (myLang) myLang.onchange = () => setLanguage(myLang.value);

      bind('new',()=>taskForm(null));
      bind('readall',()=>{S.notes.forEach(n=>n.read=true); save(); render();});
      bind('savechild',async ()=>{
        const edited = {
          name: document.getElementById('c-n').value.trim() || S.child.name,
          age: +document.getElementById('c-a').value || S.child.age,
          klass: document.getElementById('c-c').value.trim(),
          description: document.getElementById('c-d').value.trim(),
          language: document.getElementById('c-lang').value,
          maxBreaks: +document.getElementById('c-br').value,
        };
        // Persist to the backend too. Without this, the next refresh hydrates
        // the old profile from /children and the edit appears to disappear.
        try {
          // Hydration may not have run yet (e.g. first load after login), so
          // resolve the child id on demand instead of skipping the API call.
          let childId = S.childId;
          if(!childId){
            const children = await listChildren(getToken);
            const list = Array.isArray(children) ? children : children?.items || children?.children || [];
            childId = list[0]?.id || null;
            if(childId) S.childId = childId;
          }
          if(!childId){ showSaveError(tx('dash.child.needChild')); return; }
          await updateChild(getToken, childId, {
            name:edited.name, age:edited.age,
            class_name:edited.klass, description:edited.description || null,
            language:edited.language, max_breaks:edited.maxBreaks,
          });
          Object.assign(S.child, edited);
          const listed = (S.children || []).find(c => String(c.id) === String(childId));
          if (listed) listed.name = edited.name;
          save(); render();
          say(tx('dash.child.saved'));
        } catch(err) {
          console.error('Child profile save failed:', err.message);
          showSaveError(tx('dash.child.saveFailed'));
        }
      });
      bind('begin',()=>beginStep()); bind('quit',()=>{ endSession(); go('today'); });
      bind('resume',()=>resumeBreak()); bind('done',()=>doneStep());
      bind('stuck',()=>askStuck()); bind('break',()=>takeBreak()); bind('defer',()=>deferStep());
    }

    const pc=(id,fn)=>{ const el=document.getElementById(id); if(el) el.onclick=fn; };
    // Real account switching: the device signs out and signs in as the other
    // account, so every API call carries that account's own token.
    async function signOutTo(url) {
      endSession();
      try { localStorage.removeItem(SES); } catch (e) {}
      try { await signOut(); } catch (e) { console.warn('Sign-out failed:', e?.message || e); }
      leaveTo(url);
    }
    async function handToChild(child) {
      try {
        const { ticket } = await getChildSignInTicket(getToken, child.id);
        savePendingTicket(sessionStorage, ticket, 'child');
        await signOutTo('/login');
      } catch (err) {
        console.error('Could not switch to the child account:', err.message);
        openDialog(`<h2 id="dlg-title">${tx('dash.switch.failedTitle')}</h2><p>${tx('dash.switch.failedBody')}</p>
          <button class="btn block" id="sw-ok">${tx('common.ok')}</button>`, { focus: '#sw-ok' });
        dlg.querySelector('#sw-ok').onclick = closeDialog;
      }
    }
    // Friendly text for a failed PIN unlock; the API says why with its status code.
    function unlockErrorText(err) {
      const status = Number((String(err?.message || '').match(/^HTTP ([0-9]+)/) || [])[1]);
      if (status === 403) return tx('dash.pin.wrong');
      if (status === 429) return tx('dash.pin.locked');
      if (status === 409) return tx('dash.pin.notSet');
      return tx('common.tryAgain');
    }
    function switchToCaregiver() {
      openDialog(`<h2 id="dlg-title">${tx('dash.switch.toGrownUpTitle')}</h2>
        <div class="field"><label for="sw-pin">${tx('dash.pin.title')}</label>
          <input id="sw-pin" type="password" inputmode="numeric" autocomplete="off" maxlength="6"></div>
        <div id="sw-err" class="small" style="display:none;color:#9f1239;"></div>
        <button class="btn block" id="sw-unlock">${tx('dash.switch.unlock')}</button>
        <button class="btn quiet block" id="sw-password">${tx('dash.switch.password')}</button>
        <button class="btn quiet block" id="sw-cancel">${tx('dash.switch.stay')}</button>`, { focus: '#sw-pin' });
      dlg.querySelector('#sw-cancel').onclick = closeDialog;
      dlg.querySelector('#sw-password').onclick = () => { closeDialog(); signOutTo('/login'); };
      dlg.querySelector('#sw-unlock').onclick = async () => {
        const btn = dlg.querySelector('#sw-unlock'), errEl = dlg.querySelector('#sw-err');
        const pin = dlg.querySelector('#sw-pin').value;
        btn.disabled = true; btn.textContent = tx('dash.switch.checking'); errEl.style.display = 'none';
        try {
          const { ticket } = await caregiverUnlock(getToken, pin);
          savePendingTicket(sessionStorage, ticket, 'caregiver');
          closeDialog();
          await signOutTo('/login');
        } catch (err) {
          console.warn('Caregiver unlock failed:', err.message);
          btn.disabled = false; btn.textContent = tx('dash.switch.unlock');
          errEl.textContent = unlockErrorText(err);
          errEl.style.display = 'block';
          dlg.querySelector('#sw-pin').value = '';
        }
      };
    }
    function toggleRole() {
      if (kid()) { switchToCaregiver(); return; }
      const kids = (S.children && S.children.length) ? S.children
        : (S.childId ? [{ id: S.childId, name: S.child.name }] : []);
      if (!kids.length) { say(tx('dash.child.needChild')); showOnboardingModal(true); return; }
      openDialog(`<h2 id="dlg-title">${tx('dash.switch.toChildTitle')}</h2>
        <p>${tx('dash.switch.toChildBody')}</p>
        ${kids.map(c => `<button class="btn block" data-hand="${c.id}">${esc(tx('dash.switch.to', {name:c.name}))}</button>`).join('')}
        <button class="btn quiet block" id="sw-cancel">${tx('common.cancel')}</button>`, { focus: '#sw-cancel' });
      dlg.querySelector('#sw-cancel').onclick = closeDialog;
      dlg.querySelectorAll('[data-hand]').forEach(b => b.onclick = () => {
        b.disabled = true; b.textContent = tx('dash.switch.switching');
        handToChild(kids.find(c => String(c.id) === b.dataset.hand));
      });
    }

    // Make toggleRole available globally for the button onclick
    window.toggleRole = toggleRole;
    window.goBack = goBack;

    // Shown once after creating a child or resetting its password.
    function showChildCredentials(name, username, password, after = null) {
      openDialog(`
        <h2 id="dlg-title">${esc(tx('dash.child.signIn', {name}))}</h2>
        <p>${tx('dash.cred.body')}</p>
        <div class="glass-card stack" style="font-size:1.1rem;">
          <div>${tx('dash.child.username')}: <strong id="cred-username">${esc(username)}</strong></div>
          <div>${tx('dash.child.password')}: <strong id="cred-password">${esc(password)}</strong></div>
        </div>
        <button class="btn block" id="cred-ok">${tx('dash.cred.saved')}</button>`, { focus: '#cred-ok', onclose: after });
      dlg.dataset.locked = '1';
      dlg.querySelector('#cred-ok').onclick = closeDialog;
    }

    function showOnboardingModal(force = false) {
      const caregiverName = clerkUser?.fullName || clerkUser?.firstName || '';
      const label = 'font-size:0.85rem; font-weight:700; color:var(--text-muted, #cbd5e1); display:block; margin-bottom:4px;';
      const input = 'width:100%; padding:10px 14px; border-radius:12px; border:2px solid rgba(255,255,255,0.15); background:rgba(255,255,255,0.06); color:var(--text-main, #ffffff); font-weight:600; font-size:0.95rem; box-sizing:border-box;';
      openDialog(`
        <div style="text-align:center; margin-bottom:16px;">
          ${BUDDY('happy')}
          <h2 style="font-size:1.5rem; font-weight:800; margin:12px 0 6px; color:var(--text-main, #f8fafc);">${tx(force ? 'dash.ob.addTitle' : 'dash.ob.setupTitle')}</h2>
          <p class="muted" style="margin:0; font-size:0.95rem; color:var(--text-muted, #94a3b8);">${tx(force ? 'dash.ob.addBody' : 'dash.ob.setupBody')}</p>
        </div>

        <form id="ob-form" style="display:flex; flex-direction:column; gap:12px; text-align:left;">
          <div>
            <label for="ob-caregiver-name" style="${label}">${tx('dash.ob.caregiverName')}</label>
            <input id="ob-caregiver-name" value="${esc(caregiverName)}" style="${input}" required />
          </div>

          <div style="display:grid; grid-template-columns: 2fr 1fr; gap:10px;">
            <div>
              <label for="ob-child-name" style="${label}">${tx('dash.ob.childName')}</label>
              <input id="ob-child-name" placeholder="${esc(tx('dash.ob.childNamePlaceholder'))}" style="${input}" required />
            </div>
            <div>
              <label for="ob-child-age" style="${label}">${tx('dash.child.age')}</label>
              <input id="ob-child-age" type="number" min="3" max="18" value="8" style="${input}" required />
            </div>
          </div>

          <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px;">
            <div>
              <label for="ob-child-class" style="${label}">${tx('dash.ob.class')}</label>
              <input id="ob-child-class" placeholder="${esc(tx('dash.ob.classPlaceholder'))}" style="${input}" required />
            </div>
            <div>
              <label for="ob-child-lang" style="${label}">${tx('dash.ob.language')}</label>
              <select id="ob-child-lang" style="${input}">${langOptions(getLanguage())}</select>
            </div>
          </div>

          <div>
            <label for="ob-child-desc" style="${label}">${tx('dash.ob.know')}</label>
            <textarea id="ob-child-desc" rows="2" placeholder="${esc(tx('dash.ob.knowPlaceholder'))}"
                      style="${input} font-weight:400; font-size:0.9rem; resize:none;"></textarea>
          </div>

          <div id="ob-err" style="display:none; background:#fff1f2; color:#9f1239; padding:8px 12px; border-radius:10px; font-weight:600; font-size:0.85rem;"></div>

          <div style="display:flex; gap:10px; margin-top:8px;">
            ${force ? `<button type="button" id="ob-cancel" style="flex:1; padding:12px; border-radius:12px; border:2px solid rgba(255,255,255,0.15); background:rgba(255,255,255,0.05); color:var(--text-main, #f8fafc); font-weight:700; cursor:pointer;">${tx('common.cancel')}</button>` : ''}
            <button type="submit" id="ob-btn" style="flex:2; background:#6366f1; color:white; font-weight:800; border-radius:12px; padding:14px; border:none; cursor:pointer; font-size:1rem;">${tx('dash.ob.submit')}</button>
          </div>
        </form>
      `, { focus: '#ob-child-name' });

      if (force && dlg.querySelector('#ob-cancel')) {
        dlg.querySelector('#ob-cancel').onclick = closeDialog;
      }

      const form = dlg.querySelector('#ob-form');
      if (form) {
        form.onsubmit = async (e) => {
          e.preventDefault();
          const childName = dlg.querySelector('#ob-child-name').value.trim();
          const age = Number(dlg.querySelector('#ob-child-age').value) || 8;
          const klass = dlg.querySelector('#ob-child-class').value.trim();
          const language = dlg.querySelector('#ob-child-lang').value;
          const desc = dlg.querySelector('#ob-child-desc').value.trim() || null;
          const errDiv = dlg.querySelector('#ob-err');
          const submitBtn = dlg.querySelector('#ob-btn');

          if (!childName || !klass) return;

          submitBtn.disabled = true;
          submitBtn.textContent = tx('dash.ob.saving');
          if (errDiv) errDiv.style.display = 'none';

          try {
            const username = makeChildUsername(childName);
            const password = generateChildPassword();

            const created = await createChild(getToken, {
              name: childName,
              age,
              class_name: klass,
              description: desc,
              language,
              username,
              password,
            });
            if (created?.id) S.childId = created.id;

            S.child.name = childName;
            S.child.age = age;
            S.child.klass = klass;
            S.child.description = desc || '';
            S.child.language = language;
            S.role = 'caregiver';
            S.screen = 'home';
            if (created?.id) S.children = [...(S.children || []), { id: created.id, name: childName }];
            save();
            try { localStorage.removeItem(`focus-buddy-needs-onboarding:${clerkUser?.id || ''}`); } catch (e) {}
            // Show the login once: the password is not stored anywhere. Reload
            // afterwards so tasks and progress hydrate for the new child.
            showChildCredentials(childName, username, password, () => window.location.reload());
            say(tx('dash.ob.saved', {name:childName}));
          } catch (err) {
            console.error('Could not create the child profile:', err.message);
            submitBtn.disabled = false;
            submitBtn.textContent = tx('dash.ob.submit');
            if (errDiv) {
              errDiv.textContent = isDev() ? `${tx('dash.ob.failed')} (${backendErrorMessage(err)})` : tx('dash.ob.failed');
              errDiv.style.display = 'block';
            }
          }
        };
      }
    }
    window.showOnboardingModal = showOnboardingModal;

    pc('pc-logout',()=>{ endSession(); try { localStorage.removeItem('focus-buddy-session'); } catch(e){} signOut().then(() => leaveTo('/login')).catch(() => leaveTo('/login')); say(tx('dash.loggedOut')); });

    render();
    // /classic?switch=1 (the new "For grown-ups" link): the child's PIN dialog.
    if (link.get('switch') === '1' && kid()) switchToCaregiver();
    // Redraw in the new language when it changes (caregiver switch, or another tab).
    signal.addEventListener('abort', onLanguageChange(() => render()));

    // Async sync with real backend data (profile, tasks, progress, feedback, notifications)
    (async () => {
      try {
        // The onboarding form is caregiver-only. A signed-in child cannot list
        // children, so never show it to them just because that list is empty.
        const me = await getMe(getToken).catch((err) => {
          console.warn('Could not load application profile:', err.message);
          return null;
        });
        const backendRole = String(me?.role || '').split('.').pop().toUpperCase();
        if (me?.child) {
          S.childId = me.child.id;
          S.child.name = me.child.name || '';
          // A child account always uses the language its caregiver chose.
          if (me.child.language) { S.child.language = me.child.language; setLanguage(me.child.language); }
        }
        const accountRole = uiRoleFor(backendRole);
        if (accountRole && S.role !== accountRole) {
          S.role = accountRole;
          S.screen = NAV[accountRole][0].k;
          save(); render();
        }

        // A child account cannot call the caregiver-only /children list. Don't
        // abort the whole hydration on that 403 — the task/progress endpoints
        // below still work for child tokens.
        let childList = [];
        if (backendRole === 'CAREGIVER') try {
          const children = await listChildren(getToken);
          childList = Array.isArray(children) ? children : children?.items || children?.children || [];
        } catch (err) {
          console.warn('Could not load children list:', err.message);
        }
        // Role is the prototype's UI mode (child/caregiver), saved in localStorage.
        // Backend hydration must not reset it — otherwise every refresh silently
        // switches the user back to the caregiver default.

        // Prefer the profile the user is currently editing; only fall back to
        // the first child when no id has been stored yet.
        S.children = childList.map(c => ({ id: c.id, name: c.name || '' }));
        const first = childList.find(c => String(c.id) === String(S.childId)) || childList[0] || null;
        let childId = first?.id || null;
        if (first) {
          S.childId = first.id;
          S.child.name = first.name || '';
          S.child.age = first.age || 8;
          S.child.klass = first.class_name || '';
          S.child.description = first.description || '';
          S.child.language = first.language || 'en';
          S.child.maxBreaks = first.max_breaks || 3;
        }

        const asList = d => Array.isArray(d) ? d : d?.items || d?.tasks || d?.feedback || [];
        // Load tasks before the other dashboard data. A child token has no
        // /children access, so its child id comes from the task payload.
        const tasksRes = await listTasks(getToken, childId).then(
          value => ({ status: 'fulfilled', value }),
          reason => ({ status: 'rejected', reason })
        );
        let rawTasks = [];
        if (tasksRes.status === 'fulfilled') {
          rawTasks = asList(tasksRes.value);
          if (!childId && rawTasks.length) childId = rawTasks[0].child_id || null;
          if (!S.childId && childId) S.childId = childId;
        }

        // Hydrate the rest of the dashboard from backend APIs in parallel.
        const [summaryRes, feedbackRes, notesRes] = await Promise.allSettled([
          getProgressSummary(getToken, childId),
          childId && backendRole === 'CAREGIVER' ? getChildFeedback(getToken, childId) : Promise.resolve([]),
          getNotifications(getToken),
        ]);

        // Tasks -> prototype task shape (keeps Today/Home/Tasks screens working).
        if (tasksRes.status === 'fulfilled') {
          {
            const prio = n => n >= 3 ? 'HIGH' : n === 1 ? 'LOW' : 'NORMAL';
            // The list endpoint omits steps; fetch them so the prototype can
            // show real step counts and address the authoritative step IDs.
            const stepResults = await Promise.allSettled(
              rawTasks.map(t => getTaskSteps(getToken, t.id))
            );
            S.tasks = rawTasks.map((t, i) => {
              const rawSteps = stepResults[i].status === 'fulfilled' ? stepResults[i].value : [];
              const steps = rawSteps.map(mapStep);
              return {
                id: t.id,
                backendId: t.id,
                childId: t.child_id,
                title: t.title,
                desc: t.description || '',
                minutes: t.estimated_minutes || 15,
                at: localTime(t.scheduled_at), // empty when no time was set
                scheduledAt: t.scheduled_at || null,
                priority: prio(Number(t.priority)),
                recur: recurCode(t.recurrence),
                reward: t.reward_points ? String(t.reward_points) : '',
                done: String(t.status || '').split('.').pop().toUpperCase() === 'COMPLETED',
                status: t.status,
                focusState: t.focus_state,
                currentStepPosition: t.current_step_position,
                steps,
                stepsSource: t.steps_source || null,
                safety: t.safety_status || null,
                backendSteps: rawSteps,
                stepsLoaded: true,
              };
            });
            S.nextId = Math.max(0, ...S.tasks.map(t => Number(t.id) || 0)) + 1;
          }
        }

        // Progress summary -> authoritative streak + points.
        S.summary = null;
        if (summaryRes.status === 'fulfilled' && summaryRes.value) {
          S.summary = summaryRes.value;
          S.backendStreak = summaryRes.value.current_streak || 0;
          S.points = summaryRes.value.points || 0;
          if(!isAccessoryUnlocked(S.accessory, S.points)) S.accessory = 'none';
        }

        // Feedback -> learned preferences used by the avatar/coach copy.
        if (feedbackRes.status === 'fulfilled') {
          S.feedback = asList(feedbackRes.value).map(f => ({
            helped: f.helped_by || '',
            feel: f.task_difficulty || '', hard: f.hardest_part || '', date: todayKey(),
          }));
          learnPrefs();
        }

        // Backend notifications -> recent updates feed.
        if (notesRes.status === 'fulfilled') {
          const rawNotes = asList(notesRes.value);
          {
            S.notes = rawNotes.map(n => {
              const st = String(n.status || '').split('.').pop().toUpperCase();
              return { ...fromBackendNote(n), read: st === 'READ' || st === 'CANCELLED' };
            });
          }
        }

        // The backend finishes open safety checks by itself: show the caregiver
        // the result without a reload. Never redraws over an open form.
        if (backendRole === 'CAREGIVER' && !signal.aborted) safetyPoll = setInterval(async () => {
          if (!S.tasks.some(t => safetyOpen(t.safety))) return;
          try {
            const [list, notes] = await Promise.all([listTasks(getToken, S.childId), getNotifications(getToken)]);
            const now = new Map(asList(list).map(t => [t.id, t.safety_status]));
            const changed = S.tasks.filter(t => now.has(t.backendId) && now.get(t.backendId) !== t.safety);
            if (!changed.length) return;
            changed.forEach(t => { t.safety = now.get(t.backendId); });
            const known = new Set(S.notes.map(n => n.id));
            S.notes.unshift(...asList(notes).filter(n => !known.has(n.id)).map(n => ({ ...fromBackendNote(n), read: false })));
            save();
            if (S.screen === 'home' || (S.screen === 'tasks' && !document.querySelector('#task-form-container > *'))) render();
          } catch (err) { console.warn('Could not refresh the safety checks:', err.message); }
        }, 30000);

        save();
        render();
        // Family Profile setup is a one-time step immediately after a brand-new
        // caregiver signup. A fresh, timestamped flag is written by the signup
        // page; stale flags, child accounts and later visits are ignored.
        const onboardingKey = `focus-buddy-needs-onboarding:${clerkUser?.id || ''}`;
        let onboardingFlag = null;
        try { onboardingFlag = JSON.parse(localStorage.getItem(onboardingKey)); } catch (e) {}
        let sessionRole = '';
        try { sessionRole = JSON.parse(localStorage.getItem('focus-buddy-session'))?.role || ''; } catch (e) {}
        const freshSignup = !!onboardingFlag?.at && (Date.now() - onboardingFlag.at) < 10 * 60 * 1000;
        if (freshSignup && !childList.length && backendRole === 'CAREGIVER' && sessionRole === 'caregiver') {
          localStorage.removeItem(onboardingKey);
          showOnboardingModal(false);
        } else {
          localStorage.removeItem(onboardingKey);
          if (link.get('add') === '1' && backendRole === 'CAREGIVER') showOnboardingModal(true);
        }
      } catch (err) {
        console.warn('Could not sync dashboard data from backend:', err.message);
      }
    })();
  }, [isLoaded, isSignedIn, getToken, signOut, clerkUser, router]);

  return (
    <>
      <div id="proto">
        <div className="grp">
          <button id="pc-logout">{tr('dash.logout')}</button>
        </div>
      </div>

      <div className="app">
        <header className="appbar">
          <div className="who">
            <span id="ab-avatar"></span>
            <div style={{minWidth:0}}>
              <div className="nm" id="ab-title"></div>
              <div className="sub" id="ab-sub"></div>
            </div>
            <button id="role-toggle" className="role-pill-btn" onClick={() => window.toggleRole && window.toggleRole()}></button>
          </div>
          <span className="push"></span>
          <button className="iconbtn" id="bell" aria-label={tr('dash.notifications')}></button>
        </header>

        <div className="body">
          <nav className="side" id="side" aria-label={tr('dash.sections')}></nav>
          <main className="main" style={{position:'relative'}}>
            <button className="iconbtn" id="backBtn" aria-label={tr('dash.back')} style={{display:'none', position:'absolute', top:'var(--s4)', left:'var(--s4)', zIndex:50}} onClick={() => window.goBack && window.goBack()}></button>
            <div className="page" id="screen"></div>
          </main>
        </div>

        <nav className="tabs" id="tabs" aria-label={tr('dash.sections')}></nav>
      </div>

      <div className="scrim" id="scrim"><div className="dialog" id="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title"></div></div>
      <p className="sr" id="live" role="status" aria-live="polite"></p>
    </>
  );
}
