/**
 * Learner page: load a case from the URL, show vignette, nine panels and (optionally) the summary
 * table, walk the learner through the interpretation one locked step at a time, then reveal the key.
 * State lives in the URL (?case=1-<seed>[-pattern]) and in memory only.
 */
import { buildCase, decodeDescriptor, GENERATOR_VERSION } from '../core/case.js';
import { PATTERNS, PATTERN_IDS } from '../core/patterns.js';
import { renderPanels } from './panels.js';
import { summaryRows } from './summary.js';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const state = { c: null, step: 0, answers: [], revealed: false };

function randomSeed() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % 1000000;
}

function setUrl(code) {
  const u = new URL(location.href);
  u.searchParams.set('case', code);
  history.replaceState(null, '', u);
}

function load(desc) {
  state.c = buildCase(desc);
  state.step = 0; state.answers = []; state.revealed = false;
  setUrl(state.c.code);
  $('#case-code').value = state.c.code;
  render();
}

function renderVignette(c) {
  const d = c.demographics, s = c.spirometry, v = c.vignette;
  const bmi = d.weightKg / (d.heightCm / 100) ** 2;
  return `<dl class="vignette">
    <div><dt>Patient</dt><dd>${d.age} y ${d.sex === 'M' ? 'man' : 'woman'}, ${d.heightCm} cm, ${d.weightKg} kg (BMI ${bmi.toFixed(1)})</dd></div>
    <div><dt>Indication</dt><dd>${esc(v.indication)}</dd></div>
    <div><dt>Medications</dt><dd>${esc(v.meds)}</dd></div>
    <div><dt>Spirometry</dt><dd>FEV1 ${s.fev1.toFixed(2)} L (${Math.round(s.fev1Pct)}% pred), FVC ${s.fvc.toFixed(2)} L (${Math.round(s.fvcPct)}% pred), FEV1/FVC ${s.ratio.toFixed(2)}, IC ${s.ic.toFixed(2)} L, MVV (FEV1 × 40) ${Math.round(s.mvv)} L/min</dd></div>
    <div><dt>Hb</dt><dd>${v.hb} g/dL</dd></div>
    <div><dt>Protocol</dt><dd>Cycle ergometer: 3 min rest, 3 min unloaded, ramp ${c.protocol.rampWPerMin} W/min, 2 min recovery</dd></div>
    <div><dt>Reason for stopping</dt><dd>${esc(v.stop)}</dd></div>
  </dl>`;
}

function renderSummary(c) {
  const rows = summaryRows(c);
  return `<table class="summary"><thead><tr><th>Measurement</th><th>Value</th><th>Predicted or limit</th><th></th></tr></thead><tbody>${
    rows.map((r) => `<tr><td>${esc(r.label)}</td><td class="num">${esc(r.value)}</td><td class="num">${esc(r.ref)}</td><td class="flag">${r.flag ? '◆' : ''}</td></tr>`).join('')
  }</tbody></table><p class="note">◆ outside the reference limit. Peak values are 30-s averages at end exercise; graphs show every breath.</p>`;
}

function renderSteps(c) {
  const out = [];
  c.key.forEach((s, i) => {
    if (i > state.step) return;
    const answered = state.answers[i] !== undefined;
    const correct = answered && state.answers[i] === s.answer;
    const opts = s.options.map((o) => `<label class="opt${answered && o.value === s.answer ? ' is-answer' : ''}${answered && o.value === state.answers[i] && !correct ? ' is-wrong' : ''}">
      <input type="radio" name="q${i}" value="${esc(o.value)}" ${answered ? 'disabled' : ''} ${state.answers[i] === o.value ? 'checked' : ''}> ${esc(o.label)}</label>`).join('');
    out.push(`<fieldset class="step" data-step="${i}"><legend>${i + 1}. ${esc(s.question)} <span class="panels-hint">panels ${s.panels.length === 9 ? 'all' : s.panels.join(', ')}</span></legend>
      <div class="opts">${opts}</div>
      ${answered ? `<p class="feedback ${correct ? 'ok' : 'bad'}">${correct ? 'Correct.' : `Key: ${esc(s.options.find((o) => o.value === s.answer).label)}.`} ${esc(s.because)}</p>`
        : `<button type="button" class="submit" data-step="${i}">Submit</button>`}
    </fieldset>`);
  });
  if (state.revealed) {
    const score = c.key.filter((s, i) => state.answers[i] === s.answer).length;
    out.push(`<div class="reveal-card"><h3>${esc(c.patternLabel)}</h3><p>${score} of ${c.key.length} steps matched the key. The anaerobic threshold (AT) and respiratory compensation point (RCP) found in the data are now marked on panels 3, 4, 5 and 7.</p>
      <details><summary>Model parameters behind this case</summary>${renderTruth(c)}</details></div>`);
  }
  return out.join('');
}

