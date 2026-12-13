// The phone pass: every child and grown-up screen at five phone sizes, in English and Hindi, with a
// screenshot of each (e2e/screenshots/phone-<size>-<screen>-<lang>.png). On every screen:
// - nothing sticks out sideways, nothing scrolls sideways, no text is cut off;
// - every button, link and field is at least 44 x 44 px (links inside running text excepted);
// - in the child's and the grown-ups' frame (under 768 px): a slim top bar and a bottom tab bar fixed to
//   the window, and the end of the page can be scrolled clear of the tab bar;
// - at the smallest size, very long words (a name, a Hindi word) added to the headings and names wrap.
// Only looks. Opening Focus starts or wakes the child's focus session on their current task (as the app
// does); the caregiver's own language is changed for the Hindi pass and put back afterwards.
import { test, expect } from '@playwright/test';
import { SCREENSHOTS, api, backendUp, clerkSecret, say, signInAs } from './helpers.mjs';

const SIZES = [
  { width: 320, height: 568 }, { width: 360, height: 640 }, { width: 375, height: 667 },
  { width: 390, height: 844 }, { width: 412, height: 915 },
];
const LONG = {
  en: 'Maximilianaalexandrinacatherinawolfeschlegelstein',
  hi: 'अतिमहत्वाकांक्षीविद्यार्थीप्रोत्साहनकार्यक्रमसमितिसदस्य',
};
const NAMES = 'h1, h2, .g-row-title, .now-title, .path-title, .g-task-title, '
  + '.me-buddy-title, .m-name, .lock-title, .dlg-title, .gcard-title, .bubble, .fnow-text, .fstep';
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Problems on the screen as it is now (empty when all is well). */
const problems = (page) => page.evaluate(() => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const out = [];
  const name = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/)[0]}` : ''}`;
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    return getComputedStyle(el).visibility !== 'hidden' && !el.closest('.sr-only, dialog:not([open]), [aria-hidden="true"]');
  };
  const clips = (st) => ['hidden', 'auto', 'scroll', 'clip'].includes(st.overflowX);

  // Sideways: the page, anything past the right or left edge, anything that scrolls or clips sideways.
  if (document.documentElement.scrollWidth > w) out.push(`page is ${document.documentElement.scrollWidth}px wide`);
  for (const el of document.querySelectorAll('body *')) {
    if (!shown(el) || el.closest('svg, canvas, .buddy-figure')) continue;
    const r = el.getBoundingClientRect();
    let inside = false;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (clips(getComputedStyle(p))) { inside = true; break; }
    }
    if (!inside && (r.right > w + 1 || r.left < -1)) out.push(`${name(el)} sticks out (${Math.round(r.left)} to ${Math.round(r.right)}px)`);
    const st = getComputedStyle(el);
    if (clips(st) && !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.scrollWidth > el.clientWidth + 1) {
      out.push(`${name(el)} ${st.overflowX === 'hidden' || st.overflowX === 'clip' ? 'cuts off' : 'scrolls sideways by'} ${el.scrollWidth - el.clientWidth}px`);
    }
    if (out.length > 8) return out;
  }

  // Tap targets: 44 x 44 px at least. A check box counts with its label; links inside running text don't count.
  const targets = 'a[href], button, [role="button"], input:not([type="hidden"]), select, textarea, summary';
  for (const el of document.querySelectorAll(targets)) {
    if (!shown(el)) continue;
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue;
    const box = (el.type === 'checkbox' || el.type === 'radio') && el.closest('label') ? el.closest('label') : el;
    const r = box.getBoundingClientRect();
    if (r.width < 43.5 || r.height < 43.5) out.push(`${name(box)} "${(box.textContent || box.getAttribute('aria-label') || '').trim().slice(0, 24)}" is ${Math.round(r.width)} x ${Math.round(r.height)}px`);
  }

  // The frames: a slim top bar, the tab bar fixed to the bottom; the page's end is clear of the tab bar.
  const shell = document.querySelector('.cshell, .gshell');
  if (shell && w < 768) {
    const child = shell.classList.contains('cshell');
    const top = document.querySelector(child ? '.ctop' : '.ghead');
    const tabs = document.querySelector(child ? '.ctabs' : '.gtabs');
    if (!top || !shown(top)) out.push('no top bar');
    else if (top.getBoundingClientRect().height > 72) out.push(`top bar is ${Math.round(top.getBoundingClientRect().height)}px high`);
    if (!tabs || !shown(tabs)) out.push('no tab bar');
    else {
      const t = tabs.getBoundingClientRect();
      if (getComputedStyle(tabs).position !== 'fixed' || Math.abs(t.bottom - h) > 1) out.push(`tab bar not fixed to the bottom (${Math.round(t.top)} to ${Math.round(t.bottom)}px)`);
      if (tabs.querySelectorAll('a[href]').length < 3) out.push('tab bar has fewer than 3 tabs');
      // Scroll everything to the end: the last thing on the page must end above the tab bar.
      window.scrollTo(0, 1e6);
      for (const s of document.querySelectorAll('.cmain-wrap')) s.scrollTop = 1e6;
      const main = document.querySelector('main');
      let end = 0;
      for (const el of main.querySelectorAll('*')) if (shown(el) && !el.closest('dialog')) end = Math.max(end, el.getBoundingClientRect().bottom);
      const barTop = tabs.getBoundingClientRect().top;
      if (end > barTop + 1) out.push(`the end of the page (${Math.round(end)}px) hides behind the tab bar (${Math.round(barTop)}px)`);
      window.scrollTo(0, 0);
      for (const s of document.querySelectorAll('.cmain-wrap')) s.scrollTop = 0;
    }
  }
  return out;
});

