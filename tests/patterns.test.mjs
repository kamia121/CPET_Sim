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
  chest_wall: { br: ['low', 0.9], veq: ['normal', 0.75], spo2: ['no', 0.95], peak: ['reduced', 0.5] },
  anemia: { peak: ['reduced', 0.95], at: ['low', 0.6], hrr: ['no', 0.9], o2p: ['reduced', 0.95], veq: ['normal', 0.95], br: ['normal', 0.95], spo2: ['no', 0.95] },
  // peak VO2 is not listed: compensation by stroke volume keeps it normal in part of cases (WILMORE-1985)
  chronotropic: { hrr: ['yes', 0.95], o2p: ['normal', 0.95], veq: ['normal', 0.95], br: ['normal', 0.95], spo2: ['no', 0.95] },
  hyperventilation: { peak: ['normal', 0.9], at: ['normal', 0.95], veq: ['high', 0.95], o2p: ['normal', 0.9], br: ['normal', 0.8], spo2: ['no', 0.95] },
  incomplete_effort: { effort: ['submaximal', 0.95], hrr: ['yes', 0.95], br: ['normal', 0.95], veq: ['normal', 0.9], spo2: ['no', 0.95] },
  obesity: { effort: ['maximal', 0.95], peak: ['normal', 0.95], at: ['normal', 0.95], o2p: ['normal', 0.9], veq: ['normal', 0.95], spo2: ['no', 0.95] },
  // peak O2 pulse is not listed: a value within limits does not exclude ischemia
  ischemia: { effort: ['maximal', 0.95], peak: ['reduced', 0.7], at: ['normal', 0.95], veq: ['normal', 0.95], br: ['normal', 0.95], spo2: ['no', 0.95] },
  shunt: { effort: ['maximal', 0.95], peak: ['reduced', 0.95], at: ['low', 0.9], veq: ['high', 0.95], o2p: ['reduced', 0.9], spo2: ['yes', 0.95], br: ['normal', 0.9] },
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

const casesOf = async (pattern) => {
  const { buildCase } = await import('../src/core/case.js');
  return Array.from({ length: N }, (_, i) => buildCase({ v: 0, seed: 1000 + i, pattern }));
};
const answer = (c, id) => c.key.find((s) => s.id === id).answer;
const mid = (list, f) => list.map(f).sort((a, b) => a - b)[Math.floor(list.length / 2)];
const o2pGain = (c) => {
  // O2 pulse at peak relative to the middle of the ramp: near 1 when it has flattened
  const { tRamp0, tEnd } = c.protocol, half = (tRamp0 + tEnd) / 2;
  const mean = (l) => l.reduce((a, b) => a + b.o2p, 0) / l.length;
  return mean(c.breaths.filter((b) => b.phase === 2 && b.t > tEnd - 30)) / mean(c.breaths.filter((b) => Math.abs(b.t - half) < 20));
};

test('only anemia has a low Hb, and the key says the panels do not separate it from deconditioning', async () => {
  const { PATTERN_IDS } = await import('../src/core/patterns.js');
  const { HB_LLN } = await import('../src/core/reference.js');
  const { PATTERN_TEACHING } = await import('../src/core/key.js');
  for (const p of PATTERN_IDS) {
    for (const c of await casesOf(p)) assert.equal(Number(c.vignette.hb) < HB_LLN[c.demographics.sex].value, p === 'anemia', `${p} Hb ${c.vignette.hb}`);
  }
  assert.match(PATTERN_TEACHING.anemia, /cannot separate anemia from deconditioning/);
  assert.match(PATTERN_TEACHING.deconditioning, /Hb/);
});

test('chest wall restriction separates from COPD and interstitial lung disease', async () => {
  const cw = await casesOf('chest_wall'), ild = await casesOf('ild');
  for (const c of cw) {
    assert.ok(c.spirometry.ratio >= 0.7, `FEV1/FVC ${c.spirometry.ratio}`);
    assert.ok(c.spirometry.ic - Math.min(...c.breaths.map((b) => b.ic)) < 0.05, 'IC is steady');
    assert.ok(c.summary.peakF < 75, `peak f ${c.summary.peakF}`);
  }
  assert.ok(mid(ild, (c) => c.summary.veVco2Nadir) > mid(cw, (c) => c.summary.veVco2Nadir) + 7);
  // no case shows the two gas exchange findings of interstitial lung disease together
  assert.ok(cw.every((c) => !(answer(c, 'veq') === 'high' && answer(c, 'spo2') === 'yes')));
});

test('chronotropic insufficiency separates from heart failure and from a submaximal effort', async () => {
  const ci = await casesOf('chronotropic'), hf = await casesOf('heart_failure');
  assert.ok(ci.every((c) => c.summary.peakHRPct < 80), 'peak HR under 80% of predicted');
  assert.ok(ci.every((c) => c.summary.peakRER >= 1.05), 'effort is adequate');
  assert.ok(Math.min(...ci.map((c) => c.summary.peakO2PulsePct)) > Math.max(...hf.map((c) => c.summary.peakO2PulsePct)));
  assert.ok(mid(ci, o2pGain) > 1.08 && mid(hf, o2pGain) < 1.05, `${mid(ci, o2pGain)} vs ${mid(hf, o2pGain)}`);
  assert.equal(new Set(ci.map((c) => c.vignette.meds)).size, 2);
});

