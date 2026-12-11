// Language pickers show each language in its own script, in every app language.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkLanguageNames, checkSource, LANGUAGE_NAMES_FILE } from '../scripts/check-i18n.mjs';
import { LANGUAGE_NAMES } from '../src/i18n/languageNames.mjs';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('the names are fixed and in their own script', () => {
  assert.deepEqual({ ...LANGUAGE_NAMES }, { en: 'English', hi: 'हिन्दी' });
  assert.deepEqual(checkLanguageNames(LANGUAGE_NAMES), []);
  assert.equal(checkLanguageNames({ en: 'अंग्रेज़ी', hi: 'Hindi' }).length, 2);
});

test('the names are not translated in the locale files', () => {
  for (const locale of [en, hi]) {
    assert.ok(!('language.en' in locale) && !('language.hi' in locale));
  }
});

test('every language picker uses the constant', () => {
  for (const file of ['src/i18n/LanguageSwitch.js', 'src/components/grownups/GrownParts.js',
    'src/components/grownups/GrownDialogs.js', 'src/components/grownups/SettingsScreen.js']) {
    assert.match(read(file), /LANGUAGE_NAMES\[l\]/, file);
  }
});

test('the check allows only these names, and only in this file', () => {
  const names = Object.values(LANGUAGE_NAMES);
  const code = read(LANGUAGE_NAMES_FILE);
  assert.deepEqual(checkSource(code, LANGUAGE_NAMES_FILE, names), []);
  assert.equal(checkSource(code, 'src/app/other.js').length, 1);
  assert.equal(checkSource("const a = 'नमस्ते';", LANGUAGE_NAMES_FILE, names).length, 1);
});
