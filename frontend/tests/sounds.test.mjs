import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import {
  arrived, SOUNDS, SOUND_FOR, VOLUME, createPlayer, createSoundEngine, decide, focusSounds, pointsSound, soundForTap,
} from '../src/lib/sounds.js';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const publicFile = (src) => new URL(`../public${src}`, import.meta.url);

// ── The files ──
test('eight small mp3 sounds with their CC0 licences', () => {
  assert.deepEqual(Object.keys(SOUNDS), ['tap', 'step', 'taskDone', 'sparkle', 'pop', 'chime', 'ping', 'ding']);
  for (const src of Object.values(SOUNDS)) {
    const bytes = readFileSync(publicFile(src));
    const mp3 = bytes.subarray(0, 3).toString('latin1') === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
    assert.ok(mp3, `${src} is an mp3`);
    // 64 kbit/s mono: 1.5 s is about 12 KB; only the task-done jingle may be longer.
    assert.ok(statSync(publicFile(src)).size < (src.endsWith('task-done.mp3') ? 20_000 : 12_500), `${src} is short`);
  }
  for (const f of ['LICENSE-kenney-interface-sounds.txt', 'LICENSE-kenney-music-jingles.txt']) {
    assert.match(readFileSync(publicFile(`/sounds/${f}`), 'utf8'), /Creative Commons Zero, CC0/);
  }
  const credits = readFileSync(publicFile('/sounds/CREDITS.md'), 'utf8');
  for (const src of Object.values(SOUNDS)) assert.ok(credits.includes(src.split('/').pop()), `${src} credited`);
  assert.ok(VOLUME > 0 && VOLUME <= 0.8);
});

test('each moment has its sound', () => {
  assert.deepEqual(SOUND_FOR, {
    buttonTap: 'tap', stepDone: 'step', taskDone: 'taskDone', points: 'sparkle', wear: 'pop',
    breakStart: 'chime', breakEnd: 'chime', stillThere: 'ping',
    taskSaved: 'ding', settingSaved: 'pop', newNote: 'ping',
  });
});

// ── When a sound may play ──
const ready = { on: true, unlocked: true, focusRunning: false };

test('muted: nothing plays, taps included', () => {
  for (const name of Object.keys(SOUNDS)) {
    assert.equal(decide(name, { ...ready, on: false, fromTap: true }), 'no');
    assert.equal(decide(name, { ...ready, on: false }), 'no');
  }
});

test('before the first tap nothing plays (browser autoplay rules)', () => {
  for (const name of Object.keys(SOUNDS)) assert.equal(decide(name, { ...ready, unlocked: false, fromTap: true }), 'no');
});

test('focus timer running: only the child\'s own taps and the "Still there?" ping', () => {
  const focus = { ...ready, focusRunning: true };
  for (const name of ['tap', 'step', 'pop', 'chime']) assert.equal(decide(name, { ...focus, fromTap: true }), 'play', name);
  assert.equal(decide('ping', focus), 'play');
  for (const name of ['taskDone', 'sparkle', 'chime', 'tap']) assert.equal(decide(name, focus), 'no', name);
  assert.equal(decide('sparkle', { ...focus, later: true }), 'later');
});

test('timer not running: every sound plays', () => {
  for (const name of Object.keys(SOUNDS)) assert.equal(decide(name, ready), 'play', name);
  assert.equal(decide('nope', ready), 'no');
});

// ── Which sound a tap plays ──
function el(attrs = {}, { tag = 'div', parent = null, disabled = false } = {}) {
  const node = {
    tag, attrs, parent, disabled,
    getAttribute: (k) => attrs[k] ?? null,
    closest(sel) {
      for (let n = node; n; n = n.parent) {
        if (sel === '[data-sound]' && n.attrs['data-sound'] != null) return n;
        if (sel !== '[data-sound]' && (['button', 'a'].includes(n.tag) || n.attrs.role === 'button')) return n;
      }
      return null;
    },
  };
  return node;
}

test('a tap plays its button\'s data-sound, else the soft tap; disabled or plain text: nothing', () => {
  const step = el({ 'data-sound': 'step' }, { tag: 'button' });
  assert.equal(soundForTap(el({}, { tag: 'span', parent: step })), 'step');
  assert.equal(soundForTap(el({}, { tag: 'button' })), 'tap');
  assert.equal(soundForTap(el({ role: 'button' })), 'tap');
  assert.equal(soundForTap(el({}, { tag: 'button', disabled: true })), null);
  assert.equal(soundForTap(el({ 'data-sound': 'none' }, { tag: 'button' })), null); // the mute button
  assert.equal(soundForTap(el({}, { tag: 'p' })), null);
  assert.equal(soundForTap(null), null);
});