/** Adds a very long word to every heading and name, checks, and takes it away again. */
async function longWords(page, lang, where) {
  await page.evaluate(([sel, word]) => {
    for (const el of document.querySelectorAll(sel)) {
      const span = document.createElement('span');
      span.dataset.longWord = '1';
      span.textContent = ` ${word}`;
      el.appendChild(span);
    }
  }, [NAMES, LONG[lang]]);
  await page.waitForTimeout(100);
  const found = (await problems(page)).filter((p) => !/ x \d+px$/.test(p)); // tap sizes are checked without them
  await page.evaluate(() => document.querySelectorAll('[data-long-word]').forEach((n) => n.remove()));
  expect(found, `${where}: long words wrap`).toEqual([]);
}

async function look(page, { size, lang, name, ready }) {
  await expect(ready).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500); // the buddy picture and late data settle
  const where = `${name} (${lang}) at ${size.width}x${size.height}`;
  expect(await problems(page), where).toEqual([]);
  await page.screenshot({ path: `${SCREENSHOTS}phone-${size.width}x${size.height}-${name}-${lang}.png` });
  if (size.width === 320) await longWords(page, lang, where);
}

async function visit(page, path, opts) {
  await page.goto(path);
  await look(page, { ...opts, ready: opts.ready || page.locator('main').first() });
}

test.describe('phone sizes', () => {
  test.use({ viewport: SIZES[0], isMobile: true, hasTouch: true });

  test.beforeEach(async () => {
    test.skip(!clerkSecret(), 'needs the Clerk development keys');
    test.skip(!(await backendUp()), 'needs the backend on :8001');
  });

  for (const [lang, user] of [['en', 'test_child_en'], ['hi', 'test_child_hi']]) {
    test(`child screens (${lang}): Today, Focus, Done, Me, Market, Lock`, async ({ page }) => {
      test.setTimeout(420_000);
      await signInAs(page, null, user);
      const tasks = (await api(page, 'GET', '/tasks')).json || [];
      const finished = tasks.find((t) => t.status === 'COMPLETED');
      expect(finished, 'a finished task to show Done with').toBeTruthy();
      for (const size of SIZES) {
        await page.setViewportSize(size);
        const at = { size, lang };
        await visit(page, '/', { ...at, name: 'today', ready: page.locator('.today') });
        await visit(page, '/focus', { ...at, name: 'focus', ready: page.locator('.focus, .focus-none, .status-page [role="alert"]').first() });
        await visit(page, `/done/${finished.id}`, { ...at, name: 'done', ready: page.locator('.done') });
        await visit(page, '/me', { ...at, name: 'me', ready: page.locator('.me') });
        await visit(page, '/market', { ...at, name: 'market', ready: page.locator('.market') });
        await visit(page, '/lock', { ...at, name: 'lock', ready: page.locator('.pin-pad') });
      }
    });
  }

  for (const lang of ['en', 'hi']) {
    test(`grown-up screens (${lang}): Overview, Tasks, Settings, PIN, privacy notice`, async ({ page }) => {
      test.setTimeout(420_000);
      await signInAs(page, null, 'test_caregiver');
      const before = (await api(page, 'GET', '/auth/me')).json.language || 'en';
      const pinButton = new RegExp(`^(${escape(say(lang, 'grown.changePin'))}|${escape(say(lang, 'grown.setPin'))})$`);
      try {
        expect((await api(page, 'PATCH', '/auth/me', { language: lang })).status).toBe(200);
        for (const size of SIZES) {
          await page.setViewportSize(size);
          const at = { size, lang };
          await visit(page, '/', { ...at, name: 'grown-overview', ready: page.locator('.gmain .g-page') });
          await visit(page, '/tasks', { ...at, name: 'grown-tasks', ready: page.locator('.gmain .g-page') });
          await visit(page, '/settings', { ...at, name: 'grown-settings', ready: page.getByRole('group', { name: say(lang, 'dash.myLang.title') }) });
          // The PIN form (opened and closed without saving).
          await page.locator('.gmain').getByRole('button', { name: pinButton }).click();
          const dialog = page.locator('dialog[open]');
          await look(page, { ...at, name: 'grown-pin', ready: dialog.locator('form') });
          await dialog.getByRole('button', { name: say(lang, 'common.cancel'), exact: true }).click();
          await expect(dialog).toHaveCount(0);
          await page.evaluate((l) => localStorage.setItem('focus-buddy-language', l), lang);
          await visit(page, '/privacy', { ...at, name: 'privacy', ready: page.locator('main.privacy') });
        }
      } finally {
        await api(page, 'PATCH', '/auth/me', { language: before });
        await page.evaluate((l) => localStorage.setItem('focus-buddy-language', l), before);
      }
    });
  }
});
