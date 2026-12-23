/**
 * Nine-panel display drawn as SVG strings, with a dot per breath or per averaging interval.
 *
 * Each graph is defined once in PANEL_DEFS and a layout places nine of them in slots 1 to 9:
 *
 *   W6e (Wasserman 6e, default)                     Older order (vs VO2 and WR)
 *   1 VO2, VCO2 and WR vs time                      1 VE vs VO2
 *   2 HR and O2 pulse vs time                       2 HR and O2 pulse vs VO2
 *   3 VCO2 and HR vs VO2 (V-slope)                  3 VO2 and VCO2 vs WR
 *   4 VE/VO2 and VE/VCO2 vs time                    4 VE vs VCO2
 *   5 VE vs time                                    5 VCO2 and HR vs VO2 (V-slope)
 *   6 VE vs VCO2                                    6 VE/VO2 and VE/VCO2 vs time
 *   7 PETO2, PETCO2 and SpO2 vs time                7 VT vs VE
 *   8 RER vs time                                   8 RER and estimated VD/VT vs VO2
 *   9 VT vs VE                                      9 PETO2, PETCO2 and SpO2 vs time
 *
 * The older order also comes with time axes, and the W6e order with the extras a laboratory printout adds
 * (WR on panels 3 and 5, breathing reserve on 8, breathing frequency lines on 9).
 *
 * Optional overlays: shaded normal ranges built from src/core/reference.js (the same limits as the key)
 * and the slopes a laboratory prints (ΔVO2/ΔWR, VE vs VCO2 slope, V-slope segments after reveal).
 * WR is drawn on a scale one tenth of the VO2 scale (100 W per 1 L/min), so a ΔVO2/ΔWR of 10 mL/min/W
 * runs parallel to the WR line. The functions are pure: case in, markup out, no DOM access.
 */
import { PHASE } from '../core/model.js';
import { LIMITS, anaerobicThresholdPctPred, veVco2Nadir, veVco2Slope } from '../core/reference.js';

const W = 360, H = 246, M = { l: 46, r: 46, t: 26, b: 30 };
const PW = W - M.l - M.r, PH = H - M.t - M.b;

