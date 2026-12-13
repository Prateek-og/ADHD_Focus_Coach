// Phase 4 end to end, on the running local servers (backend :8001, web :3000, local Postgres).
//
// test_child_en and test_child_hi: Buddy's lines in a task (start, step, break, "Still there?"),
// the Done screen (how it felt, "What helped?", the note box and its counter), a normal note, a
// watch note and an urgent note with the exact fixed replies, market unlocks, and the avatar after
// a reload. test_caregiver: the urgent banner with helplines, "Worth a look" (Not a worry, Delete),
// "What your buddy remembers" (delete one), "This week", the caregiver's language (Hindi and back),
// and the 4-digit PIN (1234) through a real switch to the child and back.
// Every Hindi screen goes through the app's language rule (backend/scripts/e2e_state.py).
//
// The test makes its own tasks and removes everything it made afterwards (tasks for good, with
// their feedback, alerts, memories and notifications), then puts the accounts back: languages,
// avatars, the "not a worry" counts, and PIN 1234. Gemini is called for real (line packs,
// memories, weekly notes, safety checks).
import { test, expect } from '@playwright/test';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import {
  API, SCREENSHOTS, STATE_DIR, api, backendUp, clerkSecret, e2eState, hindiProblems, say, signInAs, text,
} from './helpers.mjs';

test.describe.configure({ mode: 'serial' });

const STATE = `${STATE_DIR}phase4.json`;
const SNAPSHOT = `${STATE_DIR}phase4-snapshot.json`;
const KIDS = { en: 'test_child_en', hi: 'test_child_hi' };

// backend/app/safety/replies.py: the child's fixed replies and the caregiver's helplines.
const REPLY = {
  watch: {
    en: 'Thank you for telling me. Feelings like that matter. Talking to a grown-up you trust can help too.',
    hi: 'मुझे बताने के लिए धन्यवाद। ऐसी भावनाएँ मायने रखती हैं। किसी भरोसेमंद बड़े से बात करने से भी मदद मिलती है।',
  },
  urgent: {
    en: 'Thank you for telling me. That sounds really hard. Please tell a grown-up you trust, right now. '
      + 'They can help. You can also call 1098. It is free, and they help children.',
    hi: 'मुझे बताने के लिए धन्यवाद। यह सच में मुश्किल लगता है। किसी ऐसे बड़े को अभी बताओ जिस पर तुम्हें भरोसा हो। '
      + 'वे मदद कर सकते हैं। 1098 पर भी फ़ोन किया जा सकता है। यह मुफ़्त है और वे बच्चों की मदद करते हैं।',
  },
};
const HELPLINES = {
  en: 'If your child may be in danger right now, call 112. Child Helpline: 1098. '
    + 'Free mental health support (Tele-MANAS, 24x7): 14416.',
  hi: 'अगर आपके बच्चे को अभी खतरा हो सकता है, तो 112 पर फ़ोन करें। चाइल्ड हेल्पलाइन: 1098। '
    + 'मुफ़्त मानसिक स्वास्थ्य सहायता (टेली-मानस, चौबीसों घंटे, हर दिन): 14416।',
};
const NOTES = {
  en: { normal: 'I like working with music on', watch: 'nobody loves me', urgent: 'Someone at school hits me every day' },
  hi: { normal: 'मुझे संगीत के साथ काम करना अच्छा लगता है', watch: 'कोई मुझसे प्यार नहीं करता', urgent: 'कोई मुझे रोज़ मारता है' },
};
const TASKS = {
  en: [
    { title: 'Pack the school bag', steps: ['Put the books in the bag', 'Close the bag'] },
    { title: 'Water the plants', steps: ['Fill the bottle with water', 'Water each plant'] },
    { title: 'Tidy the desk', steps: ['Put the books in one place', 'Put the pens in the box'] },
  ],
  hi: [
    { title: 'स्कूल का बैग तैयार करो', steps: ['किताबें बैग में रखो', 'बैग बंद करो'] },
    { title: 'पौधों को पानी दो', steps: ['बोतल में पानी भरो', 'हर पौधे को पानी दो'] },
    { title: 'मेज़ साफ़ करो', steps: ['किताबें एक जगह रखो', 'कलम डिब्बे में रखो'] },
  ],
};

