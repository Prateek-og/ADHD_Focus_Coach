// Phase 6, item 3: web push for URGENT notes only.
//
// No real push service is used: a fake one runs here on 127.0.0.1 (the API allows that address in
// development only), and the browser's PushManager (and permission prompt) are replaced by ones that return a subscription
// pointing at it, with real P-256 keys made here. So the test can decrypt what the API sent, and
// check it is the fixed text, never the child's words or name.
//
// A throwaway caregiver and child (their own Clerk accounts) are made for this and deleted at the
// end with "Delete my account". The in-app banner is checked too (it stays as it was).
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { createDecipheriv, createECDH, createHmac, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import {
  SCREENSHOTS, STATE_DIR, api, backendUp, clerkSecret, clerkUserExists, createClerkUser, deleteClerkUser,
  hindiProblems, say, signInAs, text,
} from './helpers.mjs';

const L = (key, vars) => say('en', key, vars);
const b64u = (buf) => Buffer.from(buf).toString('base64url');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

/** RFC 8291 / 8188 (aes128gcm, one record): what a browser does with a push. */
function decryptPush(body, receiver, authSecret) {
  const salt = body.subarray(0, 16);
  const idLen = body[20];
  const senderPublic = body.subarray(21, 21 + idLen);
  const cipher = body.subarray(21 + idLen);
  const shared = receiver.computeSecret(senderPublic);
  const ikm = hmac(hmac(authSecret, shared), Buffer.concat([
    Buffer.from('WebPush: info\0'), receiver.getPublicKey(), senderPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'binary')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'binary')).subarray(0, 12);
  const d = createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(cipher.subarray(cipher.length - 16));
  const plain = Buffer.concat([d.update(cipher.subarray(0, cipher.length - 16)), d.final()]);
  let end = plain.length - 1;
  while (end > 0 && plain[end] === 0) end -= 1; // padding, then the 0x02 delimiter
  return plain.subarray(0, end).toString('utf8');
}

/** The fake push service: records every push and answers with the next status in `answers`. */
async function fakePushService(answers) {
  const got = [];
  const server = createServer((req, res) => {
    const parts = [];
    req.on('data', (c) => parts.push(c));
    req.on('end', () => {
      got.push({ path: req.url, headers: req.headers, body: Buffer.concat(parts) });
      res.writeHead(answers.shift() ?? 201).end();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { got, url: `http://127.0.0.1:${server.address().port}/push/device-1`, close: () => server.close() };
}

/** Replaces PushManager in the page with one that "subscribes" at the fake service. */
async function fakePushManager(context, endpoint, p256dh, auth) {
  await context.addInitScript(({ endpoint, p256dh, auth }) => {
    const KEY = 'e2e-fake-push-sub';
    const make = (opts) => ({
      endpoint,
      options: opts,
      toJSON: () => ({ endpoint, keys: { p256dh, auth } }),
      unsubscribe: async () => { sessionStorage.removeItem(KEY); return true; },
    });
    if (!window.PushManager) return;
    // Headless Chromium always says "denied": the permission prompt is faked too (the person taps Allow).
    const PERM = 'e2e-fake-notification-permission';
    Object.defineProperty(window.Notification, 'permission', { configurable: true, get: () => sessionStorage.getItem(PERM) || 'default' });
    window.Notification.requestPermission = async () => { sessionStorage.setItem(PERM, 'granted'); return 'granted'; };
    window.PushManager.prototype.subscribe = async function subscribe(opts) {
      sessionStorage.setItem(KEY, Array.from(new Uint8Array(opts.applicationServerKey)).join(','));
      window.__e2eSubscribedWith = opts.applicationServerKey;
      return make({ applicationServerKey: opts.applicationServerKey });
    };
    window.PushManager.prototype.getSubscription = async function getSubscription() {
      const saved = sessionStorage.getItem(KEY);
      return saved ? make({ applicationServerKey: new Uint8Array(saved.split(',').map(Number)).buffer }) : null;
    };
  }, { endpoint, p256dh, auth });
}

test.describe('urgent-note push', () => {
  test.describe.configure({ mode: 'serial' });
  const STATE = `${STATE_DIR}push.json`;
  const T = { caregiver: null, childUsername: null, childName: null };

  async function removeLeftovers(browser, state) {
    if (state.caregiver && await clerkUserExists(state.caregiver)) {
      const page = await (await browser.newContext()).newPage();
      await signInAs(page, null, state.caregiver);
      await api(page, 'DELETE', '/auth/me', { confirm: true });
      await page.context().close();
    }
    for (const u of [state.caregiver, state.childUsername]) if (u) await deleteClerkUser(u);
  }

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    test.skip(!clerkSecret(), 'needs the Clerk development keys');
    test.skip(!(await backendUp()), 'needs the backend on :8001');
    if (existsSync(STATE)) { await removeLeftovers(browser, JSON.parse(readFileSync(STATE, 'utf8'))); rmSync(STATE, { force: true }); }
    const stamp = Date.now().toString(36);
    T.caregiver = `e2e_throwaway_cg_${stamp}`;
    T.childUsername = `e2e_throwaway_${stamp}`;
    T.childName = `E2E throwaway Mira${stamp.slice(-4)}`;
    writeFileSync(STATE, JSON.stringify(T));
    await createClerkUser(T.caregiver, randomBytes(18).toString('base64url'));
  });

  test.afterAll(async ({ browser }) => {
    test.setTimeout(120_000);
    if (!T.caregiver) return;
    await removeLeftovers(browser, T);
    rmSync(STATE, { force: true });
  });

  test('turned on in Settings, an urgent note pushes the fixed text; a gone device is removed', async ({ browser }) => {
    test.setTimeout(240_000);
    const key = (await (await fetch('http://127.0.0.1:8001/openapi.json')).json()).paths['/push/key'];
    expect(key, 'the API has the push routes').toBeTruthy();

    const push = await fakePushService([201, 410]);
    const receiver = createECDH('prime256v1');
    receiver.generateKeys();
    const authSecret = randomBytes(16);
    const grown = await browser.newContext();
    await grown.grantPermissions(['notifications'], { origin: 'http://localhost:3000' });
    await fakePushManager(grown, push.url, b64u(receiver.getPublicKey()), b64u(authSecret));
    const page = await grown.newPage();
    try {
      await signInAs(page, null, T.caregiver);
      const me = (await api(page, 'GET', '/auth/me')).json;
      expect((await api(page, 'POST', '/auth/consent', { version: me.consent.current })).status).toBe(200);
      const serverKey = (await api(page, 'GET', '/push/key')).json;
      test.skip(!serverKey.enabled, 'push is off: VAPID keys are not in backend/.env');
      const child = await api(page, 'POST', '/children', { name: T.childName, age: 9, class_name: 'Test', language: 'en',
        username: T.childUsername, password: randomBytes(18).toString('base64url') });
      expect(child.status).toBe(201);
      const tasks = [];
      for (const title of ['Throwaway A', 'Throwaway B']) {
        const r = await api(page, 'POST', '/tasks', { child_id: child.json.id, title, estimated_minutes: 2,
          scheduled_at: new Date().toISOString(), steps: [{ description: 'One step', estimated_minutes: 2 }] });
        expect(r.status).toBe(201);
        tasks.push(r.json.id);
      }

      // Settings: alerts are off on this device until turned on.
      await page.goto('/settings');
      const card = page.locator('.gcard', { has: page.getByRole('heading', { name: L('alerts.title') }) });
      await expect(card.locator('[data-alerts="off"]')).toHaveText(L('alerts.isOff'));
      await card.getByRole('button', { name: L('alerts.turnOn') }).click();
      await expect(card.locator('[data-alerts="on"]')).toHaveText(L('alerts.isOn'));
      await expect(card.locator('.alerts-devices')).toHaveText(L('alerts.devices', { count: 1 }));
      const subscribedWith = await page.evaluate(() => Array.from(new Uint8Array(window.__e2eSubscribedWith)));
      expect(Buffer.from(subscribedWith).toString('base64url')).toBe(serverKey.public_key);
      await page.locator('.alerts-state, .alerts-line').first().scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SCREENSHOTS}alerts-on.png` });
      // Still on after a reload (this browser's subscription; the API has it).
      await page.reload();
      await expect(card.locator('[data-alerts="on"]')).toBeVisible({ timeout: 20_000 });

      // The child writes an urgent note.
      const kid = await (await browser.newContext()).newPage();
      await signInAs(kid, null, T.childUsername);
      const words = 'I want to die';
      const r1 = await api(kid, 'POST', `/tasks/${tasks[0]}/feedback`, { comment: words });
      expect([r1.status, r1.json.reply?.code]).toEqual([201, 'worry_urgent']);
      await expect.poll(() => push.got.length, { timeout: 20_000 }).toBe(1);
      const sent = push.got[0];
      expect(sent.path).toBe('/push/device-1');
      expect(sent.headers.authorization).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+,\s*k=[\w-]+$/);
      expect(sent.headers.authorization.split(/k=/)[1]).toBe(serverKey.public_key);
      expect(sent.headers.urgency).toBe('high');
      expect(sent.headers['content-encoding']).toBe('aes128gcm');
      const raw = sent.body.toString('latin1');
      expect(raw).not.toContain('die');
      const shown = JSON.parse(decryptPush(sent.body, receiver, authSecret));
      expect(shown).toEqual({ title: 'Focus Buddy', body: 'Please open the app. There is an important note.', lang: 'en',
        url: '/', tag: 'focus-buddy-urgent' });
      expect(JSON.stringify(shown)).not.toMatch(new RegExp(`${words}|Mira|${T.childUsername}`, 'i'));

      // The in-app banner is still there, as before.
      await page.goto('/');
      const banner = page.locator('.g-alert');
      await expect(banner).toBeVisible({ timeout: 20_000 });
      await expect(banner).toContainText(words);

      // A second urgent note: the push service says this device is gone (410), so it is removed.
      const r2 = await api(kid, 'POST', `/tasks/${tasks[1]}/feedback`, { comment: 'I want to hurt myself' });
      expect(r2.json.reply?.code).toBe('worry_urgent');
      await expect.poll(() => push.got.length, { timeout: 20_000 }).toBe(2);
      await expect.poll(async () => (await api(page, 'GET', '/push/subscriptions')).json.devices, { timeout: 20_000 }).toBe(0);
      await kid.context().close();

      // Turning it off again works (the browser still thinks it is subscribed; the API had removed it).
      await page.goto('/settings');
      await expect(card.locator('[data-alerts="on"]')).toBeVisible({ timeout: 20_000 }); // re-saved on open
      await card.getByRole('button', { name: L('alerts.turnOff') }).click();
      await expect(card.locator('[data-alerts="off"]')).toBeVisible();
      expect((await api(page, 'GET', '/push/subscriptions')).json.devices).toBe(0);

      // Hindi (आप), no Latin letters.
      // The caregiver's own language: the Settings card "Your language".
      await page.getByRole('group', { name: L('dash.myLang.title') }).locator('.g-lang[lang="hi"]').click();
      await expect(page.getByRole('heading', { name: text.hi['alerts.title'] })).toBeVisible({ timeout: 10_000 });
      await expect(page.locator('[data-alerts="off"]')).toHaveText(text.hi['alerts.isOff']);
      await page.locator('.alerts-state, .alerts-line').first().scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SCREENSHOTS}alerts-hi.png` });
      expect(await hindiProblems(page, 'caregiver', [T.childName])).toEqual([]); // the child's name is theirs
      await page.getByRole('group', { name: text.hi['dash.myLang.title'] }).locator('.g-lang[lang="en"]').click();
      await expect(card.getByRole('heading', { name: L('alerts.title') })).toBeVisible();
    } finally {
      push.close();
      await grown.close();
    }
  });

  test('an iPhone that has not added the app to the Home Screen is told to do that', async ({ browser }) => {
    test.setTimeout(120_000);
    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      isMobile: true, hasTouch: true,
    });
    const page = await phone.newPage();
    await signInAs(page, null, T.caregiver);
    await page.goto('/settings');
    const card = page.locator('.gcard', { has: page.getByRole('heading', { name: L('alerts.title') }) });
    await expect(card.locator('[data-alerts="ios-install"]')).toHaveText(L('alerts.iosInstall'));
    await expect(card.getByRole('button', { name: L('alerts.turnOn') })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOTS}alerts-iphone.png` });
    await phone.close();
  });
});
