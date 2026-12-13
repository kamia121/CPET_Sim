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
  pah: { peak: ['reduced', 0.95], veq: ['high', 0.95], spo2: ['yes', 0.9], br: ['normal', 0.95], o2p: ['reduced', 0.85] },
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

test('ΔVO2/ΔWR is shallow only in O2 transport patterns', () => {
  for (const p of ['normal', 'deconditioning', 'copd_dh']) assert.ok(patternRates(p, 20).median.vo2wr > 8.4, p);
  for (const p of ['heart_failure', 'pah']) assert.ok(patternRates(p, 20).median.vo2wr < 8.4, p);
});