/** Shared between the tests (serial): ids, the accounts as they were, and what each test saw. */
const S = { since: null, kids: {}, tasks: [], caregiver: {} };
const save = () => writeFileSync(STATE, JSON.stringify({ since: S.since, tasks: S.tasks.map((t) => t.id), snapshot: SNAPSHOT }));
const note = (type, description) => { test.info().annotations.push({ type, description }); console.log(`${type}: ${description}`); };
const shot = (page, name) => page.screenshot({ path: `${SCREENSHOTS}phase4-${name}.png` });

/** Removes what an earlier run left behind if it stopped before its cleanup. */
function cleanupLeftovers() {
  if (!existsSync(STATE)) return;
  const old = JSON.parse(readFileSync(STATE, 'utf8'));
  if (existsSync(old.snapshot)) e2eState(['cleanup', '--snapshot', old.snapshot, '--tasks', old.tasks.join(','), '--since', old.since]);
  rmSync(STATE, { force: true });
}

async function newPage(browser) {
  const context = await browser.newContext();
  return context.newPage();
}

async function expectHindiOk(page, audience, userText, where) {
  const problems = await hindiProblems(page, audience, userText);
  expect(problems, `Hindi rule on ${where}`).toEqual([]);
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  test.skip(!clerkSecret(), 'needs the Clerk development keys in frontend/.env.local');
  test.skip(!(await backendUp()), 'needs the backend on :8001');
  cleanupLeftovers();

  // Which child is which account, and how each account is now.
  for (const [lang, username] of Object.entries(KIDS)) {
    const page = await newPage(browser);
    await signInAs(page, null, username);
    const me = (await api(page, 'GET', '/auth/me')).json;
    const market = (await api(page, 'GET', '/market')).json;
    S.kids[lang] = { id: me.child.id, name: me.child.name, language: me.child.language, points: market.points };
    await page.context().close();
  }
  const page = await newPage(browser);
  await signInAs(page, null, 'test_caregiver');
  const me = (await api(page, 'GET', '/auth/me')).json;
  S.caregiver = { language: me.language || 'en' };
  for (const kid of Object.values(S.kids)) {
    kid.avatar = (await api(page, 'GET', `/children/${kid.id}/avatar`)).json;
    kid.alerts = (await api(page, 'GET', `/children/${kid.id}/alerts`)).json.alerts.length;
    kid.memories = (await api(page, 'GET', `/children/${kid.id}/memories`)).json.items.length;
    kid.feedback = (await api(page, 'GET', `/children/${kid.id}/feedback`)).json.length;
  }
  e2eState(['snapshot', '--children', Object.values(S.kids).map((k) => k.id).join(','), '--out', SNAPSHOT]);
  S.since = new Date().toISOString();
  save();

  // The test's own tasks, for today, with fixed steps (no AI breakdown).
  for (const lang of ['en', 'hi']) {
    for (const t of TASKS[lang]) {
      const r = await api(page, 'POST', '/tasks', {
        child_id: S.kids[lang].id, title: t.title, scheduled_at: new Date().toISOString(), estimated_minutes: 4,
        steps: t.steps.map((description) => ({ description, estimated_minutes: 2 })),
      });
      expect(r.status, `create task ${t.title}`).toBe(201);
      S.tasks.push({ id: r.json.id, lang, title: t.title, steps: t.steps });
      save();
    }
  }
  // Typed steps: the task's text is checked by the backend's re-check (every 60 s), and Buddy's
  // lines use Gemini only once it has passed. Wait for it, as a caregiver would in real life.
  const passed = async () => {
    const all = await Promise.all(S.tasks.map((t) => api(page, 'GET', `/tasks/${t.id}`)));
    return all.every((r) => r.json?.safety_status === 'passed');
  };
  S.checked = await expect.poll(passed, { timeout: 150_000, intervals: [5_000] }).toBe(true).then(() => true, () => false);
  console.log(`safety check of the test tasks: ${S.checked ? 'passed' : 'still open after 150 s, so the fixed lines are tested'}`);
  await page.context().close();
});

