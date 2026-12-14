/**
 * Reference (predicted) values and interpretation limits.
 *
 * Every constant here carries a source id resolved in docs/SOURCES.md. Equations are stated as
 * published regression coefficients (facts, not text). Nothing in this file copies case data.
 * Units: VO2 mL/min, HR beats/min, O2 pulse mL/beat, VE L/min BTPS, volumes L, height cm, weight kg.
 */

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
 * Spirometry predictions used only to build the vignette and MVV (Crapo 1981, source CRAPO-1981).
 * These are not GLI values and are labelled as approximate in the interface.
 */
export function predictedSpirometry(d) {
  const h = d.heightCm, a = d.age;
  if (d.sex === 'M') return { fev1: 0.0414 * h - 0.0244 * a - 2.19, fvc: 0.06 * h - 0.0214 * a - 4.65 };
  return { fev1: 0.0342 * h - 0.0255 * a - 1.578, fvc: 0.0491 * h - 0.0216 * a - 3.59 };
}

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
  peakRerAdequate: { value: 1.05, source: 'teaching', teaching: true, note: 'peak RER below this suggests a submaximal test' },
});
