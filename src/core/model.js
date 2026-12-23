/**
 * Continuous-time physiology of an incremental (ramp) cycle ergometer test, integrated at 1 s.
 *
 * The model is deliberately small: each displayed variable is computed from a few named parameters
 * (see src/core/patterns.js), so a disease pattern is a change of parameters, not a hand-drawn curve.
 * Relationships used (sources in docs/SOURCES.md, reasoning in docs/MODEL.md):
 *   - VO2 follows a first-order lag (tau) of a work-rate-driven demand: rest, unloaded cycling cost,
 *     then ΔVO2/ΔWR below and above the anaerobic threshold, softly capped at the patient's capacity.
 *   - VCO2 = aerobic CO2 (linear in VO2, slower kinetics) + CO2 from bicarbonate buffering of lactic
 *     acid above the anaerobic threshold (the V-slope break).
 *   - VE = 863 x VCO2 / (PaCO2 x (1 - VD/VT)), the ventilatory equation (W6e-C7-VEQ).
 *   - VD = anatomic part (0.13 L + 0.06 x VT, after Cotes) + alveolar (high V/Q) part vdAlv x VT.
 *   - PaCO2 set point: resting value, exercise value held through isocapnic buffering, then a fall
 *     after respiratory compensation. A mechanical VE ceiling raises PaCO2 when VE cannot follow.
 *   - VT rises toward a plateau (fraction of FVC) and is capped by a shrinking dynamic IC in
 *     hyperinflation; breathing frequency f = VE / VT.
 *   - PETCO2 = PaCO2 shifted by the normal P(a-ET)CO2 swing (+2.5 mmHg at rest to about -4 at heavy
 *     exercise, W6e-C7-PCO2) and diluted by gas from unperfused alveoli in proportion to vdAlv.
 *   - PETO2 from the alveolar gas equation with the measured R.
 *   - HR from the O2 pulse: linear HR-VO2 relation with a positive HR intercept, or an O2 pulse that
 *     stops rising above a set VO2 when stroke volume cannot rise (W6e-C7-O2P).
 */

export const PHASE = Object.freeze({ REST: 0, UNLOADED: 1, RAMP: 2, RECOVERY: 3 });
export const DURATION = Object.freeze({ rest: 180, unloaded: 180, recovery: 120, maxRamp: 1500 });

const FIO2 = 0.2093;
const PB = 760;
const PIO2 = FIO2 * (PB - 47);

const clamp01 = (x) => Math.min(1, Math.max(0, x));
/** smooth minimum with softness s (same units as a and b) */
function softmin(a, b, s) {
  const m = Math.min(a, b);
  return m - s * Math.log(Math.exp((m - a) / s) + Math.exp((m - b) / s));
}

/**
 * @typedef {object} ModelInput
 * @property {number} vo2Rest  mL/min
 * @property {number} vo2Unloaded mL/min, total VO2 during unloaded cycling (steady state)
 * @property {number} cap      VO2 capacity, mL/min
 * @property {number} vo2AT    mL/min
 * @property {number} slopeBelow mL/min/W
 * @property {number} slopeAbove mL/min/W
 * @property {number} tauO2    s
 * @property {number} rRest    resting R
 * @property {number} s1       ΔVCO2/ΔVO2 below the anaerobic threshold
 * @property {number} kx       extra ΔVCO2/ΔVO2 above the anaerobic threshold from buffering
 * @property {number} hrRest
 * @property {number} hrPeak   HR at capacity
 * @property {number|null} o2pPlateau
 * @property {number} paco2Rest
 * @property {number} paco2Ex
 * @property {number} rcpFrac
 * @property {number} rcpDrop
 * @property {number} vdAlv
 * @property {number} fvc      L
 * @property {number} icRest   L
 * @property {number} vtRest   L
 * @property {number} vtMaxFracVC
 * @property {number} dhPer10  L per 10 L/min
 * @property {number} veCap    L/min
 * @property {number} [vdAlvRise] rise in alveolar dead space fraction from rest to capacity
 * @property {boolean} [paco2Progressive] PaCO2 falls toward paco2Ex in proportion to work
 * @property {number} spo2Rest
 * @property {number} spo2Drop
 * @property {number} eovAmp
 * @property {number} eovPeriod s
 */

