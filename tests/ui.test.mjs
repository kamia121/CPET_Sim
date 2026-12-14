import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildCase } from '../src/core/case.js';
import { PATTERN_IDS } from '../src/core/patterns.js';
import { renderPanels } from '../src/ui/panels.js';
import { summaryRows } from '../src/ui/summary.js';

test('nine panels render with numeric coordinates only', () => {
  for (const pattern of PATTERN_IDS) {
    const c = buildCase({ v: 1, seed: 5, pattern });
    for (const reveal of [false, true]) {
      const svgs = renderPanels(c, { reveal });
      assert.equal(svgs.length, 9);
      svgs.forEach((s, i) => {
        assert.match(s, new RegExp(`aria-label="Panel ${i + 1}:`));
        assert.doesNotMatch(s, /NaN|undefined|Infinity/, `${pattern} panel ${i + 1}`);
      });
      assert.ok((svgs[0].match(/<circle /g) || []).length > 200, 'panel 1 has breath dots');
    }
  }
});

test('summary rows are complete', () => {
  const rows = summaryRows(buildCase({ v: 1, seed: 5, pattern: 'copd_dh' }));
  assert.ok(rows.length >= 15);
  for (const r of rows) assert.doesNotMatch(r.value, /NaN|undefined/);
});

/** Teaching wording rules: say "anaerobic threshold", never a bare "threshold"; abbreviated units on screen. */
test('on-screen wording follows the teaching rules', () => {
  const files = ['index.html', 'src/ui/app.js', 'src/ui/panels.js', 'src/ui/summary.js', 'src/core/key.js'];
  for (const f of files) {
    const text = fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8')
      .split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).join('\n');
    const bare = [...text.matchAll(/(\w+)\s+threshold/gi)].filter((m) => m[1].toLowerCase() !== 'anaerobic');
    assert.deepEqual(bare.map((m) => m[0]), [], `${f} uses "threshold" without "anaerobic"`);
    assert.doesNotMatch(text, /\b(liters?|litres?|milliliters?|millimeters of mercury|beats per minute|watts)\b/i, `${f} spells out a unit`);
  }
});
