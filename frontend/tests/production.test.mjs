// Phase 6, item 4: development-only pages and test hooks stay out of production builds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER } from 'next/constants.js';
import nextConfig, { DEV_ONLY_EXTENSION } from '../next.config.mjs';
import { timerSpeed } from '../src/lib/focusTimer.js';
import { isDev } from '../src/lib/devErrors.js';

const SRC = fileURLToPath(new URL('../src', import.meta.url));
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name)]));
const rel = (p) => p.slice(SRC.length + 1).replace(/\\/g, '/');

test('only `next dev` knows the dev-only page extension', () => {
  assert.ok(nextConfig(PHASE_DEVELOPMENT_SERVER).pageExtensions.includes(DEV_ONLY_EXTENSION));
  for (const phase of [PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER]) {
    assert.deepEqual(nextConfig(phase).pageExtensions, ['js', 'jsx'], phase);
  }
});

test('no "X-Powered-By" header', () => {
  assert.equal(nextConfig(PHASE_PRODUCTION_SERVER).poweredByHeader, false);
});

test('every page under src/app/dev is a dev-only page', () => {
  const dev = files(join(SRC, 'app', 'dev')).map(rel);
  assert.ok(dev.length > 0);
  for (const f of dev) assert.match(f, /\.dev\.js$/, f);
});

test('test hooks (window.buddyTest) live only in dev-only pages', () => {
  for (const f of files(SRC).filter((p) => /\.(m?js|jsx)$/.test(p))) {
    if (/buddyTest/.test(readFileSync(f, 'utf8'))) assert.match(rel(f), /\.dev\.js$/, rel(f));
  }
});

test('the demo timer and development error details are off in production', () => {
  assert.equal(timerSpeed('1', 'production'), 1);
  assert.equal(isDev('production'), false);
});