function niceStep(span, n) {
  const raw = span / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  return (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
}
function niceMax(v, n = 5) {
  const st = niceStep(v, n);
  return Math.ceil(v / st) * st;
}
const fmt = (v) => (Math.abs(v) >= 10 || v === 0 ? String(Math.round(v)) : String(Number(v.toFixed(2))));
/** Width of a 10 px tick label: about 6 px a digit, 3 px a point or minus sign. */
const tickWidth = (text) => [...text].reduce((a, ch) => a + (/\d/.test(ch) ? 6 : 3), 0);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function scale(min, max, a, b) {
  return (v) => a + (v - min) / (max - min) * (b - a);
}

class Panel {
  constructor(num, title, x, yl, yr) {
    this.num = num; this.title = title;
    this.x = x; this.yl = yl; this.yr = yr;
    this.sx = scale(x.min, x.max, M.l, M.l + PW);
    this.syl = scale(yl.min, yl.max, M.t + PH, M.t);
    this.syr = yr ? scale(yr.min, yr.max, M.t + PH, M.t) : null;
    this.under = []; // shaded ranges, drawn beneath the grid lines and dots
    this.parts = [];
    this.notes = [];
    this.labels = []; // free labels, drawn above the dots
    this.refs = []; // labels of horizontal lines, placed clear of the notes in svg()
    this.bands = []; // labels of horizontal ranges, placed clear of the line labels in svg()
    this.dotR = 1.7;
  }
  axes() {
    const { x, yl, yr } = this;
    const out = [];
    let wl = 0, wr = 0; // widest tick label on each side; the axis titles sit just outside it
    const xs = niceStep(x.max - x.min, 5), ys = niceStep(yl.max - yl.min, 5);
    for (let v = Math.ceil(x.min / xs) * xs; v <= x.max + 1e-9; v += xs) {
      const px = this.sx(v);
      out.push(`<line class="grid" x1="${px}" y1="${M.t}" x2="${px}" y2="${M.t + PH}"/>`);
      out.push(`<text class="tick" x="${px}" y="${M.t + PH + 13}" text-anchor="middle">${fmt(v)}</text>`);
    }
    for (let v = Math.ceil(yl.min / ys) * ys; v <= (yl.tickMax ?? yl.max) + 1e-9; v += ys) {
      const py = this.syl(v);
      out.push(`<line class="grid" x1="${M.l}" y1="${py}" x2="${M.l + PW}" y2="${py}"/>`);
      out.push(`<text class="tick ${yl.cls || ''}" x="${M.l - 5}" y="${py + 3.5}" text-anchor="end">${fmt(v)}</text>`);
      wl = Math.max(wl, tickWidth(fmt(v)));
    }
    if (yr) {
      const rs = niceStep(yr.max - yr.min, 5);
      for (let v = Math.ceil(yr.min / rs) * rs; v <= (yr.tickMax ?? yr.max) + 1e-9; v += rs) {
        out.push(`<text class="tick ${yr.cls || ''}" x="${M.l + PW + 5}" y="${this.syr(v) + 3.5}">${fmt(v)}</text>`);
        wr = Math.max(wr, tickWidth(fmt(v)));
      }
      out.push(`<text class="axis-label ${yr.cls || ''}" transform="translate(${M.l + PW + 11 + wr},${M.t + PH / 2}) rotate(90)" text-anchor="middle">${esc(yr.label)}</text>`);
    }
    out.push(`<rect class="frame" x="${M.l}" y="${M.t}" width="${PW}" height="${PH}"/>`);
    out.push(`<text class="axis-label" x="${M.l + PW / 2}" y="${H - 5}" text-anchor="middle">${esc(x.label)}</text>`);
    out.push(`<text class="axis-label ${yl.cls || ''}" transform="translate(${M.l - 11 - wl},${M.t + PH / 2}) rotate(-90)" text-anchor="middle">${esc(yl.label)}</text>`);
    out.push(`<text class="panel-title" x="${M.l}" y="15"><tspan class="panel-num">${this.num}</tspan> ${esc(this.title)}</text>`);
    return out.join('');
  }
  dots(points, cls, right = false) {
    const sy = right ? this.syr : this.syl;
    const ax = right ? this.yr : this.yl;
    const out = [];
    for (const p of points) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      if (p.x < this.x.min || p.x > this.x.max || p.y < ax.min || p.y > ax.max) continue;
      out.push(`<circle cx="${this.sx(p.x).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="${this.dotR}"${p.rec ? ' class="rec"' : ''}/>`);
    }
    this.parts.push(`<g class="dots ${cls}">${out.join('')}</g>`);
  }
  polyline(points, cls, right = false) {
    const sy = right ? this.syr : this.syl;
    const d = points.map((p) => `${this.sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
    this.parts.push(`<polyline class="${cls}" points="${d}"/>`);
  }
  /** Straight segment in data coordinates, clipped to the plot. */
  segment(x0, y0, x1, y1, cls, right = false) {
    const sy = right ? this.syr : this.syl;
    const c = (v, lo, hi) => clamp(v, lo, hi);
    this.parts.push(`<line class="${cls}" x1="${c(this.sx(x0), M.l, M.l + PW).toFixed(1)}" y1="${c(sy(y0), M.t, M.t + PH).toFixed(1)}" x2="${c(this.sx(x1), M.l, M.l + PW).toFixed(1)}" y2="${c(sy(y1), M.t, M.t + PH).toFixed(1)}"/>`);
  }
  /** Horizontal shaded range between y0 and y1 (data units). */
  band(y0, y1, cls, label, right = false) {
    const sy = right ? this.syr : this.syl;
    const ax = right ? this.yr : this.yl;
    const lo = clamp(Math.min(y0, y1), ax.min, ax.max), hi = clamp(Math.max(y0, y1), ax.min, ax.max);
    if (hi <= lo) return;
    const top = sy(hi), bot = sy(lo);
    this.under.push(`<rect class="band ${cls}" x="${M.l}" y="${top.toFixed(1)}" width="${PW}" height="${(bot - top).toFixed(1)}"/>`);
    if (label) this.bands.push({ top, bot, cls, label });
  }
  /** Vertical shaded range between x0 and x1. */
  vband(x0, x1, cls, label) {
    const lo = clamp(Math.min(x0, x1), this.x.min, this.x.max), hi = clamp(Math.max(x0, x1), this.x.min, this.x.max);
    if (hi <= lo) return;
    const a = this.sx(lo), b = this.sx(hi);
    this.under.push(`<rect class="band ${cls}" x="${a.toFixed(1)}" y="${M.t}" width="${(b - a).toFixed(1)}" height="${PH}"/>`);
    // label near the bottom, above the rows used by the reveal markers
    if (label) this.labels.push(`<text class="band-label ${cls}" x="${(a + 3).toFixed(1)}" y="${M.t + PH - 30}">${esc(label)}</text>`);
  }
  /** Shaded polygon in data coordinates (clipped to the plot area by the SVG clip path). */
  area(points, cls, right = false) {
    const sy = right ? this.syr : this.syl;
    const d = points.map((p) => `${this.sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
    this.under.push(`<polygon class="band ${cls}" clip-path="url(#clip-${this.num})" points="${d}"/>`);
  }
  hline(y, cls, label, right = false, align = 'start') {
    const sy = right ? this.syr : this.syl;
    const ax = right ? this.yr : this.yl;
    if (y < ax.min || y > ax.max) return;
    const py = sy(y);
    this.parts.push(`<line class="${cls}" x1="${M.l}" y1="${py}" x2="${M.l + PW}" y2="${py}"/>`);
    if (label) this.refs.push({ py, label, align });
  }
  vline(x, cls, label, labelClass = 'ref-label', row = null) {
    if (x < this.x.min || x > this.x.max) return;
    const px = this.sx(x);
    this.parts.push(`<line class="${cls}" x1="${px}" y1="${M.t}" x2="${px}" y2="${M.t + PH}"/>`);
    if (!label) return;
    const ly = row == null ? M.t + 11 : M.t + PH - 5 - 12 * row;
    this.parts.push(`<text class="${labelClass}" x="${px + 3}" y="${ly}">${esc(label)}</text>`);
  }
  mark(x, y, cls, right = false) {
    const sy = right ? this.syr : this.syl;
    const px = this.sx(x), py = sy(y);
    this.parts.push(`<path class="${cls}" d="M${px - 5},${py - 5}L${px + 5},${py + 5}M${px - 5},${py + 5}L${px + 5},${py - 5}"/>`);
  }
  /** Measured value printed in the upper left of the plot, as laboratory software does. */
  note(text) {
    this.notes.push(text);
  }
  legend(items) {
    let x = M.l + PW;
    const out = [];
    for (const [label, cls] of [...items].reverse()) {
      const w = 8 + label.length * 6.3;
      x -= w + 10;
      out.push(`<circle class="${cls}" cx="${x}" cy="11" r="3"/><text class="legend" x="${x + 6}" y="15">${esc(label)}</text>`);
    }
    this.parts.push(out.join(''));
  }
  /** Line labels sit above their line, or below it when the plot edge or a printed value is in the way. */
  refLabels() {
    const lastNote = this.notes.length ? M.t + 13 + 12 * (this.notes.length - 1) : null;
    for (const r of this.refs) {
      const clearOf = r.align === 'start' && lastNote != null ? lastNote + 10 : M.t + 11;
      r.y = r.py - 3 >= clearOf ? r.py - 3 : Math.max(r.py + 10, clearOf);
    }
    return this.refs.map((r) => `<text class="ref-label" x="${r.align === 'end' ? M.l + PW - 4 : M.l + 4}" y="${r.y.toFixed(1)}" text-anchor="${r.align}">${esc(r.label)}</text>`).join('');
  }
  /** Range labels sit at the top right of their range, or at the next place clear of the line labels there. */
  bandLabels() {
    const taken = this.refs.filter((r) => r.align === 'end').map((r) => r.y);
    return this.bands.map(({ top, bot, cls, label }) => {
      const spots = [top + 10, bot - 3, bot + 9, top - 3].filter((y) => y > M.t + 8 && y < M.t + PH - 2);
      const y = spots.find((v) => taken.every((t) => Math.abs(t - v) >= 9)) ?? top + 10;
      taken.push(y);
      return `<text class="band-label ${cls}" x="${M.l + PW - 4}" y="${y.toFixed(1)}" text-anchor="end">${esc(label)}</text>`;
    }).join('');
  }
  svg() {
    const notes = this.notes.map((t, i) => `<text class="slope-note" x="${M.l + 5}" y="${M.t + 13 + 12 * i}">${esc(t)}</text>`).join('');
    const clip = `<defs><clipPath id="clip-${this.num}"><rect x="${M.l}" y="${M.t}" width="${PW}" height="${PH}"/></clipPath></defs>`;
    return `<svg class="panel" viewBox="0 0 ${W} ${H}" role="img" aria-label="Panel ${this.num}: ${esc(this.title)}">${clip}${this.under.join('')}${this.axes()}${this.refLabels()}${this.parts.join('')}${this.bandLabels()}${this.labels.join('')}${notes}</svg>`;
  }
}

/** Averaging choices offered on screen. */
export const AVERAGING = Object.freeze([
  { id: 'breath', label: 'Every breath' },
  { id: 'roll8', label: '8-breath rolling average' },
  { id: 's10', label: '10-s average' },
  { id: 's20', label: '20-s average' },
  { id: 's30', label: '30-s average' },
]);

/**
 * Averaging shown first. Laboratory printouts and textbook graphs use 10- to 20-s averages (W6e-C6-PEAK);
 * unaveraged breaths scatter far more than the traces a reader is used to.
 */
export const DEFAULT_AVERAGING = 's10';

const SUMMED = ['wr', 'vo2', 'vco2', 've', 'vt', 'f', 'petco2', 'peto2', 'hr', 'spo2', 'ic'];

function meanOf(list, t, phase) {
  const o = { t, phase };
  for (const k of SUMMED) o[k] = list.reduce((a, b) => a + b[k], 0) / list.length;
  // ratios from the averaged numerator and denominator, as laboratory software computes them
  o.r = o.vco2 / o.vo2;
  o.veVo2 = o.ve / (o.vo2 / 1000);
  o.veVco2 = o.ve / (o.vco2 / 1000);
  o.o2p = o.vo2 / o.hr;
  return o;
}

/**
 * Average breath-by-breath data for display. Time bins never mix test phases, so the ramp start and
 * end stay sharp. 'roll8' keeps one point per breath (centered 8-breath mean within a phase).
 * @param {object[]} breaths
 * @param {string} mode one of AVERAGING ids
 */
export function averageBreaths(breaths, mode = 'breath') {
  if (mode === 'breath') return breaths;
  if (mode === 'roll8') {
    return breaths.map((b, i) => {
      const w = [];
      for (let j = i - 4; j < i + 4; j++) if (breaths[j] && breaths[j].phase === b.phase) w.push(breaths[j]);
      return meanOf(w, b.t, b.phase);
    });
  }
  const width = Number(mode.slice(1));
  const groups = [];
  let key = null;
  for (const b of breaths) {
    const k = `${b.phase}:${Math.floor(b.t / width)}`;
    if (k !== key) groups.push([]);
    key = k;
    groups[groups.length - 1].push(b);
  }
  // a phase can end just after a bin starts; one or two breaths alone would plot as an outlier, so they
  // join the bin before them. Only the last bin of a phase is merged: slow breathing also gives short bins,
  // and merging those one after another would leave gaps in rest and recovery
  const merged = [];
  groups.forEach((g, i) => {
    const prev = merged[merged.length - 1], next = groups[i + 1];
    const last = !next || next[0].phase !== g[0].phase;
    if (last && prev && prev[0].phase === g[0].phase && g.length <= prev.length / 2) prev.push(...g);
    else merged.push(g);
  });
  return merged.map((g) => meanOf(g, g.reduce((a, x) => a + x.t, 0) / g.length, g[0].phase));
}

/**
 * Estimated VD/VT per point, with PaCO2 estimated from PETCO2 and VT (JONES-1979), as exercise
 * systems report it without an arterial line: PaCO2 = 5.5 + 0.9 PETCO2 - 0.0021 VT (mL).
 */
export function estimatedVdVt(p) {
  const paco2 = 5.5 + 0.9 * p.petco2 - 0.0021 * p.vt * 1000;
  return 1 - 863 * (p.vco2 / 1000) / (p.ve * paco2);
}

/**
 * Graph definitions. Each draws from the shared context and the slot number it is placed in. `w6e` is the
 * Wasserman 6e slot whose content the graph carries: the key names panels by those numbers, and
 * panelsForStep and localizePanels translate them to the order on screen. `steps` lists key steps the
 * graph also answers.
 */
export const PANEL_DEFS = Object.freeze({
  vo2_time: { label: 'VO2, VCO2 and WR vs time', w6e: 1, draw: drawVo2Time },
  hr_o2p_time: { label: 'HR and O2 pulse vs time', w6e: 2, draw: drawHrO2pTime },
  vslope_hr: { label: 'V-slope and HR vs VO2', w6e: 3, draw: drawVslope },
  veq_time: { label: 'VE/VO2 and VE/VCO2 vs time', w6e: 4, draw: drawVeqTime },
  ve_time: { label: 'VE vs time', w6e: 5, draw: drawVeTime },
  ve_vco2: { label: 'VE vs VCO2', w6e: 6, draw: drawVeVco2 },
  pet_time: { label: 'PETO2, PETCO2 and SpO2 vs time', w6e: 7, draw: drawPetTime },
  rer_time: { label: 'RER vs time', w6e: 8, draw: drawRerTime },
  vt_ve: { label: 'VT vs VE', w6e: 9, draw: drawVtVe },
  ve_vo2: { label: 'VE vs VO2', w6e: 5, draw: drawVeVo2 },
  hr_o2p_vo2: { label: 'HR and O2 pulse vs VO2', w6e: 2, draw: drawHrO2pVo2 },
  vo2_wr: { label: 'VO2 and VCO2 vs WR', w6e: 1, draw: drawVo2Wr },
  rer_vdvt_vo2: { label: 'RER and estimated VD/VT vs VO2', w6e: 8, draw: drawRerVdvt },
  spo2_time: { label: 'SpO2 vs time', steps: ['spo2'], draw: drawSpo2Time },
  vslope_hr_wr: { label: 'V-slope, HR and WR vs VO2', w6e: 3, draw: (ctx, num) => drawVslope(ctx, num, true) },
  ve_wr_time: { label: 'VE and WR vs time', w6e: 5, draw: (ctx, num) => drawVeTime(ctx, num, true) },
  rer_br_time: { label: 'RER and breathing reserve vs time', w6e: 8, steps: ['br'], draw: drawRerBr },
  vt_ve_f: { label: 'VT vs VE with breathing frequency lines', w6e: 9, draw: (ctx, num) => drawVtVe(ctx, num, true) },
});

/** Preset orders. `avg` is the averaging a preset opens with; without it the choice on screen stays. */
export const LAYOUTS = Object.freeze({
  w6e: { label: 'Wasserman 6e', panels: ['vo2_time', 'hr_o2p_time', 'vslope_hr', 'veq_time', 've_time', 've_vco2', 'pet_time', 'rer_time', 'vt_ve'] },
  w6e_lab: { label: 'Wasserman 6e, laboratory printout', avg: 'roll8', panels: ['vo2_time', 'hr_o2p_time', 'vslope_hr_wr', 'veq_time', 've_wr_time', 've_vco2', 'pet_time', 'rer_br_time', 'vt_ve_f'] },
  classic_time: { label: 'Older order, vs time', panels: ['ve_wr_time', 'hr_o2p_time', 'vo2_time', 've_vco2', 'vslope_hr', 'veq_time', 'vt_ve_f', 'rer_br_time', 'pet_time'] },
  classic: { label: 'Older order, vs VO2 and WR', panels: ['ve_vo2', 'hr_o2p_vo2', 'vo2_wr', 've_vco2', 'vslope_hr', 'veq_time', 'vt_ve', 'rer_vdvt_vo2', 'pet_time'] },
});

const slotsWhere = (layout, test) => layout.flatMap((id, i) => (test(PANEL_DEFS[id]) ? [i + 1] : []));

/** Slots of `layout` that answer a key step; empty when the order shows none of its graphs. */
export function panelsForStep(step, layout) {
  return slotsWhere(layout, (d) => step.panels.includes(d.w6e) || (d.steps || []).includes(step.id));
}

/** Rewrite "(panel 7)" and "(panels 4 and 6)" in key text for the order on screen; drop them when no graph fits. */
export function localizePanels(text, layout) {
  return text.replace(/ \(panels? (\d(?:(?:, | and )\d)*)\)/g, (_, list) => {
    const wanted = list.match(/\d/g).map(Number);
    const slots = slotsWhere(layout, (d) => wanted.includes(d.w6e));
    if (!slots.length) return '';
    const names = slots.length === 1 ? slots[0] : `${slots.slice(0, -1).join(', ')} and ${slots.at(-1)}`;
    return ` (panel${slots.length > 1 ? 's' : ''} ${names})`;
  });
}

/**
 * @param {object} c case from buildCase
 * @param {{ reveal?: boolean, layout?: string[], avg?: string, ranges?: boolean, slopes?: boolean }} opts
 * @returns {string[]} nine SVG strings in slot order
 */
export function renderPanels(c, opts = {}) {
  const layout = (opts.layout && opts.layout.length === 9 && opts.layout.every((id) => PANEL_DEFS[id]))
    ? opts.layout : LAYOUTS.w6e.panels;
  const raw = c.breaths;
  const b = averageBreaths(raw, opts.avg || 'breath');
  const pr = c.protocol, m = c.summary, sp = c.spirometry;
  const rec = (x) => x.phase === PHASE.RECOVERY;
  const ex = b.filter((x) => x.phase !== PHASE.RECOVERY && x.phase !== PHASE.REST);
  const maxVO2 = Math.max(...raw.map((x) => x.vo2), ...raw.map((x) => x.vco2), c.pred.peakVO2) / 1000;
  const ctx = {
    c, b, raw, ex, pr, m, sp, rec,
    reveal: !!opts.reveal, ranges: opts.ranges !== false, slopes: opts.slopes !== false,
    tMax: Math.ceil((pr.tEnd + pr.recovery) / 60),
    vMax: niceMax(maxVO2 * 1.05, 5),
    hrMax: niceMax(Math.max(c.pred.peakHR, ...raw.map((x) => x.hr)) * 1.05),
    o2pMax: niceMax(Math.max(c.pred.o2Pulse, ...raw.filter((x) => !rec(x)).map((x) => x.o2p)) * 1.1),
    veMax: niceMax(Math.max(sp.mvv, ...raw.map((x) => x.ve)) * 1.08),
    dotR: (opts.avg || 'breath') === 'breath' || opts.avg === 'roll8' ? 1.7 : 2.4,
  };
  ctx.tx = { min: 0, max: ctx.tMax, label: 'Time (min)' };
  return layout.map((id, i) => PANEL_DEFS[id].draw(ctx, i + 1).svg());
}

// ---------- shared helpers ----------

function phaseLines(ctx, p) {
  p.vline(ctx.pr.rest / 60, 'phase');
  p.vline(ctx.pr.tRamp0 / 60, 'phase');
  p.vline(ctx.pr.tEnd / 60, 'phase');
}
function timeMarks(ctx, p) {
  if (!ctx.reveal) return;
  if (ctx.m.atTime != null) p.vline(ctx.m.atTime / 60, 'reveal', 'AT', 'reveal-label', 0);
  if (ctx.m.rcpTime != null) p.vline(ctx.m.rcpTime / 60, 'reveal', 'RCP', 'reveal-label', 1);
}
function make(ctx, num, title, x, yl, yr) {
  const p = new Panel(num, title, x, yl, yr);
  p.dotR = ctx.dotR;
  return p;
}
const tmin = (t) => t / 60;
/** Peak VO2 normal range: from the lower limit (W6e-C7-VO2) to the same distance above predicted. */
function peakVo2Range(c) {
  const pred = c.pred.peakVO2 / 1000, lln = pred * LIMITS.peakVO2LlnPct.value / 100;
  return [lln, 2 * pred - lln];
}
/** Normal ΔVO2/ΔWR envelope: 10 mL/min/W with its lower limit 8.4 and the same distance above (W6e-C7-WR). */
const WR_SLOPES = [LIMITS.vo2WrSlopeLln.value, 20 - LIMITS.vo2WrSlopeLln.value];
/** Normal peak HR: predicted ± 2 SD of 10 beats/min (W6e-C7-HR). */
const hrRange = (c) => [c.pred.peakHR - 20, c.pred.peakHR + 20];

// ---------- graph definitions ----------

function drawVo2Time(ctx, num) {
  const { c, b, pr, m } = ctx;
  const p = make(ctx, num, 'VO2, VCO2 and WR', ctx.tx,
    { min: 0, max: ctx.vMax, label: 'VO2, VCO2 (L/min)' }, { min: 0, max: ctx.vMax * 100, label: 'WR (W)', cls: 'c-wr' });
  if (ctx.ranges) {
    const [lo, hi] = peakVo2Range(c);
    p.band(lo, hi, 'nr', 'normal peak VO2');
    // ΔVO2/ΔWR envelope from the measured unloaded VO2, delayed by a normal 45-s mean response time
    const t0 = (pr.tRamp0 + 45) / 60, t1 = pr.tEnd / 60, wr1 = (pr.tEnd - pr.tRamp0 - 45) * pr.rampWPerMin / 60;
    const y0 = m.unloadedVO2 / 1000;
    p.area([{ x: t0, y: y0 }, { x: t1, y: y0 + WR_SLOPES[1] * wr1 / 1000 }, { x: t1, y: y0 + WR_SLOPES[0] * wr1 / 1000 }], 'nr-wedge');
  }
  phaseLines(ctx, p);
  p.hline(c.pred.peakVO2 / 1000, 'pred', 'pred peak VO2');
  p.dots(b.map((x) => ({ x: tmin(x.t), y: x.vco2 / 1000, rec: ctx.rec(x) })), 'c-b');
  p.dots(b.map((x) => ({ x: tmin(x.t), y: x.vo2 / 1000, rec: ctx.rec(x) })), 'c-a');
  p.polyline([
    { x: pr.rest / 60, y: 0 }, { x: pr.tRamp0 / 60, y: 0 }, { x: pr.tEnd / 60, y: m.peakWR }, { x: pr.tEnd / 60, y: 0 }, { x: ctx.tMax, y: 0 },
  ], 'wr-line', true);
  if (ctx.slopes) p.note(`ΔVO2/ΔWR ${m.vo2wr.toFixed(1)} mL/min/W`);
  p.legend([['VO2', 'c-a'], ['VCO2', 'c-b'], ['WR', 'c-wr']]);
  return p;
}

function drawVo2Wr(ctx, num) {
  const { c, ex, m } = ctx;
  const wrMax = niceMax(Math.max(m.peakWR, 10) * 1.1);
  const vMax = niceMax(Math.max(m.peakVO2, m.peakVCO2, c.pred.peakVO2) / 1000 * 1.1);
  const p = make(ctx, num, 'VO2 and VCO2 vs WR', { min: 0, max: wrMax, label: 'WR (W)' }, { min: 0, max: vMax, label: 'VO2, VCO2 (L/min)' });
  const ramp = ex.filter((x) => x.phase === PHASE.RAMP);
  if (ctx.ranges) {
    const [lo, hi] = peakVo2Range(c);
    p.band(lo, hi, 'nr', 'normal peak VO2');
    const w0 = 0.75 * c.protocol.rampWPerMin, y0 = m.unloadedVO2 / 1000;
    p.area([{ x: w0, y: y0 }, { x: wrMax, y: y0 + WR_SLOPES[1] * (wrMax - w0) / 1000 }, { x: wrMax, y: y0 + WR_SLOPES[0] * (wrMax - w0) / 1000 }], 'nr-wedge');
  }
  p.hline(c.pred.peakVO2 / 1000, 'pred', 'pred peak VO2');
  p.dots(ramp.map((x) => ({ x: x.wr, y: x.vco2 / 1000 })), 'c-b');
  p.dots(ramp.map((x) => ({ x: x.wr, y: x.vo2 / 1000 })), 'c-a');
  if (ctx.slopes) {
    p.segment(0.75 * c.protocol.rampWPerMin, (m.vo2wrIntercept + m.vo2wr * 0.75 * c.protocol.rampWPerMin) / 1000, m.peakWR, (m.vo2wrIntercept + m.vo2wr * m.peakWR) / 1000, 'fit');
    p.note(`ΔVO2/ΔWR ${m.vo2wr.toFixed(1)} mL/min/W`);
  }
  p.legend([['VO2', 'c-a'], ['VCO2', 'c-b']]);
  return p;
}

function o2pLln(c) {
  return c.pred.o2Pulse * LIMITS.o2PulseLowPct.value / 100;
}

function drawHrO2pTime(ctx, num) {
  const { c, b } = ctx;
  const p = make(ctx, num, 'HR and O2 pulse', ctx.tx,
    { min: 40, max: ctx.hrMax, label: 'HR (beats/min)' }, { min: 0, max: ctx.o2pMax, label: 'O2 pulse (mL/beat)', cls: 'c-b' });
  if (ctx.ranges) {
    const [lo, hi] = hrRange(c);
    p.band(lo, hi, 'nr-hr', 'normal peak HR');
    p.hline(o2pLln(c), 'lln', `O2 pulse LLN (${LIMITS.o2PulseLowPct.value}%)`, true, 'end');
  }
  phaseLines(ctx, p);
  p.hline(c.pred.o2Pulse, 'pred', 'pred peak O2 pulse', true);
  p.dots(b.map((x) => ({ x: tmin(x.t), y: x.hr, rec: ctx.rec(x) })), 'c-a');
  p.dots(b.map((x) => ({ x: tmin(x.t), y: x.o2p, rec: ctx.rec(x) })), 'c-b', true);
  p.legend([['HR', 'c-a'], ['O2 pulse', 'c-b']]);
  return p;
}

function drawHrO2pVo2(ctx, num) {
  const { c, b } = ctx;
  const ex = b.filter((x) => x.phase !== PHASE.RECOVERY);
  const p = make(ctx, num, 'HR and O2 pulse vs VO2', { min: 0, max: ctx.vMax, label: 'VO2 (L/min)' },
    { min: 40, max: ctx.hrMax, label: 'HR (beats/min)' }, { min: 0, max: ctx.o2pMax, label: 'O2 pulse (mL/beat)', cls: 'c-b' });
  if (ctx.ranges) {
    const [lo, hi] = hrRange(c);
    p.band(lo, hi, 'nr-hr', 'normal peak HR');
    const [vlo, vhi] = peakVo2Range(c);
    p.vband(vlo, vhi, 'nr', 'normal peak VO2');
    p.hline(o2pLln(c), 'lln', `O2 pulse LLN (${LIMITS.o2PulseLowPct.value}%)`, true, 'end');
  }
  p.hline(c.pred.o2Pulse, 'pred', 'pred peak O2 pulse', true);
  p.mark(c.pred.peakVO2 / 1000, c.pred.peakHR, 'pred-x');
  p.dots(ex.map((x) => ({ x: x.vo2 / 1000, y: x.hr })), 'c-a');
  p.dots(ex.map((x) => ({ x: x.vo2 / 1000, y: x.o2p })), 'c-b', true);
  p.legend([['HR', 'c-a'], ['O2 pulse', 'c-b']]);
  return p;
}

function drawVslope(ctx, num, withWr = false) {
  const { c, ex, m } = ctx;
  const p = make(ctx, num, withWr ? 'V-slope, HR, WR vs VO2' : 'V-slope and HR vs VO2', { min: 0, max: ctx.vMax, label: 'VO2 (L/min)' },
    { min: 0, max: ctx.vMax, label: withWr ? 'VCO2 (L/min), WR (W/100)' : 'VCO2 (L/min)', cls: 'c-b' }, { min: 40, max: ctx.hrMax, label: 'HR (beats/min)', cls: 'c-a' });
  if (ctx.ranges) {
    // normal anaerobic threshold: from its lower limit for age to the same distance above the mean (W6e-T7.6)
    const at = anaerobicThresholdPctPred(c.demographics);
    const k = c.pred.peakVO2 / 100000;
    p.vband(at.lln * k, (2 * at.mean - at.lln) * k, 'nr', 'normal AT');
  }
  p.parts.push(`<line class="pred" x1="${p.sx(0)}" y1="${p.syl(0)}" x2="${p.sx(ctx.vMax)}" y2="${p.syl(ctx.vMax)}"/>`);
  p.hline(c.pred.peakHR, 'pred', 'pred peak HR', true); // left side, clear of the predicted-peak cross
  p.mark(c.pred.peakVO2 / 1000, c.pred.peakHR, 'pred-x', true);
  if (withWr) p.dots(ex.filter((x) => x.phase === PHASE.RAMP).map((x) => ({ x: x.vo2 / 1000, y: x.wr / 100 })), 'c-wr');
  p.dots(ex.map((x) => ({ x: x.vo2 / 1000, y: x.vco2 / 1000 })), 'c-b');
  p.dots(ex.map((x) => ({ x: x.vo2 / 1000, y: x.hr })), 'c-a', true);
  if (ctx.reveal && m.atVO2 != null) {
    p.vline(m.atVO2 / 1000, 'reveal', 'AT', 'reveal-label', 0);
    if (ctx.slopes && m.vSlopeS1 != null) {
      const lo = Math.min(...ex.map((x) => x.vo2)), hi = m.peakVO2;
      p.segment(lo / 1000, (m.vSlopeI1 + m.vSlopeS1 * lo) / 1000, m.atVO2 / 1000, (m.vSlopeI1 + m.vSlopeS1 * m.atVO2) / 1000, 'fit');
      p.segment(m.atVO2 / 1000, (m.vSlopeI2 + m.vSlopeS2 * m.atVO2) / 1000, hi / 1000, (m.vSlopeI2 + m.vSlopeS2 * hi) / 1000, 'fit');
      p.note(`S1 ${m.vSlopeS1.toFixed(2)}, S2 ${m.vSlopeS2.toFixed(2)}`);
    }
  }
  p.legend([['VCO2', 'c-b'], ['HR', 'c-a'], ...(withWr ? [['WR', 'c-wr']] : [])]);
  return p;
}

function drawVeqTime(ctx, num) {
  const { c, b, raw } = ctx;
  const eqMax = niceMax(Math.max(50, ...raw.filter((x) => x.phase !== PHASE.REST).map((x) => x.veVco2)) * 1.05);
  const p = make(ctx, num, 'Ventilatory equivalents', ctx.tx, { min: 0, max: Math.min(eqMax, 90), label: 'VE/VO2, VE/VCO2' });
  if (ctx.ranges) {
    const n = veVco2Nadir(c.demographics);
    p.band(2 * n.mean - n.uln, n.uln, 'nr', 'normal lowest VE/VCO2');
  }
  phaseLines(ctx, p);
  p.dots(b.map((x) => ({ x: tmin(x.t), y: x.veVo2, rec: ctx.rec(x) })), 'c-a');
  p.dots(b.map((x) => ({ x: tmin(x.t), y: x.veVco2, rec: ctx.rec(x) })), 'c-b');
  if (ctx.slopes) p.note(`lowest VE/VCO2 ${ctx.m.veVco2Nadir.toFixed(1)}`);
  timeMarks(ctx, p);
  p.legend([['VE/VO2', 'c-a'], ['VE/VCO2', 'c-b']]);
  return p;
}

/** Zone in which breathing reserve is low (< 20% of MVV or < 15 L/min, W6e-T6.1). */
function lowBrFloor(sp) {
  return Math.min(sp.mvv * (1 - LIMITS.breathingReserveLowPct.value / 100), sp.mvv - LIMITS.breathingReserveLowL.value);
}

function drawVeTime(ctx, num, withWr = false) {
  const { b, sp, pr, m } = ctx;
  const p = make(ctx, num, withWr ? 'VE and WR' : 'VE', ctx.tx, { min: 0, max: ctx.veMax, label: 'VE (L/min)' },
    withWr ? { min: 0, max: niceMax(Math.max(m.peakWR, 10) * 1.1), label: 'WR (W)', cls: 'c-wr' } : undefined);
  if (ctx.ranges) p.band(lowBrFloor(sp), sp.mvv, 'warn', 'low breathing reserve');
  phaseLines(ctx, p);
  p.hline(sp.mvv, 'pred', 'MVV');
  if (withWr) {
    p.polyline([{ x: pr.tRamp0 / 60, y: 0 }, { x: pr.tEnd / 60, y: m.peakWR }, { x: pr.tEnd / 60, y: 0 }], 'wr-line', true);
    p.legend([['VE', 'c-a'], ['WR', 'c-wr']]);
  }
  p.dots(b.map((x) => ({ x: tmin(x.t), y: x.ve, rec: ctx.rec(x) })), 'c-a');
  timeMarks(ctx, p);
  return p;
}

function drawVeVo2(ctx, num) {
  const { c, ex, sp } = ctx;
  const p = make(ctx, num, 'VE vs VO2', { min: 0, max: ctx.vMax, label: 'VO2 (L/min)' }, { min: 0, max: ctx.veMax, label: 'VE (L/min)' });
  if (ctx.ranges) {
    p.band(lowBrFloor(sp), sp.mvv, 'warn', 'low breathing reserve');
    const [vlo, vhi] = peakVo2Range(c);
    p.vband(vlo, vhi, 'nr', 'normal peak VO2');
  }
  p.hline(sp.mvv, 'pred', 'MVV');
  p.dots(ex.map((x) => ({ x: x.vo2 / 1000, y: x.ve })), 'c-a');
  return p;
}

function drawVeVco2(ctx, num) {
  const { c, ex, m, sp, raw } = ctx;
  const vco2Max = niceMax(Math.max(...raw.map((x) => x.vco2)) / 1000 * 1.05);
  const p = make(ctx, num, 'VE vs VCO2', { min: 0, max: vco2Max, label: 'VCO2 (L/min)' }, { min: 0, max: ctx.veMax, label: 'VE (L/min)' });
  const i0 = m.veVco2Intercept;
  if (ctx.ranges && Number.isFinite(i0)) {
    // normal slope range drawn from the measured intercept: mean ± the ULN distance (W6e-C7-VEQ)
    const s = veVco2Slope(c.demographics);
    const lo = 2 * s.mean - s.uln, hi = s.uln;
    p.area([{ x: 0, y: i0 }, { x: vco2Max, y: i0 + hi * vco2Max }, { x: vco2Max, y: i0 + lo * vco2Max }], 'nr-wedge');
    p.parts.push(`<text class="band-label nr" x="${M.l + PW - 4}" y="${M.t + PH - 6}" text-anchor="end">normal slope range</text>`);
  }
  if (ctx.ranges) p.band(lowBrFloor(sp), sp.mvv, 'warn');
  p.hline(sp.mvv, 'pred', 'MVV');
  p.dots(ex.map((x) => ({ x: x.vco2 / 1000, y: x.ve })), 'c-a');
  if (ctx.slopes && Number.isFinite(i0)) {
    const x1 = m.veVco2SlopeMaxVCO2 / 1000;
    p.segment(0.15, i0 + m.veVco2Slope * 0.15, x1, i0 + m.veVco2Slope * x1, 'fit');
    p.note(`VE/VCO2 slope ${m.veVco2Slope.toFixed(1)}`);
  }
  return p;
}

/**
 * End-tidal gases with SpO2 in its own strip along the top. On a shared scale the SpO2 dots would fall
 * among the PETCO2 dots, so the axes run past their last tick to leave room for the strip.
 */
function drawPetTime(ctx, num) {
  const { b, m } = ctx;
  const p = make(ctx, num, 'End-tidal gases and SpO2', ctx.tx,
    { min: 60, max: 172, tickMax: 140, label: 'PETO2 (mmHg)', cls: 'c-a' }, { min: 10, max: 80, tickMax: 60, label: 'PETCO2 (mmHg)', cls: 'c-b' });
  const strip = (spo2) => 146 + (Math.max(spo2, 78) - 80) * 1.2; // 80 to 100% in units of the left axis
  if (ctx.ranges) p.band(strip(m.spo2Rest - LIMITS.spo2DropSignificant.value + 0.5), strip(100), 'nr-hr');
  phaseLines(ctx, p);
  p.parts.push(`<line class="frame" x1="${M.l}" y1="${p.syl(142)}" x2="${M.l + PW}" y2="${p.syl(142)}"/>`);
  for (const v of [80, 90, 100]) {
    p.parts.push(`<text class="tick c-wr" x="${M.l - 5}" y="${(p.syl(strip(v)) + 3.5).toFixed(1)}" text-anchor="end">${v}</text>`);
  }
  p.labels.push(`<text class="band-label nr-hr" x="${M.l + 4}" y="${(p.syl(strip(80)) + 1).toFixed(1)}">SpO2 (%)</text>`);
  p.dots(b.map((x) => ({ x: tmin(x.t), y: strip(x.spo2), rec: ctx.rec(x) })), 'c-wr');
  p.dots(b.map((x) => ({ x: tmin(x.t), y: x.peto2, rec: ctx.rec(x) })), 'c-a');
  p.dots(b.map((x) => ({ x: tmin(x.t), y: x.petco2, rec: ctx.rec(x) })), 'c-b', true);
  timeMarks(ctx, p);
  p.legend([['PETO2', 'c-a'], ['PETCO2', 'c-b']]);
  return p;
}

function drawRerTime(ctx, num) {
  const { b } = ctx;
  const p = make(ctx, num, 'RER', ctx.tx, { min: 0.6, max: 1.6, label: 'RER' });
  phaseLines(ctx, p);
  p.hline(1, 'pred');
  if (ctx.ranges) p.hline(LIMITS.peakRerAdequate.value, 'lln', `peak RER ${LIMITS.peakRerAdequate.value.toFixed(2)}`, false, 'start');
  p.dots(b.map((x) => ({ x: tmin(x.t), y: x.r, rec: ctx.rec(x) })), 'c-a');
  return p;
}

/** RER with breathing reserve (MVV - VE), as laboratory printouts pair them. */
function drawRerBr(ctx, num) {
  const { b, sp } = ctx;
  const p = make(ctx, num, 'RER and breathing reserve', ctx.tx, { min: 0.6, max: 1.6, label: 'RER', cls: 'c-a' },
    { min: -10, max: niceMax(sp.mvv), label: 'Breathing reserve (L/min)', cls: 'c-b' });
  if (ctx.ranges) p.band(-10, sp.mvv - lowBrFloor(sp), 'warn', 'low breathing reserve', true);
  phaseLines(ctx, p);
  p.hline(1, 'pred');
  if (ctx.ranges) p.hline(LIMITS.peakRerAdequate.value, 'lln', `peak RER ${LIMITS.peakRerAdequate.value.toFixed(2)}`, false, 'start');
  p.dots(b.map((x) => ({ x: tmin(x.t), y: sp.mvv - x.ve, rec: ctx.rec(x) })), 'c-b', true);
  p.dots(b.map((x) => ({ x: tmin(x.t), y: x.r, rec: ctx.rec(x) })), 'c-a');
  p.legend([['RER', 'c-a'], ['BR', 'c-b']]);
  return p;
}

function drawRerVdvt(ctx, num) {
  const { b } = ctx;
  const ex = b.filter((x) => x.phase !== PHASE.RECOVERY);
  const p = make(ctx, num, 'RER and estimated VD/VT', { min: 0, max: ctx.vMax, label: 'VO2 (L/min)' },
    { min: 0.6, max: 1.6, label: 'RER' }, { min: 0, max: 0.7, label: 'VD/VT (est)', cls: 'c-b' });
  p.hline(1, 'pred');
  if (ctx.ranges) p.band(0, 0.2, 'nr', 'normal peak VD/VT', true);
  p.dots(ex.map((x) => ({ x: x.vo2 / 1000, y: x.r })), 'c-a');
  p.dots(ex.map((x) => ({ x: x.vo2 / 1000, y: estimatedVdVt(x) })), 'c-b', true);
  p.legend([['RER', 'c-a'], ['VD/VT', 'c-b']]);
  return p;
}

/** Breathing frequencies drawn as lines on VT vs VE: slow deep breathing lies near the first, rapid shallow near the second. */
const F_LINES = [{ f: 20, labelAt: 0.72 }, { f: 50, labelAt: 0.35 }]; // labels clear of the VC, IC and VT labels

function drawVtVe(ctx, num, withF = false) {
  const { ex, sp, raw, pr } = ctx;
  const vtMax = niceMax(sp.fvc * 1.1, 5);
  const p = make(ctx, num, 'VT vs VE', { min: 0, max: ctx.veMax, label: 'VE (L/min)' }, { min: 0, max: vtMax, label: 'VT (L)' });
  if (ctx.ranges) p.band(0.5 * sp.fvc, 0.6 * sp.fvc, 'nr', 'usual peak VT');
  p.hline(sp.fvc, 'pred', 'VC', false, 'end');
  p.hline(sp.ic, 'pred', 'IC (rest)', false, 'end');
  p.vline(sp.mvv, 'pred', 'MVV', 'ref-label', 0);
  for (const { f, labelAt } of withF ? F_LINES : []) {
    const ve = Math.min(ctx.veMax, vtMax * f); // VT = VE / f, up to the edge of the plot
    p.segment(0, 0, ve, ve / f, 'f-line');
    p.labels.push(`<text class="ref-label" x="${(p.sx(ve * labelAt) + 4).toFixed(1)}" y="${(p.syl(ve * labelAt / f) + 10).toFixed(1)}">${f}/min</text>`);
  }
  p.dots(ex.map((x) => ({ x: x.ve, y: x.vt })), 'c-a');
  // serial IC maneuvers (rest, then every 2 min of exercise): a falling IC shows dynamic hyperinflation
  const icTimes = [150];
  for (let t = pr.rest + 90; t < pr.tEnd - 10; t += 120) icTimes.push(t);
  const icPts = icTimes.map((t) => raw.find((x) => x.t >= t)).filter(Boolean);
  p.parts.push(`<g class="ic-marks">${icPts.map((x) => {
    const px = p.sx(x.ve), py = p.syl(x.ic);
    return `<path d="M${px},${py - 5}L${px + 5},${py + 4}L${px - 5},${py + 4}Z"/>`;
  }).join('')}</g>`);
  p.legend([['VT', 'c-a'], ['IC maneuver', 'c-ic']]);
  return p;
}

function drawSpo2Time(ctx, num) {
  const { b, m } = ctx;
  const p = make(ctx, num, 'SpO2', ctx.tx, { min: 80, max: 100, label: 'SpO2 (%)' });
  if (ctx.ranges) p.band(m.spo2Rest - LIMITS.spo2DropSignificant.value + 0.5, 100, 'nr', 'within 4 points of rest');
  phaseLines(ctx, p);
  p.dots(b.map((x) => ({ x: tmin(x.t), y: x.spo2, rec: ctx.rec(x) })), 'c-a');
  return p;
}
