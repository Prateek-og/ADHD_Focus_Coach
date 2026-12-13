import test from 'node:test';
import assert from 'node:assert/strict';
import { keyBytes, pushSupport, subscriptionBody, turnOff, turnOn } from '../src/lib/push.js';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36';

function env({ ua = ANDROID, standalone = false, displayStandalone = false, sw = true, push = true, permission = 'default', platform = 'Linux', touch = 5 } = {}) {
  const navigator = { userAgent: ua, platform, maxTouchPoints: touch, ...(standalone ? { standalone: true } : {}) };
  if (sw) navigator.serviceWorker = {};
  return {
    navigator,
    matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' && displayStandalone }),
    PushManager: push ? function PushManager() {} : undefined,
    Notification: push ? { permission } : undefined,
  };
}

test('what a device can do', () => {
  assert.equal(pushSupport(env()), 'ok');
  assert.equal(pushSupport(env({ permission: 'denied' })), 'denied');
  assert.equal(pushSupport(env({ push: false })), 'unsupported');
  assert.equal(pushSupport(env({ sw: false })), 'unsupported');
  assert.equal(pushSupport({}), 'unsupported');
});

test('an iPhone or iPad gets push only from the Home Screen app', () => {
  assert.equal(pushSupport(env({ ua: IPHONE, push: false })), 'ios-install');
  assert.equal(pushSupport(env({ ua: IPHONE })), 'ios-install');
  assert.equal(pushSupport(env({ ua: IPHONE, standalone: true })), 'ok');
  assert.equal(pushSupport(env({ ua: IPHONE, displayStandalone: true })), 'ok');
  // iPadOS Safari says it is a Mac; the touch points give it away.
  const ipad = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
  assert.equal(pushSupport(env({ ua: ipad, platform: 'MacIntel', touch: 5 })), 'ios-install');
  assert.equal(pushSupport(env({ ua: ipad, platform: 'MacIntel', touch: 0 })), 'ok');
});

test('the server key becomes the bytes PushManager wants', () => {
  const bytes = Uint8Array.from({ length: 65 }, (_, i) => (i * 37) % 256);
  const b64u = Buffer.from(bytes).toString('base64url');
  assert.deepEqual(Array.from(keyBytes(b64u)), Array.from(bytes));
});

test('only the address and the keys are sent to the API', () => {
  const sub = { toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/x', expirationTime: null, keys: { p256dh: 'P', auth: 'A' } }) };
  assert.deepEqual(subscriptionBody(sub), { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'P', auth: 'A' } });
});

function fakeNav(existing = null) {
  const calls = [];
  const pushManager = {
    getSubscription: async () => existing,
    subscribe: async (opts) => { calls.push(['subscribe', opts]); return { endpoint: 'https://fcm.googleapis.com/new', toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/new', keys: { p256dh: 'P', auth: 'A' } }) }; },
  };
  return { calls, nav: { serviceWorker: { ready: Promise.resolve({ pushManager }), getRegistration: async () => ({ pushManager }) } } };
}
const KEY = Buffer.from(Uint8Array.from({ length: 65 }, (_, i) => i)).toString('base64url');

test('turning on: permission first, then subscribe with the server key, then save', async () => {
  const { calls, nav } = fakeNav();
  const saved = [];
  const r = await turnOn({ getKey: async () => ({ enabled: true, public_key: KEY }), save: async (b) => saved.push(b),
    nav, NotificationApi: { requestPermission: async () => 'granted' } });
  assert.equal(r, 'on');
  assert.equal(calls[0][1].userVisibleOnly, true);
  assert.deepEqual(Array.from(calls[0][1].applicationServerKey), Array.from(keyBytes(KEY)));
  assert.deepEqual(saved, [{ endpoint: 'https://fcm.googleapis.com/new', keys: { p256dh: 'P', auth: 'A' } }]);
});

test('turning on: refused permission, a server without push, and a subscription made with an old key', async () => {
  const { nav } = fakeNav();
  const no = await turnOn({ getKey: async () => ({ enabled: true, public_key: KEY }), save: async () => assert.fail('saved'),
    nav, NotificationApi: { requestPermission: async () => 'denied' } });
  assert.equal(no, 'denied');
  const off = await turnOn({ getKey: async () => ({ enabled: false, public_key: null }), save: async () => assert.fail('saved'),
    nav, NotificationApi: { requestPermission: async () => assert.fail('asked') } });
  assert.equal(off, 'off');
  let unsubscribed = false;
  const old = { options: { applicationServerKey: new Uint8Array(65).buffer }, unsubscribe: async () => { unsubscribed = true; } };
  const again = fakeNav(old);
  await turnOn({ getKey: async () => ({ enabled: true, public_key: KEY }), save: async () => {}, nav: again.nav,
    NotificationApi: { requestPermission: async () => 'granted' } });
  assert.equal(unsubscribed, true);
  assert.equal(again.calls.length, 1);
});

test('turning off removes it on the API, then in the browser', async () => {
  const order = [];
  const sub = { endpoint: 'https://fcm.googleapis.com/x', unsubscribe: async () => order.push('browser') };
  const { nav } = fakeNav(sub);
  await turnOff({ remove: async (endpoint) => order.push(`api ${endpoint}`), nav });
  assert.deepEqual(order, ['api https://fcm.googleapis.com/x', 'browser']);
});

test('the alerts card has every line in both languages; Hindi uses आप', () => {
  const keys = ['title', 'body', 'isOn', 'isOff', 'turnOn', 'turningOn', 'turnOff', 'devices', 'iosInstall', 'unsupported',
    'blocked', 'serverOff', 'notAllowed', 'onFailed', 'offFailed'].map((k) => `alerts.${k}`);
  for (const k of keys) {
    assert.ok(en[k], `en ${k}`);
    assert.ok(hi[k], `hi ${k}`);
    assert.doesNotMatch(hi[k].replace(/\{\w+\}/g, ''), /[A-Za-z]/, k);
    assert.doesNotMatch(hi[k], /(^|\s)(तुम|तुम्हारा|तुम्हारे|तुम्हें)(\s|$)/, k);
  }
  assert.match(en['alerts.iosInstall'], /Home Screen/);
  assert.match(en['alerts.body'], /never/);
});