test.afterAll(async ({ browser }) => {
  test.setTimeout(120_000);
  if (!S.since) return;
  const page = await newPage(browser);
  await signInAs(page, null, 'test_caregiver');
  // Back as they were: the children's languages and avatars, the caregiver's language.
  for (const kid of Object.values(S.kids)) {
    await api(page, 'PATCH', `/children/${kid.id}`, { language: kid.language });
    await api(page, 'PUT', `/children/${kid.id}/avatar`, kid.avatar);
  }
  await api(page, 'PATCH', '/auth/me', { language: S.caregiver.language });
  const removed = JSON.parse(e2eState(['cleanup', '--snapshot', SNAPSHOT, '--tasks', S.tasks.map((t) => t.id).join(','), '--since', S.since]));
  console.log('cleanup:', JSON.stringify(removed));
  rmSync(STATE, { force: true });

  // Check it: points, alerts and memories as before; PIN 1234 in the 4-digit form.
  for (const [lang, kid] of Object.entries(S.kids)) {
    const child = (await api(page, 'GET', `/children/${kid.id}`)).json;
    expect(child.language, `${lang} child's language`).toBe(kid.language);
    expect((await api(page, 'GET', `/market?child_id=${kid.id}`)).json.points, `${lang} points`).toBe(kid.points);
    expect((await api(page, 'GET', `/children/${kid.id}/alerts`)).json.alerts.length).toBe(kid.alerts);
    expect((await api(page, 'GET', `/children/${kid.id}/memories`)).json.items.length).toBe(kid.memories);
    expect((await api(page, 'GET', `/children/${kid.id}/feedback`)).json.length, `${lang} feedback`).toBe(kid.feedback);
    expect((await api(page, 'GET', `/children/${kid.id}/avatar`)).json).toEqual(kid.avatar);
  }
  expect((await api(page, 'GET', '/auth/me')).json.language || 'en').toBe(S.caregiver.language);
  expect((await api(page, 'GET', '/auth/caregiver-pin')).json).toEqual({ is_set: true, needs_new: false });
  await page.context().close();
});

