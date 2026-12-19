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
  heart_failure: { peak: ['reduced', 0.95], veq: ['high', 0.9], o2p: ['reduced', 0.75], br: ['normal', 0.95], spo2: ['no', 0.95] },
  pah: { peak: ['reduced', 0.95], veq: ['high', 0.95], spo2: ['yes', 0.7], br: ['normal', 0.95], o2p: ['reduced', 0.85] },
  copd_dh: { br: ['low', 0.95], peak: ['reduced', 0.8] },
  deconditioning: { peak: ['reduced', 0.9], veq: ['normal', 0.95], br: ['normal', 0.95], o2p: ['reduced', 0.9], spo2: ['no', 0.95] },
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
