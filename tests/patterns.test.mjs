import test from 'node:test';
import assert from 'node:assert/strict';
import { patternRates } from '../tools/pattern-check.mjs';

/**
 * Each pattern must show its defining findings in most generated cases. Thresholds are deliberately
 * below 100% where real tests also vary (for example an indeterminate anaerobic threshold in heart
 * failure). Raising variability in a pattern table must keep these rates.
 */
const N = 40;
const expectations = {
  normal: { peak: ['normal', 0.95], at: ['normal', 0.9], br: ['normal', 0.95], veq: ['normal', 0.95], o2p: ['normal', 0.95], spo2: ['no', 0.95] },
  heart_failure: { peak: ['reduced', 0.95], at: ['low', 0.85], veq: ['high', 0.9], o2p: ['reduced', 0.75], br: ['normal', 0.95], spo2: ['no', 0.95] },
  pah: { peak: ['reduced', 0.95], at: ['low', 0.85], veq: ['high', 0.95], spo2: ['yes', 0.7], br: ['normal', 0.95], o2p: ['reduced', 0.85] },
  copd_dh: { br: ['low', 0.95], peak: ['reduced', 0.8] },
  // breathing reserve is not listed: it is low in only part of cases, as in published cohorts (MANALI-2010)
  ild: { peak: ['reduced', 0.95], veq: ['high', 0.95], spo2: ['yes', 0.8], o2p: ['reduced', 0.75] },
  deconditioning: { peak: ['reduced', 0.9], at: ['low', 0.85], veq: ['normal', 0.95], br: ['normal', 0.95], o2p: ['reduced', 0.9], spo2: ['no', 0.95] },
};

for (const [pattern, steps] of Object.entries(expectations)) {
  test(`pattern ${pattern} shows its defining findings`, () => {
    const { rate } = patternRates(pattern, N);
    for (const [step, [value, min]] of Object.entries(steps)) {
      const got = rate[step]?.[value] ?? 0;
      assert.ok(got >= min, `${pattern} ${step}=${value} in ${(100 * got).toFixed(0)}% of cases (need ${100 * min}%)`);
    }
  });
}

test('heart failure and pulmonary vascular disease separate on gas exchange', () => {
  const hf = patternRates('heart_failure', N).median;
  const pah = patternRates('pah', N).median;
  assert.ok(pah.veVco2Nadir > hf.veVco2Nadir + 5, `PAH ${pah.veVco2Nadir} vs HF ${hf.veVco2Nadir}`);
});

test('PETCO2 falls from rest to the anaerobic threshold in PAH and rises in heart failure', async () => {
  const { buildCase } = await import('../src/core/case.js');
  const change = (pattern) => {
    const d = [];
    for (let s = 1; s <= 30; s++) {
      const c = buildCase({ v: 0, seed: s * 7919, pattern });
      if (c.summary.petco2AtAT == null) continue;
      const rest = c.breaths.filter((b) => b.t >= 60 && b.t < 170);
      d.push(c.summary.petco2AtAT - rest.reduce((a, b) => a + b.petco2, 0) / rest.length);
    }
    d.sort((a, b) => a - b);
    return d[Math.floor(d.length / 2)];
  };
  assert.ok(change('pah') < -1.5, `PAH median change ${change('pah')}`);
  assert.ok(change('heart_failure') > 0, `HF median change ${change('heart_failure')}`);
});

test('ΔVO2/ΔWR is shallow only in O2 transport patterns', () => {
  for (const p of ['normal', 'deconditioning', 'copd_dh']) assert.ok(patternRates(p, 20).median.vo2wr > 8.4, p);
  for (const p of ['heart_failure', 'pah']) assert.ok(patternRates(p, 20).median.vo2wr < 8.4, p);
});

test('interstitial lung disease separates from COPD and PAH on spirometry, breathing pattern and IC', async () => {
  const { buildCase } = await import('../src/core/case.js');
  const cases = (pattern) => Array.from({ length: N }, (_, i) => buildCase({ v: 0, seed: 1000 + i, pattern }));
  const median = (list, f) => list.map(f).sort((a, b) => a - b)[Math.floor(list.length / 2)];
  const icFall = (c) => c.spirometry.ic - Math.min(...c.breaths.map((b) => b.ic));
  const ild = cases('ild'), copd = cases('copd_dh'), pah = cases('pah');
  for (const c of ild) {
    assert.ok(c.spirometry.ratio >= 0.7, `ILD FEV1/FVC ${c.spirometry.ratio}`);
    assert.ok(c.spirometry.fvcPct < 70, `ILD FVC ${c.spirometry.fvcPct}% predicted`);
    assert.ok(icFall(c) < 0.05, `ILD IC falls ${icFall(c)} L`);
  }
  for (const c of copd) assert.ok(c.spirometry.ratio < 0.7, `COPD FEV1/FVC ${c.spirometry.ratio}`);
  assert.ok(median(copd, icFall) > 0.15, `COPD median IC fall ${median(copd, icFall)}`);
  assert.ok(median(ild, (c) => c.summary.peakF) > median(pah, (c) => c.summary.peakF) + 10);
  const low = ild.filter((c) => c.key.find((s) => s.id === 'br').answer === 'low').length / N;
  assert.ok(low >= 0.4 && low <= 0.8, `ILD breathing reserve low in ${low}`);
});
