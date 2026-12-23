/**
 * Summary measurements computed from the breath-by-breath data, the way a laboratory would compute
 * them: 10-s time bins for graph-derived quantities, a 30-s average at end exercise for peak values
 * (W6e-C6-PEAK), regression slopes, and a two-segment V-slope fit for the anaerobic threshold.
 * The summary never reads the model's hidden parameters; it sees only what a learner sees.
 */
import { PHASE } from './model.js';

function linreg(xs, ys) {
  const n = xs.length;
  if (n < 2) return { slope: NaN, intercept: NaN, sse: Infinity };
  let sx = 0, sy = 0;
  for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; }
  const mx = sx / n, my = sy / n;
  let sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); }
  const slope = sxy / sxx, intercept = my - slope * mx;
  let sse = 0;
  for (let i = 0; i < n; i++) sse += (ys[i] - (intercept + slope * xs[i])) ** 2;
  return { slope, intercept, sse };
}

/** Average breaths into fixed time bins. */
export function binBreaths(breaths, width = 10) {
  const bins = new Map();
  for (const b of breaths) {
    const k = Math.floor(b.t / width);
    if (!bins.has(k)) bins.set(k, []);
    bins.get(k).push(b);
  }
  const out = [];
  for (const [k, list] of [...bins.entries()].sort((a, b) => a[0] - b[0])) {
    const mean = (key) => list.reduce((acc, b) => acc + b[key], 0) / list.length;
    const vo2 = mean('vo2'), vco2 = mean('vco2'), ve = mean('ve');
    out.push({
      t: (k + 0.5) * width, phase: list[list.length - 1].phase, wr: mean('wr'), vo2, vco2, ve,
      hr: mean('hr'), petco2: mean('petco2'), peto2: mean('peto2'), vt: mean('vt'), spo2: mean('spo2'),
      veVco2: ve / (vco2 / 1000), veVo2: ve / (vo2 / 1000), r: vco2 / vo2,
    });
  }
  return out;
}

/**
 * Two-segment V-slope fit on binned VCO2 vs VO2. Returns the VO2 at the break, or null when no
 * convincing break exists (the anaerobic threshold is then "not determined").
 */
export function vSlope(bins) {
  if (bins.length < 7) return null;
  const xs = bins.map((b) => b.vo2), ys = bins.map((b) => b.vco2);
  const range = Math.max(...xs) - Math.min(...xs);
  let best = null;
  for (let k = 3; k <= bins.length - 3; k++) {
    const a = linreg(xs.slice(0, k), ys.slice(0, k));
    const b = linreg(xs.slice(k), ys.slice(k));
    const sse = a.sse + b.sse;
    if (!best || sse < best.sse) best = { k, a, b, sse };
  }
  if (!best) return null;
  const { a, b } = best;
  if (!(a.slope > 0.7 && a.slope < 1.25 && b.slope - a.slope >= 0.15)) return null;
  const xi = (b.intercept - a.intercept) / (a.slope - b.slope);
  const lo = Math.min(...xs), hi = Math.max(...xs);
  const vo2 = xi > lo && xi < hi ? xi : xs[best.k];
  // a break in the last tenth of the range cannot be separated from end-exercise noise
  if ((vo2 - lo) / range > 0.9 || (vo2 - lo) / range < 0.1) return null;
  return { vo2, s1: a.slope, s2: b.slope, i1: a.intercept, i2: b.intercept };
}

/** Limits of the respiratory compensation search: seconds, and the evidence cut described in docs/MODEL.md. */
export const RCP_RULE = Object.freeze({ minAfterAT: 60, minBeforeEnd: 30, minBins: 9, minEvidence: 8 });

