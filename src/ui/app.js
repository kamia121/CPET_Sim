/**
 * Learner page: load a case from the URL, show vignette, nine panels and (optionally) the summary
 * table, walk the learner through the interpretation one locked step at a time, then reveal the key.
 * State lives in the URL (?case=1-<seed>[-pattern]) and in memory only.
 */
import { buildCase, decodeDescriptor, GENERATOR_VERSION } from '../core/case.js';
import { isCorrect } from '../core/key.js';
import { PATTERNS, PATTERN_IDS } from '../core/patterns.js';
import { renderPanels, PANEL_DEFS, LAYOUTS, AVERAGING, DEFAULT_AVERAGING, panelsForStep, localizePanels } from './panels.js';
import { reportTable } from './report.js';
import { summaryRows } from './summary.js';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const state = { c: null, step: 0, answers: [], revealed: false };

// display preferences, kept in this browser only
const PREF_KEY = 'cpet-sim-display-2';
const OLD_PREF_KEY = 'cpet-sim-display'; // saved when every breath was the default: keep all but the averaging
const prefs = Object.assign({ layout: 'w6e', custom: [...LAYOUTS.w6e.panels], avg: DEFAULT_AVERAGING, ranges: true, slopes: true, report: false },
  (() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PREF_KEY));
      if (saved) return saved;
      const { avg, ...rest } = JSON.parse(localStorage.getItem(OLD_PREF_KEY)) || {};
      return rest;
    } catch { return {}; }
  })());
