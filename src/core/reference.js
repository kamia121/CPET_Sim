/**
 * Reference (predicted) values and interpretation limits.
 *
 * Every constant here carries a source id resolved in docs/SOURCES.md. Equations are stated as
 * published regression coefficients (facts, not text). Nothing in this file copies case data.
 * Units: VO2 mL/min, HR beats/min, O2 pulse mL/beat, VE L/min BTPS, volumes L, height cm, weight kg.
 */

import { GLI_SPLINES, GLI_AGE_MIN, GLI_AGE_MAX } from './gli-global-2022.js';

/** @typedef {{ age: number, sex: 'M'|'F', heightCm: number, weightKg: number }} Demographics */

/**
 * Predicted peak VO2 on a cycle ergometer, Hansen/Wasserman equations.
 * Source: W6e-T7.2 (men), W6e-T7.3 (women). Age < 30 uses 30.
 * @param {Demographics} d
 * @returns {number} mL/min
 */
export function predictedPeakVO2(d) {
  const age = Math.max(30, d.age);
  const h = d.heightCm;
  if (d.sex === 'M') {
    const ideal = 0.79 * h - 60.7;
    const base = 0.0337 * h - 0.000165 * age * h - 1.963;
    const adj = d.weightKg >= ideal ? 0.006 * (d.weightKg - ideal) : 0.014 * (d.weightKg - ideal);
    return 1000 * (base + adj);
  }
  const ideal = 0.65 * h - 42.8;
  const base = 0.001 * h * (14.783 - 0.11 * age);
  return 1000 * (base + 0.006 * (d.weightKg - ideal));
}

/** Ideal weight used by the Hansen/Wasserman equations (W6e-T7.2, W6e-T7.3). */
export function idealWeightKg(d) {
  return d.sex === 'M' ? 0.79 * d.heightCm - 60.7 : 0.65 * d.heightCm - 42.8;
}

/** VO2 of unloaded cycling, mL/min, which rises with body weight (WW-1975-UNL). */
export function unloadedVO2ForWeight(weightKg) {
  return 5.8 * weightKg + 151;
}

/** Predicted peak HR = 220 - age (W6e-C7-HR). */
export function predictedPeakHR(d) {
  return 220 - d.age;
}

/** Predicted peak O2 pulse = predicted peak VO2 / predicted peak HR (W6e-C7-O2P). */
export function predictedO2Pulse(d) {
  return predictedPeakVO2(d) / predictedPeakHR(d);
}

/**
 * Anaerobic threshold as a percentage of predicted peak VO2: mean and lower 95% limit by age.
 * Source: W6e-T7.6 (linear between tabulated ages 25 to 75, clamped outside).
 * @returns {{ mean: number, lln: number }} percent of predicted peak VO2
 */
export function anaerobicThresholdPctPred(d) {
  const a = Math.min(75, Math.max(25, d.age));
  const k = (a - 25) / 10;
  const mean = (d.sex === 'M' ? 50 : 53) + 2 * k;
  return { mean, lln: 40 + 2 * k };
}

/**
 * Lowest VE/VCO2 (or VE/VCO2 at the anaerobic threshold), Sun et al. as recommended in W6e-C7-VEQ.
 * ULN = mean + 4.0.
 */
export function veVco2Nadir(d) {
  const mean = 27.9 + 0.106 * d.age - 0.0376 * d.heightCm + (d.sex === 'F' ? 1.0 : 0);
  return { mean, uln: mean + 4.0 };
}

/** VE vs VCO2 slope below the ventilatory compensation point, Sun et al. (W6e-C7-VEQ). ULN = mean + 4.9. */
export function veVco2Slope(d) {
  const mean = 34.4 - 0.0723 * d.heightCm + 0.082 * d.age;
  return { mean, uln: mean + 4.9 };
}

/**
 * GLI Global 2022 race-neutral equations (source GLI-GLOBAL-2022): M = exp(a0 + a1 ln(height cm) +
 * a2 ln(age) + Mspline), S = exp(p0 + p1 ln(age) + Sspline), L constant. LLN = M (1 - 1.645 L S)^(1/L).
 */