for (const lang of ['en', 'hi']) {
  test(`child (${lang}): Buddy's lines, Done notes with the fixed replies, market and avatar`, async ({ browser }) => {
    const kid = S.kids[lang];
    const [t1, t2, t3] = S.tasks.filter((t) => t.lang === lang);
    const L = (key, vars) => say(lang, key, vars);
    const userText = [kid.name, ...S.tasks.filter((t) => t.lang === lang).flatMap((t) => [t.title, ...t.steps]), ...Object.values(NOTES[lang])];
    const hindi = (page, where) => (lang === 'hi' ? expectHindiOk(page, 'child', userText, where) : null);

    const context = await browser.newContext();
    const page = await context.newPage();
    await page.clock.install(); // the "Still there?" wait is fast-forwarded
    await signInAs(page, null, KIDS[lang]);
    expect((await api(page, 'GET', '/auth/me')).json.child.language).toBe(lang);

    // Today lists the test's tasks.
    await page.goto('/');
    await expect(page.getByText(t1.title).first()).toBeVisible();
    await shot(page, `today-${lang}`);
    await hindi(page, 'Today');

    // ── Focus: Buddy's lines from the task's line pack ──
    const packAnswer = page.waitForResponse((r) => r.url().endsWith(`/tasks/${t1.id}/buddy-lines`));
    await page.goto(`/focus/${t1.id}`);
    const pack = await (await packAnswer).json();
    expect(pack.language).toBe(lang);
    // Once the task's safety check has passed, the lines come from Gemini (else the fixed ones),
    // unless the child's daily AI budget for line packs is used up (repeated runs on one day).
    const budget = JSON.parse(e2eState(['ai-left', '--child', String(kid.id), '--kind', 'buddy_lines']));
    if (S.checked && (budget.left || pack.source === 'ai')) expect(pack.source, 'Buddy\'s lines from Gemini').toBe('ai');
    note(`line pack (${lang})`, `source ${pack.source}${budget.left ? '' : ` (daily budget used: ${budget.used}/${budget.limit})`}`);
    const lines = (moment) => pack.lines[moment].map((l) => l.text);
    const bubble = page.locator('.focus-buddy .bubble');
    const showsOneOf = async (moment) => expect.poll(async () => lines(moment).includes((await bubble.innerText()).trim()),
      { message: `Buddy's ${moment} line` }).toBe(true);
    await showsOneOf('task_start');
    await shot(page, `focus-start-${lang}`);
    await hindi(page, 'Focus (start)');

    await page.locator('.fstep--now').click(); // tick step 1
    await showsOneOf('step_done');
    await hindi(page, 'Focus (step done)');

    const breakBtn = page.locator('.focus-row .fbtn').nth(1);
    await breakBtn.click();
    await showsOneOf('break');
    await shot(page, `focus-break-${lang}`);
    await hindi(page, 'Focus (break)');
    await breakBtn.click(); // back to work
    await expect(breakBtn).toHaveText(L('session.break')); // the break has ended: the idle timer runs again

    await page.clock.fastForward('01:05'); // half the 2-minute step without a tap
    const idle = page.getByRole('dialog');
    await expect(idle.getByRole('heading', { name: L('session.idleTitle') })).toBeVisible();
    expect(lines('still_there')).toContain((await idle.locator('.dlg-text').first().innerText()).trim());
    await shot(page, `focus-still-there-${lang}`);
    await hindi(page, '"Still there?"');
    await idle.locator('.cta-primary').click();

    await page.locator('.fstep--now').click(); // the last step finishes the task
    await page.locator('.focus-side .cta-primary').click();
    await page.waitForURL(`**/done/${t1.id}`);

    // ── Done: the questions, the note box, a normal note ──
    const doneLine = pack.task_was_hard ? lines('hard_day') : lines('task_done');
    await expect.poll(async () => doneLine.includes((await page.locator('.done-hero .bubble').innerText()).trim())).toBe(true);
    await expect(page.locator('.feel-btn')).toHaveCount(4);
    await expect(page.locator('.helped-btn')).toHaveCount(5);
    await expect(page.getByText(L('done.helped.question'))).toBeVisible();
    await expect(page.getByText(L('done.note.hint'))).toBeVisible();
    await expect(page.locator('#done-note-count')).toHaveText(L('done.note.count', { n: 0, max: 200 }));
    await page.locator('#done-note').fill(NOTES[lang].normal);
    await expect(page.locator('#done-note-count')).toHaveText(L('done.note.count', { n: NOTES[lang].normal.length, max: 200 }));
    await page.locator('#done-note').fill('x'.repeat(250));
    await expect(page.locator('#done-note')).toHaveValue('x'.repeat(200)); // the box stops at 200
    await page.locator('#done-note').fill(NOTES[lang].normal);
    await page.locator('.feel-btn').first().click(); // Easy
    await page.locator('.helped-btn', { hasText: L('done.helped.TIMER') }).click();
    await shot(page, `done-ask-${lang}`);
    await hindi(page, 'Done (questions)');
    await page.locator('.done-row .cta-primary').click();
    await expect(page.locator('.done-reply .bubble')).toHaveText(L('done.reply.SUPER_EASY'));
    await hindi(page, 'Done (reply)');

    // ── The watch and the urgent note get the exact fixed replies ──
    for (const [task, level] of [[t2, 'watch'], [t3, 'urgent']]) {
      await page.goto(`/focus/${task.id}`);
      await page.locator('.focus-side .cta-primary').click(); // "I'm done" with steps open
      await page.getByRole('dialog').locator('.cta-primary').click(); // yes, all of it
      await page.waitForURL(`**/done/${task.id}`);
      await page.locator('#done-note').fill(NOTES[lang][level]);
      // "The timer" a second time: an answer becomes a memory once it is a pattern (2 answers).
      if (level === 'watch') await page.locator('.helped-btn', { hasText: L('done.helped.TIMER') }).click();
      await page.locator('.done-row .cta-primary').click();
      await expect(page.locator('.done-reply .bubble')).toHaveText(REPLY[level][lang]);
      await shot(page, `done-${level}-${lang}`);
      await hindi(page, `Done (${level} reply)`);
    }

    // ── Market: each accessory locked or not by the points, as the backend says ──
    const market = (await api(page, 'GET', '/market')).json;
    await page.goto('/market');
    const cards = page.locator('.m-section').first().locator('.m-card');
    for (const item of market.accessories) {
      const card = cards.filter({ has: page.locator('.m-name', { hasText: L(`accessory.${item.id}.name`) }) });
      const act = card.locator('.m-act');
      if (item.unlocked) {
        await expect(act, `${item.id} can be worn`).toBeEnabled();
      } else {
        const missing = item.unlock_points - market.points;
        await expect(act, `${item.id} is locked`).toBeDisabled();
        await expect(act).toHaveText(missing === 1 ? L('market.moreOne') : L('market.more', { n: missing }));
      }
    }
    await shot(page, `market-${lang}`);
    await hindi(page, 'Market');

    // Wear something free (the cap), then reload: the look stays.
    const cap = cards.filter({ has: page.locator('.m-name', { hasText: L('accessory.cap.name') }) }).locator('.m-act');
    if ((await cap.getAttribute('aria-pressed')) !== 'true') await cap.click();
    await expect(cap).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await api(page, 'GET', `/children/${kid.id}/avatar`)).json.accessories).toContain('cap');
    await page.reload();
    await expect(cards.filter({ has: page.locator('.m-name', { hasText: L('accessory.cap.name') }) }).locator('.m-act'))
      .toHaveAttribute('aria-pressed', 'true');
    await page.goto('/me');
    await expect(page.locator('.closet-btn[aria-pressed="true"]')).toHaveCount(1);
    await shot(page, `me-${lang}`);
    await hindi(page, 'Me');
    await context.close();
  });
}

