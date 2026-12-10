#!/usr/bin/env node
/**
 * Language check (npm run check:i18n). Fails when:
 *  1. en.mjs and hi.mjs don't have exactly the same keys and {placeholders};
 *  2. a Hindi text contains Latin letters (A-Z, a-z), outside {placeholders};
 *  3. an English text contains Devanagari;
 *  4. a component or lib file contains user-facing text of its own, i.e.
 *     - text between JSX tags, or text attributes (placeholder, title, alt,
 *       aria-label, label) with letters,
 *     - a string shown as JSX content ({cond ? 'Yes' : 'No'}),
 *     - text in HTML template strings (`<h2>Hello</h2>`, title="Hello"),
 *     - a string passed to say/fail/setError/alert/confirm/…, assigned to
 *       textContent/innerText/innerHTML/placeholder/title, or set with
 *       setAttribute('title' | 'aria-label' | 'placeholder', …),
 *     - a string in a property named label, l, q, msg, message, text, hint,
 *       placeholder, title, name or description,
 *     - any other string that reads like a sentence ("Saved for later", "Try
 *       again later.") outside console.*() and Error messages,
 *     - any Devanagari text at all (Hindi belongs in hi.mjs only).
 * The one exception is LANGUAGE_NAMES in src/i18n/languageNames.mjs: each
 * language's name in its own script, checked by checkLanguageNames().
 * Add `// i18n-ignore` on a line to allow a deliberate exception.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from '@babel/parser';

const LATIN = /[A-Za-z]/;
const DEVANAGARI = /[ऀ-ॿ]/;
const LETTER = /\p{L}/u;
const PLACEHOLDER = /\{(\w+)\}/g;

const TEXT_ATTRS = new Set(['placeholder', 'title', 'alt', 'aria-label', 'label']);
const UI_CALLS = new Set(['say', 'fail', 'setError', 'setMessage', 'setStatus', 'setNotice', 'alert', 'confirm', 'prompt']);
const UI_PROPS = new Set(['textContent', 'innerText', 'innerHTML', 'placeholder', 'title', 'ariaLabel']);
const TEXT_KEYS = new Set(['label', 'l', 'q', 'msg', 'message', 'text', 'hint', 'placeholder', 'title', 'name', 'description']);

// Files skipped while they are being converted. Keep this empty: every
// component must pass. (page.js was here until it was converted.)
export const TEMPORARY_EXCEPTIONS = [];

const placeholders = (s) => [...s.matchAll(PLACEHOLDER)].map((m) => m[1]).sort().join(',');
const withoutPlaceholders = (s) => s.replace(PLACEHOLDER, '');

export function checkLocales(en, hi) {
  const errors = [];
  for (const key of Object.keys(en)) if (!(key in hi)) errors.push(`hi.mjs is missing key "${key}"`);
  for (const key of Object.keys(hi)) if (!(key in en)) errors.push(`en.mjs is missing key "${key}"`);
  for (const [key, value] of Object.entries(hi)) {
    if (typeof value !== 'string') { errors.push(`hi.mjs "${key}" is not a string`); continue; }
    if (LATIN.test(withoutPlaceholders(value))) errors.push(`hi.mjs "${key}" has Latin letters: ${JSON.stringify(value)}`);
    if (key in en && placeholders(value) !== placeholders(en[key])) {
      errors.push(`"${key}" has different {placeholders} in en.mjs and hi.mjs`);
    }
  }
  for (const [key, value] of Object.entries(en)) {
    if (typeof value !== 'string') { errors.push(`en.mjs "${key}" is not a string`); continue; }
    if (DEVANAGARI.test(value)) errors.push(`en.mjs "${key}" has Devanagari: ${JSON.stringify(value)}`);
  }
  return errors;
}

/** Language names are shown in their own script, whatever the app language. */
export const LANGUAGE_NAMES_FILE = 'src/i18n/languageNames.mjs';
export function checkLanguageNames(names) {
  const errors = [];
  if (Object.keys(names).sort().join(',') !== 'en,hi') errors.push(`${LANGUAGE_NAMES_FILE}: must have exactly the keys en and hi`);
  if (DEVANAGARI.test(names.en) || !LATIN.test(names.en)) errors.push(`${LANGUAGE_NAMES_FILE}: "en" must be written in Latin letters`);
  if (LATIN.test(names.hi) || !DEVANAGARI.test(names.hi)) errors.push(`${LANGUAGE_NAMES_FILE}: "hi" must be written in Devanagari`);
  return errors;
}

