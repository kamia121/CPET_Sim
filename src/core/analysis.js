/**
 * Summary measurements computed from the breath-by-breath data, the way a laboratory would compute
 * them: 10-s time bins for graph-derived quantities, a 30-s average at end exercise for peak values
 * (W6e-C6-PEAK), regression slopes, and a modified V-slope fit for the anaerobic threshold.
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

/** VO2 at any time from a local linear fit to the bins within `half` seconds (removes breath-to-breath noise). */
function smoothedVo2(bins, half = 40) {
  return (t) => {
    const near = bins.filter((b) => Math.abs(b.t - t) < half);
    const w = near.map((b) => 1 - ((b.t - t) / half) ** 2);
    const sum = (f) => near.reduce((acc, b, i) => acc + w[i] * f(b), 0);
    const s0 = sum(() => 1), s1 = sum((b) => b.t - t), s2 = sum((b) => (b.t - t) ** 2);
    const y0 = sum((b) => b.vo2), y1 = sum((b) => (b.t - t) * b.vo2);
    return (s2 * y0 - s1 * y1) / (s0 * s2 - s1 * s1);
  };
}

/**
 * Limits of the anaerobic threshold search. s1 and s1Sd: below the anaerobic threshold VCO2 rises about
 * one for one with VO2 (SUE-1988), so the lower slope is held near 1. noise is the usual relative scatter of a
 * 10-s VCO2 average. Times in s.
 */
export const AT_RULE = Object.freeze({ afterStart: 60, beforeEnd: 60, s1: 1, s1Sd: 0.05, noise: 0.02, minEvidence: 10 });

/**
 * Anaerobic threshold by a modified V-slope (BEAVER-1986, SUE-1988): the time at which VCO2 starts to
 * rise faster than the VO2-dependent line. VCO2 = a + s1 x VO2 + c x (time after the break), with s1 held
 * near 1. The break is placed in time because VO2 may barely rise near the end of a test limited by O2
 * transport, and a break placed on VO2 is then poorly defined.
 * @param {object[]} ramp 10-s bins of the ramp
 * @returns {object|null} time, VO2 at the break and the two V-slope lines, or null (not determined)
 */
export function vSlope(ramp, tStart, tEnd) {
  if (ramp.length < 12) return null;
  const at = smoothedVo2(ramp);
  const xs = ramp.map((b) => at(b.t)), ys = ramp.map((b) => b.vco2);
  // weighted by 1 / VCO2, so that a residual is a fraction of VCO2
  const n = ramp.length, w = ys.map((y) => 1 / y);
  const dot = (p, q) => p.reduce((acc, v, i) => acc + v * q[i], 0);
  // remove the intercept from any column
  const one = w, oo = dot(one, one);
  const centre = (col) => { const v = col.map((x, i) => x * w[i]), k = dot(v, one) / oo; return v.map((x, i) => x - k * one[i]); };
  const x = centre(xs), y = centre(ys);
  const lambda = (AT_RULE.noise / AT_RULE.s1Sd) ** 2;
  const sxx = dot(x, x) + lambda, sxy = dot(x, y) + lambda * AT_RULE.s1, syy = dot(y, y) + lambda * AT_RULE.s1 ** 2;
  const line = syy - sxy ** 2 / sxx;
  let best = null;
  for (let t = tStart + AT_RULE.afterStart; t <= tEnd - AT_RULE.beforeEnd; t += 5) {
    const h = centre(ramp.map((b) => Math.max(0, b.t - t)));
    const shh = dot(h, h), sxh = dot(x, h), shy = dot(h, y), det = sxx * shh - sxh ** 2;
    const s1 = (sxy * shh - shy * sxh) / det, c = (shy * sxx - sxy * sxh) / det;
    const sse = syy - s1 * sxy - c * shy;
    if (c > 0 && (!best || sse < best.sse)) best = { t, s1, c, sse };
  }
  if (!best || n * Math.log(line / best.sse) <= AT_RULE.minEvidence) return null;
  // the lines drawn on the V-slope graph: the fitted lower line, and the upper line through the break
  const { t, s1, c } = best, vo2 = at(t);
  const i1 = dot(ys.map((v, i) => (v - s1 * xs[i] - c * Math.max(0, ramp[i].t - t)) * w[i]), one) / oo;
  const y0 = i1 + s1 * vo2;
  let num = 0, den = 0;
  ramp.forEach((b, i) => { if (b.t > t) { num += (xs[i] - vo2) * (ys[i] - y0); den += (xs[i] - vo2) ** 2; } });
  const s2 = num / den;
  return { t, vo2, s1, s2, i1, i2: y0 - s2 * vo2 };
}

/**
 * Limits of the respiratory compensation search: seconds, and the evidence cut described in docs/MODEL.md.
 * jumpMargin, jumpRatio (VE/VCO2), jumpPetco2 (mmHg) and jumpSpo2 (points) set how clear and how large an abrupt jump must be.
 */
export const RCP_RULE = Object.freeze({ minAfterAT: 60, minBeforeEnd: 30, minBins: 9, minEvidence: 8, jumpMargin: 5, jumpRatio: 2.5, jumpPetco2: 1.5, jumpSpo2: 3 });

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