test('in the grown-up area every tap is the soft tap; silent buttons and plain text stay silent', () => {
  const grownUp = { grownUp: true };
  assert.equal(soundForTap(el({}, { tag: 'button' }), grownUp), 'tap');
  assert.equal(soundForTap(el({}, { tag: 'a' }), grownUp), 'tap');
  assert.equal(soundForTap(el({ 'data-sound': 'step' }, { tag: 'button' }), grownUp), 'tap'); // never the child's sounds
  assert.equal(soundForTap(el({ 'data-sound': 'none' }, { tag: 'button' }), grownUp), null);
  assert.equal(soundForTap(el({}, { tag: 'button', disabled: true }), grownUp), null);
  assert.equal(soundForTap(el({}, { tag: 'p' }), grownUp), null);
});

test('new notes: nothing on the first load, a ping only for an id not seen before', () => {
  assert.equal(arrived(null, [1, 2]), false); // the page's first load: no sound
  assert.equal(arrived(new Set(['1', '2']), [1, 2]), false);
  assert.equal(arrived(new Set(['1', '2']), [2]), false); // one went away: nothing new
  assert.equal(arrived(new Set(['1', '2']), [3, 1, 2]), true);
  assert.equal(arrived([1], ['1']), false); // ids compare as text
  assert.equal(arrived(new Set(), []), false);
});

test('the caregiver\'s sounds: on by default, saved per caregiver, nothing before the first tap', () => {
  // On but not yet tapped (page load): silent, the grown-up moments included.
  const played = [];
  const engine = createSoundEngine({ play: (n) => { played.push(n); return true; } });
  engine.setOn(true);
  for (const m of ['taskSaved', 'settingSaved', 'newNote']) assert.equal(engine.play(SOUND_FOR[m]), 'silent', m);
  engine.unlock();
  assert.equal(engine.play('tap', { fromTap: true }), 'played');
  for (const m of ['taskSaved', 'settingSaved', 'newNote']) assert.equal(engine.play(SOUND_FOR[m]), 'played', m);
  assert.deepEqual(played, ['tap', 'ding', 'pop', 'ping']);
  engine.setOn(false); // switched off: silent
  assert.equal(engine.play('ding'), 'silent');

  const provider = read('../src/components/sound/SoundProvider.js');
  assert.match(provider, /app\.role === 'caregiver' && app\.soundOn !== false/); // on by default
  assert.match(provider, /engine\.current\.setOn\(active \? on : grownOn\)/);
  assert.match(provider, /soundForTap\(e\.target, \{ grownUp: !active \}\)/);
  assert.match(provider, /play\(SOUND_FOR\[moment\]\)/);
  assert.match(read('../src/components/app/AppProvider.js'), /soundOn: me\?\.sound_on !== false/);
  const card = read('../src/components/grownups/SoundsCard.js');
  assert.match(card, /role="switch" aria-checked=\{on\}/);
  assert.match(card, /await updateMe\(app\.getToken, \{ sound_on: next \}\)/);
  assert.match(card, /app\.setSoundOn\(!next\)/); // a failed save puts it back
  assert.match(card, /if \(next\) confirmOn\(\)/); // switching on pops; the switch itself is data-sound="none"
  assert.match(card, /data-sound="none"/);
  assert.match(read('../src/components/grownups/SettingsScreen.js'), /<SoundsCard \/>/);
});

test('grown-up moments: ding when a task is saved, pop when a setting is saved, ping for new notes', () => {
  const form = read('../src/components/grownups/TaskForm.js');
  assert.equal((form.match(/sound\('taskSaved'\)/g) || []).length, 2); // edited and added
  const settings = read('../src/components/grownups/SettingsScreen.js');
  assert.ok((settings.match(/sound\('settingSaved'\)/g) || []).length >= 3, 'profile, PIN removed, my language');
  assert.match(read('../src/components/grownups/GrownDialogs.js'), /sound\('settingSaved'\);\s+await onSaved/); // a PIN saved
  assert.match(read('../src/components/grownups/OverviewScreen.js'), /sound\('settingSaved'\)/); // the child's language
  assert.equal((read('../src/components/grownups/AlertsCard.js').match(/sound\('settingSaved'\)/g) || []).length, 2);
  const data = read('../src/components/grownups/GrownData.js');
  assert.match(data, /document\.visibilityState === 'visible'\) loadNotes\(\)/); // polls only a visible page
  assert.match(data, /sound\('newNote'\)/);
  assert.match(data, /return arrived\(before, ids\)/);
});

