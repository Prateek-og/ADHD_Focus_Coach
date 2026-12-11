// Phase 3 is rebuilt one screen at a time. Until a screen is rebuilt, its tab
// opens the old, working screen, and the child can always get back to the
// caregiver with the PIN. Remove this file with src/legacy.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const exists = (p) => fs.existsSync(new URL(p, import.meta.url));
const shell = read('../src/components/app/ChildShell.js');
const link = read('../src/components/app/AppLink.js');
const legacy = read('../src/legacy/LegacyDashboard.js');

const built = (route) => exists(`../src/app/(app)${route}/page.js`);

test('every child tab and the grown-ups link go to a page that exists', () => {
  const hrefs = [...shell.matchAll(/href: '([^']+)'/g)].map((m) => m[1]).concat(['/lock']);
  assert.ok(shell.includes('href="/lock"'), 'the shell links to /lock');
  for (const href of hrefs) {
    if (href === '/' || built(href)) continue;
    assert.match(link, new RegExp(`'${href}': '/classic`), `${href} is not built yet and has no interim screen`);
  }
});

test('until Lock is built, "For grown-ups" opens the PIN dialog', () => {
  if (built('/lock')) return;
  assert.match(link, /'\/lock': '\/classic\?switch=1'/);
  assert.match(legacy, /link\.get\('switch'\) === '1' && kid\(\)\) switchToCaregiver\(\)/);
});

test('the old styles never leak into new screens', () => {
  // Only old pages import them, and they are left with a full page load.
  assert.doesNotMatch(read('../src/app/globals.css'), /@import/);
  assert.match(legacy, /^import '\.\/legacy\.css';$/m);
  assert.doesNotMatch(read('../src/app/(app)/page.js'), /legacy/i);
  assert.match(read('../src/app/(app)/classic/page.js'), /dynamic\(\(\) => import\('@\/legacy\/LegacyDashboard'\)/);
  assert.match(legacy, /const leaveTo = \(url\) => window\.location\.replace\(url\)/);
  assert.doesNotMatch(legacy, /router\.replace\('\/login'\)/);
  assert.doesNotMatch(read('../src/app/login/page.js'), /router\.push\("\/"\)/);
});