const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch { /* storage unavailable */ } };
const currentLayout = () => (prefs.layout === 'custom' ? prefs.custom : (LAYOUTS[prefs.layout] || LAYOUTS.w6e).panels);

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
  }</tbody></table><p class="note">◆ outside the reference limit. Peak values are 30-s averages at end exercise.</p>`;
}

function renderReport(c, showAT) {
  const r = reportTable(c, { showAT });
  const h = r.header;
  const spiro = `<table class="report spiro"><thead><tr><th>Spirometry</th><th>Predicted</th><th>LLN</th><th>Measured</th><th>% pred</th></tr></thead><tbody>${
    r.spiro.map((x) => `<tr><td>${esc(x.label)}</td><td class="num">${x.pred}</td><td class="num">${x.lln}</td><td class="num">${x.meas}</td><td class="num">${x.pctPred}</td></tr>`).join('')}</tbody></table>`;
  let group = '';
  const body = r.rows.map((x) => {
    const g = x.group !== group ? `<tr class="group"><th colspan="6">${esc(x.group)}</th></tr>` : '';
    group = x.group;
    return `${g}<tr><td>${esc(x.label)}</td><td class="num">${x.rest}</td><td class="num">${x.at}</td><td class="num">${x.peak}</td><td class="num">${esc(x.pred)}</td><td class="num">${x.pctPred}</td></tr>`;
  }).join('');
  return `<div class="report-head">${h.age} y ${h.sex === 'M' ? 'man' : 'woman'}, ${h.heightCm} cm, ${h.weightKg} kg (BMI ${h.bmi.toFixed(1)}). ${esc(h.protocol)}. Case ${esc(h.code)}.</div>
    <div class="report-grid">${spiro}
    <table class="report"><thead><tr><th>Exercise</th><th>Rest</th><th>AT</th><th>Peak</th><th>Predicted</th><th>Peak % pred</th></tr></thead><tbody>${body}</tbody></table></div>
    <p class="note">Spirometry predicted values and LLN: GLI Global 2022. Rest is the last 60 s of rest, AT the 20 s around the V-slope break, peak the last 30 s of exercise. VD/VT is estimated from PETCO2 and VT. ${showAT ? '' : 'The AT column (…) appears once you answer the anaerobic threshold step.'}</p>`;
}

function renderCustomLayout() {
  const box = $('#custom-layout');
  box.hidden = prefs.layout !== 'custom';
  if (box.hidden) return;
  box.innerHTML = prefs.custom.map((id, i) => `<label>${i + 1} <select data-slot="${i}">${
    Object.entries(PANEL_DEFS).map(([k, d]) => `<option value="${k}"${k === id ? ' selected' : ''}>${esc(d.label)}</option>`).join('')}</select></label>`).join('');
}

function renderSteps(c) {
  const out = [], layout = currentLayout();
  c.key.forEach((s, i) => {
    if (i > state.step) return;
    const answered = state.answers[i] !== undefined;
    const slots = panelsForStep(s, layout);
    const hint = s.panels.length === 9 ? 'panels all' : slots.length ? `panel${slots.length > 1 ? 's' : ''} ${slots.join(', ')}` : '';
    const correct = answered && isCorrect(s, state.answers[i]);
    const opts = s.options.map((o) => `<label class="opt${answered && isCorrect(s, o.value) ? ' is-answer' : ''}${answered && o.value === state.answers[i] && !correct ? ' is-wrong' : ''}">
      <input type="radio" name="q${i}" value="${esc(o.value)}" ${answered ? 'disabled' : ''} ${state.answers[i] === o.value ? 'checked' : ''}> ${esc(o.label)}</label>`).join('');
    out.push(`<fieldset class="step" data-step="${i}"><legend>${i + 1}. ${esc(s.question)} <span class="panels-hint">${hint}</span></legend>
      <div class="opts">${opts}</div>
      ${answered ? `<p class="feedback ${correct ? 'ok' : 'bad'}">${correct ? 'Correct.' : `Key: ${esc(s.options.filter((o) => isCorrect(s, o.value)).map((o) => o.label).join(' or '))}.`} ${esc(localizePanels(s.because, layout))}</p>`
        : `<button type="button" class="submit" data-step="${i}">Submit</button>`}
    </fieldset>`);
  });
  if (state.revealed) {
    const score = c.key.filter((s, i) => isCorrect(s, state.answers[i])).length;
    out.push(`<div class="reveal-card"><h3>${esc(c.patternLabel)}</h3><p>${score} of ${c.key.length} steps matched the key. ${markedPoints(c.summary)}</p>
      <details><summary>Model parameters behind this case</summary>${renderTruth(c)}</details></div>`);
  }
  return out.join('');
}

/** What the revealed graphs mark, and what the data did not allow to be marked. */
function markedPoints(m) {
  const at = m.atTime != null, rcp = m.rcpTime != null;
  if (at && rcp) return 'The anaerobic threshold (AT) and respiratory compensation point (RCP) found in the data are now marked on the time graphs, and the AT on the V-slope graph.';
  if (m.jumpTime != null) return `The anaerobic threshold (AT) found in the data is now marked on the time graphs and the V-slope graph. The respiratory compensation point (RCP) was not determined, because VE/VCO2, PETCO2 and SpO2 change abruptly about ${(m.jumpTime / 60).toFixed(0)} min into the recording and not gradually, as they do in respiratory compensation.`;
  if (at) return 'The anaerobic threshold (AT) found in the data is now marked on the time graphs and the V-slope graph. The respiratory compensation point (RCP) was not determined, because VE/VCO2 and PETCO2 do not change direction together clearly enough to place it.';
  return 'Neither the anaerobic threshold (AT) nor the respiratory compensation point (RCP) was determined, because the test ended before the data showed a clear change in slope.';
}

const STOPPED = { ventilatory: 'ventilatory ceiling', early: 'the patient stopped before any limit', ischemia: 'symptoms of myocardial ischemia' };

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
    ...(c.truth.tIsch == null ? [] : [['Onset of myocardial ischemia', `${(c.truth.tIsch / 60).toFixed(1)} min on the time graphs, at VO2 ${Math.round(p.vo2Isch)} mL/min`]]),
    ...(c.truth.tShunt == null ? [] : [['Right-to-left shunt', `opens at ${(c.truth.tShunt / 60).toFixed(1)} min on the time graphs, ${Math.round(100 * p.shunt)}% of cardiac output`]]),
    ['What ended the test', STOPPED[c.truth.stopReason] || 'O2 transport or muscle capacity'],
  ];
  return `<table class="truth">${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>`;
}

function render() {
  const c = state.c;
  $('#vignette').innerHTML = renderVignette(c);
  $('#panels').innerHTML = renderPanels(c, {
    reveal: state.revealed, layout: currentLayout(), avg: prefs.avg, ranges: prefs.ranges, slopes: prefs.slopes,
  }).map((s) => `<div class="panel-wrap">${s}</div>`).join('');
  const atStep = c.key.findIndex((s) => s.id === 'at');
  $('#report').innerHTML = renderReport(c, state.revealed || state.answers[atStep] !== undefined);
  $('#report-section').hidden = !prefs.report;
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

function initTheme() {
  const btn = $('#theme-toggle');
  if (!btn) return;
  const current = () => document.documentElement.getAttribute('data-theme')
    || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const label = () => { btn.textContent = current() === 'dark' ? 'Light' : 'Dark'; };
  btn.addEventListener('click', () => {
    const next = current() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('cpet-theme', next); } catch { /* ignore storage errors */ }
    label();
  });
  label();
}

function init() {
  initTheme();
  const sel = $('#pattern');
  sel.innerHTML = `<option value="">Any pattern (hidden)</option>` + PATTERN_IDS.map((id) => `<option value="${id}">${esc(PATTERNS[id].label)}</option>`).join('');
  $('#new-case').addEventListener('click', () => load({ v: GENERATOR_VERSION, seed: randomSeed(), pattern: sel.value || undefined }));
  $('#load-case').addEventListener('click', () => {
    try { load(decodeDescriptor($('#case-code').value)); $('#error').textContent = ''; }
    catch (e) { $('#error').textContent = e.message; }
  });
  $('#show-summary').addEventListener('change', () => { $('#summary-section').hidden = !$('#show-summary').checked; });
  const lay = $('#layout');
  lay.innerHTML = Object.entries(LAYOUTS).map(([k, l]) => `<option value="${k}">${esc(l.label)}</option>`).join('') + '<option value="custom">Custom</option>';
  lay.value = prefs.layout;
  $('#avg').innerHTML = AVERAGING.map((a) => `<option value="${a.id}">${esc(a.label)}</option>`).join('');
  $('#avg').value = prefs.avg;
  $('#show-ranges').checked = prefs.ranges;
  $('#show-slopes').checked = prefs.slopes;
  $('#show-report').checked = prefs.report;
  renderCustomLayout();
  const changed = () => { savePrefs(); renderCustomLayout(); render(); };
  lay.addEventListener('change', () => {
    if (lay.value === 'custom' && prefs.layout !== 'custom' && LAYOUTS[prefs.layout]) prefs.custom = [...LAYOUTS[prefs.layout].panels];
    prefs.layout = lay.value;
    // a preset with its own averaging opens with it; leaving the preset brings the earlier choice back
    const own = LAYOUTS[prefs.layout]?.avg;
    if (own) { prefs.avgBefore ??= prefs.avg; prefs.avg = own; }
    else if (prefs.avgBefore) { prefs.avg = prefs.avgBefore; prefs.avgBefore = null; }
    $('#avg').value = prefs.avg;
    changed();
  });
  $('#avg').addEventListener('change', () => { prefs.avg = $('#avg').value; prefs.avgBefore = null; changed(); });
  $('#show-ranges').addEventListener('change', () => { prefs.ranges = $('#show-ranges').checked; changed(); });
  $('#show-slopes').addEventListener('change', () => { prefs.slopes = $('#show-slopes').checked; changed(); });
  $('#show-report').addEventListener('change', () => { prefs.report = $('#show-report').checked; changed(); });
  $('#custom-layout').addEventListener('change', (e) => {
    const s = e.target.closest('select[data-slot]');
    if (!s) return;
    prefs.custom[Number(s.dataset.slot)] = s.value; changed();
  });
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