const GLI_COEF = Object.freeze({
  M: {
    fev1: { a: [-11.399108, 2.462664, -0.011394], p: [-2.256278, 0.080729], L: 1.22703 },
    fvc: { a: [-12.629131, 2.727421, 0.009174], p: [-2.195595, 0.068466], L: 0.9346 },
  },
  F: {
    fev1: { a: [-10.901689, 2.385928, -0.076386], p: [-2.364047, 0.129402], L: 1.21388 },
    fvc: { a: [-12.055901, 2.621579, -0.035975], p: [-2.310148, 0.120428], L: 0.899 },
  },
});

function gliLms(d, param) {
  const age = Math.min(GLI_AGE_MAX, Math.max(GLI_AGE_MIN, d.age));
  // splines are tabulated at whole years; interpolate linearly for fractional ages
  const i0 = Math.floor(age) - GLI_AGE_MIN, i1 = Math.min(i0 + 1, GLI_AGE_MAX - GLI_AGE_MIN), w = age - Math.floor(age);
  const sp = GLI_SPLINES[d.sex][param], c = GLI_COEF[d.sex][param];
  const mSpl = sp.mSpline[i0] * (1 - w) + sp.mSpline[i1] * w;
  const sSpl = sp.sSpline[i0] * (1 - w) + sp.sSpline[i1] * w;
  const M = Math.exp(c.a[0] + c.a[1] * Math.log(d.heightCm) + c.a[2] * Math.log(age) + mSpl);
  const S = Math.exp(c.p[0] + c.p[1] * Math.log(age) + sSpl);
  return { L: c.L, M, S, lln: M * (1 - 1.645 * c.L * S) ** (1 / c.L) };
}

/**
 * Predicted FEV1 and FVC (L) with their lower limits of normal, GLI Global 2022 (GLI-GLOBAL-2022).
 * Used to build the vignette and the indirect MVV. Ages outside 18 to 90 are clamped.
 * @param {Demographics} d
 */
export function predictedSpirometry(d) {
  const fev1 = gliLms(d, 'fev1'), fvc = gliLms(d, 'fvc');
  return { fev1: fev1.M, fvc: fvc.M, fev1Lln: fev1.lln, fvcLln: fvc.lln };
}

/** Hb below which anemia is present in adults, g/dL (WHO-2024; women who are not pregnant). */
export const HB_LLN = Object.freeze({
  M: { value: 13, source: 'WHO-2024' },
  F: { value: 12, source: 'WHO-2024' },
});

/** Indirect MVV = FEV1 x 40 (W6e-C7-BR). */
export function indirectMVV(fev1L) {
  return 40 * fev1L;
}

/**
 * Interpretation limits. Each entry names its source. Entries marked teaching:true are conventions
 * chosen for this simulator where the reference text gives no single number; reviewers should check them.
 */
export const LIMITS = Object.freeze({
  peakVO2LlnPct: { value: 75, source: 'W6e-C7-VO2', note: 'LLN approximated as 75% of the predicted mean' },
  vo2WrSlopeLln: { value: 8.4, source: 'W6e-C7-WR', note: 'sedentary adults 10.0 +/- 1.0 mL/min/W, LLN 8.4' },
  breathingReserveLowL: { value: 15, source: 'W6e-T6.1', note: 'low if < 15 L/min or < 20% of MVV (Ch 7 gives a stricter < 11 L/min or < 10%)' },
  breathingReserveLowPct: { value: 20, source: 'W6e-T6.1' },
  hrReserveHigh: { value: 20, source: 'W6e-C7-HR', teaching: true, note: 'normal HRR about 0, SD 10; > 2 SD treated as large' },
  o2PulseLowPct: { value: 80, source: 'teaching', teaching: true, note: 'no single LLN in the reference; 80% of predicted used here' },
  spo2DropSignificant: { value: 4, source: 'teaching', teaching: true, note: 'a fall of 4 points or more counted as exercise desaturation' },
  atBorderlinePct: { value: 2, source: 'teaching', teaching: true, note: 'points of predicted peak VO2 either side of the lower limit within which low and normal are both accepted; covers the V-slope error in simulated tests and is smaller than the disagreement between expert readers (KACZMAREK-2019)' },
  peakRerAdequate: { value: 1.05, source: 'RADTKE-2019', note: 'peak RER above which effort is called maximal; a lower value does not prove poor effort when ventilation ends the test' },
  peakRerMinimum: { value: 1.0, source: 'GUAZZI-2012', note: 'lowest peak RER at which a peak VO2 is called valid; between this and peakRerAdequate effort is borderline' },
});