/** Least-squares fit of y = a + b x + c (x >= xb), a line with a jump at xb. */
function jumpFit(xs, ys, xb) {
  const h = xs.map((x) => (x >= xb ? 1 : 0));
  const fy = linreg(xs, ys), fh = linreg(xs, h);
  let shh = 0, shy = 0;
  for (let i = 0; i < xs.length; i++) {
    const rh = h[i] - (fh.intercept + fh.slope * xs[i]);
    shh += rh * rh;
    shy += rh * (ys[i] - (fy.intercept + fy.slope * xs[i]));
  }
  return { jump: shy / shh, sse: fy.sse - shy * shy / shh };
}

/**
 * Respiratory compensation point (BEAVER-1986, KEIR-2022): the one time after the anaerobic threshold at
 * which VE/VCO2 turns up and PETCO2 starts to fall together. Both are fitted against time with a shared
 * break. A steady drift, as when VD/VT rises or PaCO2 falls with work in pulmonary vascular disease, is
 * fitted by a straight line and so gives no point. An abrupt jump in both gives no point either (abrupt).
 * @param {object[]} ramp 10-s bins of the ramp
 * @param {number} tAT    time of the anaerobic threshold, s
 * @param {number} tEnd   end of exercise, s
 * @returns {{ bin: object|null, jump: object|null }} the bin at the break, or null (not determined), and the
 *   bin of an abrupt jump: VE/VCO2 steps up while PETCO2 and SpO2 step down, as when a right-to-left shunt opens
 *   (SUN-2002), and a line with a step fits better than a change in slope
 */
export function ventilatoryBreak(ramp, tAT, tEnd) {
  const w = ramp.filter((b) => b.t >= tAT && b.t < tEnd);
  const none = { bin: null, jump: null };
  if (w.length < RCP_RULE.minBins) return none;
  const xs = w.map((b) => b.t / 60);
  const ratio = w.map((b) => b.veVco2), pet = w.map((b) => b.petco2), sat = w.map((b) => b.spo2);
  const lineSse = [linreg(xs, ratio).sse, linreg(xs, pet).sse];
  const evidenceOf = (a, b) => w.length * (Math.log(lineSse[0] / a) + Math.log(lineSse[1] / b));
  let best = null, jump = null;
  for (let k = 2; k < w.length - 1; k++) {
    const step = [jumpFit(xs, ratio, xs[k]), jumpFit(xs, pet, xs[k])], stepEvidence = evidenceOf(step[0].sse, step[1].sse);
    if (step[0].jump >= RCP_RULE.jumpRatio && step[1].jump <= -RCP_RULE.jumpPetco2
      && jumpFit(xs, sat, xs[k]).jump <= -RCP_RULE.jumpSpo2 && !(stepEvidence <= jump?.evidence)) jump = { evidence: stepEvidence, bin: w[k] };
    if (w[k].t < tAT + RCP_RULE.minAfterAT || w[k].t > tEnd - RCP_RULE.minBeforeEnd) continue;
    const r = hingeFit(xs, ratio, xs[k]), p = hingeFit(xs, pet, xs[k]);
    if (!(r.change > 0 && p.change < 0)) continue;
    const evidence = evidenceOf(r.sse, p.sse);
    if (!best || evidence > best.evidence) best = { evidence, r, p, bin: w[k] };
  }
  if (jump && jump.evidence > Math.max(best?.evidence ?? 0, RCP_RULE.minEvidence) + RCP_RULE.jumpMargin) return { bin: null, jump: jump.bin };
  if (!best || best.evidence <= RCP_RULE.minEvidence) return none;
  const rises = best.r.before + best.r.change > 0, falls = best.p.before + best.p.change < 0;
  return rises && falls ? { bin: best.bin, jump: null } : none;
}

/** The respiratory compensation point alone: the bin at the break, or null (not determined). */
export const respiratoryCompensation = (ramp, tAT, tEnd) => ventilatoryBreak(ramp, tAT, tEnd).bin;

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
  // anaerobic threshold by the modified V-slope on the whole ramp, then the respiratory compensation point
  // after it. The V-slope is not refitted on the data before that point: the modelled VCO2 has no further
  // rise from hyperventilation, and in simulation the shorter fit placed the break less accurately.
  // When VE/VCO2, PETCO2 and SpO2 jump together, VCO2 jumps too, and the anaerobic threshold is read before that.
  let vs = vSlope(ramp, ctx.tRamp0, ctx.tEnd);
  const jump = vs && ventilatoryBreak(ramp, ctx.tRamp0 + AT_RULE.afterStart, ctx.tEnd).jump;
  if (jump) vs = vSlope(ramp.filter((b) => b.t < jump.t), ctx.tRamp0, jump.t) ?? vs;
  const atBin = vs ? ramp.reduce((best, b) => (Math.abs(b.t - vs.t) < Math.abs(best.t - vs.t) ? b : best), ramp[0]) : null;
  const rcp = vs && !jump && !ctx.withholdRcp ? respiratoryCompensation(ramp, vs.t, ctx.tEnd) : null;
  const slopeEnd = (jump ?? rcp)?.t ?? Infinity;
  const slopeRegion = ex.filter((b) => b.t < slopeEnd);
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
    atTime: vs ? vs.t : null, vSlopeS1: vs ? vs.s1 : null, vSlopeS2: vs ? vs.s2 : null,
    vSlopeI1: vs ? vs.i1 : null, vSlopeI2: vs ? vs.i2 : null,
    petco2AtAT: atBin ? atBin.petco2 : null,
    rcpTime: rcp ? rcp.t : null, jumpTime: jump ? jump.t : null,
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
