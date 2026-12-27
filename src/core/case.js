/**
 * Case assembly: descriptor -> demographics -> parameters -> continuous model -> breaths -> summary -> key.
 *
 * A case is a pure function of its descriptor { v, seed, pattern }. The pattern is optional: when it
 * is absent it is drawn from the seed, so a shared link (?case=1-<seed>) does not reveal the answer.
 * Changing any draw order, range or model equation requires bumping GENERATOR_VERSION.
 */
import { createStream } from './prng.js';
import { PATTERNS, PATTERN_IDS } from './patterns.js';
import {
  predictedPeakVO2, predictedPeakHR, predictedO2Pulse, predictedSpirometry, indirectMVV, anaerobicThresholdPctPred, unloadedVO2ForWeight, HB_LLN,
} from './reference.js';
import { simulateWithRamp } from './model.js';
import { sampleBreaths } from './breaths.js';
import { summarize } from './analysis.js';
import { buildKey } from './key.js';

export const GENERATOR_VERSION = 9;
/** Largest accepted distance between the detected and the model's respiratory compensation point, s. */
export const RCP_MAX_ERROR = 60;
/** Largest accepted distance between the detected and the model's anaerobic threshold, s. */
export const AT_MAX_ERROR = 60;

/** @typedef {{ v: number, seed: number, pattern?: string }} Descriptor */

/** Encode as "1-123456" or "1-123456-heart_failure". */
export function encodeDescriptor(d) {
  return [d.v, d.seed >>> 0, d.pattern].filter((x) => x !== undefined && x !== null && x !== '').join('-');
}

/** @returns {Descriptor} */
export function decodeDescriptor(text) {
  const m = /^(\d+)-(\d+)(?:-([a-z_]+))?$/.exec(String(text || '').trim());
  if (!m) throw new Error(`Unreadable case code "${text}"`);
  const v = Number(m[1]);
  if (v !== GENERATOR_VERSION) throw new Error(`Case code version ${v} is not supported by generator version ${GENERATOR_VERSION}`);
  const pattern = m[3];
  if (pattern && !PATTERNS[pattern]) throw new Error(`Unknown pattern "${pattern}"`);
  return { v, seed: Number(m[2]) >>> 0, pattern };
}

const draw = (rng, range) => (Array.isArray(range) ? rng.range(range[0], range[1]) : range);

/** Draw P[key]; a pattern with followsCap[key] ties part of its place in the range to the drawn capPct. */
function drawWithCap(rng, P, key, capPct) {
  const value = draw(rng, P[key]);
  const share = P.followsCap?.[key] ?? 0;
  if (!share) return value;
  const [lo, hi] = P[key];
  const capPos = (capPct - P.capPct[0]) / (P.capPct[1] - P.capPct[0]);
  return (1 - share) * value + share * (lo + capPos * (hi - lo));
}

