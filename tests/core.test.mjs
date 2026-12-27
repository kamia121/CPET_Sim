import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCase, decodeDescriptor, encodeDescriptor, GENERATOR_VERSION } from '../src/core/case.js';
import { PATTERN_IDS } from '../src/core/patterns.js';
import { predictedPeakVO2, predictedPeakHR, anaerobicThresholdPctPred, veVco2Nadir, predictedSpirometry, LIMITS } from '../src/core/reference.js';
import { simulate, PHASE } from '../src/core/model.js';
import { binBreaths, respiratoryCompensation, summarize, vSlope } from '../src/core/analysis.js';
import { sampleBreaths } from '../src/core/breaths.js';
import { createStream } from '../src/core/prng.js';
import { isCorrect } from '../src/core/key.js';
import { AT_MAX_ERROR, RCP_MAX_ERROR } from '../src/core/case.js';

test('descriptor round trip and hidden pattern', () => {
  const d = { v: GENERATOR_VERSION, seed: 123456 };
  const v = GENERATOR_VERSION;
  assert.equal(encodeDescriptor(d), `${v}-123456`);
  assert.deepEqual(decodeDescriptor(`${v}-123456`), { v, seed: 123456, pattern: undefined });
  assert.deepEqual(decodeDescriptor(`${v}-7-heart_failure`), { v, seed: 7, pattern: 'heart_failure' });
  assert.throws(() => decodeDescriptor(`${GENERATOR_VERSION + 1}-7`), /version/);
  assert.throws(() => decodeDescriptor(`${GENERATOR_VERSION}-7-asthma`), /Unknown pattern/);
  assert.throws(() => decodeDescriptor('nonsense'), /Unreadable/);
});

test('a case is a pure function of its descriptor', () => {
  const a = buildCase({ v: GENERATOR_VERSION, seed: 42 });
  const b = buildCase({ v: GENERATOR_VERSION, seed: 42 });
  assert.equal(JSON.stringify(a.summary), JSON.stringify(b.summary));
  assert.equal(a.breaths.length, b.breaths.length);
  assert.ok(PATTERN_IDS.includes(a.pattern));
  assert.equal(a.code, `${GENERATOR_VERSION}-42`);
});

test('reference equations give plausible values', () => {
  const man = { age: 50, sex: 'M', heightCm: 175, weightKg: 75 };
  const woman = { age: 50, sex: 'F', heightCm: 165, weightKg: 62 };
  assert.ok(Math.abs(predictedPeakVO2(man) - 2500) < 150, String(predictedPeakVO2(man)));
  assert.ok(Math.abs(predictedPeakVO2(woman) - 1550) < 150, String(predictedPeakVO2(woman)));
  assert.equal(predictedPeakHR(man), 170);
  assert.deepEqual(anaerobicThresholdPctPred({ ...man, age: 25 }), { mean: 50, lln: 40 });
  assert.deepEqual(anaerobicThresholdPctPred({ ...man, age: 75 }), { mean: 60, lln: 50 });
  // ventilatory efficiency reference: 27.9 + 0.106 x 50 - 0.0376 x 175 = 26.62
  assert.ok(Math.abs(veVco2Nadir(man).mean - 26.62) < 0.01);
});

test('GLI Global 2022 spirometry matches values computed from the published lookup table', () => {
  // expected values computed outside JavaScript from the rspiro 0.5 lookup table (GLI-GLOBAL-2022)
  const man = predictedSpirometry({ age: 50, sex: 'M', heightCm: 175, weightKg: 75 });
  const woman = predictedSpirometry({ age: 50, sex: 'F', heightCm: 165, weightKg: 62 });
  assert.ok(Math.abs(man.fev1 - 3.5736) < 0.001, String(man.fev1));
  assert.ok(Math.abs(woman.fvc - 3.3577) < 0.001, String(woman.fvc));
  for (const p of [man, woman]) {
    assert.ok(p.fev1Lln < p.fev1 && p.fvcLln < p.fvc);
    assert.ok(p.fev1 / p.fvc > 0.7 && p.fev1 / p.fvc < 0.85);
  }
});

