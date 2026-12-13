// The one Buddy component: the four Rive characters (Phase 5a).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import {
  CUES, MOOD, RIVE_MOODS, TALK_MS, characterShowing, cornerPoint, cueAllowed, moodNumber, riveValues,
} from '../src/lib/buddyMoods.js';
import { CHARACTERS } from '../src/lib/collectibles.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const file = (p) => readFileSync(new URL(p, import.meta.url));

function walk(dir) {
  return readdirSync(new URL(dir, import.meta.url), { withFileTypes: true }).flatMap((d) => (
    d.isDirectory() ? walk(`${dir}${d.name}/`) : d.name.endsWith('.js') ? [`${dir}${d.name}`] : []));
}

test('moods are the Rive numbers 0 to 7; anything else is idle', () => {
  assert.deepEqual(RIVE_MOODS, ['idle', 'encouraging', 'happy', 'celebrate', 'thinking', 'supportive', 'calm', 'wave']);
  assert.equal(MOOD.idle, 0);
  assert.equal(MOOD.wave, 7);
  for (const n of [0, 1, 2, 3, 4, 5, 6, 7]) assert.equal(moodNumber(n), n);
  for (const bad of [8, -1, 2.5, '3', null, undefined, 'wave']) assert.equal(moodNumber(bad), 0);
});

test('the file is told the mood, talking and each accessory', () => {
  assert.deepEqual(riveValues({ mood: 3, talking: true, accessories: ['cap', 'glasses', 'scarf'] }),
    { mood: 3, isTalking: true, hasCap: true, hasGlasses: true, hasScarf: true, hasBow: false });
  assert.deepEqual(riveValues({ mood: 9, accessories: ['bow'] }),
    { mood: 0, isTalking: false, hasCap: false, hasGlasses: false, hasScarf: false, hasBow: true });
});

test('reduced motion: mood 0, never talking, no cues; accessories still show', () => {
  assert.deepEqual(riveValues({ mood: 3, talking: true, accessories: ['cap'], reduced: true }),
    { mood: 0, isTalking: false, hasCap: true, hasGlasses: false, hasScarf: false, hasBow: false });
  assert.deepEqual(CUES, ['celebrate', 'wave']);
  assert.equal(cueAllowed('celebrate', false), true);
  assert.equal(cueAllowed('wave', true), false);
  assert.equal(cueAllowed('dance', false), false);
  assert.equal(TALK_MS, 1500);
});

test('the character counts as on screen once a point inside the artboard is transparent', () => {
  // A square canvas: the 240 x 280 artboard is centred with Fit Contain.
  assert.deepEqual(cornerPoint(280, 280), { x: 23, y: 3 });
  assert.deepEqual(cornerPoint(480, 560), { x: 6, y: 6 });
  assert.equal(characterShowing([0, 0, 0, 255]), false); // the kit files' black splash
  assert.equal(characterShowing([0, 0, 0, 0]), true);
  assert.equal(characterShowing(null), false);
});

test('Buddy loads the contract: artboard, one state machine, bound view model, Fit Contain, no CDN', () => {
  const src = read('../src/components/buddy/Buddy.js');
  assert.match(src, /artboard: 'Buddy'/);
  assert.match(src, /stateMachine: 'BuddySM'/); // one state machine: no "No stateMachine was specified" warning
  assert.doesNotMatch(src, /stateMachines:/);
  assert.match(src, /autoBind: true/);
  assert.match(src, /Fit\.Contain/);
  assert.match(src, /setWasmUrl\('\/rive\/rive\.wasm'\)/);
  assert.match(src, /enableRiveAssetCDN: false/);
  assert.match(src, /visibilitychange/);
  assert.match(src, /document\.hidden\) rive\.pause\(\)/);
  assert.match(src, /onLoadError/);
  assert.match(src, /src=\{c\.still\}/);
  assert.match(src, /aria-hidden/);
});

test('the four .riv files and their still pictures are in public/avatars', () => {
  for (const c of CHARACTERS) {
    const riv = file(`../public${c.file}`);
    assert.equal(riv.subarray(0, 4).toString('latin1'), 'RIVE', c.file);
    const png = file(`../public${c.still}`);
    assert.equal(png.subarray(1, 4).toString('latin1'), 'PNG', c.still);
    // IHDR: 480 x 560 (2x the artboard), colour type 6 (with transparency).
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [480, 560, 6], c.still);
  }
});

test('the old drawn Buddy and the old companions are gone', () => {
  assert.equal(existsSync(new URL('../src/components/buddy/BuddySvg.js', import.meta.url)), false);
  assert.equal(existsSync(new URL('../src/components/buddy/RiveCharacter.js', import.meta.url)), false);
  for (const old of ['ducky', 'robo', 'snek', 'sobo']) {
    assert.equal(existsSync(new URL(`../public/rive/${old}.riv`, import.meta.url)), false, old);
  }
  for (const path of walk('../src/')) {
    const src = read(path);
    assert.doesNotMatch(src, /svgMoodFor|BuddySvg|RiveCharacter|ducky|snek|sobo/i, path);
    assert.doesNotMatch(src, /<Buddy[^>]*\bmood="/, `${path}: moods are numbers now`);
  }
});

test('the Rive runtime is served by the app, copied from node_modules before dev and build', () => {
  const pkg = JSON.parse(read('../package.json'));
  assert.match(pkg.scripts.predev, /^node scripts\/copy-rive-wasm\.mjs( &&|$)/);
  assert.match(pkg.scripts.prebuild, /^node scripts\/copy-rive-wasm\.mjs( &&|$)/);
  assert.match(read('../.gitignore'), /^\/public\/rive\/$/m);
  assert.match(read('../scripts/copy-rive-wasm.mjs'), /@rive-app\/canvas/);
});

test('logos and pickers use the still picture; the lock screen Buddy waves', () => {
  for (const path of ['../src/components/app/ChildShell.js', '../src/components/grownups/GrownShell.js',
    '../src/components/me/BuddyPicker.js', '../src/components/market/MarketScreen.js']) {
    assert.match(read(path), /<Buddy [^>]*\bstill\b/, path);
  }
  assert.match(read('../src/components/lock/LockScreen.js'), /<Buddy mood=\{MOOD\.wave\}/);
});

test('Today waves when it opens; Done and the last step celebrate; speech bubbles make Buddy talk', () => {
  const today = read('../src/components/today/TodayScreen.js');
  assert.match(today, /saying=\{words\} cue="wave"/);
  const done = read('../src/components/done/DoneScreen.js');
  assert.match(done, /cue="celebrate"/);
  assert.match(done, /saying=\{lineText\(t, r\)\}/);
  const focus = read('../src/components/focus/FocusScreen.js');
  assert.match(focus, /const cue = f\.allDone \? 'celebrate' : null;/);
  assert.match(focus, /saying=\{said\} cue=\{cue\}/);
});
