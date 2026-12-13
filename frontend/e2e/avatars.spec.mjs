// Phase 5a: the four Rive buddies.
//
// 1. Each character on /dev/buddy (the real Buddy component; a development-only page): it loads
//    its own .riv and the app's own copy of the Rive runtime, logs no console errors or warnings,
//    and mood, talking, celebrate, wave and each accessory visibly change the canvas.
//    "Visibly": pixels unlike every idle frame sampled over a breathing cycle (idle frames score ~0).
// 2. Reduced motion (idle, no talking, no cues, a still picture), a hidden tab (paused), and the
//    still picture while the .riv loads or when it fails.
// 3. A throwaway child (created here, removed for good afterwards, its Clerk account too): with 0
//    points glasses and scarf are locked, they unlock as real tasks earn points; the accessory rule
//    (cap + glasses + one neck item) in the Market and on Me; the four buddies in Market and Me;
//    the caregiver's notification read marks (saved on the API, per reader).
import { test, expect } from '@playwright/test';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import {
  SCREENSHOTS, STATE_DIR, api, backendUp, clerkSecret, clerkUserExists, deleteClerkUser, e2eState, say, signInAs,
} from './helpers.mjs';

const CHARACTERS = ['buddy', 'momo', 'tara', 'golu'];
const IGNORED_CONSOLE = [/Clerk has been loaded with development keys/, /Download the React DevTools/, /\[HMR\]/, /\[Fast Refresh\]/];
const shot = (page, name) => page.screenshot({ path: `${SCREENSHOTS}phase5-${name}.png` });

// ── In-page canvas measurements ──────────────────────────────────
async function sampleIdle(page, n = 16, gap = 250) {
  await page.evaluate(async ({ n, gap }) => {
    const grab = () => {
      const c = document.querySelector('.buddy-canvas');
      const o = document.createElement('canvas');
      o.width = c.width; o.height = c.height;
      const x = o.getContext('2d', { willReadFrequently: true });
      x.drawImage(c, 0, 0);
      return x.getImageData(0, 0, c.width, c.height).data;
    };
    window.__grab = grab;
    window.__base = [];
    for (let i = 0; i < n; i++) { window.__base.push(grab()); await new Promise((r) => setTimeout(r, gap)); }
  }, { n, gap });
}
/** Pixels of the current frame that differ from every idle sample. */
const novel = (page) => page.evaluate(() => {
  const f = window.__grab();
  let count = 0;
  for (let i = 0; i < f.length; i += 4) {
    let seen = false;
    for (const b of window.__base) {
      if (Math.abs(b[i] - f[i]) + Math.abs(b[i + 1] - f[i + 1]) + Math.abs(b[i + 2] - f[i + 2]) + Math.abs(b[i + 3] - f[i + 3]) <= 60) { seen = true; break; }
    }
    if (!seen) count++;
  }
  return count;
});
async function peakNovel(page, frames, gap) {
  let peak = 0;
  for (let i = 0; i < frames; i++) { await page.waitForTimeout(gap); peak = Math.max(peak, await novel(page)); }
  return peak;
}
/** The lowest score over a few frames: back to idle, even if Buddy blinks in one of them. */
async function lowNovel(page, frames = 4, gap = 250) {
  let low = Infinity;
  for (let i = 0; i < frames; i++) { await page.waitForTimeout(gap); low = Math.min(low, await novel(page)); }
  return low;
}
/** Pixels that changed between two frames `ms` apart. */
const changedOver = (page, ms) => page.evaluate(async (ms) => {
  const a = window.__grab();
  await new Promise((r) => setTimeout(r, ms));
  const b = window.__grab();
  let n = 0;
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) + Math.abs(a[i + 3] - b[i + 3]) > 0) n++;
  return n;
}, ms);