test('model obeys its own equations on every second', () => {
  for (const pattern of PATTERN_IDS) {
    const c = buildCase({ v: 1, seed: 9, pattern });
    const run = simulate(c.truth.params, c.protocol.rampWPerMin);
    const s = run.series;
    for (let i = 0; i < s.t.length; i++) {
      // ventilatory equation: VE = 863 VCO2 / (PaCO2 (1 - VD/VT))
      const ve = 863 * (s.vco2[i] / 1000) / (s.paco2[i] * (1 - s.vdvt[i]));
      assert.ok(Math.abs(ve - s.ve[i]) < 1e-6 * Math.max(1, s.ve[i]), `${pattern} t=${i}`);
      assert.ok(Math.abs(s.f[i] - s.ve[i] / s.vt[i]) < 1e-9);
      assert.ok(s.vt[i] > 0 && s.vt[i] <= c.spirometry.fvc, `${pattern} VT within VC`);
      assert.ok(s.vdvt[i] > 0 && s.vdvt[i] < 1);
      assert.ok(s.ve[i] <= c.truth.params.veCap + 1e-9, `${pattern} VE under the mechanical ceiling`);
      if (s.phase[i] === PHASE.RAMP) assert.ok(s.vo2[i] <= c.truth.params.cap * 1.001, `${pattern} VO2 under capacity`);
    }
  }
});

test('breaths are ordered, finite and cover every phase', () => {
  for (const pattern of PATTERN_IDS) {
    const c = buildCase({ v: 1, seed: 3, pattern });
    let last = -1;
    const phases = new Set();
    for (const b of c.breaths) {
      assert.ok(b.t > last);
      last = b.t;
      phases.add(b.phase);
      for (const k of ['vo2', 'vco2', 've', 'vt', 'f', 'petco2', 'peto2', 'hr', 'spo2', 'r']) assert.ok(Number.isFinite(b[k]), `${pattern} ${k}`);
      assert.ok(b.vo2 > 0 && b.vco2 > 0 && b.ve > 0);
    }
    assert.equal(phases.size, 4);
    assert.ok(c.summary.exerciseMinutes >= 3, `${pattern} ramp lasts at least 3 min`);
  }
});

test('key steps are deterministic functions of the summary', () => {
  const c = buildCase({ v: 1, seed: 11, pattern: 'pah' });
  const peak = c.key.find((s) => s.id === 'peak');
  assert.equal(peak.answer, c.summary.peakVO2Pct < 75 ? 'reduced' : 'normal');
  const last = c.key.at(-1);
  assert.equal(last.id, 'pattern');
  assert.equal(last.answer, 'pah');
  for (const s of c.key) assert.ok(s.options.some((o) => o.value === s.answer), s.id);
});

test('respiratory compensation is never marked at or before the anaerobic threshold', () => {
  for (const pattern of PATTERN_IDS) {
    let marked = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const m = buildCase({ v: GENERATOR_VERSION, seed, pattern }).summary;
      if (m.rcpTime == null) continue;
      marked++;
      assert.ok(m.atTime != null && m.rcpTime >= m.atTime + 60, `${pattern} ${seed}`);
    }
    if (pattern === 'normal') assert.ok(marked >= 90, `normal: marked in ${marked} of 100`);
  }
});

test('a marked respiratory compensation point is close to the model and found often enough', () => {
  // share of cases with a marked point; COPD with dynamic hyperinflation ends before compensation
  const least = { normal: 0.95, deconditioning: 0.8, heart_failure: 0.3, pah: 0.4, ild: 0.25, copd_dh: 0, chest_wall: 0, anemia: 0.8, chronotropic: 0.8, hyperventilation: 0.6, incomplete_effort: 0, obesity: 0.5, ischemia: 0.4, shunt: 0 };
  const N = 100;
  for (const pattern of PATTERN_IDS) {
    let marked = 0, withheld = 0;
    for (let seed = 1; seed <= N; seed++) {
      const c = buildCase({ v: GENERATOR_VERSION, seed, pattern });
      if (c.summary.rcpTime != null) {
        marked++;
        assert.ok(c.truth.tRCP != null && Math.abs(c.summary.rcpTime - c.truth.tRCP) <= RCP_MAX_ERROR, `${pattern} ${seed}`);
        continue;
      }
      const { tRamp0, tEnd, rampWPerMin } = c.protocol;
      const raw = summarize(c.breaths, { tRamp0, tEnd, mvv: c.spirometry.mvv, pred: c.pred, weightKg: c.demographics.weightKg, ramp: rampWPerMin });
      if (raw.rcpTime != null) withheld++;
    }
    assert.ok(marked >= least[pattern] * N, `${pattern}: marked in ${marked} of ${N}`);
    // the final check should rarely be needed: the rule itself has to be right
    assert.ok(withheld <= 0.12 * N, `${pattern}: withheld in ${withheld} of ${N}`);
    if (pattern === 'copd_dh') assert.equal(marked, 0);
  }
});

