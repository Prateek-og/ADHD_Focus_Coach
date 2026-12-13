/**
 * Web push for urgent-note alerts (Phase 6): what this device can do, and turning alerts on
 * or off here. The service worker (public/sw.js) shows the push; the text comes from the API.
 */

/**
 * 'ok' | 'ios-install' (iPhone/iPad Safari: only an app added to the Home Screen gets push)
 * | 'denied' (blocked in the browser's settings) | 'unsupported'.
 */
export function pushSupport(env = globalThis) {
  const nav = env.navigator;
  if (!nav) return 'unsupported';
  const ua = nav.userAgent || '';
  const ios = /iPhone|iPad|iPod/.test(ua) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  const standalone = nav.standalone === true || Boolean(env.matchMedia?.('(display-mode: standalone)')?.matches);
  if (ios && !standalone) return 'ios-install';
  if (!('serviceWorker' in nav) || !env.PushManager || !env.Notification) return 'unsupported';
  if (env.Notification.permission === 'denied') return 'denied';
  return 'ok';
}

/** The VAPID public key (base64url) as the bytes PushManager.subscribe wants. */
export function keyBytes(base64url) {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** What the API stores of a subscription: the push service's address and the browser's keys. */
export function subscriptionBody(sub) {
  const json = typeof sub.toJSON === 'function' ? sub.toJSON() : sub;
  return { endpoint: json.endpoint, keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth } };
}

/** This device's subscription, or null. */
export async function currentSubscription(nav = navigator) {
  if (!('serviceWorker' in nav)) return null;
  const reg = await nav.serviceWorker.getRegistration('/');
  return reg ? reg.pushManager.getSubscription() : null;
}

/**
 * Asks for permission (from a tap), subscribes with the server's key and saves it on the API.
 * Returns 'on' | 'denied' | 'off' (the server has no push) | throws on other failures.
 */
export async function turnOn({ getKey, save, nav = navigator, NotificationApi = globalThis.Notification }) {
  const { enabled, public_key: publicKey } = await getKey();
  if (!enabled || !publicKey) return 'off';
  const permission = await NotificationApi.requestPermission();
  if (permission !== 'granted') return 'denied';
  const reg = await nav.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    // Subscribed with another key (keys changed on the server): start again.
    const old = sub.options?.applicationServerKey;
    const same = old && new Uint8Array(old).join() === keyBytes(publicKey).join();
    if (!same) { await sub.unsubscribe(); sub = null; }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
  await save(subscriptionBody(sub));
  return 'on';
}

/** Removes this device on the API, then in the browser. */
export async function turnOff({ remove, nav = navigator }) {
  const sub = await currentSubscription(nav);
  if (!sub) return;
  await remove(sub.endpoint);
  await sub.unsubscribe();
}
