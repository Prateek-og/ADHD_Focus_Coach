// Phase 5b: sounds, as test_child_en.
//
// - No sound file is even fetched before the child's first tap; a tap on a step plays the step sound.
// - The mute button is on Today, Focus and Done; muting is saved per child on the API and survives a
//   reload; muted, taps play nothing; turning sound on again plays the soft tap.
// - If the sound files can't load, the app carries on (no page errors, navigation works).
// The test's own task is removed for good afterwards and the sound setting put back.
import { test, expect } from '@playwright/test';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { SCREENSHOTS, STATE_DIR, api, backendUp, clerkSecret, e2eState, say, signInAs } from './helpers.mjs';

test.describe.configure({ mode: 'serial' });

const STATE = `${STATE_DIR}sounds.json`;
const SNAPSHOT = `${STATE_DIR}sounds-snapshot.json`;
const S = { since: null, child: null, soundBefore: true, task: null };
const save = () => writeFileSync(STATE, JSON.stringify({ since: S.since, tasks: S.task ? [S.task] : [], snapshot: SNAPSHOT }));
const L = (key, vars) => say('en', key, vars);
const IGNORED = [/Clerk has been loaded with development keys/, /Download the React DevTools/, /\[HMR\]/, /\[Fast Refresh\]/];

function watch(page) {
  const sounds = [];
  const problems = [];
  page.on('request', (r) => { if (r.url().includes('/sounds/')) sounds.push(new URL(r.url()).pathname); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !IGNORED.some((re) => re.test(m.text())) && !/Failed to load resource/.test(m.text())) problems.push(m.text());
  });
  return { sounds, problems };
}
const toggle = (page) => page.locator('.sound-btn');
const soundOn = async (page) => (await api(page, 'GET', `/children/${S.child}/sound`)).json.on;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  test.skip(!clerkSecret(), 'needs the Clerk development keys in frontend/.env.local');
  test.skip(!(await backendUp()), 'needs the backend on :8001');
  if (existsSync(STATE)) { // an earlier run stopped before its cleanup
    const old = JSON.parse(readFileSync(STATE, 'utf8'));
    if (existsSync(old.snapshot)) e2eState(['cleanup', '--snapshot', old.snapshot, '--tasks', old.tasks.join(','), '--since', old.since]);
    rmSync(STATE, { force: true });
  }
  const page = await (await browser.newContext()).newPage();
  await signInAs(page, null, 'test_child_en');
  S.child = (await api(page, 'GET', '/auth/me')).json.child.id;
  S.soundBefore = await soundOn(page);
  expect((await api(page, 'PUT', `/children/${S.child}/sound`, { on: true })).json.on).toBe(true);
  await page.context().close();

  const grown = await (await browser.newContext()).newPage();
  await signInAs(grown, null, 'test_caregiver');
  e2eState(['snapshot', '--children', String(S.child), '--out', SNAPSHOT]);
  S.since = new Date().toISOString();
  save();
  const r = await api(grown, 'POST', '/tasks', {
    child_id: S.child, title: 'Sound check', scheduled_at: new Date().toISOString(), estimated_minutes: 4,
    steps: [{ description: 'Find a pencil', estimated_minutes: 2 }, { description: 'Draw a circle', estimated_minutes: 2 }],
  });
  expect(r.status).toBe(201);
  S.task = r.json.id;
  save();
  await grown.context().close();
});

test.afterAll(async ({ browser }) => {
  if (!S.since) return;
  const page = await (await browser.newContext()).newPage();
  await signInAs(page, null, 'test_child_en');
  await api(page, 'PUT', `/children/${S.child}/sound`, { on: S.soundBefore });
  expect(await soundOn(page)).toBe(S.soundBefore);
  await page.context().close();
  console.log('cleanup:', e2eState(['cleanup', '--snapshot', SNAPSHOT, '--tasks', String(S.task), '--since', S.since]).trim());
  rmSync(STATE, { force: true });
});

test('nothing before the first tap; a step tap plays; the mute choice survives a reload (Focus, Done, Today)', async ({ browser }) => {
  test.setTimeout(150_000);
  const page = await (await browser.newContext()).newPage();
  const seen = watch(page);
  await signInAs(page, null, 'test_child_en');

  // Focus: the timer runs, nobody has tapped yet: no sound file is even fetched.
  await page.goto(`/focus/${S.task}`);
  await expect(toggle(page)).toHaveAttribute('aria-label', L('sound.turnOff'));
  await expect(page.locator('.fstep--now')).toBeVisible();
  await page.waitForTimeout(2500);
  expect(seen.sounds, 'no sound before the first tap').toEqual([]);

  // The child's own tap on the step: the step sound, even while the timer runs.
  await page.locator('.fstep--now').click();
  await expect.poll(() => seen.sounds).toContain('/sounds/step.mp3');
  expect(seen.sounds.filter((s) => s !== '/sounds/step.mp3'), 'nothing else on its own while the timer runs').toEqual([]);

  // Mute: saved on the API, still muted after a reload.
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute('aria-label', L('sound.turnOn'));
  await expect.poll(() => soundOn(page)).toBe(false);
  await page.screenshot({ path: `${SCREENSHOTS}sounds-focus-muted.png` });
  await page.reload();
  await expect(toggle(page)).toHaveAttribute('aria-label', L('sound.turnOn'));
  const before = seen.sounds.length;
  await page.locator('.fstep--now').click(); // the last step: muted, so no step sound and no jingle
  await expect(page.locator('.fstep--now')).toHaveCount(0);
  await page.waitForTimeout(1500);
  expect(seen.sounds.slice(before), 'muted: silent').toEqual([]);

  // Done: the same choice; turning sound on again plays the soft tap and is saved.
  await page.goto(`/done/${S.task}`);
  await expect(toggle(page)).toHaveAttribute('aria-label', L('sound.turnOn'));
  await page.screenshot({ path: `${SCREENSHOTS}sounds-done-muted.png` });
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute('aria-label', L('sound.turnOff'));
  await expect.poll(() => seen.sounds.slice(before)).toContain('/sounds/tap.mp3');
  await expect.poll(() => soundOn(page)).toBe(true);

  // Today: on after a reload; mute here too, then back on.
  await page.goto('/');
  await expect(toggle(page)).toHaveAttribute('aria-label', L('sound.turnOff'));
  await toggle(page).click();
  await expect.poll(() => soundOn(page)).toBe(false);
  await page.reload();
  await expect(toggle(page)).toHaveAttribute('aria-label', L('sound.turnOn'));
  await page.screenshot({ path: `${SCREENSHOTS}sounds-today-muted.png` });
  await toggle(page).click();
  await expect.poll(() => soundOn(page)).toBe(true);
  expect(seen.problems, 'console errors').toEqual([]);
  await page.context().close();
});

test('if the sound files fail to load, the app carries on silently', async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await (await browser.newContext()).newPage();
  const seen = watch(page);
  await page.route('**/sounds/**', (route) => route.abort());
  await signInAs(page, null, 'test_child_en');
  await page.goto('/');
  await expect(toggle(page)).toHaveAttribute('aria-label', L('sound.turnOff'));
  await page.getByRole('link', { name: L('nav.me') }).first().click();
  await expect(page).toHaveURL(/\/me$/);
  await page.getByRole('link', { name: L('nav.today') }).first().click();
  await expect(page).toHaveURL(/\/$/);
  expect(seen.sounds.length, 'a sound was tried').toBeGreaterThan(0);
  expect(seen.problems, 'no page errors').toEqual([]);
  await page.context().close();
});