test('respiratory compensation needs a break, not a steady drift', () => {
  const wiggle = (i) => 0.15 * Math.sin(i * 2.4);
  const bins = (slopeAfter) => Array.from({ length: 48 }, (_, i) => {
    const t = 365 + 10 * i, after = Math.max(0, (t - 645) / 60);
    return { t, veVco2: 40 + 0.8 * (t - 365) / 60 + slopeAfter * after + wiggle(i), petco2: 28 - 0.5 * (t - 365) / 60 - slopeAfter * after + wiggle(i + 7) };
  });
  assert.equal(respiratoryCompensation(bins(0), 445, 845), null);
  const found = respiratoryCompensation(bins(1.5), 445, 845);
  assert.ok(found && Math.abs(found.t - 645) <= 30, String(found?.t));
});

test('the marked anaerobic threshold is close to the model in every pattern', () => {
  // COPD with dynamic hyperinflation often ends within minutes of the anaerobic threshold
  const least = { normal: 0.98, deconditioning: 0.97, heart_failure: 0.97, pah: 0.97, ild: 0.95, copd_dh: 0.55, chest_wall: 0.95, anemia: 0.95, chronotropic: 0.97, hyperventilation: 0.97,
    // an incomplete effort usually ends before the anaerobic threshold can be seen
    incomplete_effort: 0, obesity: 0.97, ischemia: 0.97, shunt: 0.97 };
  const N = 60;
  for (const pattern of PATTERN_IDS) {
    const errors = [];
    let redrawn = 0;
    for (let seed = 1; seed <= N; seed++) {
      const c = buildCase({ v: GENERATOR_VERSION, seed, pattern });
      const run = simulate(c.truth.params, c.protocol.rampWPerMin);
      const first = sampleBreaths(run, createStream(seed, 'breath-noise'));
      if (first[0].vo2 !== c.breaths[0].vo2) redrawn++;
      if (c.summary.atTime == null) continue;
      errors.push(c.summary.atTime - c.truth.tAT);
      assert.ok(Math.abs(errors.at(-1)) <= AT_MAX_ERROR, `${pattern} ${seed}: ${errors.at(-1)} s`);
    }
    assert.ok(errors.length >= least[pattern] * N, `${pattern}: marked in ${errors.length} of ${N}`);
    assert.ok(redrawn <= 0.05 * N, `${pattern}: breaths drawn again in ${redrawn} of ${N}`);
    if (errors.length < 10) continue; // too few marks for a mean
    const mean = errors.reduce((a, b) => a + b, 0) / errors.length;
    assert.ok(Math.abs(mean) < 15, `${pattern}: mean error ${mean} s`);
  }
});

test('a test without buffering CO2 has no anaerobic threshold', () => {
  for (const pattern of PATTERN_IDS) {
    for (let seed = 1; seed <= 10; seed++) {
      const c = buildCase({ v: GENERATOR_VERSION, seed, pattern });
      // a shunt and the onset of ischemia change VCO2 against VO2 on their own, so both are left out
      const run = simulate({ ...c.truth.params, kx: 0, vo2Shunt: null, vo2Isch: null }, c.protocol.rampWPerMin);
      const ramp = binBreaths(sampleBreaths(run, createStream(seed, 'breath-noise'))).filter((b) => b.phase === PHASE.RAMP);
      assert.equal(vSlope(ramp, run.tRamp0, run.tEnd), null, `${pattern} ${seed}`);
    }
  }
});

test('a borderline anaerobic threshold accepts low and normal, a clear one does not', () => {
  let borderline = 0, clear = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const c = buildCase({ v: GENERATOR_VERSION, seed, pattern: 'deconditioning' });
    const step = c.key.find((s) => s.id === 'at');
    if (c.summary.atVO2 == null) continue;
    const near = Math.abs(c.summary.atPctPred - anaerobicThresholdPctPred(c.demographics).lln) <= LIMITS.atBorderlinePct.value;
    near ? borderline++ : clear++;
    const other = step.answer === 'low' ? 'normal' : 'low';
    assert.ok(isCorrect(step, step.answer));
    assert.equal(isCorrect(step, other), near, `seed ${seed}`);
    assert.ok(!isCorrect(step, 'nd'));
  }
  assert.ok(borderline > 0 && clear > 0);
});