test('the anaerobic threshold in chronotropic insufficiency depends on compensation', async () => {
  const ci = await casesOf('chronotropic');
  const at = (c) => c.key.find((s) => s.id === 'at').answer;
  const low = ci.filter((c) => at(c) === 'low'), normal = ci.filter((c) => at(c) === 'normal');
  assert.ok(low.length >= 0.25 * ci.length && normal.length >= 0.25 * ci.length, `low ${low.length}, normal ${normal.length}`);
  const peak = (c) => c.summary.peakVO2Pct;
  assert.ok(mid(normal, peak) > mid(low, peak) + 3, `${mid(normal, peak)} vs ${mid(low, peak)}`);
});

test('primary hyperventilation separates from PAH on O2 transport, not on PETCO2 at rest', async () => {
  const hv = await casesOf('hyperventilation'), pah = await casesOf('pah');
  const rest = (c) => { const l = c.breaths.filter((b) => b.t >= 60 && b.t < 170); return l.reduce((a, b) => a + b.petco2, 0) / l.length; };
  assert.ok(Math.abs(mid(hv, rest) - mid(pah, rest)) < 4, 'resting PETCO2 is low in both');
  assert.ok(mid(hv, (c) => c.summary.vo2wr) > 8.4 && mid(pah, (c) => c.summary.vo2wr) < 8.4);
  assert.ok(Math.min(...hv.map((c) => c.summary.peakVO2Pct)) > Math.max(...pah.map((c) => c.summary.peakVO2Pct)));
});

test('the effort step separates an early stop from a ventilatory limit', async () => {
  const stopped = await casesOf('incomplete_effort'), copd = await casesOf('copd_dh');
  assert.ok(stopped.every((c) => c.key[0].id === 'effort'), 'effort is judged first');
  assert.ok(stopped.every((c) => answer(c, 'at') !== 'low'), 'an early stop never gives a low anaerobic threshold');
  assert.ok(copd.some((c) => c.summary.peakRER < 1), 'COPD can end at a low peak RER');
  assert.ok(copd.every((c) => answer(c, 'effort') === 'maximal'), 'a low RER with no breathing reserve is not poor effort');
});

test('obesity shifts VO2 upward without lowering peak VO2 in mL/min', async () => {
  const { unloadedVO2ForWeight, idealWeightKg } = await import('../src/core/reference.js');
  const ob = await casesOf('obesity'), nl = await casesOf('normal');
  assert.ok(ob.every((c) => c.summary.unloadedVO2 > 1.2 * unloadedVO2ForWeight(idealWeightKg(c.demographics))));
  assert.ok(mid(ob, (c) => c.summary.peakVO2PerKg) < 0.7 * mid(nl, (c) => c.summary.peakVO2PerKg));
  assert.ok(mid(ob, (c) => c.summary.vo2wr) > 8.4);
});

test('ischemia changes the course of the O2 pulse after a normal anaerobic threshold', async () => {
  const isch = await casesOf('ischemia');
  // O2 pulse at end exercise relative to 3 min earlier
  const late = (c) => {
    const { tEnd } = c.protocol, mean = (l) => l.reduce((a, b) => a + b.o2p, 0) / l.length;
    const at = (from, to) => c.breaths.filter((b) => b.t > tEnd - from && b.t <= tEnd - to);
    return mean(at(30, 0)) / mean(at(210, 150));
  };
  for (const c of isch) assert.ok(c.truth.tIsch > c.truth.tAT, 'ischemia starts after the anaerobic threshold');
  assert.ok(mid(isch, late) < 1.01, `O2 pulse gain ${mid(isch, late)}`);
  assert.ok(mid(await casesOf('normal'), late) > 1.05);
  assert.ok(isch.every((c) => answer(c, 'veq') === 'normal' && answer(c, 'spo2') === 'no'));
  const low = (await casesOf('heart_failure')).filter((c) => answer(c, 'at') === 'low').length;
  assert.ok(isch.filter((c) => answer(c, 'at') === 'low').length < 0.1 * N && low > 0.85 * N);
});

test('only a right-to-left shunt gives an abrupt jump, close to its onset', async () => {
  const { PATTERN_IDS } = await import('../src/core/patterns.js');
  for (const p of PATTERN_IDS) {
    const cases = await casesOf(p), found = cases.filter((c) => c.summary.jumpTime != null);
    if (p !== 'shunt') { assert.equal(found.length, 0, p); continue; }
    assert.ok(found.length >= 0.9 * N, `found in ${found.length} of ${N}`);
    for (const c of found) {
      assert.ok(Math.abs(c.summary.jumpTime - c.truth.tShunt) <= 45, `${c.summary.jumpTime} vs ${c.truth.tShunt}`);
      assert.equal(c.summary.rcpTime, null);
    }
  }
});
