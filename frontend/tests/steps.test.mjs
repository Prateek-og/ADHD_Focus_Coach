// Item 5: the UI only credits Buddy/AI for steps that really came from the AI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stepsIntro as intro, stepsChip as chip } from '../src/lib/steps.js';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

const tr = (locale) => (key, vars = {}) => locale[key].replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
const stepsIntro = (...a) => intro(tr(en), ...a);
const stepsChip = (...a) => chip(tr(en), ...a);

test('only AI-made steps are credited to Buddy', () => {
  assert.equal(stepsIntro('ai', 4), 'Buddy split this into 4 small steps.');
  for (const src of ['fallback', 'manual', null, undefined]) {
    assert.doesNotMatch(stepsIntro(src, 3), /Buddy|AI/);
  }
  assert.match(stepsIntro('ai', 0), /doesn't have steps yet/);
});

test('caregiver list says when steps are generic or missing', () => {
  assert.equal(stepsChip('ai', 3), '3 AI steps');
  assert.match(stepsChip('fallback', 3), /generic/);
  assert.equal(stepsChip('manual', 2), '2 steps');
  assert.equal(stepsChip(null, 0), 'No steps yet');
});

test('no screen hard-codes fake steps or an unconditional "Buddy split" claim', () => {
  for (const f of ['grownups/TaskForm.js', 'grownups/TasksScreen.js', 'focus/useFocusSession.js', 'today/NowCard.js']) {
    const src = fs.readFileSync(new URL(`../src/components/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /Get everything you need|manualSteps|'Get started'|Buddy split this into/, f);
  }
});

test('step wording exists in Hindi, without Latin letters', () => {
  assert.equal(intro(tr(hi), 'ai', 4), 'बडी ने इसे 4 छोटे कदमों में बाँटा है।');
  assert.doesNotMatch(chip(tr(hi), 'fallback', 3), /[A-Za-z]/);
});