test('the Sounds switch in both languages (आप for the caregiver), no Latin letters in Hindi', () => {
  assert.equal(en['grownSound.title'], 'Sounds');
  assert.equal(hi['grownSound.title'], 'आवाज़ें');
  for (const k of ['grownSound.title', 'grownSound.body', 'grownSound.switch', 'grownSound.on', 'grownSound.off', 'grownSound.failed']) {
    assert.ok(en[k] && hi[k], k);
    assert.doesNotMatch(hi[k], /[A-Za-z]/, k);
  }
  assert.match(hi['grownSound.body'], /आपके खाते/);
});

// ── The player: a file that fails is skipped silently ──
function fakeAudio({ fail = false, reject = false, throws = false } = {}) {
  const made = [];
  const make = (src) => {
    if (throws) throw new Error('no audio');
    const a = {
      src, plays: 0, listeners: {},
      addEventListener(type, fn) { this.listeners[type] = fn; },
      play() { this.plays += 1; return reject ? Promise.reject(new Error('blocked')) : Promise.resolve(); },
    };
    made.push(a);
    if (fail) queueMicrotask(() => a.listeners.error?.());
    return a;
  };
  return { make, made };
}

test('the player plays soft and reuses one element per sound', () => {
  const a = fakeAudio();
  const player = createPlayer(a.make);
  assert.equal(player.play('tap'), true);
  assert.equal(player.play('tap'), true);
  assert.equal(a.made.length, 1);
  assert.equal(a.made[0].src, '/sounds/tap.mp3');
  assert.equal(a.made[0].volume, VOLUME);
  assert.equal(a.made[0].plays, 2);
});

test('a file that fails to load is never tried again, silently', async () => {
  const a = fakeAudio({ fail: true });
  const player = createPlayer(a.make);
  player.play('chime');
  await Promise.resolve();
  assert.deepEqual(player.broken(), ['chime']);
  assert.equal(player.play('chime'), false);
  assert.equal(a.made[0].plays, 1);
});

test('a refused play() or no Audio at all: silent, no error', async () => {
  const refused = createPlayer(fakeAudio({ reject: true }).make);
  assert.doesNotThrow(() => refused.play('pop'));
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(refused.broken(), ['pop']);
  const none = createPlayer(fakeAudio({ throws: true }).make);
  assert.equal(none.play('ping'), false);
});

// ── The engine ──
function engineWithLog() {
  const played = [];
  const engine = createSoundEngine({ play: (name) => { played.push(name); return true; } });
  return { engine, played };
}

test('the engine: silent until the first tap, then sound on by default', () => {
  const { engine, played } = engineWithLog();
  assert.equal(engine.play('tap', { fromTap: true }), 'silent');
  engine.unlock();
  assert.equal(engine.play('tap', { fromTap: true }), 'played');
  assert.deepEqual(played, ['tap']);
});

test('the engine: mute stops everything and drops waiting sounds', () => {
  const { engine, played } = engineWithLog();
  engine.unlock();
  engine.setFocusRunning(true);
  assert.equal(engine.play('sparkle', { later: true }), 'later');
  engine.setOn(false);
  assert.equal(engine.play('ping'), 'silent');
  engine.setFocusRunning(false);
  assert.deepEqual(played, []);
  engine.setOn(true);
  assert.equal(engine.play('ping'), 'played');
});

test('the engine: a sparkle earned during focus waits until the timer stops', () => {
  const { engine, played } = engineWithLog();
  engine.unlock();
  engine.setFocusRunning(true);
  engine.play('sparkle', { later: true });
  engine.play('sparkle', { later: true }); // once is enough
  assert.equal(engine.play('taskDone'), 'silent');
  assert.equal(engine.play('step', { fromTap: true }), 'played');
  assert.equal(engine.play('ping'), 'played');
  engine.setFocusRunning(false);
  assert.deepEqual(played, ['step', 'ping', 'sparkle']);
});

// ── The moments Focus sounds by itself ──
const calm = { allDone: false, idleOpen: false, breakOver: false };

