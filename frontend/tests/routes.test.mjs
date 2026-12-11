// Every link in the two frames opens a page that exists, the old dashboard is
// gone, and the child can always reach the caregiver's PIN screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const page = (route) => fs.existsSync(new URL(`../src/app/(app)${route === '/' ? '' : route}/page.js`, import.meta.url));

test('every child tab, the grown-ups link and every caregiver section has a page', () => {
  const child = read('../src/components/app/ChildShell.js');
  const grown = read('../src/components/grownups/GrownShell.js');
  const hrefs = [...`${child}\n${grown}`.matchAll(/href: '([^']+)'/g)].map((m) => m[1]);
  assert.ok(hrefs.length >= 7);
  for (const href of hrefs) assert.ok(page(href), href);
  assert.match(child, /<Link href="\/lock" className="cnav-grown">/);
  assert.match(read('../src/components/me/MeScreen.js'), /<Link href="\/lock"/);
  assert.ok(page('/lock'));
});

test('the old dashboard and its styles are gone', () => {
  assert.ok(!fs.existsSync(new URL('../src/legacy', import.meta.url)));
  assert.ok(!page('/classic'));
  assert.doesNotMatch(read('../src/app/globals.css'), /@import/);
  assert.doesNotMatch(read('../src/app/login/page.js'), /legacy|<style/);
});