/** HR target as a function of VO2 (see header). */
export function heartRateFor(vo2, p) {
  const o2pPk = p.cap / p.hrPeak;
  if (p.o2pPlateau == null) {
    return p.hrRest + (vo2 - p.vo2Rest) * (p.hrPeak - p.hrRest) / (p.cap - p.vo2Rest);
  }
  const vp = p.vo2Rest + p.o2pPlateau * (p.cap - p.vo2Rest);
  const o2pAt = (v) => o2pPk * Math.pow(v / p.cap, 0.04);
  const hrP = Math.max(p.hrRest + 5, vp / o2pAt(vp));
  if (vo2 <= vp) return p.hrRest + (vo2 - p.vo2Rest) * (hrP - p.hrRest) / (vp - p.vo2Rest);
  return Math.max(hrP, vo2 / o2pAt(vo2));
}

/**
 * Integrate one test at a given ramp rate.
 * @param {ModelInput} p
 * @param {number} rampWPerMin
 * @returns {object} per-second series and event times
 */
export function simulate(p, rampWPerMin) {
  const { rest, unloaded, recovery, maxRamp } = DURATION;
  const tRamp0 = rest + unloaded;
  const vo2RCP = p.vo2AT + p.rcpFrac * (p.cap - p.vo2AT);
  const capSoft = 0.035 * p.cap;
  const ventCapSoft = 0.02 * p.veCap;
  const vtMax = p.vtMaxFracVC * p.fvc;
  const veK = 12 * vtMax;

  // alveolar dead space can rise with exercise when the pulmonary vascular bed cannot recruit (vdAlvRise,
  // SUN-2001, YASUNOBU-2005)
  const vdAlvAt = (frac) => p.vdAlv + (p.vdAlvRise || 0) * frac;
  const vdvtOf = (vt, frac = 0) => (0.13 + 0.06 * vt) / vt + vdAlvAt(frac);
  // resting ventilation from the resting steady state
  const vco2Rest = p.rRest * p.vo2Rest;
  let veRest = 863 * (vco2Rest / 1000) / (p.paco2Rest * (1 - vdvtOf(p.vtRest)));

  const s = {
    t: [], phase: [], wr: [], vo2: [], vco2: [], ve: [], vt: [], f: [], paco2: [], petco2: [], peto2: [],
    spo2: [], hr: [], ic: [], vdvt: [], veDemand: [],
  };
  let vo2 = p.vo2Rest, vco2Aer = vco2Rest, excess = 0, hr = p.hrRest, vt = p.vtRest;
  let wrAT = null; // work rate at which VO2 reaches the anaerobic threshold
  let tEnd = null, ventOverload = 0, paEnd = p.paco2Ex, tAT = null, tRCP = null, stopReason = null;
  const a0 = (p.rRest - p.s1) * p.vo2Rest; // aerobic VCO2 intercept so that R(rest) = rRest

  for (let t = 0; ; t++) {
    let phase, wr = 0, demand;
    if (t < rest) { phase = PHASE.REST; demand = p.vo2Rest; }
    else if (t < tRamp0) { phase = PHASE.UNLOADED; demand = p.vo2Unloaded; }
    else if (tEnd == null) {
      phase = PHASE.RAMP;
      wr = (t - tRamp0) * rampWPerMin / 60;
      // the slope changes when VO2 itself, which lags the demand, reaches the anaerobic threshold
      if (wrAT == null && vo2 >= p.vo2AT) { wrAT = wr; tAT = t; }
      demand = p.vo2Unloaded + p.slopeBelow * (wrAT == null ? wr : wrAT) + (wrAT == null ? 0 : p.slopeAbove * (wr - wrAT));
    } else {
      phase = PHASE.RECOVERY;
      demand = p.vo2Rest * 1.05;
    }
    if (phase === PHASE.RECOVERY && t >= tEnd + recovery) break;
    const demandCapped = phase === PHASE.RAMP ? softmin(demand, p.cap, capSoft) : demand;

    // VO2 and CO2 kinetics
    vo2 += (demandCapped - vo2) / p.tauO2;
    vco2Aer += (a0 + p.s1 * demandCapped - vco2Aer) / (1.25 * p.tauO2); // CO2 stores slow VCO2 kinetics
    // CO2 from buffering: grows with VO2 above the anaerobic threshold and with the anaerobic share of
    // the energy demand that O2 delivery cannot meet (demand at normal efficiency minus supplied VO2).
    // Both start at the anaerobic threshold, so VCO2 leaves its lower slope at that VO2 and not later.
    if (phase === PHASE.RECOVERY) excess -= excess / 90;
    else if (wrAT != null) {
      const deficit = Math.max(0, p.vo2Unloaded + p.slopeBelow * wr - demandCapped);
      excess = p.kx * (Math.max(0, vo2 - p.vo2AT) + 0.6 * deficit);
    }
    const vco2 = vco2Aer + excess;
    if (tRCP == null && phase === PHASE.RAMP && vo2 >= vo2RCP) tRCP = t;

    // PaCO2 set point
    let pa;
    if (phase === PHASE.REST) pa = p.paco2Rest;
    else if (phase === PHASE.RECOVERY) pa = paEnd;
    else {
      // usually PaCO2 settles at its exercise set point within a minute; with progressive hyperventilation
      // (pulmonary vascular disease, SUN-2001) it moves toward that set point in proportion to work
      pa = p.paco2Progressive
        ? p.paco2Rest + (p.paco2Ex - p.paco2Rest) * clamp01((vo2 - p.vo2Rest) / (p.cap - p.vo2Rest))
        : p.paco2Ex + (p.paco2Rest - p.paco2Ex) * Math.exp(-(t - rest) / 60);
      if (vo2 > vo2RCP) pa -= p.rcpDrop * clamp01((vo2 - vo2RCP) / Math.max(50, p.cap - vo2RCP));
      paEnd = pa;
    }

    // oscillatory ventilation fades with work
    const frac = clamp01((vo2 - p.vo2Rest) / (p.cap - p.vo2Rest));
    const osc = p.eovAmp > 0 && phase !== PHASE.RECOVERY
      ? 1 + p.eovAmp * (1 - frac) * Math.sin(2 * Math.PI * t / p.eovPeriod) : 1;

    // ventilation and breathing pattern (fixed-point on VT)
    const fracEx = phase === PHASE.REST ? 0 : frac;
    let veDem = veRest, vdvt = vdvtOf(vt, fracEx), icDyn = p.icRest;
    for (let k = 0; k < 6; k++) {
      vdvt = vdvtOf(vt, fracEx);
      veDem = osc * 863 * (vco2 / 1000) / (pa * (1 - vdvt));
      icDyn = p.icRest - p.dhPer10 * Math.max(0, veDem - veRest) / 10;
      const vtCap = Math.min(vtMax, 0.9 * icDyn);
      const target = Math.max(p.vtRest * 0.9, vtCap);
      vt = p.vtRest + (target - p.vtRest) * (1 - Math.exp(-Math.max(0, veDem - veRest) / veK));
    }
    const ve = softmin(veDem, p.veCap, ventCapSoft);
    const paAct = 863 * (vco2 / 1000) / (ve * (1 - vdvt));
    const f = ve / vt;

    // end-tidal gases
    const vco2Swing = clamp01((vco2 - vco2Rest) / (2500 - vco2Rest));
    const anat = (0.13 + 0.06 * vt) / vt;
    const dil = Math.min(0.5, 0.6 * vdAlvAt(fracEx) / (1 - anat));
    const petco2 = (paAct - 2.5 + 6.5 * vco2Swing) * (1 - dil);
    const r = vco2 / vo2;
    const peto2 = PIO2 - petco2 * (FIO2 + (1 - FIO2) / r);

    const spo2 = p.spo2Rest - p.spo2Drop * Math.pow(frac, 1.4);
    const hrTarget = heartRateFor(vo2, p);
    hr += (hrTarget - hr) / (phase === PHASE.RECOVERY ? 45 : 12);

    s.t.push(t); s.phase.push(phase); s.wr.push(wr); s.vo2.push(vo2); s.vco2.push(vco2); s.ve.push(ve);
    s.vt.push(vt); s.f.push(f); s.paco2.push(paAct); s.petco2.push(petco2); s.peto2.push(peto2);
    s.spo2.push(spo2); s.hr.push(hr); s.ic.push(icDyn); s.vdvt.push(vdvt); s.veDemand.push(veDem);

    // stopping rules (ramp only)
    if (phase === PHASE.RAMP && tEnd == null) {
      if (veDem > p.veCap * 1.02) ventOverload++;
      const circulatory = demand >= p.cap + p.slopeAbove * rampWPerMin * 0.6;
      if (circulatory || ventOverload >= 25 || t - tRamp0 >= maxRamp) {
        tEnd = t + 1;
        stopReason = ventOverload >= 25 ? 'ventilatory' : circulatory ? 'capacity' : 'time';
      }
    }
  }
  return { series: s, tRamp0, tEnd, tAT, tRCP, stopReason, rampWPerMin, vo2RCP };
}

/**
 * Choose the ramp rate (W/min, multiple of 5) that gives a ramp phase closest to 10 min, as
 * recommended for incremental tests of 8 to 12 min.
 */
export function simulateWithRamp(p) {
  let best = null;
  for (const ramp of [5, 10, 15, 20, 25, 30, 35, 40]) {
    const run = simulate(p, ramp);
    const dur = (run.tEnd - run.tRamp0) / 60;
    const score = Math.abs(dur - 10);
    if (!best || score < best.score) best = { score, run };
  }
  return best.run;
}
