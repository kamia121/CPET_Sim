/**
 * Breath-by-breath sampling of the continuous model with physiologically shaped noise.
 *
 * Breath timing follows the model's breathing frequency with cycle-to-cycle jitter. The main noise
 * source is tidal volume variation: a larger breath carries proportionally more VE, VO2 and VCO2, so
 * the ratios (R, VE/VCO2) scatter less than the absolute values, as in real breath-by-breath data.
 * Resting breaths on the mouthpiece are more irregular than exercise breaths.
 */
import { PHASE } from './model.js';

/**
 * @param {ReturnType<import('./model.js').simulate>} run
 * @param {import('./prng.js').Stream} rng  the "breath-noise" stream
 */
export function sampleBreaths(run, rng) {
  const s = run.series;
  const n = s.t.length;
  const at = (arr, t) => {
    const i = Math.min(n - 2, Math.max(0, Math.floor(t)));
    const w = Math.min(1, Math.max(0, t - i));
    return arr[i] * (1 - w) + arr[i + 1] * w;
  };
  const breaths = [];
  let t = 1.5;
  while (t < n - 1) {
    const i = Math.floor(t);
    const phase = s.phase[i];
    const resting = phase === PHASE.REST;
    const vtSd = resting ? 0.16 : 0.08;
    const indSd = resting ? 0.06 : 0.035;
    const eVT = Math.max(-0.45, rng.normal() * vtSd);
    const ve = at(s.ve, t) * (1 + eVT) * (1 + 0.02 * rng.normal());
    const vt = at(s.vt, t) * (1 + eVT);
    const vo2 = at(s.vo2, t) * (1 + 0.85 * eVT + indSd * rng.normal());
    const vco2 = at(s.vco2, t) * (1 + 0.9 * eVT + indSd * 0.8 * rng.normal());
    const petco2 = at(s.petco2, t) + 0.7 * rng.normal() + 4 * eVT * (resting ? 0.5 : 0.25);
    const r = vco2 / vo2;
    const fio2 = 0.2093, pio2 = fio2 * (760 - 47);
    const peto2 = pio2 - petco2 * (fio2 + (1 - fio2) / r) + 0.8 * rng.normal();
    const hr = at(s.hr, t) + 1.2 * rng.normal();
    const spo2 = Math.min(100, Math.round(at(s.spo2, t) + 0.4 * rng.normal()));
    breaths.push({
      t, phase, wr: at(s.wr, t), vo2, vco2, ve, vt, f: ve / vt, petco2, peto2, hr, spo2,
      r, veVo2: ve / (vo2 / 1000), veVco2: ve / (vco2 / 1000), o2p: vo2 / hr, ic: at(s.ic, t),
    });
    const f = at(s.f, t);
    const jitter = 1 + (resting ? 0.16 : 0.08) * rng.normal();
    t += Math.max(0.9, (60 / f) * Math.max(0.55, jitter));
  }
  return breaths;
}
