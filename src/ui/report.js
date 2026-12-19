/**
 * Laboratory-style summary report: rest, anaerobic threshold and peak columns with predicted values and
 * percent of predicted, the layout most exercise systems print. Values are computed from the breaths
 * (rest: last 60 s of rest; anaerobic threshold: 20 s centred on the V-slope break; peak: the 30-s
 * average used in the summary, W6e-C6-PEAK). Pure function so it can be tested.
 */
import { PHASE } from '../core/model.js';
import { predictedSpirometry, veVco2Nadir } from '../core/reference.js';
import { estimatedVdVt } from './panels.js';

function meanPoint(list) {
  if (!list.length) return null;
  const s = (k) => list.reduce((a, b) => a + b[k], 0) / list.length;
  const p = { t: s('t'), wr: s('wr'), vo2: s('vo2'), vco2: s('vco2'), ve: s('ve'), vt: s('vt'), f: s('f'), petco2: s('petco2'), peto2: s('peto2'), hr: s('hr'), spo2: s('spo2') };
  p.r = p.vco2 / p.vo2; p.veVo2 = p.ve / (p.vo2 / 1000); p.veVco2 = p.ve / (p.vco2 / 1000); p.o2p = p.vo2 / p.hr;
  p.vdvt = estimatedVdVt(p);
  return p;
}

/**
 * @param {object} c case
 * @param {{ showAT?: boolean }} opts the anaerobic threshold column stays hidden until the learner has answered that step
 */
export function reportTable(c, opts = {}) {
  const b = c.breaths, pr = c.protocol, m = c.summary, d = c.demographics, sp = c.spirometry;
  const rest = meanPoint(b.filter((x) => x.phase === PHASE.REST && x.t >= pr.rest - 60));
  const peak = meanPoint(b.filter((x) => x.phase === PHASE.RAMP && x.t >= pr.tEnd - 30));
  const atPt = m.atTime == null ? null : meanPoint(b.filter((x) => Math.abs(x.t - m.atTime) <= 10));
  const at = opts.showAT ? atPt : undefined;
  const kg = d.weightKg;
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`;
  const n0 = (v) => (v == null ? '' : String(Math.round(v)));
  const n1 = (v) => (v == null ? '' : v.toFixed(1));
  const n2 = (v) => (v == null ? '' : v.toFixed(2));
  const pct = (v, p) => (v == null || !p ? '' : String(Math.round(100 * v / p)));
  const col = (fn, f) => ({ rest: rest ? f(fn(rest)) : '', at: at === undefined ? '…' : at ? f(fn(at)) : 'nd', peak: peak ? f(fn(peak)) : '' });
  const nad = veVco2Nadir(d);
  const row = (group, label, fn, f, pred, predFmt = f) => ({
    group, label, ...col(fn, f), pred: pred == null ? '' : predFmt(pred), pctPred: pred == null || !peak ? '' : pct(fn(peak), pred),
  });
  const rows = [
    { group: 'Work', label: 'Exercise time (min:s)', rest: '', at: at === undefined ? '…' : at ? mmss(at.t - pr.tRamp0) : 'nd', peak: mmss(pr.tEnd - pr.tRamp0), pred: '', pctPred: '' },
    row('Work', 'WR (W)', (p) => p.wr, n0, null),
    row('Oxygen uptake', 'VO2 (mL/min)', (p) => p.vo2, n0, c.pred.peakVO2),
    row('Oxygen uptake', 'VO2 (mL/kg/min)', (p) => p.vo2 / kg, n1, c.pred.peakVO2 / kg),
    row('Oxygen uptake', 'VCO2 (mL/min)', (p) => p.vco2, n0, null),
    row('Oxygen uptake', 'RER', (p) => p.r, n2, null),
    row('Ventilation', 'VE (L/min)', (p) => p.ve, n1, sp.mvv, (v) => `${Math.round(v)} (MVV)`),
    row('Ventilation', 'VT (L)', (p) => p.vt, n2, null),
    row('Ventilation', 'f (breaths/min)', (p) => p.f, n0, null),
    row('Ventilation', 'Breathing reserve (%)', (p) => 100 * (sp.mvv - p.ve) / sp.mvv, n0, null),
    row('Gas exchange', 'VE/VO2', (p) => p.veVo2, n0, null),
    row('Gas exchange', 'VE/VCO2', (p) => p.veVco2, n0, null),
    row('Gas exchange', 'PETO2 (mmHg)', (p) => p.peto2, n0, null),
    row('Gas exchange', 'PETCO2 (mmHg)', (p) => p.petco2, n0, null),
    row('Gas exchange', 'VD/VT (est)', (p) => p.vdvt, n2, null),
    row('Cardiac', 'HR (beats/min)', (p) => p.hr, n0, c.pred.peakHR),
    row('Cardiac', 'O2 pulse (mL/beat)', (p) => p.o2p, n1, c.pred.o2Pulse),
    row('Cardiac', 'SpO2 (%)', (p) => p.spo2, n0, null),
  ];
  // predicted VE/VCO2 refers to its lowest value, which is reported on the anaerobic threshold column
  rows.find((r) => r.label === 'VE/VCO2').pred = `${n0(nad.mean)} (lowest)`;
  rows.find((r) => r.label === 'VE/VCO2').pctPred = '';

  const gli = predictedSpirometry(d);
  const spiro = [
    { label: 'FEV1 (L)', pred: gli.fev1, lln: gli.fev1Lln, meas: sp.fev1 },
    { label: 'FVC (L)', pred: gli.fvc, lln: gli.fvcLln, meas: sp.fvc },
  ].map((r) => ({ label: r.label, pred: n2(r.pred), lln: n2(r.lln), meas: n2(r.meas), pctPred: pct(r.meas, r.pred) }));
  spiro.push({ label: 'FEV1/FVC', pred: n2(gli.fev1 / gli.fvc), lln: '', meas: n2(sp.ratio), pctPred: '' });
  spiro.push({ label: 'MVV, FEV1 × 40 (L/min)', pred: n0(gli.fev1 * 40), lln: '', meas: n0(sp.mvv), pctPred: pct(sp.mvv, gli.fev1 * 40) });

  return {
    header: {
      age: d.age, sex: d.sex, heightCm: d.heightCm, weightKg: d.weightKg, bmi: d.weightKg / (d.heightCm / 100) ** 2,
      protocol: `Cycle ergometer, ramp ${pr.rampWPerMin} W/min`, code: c.code,
      atPctPredPeak: at ? 100 * at.vo2 / c.pred.peakVO2 : null,
    },
    spiro, rows,
  };
}
