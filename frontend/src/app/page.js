'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useAuth, useUser } from '@clerk/nextjs';
import { getMe, onboardUser, listChildren, createChild, updateChild, getNotifications,
         listTasks, getProgressSummary, getChildFeedback,
         createTask, updateTask, deleteTask, getTaskSteps, breakdownTask,
         startFocus, getFocusState, completeStep, handleStuck,
         takeBreak as apiTakeBreak, resumeFocus, letsGo, submitFeedback,
         getChildLogin, resetChildPassword, getChildSignInTicket,
         getCaregiverPinStatus, setCaregiverPin, removeCaregiverPin, caregiverUnlock, getTask } from '@/lib/api';
import { savePendingTicket, uiRoleFor } from '@/lib/accountSwitch';
import { isDev, backendErrorMessage } from '@/lib/devErrors';
import { stepsIntro, stepsChip } from '@/lib/steps';
import { generateChildPassword, makeChildUsername } from '@/lib/childLogin';
import { COLLECTIBLES, ACCESSORIES, getCollectible, getAccessoryAnchor, isAccessoryAllowed, getAccessoryCost, isAccessoryUnlocked } from '@/lib/collectibles';

export default function FocusBuddyApp() {
  const router = useRouter();
  const { isSignedIn, isLoaded, getToken, signOut } = useAuth();
  const { user: clerkUser } = useUser();
  // Clerk refreshes tokens periodically, which can change hook identities and
  // otherwise re-run this effect. Re-initialising would discard the in-memory
  // focus session and fire every hydration request again, so guard by user.
  const initKeyRef = useRef(null);

  // Redirect to login if not authenticated with Clerk
  useEffect(() => {
    if (isLoaded && !isSignedIn) {
      router.replace('/login');
    }
  }, [isLoaded, isSignedIn, router]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !clerkUser?.id) return;
    if (initKeyRef.current === clerkUser.id) return;
    initKeyRef.current = clerkUser.id;

    // Session guard — redirect to login if no Clerk session
    const SES = 'focus-buddy-session';
    let sess = null;
    try { sess = JSON.parse(localStorage.getItem(SES)); } catch (e) {}
    if (!sess) {
      // Try to sync with backend and create session
      (async () => {
        try {
          // Try onboard (idempotent)
          try { await onboardUser(getToken, 'CAREGIVER'); } catch(e) { if (!/HTTP (400|409)/.test(e.message)) throw e; }
          const me = await getMe(getToken);
          const userRole = String(me?.role || '').split('.').pop().toUpperCase();
          sess = {
            email: clerkUser?.primaryEmailAddress?.emailAddress || '',
            name: clerkUser?.firstName || clerkUser?.username || 'User',
            role: userRole === 'CAREGIVER' ? 'caregiver' : 'child',
            userId: me?.id,
            clerkUserId: me?.clerk_user_id,
          };
          localStorage.setItem(SES, JSON.stringify(sess));
          // Reload to pick up session
          window.location.reload();
        } catch (e) {
          console.error('Backend sync failed:', e.message);
          // Fall back to local-only session for prototype
          sess = { email: 'local@prototype', name: clerkUser?.firstName || 'User', role: 'child' };
          localStorage.setItem(SES, JSON.stringify(sess));
          window.location.reload();
        }
      })();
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
    <svg class="buddy dog ${mood}" viewBox="0 0 120 120" role="img" aria-label="Buddy the Dog">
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
          ? `<div data-collectible style="position:absolute; inset:0; z-index:1;" aria-label="${esc(chosen.name)}"></div>`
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
    const todayKey=(o=0)=>{const d=new Date();d.setDate(d.getDate()-o);return d.toISOString().slice(0,10);};

    function seed(){
      return {
        role:'child', screen:'login', band:'young', fast:true,
        collectible:'none', accessory:'none',
        childId:null,
        child:{name:'Aarav', age:8, klass:'Class 3', description:'Loves dogs. Gets stuck when a task feels big.'},
        prefs:['Small steps','Encouragement'],
        points:120,
        tasks:[
          {id:1,title:'Tidy your room',desc:'Before dinner',minutes:15,at:'17:30',priority:'Normal',
           recur:'Daily',reward:'10 min game time',done:false,
           steps:[{t:'Put dirty clothes in the hamper',m:3},{t:'Clear off the desk',m:4},
                  {t:'Put books back on the shelf',m:4},{t:'Make the bed',m:4}]},
          {id:2,title:'Finish maths worksheet',desc:'Questions 1 to 6',minutes:20,at:'18:15',priority:'High',
           recur:'Weekdays',reward:'',done:false,
           steps:[{t:'Get out the worksheet and a pencil',m:2},{t:'Do questions 1 to 3',m:8},
                  {t:'Do questions 4 to 6',m:8},{t:'Check the answers',m:2}]}
        ],
        nextId:3,
        notes:[
          {id:1,type:'TASK_REMINDER',msg:'Tidy your room starts in 15 minutes.',when:'17:15',read:false}
        ],
        feedback:[
          {task:'Practise piano',feel:'Okay',helped:'Small steps',hard:'No',date:todayKey(1)}
        ],
        done:{[todayKey(1)]:2,[todayKey(2)]:1}
      };
    }
    let S = load() || seed();
    // Additive defaults for saved prototypes created before the hybrid avatar.
    if(S.collectible === undefined) S.collectible = 'none';
    if(S.accessory === undefined) S.accessory = 'none';
    if(S.childId === undefined) S.childId = null;
    // Additive: older saves may carry an accessory that is now point-gated.
    if(!isAccessoryUnlocked(S.accessory, S.points) || !isAccessoryAllowed(S.collectible, S.accessory)) S.accessory = 'none';
    let session = null;
    function load(){ try{const r=localStorage.getItem(KEY); return r?JSON.parse(r):null;}catch(e){return null;} }
    function save(){ try{localStorage.setItem(KEY, JSON.stringify(S));}catch(e){} }

    // ============================================================
    // BACKEND SYNC HELPERS
    // ============================================================
    const isBackendTask = t => Boolean(t && t.backendId);
    const priorityValue = p => ({Low:1, Normal:2, High:3}[p] || 2);
    const scheduledISO = at => {
      if(!at) return null;
      const [h,m] = String(at).split(':').map(Number);
      const d = new Date();
      d.setHours(Number.isFinite(h)?h:17, Number.isFinite(m)?m:0, 0, 0);
      return d.toISOString();
    };
    const rewardPoints = reward => {
      const m = String(reward||'').match(/\d+/);
      return m ? Math.min(100, Number(m[0])) : null;
    };
    const stepStatus = s => String(s?.status || '').split('.').pop().toUpperCase();
    const mapStep = s => ({
      t: s.description, m: s.estimated_minutes || 5,
      id: s.id, pos: s.position, status: stepStatus(s),
    });
    const nextLocalId = () => {
      if(S.nextLocalId === undefined) S.nextLocalId = -1;
      return S.nextLocalId--;
    };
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
    const feedbackPayload = acc => {
      const payload = {};
      const difficulty = {'Easy':'SUPER_EASY','Okay':'JUST_OKAY',
        'A little hard':'A_LITTLE_DIFFICULT','Very hard':'VERY_DIFFICULT'};
      const helped = {'Small steps':'SMALL_STEPS','Encouragement':'ENCOURAGEMENT',
        'The timer':'TIMER'};
      const hardest = {'Yes':'GETTING_STARTED','No':'NOTHING_DIFFICULT'};
      if(difficulty[acc.feel]) payload.task_difficulty = difficulty[acc.feel];
      if(helped[acc.helped]) payload.helped_by = helped[acc.helped];
      if(hardest[acc.hard]) payload.hardest_part = hardest[acc.hard];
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

    const NAV = {
      child:[{k:'me',l:'Me',i:'user'},{k:'today',l:'Today',i:'sun'},{k:'focus',l:'Focus',i:'target'},{k:'market',l:'Market',i:'gift'}],
      caregiver:[{k:'home',l:'Home',i:'home'},{k:'tasks',l:'Tasks',i:'list'},
                 {k:'progress',l:'Progress',i:'chart'},{k:'child',l:'Child',i:'user'}]
    };
    const say = t => { document.getElementById('live').textContent = t; };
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
    function closeDialog(){
      if(!scrim.classList.contains('open')) return;
      scrim.classList.remove('open'); dlg.innerHTML='';
      if(lastFocus&&lastFocus.isConnected) lastFocus.focus();
      const cb=onClose; onClose=null; if(cb) cb();
    }
    document.addEventListener('keydown', e=>{
      if(!scrim.classList.contains('open')) return;
      if(e.key==='Escape'){ e.preventDefault(); if(!dlg.dataset.locked) closeDialog(); return; }
    });
    scrim.addEventListener('mousedown', e=>{ if(e.target===scrim && !dlg.dataset.locked) closeDialog(); });

    // ============================================================
    // SESSION
    // ============================================================
    const speed = () => S.fast ? 0.06 : 1;

    async function startSession(taskId){
      const t=S.tasks.find(x=>x.id===taskId); if(!t || t.done) return;
      let items=null, progress=0, backend=false;

      if(t.backendId){
        try {
          let steps = (t.backendSteps && t.backendSteps.length) ? t.backendSteps : [];
          if(!steps.length){
            steps = await getTaskSteps(getToken, t.backendId);
            applyBackendSteps(t, steps);
          }
          if(!steps.length){
            // Steps are made by the caregiver (AI breakdown). Don't invent any.
            say(stepsIntro(t.stepsSource, 0));
            return;
          }

          // Reconcile the prototype focus screen with the authoritative FSM.
          let state = null;
          try { state = await getFocusState(getToken, t.backendId); } catch(err) { /* try start below */ }
          if(state){
            if(stepStatus({status:state.task_status}) === 'COMPLETED' || state.focus_state === 'COMPLETED'){
              t.done = true; save(); render(); say('This task is already finished.'); return;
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
            t.done = true; save(); render(); say('This task is already finished.'); return;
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
          say('Focus session synced.');
        } catch(err) {
          console.error('Could not start the focus session:', err.message);
          if (isDev()) {
            openDialog(`<h2 id="dlg-title">Couldn't start (dev)</h2><p class="small">${esc(backendErrorMessage(err))}</p>
              <button class="btn block" id="start-err-ok">OK</button>`, { focus: '#start-err-ok' });
            dlg.querySelector('#start-err-ok').onclick = closeDialog;
          } else {
            say("Couldn't start right now. Please try again.");
          }
          return;
        }
      }

      if(!items){
        // Local-only (never synced) task. Use its own steps; never invent one.
        const source = t.steps || [];
        if(!source.length){ say(stepsIntro(null, 0)); return; }
        const w=1/source.length;
        items=source.map((s,i)=>({id:'s'+i,text:s.t,min:s.m,weight:w}));
        progress=0;
      }
      session={
        taskId, backend, backendId: t.backendId || null,
        fsm:'INITIATED', items, progress,
        left:0, tick:null, idle:null, stuck:[], overtime:false,
        totalSteps: items.length,
      };
      go('focus');
    }
    function beginStep(){
      session.fsm='ACTIVE'; session.overtime=false;
      session.left=Math.max(20, Math.round(session.items[0].min*60*speed()));
      session.total=session.left;
      clearInterval(session.tick);
      session.tick=setInterval(()=>{
        if(session.fsm!=='ACTIVE') return;
        session.left--;
        if(session.left<=0 && !session.overtime){ session.overtime=true; paintRing(); say('Timer finished. No rush.'); }
        paintRing();
      },1000);
      touch(); render();
    }
    function touch(){
      clearTimeout(session.idle);
      if(session.fsm!=='ACTIVE') return;
      const ms=Math.max(20, Math.round(session.items[0].min*60*0.5*speed()))*1000;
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
        <h2 id="dlg-title">${kid()?'Still there?':'Checking in'}</h2>
        <div style="margin:20px 0;">${AVATAR_STAGE('wait')}</div>
        <p class="muted" style="font-size:1.1rem; margin-bottom:24px;">${kid()?'No rush. Tap when you want to carry on.':'No interaction for a while. Resume whenever you are ready.'}</p>
        <div class="actions">
          <button class="btn lg block" data-a="resume">${kid()?"I'm back!":'Resume'}</button>
          <button class="btn quiet block" data-a="break">Take a break</button>
        </div>`, {onclose:()=>{ if(session&&session.fsm==='INACTIVE') resume(); }});
      dlg.querySelector('[data-a="resume"]').onclick=()=>{ resume(); closeDialog(); };
      dlg.querySelector('[data-a="break"]').onclick=()=>{ closeDialog(); takeBreak(); };
    }
    function takeBreak(){
      if(!session) return;
      session.fsm='BREAK'; clearTimeout(session.idle); render(); say('On a break.');
      if(session.backend){
        apiTakeBreak(getToken, session.backendId).catch(err => {
          console.warn('Could not save break to backend:', err.message);
        });
      }
    }
    function resumeBreak(){
      if(!session) return;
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
            addPoints(10);
            session.busy=false;
            return finishSession(true);
          }
        } catch(err) {
          console.warn('Could not save step completion to backend:', err.message);
          // Continue offline so the child is never blocked by a network error.
          session.backend=false;
          say('Step saved locally — backend sync unavailable.');
        }
      }

      session.items.shift();
      session.progress=Math.min(1, session.progress+s.weight);
      addPoints(10);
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
      say(t?`${t.title} saved for later. You can start it fresh anytime.`:'Task saved for later.');
    }
    function askStuck(){
      openDialog(`
        <h2 id="dlg-title">${kid()?"What's tricky?":'What is blocking you?'}</h2>
        <div class="opts" style="margin: 16px 0;">
          <button class="opt" data-r="big">
            <span style="background:var(--primary-wash); color:var(--primary-dark); padding:12px; border-radius:12px;">${icon('list',24)}</span>
            It's too big
          </button>
          <button class="opt" data-r="unclear">
            <span style="background:var(--primary-wash); color:var(--primary-dark); padding:12px; border-radius:12px;">${icon('help',24)}</span>
            I don't understand it
          </button>
        </div>
        <button class="btn quiet block" data-a="close">Never mind</button>`);
      dlg.querySelectorAll('[data-r]').forEach(b=>b.onclick=async()=>{
        const r=b.dataset.r; session.stuck.push(r); closeDialog();
        const current=session.items[0];
        if(session.backend && current?.backendStepId){
          openDialog(`
            <div style="padding:40px 0; display:flex; flex-direction:column; align-items:center; gap:32px;">
              ${AVATAR_STAGE('spin')}
              <h2 id="dlg-title">Buddy is thinking...</h2>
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
              say(res.message || 'Taking a short break.');
              return;
            }
            const steps = await getTaskSteps(getToken, session.backendId);
            let state = null;
            try { state = await getFocusState(getToken, session.backendId); } catch(e){}
            const t = S.tasks.find(x=>x.id===session.taskId);
            if(t) applyBackendSteps(t, steps);
            rebuildSessionItems(t, steps, state);
            beginStep();
            say(res?.message || 'Buddy adjusted the step.');
          } catch(err) {
            closeDialog();
            if (isDev()) {
              // Show the real failure (e.g. AI provider or safety check down)
              // instead of faking an AI answer with a local split.
              console.error('Stuck help failed on the backend:', err.message);
              openDialog(`<h2 id="dlg-title">Buddy couldn't help (dev)</h2>
                <p class="small">${esc(backendErrorMessage(err))}</p>
                <button class="btn block" id="stuck-err-ok">OK</button>`, { focus: '#stuck-err-ok' });
              dlg.querySelector('#stuck-err-ok').onclick = closeDialog;
              return;
            }
            console.warn('Could not adapt step on backend; using local fallback:', err.message);
            r==='big' ? decompose() : refine();
          }
        } else {
          r==='big' ? decompose() : refine();
        }
      });
      dlg.querySelector('[data-a="close"]').onclick=closeDialog;
    }

    function simulateAI(callback) {
      openDialog(`
        <div style="padding:40px 0; display:flex; flex-direction:column; align-items:center; gap:32px;">
          ${AVATAR_STAGE('spin')}
          <h2 id="dlg-title">Buddy is thinking...</h2>
        </div>
      `);
      dlg.dataset.locked = '1';
      setTimeout(() => { closeDialog(); callback(); }, 1500);
    }

    function decompose(){
      simulateAI(() => {
        const f=session.items.shift(), half=f.weight/2, m=Math.max(1,Math.round(f.min/2));
        session.items.unshift({id:f.id+'b',text:f.text+' — second half',min:m,weight:half});
        session.items.unshift({id:f.id+'a',text:f.text+' — first half',min:m,weight:half});
        beginStep();
      });
    }
    function refine(){
      simulateAI(() => {
        const f=session.items[0];
        f.text = kid() ? 'Just start: ' + f.text.charAt(0).toLowerCase()+f.text.slice(1) : 'Simplified: ' + f.text;
        beginStep();
      });
    }
    function finishSession(){
      if(!session) return;
      session.fsm='COMPLETED'; clearInterval(session.tick); clearTimeout(session.idle);
      const t=S.tasks.find(x=>x.id===session.taskId);
      if(t){
        t.done=true; t.status='COMPLETED'; t.focusState='COMPLETED';
        const k=todayKey(); S.done[k]=(S.done[k]||0)+1;
        S.notes.unshift({id:Date.now(),type:'CAREGIVER_UPDATE', msg:`${S.child.name} finished ${t.title}.`, when:'Just now',read:false});
      }
      addPoints(40);
      save(); render(); if(t) celebrate(t);
    }
    function endSession(){ if(session){clearInterval(session.tick); clearTimeout(session.idle);} session=null; }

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
        <h2 id="dlg-title" style="font-size:2.5rem; color:var(--primary-dark)">${kid()?'You did it!':'Task complete'}</h2>
        <p class="muted" style="font-size:1.2rem">${task.title} — every step finished.${task.reward?`<br><strong style="color:var(--text-main)">Reward earned: ${esc(task.reward)}</strong>`:''}</p>
        <div class="row" style="justify-content:center; margin-bottom:24px;">
          <span class="chip brand">+50 points</span>
          <span class="chip warn">${icon('flame',16)} ${streak()} day streak</span>
        </div>
        <button class="btn lg block" data-a="fb">${kid()?'Tell Buddy how it went':'Give feedback'}</button>`,
        {onclose:()=>{ endSession(); go('today'); }});
      dlg.querySelector('[data-a="fb"]').onclick=()=>{ onClose=null; askFeedback(task); };
    }

    const FB=[
      {k:'feel',q:'How did that feel?',a:['Easy','Okay','A little hard','Very hard']},
      {k:'helped',q:'What helped?',a:['Small steps','Encouragement','The timer','Something else']},
      {k:'hard',q:'Was any step difficult?',a:['Yes','No']}
    ];
    function askFeedback(task, i=0, acc={}){
      const q=FB[i];
      openDialog(`
        <p class="lbl">Question ${i+1} of 3</p>
        <h2 id="dlg-title" style="margin-bottom:24px;">${q.q}</h2>
        <div class="opts">${q.a.map(a=>`<button class="opt" data-v="${esc(a)}">${esc(a)}</button>`).join('')}</div>`,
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
                console.warn('Could not save feedback to backend:', err.message);
              });
            }
          }
          openDialog(`
            <div style="margin:20px 0;">${AVATAR_STAGE('cheer')}</div>
            <h2 id="dlg-title">Thanks!</h2>
            <p class="muted" style="margin-bottom:24px;">Buddy will remember that.</p>
            <button class="btn lg block" data-a="ok">Done</button>`,
            {onclose:()=>{ endSession(); go('today'); }});
          dlg.querySelector('[data-a="ok"]').onclick=closeDialog;
        }
      });
    }
    function learnPrefs(){
      const c={}; S.feedback.forEach(f=>{ if(f.helped&&f.helped!=='Something else') c[f.helped]=(c[f.helped]||0)+1; });
      const top=Object.entries(c).sort((a,b)=>b[1]-a[1]).slice(0,3).map(e=>e[0]);
      if(top.length) S.prefs=top;
    }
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
      if(newlyUnlocked.length) say(`${newlyUnlocked.map(a=>a.name).join(', ')} unlocked!`);
    }

    // ============================================================
    // DERIVED DATA
    // ============================================================
    function streak(){
      // Prefer the authoritative backend streak once hydrated.
      if(typeof S.backendStreak === 'number') return S.backendStreak;
      let n=0, d=new Date();
      if(!S.done[todayKey()]) d.setDate(d.getDate()-1);
      for(;;){ const k=d.toISOString().slice(0,10); if(S.done[k]){n++; d.setDate(d.getDate()-1);} else break; }
      return n;
    }
    const weekCount=()=>[...Array(7)].reduce((a,_,i)=>a+(S.done[todayKey(i)]||0),0);
    const monthCount=()=>[...Array(30)].reduce((a,_,i)=>a+(S.done[todayKey(i)]||0),0);
    const unread=()=>S.notes.filter(n=>!n.read).length;
    const kid=()=>S.role==='child';
    const esc=s=>String(s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
    const BADGES=[{n:'First step',p:50,i:'check'},{n:'3 day streak',p:150,i:'flame'}, {n:'Ten tasks',p:300,i:'star'},{n:'Helper',p:500,i:'gift'}];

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
        ? backendNotes.map(n => ({
            id: n.id,
            msg: n.message,
            when: n.scheduled_at ? new Date(n.scheduled_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Recent',
            type: n.type,
            read: true
          }))
        : S.notes;

      openDialog(`
        <div style="text-align:left; max-width:420px; width:100%;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:18px;">
            <h2 style="font-size:1.4rem; font-weight:800; margin:0; display:flex; align-items:center; gap:8px;">
              <span>🔔</span> Notifications
            </h2>
            <button id="notif-close-x" class="btn sm quiet" style="font-size:0.85rem; padding:4px 10px;">✕ Close</button>
          </div>

          <div style="max-height:360px; overflow-y:auto; display:flex; flex-direction:column; gap:10px; padding-right:4px;">
            ${allNotes.length === 0 ? `
              <div style="text-align:center; padding:32px 16px; color:var(--text-muted, #94a3b8);">
                <div style="font-size:2rem; margin-bottom:8px;">🔕</div>
                <div style="font-weight:700; color:var(--text-main, #ffffff);">No notifications yet</div>
                <div style="font-size:0.85rem; margin-top:4px;">When tasks are scheduled or completed, updates will show up here.</div>
              </div>
            ` : allNotes.map(n => `
              <div style="padding:14px 16px; border-radius:16px; background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.12); display:flex; gap:12px; align-items:flex-start;">
                <span style="font-size:1.2rem; line-height:1; margin-top:2px;">
                  ${n.type === 'TASK_REMINDER' ? '⏰' : n.type === 'CAREGIVER_UPDATE' ? '🎉' : '🔔'}
                </span>
                <div style="flex:1;">
                  <div style="font-size:0.95rem; font-weight:700; color:var(--text-main, #ffffff); line-height:1.4;">${esc(n.msg)}</div>
                  <div style="font-size:0.75rem; color:var(--text-muted, #94a3b8); font-weight:600; margin-top:4px;">${n.when}</div>
                </div>
              </div>
            `).join('')}
          </div>

          <div style="margin-top:20px; display:flex; justify-content:flex-end;">
            <button id="notif-close-btn" class="btn block" style="background:#6366f1; color:white; border:none; padding:12px 20px; border-radius:12px; font-weight:700; cursor:pointer;">
              Done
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

    function render(){
      const mainEl=document.querySelector('.main');
      if(mainEl) mainEl.classList.remove('no-scroll');
      document.body.dataset.audience = kid() ? 'kid' : 'adult';
      const appbar = document.querySelector('.appbar');
      const side = document.getElementById('side');
      const tabs = document.getElementById('tabs');
      const bodyEl = document.querySelector('.body');

      if(S.screen === 'login') {
          appbar.style.display = 'none'; side.style.display = 'none'; tabs.style.display = 'none';
          bodyEl.style.gridTemplateColumns = '1fr';
          document.getElementById('screen').innerHTML = scLogin();
          wire(); return;
      }
      
      appbar.style.display = 'flex';
      if(window.innerWidth >= 900) { 
          side.style.display = 'block'; tabs.style.display = 'none'; 
          bodyEl.style.gridTemplateColumns = '260px 1fr';
      } else { 
          side.style.display = 'none'; tabs.style.display = 'grid'; 
          bodyEl.style.gridTemplateColumns = '1fr';
      }

      const nav=NAV[S.role]; if(!nav.some(n=>n.k===S.screen)) S.screen=nav[0].k;

      const navHtml=nav.map(n=>`<button class="tab" data-go="${n.k}" ${S.screen===n.k?'aria-current="page"':''}>
        <span class="ic">${icon(n.i,24)}</span><span style="margin-top:4px">${n.l}</span></button>`).join('');
      side.innerHTML=`<p class="navlbl">${kid()?'Your app':'Caregiver'}</p>${navHtml}`;
      tabs.innerHTML=navHtml;
      tabs.style.gridTemplateColumns=`repeat(${nav.length},1fr)`;

      document.getElementById('ab-avatar').innerHTML = kid()
        ? `<span class="ab-av" style="display:flex;align-items:center;justify-content:center;background:#312e81;border-radius:50%;width:48px;height:48px;overflow:hidden;">${AVATAR_STAGE('idle','small')}</span>`
        : `<span style="width:48px;height:48px;border-radius:50%;background:#312e81;color:#a5b4fc;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(49,46,129,0.3)">${icon('user',24)}</span>`;
      document.getElementById('ab-title').textContent = kid() ? `Hi ${S.child.name}!` : 'Focus Coach';
      document.getElementById('ab-sub').textContent = kid() ? (nav.find(n=>n.k===S.screen)||{}).l : `${S.child.name} · ${S.child.klass}`;

      const roleToggle = document.getElementById('role-toggle');
      if (roleToggle) {
        if (kid()) {
          roleToggle.innerHTML = `${icon('user', 20)} <span class="role-text">Child</span>`;
          roleToggle.setAttribute('title', 'Switch to a grown-up');
          roleToggle.setAttribute('aria-label', 'Switch to a grown-up');
        } else {
          roleToggle.innerHTML = `${icon('home', 20)} <span class="role-text">Caregiver</span>`;
          roleToggle.setAttribute('title', 'Hand the device to your child');
          roleToggle.setAttribute('aria-label', 'Hand the device to your child');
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
        login:scLogin, today:scToday, focus:scFocus, me:scMe, market:scMarket,
        home:scHome, tasks:scTasks, progress:scProgress, child:scChild
      })[S.screen]();

      // Child profile is designed to fit the viewport — no page scrolling.
      if(S.screen === 'child' && mainEl) mainEl.classList.add('no-scroll');

      document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go));
      document.querySelectorAll('[data-real]').forEach(b=>b.onclick=()=>router.push(b.dataset.real));
      wire();
      maybeMountCollectible();
      if(S.screen==='focus'&&session&&session.fsm!=='INITIATED') paintRing();
    }

    /* ---------- LOGIN ---------- */
    function scLogin(){
      return `
      <div class="focus-wrap" style="padding-top:var(--s10); min-height: 85vh; justify-content: center;">
        <div style="transform: scale(1.3); margin-bottom: 24px;">
            ${BUDDY('idle')}
        </div>
        <h1 style="font-size: 3.5rem; margin-bottom: 12px; background: linear-gradient(135deg, var(--primary), var(--accent)); -webkit-background-clip: text; -webkit-text-fill-color: transparent; filter: drop-shadow(0 4px 8px rgba(0,0,0,0.05));">Focus Buddy</h1>
        <p class="muted" style="max-width:340px; font-size: 1.25rem; font-weight: 700; color:var(--text-main);">Your personal coaching dog for getting things done.</p>
        <div class="glass-card stack" style="margin-top:var(--s8); width: 100%; max-width: 400px; text-align: center;">
          <p class="lbl" style="margin-bottom:var(--s2); font-size: 0.9rem;">Who is using the app?</p>
          <button class="btn lg block" data-a="login-child">I am a Child</button>
          <button class="btn quiet lg block" data-a="login-caregiver">I am a Caregiver</button>
        </div>
      </div>`;
    }

    /* ---------- CHILD: Today ---------- */
    function scToday(){
      const left=S.tasks.filter(t=>!t.done);
      return `
      <div class="today-layout">
        <div class="glass-card full-height-card hero">
          <h2 style="align-self:flex-start; width:100%; text-align:left;">Avatar</h2>
          ${AVATAR_STAGE(left.length?'idle':'cheer')}
          <div style="text-align:center; margin-top:103px;">
             <h3>${left.length?`${left.length} things to do`:'All done today!'}</h3>
          </div>
        </div>
        <div class="glass-card full-height-card">
          <h2>Todays task</h2>
          <div class="tasklist flex-1" style="margin-top:20px;">
            ${S.tasks.map(t=>`
              <div class="task">
                <span class="icon ${t.done?'done':''}">${icon(t.done?'check':'target',28)}</span>
                <div class="meta">
                  <div class="t">${esc(t.title)}</div>
                  <div class="s">${t.minutes} min</div>
                </div>
                ${t.done?'<span class="chip ok">Done!</span>':`<button class="btn" data-start="${t.id}">Start</button>`}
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
          <h2>Nothing running</h2>
          <p style="font-size:1.15rem; margin:16px 0 24px;">${left.length?'Choose a mission from Today to start.':'Everything is finished for today.'}</p>
          <button class="btn" data-go="today">Go to Today</button>
        </div>`;
      }
      const t=S.tasks.find(x=>x.id===session.taskId);

      if(session.fsm==='COMPLETED' || !session.items.length){
        return `<div class="focus-layout" style="display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding-bottom:25vh;">
          ${AVATAR_STAGE('cheer')}
          <h2>${esc(t.title)} is finished</h2>
          <p style="font-size:1.15rem; margin:16px 0 24px;">Every step done.</p>
          <button class="btn" data-go="today">Back to Today</button></div>`;
      }
      if(session.fsm==='INITIATED'){
        return `<div class="focus-layout">
          <div class="glass-card full-height-card hero">
            <h2 style="align-self:flex-start; width:100%; text-align:left;">Avatar</h2>
            <p class="small muted" style="position:absolute; top:20px; right:20px; max-width:120px; text-align:right;">Avatar can be removed and minimised</p>
            ${AVATAR_STAGE('idle')}
          </div>
          <div class="focus-main">
            <h1>${esc(t.title)}</h1>
            <p class="muted" style="font-size:1.15rem; margin-bottom: 20px;">${esc(stepsIntro(t.stepsSource, session.items.length))}</p>
            <div class="stack flex-1" style="width:100%;max-width:420px; overflow-y:auto; margin-bottom: 20px;">
              ${session.items.map((s,i)=>`<div class="rowitem">
                <span class="chip brand">${i+1}</span><span class="push" style="font-weight:700;">${esc(s.text)}</span>
                <span class="small muted tnum">${s.min}m</span></div>`).join('')}
            </div>
            <div class="actions">
              <button class="btn lg block" data-a="begin">Let's go</button>
              <button class="btn quiet block" data-a="quit">Not now</button>
            </div>
          </div>
        </div>`;
      }
      if(session.fsm==='BREAK'){
        return `<div class="focus-layout">
          <div class="glass-card full-height-card hero">
            <h2 style="align-self:flex-start; width:100%; text-align:left;">Avatar</h2>
            ${AVATAR_STAGE('wait')}
          </div>
          <div class="focus-main">
            <h1>Break time</h1>
            <p class="muted" style="font-size:1.15rem; margin-bottom: 20px;">Your step is saved. Come back when you are ready.</p>
            <div class="card flat" style="width:100%;max-width:420px; margin-bottom: 20px;">
              <p class="lbl">Waiting for you</p><p style="font-size:1.2rem; font-weight:700;">${esc(session.items[0].text)}</p>
            </div>
            <div class="actions"><button class="btn lg block" data-a="resume">I'm ready</button></div>
          </div>
        </div>`;
      }
      const doneCount=Math.round(session.progress*100);
      return `<div class="focus-layout">
        <div class="glass-card full-height-card hero">
          <h2 style="align-self:flex-start; width:100%; text-align:left;">Avatar</h2>
          <p class="small muted" style="position:absolute; top:20px; right:20px; max-width:120px; text-align:right;">Avatar can be removed and minimised</p>
          ${AVATAR_STAGE('idle')}
        </div>
        <div class="focus-main">
          <div class="ring" id="ring" style="margin:auto; transform: scale(1.2);">
            <svg viewBox="0 0 120 120"><circle class="track" cx="60" cy="60" r="52"/><circle class="prog" id="prog" cx="60" cy="60" r="52"/></svg>
            <span class="inner"><span class="time tnum" id="tleft">0:00</span><span class="cap" id="tcap">left</span></span>
          </div>
          <div class="focus-prog">
            <div style="text-align:center; margin-bottom:8px; font-weight:bold;">Progress bar of the tasks</div>
            <p class="step-text" style="text-align:center; margin-bottom:12px; font-size:1.2rem;">${esc(session.items[0].text)}</p>
            <div class="bar"><i style="width:${doneCount}%"></i></div>
            <div class="actions" style="margin-top: 20px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
               <button class="btn" data-a="done">${icon('check',24)} Step done</button>
               <button class="btn quiet" data-a="stuck">I'm stuck</button>
               <button class="btn quiet" data-a="break">${icon('pause',20)} Break</button>
               <button class="btn soft" data-a="defer">Later</button>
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
      if(session.overtime){ ring.classList.add('over'); cap.textContent='no rush'; }
      else{ ring.classList.remove('over'); cap.textContent='left'; }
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
          <h2 style="align-self:flex-start; width:100%; text-align:left;">Avatar</h2>
          ${AVATAR_STAGE('idle')}
        </div>
        <div class="glass-card streak-card">
          <h2>Week streak</h2>
          <div class="stats" style="margin-top: 10px;">
            <div class="stat"><div class="v tnum">${streak()}</div><div class="k">Day streak</div></div>
          </div>
        </div>
        <div class="glass-card rewards-card full-height-card">
          <h2 style="text-align:center;">Rewards</h2>
          <div class="badges flex-1" style="margin-top: 20px; display:flex; flex-direction:column; gap:10px;">
            ${BADGES.map(b=>`<div class="badge-t ${S.points>=b.p?'':'locked'}" style="width:100%; flex-direction:row; padding:10px; justify-content:flex-start;">
              <span class="m" style="width:40px;height:40px;flex:none;">${icon(b.i,20)}</span>
              <span class="n" style="flex:1;text-align:left;padding-left:10px;">${b.n}</span>
              <span class="small muted tnum">${b.p} pts</span></div>`).join('')}
          </div>
        </div>
      </div>`;
    }

    /* ---------- CHILD: Market ---------- */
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
            <h3 class="push mtab" data-mtab="buddies" style="cursor:pointer; border-right: 2px solid var(--border); text-align:center; ${tab==='buddies'?'color:var(--text-main); font-weight:800;':'color:var(--text-muted); font-weight:600;'}">Buddies</h3>
            <h3 class="push mtab" data-mtab="accessories" style="cursor:pointer; text-align:center; ${tab==='accessories'?'color:var(--text-main); font-weight:800;':'color:var(--text-muted); font-weight:600;'}">Accessories</h3>
          </div>
          <div class="grid2 flex-1" style="grid-template-columns: repeat(3, 1fr); align-content: start;">
             ${gridItems.map(item=>{
               const active = tab === 'buddies' ? S.collectible === item.id : S.accessory === item.id;
               const attr = tab === 'buddies' ? 'data-collectible-pick' : 'data-accessory-pick';
               const cost = tab === 'accessories' ? getAccessoryCost(item.id) : 0;
               const locked = tab === 'accessories' && !isAccessoryUnlocked(item.id, S.points);
               const earned = tab === 'accessories' && cost > 0 && !locked;
               return `<button ${attr}="${item.id}" title="${esc(item.description)}${locked?` — unlock at ${cost} pts`:''}"
                 style="aspect-ratio:1; background:${active?'var(--primary)':'var(--sunken)'}; color:${active?'#fff':'var(--text-muted)'}; border:2px solid ${active?'var(--primary-dark)':'var(--border)'}; border-radius:16px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:6px; cursor:pointer; ${locked?'opacity:0.55; filter:grayscale(70%);':''}">
                 <span style="font-size:1.8rem;">${item.icon}</span>
                 <span style="font-weight:bold; font-size:0.85rem;">${esc(item.name)}</span>
                 ${locked ? `<span class="small tnum" style="font-size:0.72rem;">🔒 ${cost} pts</span>`
                   : earned ? `<span class="small tnum" style="font-size:0.72rem;">✓ Unlocked</span>` : ''}
               </button>`;
             }).join('')}
          </div>
          <p class="small muted" style="margin-top:12px;">
            ${tab === 'buddies'
              ? 'Pick a buddy to replace Buddy as your avatar. Rive files download only when selected.'
              : chosenBuddy.allowedAccessories && chosenBuddy.allowedAccessories.length === 0
                ? `${chosenBuddy.name} ke saath koi accessory nahi lagti — uska apna look hi theek hai.`
                : `${chosenBuddy.id === 'robo' ? 'Robo par glasses nahi lagte. ' : chosenBuddy.id === 'sobo' ? 'Sobo par hat nahi lagta. ' : ''}Cap aur Bow free hain. Glasses 200, Scarf 300 pts pe unlock hote hain. Aapke paas ${S.points} pts hain.`}
          </p>
        </div>
        <div class="glass-card full-height-card hero" style="position:relative;">
          <div class="chip brand market-points">Points: ${S.points}</div>
          <h2 style="align-self:flex-start; width:100%; text-align:left;">Avatar</h2>
          ${AVATAR_STAGE('idle')}
        </div>
      </div>`;
    }

    /* ---------- CAREGIVER: Home ---------- */
    function scHome(){
      const done=S.tasks.filter(t=>t.done).length;
      setTimeout(()=>{
        const mainEl=document.querySelector('.main');
        if(mainEl) mainEl.classList.add('no-scroll');
      },0);
      return `
      <div class="home-layout" style="padding: 0 40px;">
        <div class="home-header" style="margin-bottom: var(--s10); min-height: var(--tap);">
          <h1 class="push">Today</h1>
          <button class="btn sm quiet" data-real="/tasks">Tasks</button>
          <button class="btn sm quiet" data-real="/progress">Full report</button>
        </div>
        <div class="stat"><div class="v tnum">${streak()}</div><div class="k">Day streak</div></div>
        <div class="stat"><div class="v tnum">${weekCount()}</div><div class="k">Finished this week</div></div>
        <div class="stat"><div class="v tnum">${S.tasks.length-done}</div><div class="k">Still to do</div></div>
        <div class="glass-card home-card home-card-wide" style="margin-top: var(--s6);">
          <div class="row" style="margin-bottom:var(--s6);flex:none;"><h2 class="push">Today's tasks</h2>
            <button class="btn sm soft" data-go="tasks">Manage</button></div>
          <div class="card-body">
            ${S.tasks.map(t=>`<div class="rowitem" style="padding:16px; margin-bottom:var(--s3);">
              <span class="chip ${t.done?'ok':''}">${t.at}</span>
              <span class="push" style="font-weight:700;">${esc(t.title)}</span>
              ${t.done?'<span class="chip ok">Done</span>':`<span class="chip">${esc(t.priority)}</span>`}
            </div>`).join('')}
          </div>
        </div>
        <div class="glass-card home-card" style="margin-top: var(--s6);">
          <div class="row" style="margin-bottom:var(--s6);flex:none;"><h2 class="push">Recent updates</h2>
            ${unread()?`<button class="btn sm quiet" data-a="readall">Mark all read</button>`:''}</div>
          <div class="card-body">
            ${S.notes.slice(0,4).map(n=>`<div class="note ${n.read?'read':''}">
              <span class="dot"></span>
              <div><div style="font-weight:700; margin-bottom:4px;">${esc(n.msg)}</div>
              <div class="small muted">${esc(n.type.replace(/_/g,' ').toLowerCase())} · ${esc(n.when)}</div></div>
            </div>`).join('')}
          </div>
        </div>
      </div>`;
    }

    /* ---------- CAREGIVER: Tasks ---------- */
    function scTasks(){
      return `
      <div style="padding: 0 40px;">
        <div class="row" style="margin-bottom: var(--s10);"><h1 class="push">Tasks</h1>
          <button class="btn" data-a="new">${icon('plus',20)} New Task</button></div>
        <div id="task-form-container" style="margin-bottom: 24px;"></div>
        <div class="tasklist">
          ${S.tasks.map((t,i)=>`
            <div class="task">
              <div class="meta">
                <div class="t">${esc(t.title)}</div>
                <div class="s">${t.at} • ${t.minutes} min • ${esc(t.recur)} • ${esc(t.priority)} priority${t.reward?` • ${esc(t.reward)}`:''}</div>
                <div class="s" style="margin-top:8px;"><span class="chip">${esc(stepsChip(t.stepsSource, t.steps.length))}</span>${t.backendId && !t.steps.length ? ` <button class="btn sm soft" data-mksteps="${t.id}">Make steps with AI</button>` : ''}${t.desc?` <span style="margin-left:8px;">${esc(t.desc)}</span>`:''}</div>
              </div>
              <div class="row" style="gap:12px;">
                <button class="iconbtn" style="min-width:40px;min-height:40px" data-edit="${t.id}">${icon('edit',18)}</button>
                <button class="iconbtn" style="min-width:40px;min-height:40px;color:var(--bad);" data-del="${t.id}">${icon('trash',18)}</button>
              </div>
            </div>`).join('')}
        </div>
        ${S.tasks.length?'':`<div class="empty">${icon('list',48)}<h2 style="margin-top:16px;">No tasks yet</h2>
           <p style="margin:16px 0 0;">Add the first routine.</p><p class="small muted" style="margin-top:8px;">Add a task</p></div>`}
      </div>`;
    }
    // Ask the backend AI to break a task into steps. Never invents steps locally.
    async function makeStepsWithAI(taskBackendId){
      try {
        const steps = await breakdownTask(getToken, taskBackendId, `create-${taskBackendId}`);
        let source = null;
        try { source = (await getTask(getToken, taskBackendId))?.steps_source || null; } catch(e) {}
        return { steps: steps || [], source, error: null };
      } catch (err) {
        console.error('AI breakdown failed:', err.message);
        return { steps: [], source: null, error: backendErrorMessage(err) };
      }
    }
    function showStepsError(reason){
      openDialog(`<h2 id="dlg-title">Task saved, but no steps yet</h2>
        <p>Buddy couldn't make the steps right now. Use "Make steps with AI" on the task to try again.</p>
        ${isDev() ? `<p class="small">${esc(reason)}</p>` : ''}
        <button class="btn block" id="steps-err-ok">OK</button>`, { focus: '#steps-err-ok' });
      dlg.querySelector('#steps-err-ok').onclick = closeDialog;
    }

    function taskForm(t){
      const d=t||{title:'',desc:'',minutes:10,at:'17:00',priority:'Normal',recur:'Daily',reward:''};
      const html = `
        <div class="glass-card stack" style="text-align:left; border: 2px solid var(--primary); padding: var(--s6);">
          <h2 style="margin-bottom: 8px;">${t?'Edit task':'New task'}</h2>
          <div class="grid2">
            <div class="field"><label for="f-t">Title</label><input id="f-t" value="${esc(d.title)}" placeholder="e.g. Tidy your room"></div>
            <div class="field"><label for="f-d">Description</label><input id="f-d" value="${esc(d.desc)}" placeholder="Optional details"></div>
          </div>
          <div class="grid2">
            <div class="field"><label for="f-at">Start time</label><input id="f-at" type="time" value="${d.at}"></div>
            <div class="field"><label for="f-m">Minutes</label><input id="f-m" type="number" min="1" max="90" value="${d.minutes}"></div>
            <div class="field"><label for="f-p">Priority</label><select id="f-p">
              ${['Low','Normal','High'].map(p=>`<option ${p===d.priority?'selected':''}>${p}</option>`).join('')}</select></div>
            <div class="field"><label for="f-r">Repeats</label><select id="f-r">
              ${['Daily','Weekdays','Weekly','3x a week'].map(p=>`<option ${p===d.recur?'selected':''}>${p}</option>`).join('')}</select></div>
          </div>
          <div class="field"><label for="f-rw">Reward (optional)</label><input id="f-rw" value="${esc(d.reward)}" placeholder="e.g. 10 min game time"></div>
          <div style="display:flex; justify-content:flex-end; gap:16px; margin-top:24px;">
            <button class="btn quiet" id="inline-cancel">Cancel</button>
            <button class="btn" id="inline-save">Save task</button>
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
          scheduled_at: scheduledISO(rec.at),
          priority: priorityValue(rec.priority),
          estimated_minutes: rec.minutes,
          recurrence: rec.recur,
          reward_points: rewardPoints(rec.reward),
        };
        if(btn){ btn.disabled=true; btn.textContent='Saving…'; }
        try{
          if(t){
            Object.assign(t, rec);
            if(t.backendId) await updateTask(getToken, t.backendId, backendBody);
            save(); render(); say('Task saved');
          } else {
            let created=null, backendSteps=[], stepsSource=null, breakdownError=null;
            let childId=S.childId;
            if(!childId){
              try{
                const children=await listChildren(getToken);
                const list=Array.isArray(children)?children:children?.items||children?.children||[];
                childId=list[0]?.id||null;
                if(childId) S.childId=childId;
              }catch(e){ /* handled below */ }
            }
            if(childId){
              try{
                created=await createTask(getToken,{ child_id:childId, ...backendBody });
                const made = await makeStepsWithAI(created.id);
                backendSteps = made.steps; stepsSource = made.source; breakdownError = made.error;
              }catch(e){
                console.warn('Could not save task to backend:', e.message);
                created=null;
              }
            }
            const localSteps = backendSteps.map(mapStep);
            S.tasks.push({
              id: created?.id ?? nextLocalId(),
              backendId: created?.id ?? null,
              localOnly: !created,
              childId: childId || null,
              status: created?.status || 'PENDING',
              focusState: created?.focus_state || 'INITIATED',
              currentStepPosition: created?.current_step_position ?? null,
              ...rec, done:false,
              steps: localSteps,
              stepsSource,
              backendSteps: backendSteps.length ? backendSteps : [],
              stepsLoaded: true,
            });
            save(); render();
            say(created ? 'Task added' : 'Task saved locally (backend sync unavailable)');
            if (created && breakdownError) showStepsError(breakdownError);
          }
        }catch(err){
          console.warn('Task save failed:', err.message);
          if(t){ Object.assign(t, rec); save(); render(); }
          say('Task saved locally (backend sync unavailable)');
        }finally{
          if(btn && btn.isConnected){ btn.disabled=false; btn.textContent='Save task'; }
        }
      };
    }

    /* ---------- CAREGIVER: Progress ---------- */
    function scProgress(){
      const span=S.span||'week'; const n=span==='day'?1:span==='week'?7:30;
      const days=[...Array(n)].map((_,i)=>({k:todayKey(n-1-i), v:S.done[todayKey(n-1-i)]||0}));
      const max=Math.max(1,...days.map(d=>d.v)); const shown=span==='month'?days.slice(-14):days;
      const total=span==='day'?days[0].v:span==='week'?weekCount():monthCount();
      const best=Object.keys(S.done).length;
      const line = streak()>=3 ? `${S.child.name} has kept going ${streak()} days in a row — the longest stretch so far this month.` : streak()>0 ? `A ${streak()} day streak is running. Short stretches are normal at this stage.` : `No streak at the moment. The last finished task was ${Object.keys(S.done).length?'recently':'a while ago'} — a new one can start today.`;
      const helped={}; S.feedback.forEach(f=>{ if(f.helped) helped[f.helped]=(helped[f.helped]||0)+1; });
      const pats=Object.entries(helped).sort((a,b)=>b[1]-a[1]);
      return `
      <div style="padding: 0 40px; padding-bottom: 40px;">
        <div class="row" style="margin-bottom: var(--s10); min-height: var(--tap);"><h1 class="push">Progress</h1>
          <div class="row" style="gap:var(--s1)">
            ${['day','week','month'].map(s=>`<button class="btn sm ${s===span?'':'quiet'}" data-span="${s}">${s[0].toUpperCase()+s.slice(1)}</button>`).join('')}
            <button class="btn sm soft" data-real="/progress">Full report</button>
          </div></div>
        <div class="stats" style="margin-bottom: 24px;">
          <div class="stat"><div class="v tnum">${total}</div><div class="k">Tasks finished</div></div>
          <div class="stat"><div class="v tnum">${streak()}</div><div class="k">Day streak</div></div>
          <div class="stat"><div class="v tnum">${best}</div><div class="k">Active days logged</div></div>
        </div>
        <div class="glass-card stack" style="margin-bottom: 24px;">
          <h3>Last ${shown.length} days</h3>
          <div class="chart">
            ${shown.map(d=>`<div class="col ${d.v?'':'empty'}">
              <span class="v tnum">${d.v||''}</span>
              <span class="b" style="height:${d.v?Math.max(12,d.v/max*100):4}%"></span>
              <span class="k">${new Date(d.k+'T00:00:00').toLocaleDateString(undefined,{weekday:'narrow'})}</span>
            </div>`).join('')}
          </div>
          <div class="card flat"><p style="font-weight:600;">${esc(line)}</p></div>
        </div>
        <h2 style="margin-bottom: 16px; margin-top: 16px;">AI Insights &amp; Analytics</h2>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 24px;">
          <div class="glass-card stack" style="grid-column: 1 / -1; display:grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 24px; padding: 24px;">
             <div class="stack">
               <h3 style="display:flex; align-items:center; gap:8px; font-size:1.25rem;">${icon('sun',20)} Golden Hour</h3>
               <p style="font-size: 1.1rem;">Tasks before <strong>6 PM</strong> have a <strong>78%</strong> completion rate.</p>
               <button class="btn sm" style="align-self:flex-start;">Shift tasks to optimal time</button>
             </div>
             <div class="stack" style="border-left: 1px solid var(--border); padding-left: 24px;">
               <h3 style="display:flex; align-items:center; gap:8px; font-size:1.25rem;">${icon('clock',20)} Time Estimate Accuracy</h3>
               <p>Parent estimate: <strong>20m</strong><br>Actual average: <strong style="color:var(--warn-ink);">35m</strong></p>
               <button class="btn sm quiet" style="align-self:flex-start;">Suggest better durations</button>
             </div>
          </div>
          <div class="glass-card stack">
             <h3 style="display:flex; align-items:center; gap:8px;">Starting vs Finishing</h3>
             <p>Time to start first step: <strong>12 mins</strong>.</p>
             <p class="small muted">High difficulty starting, but normal completion once started.</p>
          </div>
          <div class="glass-card stack">
             <h3 style="display:flex; align-items:center; gap:8px;">Where they get stuck</h3>
             <p>Most sessions stop at <strong>Step 3</strong>.</p>
             <p class="small muted">Typically deferred or abandoned.</p>
          </div>
          <div class="glass-card stack">
             <h3 style="display:flex; align-items:center; gap:8px;">Task Size Analysis</h3>
             <p><strong>4+ step</strong> tasks are deferred 40% more often.</p>
             <p class="small muted">Parent will be warned during creation.</p>
          </div>
          <div class="glass-card stack">
             <h3 style="display:flex; align-items:center; gap:8px;">Stuck Reason Analysis</h3>
             <p>Motivation / Feeling issues are <strong>increasing</strong>.</p>
             <div style="height: 12px; background: rgba(0,0,0,0.05); border-radius: 6px; display:flex; overflow:hidden; margin: 8px 0;">
                <div style="width: 20%; background: var(--ok);"></div>
                <div style="width: 60%; background: var(--warn);"></div>
                <div style="width: 20%; background: var(--primary);"></div>
             </div>
             <div class="small muted" style="display:flex; justify-content:space-between; font-weight:700;">
               <span style="color:var(--ok-ink);">Thinking</span> <span style="color:var(--warn-ink);">Motivation</span> <span style="color:var(--primary-dark);">Environment</span>
             </div>
          </div>
          <div class="glass-card stack">
             <h3 style="display:flex; align-items:center; gap:8px;">Independence Tracking</h3>
             <p>Help requests are <strong>decreasing</strong>.</p>
             <p class="small muted">-12% this week compared to last week.</p>
          </div>
          <div class="glass-card stack">
             <h3 style="display:flex; align-items:center; gap:8px;">Reward Effectiveness</h3>
             <p>Rewards are becoming <strong>less effective</strong>.</p>
             <p class="small muted">Task completion with rewards dropped 8% this month.</p>
          </div>
          <div class="glass-card stack" style="grid-column: 1 / -1; display:grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 24px; padding: 24px;">
             <div class="stack">
               <h3 style="display:flex; align-items:center; gap:8px; font-size:1.25rem;">Child Self-Assessment</h3>
               <p>Child says: <em>"timer helps"</em></p>
               <p class="small muted">App confirms: Timed sessions have <strong>20% higher</strong> completion.</p>
             </div>
             <div class="stack" style="border-left: 1px solid var(--border); padding-left: 24px;">
               <h3 style="display:flex; align-items:center; gap:8px; font-size:1.25rem;">Difficulty vs Reality</h3>
               <p>Child consistently rates Maths as <em>"Very hard"</em>, but finishes in under 10 minutes with no deferrals.</p>
               <p class="small" style="color:var(--warn-ink); font-weight:700; background:var(--warn-wash); padding:4px 8px; border-radius:8px; display:inline-block; align-self:flex-start;">Mismatch flagged</p>
             </div>
          </div>
        </div>
      </div>`;
    }

    /* ---------- CAREGIVER: Child ---------- */
    function scChild(){
      return `
      <div class="child-profile">
        <div class="row child-profile-header"><h1 class="push">Child profile</h1>
          ${(S.children||[]).length > 1 ? `<label class="sr" for="c-pick">Choose child</label>
            <select id="c-pick">${S.children.map(c=>`<option value="${c.id}" ${String(c.id)===String(S.childId)?'selected':''}>${esc(c.name)}</option>`).join('')}</select>` : ''}
          <button class="btn soft" data-a="addchild">Add child</button></div>
        ${S.childId ? `<div class="glass-card stack">
          <h3>Sign-in details for ${esc(S.child.name)}</h3>
          <p>Username: <strong id="child-username">loading…</strong></p>
          <p class="small muted">The password is never stored. If it's lost, reset it and you'll see the new one once.</p>
          <button class="btn quiet" style="align-self:flex-start;" data-a="resetpw">Reset password</button>
        </div>` : ''}
        <div class="glass-card stack">
          <h3>Caregiver PIN</h3>
          <p class="small muted">Optional. On a shared device, lets you switch back from your child's account with a PIN instead of your password. Your child can never open caregiver screens while signed in as themselves.</p>
          <p>Status: <strong id="pin-status">checking…</strong></p>
          <div class="row wrap">
            <button class="btn quiet" data-a="setpin">Set or change PIN</button>
            <button class="btn quiet" data-a="rmpin">Remove PIN</button>
          </div>
        </div>
        <div class="glass-card stack">
          <div class="grid2">
            <div class="field"><label for="c-n">Name</label><input id="c-n" value="${esc(S.child.name)}"></div>
            <div class="field"><label for="c-a">Age</label><input id="c-a" type="number" min="5" max="16" value="${S.child.age}"></div>
            <div class="field"><label for="c-c">Class</label><input id="c-c" value="${esc(S.child.klass)}"></div>
          </div>
          <div class="field"><label for="c-d">What should the coach know?</label>
            <textarea id="c-d">${esc(S.child.description)}</textarea></div>
          <button class="btn" style="align-self:flex-start;" data-a="savechild">Save profile</button>
        </div>
        <div class="glass-card stack">
          <h3>What the coach has learned</h3>
          <div class="row wrap">${S.prefs.map(p=>`<span class="chip grape" style="padding-right:8px;">${esc(p)}
            <button class="iconbtn" data-rmpref="${esc(p)}" aria-label="Remove ${esc(p)}"
              style="min-width:24px;min-height:24px;border-radius:50%;margin-left:6px;background:rgba(255,255,255,0.2);color:white;border:none;box-shadow:none;">${icon('x',14)}</button></span>`).join('')}</div>
          <p class="small muted">Kept to three at most, counted from the child's answers. You can remove any of them.</p>
        </div>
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
        say(`${getCollectible(S.collectible).name} selected`);
      });
      on('[data-accessory-pick]',b=>b.onclick=()=>{
        if(!isAccessoryAllowed(S.collectible, b.dataset.accessoryPick)) return;
        if(!isAccessoryUnlocked(b.dataset.accessoryPick, S.points)){
          const cost=getAccessoryCost(b.dataset.accessoryPick);
          say(`Unlock karne ke liye ${cost} pts chahiye — abhi ${S.points} pts hain.`);
          return;
        }
        S.accessory=b.dataset.accessoryPick; save(); render();
        say(`${S.accessory} accessory selected`);
      });
      on('[data-span]',b=>b.onclick=()=>{S.span=b.dataset.span; save(); render();});
      on('[data-edit]',b=>b.onclick=()=>taskForm(S.tasks.find(t=>t.id===+b.dataset.edit)));
      on('[data-del]',b=>b.onclick=()=>{
        const t=S.tasks.find(x=>x.id===+b.dataset.del);
        openDialog(`<h2 id="dlg-title">Delete this task?</h2>
          <p class="muted" style="margin-bottom:24px;">${esc(t.title)} will be removed, along with its steps.</p>
          <div class="actions"><button class="btn danger lg block" data-a="yes">Delete</button>
          <button class="btn quiet block" data-a="no">Keep it</button></div>`);
        dlg.querySelector('[data-a="no"]').onclick=closeDialog;
        dlg.querySelector('[data-a="yes"]').onclick=async()=>{
          const btn=dlg.querySelector('[data-a="yes"]');
          if(btn){ btn.disabled=true; btn.textContent='Deleting…'; }
          let synced=!t.backendId;
          if(t.backendId){
            try{ await deleteTask(getToken, t.backendId); synced=true; }
            catch(err){ console.warn('Could not delete task on backend:', err.message); }
          }
          S.tasks=S.tasks.filter(x=>x.id!==t.id); if(session&&session.taskId===t.id) endSession();
          save(); closeDialog(); render();
          say(synced?'Task deleted':'Task deleted locally (backend sync unavailable)');
        };
      });
      on('[data-mksteps]',b=>b.onclick=async()=>{
        const t=S.tasks.find(x=>String(x.id)===b.dataset.mksteps); if(!t?.backendId) return;
        b.disabled=true; b.textContent='Making steps…';
        const made = await makeStepsWithAI(t.backendId);
        if (made.error) { b.disabled=false; b.textContent='Make steps with AI'; showStepsError(made.error); return; }
        t.backendSteps = made.steps; t.steps = made.steps.map(mapStep); t.stepsSource = made.source;
        save(); render(); say('Steps ready');
      });
      on('[data-rmpref]',b=>b.onclick=()=>{ S.prefs=S.prefs.filter(p=>p!==b.dataset.rmpref); save(); render(); });

      const act=a=>document.querySelector(`.page [data-a="${a}"]`);
      const bind=(a,fn)=>{const el=act(a); if(el) el.onclick=fn;};
      
      bind('addchild', () => showOnboardingModal(true));
      bind('resetpw', () => {
        openDialog(`<h2 id="dlg-title">Reset ${esc(S.child.name)}'s password?</h2>
          <p>${esc(S.child.name)} will be signed out on other devices and will need the new password.</p>
          <div id="rp-err" class="small" style="display:none;color:#9f1239;"></div>
          <button class="btn block" id="rp-go">Reset password</button>
          <button class="btn quiet block" id="rp-cancel">Cancel</button>`, { focus: '#rp-cancel' });
        dlg.querySelector('#rp-cancel').onclick = closeDialog;
        dlg.querySelector('#rp-go').onclick = async () => {
          const go = dlg.querySelector('#rp-go'); go.disabled = true; go.textContent = 'Resetting…';
          try {
            const res = await resetChildPassword(getToken, S.childId);
            showChildCredentials(S.child.name, res.username, res.password);
          } catch (err) {
            go.disabled = false; go.textContent = 'Reset password';
            const e = dlg.querySelector('#rp-err'); e.textContent = err.message; e.style.display = 'block';
          }
        };
      });
      const pinStatusEl = document.getElementById('pin-status');
      if (pinStatusEl) {
        getCaregiverPinStatus(getToken)
          .then(r => { pinStatusEl.textContent = r.is_set ? 'On' : 'Off'; })
          .catch(err => { pinStatusEl.textContent = 'unavailable'; console.warn('Could not load PIN status:', err.message); });
      }
      bind('setpin', () => {
        openDialog(`<h2 id="dlg-title">Set caregiver PIN</h2>
          <div class="field"><label for="pin-new">New PIN (4–6 digits)</label>
            <input id="pin-new" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6"></div>
          <div class="field"><label for="pin-again">Type it again</label>
            <input id="pin-again" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6"></div>
          <div id="pin-err" class="small" style="display:none;color:#9f1239;"></div>
          <button class="btn block" id="pin-save">Save PIN</button>
          <button class="btn quiet block" id="pin-cancel">Cancel</button>`, { focus: '#pin-new' });
        dlg.querySelector('#pin-cancel').onclick = closeDialog;
        dlg.querySelector('#pin-save').onclick = async () => {
          const a = dlg.querySelector('#pin-new').value, b = dlg.querySelector('#pin-again').value;
          const errEl = dlg.querySelector('#pin-err');
          const fail = m => { errEl.textContent = m; errEl.style.display = 'block'; };
          if (!/^[0-9]{4,6}$/.test(a)) return fail('Use 4 to 6 digits.');
          if (a !== b) return fail("The two PINs don't match.");
          try { await setCaregiverPin(getToken, a); closeDialog(); render(); say('PIN saved'); }
          catch (err) { fail(err.message); }
        };
      });
      bind('rmpin', async () => {
        try { await removeCaregiverPin(getToken); render(); say('PIN removed'); }
        catch (err) { console.error('Could not remove PIN:', err.message); say('Could not remove PIN'); }
      });
      const pickChild = document.getElementById('c-pick');
      if (pickChild) pickChild.onchange = () => {
        // Tasks, progress and feedback are loaded per child; reload to re-hydrate.
        S.childId = +pickChild.value; save(); window.location.reload();
      };
      const unameEl = document.getElementById('child-username');
      if (unameEl && S.childId) {
        getChildLogin(getToken, S.childId)
          .then(r => { unameEl.textContent = r.username || '(none)'; })
          .catch(err => { unameEl.textContent = 'unavailable'; console.warn('Could not load child login:', err.message); });
      }

      bind('login-child', () => { setRoleAndBand('child', 'young'); });
      bind('login-caregiver', () => { setRoleAndBand('caregiver', 'young'); });
      bind('new',()=>taskForm(null));
      bind('readall',()=>{S.notes.forEach(n=>n.read=true); save(); render();});
      bind('savechild',async ()=>{
        S.child.name=document.getElementById('c-n').value.trim()||S.child.name;
        S.child.age=+document.getElementById('c-a').value||S.child.age;
        S.child.klass=document.getElementById('c-c').value.trim();
        S.child.description=document.getElementById('c-d').value.trim();
        save(); render();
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
          if(!childId){ say('Profile saved locally (no backend child yet)'); return; }
          await updateChild(getToken, childId, {
            name:S.child.name, age:S.child.age,
            class_name:S.child.klass, description:S.child.description || null,
          });
          say('Profile saved');
        } catch(err) {
          console.warn('Could not save child profile to backend:', err.message);
          say('Profile saved locally (backend sync unavailable)');
        }
      });
      bind('begin',()=>beginStep()); bind('quit',()=>{ endSession(); go('today'); });
      bind('resume',()=>resumeBreak()); bind('done',()=>doneStep());
      bind('stuck',()=>askStuck()); bind('break',()=>takeBreak()); bind('defer',()=>deferStep());
      
      window.addEventListener('resize', () => {
         if(S.screen !== 'login') {
             const bodyEl = document.querySelector('.body');
             if(window.innerWidth >= 900) { 
                 document.getElementById('side').style.display = 'block'; document.getElementById('tabs').style.display = 'none'; 
                 bodyEl.style.gridTemplateColumns = '260px 1fr';
             } else { 
                 document.getElementById('side').style.display = 'none'; document.getElementById('tabs').style.display = 'grid'; 
                 bodyEl.style.gridTemplateColumns = '1fr';
             }
         }
      });
    }

    const pc=(id,fn)=>{ const el=document.getElementById(id); if(el) el.onclick=fn; };
    // Real account switching: the device signs out and signs in as the other
    // account, so every API call carries that account's own token.
    async function signOutTo(url) {
      endSession();
      try { localStorage.removeItem(SES); } catch (e) {}
      try { await signOut(); } catch (e) { console.warn('Sign-out failed:', e?.message || e); }
      router.replace(url);
    }
    async function handToChild(child) {
      try {
        const { ticket } = await getChildSignInTicket(getToken, child.id);
        savePendingTicket(sessionStorage, ticket, 'child');
        await signOutTo('/login');
      } catch (err) {
        console.error('Could not switch to the child account:', err.message);
        openDialog(`<h2 id="dlg-title">Couldn't switch</h2><p>${esc(err.message)}</p>
          <button class="btn block" id="sw-ok">OK</button>`, { focus: '#sw-ok' });
        dlg.querySelector('#sw-ok').onclick = closeDialog;
      }
    }
    function switchToCaregiver() {
      openDialog(`<h2 id="dlg-title">Switch to a grown-up?</h2>
        <div class="field"><label for="sw-pin">Caregiver PIN</label>
          <input id="sw-pin" type="password" inputmode="numeric" autocomplete="off" maxlength="6"></div>
        <div id="sw-err" class="small" style="display:none;color:#9f1239;"></div>
        <button class="btn block" id="sw-unlock">Unlock</button>
        <button class="btn quiet block" id="sw-password">Sign in with password instead</button>
        <button class="btn quiet block" id="sw-cancel">Stay here</button>`, { focus: '#sw-pin' });
      dlg.querySelector('#sw-cancel').onclick = closeDialog;
      dlg.querySelector('#sw-password').onclick = () => { closeDialog(); signOutTo('/login'); };
      dlg.querySelector('#sw-unlock').onclick = async () => {
        const btn = dlg.querySelector('#sw-unlock'), errEl = dlg.querySelector('#sw-err');
        const pin = dlg.querySelector('#sw-pin').value;
        btn.disabled = true; btn.textContent = 'Checking…'; errEl.style.display = 'none';
        try {
          const { ticket } = await caregiverUnlock(getToken, pin);
          savePendingTicket(sessionStorage, ticket, 'caregiver');
          closeDialog();
          await signOutTo('/login');
        } catch (err) {
          btn.disabled = false; btn.textContent = 'Unlock';
          errEl.textContent = err.message.replace(/^HTTP [0-9]+: /, '');
          errEl.style.display = 'block';
          dlg.querySelector('#sw-pin').value = '';
        }
      };
    }
    function toggleRole() {
      if (kid()) { switchToCaregiver(); return; }
      const kids = (S.children && S.children.length) ? S.children
        : (S.childId ? [{ id: S.childId, name: S.child.name }] : []);
      if (!kids.length) { say('Add a child first'); showOnboardingModal(true); return; }
      openDialog(`<h2 id="dlg-title">Hand the device to your child?</h2>
        <p>This signs you out and signs in as your child. To come back, you'll sign in again.</p>
        ${kids.map(c => `<button class="btn block" data-hand="${c.id}">Switch to ${esc(c.name)}</button>`).join('')}
        <button class="btn quiet block" id="sw-cancel">Cancel</button>`, { focus: '#sw-cancel' });
      dlg.querySelector('#sw-cancel').onclick = closeDialog;
      dlg.querySelectorAll('[data-hand]').forEach(b => b.onclick = () => {
        b.disabled = true; b.textContent = 'Switching…';
        handToChild(kids.find(c => String(c.id) === b.dataset.hand));
      });
    }
    function setRoleAndBand(r, b) {
        S.role = r; S.band = b; S.child.age = b==='young'?8:12; S.child.klass = b==='young'?'Class 3':'Class 7';
        S.screen = NAV[r][0].k;
        save(); render();
    }

    // Make toggleRole available globally for the button onclick
    window.toggleRole = toggleRole;
    window.goBack = goBack;

    // Shown once after creating a child or resetting its password.
    function showChildCredentials(name, username, password, after = null) {
      openDialog(`
        <h2 id="dlg-title">${esc(name)}'s sign-in details</h2>
        <p>Write these down now. The password won't be shown again. You can reset it from the Child screen.</p>
        <div class="glass-card stack" style="font-size:1.1rem;">
          <div>Username: <strong id="cred-username">${esc(username)}</strong></div>
          <div>Password: <strong id="cred-password">${esc(password)}</strong></div>
        </div>
        <button class="btn block" id="cred-ok">I've saved these</button>`, { focus: '#cred-ok', onclose: after });
      dlg.dataset.locked = '1';
      dlg.querySelector('#cred-ok').onclick = closeDialog;
    }

    function showOnboardingModal(force = false) {
      const caregiverName = clerkUser?.fullName || clerkUser?.firstName || 'Caregiver';
      openDialog(`
        <div style="text-align:center; margin-bottom:16px;">
          ${BUDDY('happy')}
          <h2 style="font-size:1.5rem; font-weight:800; margin:12px 0 6px; color:var(--text-main, #f8fafc);">${force ? 'Add a child' : 'Set up your Family Profile'}</h2>
          <p class="muted" style="margin:0; font-size:0.95rem; color:var(--text-muted, #94a3b8);">${force ? 'Each child gets their own sign-in.' : 'Enter details for Caregiver and Child to get started.'}</p>
        </div>

        <form id="ob-form" style="display:flex; flex-direction:column; gap:12px; text-align:left;">
          <div>
            <label style="font-size:0.85rem; font-weight:700; color:var(--text-muted, #cbd5e1); display:block; margin-bottom:4px;">👤 Caregiver / Parent Name</label>
            <input id="ob-caregiver-name" value="${esc(caregiverName)}" 
                   style="width:100%; padding:10px 14px; border-radius:12px; border:2px solid rgba(255,255,255,0.15); background:rgba(255,255,255,0.06); color:var(--text-main, #ffffff); font-weight:600; font-size:0.95rem; box-sizing:border-box;" required />
          </div>

          <div style="display:grid; grid-template-columns: 2fr 1fr; gap:10px;">
            <div>
              <label style="font-size:0.85rem; font-weight:700; color:var(--text-muted, #cbd5e1); display:block; margin-bottom:4px;">🧒 Child's Name *</label>
              <input id="ob-child-name" placeholder="e.g. Aarav" 
                     style="width:100%; padding:10px 14px; border-radius:12px; border:2px solid rgba(255,255,255,0.15); background:rgba(255,255,255,0.06); color:var(--text-main, #ffffff); font-weight:600; font-size:0.95rem; box-sizing:border-box;" required />
            </div>
            <div>
              <label style="font-size:0.85rem; font-weight:700; color:var(--text-muted, #cbd5e1); display:block; margin-bottom:4px;">Age</label>
              <input id="ob-child-age" type="number" min="3" max="18" value="8" 
                     style="width:100%; padding:10px 14px; border-radius:12px; border:2px solid rgba(255,255,255,0.15); background:rgba(255,255,255,0.06); color:var(--text-main, #ffffff); font-weight:600; font-size:0.95rem; box-sizing:border-box;" required />
            </div>
          </div>

          <div>
            <label style="font-size:0.85rem; font-weight:700; color:var(--text-muted, #cbd5e1); display:block; margin-bottom:4px;">🏫 Class / Grade</label>
            <input id="ob-child-class" placeholder="e.g. Class 3" value="Class 3" 
                   style="width:100%; padding:10px 14px; border-radius:12px; border:2px solid rgba(255,255,255,0.15); background:rgba(255,255,255,0.06); color:var(--text-main, #ffffff); font-weight:600; font-size:0.95rem; box-sizing:border-box;" required />
          </div>

          <div>
            <label style="font-size:0.85rem; font-weight:700; color:var(--text-muted, #cbd5e1); display:block; margin-bottom:4px;">💡 What should Buddy Coach know?</label>
            <textarea id="ob-child-desc" rows="2" placeholder="e.g. Gets overwhelmed with large tasks, loves dogs, needs short breaks"
                      style="width:100%; padding:10px 14px; border-radius:12px; border:2px solid rgba(255,255,255,0.15); background:rgba(255,255,255,0.06); color:var(--text-main, #ffffff); font-size:0.9rem; resize:none; box-sizing:border-box;"></textarea>
          </div>

          <div id="ob-err" style="display:none; background:#fff1f2; color:#9f1239; padding:8px 12px; border-radius:10px; font-weight:600; font-size:0.85rem;"></div>

          <div style="display:flex; gap:10px; margin-top:8px;">
            ${force ? `<button type="button" id="ob-cancel" style="flex:1; padding:12px; border-radius:12px; border:2px solid rgba(255,255,255,0.15); background:rgba(255,255,255,0.05); color:var(--text-main, #f8fafc); font-weight:700; cursor:pointer;">Cancel</button>` : ''}
            <button type="submit" id="ob-btn" style="flex:2; background:#6366f1; color:white; font-weight:800; border-radius:12px; padding:14px; border:none; cursor:pointer; font-size:1rem;">
              🚀 Save & Start Coaching
            </button>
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
          const klass = dlg.querySelector('#ob-child-class').value.trim() || 'Class 3';
          const desc = dlg.querySelector('#ob-child-desc').value.trim() || null;
          const errDiv = dlg.querySelector('#ob-err');
          const submitBtn = dlg.querySelector('#ob-btn');

          if (!childName) return;

          submitBtn.disabled = true;
          submitBtn.textContent = 'Saving profile…';
          if (errDiv) errDiv.style.display = 'none';

          try {
            const username = makeChildUsername(childName);
            const password = generateChildPassword();

            const created = await createChild(getToken, {
              name: childName,
              age,
              class_name: klass,
              description: desc,
              username,
              password,
            });
            if (created?.id) S.childId = created.id;

            S.child.name = childName;
            S.child.age = age;
            S.child.klass = klass;
            S.child.description = desc || '';
            S.role = 'caregiver';
            S.screen = 'home';
            if (created?.id) S.children = [...(S.children || []), { id: created.id, name: childName }];
            save();
            try { localStorage.removeItem(`focus-buddy-needs-onboarding:${clerkUser?.id || ''}`); } catch (e) {}
            // Show the login once: the password is not stored anywhere. Reload
            // afterwards so tasks and progress hydrate for the new child.
            showChildCredentials(childName, username, password, () => window.location.reload());
            say(`Profile saved for ${childName}!`);
          } catch (err) {
            submitBtn.disabled = false;
            submitBtn.textContent = '🚀 Save & Start Coaching';
            if (errDiv) {
              errDiv.textContent = err.message || 'Could not save child profile.';
              errDiv.style.display = 'block';
            }
          }
        };
      }
    }
    window.showOnboardingModal = showOnboardingModal;

    pc('pc-logout',()=>{ endSession(); try { localStorage.removeItem('focus-buddy-session'); } catch(e){} signOut().then(() => router.replace('/login')).catch(() => router.replace('/login')); say('Logged out'); });

    render();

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
        S.children = childList.map(c => ({ id: c.id, name: c.name || 'Child' }));
        const first = childList.find(c => String(c.id) === String(S.childId)) || childList[0] || null;
        let childId = first?.id || null;
        if (first) {
          S.childId = first.id;
          S.child.name = first.name || 'Child';
          S.child.age = first.age || 8;
          S.child.klass = first.class_name || '';
          S.child.description = first.description || '';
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
          if (rawTasks.length) {
            const prio = n => n >= 3 ? 'High' : n === 1 ? 'Low' : 'Normal';
            const hhmm = v => {
              if (!v) return '';
              const d = new Date(v);
              return Number.isNaN(d.getTime()) ? '' :
                `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
            };
            // The list endpoint omits steps; fetch them so the prototype can
            // show real step counts and address the authoritative step IDs.
            const stepResults = await Promise.allSettled(
              rawTasks.map(t => getTaskSteps(getToken, t.id))
            );
            // Keep tasks created while the backend was unavailable instead of
            // silently dropping them on the next refresh.
            const localOnly = S.tasks.filter(t => t.localOnly);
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
                at: hhmm(t.scheduled_at) || '17:00',
                priority: prio(Number(t.priority)),
                recur: t.recurrence || 'Daily',
                reward: t.reward_points ? `${t.reward_points} pts` : '',
                done: String(t.status || '').split('.').pop().toUpperCase() === 'COMPLETED',
                status: t.status,
                focusState: t.focus_state,
                currentStepPosition: t.current_step_position,
                steps,
                stepsSource: t.steps_source || null,
                backendSteps: rawSteps,
                stepsLoaded: true,
              };
            }).concat(localOnly);
            S.nextId = Math.max(0, ...S.tasks.map(t => Number(t.id) || 0)) + 1;
          }
        }

        // Progress summary -> authoritative streak + points.
        if (summaryRes.status === 'fulfilled' && summaryRes.value) {
          S.backendStreak = summaryRes.value.current_streak || 0;
          S.points = Math.max(S.points, (summaryRes.value.tasks_completed || 0) * 50);
        }

        // Feedback -> learned preferences used by the avatar/coach copy.
        if (feedbackRes.status === 'fulfilled') {
          const helpedLabels = {
            SMALL_STEPS: 'Small steps', TIMER: 'Timer', ENCOURAGEMENT: 'Encouragement',
            SHORT_BREAKS: 'Short breaks', QUIET_SPACE: 'Quiet space',
          };
          S.feedback = asList(feedbackRes.value).map(f => ({
            helped: helpedLabels[f.helped_by] || '',
            feel: f.focus_level || '', hard: f.hardest_part || '', date: todayKey(),
          }));
          learnPrefs();
        }

        // Backend notifications -> recent updates feed.
        if (notesRes.status === 'fulfilled') {
          const rawNotes = asList(notesRes.value);
          if (rawNotes.length) {
            S.notes = rawNotes.map(n => {
              const st = String(n.status || '').split('.').pop().toUpperCase();
              const when = n.scheduled_at
                ? new Date(n.scheduled_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
                : '';
              return {
                id: n.id, type: n.type, msg: n.message, when,
                read: st === 'READ' || st === 'CANCELLED',
              };
            });
          }
        }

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
          <button id="pc-logout">Log Out</button>
        </div>
      </div>

      <div className="app">
        <header className="appbar">
          <div className="who">
            <span id="ab-avatar"></span>
            <div style={{minWidth:0}}>
              <div className="nm" id="ab-title">Focus Buddy</div>
              <div className="sub" id="ab-sub">Today</div>
            </div>
            <button id="role-toggle" className="role-pill-btn" onClick={() => window.toggleRole && window.toggleRole()} title="Switch mode" aria-label="Switch mode"></button>
          </div>
          <span className="push"></span>
          <button className="iconbtn" id="bell" aria-label="Notifications"></button>
        </header>

        <div className="body">
          <nav className="side" id="side" aria-label="Sections"></nav>
          <main className="main" style={{position:'relative'}}>
            <button className="iconbtn" id="backBtn" aria-label="Go back" style={{display:'none', position:'absolute', top:'var(--s4)', left:'var(--s4)', zIndex:50}} onClick={() => window.goBack && window.goBack()}></button>
            <div className="page" id="screen"></div>
          </main>
        </div>

        <nav className="tabs" id="tabs" aria-label="Sections"></nav>
      </div>

      <div className="scrim" id="scrim"><div className="dialog" id="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title"></div></div>
      <p className="sr" id="live" role="status" aria-live="polite"></p>
    </>
  );
}