/** Text outside HTML tags, plus text attribute values, from a template string. */
function htmlTextParts(html) {
  const parts = [];
  const attr = /\b(placeholder|title|alt|aria-label|label)\s*=\s*"([^"]*)"/g;
  for (const m of html.matchAll(attr)) parts.push(m[2]);
  // Expressions were replaced by \u0000; tags and their attributes are dropped.
  for (const piece of html.replace(/<[^>]*>/g, '\u0000').split('\u0000')) parts.push(piece);
  return parts;
}

function stringValue(node) {
  if (!node) return null;
  if (node.type === 'StringLiteral') return node.value;
  if (node.type === 'TemplateLiteral') return node.quasis.map((q) => q.value.cooked ?? q.value.raw).join('\u0000');
  return null;
}

/** String-valued leaves of a, b ? c : d, a || b, a + b. */
function stringLeaves(node, out = []) {
  if (!node) return out;
  if (node.type === 'ConditionalExpression') { stringLeaves(node.consequent, out); stringLeaves(node.alternate, out); }
  else if (node.type === 'LogicalExpression') { stringLeaves(node.left, out); stringLeaves(node.right, out); }
  else if (node.type === 'BinaryExpression' && node.operator === '+') { stringLeaves(node.left, out); stringLeaves(node.right, out); }
  else if (stringValue(node) !== null) out.push(node);
  return out;
}

// HTML templates are checked for their visible text where they are defined
// (see TemplateLiteral below), so assignments and calls skip them.
const isHtmlTemplate = (node) => node.type === 'TemplateLiteral' && /<\/?[a-zA-Z]/.test(stringValue(node));

const hasLetters = (s) => LETTER.test(s.replace(/\u0000/g, ''));
// "Saved for later", "Buddy split this into {n} small steps", "Try again."
const SENTENCE = /^\s*[A-Z][a-z']+(?:\s+[A-Za-z0-9'’,.!?…{}-]+)+\s*$/;
const isLogOrError = (node) =>
  (node?.type === 'CallExpression' && node.callee?.type === 'MemberExpression' && node.callee.object?.name === 'console')
  || ((node?.type === 'NewExpression' || node?.type === 'CallExpression') && /Error$/.test(node.callee?.name || ''))
  || node?.type === 'ThrowStatement' || node?.type === 'ImportDeclaration';

