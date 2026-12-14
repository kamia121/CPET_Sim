/**
 * Pattern check: builds many cases per pattern and reports how often each key step takes each value.
 * Used by tests/patterns.test.mjs and runnable by hand: `npm run check` (optionally a seed count).
 * A pattern is coherent when its defining steps take the expected value in nearly every case.
 */
import { buildCase } from '../src/core/case.js';
import { PATTERN_IDS } from '../src/core/patterns.js';

export function patternRates(pattern, n = 40, seed0 = 1000) {
  const counts = {};
  const nums = { peakVO2Pct: [], atPctPred: [], veVco2Nadir: [], breathingReservePct: [], peakO2PulsePct: [], peakRER: [], vo2wr: [], hrReserve: [] };
  for (let i = 0; i < n; i++) {
    const c = buildCase({ v: 1, seed: seed0 + i, pattern });
    for (const s of c.key) {
      if (s.id === 'pattern') continue;
      counts[s.id] ??= {};
      counts[s.id][s.answer] = (counts[s.id][s.answer] || 0) + 1;
    }
    for (const k of Object.keys(nums)) if (c.summary[k] != null) nums[k].push(c.summary[k]);
  }
  const rate = {};
  for (const [id, m] of Object.entries(counts)) {
    rate[id] = {};
    for (const [v, k] of Object.entries(m)) rate[id][v] = k / n;
  }
  const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
  const med = Object.fromEntries(Object.entries(nums).map(([k, a]) => [k, median(a)]));
  return { rate, median: med };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const n = Number(process.argv[2] || 40);
  for (const p of PATTERN_IDS) {
    const { rate, median } = patternRates(p, n);
    console.log(`\n${p} (n=${n})`);
    for (const [id, r] of Object.entries(rate)) console.log(`  ${id.padEnd(8)} ${Object.entries(r).map(([v, x]) => `${v} ${(100 * x).toFixed(0)}%`).join(', ')}`);
    console.log('  medians', Object.entries(median).map(([k, v]) => `${k}=${v == null ? '—' : v.toFixed(k === 'peakRER' ? 2 : 1)}`).join(' '));
  }
}
