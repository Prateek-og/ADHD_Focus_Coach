// Every text key in the locale files is used somewhere in the app, so old
// screens don't leave unreviewed text behind. A key counts as used when its
// name appears as a string, or when the code builds it from a prefix such as
// t(`grown.felt.${tone}`) or 'notify.' + code.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import en from '../src/i18n/locales/en.mjs';

const SRC = fileURLToPath(new URL('../src', import.meta.url));
// Pages made at build time from the locale files (public/offline.html).
const BUILT = ['../scripts/make-offline-page.mjs'].map((p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8'));

function sources(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) return f.name === 'locales' ? [] : sources(p);
    return /\.(m?js|jsx)$/.test(f.name) ? [fs.readFileSync(p, 'utf8')] : [];
  });
}

test('every locale key is used by the app', () => {
  const code = [...sources(SRC), ...BUILT].join('\n');
  const prefixes = [
    ...[...code.matchAll(/[`'"]([a-zA-Z0-9_.]+\.)\$\{/g)].map((m) => m[1]),
    ...[...code.matchAll(/[`'"]([a-zA-Z0-9_.]+\.)[`'"]\s*\+/g)].map((m) => m[1]),
  ];
  const used = (k) => [`'${k}'`, `"${k}"`, `\`${k}\``].some((q) => code.includes(q)) || prefixes.some((p) => k.startsWith(p));
  const unused = Object.keys(en).filter((k) => !used(k));
  assert.deepEqual(unused, [], `unused keys: ${unused.join(', ')}`);
});

test('form labels in the Grown-up area have no emoji', () => {
  for (const k of ['dash.ob.childName', 'dash.ob.class', 'dash.ob.language']) {
    assert.doesNotMatch(en[k], /\p{Extended_Pictographic}/u, k);
  }
});
