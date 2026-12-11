// Listeners must end when their screen leaves. The old dashboard's kept
// running and crashed on the next page (the red "1 Issue" badge).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const srcDir = new URL('../src/', import.meta.url);
const sources = fs.readdirSync(srcDir, { recursive: true })
  .filter((f) => f.endsWith('.js'))
  .map((f) => [f, fs.readFileSync(new URL(f.split(path.sep).join('/'), srcDir), 'utf8')]);

test('every listener a screen adds is removed again', () => {
  for (const [file, src] of sources) {
    const added = src.match(/\baddEventListener\('([a-z]+)'/g) || [];
    for (const a of added) {
      const type = a.match(/'([a-z]+)'/)[1];
      assert.ok(src.includes(`removeEventListener('${type}'`) || /\{ signal \}/.test(src), `${file}: ${type}`);
    }
  }
});