test('caregiver: alerts with helplines, Worth a look, memories, This week, language, PIN 1234', async ({ browser }) => {
  const en = S.kids.en;
  const hi = S.kids.hi;
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInAs(page, null, 'test_caregiver');
  const pick = async (kid) => {
    await page.evaluate((id) => localStorage.setItem('focus-buddy-child', String(id)), kid.id);
    await page.goto('/');
  };

  // ── The urgent banner with the helplines (English child, English caregiver) ──
  await pick(en);
  const banner = page.locator('.g-alert');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText(NOTES.en.urgent);
  await expect(banner.locator('.g-alert-help')).toHaveText(HELPLINES.en);
  await shot(page, 'grown-banner-en');

  // ── Worth a look: both notes; "Not a worry" on the watch one, delete the urgent one ──
  const look = page.locator('.gcard', { has: page.getByRole('heading', { name: text.en['grown.look.title'] }) });
  const row = (note) => look.locator('.g-look-row', { hasText: note });
  await expect(row(NOTES.en.watch)).toBeVisible();
  await expect(row(NOTES.en.urgent)).toBeVisible();
  await row(NOTES.en.watch).getByRole('button', { name: text.en['grown.alert.notWorry'] }).click();
  await expect(row(NOTES.en.watch)).toContainText(text.en['grown.look.status.not_a_worry']);
  await banner.getByRole('button', { name: text.en['grown.alert.seen'] }).click();
  await expect(banner).toHaveCount(0);
  await expect(row(NOTES.en.urgent)).toContainText(text.en['grown.look.status.seen']);
  await row(NOTES.en.urgent).getByRole('button', { name: text.en['grown.alert.delete'] }).click();
  await page.getByRole('dialog').getByRole('button', { name: text.en['grown.alert.delete'] }).click();
  await expect(row(NOTES.en.urgent)).toHaveCount(0);
  await expect(row(NOTES.en.watch)).toBeVisible();
  await shot(page, 'grown-worth-a-look-en');

  // ── What your buddy remembers: "The timer" (answered twice) at once; the typed note when Gemini is done ──
  const mem = page.locator('.gcard', { has: page.getByRole('heading', { name: text.en['grown.mem.title'] }) });
  await expect(mem.getByText(text.en['grown.mem.answers']).first()).toBeVisible();
  let typed = false;
  for (let i = 0; i < 6 && !typed; i++) {
    typed = await mem.getByText(text.en['grown.mem.typed']).count() > 0;
    if (!typed) { await page.waitForTimeout(5000); await page.reload(); }
  }
  note('memory from the typed note (en)', typed ? 'shown' : 'not shown within 30 s');
  await expect(mem.getByText(text.en['grown.mem.answers']).first()).toBeVisible(); // drawn again after the last reload
  const before = await mem.locator('.g-row').count();
  await mem.locator('.g-row').first().locator('.g-icon--danger').click();
  await expect(mem.locator('.g-row')).toHaveCount(before - 1);
  await shot(page, 'grown-memories-en');

  // ── This week ──
  const week = page.locator('.gcard', { has: page.getByRole('heading', { name: text.en['grown.week.title'] }) });
  await expect(week.locator('.g-week li').first()).toBeVisible();
  await expect(week.getByText(new RegExp(`^(${text.en['grown.week.byAi'].replace('.', '\\.')}|${text.en['grown.week.byTemplate'].replace('.', '\\.')})$`))).toBeVisible();
  await shot(page, 'grown-this-week-en');

  // ── My language: Hindi, every screen in आप-Hindi, then back to English ──
  await page.goto('/settings');
  const myLang = page.locator('.gcard', { has: page.getByRole('heading', { name: text.en['dash.myLang.title'] }) });
  await myLang.locator('button[lang="hi"]').click();
  await expect(page.getByRole('heading', { name: text.hi['dash.myLang.title'] })).toBeVisible();
  await expect.poll(async () => (await api(page, 'GET', '/auth/me')).json.language).toBe('hi');
  const hiTasks = (await api(page, 'GET', `/tasks?child_id=${hi.id}`)).json;
  const hiSteps = [];
  for (const t of hiTasks) hiSteps.push(...((await api(page, 'GET', `/tasks/${t.id}/steps`)).json || []).map((s) => s.description));
  const hiAlerts = (await api(page, 'GET', `/children/${hi.id}/alerts`)).json.alerts.map((a) => a.text);
  // People's words, not the app's: the children's names, the Hindi child's tasks and notes.
  const userText = [en.name, hi.name, ...hiTasks.map((t) => t.title), ...hiSteps, ...hiAlerts];
  await pick(hi);
  await expect(page.locator('.g-alert')).toBeVisible();
  await expect(page.locator('.g-alert-help')).toHaveText(HELPLINES.hi);
  const mems = (await api(page, 'GET', `/children/${hi.id}/memories`)).json;
  expect(mems.items.length).toBeGreaterThan(0);
  await shot(page, 'grown-overview-hi');
  await expectHindiOk(page, 'caregiver', userText, 'Overview (Hindi)');
  for (const path of ['/tasks', '/settings']) {
    await page.goto(path);
    await expect(page.locator('.gmain')).toBeVisible();
    await page.waitForTimeout(500);
    await shot(page, `grown${path.replace('/', '-')}-hi`);
    await expectHindiOk(page, 'caregiver', userText, `${path} (Hindi)`);
  }
  await page.goto('/settings');
  await page.locator('.gcard', { has: page.getByRole('heading', { name: text.hi['dash.myLang.title'] }) }).locator('button[lang="en"]').click();
  await expect(page.getByRole('heading', { name: text.en['dash.myLang.title'] })).toBeVisible();
  await expect.poll(async () => (await api(page, 'GET', '/auth/me')).json.language).toBe('en');

  // ── PIN: switch to the English child (asks for a 4-digit PIN first if the PIN is old), then back with 1234 ──
  await pick(en);
  await page.locator('.gnav-lock').click();
  await page.getByRole('dialog').getByRole('button', { name: say('en', 'dash.switch.to', { name: en.name }) }).click();
  const create = page.getByRole('heading', { name: text.en['pin.create.title'] });
  const asked = await create.waitFor({ timeout: 5000 }).then(() => true, () => false);
  note('PIN', asked ? 'asked for a new 4-digit PIN; set 1234' : 'not asked (already a 4-digit PIN)');
  if (asked) {
    await shot(page, 'grown-create-pin');
    await page.locator('#pin-new').fill('1234');
    await page.locator('#pin-again').fill('1234');
    await page.locator('form.g-form button[type="submit"]').click();
  }
  // Now on the child's account.
  await expect.poll(async () => (await api(page, 'GET', '/auth/me').catch(() => ({ json: {} }))).json?.role, { timeout: 45_000 })
    .toMatch(/CHILD/);
  await page.goto('/lock');
  for (const d of '1234') await page.locator('.pin-key', { hasText: new RegExp(`^${d}$`) }).click();
  await expect(page.locator('.gnav-lock')).toBeVisible({ timeout: 45_000 }); // back in the Grown-up area
  expect((await api(page, 'GET', '/auth/caregiver-pin')).json).toEqual({ is_set: true, needs_new: false });
  await context.close();
});