/** `allow`: exact strings that may appear in this file (only used for LANGUAGE_NAMES). */
export function checkSource(code, file = 'input.js', allow = []) {
  const errors = [];
  const lines = code.split(/\r?\n/);
  const ignored = (node) => /i18n-ignore/.test(lines[node.loc.start.line - 1] || '');
  const report = (node, what, text) => {
    if (ignored(node) || allow.includes(text)) return;
    errors.push(`${file}:${node.loc.start.line}: ${what}: ${JSON.stringify(text.replace(/\u0000/g, '${…}').trim().slice(0, 80))}`);
  };
  const checkString = (node, what) => {
    const value = stringValue(node);
    if (value !== null && hasLetters(value)) report(node, what, value);
  };

  let ast;
  try {
    ast = parse(code, { sourceType: 'module', plugins: ['jsx'], errorRecovery: false });
  } catch (e) {
    return [`${file}: could not parse (${e.message})`];
  }

  const visit = (node, parent, quiet = false) => {
    if (!node || typeof node.type !== 'string') return;
    quiet = quiet || isLogOrError(node);

    switch (node.type) {
      case 'JSXText':
        if (hasLetters(node.value)) report(node, 'text in JSX', node.value);
        break;
      case 'JSXAttribute': {
        const name = node.name?.name;
        if (TEXT_ATTRS.has(name) && node.value) {
          const leaves = node.value.type === 'JSXExpressionContainer' ? stringLeaves(node.value.expression) : [node.value];
          leaves.forEach((leaf) => checkString(leaf, `text in ${name}=`));
        }
        break;
      }
      case 'JSXExpressionContainer':
        // <style>{`...css...`}</style> and <script> hold code, not text.
        if ((parent?.type === 'JSXElement' && !['style', 'script'].includes(parent.openingElement?.name?.name))
            || parent?.type === 'JSXFragment') {
          stringLeaves(node.expression).forEach((leaf) => checkString(leaf, 'text in JSX'));
        }
        break;
      case 'TemplateLiteral': {
        const value = stringValue(node);
        if (isHtmlTemplate(node)) {
          for (const part of htmlTextParts(value)) if (hasLetters(part)) { report(node, 'text in HTML template', part); break; }
        }
        break;
      }
      case 'CallExpression': {
        const callee = node.callee;
        const name = callee.type === 'Identifier' ? callee.name : callee.property?.name;
        if (UI_CALLS.has(name)) node.arguments.forEach((a) => stringLeaves(a).forEach((leaf) => !isHtmlTemplate(leaf) && checkString(leaf, `text passed to ${name}()`)));
        if (name === 'setAttribute' && ['title', 'aria-label', 'placeholder'].includes(node.arguments[0]?.value)) {
          stringLeaves(node.arguments[1]).forEach((leaf) => checkString(leaf, 'text in setAttribute()'));
        }
        break;
      }
      case 'AssignmentExpression': {
        const prop = node.left.type === 'MemberExpression' ? node.left.property?.name : null;
        if (UI_PROPS.has(prop)) stringLeaves(node.right).forEach((leaf) => !isHtmlTemplate(leaf) && checkString(leaf, `text assigned to .${prop}`));
        break;
      }
      case 'ObjectProperty': {
        const key = node.key?.name ?? node.key?.value;
        if (TEXT_KEYS.has(key)) stringLeaves(node.value).forEach((leaf) => checkString(leaf, `text in "${key}:"`));
        break;
      }
      case 'StringLiteral':
        if (DEVANAGARI.test(node.value)) report(node, 'Hindi text outside hi.mjs', node.value);
        else if (!quiet && SENTENCE.test(node.value)) report(node, 'sentence-like text', node.value);
        break;
      case 'TemplateElement':
        if (DEVANAGARI.test(node.value.cooked ?? node.value.raw)) report(node, 'Hindi text outside hi.mjs', node.value.raw);
        break;
      default:
        break;
    }

    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'start' || key === 'end' || key === 'extra') continue;
      const child = node[key];
      if (Array.isArray(child)) child.forEach((c) => visit(c, node, quiet));
      else if (child && typeof child.type === 'string') visit(child, node, quiet);
    }
  };
  visit(ast.program, null);
  // One message per source line is enough.
  const seen = new Set();
  return errors.filter((e) => {
    const at = e.split(': ')[0];
    if (seen.has(at)) return false;
    seen.add(at);
    return true;
  });
}

function sourceFiles(dir, skip) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (skip(full)) continue;
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full, skip));
    else if (/\.(js|jsx|mjs)$/.test(name)) out.push(full);
  }
  return out;
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const localeDir = path.join(root, 'src', 'i18n', 'locales');
  const load = async (f) => (await import(pathToFileURL(path.join(localeDir, f)).href)).default;
  const errors = checkLocales(await load('en.mjs'), await load('hi.mjs'));
  const { LANGUAGE_NAMES } = await import(pathToFileURL(path.join(root, LANGUAGE_NAMES_FILE)).href);
  errors.push(...checkLanguageNames(LANGUAGE_NAMES));
  const files = sourceFiles(path.join(root, 'src'), (f) => f.startsWith(localeDir));
  for (const file of files) {
    const rel = path.relative(root, file).replace(/\\/g, '/');
    if (TEMPORARY_EXCEPTIONS.includes(rel)) {
      console.warn(`Language check: SKIPPING ${rel} (temporary exception, see TEMPORARY_EXCEPTIONS)`);
      continue;
    }
    errors.push(...checkSource(readFileSync(file, 'utf8'), rel, rel === LANGUAGE_NAMES_FILE ? Object.values(LANGUAGE_NAMES) : []));
  }
  if (errors.length) {
    console.error(`Language check failed (${errors.length}):\n` + errors.map((e) => `  - ${e}`).join('\n'));
    process.exit(1);
  }
  console.log(`Language check passed: ${files.length} files, locales in sync.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