/** Least-squares fit of y = a + b x + c max(0, x - xb), a line that changes slope at xb. */
function hingeFit(xs, ys, xb) {
  // regress y and the hinge term on x, then the y residuals on the hinge residuals
  const h = xs.map((x) => Math.max(0, x - xb));
  const fy = linreg(xs, ys), fh = linreg(xs, h);
  let shh = 0, shy = 0;
  for (let i = 0; i < xs.length; i++) {
    const rh = h[i] - (fh.intercept + fh.slope * xs[i]);
    shh += rh * rh;
    shy += rh * (ys[i] - (fy.intercept + fy.slope * xs[i]));
  }
  const change = shy / shh;
  return { before: fy.slope - change * fh.slope, change, sse: fy.sse - change * shy };
}

/**
 * Respiratory compensation point (BEAVER-1986, KEIR-2022): the one time after the anaerobic threshold at
 * which VE/VCO2 turns up and PETCO2 starts to fall together. Both are fitted against time with a shared
 * break. A steady drift, as when VD/VT rises or PaCO2 falls with work in pulmonary vascular disease, is
 * fitted by a straight line and so gives no point.
 * @param {object[]} ramp 10-s bins of the ramp
 * @param {number} tAT    time of the anaerobic threshold, s
 * @param {number} tEnd   end of exercise, s
 * @returns {object|null} the bin at the break, or null (not determined)
 */
export function respiratoryCompensation(ramp, tAT, tEnd) {
  const w = ramp.filter((b) => b.t >= tAT && b.t < tEnd);
  if (w.length < RCP_RULE.minBins) return null;
  const xs = w.map((b) => b.t / 60);
  const ratio = w.map((b) => b.veVco2), pet = w.map((b) => b.petco2);
  const lineSse = [linreg(xs, ratio).sse, linreg(xs, pet).sse];
  let best = null;
  for (let k = 2; k < w.length - 1; k++) {
    if (w[k].t < tAT + RCP_RULE.minAfterAT || w[k].t > tEnd - RCP_RULE.minBeforeEnd) continue;
    const r = hingeFit(xs, ratio, xs[k]), p = hingeFit(xs, pet, xs[k]);
    if (!(r.change > 0 && p.change < 0)) continue;
    const evidence = w.length * (Math.log(lineSse[0] / r.sse) + Math.log(lineSse[1] / p.sse));
    if (!best || evidence > best.evidence) best = { evidence, r, p, bin: w[k] };
  }
  if (!best || best.evidence <= RCP_RULE.minEvidence) return null;
  const rises = best.r.before + best.r.change > 0, falls = best.p.before + best.p.change < 0;
  return rises && falls ? best.bin : null;
}

/**
 * @param {object[]} breaths
 * @param {object} ctx { tRamp0, tEnd, mvv, pred:{peakVO2, peakHR, o2Pulse}, weightKg, ramp, withholdRcp }
 *   withholdRcp: report the respiratory compensation point as not determined (set by case.js)
 */
