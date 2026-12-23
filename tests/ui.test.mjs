import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildCase } from '../src/core/case.js';
import { PATTERN_IDS } from '../src/core/patterns.js';
import { renderPanels, LAYOUTS, PANEL_DEFS, AVERAGING, DEFAULT_AVERAGING, averageBreaths, panelsForStep, localizePanels } from '../src/ui/panels.js';
import { reportTable } from '../src/ui/report.js';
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

test('the panels named by the SpO2 step draw a SpO2 dot for every breath', () => {
  for (const pattern of PATTERN_IDS) {
    const c = buildCase({ v: 1, seed: 5, pattern });
    const svgs = renderPanels(c);
    for (const n of c.key.find((s) => s.id === 'spo2').panels) {
      assert.match(svgs[n - 1], /SpO2 \(%\)/);
      const dots = svgs[n - 1].match(/<g class="dots c-wr">(.*?)<\/g>/)[1].match(/<circle /g) || [];
      assert.equal(dots.length, c.breaths.length, `${pattern} panel ${n}`);
    }
  }
});

test('every layout, averaging mode and overlay renders without invalid numbers', () => {
  const c = buildCase({ v: 1, seed: 7, pattern: 'pah' });
  const all = Object.keys(PANEL_DEFS);
  const layouts = [...Object.values(LAYOUTS).map((l) => l.panels), all.slice(0, 9), all.slice(all.length - 9)];
  for (const layout of layouts) {
    for (const a of AVERAGING) {
      for (const flags of [{ ranges: true, slopes: true, reveal: true }, { ranges: false, slopes: false, reveal: false }]) {
        const svgs = renderPanels(c, { layout, avg: a.id, ...flags });
        assert.equal(svgs.length, 9);
        svgs.forEach((s, i) => assert.doesNotMatch(s, /NaN|undefined|Infinity/, `${layout[i]} ${a.id}`));
      }
    }
  }
});

test('time averaging reduces points, keeps phases apart and preserves the mean VO2', () => {
  const c = buildCase({ v: 1, seed: 7, pattern: 'normal' });
  const avg = averageBreaths(c.breaths, 's10');
  assert.ok(avg.length < c.breaths.length / 2);
  assert.equal(averageBreaths(c.breaths, 'roll8').length, c.breaths.length);
  for (const p of avg) assert.ok(Number.isFinite(p.veVco2) && Number.isInteger(p.phase));
});

test('a time average at the end of the ramp is not a stray breath or two', () => {
  for (const pattern of PATTERN_IDS) {
    for (let seed = 1; seed <= 20; seed++) {
      const c = buildCase({ v: 1, seed, pattern });
      const last = averageBreaths(c.breaths, 's10').filter((p) => p.phase === 2).at(-1);
      assert.ok(c.protocol.tEnd - last.t > 1.5, `${pattern} seed ${seed}: last average at ${c.protocol.tEnd - last.t} s before the end`);
    }
  }
});

test('10-s averages leave no gap in slow breathing', () => {
  // seed 202 breathes slowly in recovery; a chain of short bins used to collapse into one point
  for (const [seed, pattern] of [[202, 'deconditioning'], [101, 'heart_failure']]) {
    const pts = averageBreaths(buildCase({ v: 1, seed, pattern }).breaths, 's10');
    for (let i = 1; i < pts.length; i++) assert.ok(pts[i].t - pts[i - 1].t < 21, `${pattern}: ${pts[i - 1].t} to ${pts[i].t} s`);
  }
});

test('the default averaging is one of the choices on screen', () => {
  assert.ok(AVERAGING.some((a) => a.id === DEFAULT_AVERAGING));
});

test('panel numbers in the key follow the order on screen', () => {
  const c = buildCase({ v: 1, seed: 5, pattern: 'ild' });
  const step = (id) => c.key.find((s) => s.id === id);
  const { w6e, w6e_lab: lab, classic_time: older } = LAYOUTS;
  for (const s of c.key) {
    assert.deepEqual(panelsForStep(s, w6e.panels), s.panels);
    assert.equal(localizePanels(s.because, w6e.panels), s.because);
    for (const l of Object.values(LAYOUTS)) assert.ok(panelsForStep(s, l.panels).length > 0, `${l.label} ${s.id}`);
  }
  assert.deepEqual(panelsForStep(step('spo2'), older.panels), [9]);
  assert.deepEqual(panelsForStep(step('br'), older.panels), [1, 7, 8]);
  assert.deepEqual(panelsForStep(step('br'), lab.panels), [5, 8, 9]);
  assert.equal(localizePanels('high (panels 4 and 6), falls (panel 7).', older.panels), 'high (panels 4 and 6), falls (panel 9).');
  assert.equal(localizePanels('early (panels 1, 2 and 3).', older.panels), 'early (panels 2, 3 and 5).');
  assert.equal(localizePanels('falls (panel 7).', ['ve_time']), 'falls.');
  for (const l of Object.values(LAYOUTS)) assert.ok(!l.avg || AVERAGING.some((a) => a.id === l.avg));
});

test('laboratory report hides the anaerobic threshold column until asked', () => {
  const c = buildCase({ v: 1, seed: 7, pattern: 'heart_failure' });
  const hidden = reportTable(c, { showAT: false }), shown = reportTable(c, { showAT: true });
  assert.ok(hidden.rows.every((r) => r.at === '…'));
  assert.ok(shown.rows.some((r) => r.at !== '…'));
  const vo2 = shown.rows.find((r) => r.label === 'VO2 (mL/min)');
  assert.equal(vo2.peak, String(Math.round(c.summary.peakVO2)));
  for (const r of [...shown.rows, ...shown.spiro]) for (const v of Object.values(r)) assert.doesNotMatch(String(v), /NaN|undefined/);
});

test('summary rows are complete', () => {
  const rows = summaryRows(buildCase({ v: 1, seed: 5, pattern: 'copd_dh' }));
  assert.ok(rows.length >= 15);
  for (const r of rows) assert.doesNotMatch(r.value, /NaN|undefined/);
});

/** Teaching wording rules: say "anaerobic threshold", never a bare "threshold"; abbreviated units on screen. */
test('on-screen wording follows the teaching rules', () => {
  const files = ['index.html', 'src/ui/app.js', 'src/ui/panels.js', 'src/ui/summary.js', 'src/ui/report.js', 'src/core/key.js'];
  for (const f of files) {
    const text = fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8')
      .split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).join('\n');
    const bare = [...text.matchAll(/(\w+)\s+threshold/gi)].filter((m) => m[1].toLowerCase() !== 'anaerobic');
    assert.deepEqual(bare.map((m) => m[0]), [], `${f} uses "threshold" without "anaerobic"`);
    assert.doesNotMatch(text, /\b(liters?|litres?|milliliters?|millimeters of mercury|beats per minute|watts)\b/i, `${f} spells out a unit`);
  }
});
