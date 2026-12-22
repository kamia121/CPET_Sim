import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { renderTable } from '../tools/param-table.mjs';

const root = path.join(import.meta.dirname, '..');

test('docs/PARAMETER-RANGES.md matches the pattern tables (run npm run params)', () => {
  assert.equal(fs.readFileSync(path.join(root, 'docs', 'PARAMETER-RANGES.md'), 'utf8'), renderTable());
});

test('every source id used in src/core is listed in docs/SOURCES.md', () => {
  const sources = fs.readFileSync(path.join(root, 'docs', 'SOURCES.md'), 'utf8');
  const ids = new Set();
  for (const f of fs.readdirSync(path.join(root, 'src', 'core'))) {
    const text = fs.readFileSync(path.join(root, 'src', 'core', f), 'utf8');
    for (const m of text.matchAll(/\b(W6e-[A-Z0-9.-]+[A-Z0-9]|WW-1975-UNL|GLI-GLOBAL-2022|MANALI-2010|MOLGAT-SEON-2020|SUN-2001|YASUNOBU-2005)\b/g)) ids.add(m[1]);
  }
  assert.ok(ids.size > 5);
  for (const id of ids) assert.match(sources, new RegExp(`\\| ${id.replace(/\./g, '\\.')} \\|`), `${id} missing from SOURCES.md`);
});
