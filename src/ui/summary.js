/**
 * Rows of the summary table: measured value, reference or limit, and whether it is outside the limit.
 * Pure function so it can be tested; flags use the same limits as the key (src/core/key.js).
 */
import { HB_LLN, LIMITS, anaerobicThresholdPctPred, idealWeightKg, unloadedVO2ForWeight, veVco2Nadir, veVco2Slope } from '../core/reference.js';

export function summaryRows(c) {
  const m = c.summary, d = c.demographics, p = c.pred;
  const at = anaerobicThresholdPctPred(d);
  const nad = veVco2Nadir(d), sl = veVco2Slope(d);
  const r0 = (x) => String(Math.round(x));
  const brLow = m.breathingReserve < LIMITS.breathingReserveLowL.value || m.breathingReservePct < LIMITS.breathingReserveLowPct.value;
  const hbLln = HB_LLN[d.sex].value;
  return [
    { label: 'Hb (g/dL)', value: c.vignette.hb, ref: `≥ ${hbLln}`, flag: Number(c.vignette.hb) < hbLln },
    { label: 'Peak VO2 (mL/min)', value: `${r0(m.peakVO2)} (${r0(m.peakVO2Pct)}%)`, ref: `${r0(p.peakVO2)}; LLN ${LIMITS.peakVO2LlnPct.value}%`, flag: m.peakVO2Pct < LIMITS.peakVO2LlnPct.value },
    { label: 'Peak VO2 (mL/kg/min)', value: m.peakVO2PerKg.toFixed(1), ref: '', flag: false },
    { label: 'Unloaded cycling VO2 (mL/min)', value: r0(m.unloadedVO2), ref: `about ${r0(unloadedVO2ForWeight(idealWeightKg(d)))} at ideal weight`, flag: false },
    { label: 'Peak work rate (W)', value: r0(m.peakWR), ref: '', flag: false },
    { label: 'ΔVO2/ΔWR (mL/min/W)', value: m.vo2wr.toFixed(1), ref: `10; LLN ${LIMITS.vo2WrSlopeLln.value}`, flag: m.vo2wr < LIMITS.vo2WrSlopeLln.value },
    { label: 'Anaerobic threshold (mL/min)', value: m.atVO2 == null ? 'not determined' : `${r0(m.atVO2)} (${r0(m.atPctPred)}% pred peak VO2)`, ref: `LLN ${r0(at.lln)}% pred peak VO2`, flag: m.atVO2 != null && m.atPctPred < at.lln },
    { label: 'Peak RER', value: m.peakRER.toFixed(2), ref: `≥ ${LIMITS.peakRerAdequate.value} if effort is maximal`, flag: Number(m.peakRER.toFixed(2)) < LIMITS.peakRerAdequate.value },
    { label: 'Peak HR (beats/min)', value: `${r0(m.peakHR)} (${r0(m.peakHRPct)}%)`, ref: r0(p.peakHR), flag: false },
    { label: 'Heart rate reserve (beats/min)', value: r0(m.hrReserve), ref: `< ${LIMITS.hrReserveHigh.value}`, flag: Math.round(m.hrReserve) > LIMITS.hrReserveHigh.value },
    { label: 'Peak O2 pulse (mL/beat)', value: `${m.peakO2Pulse.toFixed(1)} (${r0(m.peakO2PulsePct)}%)`, ref: `${p.o2Pulse.toFixed(1)}; LLN ${LIMITS.o2PulseLowPct.value}%`, flag: m.peakO2PulsePct < LIMITS.o2PulseLowPct.value },
    { label: 'Peak VE (L/min)', value: r0(m.peakVE), ref: `MVV ${r0(m.mvv)}`, flag: false },
    { label: 'Breathing reserve (L/min)', value: `${r0(m.breathingReserve)} (${r0(m.breathingReservePct)}%)`, ref: '≥ 15 and ≥ 20%', flag: brLow },
    { label: 'Peak VT (L) / f (breaths/min)', value: `${m.peakVT.toFixed(2)} / ${r0(m.peakF)}`, ref: `IC ${c.spirometry.ic.toFixed(2)}`, flag: false },
    { label: 'Lowest VE/VCO2', value: m.veVco2Nadir.toFixed(1), ref: `≤ ${nad.uln.toFixed(1)}`, flag: m.veVco2Nadir > nad.uln },
    { label: 'VE vs VCO2 slope', value: m.veVco2Slope.toFixed(1), ref: `≤ ${sl.uln.toFixed(1)}`, flag: m.veVco2Slope > sl.uln },
    { label: 'PETCO2 at the anaerobic threshold (mmHg)', value: m.petco2AtAT == null ? '—' : r0(m.petco2AtAT), ref: '', flag: false },
    { label: 'SpO2 rest / lowest (%)', value: `${m.spo2Rest} / ${m.spo2Min}`, ref: `fall < ${LIMITS.spo2DropSignificant.value}`, flag: m.spo2Rest - m.spo2Min >= LIMITS.spo2DropSignificant.value },
  ];
}