export function summarize(breaths, ctx) {
  const bins = binBreaths(breaths, 10);
  const ex = bins.filter((b) => b.phase === PHASE.UNLOADED || b.phase === PHASE.RAMP);
  const ramp = bins.filter((b) => b.phase === PHASE.RAMP);
  const peakB = breaths.filter((b) => b.phase === PHASE.RAMP && b.t >= ctx.tEnd - 30);
  const sum = (list, k) => list.reduce((a, b) => a + b[k], 0);
  const peakVO2 = sum(peakB, 'vo2') / peakB.length;
  const peakVCO2 = sum(peakB, 'vco2') / peakB.length;
  const peakVE = sum(peakB, 've') / peakB.length;
  const peakHR = sum(peakB, 'hr') / peakB.length;
  const peakVT = sum(peakB, 'vt') / peakB.length;
  const peakF = sum(peakB, 'f') / peakB.length;
  const peakWR = (ctx.tEnd - ctx.tRamp0) * ctx.ramp / 60;
  const unloadedB = breaths.filter((b) => b.phase === PHASE.UNLOADED && b.t >= ctx.tRamp0 - 60);
  const unloadedVO2 = sum(unloadedB, 'vo2') / unloadedB.length;

  // ΔVO2/ΔWR: regression after the kinetic delay (W6e-C7-WR)
  const slopeBins = ramp.filter((b) => b.t >= ctx.tRamp0 + 60);
  const wrFit = linreg(slopeBins.map((b) => b.wr), slopeBins.map((b) => b.vo2));
  const vo2wr = wrFit.slope;

  // VE/VCO2 nadir (30-s rolling)
  let nadir = Infinity;
  for (let i = 0; i + 2 < ex.length; i++) {
    const w = ex.slice(i, i + 3);
    const v = sum(w, 've') / (sum(w, 'vco2') / 1000);
    if (v < nadir) nadir = v;
  }
  // anaerobic threshold by V-slope on 20-s averages of the whole ramp, then the respiratory compensation
  // point after it. The V-slope is not refitted on the data before that point: the modelled VCO2 has no
  // further rise from hyperventilation, and in simulation the shorter fit placed the break less accurately.
  const nearestBin = (vo2) => ramp.reduce((best, b) => (Math.abs(b.vo2 - vo2) < Math.abs(best.vo2 - vo2) ? b : best), ramp[0]);
  const vs = vSlope(binBreaths(breaths, 20).filter((b) => b.phase === PHASE.RAMP
    || (b.phase === PHASE.UNLOADED && b.t > ctx.tRamp0 - 60)));
  const atBin = vs ? nearestBin(vs.vo2) : null;
  const rcp = atBin && !ctx.withholdRcp ? respiratoryCompensation(ramp, atBin.t, ctx.tEnd) : null;
  const slopeRegion = ex.filter((b) => !rcp || b.t < rcp.t);
  const veFit = linreg(slopeRegion.map((b) => b.vco2 / 1000), slopeRegion.map((b) => b.ve));
  const veVco2Slope = veFit.slope;

  const restB = breaths.filter((b) => b.phase === PHASE.REST);
  const spo2Rest = Math.round(sum(restB, 'spo2') / restB.length);
  const spo2Min = Math.round(Math.min(...ex.map((b) => b.spo2)));

  return {
    peakVO2, peakVO2Pct: 100 * peakVO2 / ctx.pred.peakVO2, peakVO2PerKg: peakVO2 / ctx.weightKg,
    peakVCO2, peakRER: peakVCO2 / peakVO2, peakWR, unloadedVO2,
    vo2wr, vo2wrIntercept: wrFit.intercept,
    atVO2: vs ? vs.vo2 : null, atPctPred: vs ? 100 * vs.vo2 / ctx.pred.peakVO2 : null,
    atTime: atBin ? atBin.t : null, vSlopeS1: vs ? vs.s1 : null, vSlopeS2: vs ? vs.s2 : null,
    vSlopeI1: vs ? vs.i1 : null, vSlopeI2: vs ? vs.i2 : null,
    petco2AtAT: atBin ? atBin.petco2 : null,
    rcpTime: rcp ? rcp.t : null,
    peakHR, hrReserve: ctx.pred.peakHR - peakHR, peakHRPct: 100 * peakHR / ctx.pred.peakHR,
    peakO2Pulse: peakVO2 / peakHR, peakO2PulsePct: 100 * (peakVO2 / peakHR) / ctx.pred.o2Pulse,
    peakVE, mvv: ctx.mvv, breathingReserve: ctx.mvv - peakVE, breathingReservePct: 100 * (ctx.mvv - peakVE) / ctx.mvv,
    peakVT, peakF,
    veVco2Nadir: nadir, veVco2Slope, veVco2Intercept: veFit.intercept,
    veVco2SlopeMaxVCO2: Math.max(...slopeRegion.map((b) => b.vco2)),
    spo2Rest, spo2Min,
    exerciseMinutes: (ctx.tEnd - ctx.tRamp0) / 60,
  };
}