/** @param {Descriptor} desc */
export function buildCase(desc) {
  const seed = desc.seed >>> 0;
  const pick = createStream(seed, 'pattern');
  const patternId = desc.pattern || PATTERN_IDS[pick.int(0, PATTERN_IDS.length - 1)];
  const P = PATTERNS[patternId];

  // demographics
  const demo = createStream(seed, 'demographics');
  const sex = demo.chance(P.femaleP) ? 'F' : 'M';
  const age = Math.round(demo.range(P.age[0], P.age[1]));
  const heightCm = Math.round(sex === 'M' ? 176 + 7 * demo.normal() : 163 + 6.5 * demo.normal());
  const bmi = demo.range(P.bmi[0], P.bmi[1]);
  const weightKg = Math.round(bmi * (heightCm / 100) ** 2);
  const demographics = { age, sex, heightCm, weightKg };

  const pred = { peakVO2: predictedPeakVO2(demographics), peakHR: predictedPeakHR(demographics), o2Pulse: predictedO2Pulse(demographics) };
  const spiroPred = predictedSpirometry(demographics);

  // physiology
  const ph = createStream(seed, 'physiology');
  // FEV1 and FVC are drawn separately, except in a restrictive pattern, where FEV1 follows FVC so that
  // FEV1/FVC stays normal or high
  const fev1Draw = P.fev1Pct ? draw(ph, P.fev1Pct) : null;
  const fvcDraw = draw(ph, P.fvcPct);
  const fev1 = spiroPred.fev1 * (fev1Draw ?? fvcDraw * draw(ph, P.fev1RelFvc)) / 100;
  const fvc = Math.max(fev1 / 0.92, spiroPred.fvc * fvcDraw / 100);
  const icFrac = draw(ph, P.icFracVC);
  const mvv = indirectMVV(fev1);
  const vo2Rest = 3.5 * weightKg * ph.range(0.92, 1.1) * (P.restVo2Rel ? draw(ph, P.restVo2Rel) : 1); // 3.5 mL/kg/min
  // unloaded cycling cost rises with body weight (WW-1975-UNL)
  const vo2Unloaded = unloadedVO2ForWeight(weightKg) * ph.range(0.95, 1.08);
  const capPct = draw(ph, P.capPct);
  const atRef = anaerobicThresholdPctPred(demographics);
  const atPct = P.atPct ? draw(ph, P.atPct) : atRef.lln + drawWithCap(ph, P, 'atRelLln', capPct);
  // keep enough VO2 range above unloaded cycling for a readable ramp (a very small range gives a test
  // of one or two minutes, which a laboratory would repeat at a lower ramp rate)
  const cap = Math.max(capPct / 100 * pred.peakVO2, vo2Unloaded + 300);
  const vo2AT = Math.min(cap - 120, Math.max(vo2Unloaded + 60, atPct / 100 * pred.peakVO2));
  const hrPeak = drawWithCap(ph, P, 'hrPeakPct', capPct) / 100 * pred.peakHR;
  const params = {
    vo2Rest, vo2Unloaded, cap, vo2AT,
    slopeBelow: draw(ph, P.slopeBelow), slopeAbove: draw(ph, P.slopeAbove), tauO2: draw(ph, P.tauO2),
    rRest: ph.range(0.78, 0.86), s1: ph.range(0.94, 1.02), kx: ph.range(0.6, 0.85),
    hrRest: draw(ph, P.hrRest), hrPeak,
    o2pPlateau: P.o2pPlateau ? draw(ph, P.o2pPlateau) : null,
    paco2Rest: draw(ph, P.paco2Rest), paco2Ex: draw(ph, P.paco2Ex), rcpFrac: draw(ph, P.rcpFrac), rcpDrop: draw(ph, P.rcpDrop),
    vdAlv: draw(ph, P.vdAlv), fvc, icRest: icFrac * fvc,
    // resting VT follows lung size, so weight above a BMI of 30 does not raise it
    vtRest: 0.0075 * Math.min(weightKg, 30 * (heightCm / 100) ** 2) * ph.range(0.9, 1.15),
    vtMaxFracVC: draw(ph, P.vtMaxFracVC), dhPer10: draw(ph, P.dhPer10), veCap: draw(ph, P.veCapPctMVV) / 100 * mvv,
    spo2Rest: draw(ph, P.spo2Rest), spo2Drop: draw(ph, P.spo2Drop),
    eovAmp: P.eovP && ph.chance(P.eovP) ? draw(ph, P.eovAmp) : 0, eovPeriod: ph.range(60, 90),
    vdAlvRise: draw(ph, P.vdAlvRise), paco2Progressive: Boolean(P.paco2Progressive),
  };

  // events placed between the anaerobic threshold and capacity (stopFrac can lie before it)
  const between = (range) => (range ? vo2AT + draw(ph, range) * (cap - vo2AT) : null);
  Object.assign(params, { vo2Stop: between(P.stopFrac), vo2Isch: between(P.ischFrac), vo2Shunt: between(P.shuntFrac) });
  for (const k of ['slopeIsch', 'ischMin', 'o2pFall', 'shunt', 'shuntCo2']) if (P[k]) params[k] = draw(ph, P[k]);

  const run = simulateWithRamp(params);
  const ctx = { tRamp0: run.tRamp0, tEnd: run.tEnd, mvv, pred, weightKg, ramp: run.rampWPerMin };
  // Breath noise rarely (under 1% of cases) moves the V-slope break more than a minute from the model's
  // anaerobic threshold. Such a test would teach a wrong reading, so its breath noise is drawn again.
  let breaths, summary;
  for (let draws = 1; draws <= 5; draws++) {
    breaths = sampleBreaths(run, createStream(seed, draws === 1 ? 'breath-noise' : `breath-noise-${draws}`));
    summary = summarize(breaths, ctx);
    if (summary.atTime == null || (run.tAT != null && Math.abs(summary.atTime - run.tAT) <= AT_MAX_ERROR)) break;
  }
  // Final check for teaching: a respiratory compensation point found in the breaths but far from the
  // model's own is withheld (not determined). The model's time is never shown in its place.
  if (summary.rcpTime != null && !(Math.abs(summary.rcpTime - run.tRCP) <= RCP_MAX_ERROR && run.tRCP != null)) {
    summary = summarize(breaths, { ...ctx, withholdRcp: true });
  }

  // Hb is drawn in the normal range (HB_LLN and above) except in a pattern that sets it
  const hbDraw = (sex === 'M' ? 14.5 : 13.2) + 0.6 * demo.normal();
  const extra = createStream(seed, 'vignette');
  const hb = P.hb ? draw(extra, P.hb) : Math.max(HB_LLN[sex].value, hbDraw);
  const oneOf = (x) => (Array.isArray(x) ? x[extra.int(0, x.length - 1)] : x);
  const meds = oneOf(P.meds), stop = oneOf(P.stop);

  const c = {
    descriptor: { v: GENERATOR_VERSION, seed, pattern: desc.pattern },
    code: encodeDescriptor({ v: GENERATOR_VERSION, seed, pattern: desc.pattern }),
    pattern: patternId, patternLabel: P.label,
    demographics, pred,
    spirometry: { fev1, fvc, fev1Pct: 100 * fev1 / spiroPred.fev1, fvcPct: 100 * fvc / spiroPred.fvc, ratio: fev1 / fvc, ic: params.icRest, mvv },
    vignette: { indication: P.indication, meds, stop: run.stopReason === 'ventilatory' ? 'dyspnea' : stop, hb: hb.toFixed(1) },
    protocol: { rampWPerMin: run.rampWPerMin, tRamp0: run.tRamp0, tEnd: run.tEnd, rest: 180, unloaded: 180, recovery: 120 },
    truth: { params, tAT: run.tAT, tRCP: run.tRCP, tIsch: run.tIsch, tShunt: run.tShunt, stopReason: run.stopReason, vo2RCP: run.vo2RCP },
    breaths, summary,
  };
  c.key = buildKey(c);
  return c;
}