test('Focus: task done, "Still there?" and a break running out, each once', () => {
  assert.deepEqual(focusSounds(null, { ...calm, allDone: true }), []); // first look: an old state, no sound
  assert.deepEqual(focusSounds(calm, { ...calm, allDone: true }), ['taskDone']);
  assert.deepEqual(focusSounds(calm, { ...calm, idleOpen: true }), ['ping']);
  assert.deepEqual(focusSounds(calm, { ...calm, breakOver: true }), ['chime']);
  assert.deepEqual(focusSounds({ ...calm, idleOpen: true }, { ...calm, idleOpen: true }), []);
  assert.deepEqual(focusSounds({ ...calm, allDone: true }, calm), []);
});

test('points: a sparkle when they go up, not on the first load', () => {
  assert.equal(pointsSound(null, 120), null);
  assert.equal(pointsSound(120, 120), null);
  assert.equal(pointsSound(120, 100), null);
  assert.equal(pointsSound(120, 170), 'sparkle');
});

// ── Wiring ──
test('screens: step, break and wear buttons say their sound; the mute button on Today, Focus and Done', () => {
  assert.match(read('../src/components/focus/FocusSteps.js'), /data-sound=\{SOUND_FOR\.stepDone\}/);
  assert.match(read('../src/components/focus/CurrentStepCard.js'), /data-sound=\{SOUND_FOR\.stepDone\}/);
  const focus = read('../src/components/focus/FocusScreen.js');
  assert.match(focus, /data-sound=\{onBreak \? SOUND_FOR\.breakEnd : SOUND_FOR\.breakStart\}/);
  assert.match(focus, /setFocusRunning\(f\.running\)/);
  assert.match(focus, /focusSounds\(moment\.current, next\)/);
  assert.match(focus, /<SoundToggle \/>/);
  assert.match(read('../src/components/focus/FocusDialogs.js'), /data-sound=\{SOUND_FOR\.breakStart\}/);
  for (const f of ['../src/components/me/Closet.js', '../src/components/market/MarketScreen.js']) {
    assert.match(read(f), /data-sound=\{\w+\.on \? SOUND_FOR\.buttonTap : SOUND_FOR\.wear\}|data-sound=\{on \? SOUND_FOR\.buttonTap : SOUND_FOR\.wear\}/, f);
  }
  assert.equal(read('../src/components/today/TodayScreen.js').match(/<SoundToggle \/>/g).length, 2); // wide and narrow
  assert.match(read('../src/components/done/DoneScreen.js'), /<SoundToggle className="done-sound" \/>/);
  assert.match(read('../src/components/focus/useFocusSession.js'), /allDone, running,/);
});

test('the mute choice is saved per child on the API, on by default, and only for children', () => {
  const provider = read('../src/components/sound/SoundProvider.js');
  assert.match(provider, /app\.role === 'child'/);
  assert.match(provider, /app\.child\?\.sound_on !== false/);
  assert.match(provider, /await setSound\(app\.getToken, childId, next\)/);
  assert.match(provider, /setOn\(!next\)/); // a failed save puts it back and says so
  assert.match(provider, /addEventListener\('pointerdown', unlock, true\)/);
  assert.match(read('../src/lib/api.js'), /\/children\/\$\{childId\}\/sound`, \{ getToken, method: "PUT", body: \{ on \} \}/);
  assert.match(read('../src/app/(app)/layout.js'), /<AppProvider><SoundProvider>\{children\}<\/SoundProvider><\/AppProvider>/);
  const toggle = read('../src/components/sound/SoundToggle.js');
  assert.match(toggle, /data-sound="none"/);
  assert.match(toggle, /t\('sound\.turnOff'\) : t\('sound\.turnOn'\)/);
  assert.ok(existsSync(new URL('../src/components/sound/SoundToggle.js', import.meta.url)));
});

test('mute labels in both languages (तुम for the child)', () => {
  assert.equal(en['sound.turnOff'], 'Turn sound off');
  assert.equal(en['sound.turnOn'], 'Turn sound on');
  assert.equal(hi['sound.turnOff'], 'आवाज़ बंद करो');
  assert.equal(hi['sound.turnOn'], 'आवाज़ चालू करो');
  assert.match(hi['sound.failed'], /करो।$/);
  for (const k of ['sound.turnOff', 'sound.turnOn', 'sound.failed']) assert.doesNotMatch(hi[k], /[A-Za-z]/);
});
