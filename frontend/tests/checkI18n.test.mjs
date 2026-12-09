// The language check itself: it must catch Hinglish, hardcoded text and
// Latin letters in Hindi, and must not flag code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkLocales, checkSource } from '../scripts/check-i18n.mjs';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

test('the real locale files pass', () => {
  assert.deepEqual(checkLocales(en, hi), []);
});

test('Latin letters in Hindi, Devanagari in English and missing keys fail', () => {
  const errors = checkLocales(
    { a: 'Hello {name}', b: 'नमस्ते', c: 'Only English' },
    { a: 'नमस्ते {name}', b: 'नमस्ते', d: 'Chalo! एक step करो!' },
  );
  assert.ok(errors.some((e) => e.includes('en.mjs "b" has Devanagari')));
  assert.ok(errors.some((e) => e.includes('hi.mjs "d" has Latin letters')));
  assert.ok(errors.some((e) => e.includes('hi.mjs is missing key "c"')));
  assert.ok(errors.some((e) => e.includes('en.mjs is missing key "d"')));
});

test('different {placeholders} between languages fail', () => {
  const errors = checkLocales({ a: '{n} steps' }, { a: '{count} कदम' });
  assert.ok(errors.some((e) => e.includes('different {placeholders}')));
});

const bad = {
  jsxText: 'const A = () => <p>Hello there</p>;',
  hinglishJsx: "const A = () => <p>{ok ? 'Chalo!' : 'Ruko'}</p>;",
  placeholder: 'const A = () => <input placeholder="e.g. Aarav" />;',
  html: 'const h = `<h2 id="x">Still there?</h2>`;',
  say: "say('Task saved');",
  textContent: "el.textContent = 'Saving…';",
  label: "const NAV = [{ l: 'Home' }];",
  sentence: "function f() { return 'Try again later.'; }",
  hindi: "const x = 'नमस्ते';",
};
for (const [name, code] of Object.entries(bad)) {
  test(`flags hardcoded text: ${name}`, () => {
    assert.ok(checkSource(code).length > 0, code);
  });
}

const fine = {
  keys: "const A = () => <p>{t('home.title')}</p>;",
  classes: 'const A = () => <div className="btn sm quiet" style={{ color: "red" }} />;',
  codes: "const s = { status: 'COMPLETED', reason: 'TOO_LONG' }; fetch('/tasks');",
  logs: "console.error('Could not save the task:', e.message); throw new Error('No token found');",
  symbols: 'const A = () => <span>✓ · {n}</span>;',
  style: 'const A = () => <style>{`.x { color: red; }`}</style>;',
  ignored: "say('Debug only'); // i18n-ignore",
};
for (const [name, code] of Object.entries(fine)) {
  test(`does not flag code: ${name}`, () => {
    assert.deepEqual(checkSource(code), []);
  });
}

test('innerHTML with only markup is fine; innerHTML with text is not', () => {
  assert.deepEqual(checkSource('el.innerHTML = `<span class="badge">${n}</span>`;'), []);
  assert.ok(checkSource('el.innerHTML = `<span>Child</span>`;').length > 0);
  assert.ok(checkSource("say(`<b>Saved</b>`);").length > 0);
});
