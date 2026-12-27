/**
 * Writes docs/PARAMETER-RANGES.md from src/core/patterns.js so the documented ranges can never drift
 * from the code. tests/docs.test.mjs fails when the file is stale: run `npm run params` after editing
 * a pattern table.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PATTERNS, PATTERN_IDS } from '../src/core/patterns.js';

const KEYS = ['age', 'femaleP', 'bmi', 'capPct', 'atPct', 'atRelLln', 'slopeBelow', 'slopeAbove', 'tauO2', 'hrRest', 'hrPeakPct',
  'o2pPlateau', 'paco2Rest', 'paco2Ex', 'rcpFrac', 'rcpDrop', 'vdAlv', 'vdAlvRise', 'fev1Pct', 'fvcPct', 'fev1RelFvc', 'icFracVC', 'vtMaxFracVC', 'dhPer10',
  'veCapPctMVV', 'spo2Rest', 'spo2Drop', 'eovAmp', 'eovP', 'hb',
  'restVo2Rel', 'stopFrac', 'ischFrac', 'slopeIsch', 'ischMin', 'o2pFall', 'shuntFrac', 'shunt', 'shuntCo2'];

export function renderTable() {
  const cell = (v) => (v == null ? '—' : Array.isArray(v) ? (v[0] === v[1] ? String(v[0]) : `${v[0]} to ${v[1]}`) : String(v));
  const head = `| Parameter | ${PATTERN_IDS.join(' | ')} |\n| --- |${PATTERN_IDS.map(() => ' --- |').join('')}\n`;
  const rows = KEYS.map((k) => `| ${k} | ${PATTERN_IDS.map((id) => cell(PATTERNS[id][k])).join(' | ')} |`).join('\n');
  return `# Parameter ranges (generated)\n\nGenerated from \`src/core/patterns.js\` by \`npm run params\`. Do not edit by hand. Units and meanings are in the header of \`src/core/patterns.js\`; the reason for each range is in \`docs/PARAMETERS.md\`.\n\n${head}${rows}\n`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  fs.writeFileSync(path.join(import.meta.dirname, '..', 'docs', 'PARAMETER-RANGES.md'), renderTable());
  console.log('docs/PARAMETER-RANGES.md written');
}
