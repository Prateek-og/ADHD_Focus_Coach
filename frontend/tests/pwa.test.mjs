import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import manifest from '../src/app/manifest.js';
import { offlinePage } from '../scripts/make-offline-page.mjs';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

const pngSize = (path) => {
  const b = readFileSync(new URL(`../public${path}`, import.meta.url));
  assert.equal(b.subarray(1, 4).toString(), 'PNG', path);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

test('the manifest makes the app installable: name, standalone, start page, theme and icons', () => {
  const m = manifest();
  assert.equal(m.name, 'Buddus');
  assert.equal(m.short_name, 'Buddus');
  assert.equal(m.display, 'standalone');
  assert.equal(m.start_url, '/');
  assert.equal(m.scope, '/');
  assert.match(m.theme_color, /^#[0-9A-F]{6}$/i);
  assert.match(m.background_color, /^#[0-9A-F]{6}$/i);
  const sizes = Object.fromEntries(m.icons.map((i) => [`${i.sizes} ${i.purpose}`, i.src]));
  assert.ok(sizes['192x192 any'] && sizes['512x512 any'] && sizes['512x512 maskable'], JSON.stringify(sizes));
  for (const icon of m.icons) {
    assert.deepEqual(pngSize(icon.src), icon.sizes.split('x').map(Number), icon.src);
  }
  assert.deepEqual(pngSize('/icons/apple-touch-icon.png'), [180, 180]);
});

test('the service worker caches only the offline page, never API responses', () => {
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /if \(req\.method !== 'GET'\) return;/);
  assert.match(sw, /if \(req\.mode !== 'navigate'\) return; \/\/ the browser handles everything else/);
  assert.match(sw, /OFFLINE\.includes\(url\.pathname\)/);
  assert.match(sw, /fetch\(req\)\.catch\(\(\) => caches\.match\('\/offline\.html'/);
  assert.doesNotMatch(sw, /\.put\(/);
  assert.equal(sw.match(/const OFFLINE = \[[^\]]*\]/)[0], "const OFFLINE = ['/offline.html', '/icons/icon-192.png']");
});

test('the offline page says it in English and Hindi, from the locale files', () => {
  const html = offlinePage();
  for (const k of ['offline.title', 'offline.body', 'offline.retry']) {
    assert.ok(html.includes(en[k]), `en ${k}`);
    assert.ok(html.includes(hi[k]), `hi ${k}`);
    assert.doesNotMatch(hi[k], /[A-Za-z]/, k);
  }
  assert.match(en['offline.title'], /offline/i);
  assert.match(html, /localStorage\.getItem\('focus-buddy-language'\)/);
  assert.ok(existsSync(new URL('../scripts/make-offline-page.mjs', import.meta.url)));
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.match(pkg.scripts.predev, /make-offline-page/);
  assert.match(pkg.scripts.prebuild, /make-offline-page/);
});

test('the service worker is registered for the whole app, and iPhone gets its Home Screen tags', () => {
  const layout = readFileSync(new URL('../src/app/layout.js', import.meta.url), 'utf8');
  assert.match(layout, /<ServiceWorker \/>/);
  assert.match(layout, /appleWebApp:/);
  assert.match(layout, /themeColor/);
  const reg = readFileSync(new URL('../src/components/app/ServiceWorker.js', import.meta.url), 'utf8');
  assert.match(reg, /register\('\/sw\.js', \{ scope: '\/', updateViaCache: 'none' \}\)/);
});

test('the app is called Buddus (बडस); the puppy stays Buddy (बडी)', () => {
  assert.equal(en['app.name'], 'Buddus');
  assert.equal(hi['app.name'], 'बडस');
  assert.equal(en['app.metaTitle'], 'Buddus');
  assert.equal(hi['app.metaTitle'], 'बडस');
  assert.equal(en['character.buddy'], 'Buddy');
  assert.equal(hi['character.buddy'], 'बडी');
  const all = [...Object.values(en), ...Object.values(hi)].join('\n');
  assert.doesNotMatch(all, /Focus Buddy|फ़ोकस बडी|फोकस बडी/);
  assert.match(offlinePage(), /Buddus/); // the offline page has both languages
  assert.match(offlinePage(), /बडस/);
});