function renderTruth(c) {
  const p = c.truth.params, pr = c.pred;
  const rows = [
    ['VO2 capacity', `${Math.round(p.cap)} mL/min (${Math.round(100 * p.cap / pr.peakVO2)}% pred)`],
    ['Anaerobic threshold (model)', `${Math.round(p.vo2AT)} mL/min (${Math.round(100 * p.vo2AT / pr.peakVO2)}% pred peak VO2)`],
    ['ΔVO2/ΔWR below / above the anaerobic threshold', `${p.slopeBelow.toFixed(1)} / ${p.slopeAbove.toFixed(1)} mL/min/W`],
    ['VO2 time constant', `${Math.round(p.tauO2)} s`],
    ['Alveolar dead space', `${p.vdAlv.toFixed(2)} × VT`],
    ['PaCO2 rest / exercise', `${p.paco2Rest.toFixed(1)} / ${p.paco2Ex.toFixed(1)} mmHg`],
    ['O2 pulse plateau', p.o2pPlateau == null ? 'none' : `above ${Math.round(100 * p.o2pPlateau)}% of the VO2 range`],
    ['Dynamic hyperinflation', p.dhPer10 > 0 ? `IC falls ${p.dhPer10.toFixed(2)} L per 10 L/min VE` : 'none'],
    ['Oscillatory ventilation', p.eovAmp > 0 ? `±${Math.round(100 * p.eovAmp)}% VE, period ${Math.round(p.eovPeriod)} s` : 'none'],
    ['What ended the test', c.truth.stopReason === 'ventilatory' ? 'ventilatory ceiling' : 'O2 transport or muscle capacity'],
  ];
  return `<table class="truth">${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>`;
}

function render() {
  const c = state.c;
  $('#vignette').innerHTML = renderVignette(c);
  $('#panels').innerHTML = renderPanels(c, { reveal: state.revealed }).map((s) => `<div class="panel-wrap">${s}</div>`).join('');
  $('#summary').innerHTML = renderSummary(c);
  $('#summary-section').hidden = !$('#show-summary').checked;
  $('#steps').innerHTML = renderSteps(c);
}

function submit(i) {
  const chosen = document.querySelector(`input[name="q${i}"]:checked`);
  if (!chosen) return;
  state.answers[i] = chosen.value;
  if (i + 1 < state.c.key.length) state.step = i + 1;
  else state.revealed = true;
  render();
  const next = document.querySelector(`fieldset[data-step="${Math.min(i + 1, state.c.key.length - 1)}"]`);
  if (next && !state.revealed) next.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function init() {
  const sel = $('#pattern');
  sel.innerHTML = `<option value="">Any pattern (hidden)</option>` + PATTERN_IDS.map((id) => `<option value="${id}">${esc(PATTERNS[id].label)}</option>`).join('');
  $('#new-case').addEventListener('click', () => load({ v: GENERATOR_VERSION, seed: randomSeed(), pattern: sel.value || undefined }));
  $('#load-case').addEventListener('click', () => {
    try { load(decodeDescriptor($('#case-code').value)); $('#error').textContent = ''; }
    catch (e) { $('#error').textContent = e.message; }
  });
  $('#show-summary').addEventListener('change', () => { $('#summary-section').hidden = !$('#show-summary').checked; });
  $('#reveal-all').addEventListener('click', () => {
    state.c.key.forEach((s, i) => { if (state.answers[i] === undefined) state.answers[i] = null; });
    state.step = state.c.key.length - 1; state.revealed = true; render();
  });
  $('#steps').addEventListener('click', (e) => {
    const btn = e.target.closest('button.submit');
    if (btn) submit(Number(btn.dataset.step));
  });
  const code = new URL(location.href).searchParams.get('case');
  try { load(code ? decodeDescriptor(code) : { v: GENERATOR_VERSION, seed: randomSeed() }); }
  catch (e) { $('#error').textContent = e.message; load({ v: GENERATOR_VERSION, seed: randomSeed() }); }
}

init();