function watch(page) {
  const problems = [];
  const requests = [];
  page.on('console', (m) => {
    if ((m.type() === 'error' || m.type() === 'warning') && !IGNORED_CONSOLE.some((re) => re.test(m.text()))) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('request', (r) => requests.push(r.url()));
  return { problems, requests };
}

async function openDev(page, character) {
  await page.goto('/dev/buddy');
  await page.waitForFunction(() => window.buddyTest);
  await page.evaluate((c) => window.buddyTest.set({ character: c }), character);
}
const setProps = (page, p) => page.evaluate((p) => window.buddyTest.set(p), p);
const figure = (page) => page.locator('.buddy-figure');

test.describe('Rive buddies', () => {
  for (const character of CHARACTERS) {
    test(`${character}: loads its .riv with no console errors; mood, talking, celebrate, wave and accessories change it`, async ({ page }) => {
      test.setTimeout(120_000);
      const seen = watch(page);
      await openDev(page, character);
      await expect(figure(page)).toHaveAttribute('data-character', character);
      await expect(figure(page)).toHaveAttribute('data-state', 'live', { timeout: 30_000 });
      const live = Date.now();
      await expect(figure(page)).toHaveAttribute('data-showing', 'true', { timeout: 15_000 });
      test.info().annotations.push({ type: `${character}: Rive splash`, description: `${Date.now() - live} ms before the character shows` });
      await shot(page, `rive-${character}`);

      // Its own file and the app's own runtime; nothing from a CDN.
      expect(seen.requests.some((u) => u.endsWith(`/avatars/${character}.riv`))).toBe(true);
      expect(seen.requests.some((u) => u.endsWith('/rive/rive.wasm'))).toBe(true);
      expect(seen.requests.filter((u) => /unpkg\.com|jsdelivr\.net|rive\.app/.test(u))).toEqual([]);

      await page.waitForTimeout(300);
      await sampleIdle(page);
      expect(await lowNovel(page), 'idle frames are like the samples').toBeLessThan(30);

      // Mood: celebrate (3) is big; calm (6) changes eyes and mouth.
      await setProps(page, { mood: 3 });
      await expect(figure(page)).toHaveAttribute('data-mood', '3');
      expect(await peakNovel(page, 3, 300), 'mood 3').toBeGreaterThan(2000);
      await setProps(page, { mood: 6 });
      expect(await peakNovel(page, 3, 300), 'mood 6').toBeGreaterThan(100);
      await setProps(page, { mood: 0 });
      await page.waitForTimeout(900);

      // Each accessory shows; off again, nothing new is left.
      for (const id of ['cap', 'glasses', 'scarf', 'bow']) {
        await setProps(page, { accessories: [id] });
        await expect(figure(page)).toHaveAttribute('data-wearing', id);
        expect(await peakNovel(page, 2, 400), id).toBeGreaterThan(300);
        await setProps(page, { accessories: [] });
        await page.waitForTimeout(800);
      }
      expect(await lowNovel(page), 'back to the plain look').toBeLessThan(30);

      // Talking for about 1.5 s when a bubble appears, then not.
      await setProps(page, { saying: `line ${character}` });
      await expect(figure(page)).toHaveAttribute('data-talking', 'true');
      expect(await peakNovel(page, 3, 200), 'talking').toBeGreaterThan(50);
      await expect(figure(page)).not.toHaveAttribute('data-talking', 'true', { timeout: 2500 });
      await page.waitForTimeout(500);
      expect(await lowNovel(page), 'mouth back to idle').toBeLessThan(30);

      // The triggers play once.
      await setProps(page, { cue: 'celebrate' });
      expect(await peakNovel(page, 4, 200), 'celebrate').toBeGreaterThan(2000);
      await setProps(page, { cue: null });
      await page.waitForTimeout(1500);
      await setProps(page, { cue: 'wave' });
      expect(await peakNovel(page, 4, 200), 'wave').toBeGreaterThan(2000);
      await page.waitForTimeout(1500);
      expect(await lowNovel(page), 'back to idle after the wave').toBeLessThan(30);

      expect(seen.problems, 'console errors or warnings').toEqual([]);
    });
  }

  test('reduced motion: idle, no talking or cues, a still picture; accessories still show', async ({ page }) => {
    test.setTimeout(90_000);
    const seen = watch(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openDev(page, 'tara');
    await expect(figure(page)).toHaveAttribute('data-showing', 'true', { timeout: 30_000 });
    await setProps(page, { mood: 3, saying: 'hello', cue: 'celebrate' });
    await expect(figure(page)).toHaveAttribute('data-mood', '0');
    await expect(figure(page)).not.toHaveAttribute('data-talking', 'true');
    await page.waitForTimeout(1200);
    await sampleIdle(page, 2, 100);
    expect(await changedOver(page, 1200), 'the picture stands still').toBe(0);
    await setProps(page, { accessories: ['cap', 'glasses'] });
    await page.waitForTimeout(1200);
    expect(await novel(page), 'cap and glasses drawn').toBeGreaterThan(1000);
    expect(await changedOver(page, 1200), 'still again afterwards').toBe(0);
    await shot(page, 'rive-reduced-motion');
    expect(seen.problems).toEqual([]);
  });

  test('a hidden tab pauses Buddy; visible again, it moves again', async ({ page }) => {
    test.setTimeout(60_000);
    await openDev(page, 'golu');
    await expect(figure(page)).toHaveAttribute('data-showing', 'true', { timeout: 30_000 });
    await sampleIdle(page, 1, 0);
    // Rive's watermark splash (known issue 23) is a still picture for up to 3.5 s: wait until Buddy moves.
    await expect.poll(() => changedOver(page, 1000), { message: 'moves while visible', timeout: 15_000 }).toBeGreaterThan(0);
    const hide = (hidden) => page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    await hide(true);
    await page.waitForTimeout(300);
    expect(await changedOver(page, 3000), 'paused while hidden').toBe(0);
    await hide(false);
    await expect.poll(() => changedOver(page, 1000), { message: 'moves again', timeout: 15_000 }).toBeGreaterThan(0);
  });

  test('the still picture shows while a .riv loads and stays when it fails', async ({ page }) => {
    test.setTimeout(60_000);
    let release;
    const held = new Promise((r) => { release = r; });
    await page.route('**/avatars/tara.riv', async (route) => { await held; await route.continue(); });
    await page.route('**/avatars/momo.riv', (route) => route.abort());
    await openDev(page, 'tara');
    const still = page.locator('.buddy-still');
    await expect(figure(page)).toHaveAttribute('data-state', 'loading');
    await expect(still).toBeVisible();
    await expect(still).toHaveAttribute('src', '/avatars/tara.png');
    expect(await still.evaluate((img) => img.complete && img.naturalWidth)).toBe(480);
    await shot(page, 'rive-loading-still');
    release();
    await expect(figure(page)).toHaveAttribute('data-state', 'live', { timeout: 30_000 });
    await expect(still).toHaveCount(0);

    await setProps(page, { character: 'momo' });
    await expect(figure(page)).toHaveAttribute('data-state', 'failed', { timeout: 30_000 });
    await expect(still).toBeVisible();
    await expect(still).toHaveAttribute('src', '/avatars/momo.png');
    expect(await still.evaluate((img) => img.complete && img.naturalWidth)).toBe(480);
    await expect(page.locator('.buddy-canvas')).toHaveCount(0);
    await shot(page, 'rive-failed-still');
  });

  test('without the Rive runtime the still picture stays', async ({ page }) => {
    test.setTimeout(60_000);
    await page.route(/\/rive\/rive(_fallback)?\.wasm$|unpkg\.com|jsdelivr\.net/, (route) => route.abort());
    await openDev(page, 'golu');
    await page.waitForTimeout(5000);
    await expect(page.locator('.buddy-still')).toBeVisible();
    await expect(page.locator('.buddy-still')).toHaveAttribute('src', '/avatars/golu.png');
  });
});

// ── A throwaway child: unlocks, the accessory rule, the four buddies, read marks ──
test.describe('throwaway child', () => {
  test.describe.configure({ mode: 'serial' });
  const STATE = `${STATE_DIR}phase5.json`;
  const SNAPSHOT = `${STATE_DIR}phase5-snapshot.json`;
  const T = { since: null, child: null, username: null, tasks: [] };
  const save = () => writeFileSync(STATE, JSON.stringify({ since: T.since, child: T.child, username: T.username }));
  const L = (key, vars) => say('en', key, vars);

  async function removeThrowaway(state) {
    if (state.child) e2eState(['remove-child', '--child', String(state.child)]);
    if (state.username) await deleteClerkUser(state.username);
  }

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    test.skip(!clerkSecret(), 'needs the Clerk development keys in frontend/.env.local');
    test.skip(!(await backendUp()), 'needs the backend on :8001');
    if (existsSync(STATE)) { // an earlier run stopped before its cleanup
      const old = JSON.parse(readFileSync(STATE, 'utf8'));
      await removeThrowaway(old);
      if (existsSync(SNAPSHOT)) e2eState(['cleanup', '--snapshot', SNAPSHOT, '--tasks', '', '--since', old.since]);
      rmSync(STATE, { force: true });
    }
    const page = await (await browser.newContext()).newPage();
    await signInAs(page, null, 'test_caregiver');
    const kids = (await api(page, 'GET', '/children')).json.map((c) => c.id);
    e2eState(['snapshot', '--children', kids.join(','), '--out', SNAPSHOT]);
    T.since = new Date().toISOString();
    const stamp = Date.now().toString(36);
    T.username = `e2e_throwaway_${stamp}`;
    save();
    const r = await api(page, 'POST', '/children', {
      name: `E2E throwaway ${stamp}`, age: 8, class_name: 'Test', language: 'en',
      username: T.username, password: randomBytes(18).toString('base64url'), // never shown or kept
    });
    expect(r.status, 'create the throwaway child').toBe(201);
    T.child = r.json.id;
    save();
    // Three one-step tasks: 10 + 40 + reward each, so 150, then 240, then 300 points.
    for (const [i, reward] of [100, 40, 10].entries()) {
      const t = await api(page, 'POST', '/tasks', {
        child_id: T.child, title: `Throwaway task ${i + 1}`, scheduled_at: new Date(Date.now() - 60_000).toISOString(),
        estimated_minutes: 2, reward_points: reward, steps: [{ description: 'Do the one step', estimated_minutes: 2 }],
      });
      expect(t.status).toBe(201);
      T.tasks.push(t.json.id);
    }
    await page.context().close();
  });

  test.afterAll(async ({ browser }) => {
    test.setTimeout(120_000);
    if (!T.since) return;
    await removeThrowaway(T);
    console.log('read marks:', e2eState(['cleanup', '--snapshot', SNAPSHOT, '--tasks', '', '--since', T.since]).trim());
    rmSync(STATE, { force: true });
    expect(await clerkUserExists(T.username), 'Clerk account removed').toBe(false);
    const page = await (await browser.newContext()).newPage();
    await signInAs(page, null, 'test_caregiver');
    expect((await api(page, 'GET', `/children/${T.child}`)).status, 'child removed').toBe(404);
    await page.context().close();
  });

  async function finishTask(page, taskId) {
    expect((await api(page, 'POST', `/tasks/${taskId}/start`)).status).toBe(200);
    const [step] = (await api(page, 'GET', `/tasks/${taskId}/steps`)).json;
    const r = await api(page, 'POST', `/tasks/${taskId}/steps/${step.id}/complete`, { expected_step_position: step.position });
    expect(r.json.result, 'the task is finished').toBe('TASK_COMPLETED');
  }
  const card = (page, id) => page.locator('.m-section').first().locator('.m-card', { has: page.locator('.m-name', { hasText: L(`accessory.${id}.name`) }) }).locator('.m-act');

  test('0 points: glasses and scarf locked; they unlock as tasks earn points; one neck item at a time', async ({ browser }) => {
    test.setTimeout(180_000);
    const page = await (await browser.newContext()).newPage();
    const seen = watch(page);
    await signInAs(page, null, T.username);
    expect((await api(page, 'GET', '/market')).json.points).toBe(0);
    await page.goto('/market');
    await expect(card(page, 'cap')).toBeEnabled();
    await expect(card(page, 'bow')).toBeEnabled();
    await expect(card(page, 'glasses')).toBeDisabled();
    await expect(card(page, 'glasses')).toHaveText(L('market.more', { n: 200 }));
    await expect(card(page, 'scarf')).toBeDisabled();
    await expect(card(page, 'scarf')).toHaveText(L('market.more', { n: 300 }));
    await shot(page, 'market-0-points');
    await page.goto('/me');
    await expect(page.locator('.closet-btn')).toHaveCount(2); // cap and bow tie
    await expect(page.locator('.reward[data-reward="firstStep"]')).toHaveAttribute('data-earned', 'false');
    await expect(page.locator('.reward[data-reward="firstStep"] .pill')).toHaveText(L('me.reward.todo.firstStep'));
    await expect(page.locator('.closet-more')).toBeVisible();

    await finishTask(page, T.tasks[0]); // 150 points
    await page.goto('/market');
    await expect(card(page, 'glasses')).toHaveText(L('market.more', { n: 50 }));
    await expect(card(page, 'scarf')).toHaveText(L('market.more', { n: 150 }));

    await finishTask(page, T.tasks[1]); // 240 points: glasses
    await page.reload();
    await expect(card(page, 'glasses')).toBeEnabled();
    await expect(card(page, 'scarf')).toBeDisabled();
    await expect(card(page, 'scarf')).toHaveText(L('market.more', { n: 60 }));

    await finishTask(page, T.tasks[2]); // 300 points: scarf
    await page.reload();
    expect((await api(page, 'GET', '/market')).json.points).toBe(300);
    await expect(card(page, 'scarf')).toBeEnabled();
    await shot(page, 'market-300-points');

    // The accessory rule: cap and glasses together, one neck item.
    for (const id of ['cap', 'glasses', 'bow']) await card(page, id).click();
    for (const id of ['cap', 'glasses', 'bow']) await expect(card(page, id)).toHaveAttribute('aria-pressed', 'true');
    await card(page, 'scarf').click();
    await expect(card(page, 'scarf')).toHaveAttribute('aria-pressed', 'true');
    await expect(card(page, 'bow')).toHaveAttribute('aria-pressed', 'false'); // the scarf took the bow tie off
    await expect.poll(async () => (await api(page, 'GET', `/children/${T.child}/avatar`)).json.accessories)
      .toEqual(['cap', 'glasses', 'scarf']);
    await page.reload();
    for (const id of ['cap', 'glasses', 'scarf']) await expect(card(page, id)).toHaveAttribute('aria-pressed', 'true');

    // Me: the same look on the closet buttons and on Buddy; the bow tie takes the scarf off there too.
    await page.goto('/me');
    // Rewards count what they say: 300 points, but a 1-day streak and 3 finished tasks.
    const summary = (await api(page, 'GET', '/progress/summary')).json;
    expect([summary.points, summary.tasks_completed, summary.current_streak]).toEqual([300, 3, 1]);
    const rewardPill = (id) => page.locator(`.reward[data-reward="${id}"] .pill`);
    await expect(page.locator('.reward[data-earned="true"]')).toHaveCount(1);
    await expect(page.locator('.reward[data-reward="firstStep"]')).toHaveAttribute('data-earned', 'true');
    await expect(rewardPill('streak3')).toHaveText(L('me.reward.todo.days', { have: summary.longest_streak, goal: 3 }));
    await expect(rewardPill('tenTasks')).toHaveText(L('me.reward.todo.tasks', { have: 3, goal: 10 }));
    await expect(rewardPill('helper')).toHaveText(L('me.points', { n: 500 }));
    const pressed = page.locator('.closet-btn[aria-pressed="true"]');
    await expect(pressed).toHaveCount(3);
    await expect(page.locator('.me-buddy .buddy-figure')).toHaveAttribute('data-wearing', 'cap,glasses,scarf');
    await page.locator('.closet-btn', { hasText: L('accessory.bow.name') }).click();
    await expect(page.locator('.me-buddy .buddy-figure')).toHaveAttribute('data-wearing', 'cap,glasses,bow');
    await expect(page.locator('.closet-btn', { hasText: L('accessory.scarf.name') })).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(async () => (await api(page, 'GET', `/children/${T.child}/avatar`)).json.accessories)
      .toEqual(['cap', 'glasses', 'bow']);
    await expect(page.locator('.me-buddy .buddy-figure')).toHaveAttribute('data-showing', 'true', { timeout: 30_000 });
    await shot(page, 'me-cap-glasses-bow');
    expect(seen.problems, 'console errors or warnings').toEqual([]);
    await page.context().close();
  });

  test('the four buddies in Market and Me (all free); the choice stays after a reload', async ({ browser }) => {
    test.setTimeout(180_000);
    const page = await (await browser.newContext()).newPage();
    const seen = watch(page);
    await signInAs(page, null, T.username);
    await page.goto('/market');
    const buddies = page.locator('.m-section').nth(1).locator('.m-card');
    await expect(buddies.locator('.m-name')).toHaveText(['Buddy', 'Momo', 'Tara', 'Golu']);
    await expect(buddies.locator('.m-price')).toHaveText(Array(4).fill(L('market.free')));
    for (const [i, id] of CHARACTERS.entries()) {
      await expect(buddies.nth(i).locator('.buddy-still')).toHaveAttribute('src', `/avatars/${id}.png`);
    }
    await buddies.nth(1).locator('.m-act').click(); // Momo
    await expect(buddies.nth(1).locator('.m-act')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await api(page, 'GET', `/children/${T.child}/avatar`)).json.character).toBe('momo');
    await shot(page, 'market-buddies');

    await page.goto('/me');
    const picks = page.locator('.buddy-pick-btn');
    await expect(picks).toHaveText(['Buddy', 'Momo', 'Tara', 'Golu']);
    for (const id of ['tara', 'golu', 'buddy']) {
      await picks.nth(CHARACTERS.indexOf(id)).click();
      await expect(picks.nth(CHARACTERS.indexOf(id))).toHaveAttribute('aria-pressed', 'true');
      const big = page.locator('.me-buddy .buddy-figure');
      await expect(big).toHaveAttribute('data-character', id);
      await expect(big).toHaveAttribute('data-state', 'live', { timeout: 30_000 });
      await expect.poll(async () => (await api(page, 'GET', `/children/${T.child}/avatar`)).json.character).toBe(id);
    }
    await picks.nth(CHARACTERS.indexOf('golu')).click();
    await expect.poll(async () => (await api(page, 'GET', `/children/${T.child}/avatar`)).json.character).toBe('golu');
    await page.reload();
    await expect(page.locator('.me-buddy .buddy-figure')).toHaveAttribute('data-character', 'golu');
    await expect(page.locator('#closet-title')).toHaveText(L('me.closet', { name: L('character.golu') }));
    await expect(page.locator('.me-buddy .buddy-figure')).toHaveAttribute('data-showing', 'true', { timeout: 30_000 });
    await shot(page, 'me-golu');
    // Today waves with the chosen buddy and its look.
    await page.goto('/');
    const today = page.locator('.buddy-figure:not([data-state="still"])').first();
    await expect(today).toHaveAttribute('data-character', 'golu');
    await expect(today).toHaveAttribute('data-wearing', 'cap,glasses,bow');
    await expect(today).toHaveAttribute('data-showing', 'true', { timeout: 30_000 });
    await shot(page, 'today-golu');
    expect(seen.problems, 'console errors or warnings').toEqual([]);
    await page.context().close();
  });

  test('notification read marks: "Mark all as read" is saved on the API, per reader', async ({ browser }) => {
    test.setTimeout(120_000);
    const child = await (await browser.newContext()).newPage();
    await signInAs(child, null, T.username);
    const mine = (await api(child, 'GET', '/notifications')).json;
    const ids = mine.map((n) => n.id);
    expect(ids.length, 'the reminders of the throwaway tasks').toBeGreaterThan(0);
    expect(mine.every((n) => n.read === false)).toBe(true);

    const page = await (await browser.newContext()).newPage();
    await signInAs(page, null, 'test_caregiver');
    const before = (await api(page, 'GET', '/notifications')).json;
    const unread = before.filter((n) => !n.read).length;
    expect(unread).toBeGreaterThan(0);
    await page.evaluate((id) => localStorage.setItem('focus-buddy-child', String(id)), T.child);
    await page.goto('/');
    const updates = page.locator('.gcard', { has: page.getByRole('heading', { name: L('grown.updates') }) });
    await expect(updates.getByText(L('grown.unread', { n: unread }))).toBeVisible();
    await shot(page, 'grown-updates-unread');
    await updates.getByRole('button', { name: L('grown.markRead') }).click();
    await expect(updates.getByText(L('grown.unread', { n: unread }))).toHaveCount(0);
    expect((await api(page, 'GET', '/notifications')).json.every((n) => n.read)).toBe(true);
    await page.reload();
    await expect(updates.getByRole('heading', { name: L('grown.updates') })).toBeVisible();
    await expect(updates.getByRole('button', { name: L('grown.markRead') })).toHaveCount(0);
    // The child's own marks are separate: still unread for the child.
    const after = (await api(child, 'GET', '/notifications')).json.filter((n) => ids.includes(n.id));
    expect(after.every((n) => n.read === false)).toBe(true);
    await page.context().close();
    await child.context().close();
  });
});
