/**
 * Nine-panel display (Wasserman 6e layout) drawn as SVG strings with one dot per breath.
 *
 *   1 VO2, VCO2 (L/min) and WR (W) vs time        2 HR and O2 pulse vs time       3 VCO2 and HR vs VO2 (V-slope)
 *   4 VE/VO2 and VE/VCO2 vs time                  5 VE vs time, MVV                6 VE vs VCO2
 *   7 PETO2 and PETCO2 vs time                    8 RER vs time                    9 VT vs VE, IC, VC, MVV
 *
 * Panel 1 plots WR on a scale one tenth of the VO2 scale (100 W per 1 L/min), so a ΔVO2/ΔWR of
 * 10 mL/min/W runs parallel to the WR line. Panel 3 uses equal VO2 and VCO2 scales so the dashed
 * diagonal has a slope of 1. Colors are CSS classes resolved from src/styles/tokens.css.
 * The functions are pure: case in, markup out. No DOM access, so they run under node --test.
 */
import { PHASE } from '../core/model.js';

const W = 360, H = 250, M = { l: 46, r: 46, t: 26, b: 34 };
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
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Axis scale helper. */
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
    this.parts = [];
  }
  axes() {
    const { x, yl, yr } = this;
    const out = [];
    const xs = niceStep(x.max - x.min, 5), ys = niceStep(yl.max - yl.min, 5);
    for (let v = Math.ceil(x.min / xs) * xs; v <= x.max + 1e-9; v += xs) {
      const px = this.sx(v);
      out.push(`<line class="grid" x1="${px}" y1="${M.t}" x2="${px}" y2="${M.t + PH}"/>`);
      out.push(`<text class="tick" x="${px}" y="${M.t + PH + 13}" text-anchor="middle">${fmt(v)}</text>`);
    }
    for (let v = Math.ceil(yl.min / ys) * ys; v <= yl.max + 1e-9; v += ys) {
      const py = this.syl(v);
      out.push(`<line class="grid" x1="${M.l}" y1="${py}" x2="${M.l + PW}" y2="${py}"/>`);
      out.push(`<text class="tick ${yl.cls || ''}" x="${M.l - 5}" y="${py + 3.5}" text-anchor="end">${fmt(v)}</text>`);
    }
    if (yr) {
      const rs = niceStep(yr.max - yr.min, 5);
      for (let v = Math.ceil(yr.min / rs) * rs; v <= yr.max + 1e-9; v += rs) {
        out.push(`<text class="tick ${yr.cls || ''}" x="${M.l + PW + 5}" y="${this.syr(v) + 3.5}">${fmt(v)}</text>`);
      }
      out.push(`<text class="axis-label ${yr.cls || ''}" transform="translate(${W - 8},${M.t + PH / 2}) rotate(90)" text-anchor="middle">${esc(yr.label)}</text>`);
    }
    out.push(`<rect class="frame" x="${M.l}" y="${M.t}" width="${PW}" height="${PH}"/>`);
    out.push(`<text class="axis-label" x="${M.l + PW / 2}" y="${H - 5}" text-anchor="middle">${esc(x.label)}</text>`);
    out.push(`<text class="axis-label ${yl.cls || ''}" transform="translate(11,${M.t + PH / 2}) rotate(-90)" text-anchor="middle">${esc(yl.label)}</text>`);
    out.push(`<text class="panel-title" x="${M.l}" y="15"><tspan class="panel-num">${this.num}</tspan> ${esc(this.title)}</text>`);
    return out.join('');
  }
  dots(points, cls, right = false, r = 1.7) {
    const sy = right ? this.syr : this.syl;
    const ax = right ? this.yr : this.yl;
    const out = [];
    for (const p of points) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      if (p.x < this.x.min || p.x > this.x.max || p.y < ax.min || p.y > ax.max) continue;
      out.push(`<circle cx="${this.sx(p.x).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="${r}"${p.rec ? ' class="rec"' : ''}/>`);
    }
    this.parts.push(`<g class="dots ${cls}">${out.join('')}</g>`);
  }
  polyline(points, cls, right = false) {
    const sy = right ? this.syr : this.syl;
    const d = points.map((p) => `${this.sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
    this.parts.push(`<polyline class="${cls}" points="${d}"/>`);
  }
  /** Horizontal reference line. Labels sit at the left (or right) end, below the line when it is near the top. */
  hline(y, cls, label, right = false, align = 'start') {
    const sy = right ? this.syr : this.syl;
    const ax = right ? this.yr : this.yl;
    if (y < ax.min || y > ax.max) return;
    const py = sy(y);
    this.parts.push(`<line class="${cls}" x1="${M.l}" y1="${py}" x2="${M.l + PW}" y2="${py}"/>`);
    const ly = py - M.t > 14 ? py - 3 : py + 11;
    const lx = align === 'end' ? M.l + PW - 4 : M.l + 4;
    if (label) this.parts.push(`<text class="ref-label" x="${lx}" y="${ly}" text-anchor="${align}">${esc(label)}</text>`);
  }
  /** Vertical line. Reference labels sit at the top; reveal labels sit at the bottom, one row per marker. */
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
  svg() {
    return `<svg class="panel" viewBox="0 0 ${W} ${H}" role="img" aria-label="Panel ${this.num}: ${esc(this.title)}">${this.axes()}${this.parts.join('')}</svg>`;
  }
}

/**
 * @param {object} c case from buildCase
 * @param {{ reveal?: boolean }} opts
 * @returns {string[]} nine SVG strings, panels 1 to 9
 */
export function renderPanels(c, opts = {}) {
  const b = c.breaths;
  const pr = c.protocol, m = c.summary, sp = c.spirometry;
  const tmin = (t) => t / 60;
  const tMax = Math.ceil((pr.tEnd + pr.recovery) / 60);
  const rec = (x) => x.phase === PHASE.RECOVERY;
  const tx = { min: 0, max: tMax, label: 'Time (min)' };
  const phaseLines = (p) => {
    p.vline(pr.rest / 60, 'phase');
    p.vline(pr.tRamp0 / 60, 'phase');
    p.vline(pr.tEnd / 60, 'phase');
  };
  const atMarks = (p, timeAxis) => {
    if (!opts.reveal) return;
    if (timeAxis) {
      if (m.atTime != null) p.vline(m.atTime / 60, 'reveal', 'AT', 'reveal-label', 0);
      if (m.rcpTime != null) p.vline(m.rcpTime / 60, 'reveal', 'RCP', 'reveal-label', 1);
    }
  };

  const maxVO2 = Math.max(...b.map((x) => x.vo2), ...b.map((x) => x.vco2), c.pred.peakVO2) / 1000;
  const vMax = niceMax(maxVO2 * 1.05, 5);

  // 1
  const p1 = new Panel(1, 'VO2, VCO2 and WR', tx,
    { min: 0, max: vMax, label: 'VO2, VCO2 (L/min)' }, { min: 0, max: vMax * 100, label: 'WR (W)', cls: 'c-wr' });
  phaseLines(p1);
  p1.hline(c.pred.peakVO2 / 1000, 'pred', 'pred peak VO2');
  p1.dots(b.map((x) => ({ x: tmin(x.t), y: x.vco2 / 1000, rec: rec(x) })), 'c-b');
  p1.dots(b.map((x) => ({ x: tmin(x.t), y: x.vo2 / 1000, rec: rec(x) })), 'c-a');
  p1.polyline([
    { x: pr.rest / 60, y: 0 }, { x: pr.tRamp0 / 60, y: 0 }, { x: pr.tEnd / 60, y: m.peakWR }, { x: pr.tEnd / 60, y: 0 }, { x: tMax, y: 0 },
  ], 'wr-line', true);
  p1.legend([['VO2', 'c-a'], ['VCO2', 'c-b'], ['WR', 'c-wr']]);

  // 2
  const hrMax = niceMax(Math.max(c.pred.peakHR, ...b.map((x) => x.hr)) * 1.05);
  const o2pMax = niceMax(Math.max(c.pred.o2Pulse, ...b.filter((x) => !rec(x)).map((x) => x.o2p)) * 1.1);
  const p2 = new Panel(2, 'HR and O2 pulse', tx,
    { min: 40, max: hrMax, label: 'HR (beats/min)' }, { min: 0, max: o2pMax, label: 'O2 pulse (mL/beat)', cls: 'c-b' });
  phaseLines(p2);
  p2.hline(c.pred.o2Pulse, 'pred', 'pred peak O2 pulse', true);
  p2.dots(b.map((x) => ({ x: tmin(x.t), y: x.hr, rec: rec(x) })), 'c-a');
  p2.dots(b.map((x) => ({ x: tmin(x.t), y: x.o2p, rec: rec(x) })), 'c-b', true);
  p2.legend([['HR', 'c-a'], ['O2 pulse', 'c-b']]);

  // 3
  const p3 = new Panel(3, 'V-slope and HR vs VO2', { min: 0, max: vMax, label: 'VO2 (L/min)' },
    { min: 0, max: vMax, label: 'VCO2 (L/min)', cls: 'c-b' }, { min: 40, max: hrMax, label: 'HR (beats/min)', cls: 'c-a' });
  p3.parts.push(`<line class="pred" x1="${p3.sx(0)}" y1="${p3.syl(0)}" x2="${p3.sx(vMax)}" y2="${p3.syl(vMax)}"/>`);
  p3.hline(c.pred.peakHR, 'pred', 'pred peak HR', true);
  p3.mark(c.pred.peakVO2 / 1000, c.pred.peakHR, 'pred-x', true);
  const ex = b.filter((x) => x.phase !== PHASE.RECOVERY && x.phase !== PHASE.REST);
  p3.dots(ex.map((x) => ({ x: x.vo2 / 1000, y: x.vco2 / 1000 })), 'c-b');
  p3.dots(ex.map((x) => ({ x: x.vo2 / 1000, y: x.hr })), 'c-a', true);
  if (opts.reveal && m.atVO2 != null) p3.vline(m.atVO2 / 1000, 'reveal', 'AT', 'reveal-label', 0);
  p3.legend([['VCO2', 'c-b'], ['HR', 'c-a']]);

  // 4
  const eqMax = niceMax(Math.max(50, ...b.filter((x) => x.phase !== PHASE.REST).map((x) => x.veVco2)) * 1.05);
  const p4 = new Panel(4, 'Ventilatory equivalents', tx, { min: 0, max: Math.min(eqMax, 90), label: 'VE/VO2, VE/VCO2' });
  phaseLines(p4);
  p4.dots(b.map((x) => ({ x: tmin(x.t), y: x.veVo2, rec: rec(x) })), 'c-a');
  p4.dots(b.map((x) => ({ x: tmin(x.t), y: x.veVco2, rec: rec(x) })), 'c-b');
  atMarks(p4, true);
  p4.legend([['VE/VO2', 'c-a'], ['VE/VCO2', 'c-b']]);

  // 5
  const veMax = niceMax(Math.max(sp.mvv, ...b.map((x) => x.ve)) * 1.08);
  const p5 = new Panel(5, 'VE', tx, { min: 0, max: veMax, label: 'VE (L/min)' });
  phaseLines(p5);
  p5.hline(sp.mvv, 'pred', 'MVV');
  p5.dots(b.map((x) => ({ x: tmin(x.t), y: x.ve, rec: rec(x) })), 'c-a');
  atMarks(p5, true);

  // 6
  const vco2Max = niceMax(Math.max(...b.map((x) => x.vco2)) / 1000 * 1.05);
  const p6 = new Panel(6, 'VE vs VCO2', { min: 0, max: vco2Max, label: 'VCO2 (L/min)' }, { min: 0, max: veMax, label: 'VE (L/min)' });
  p6.dots(ex.map((x) => ({ x: x.vco2 / 1000, y: x.ve })), 'c-a');

  // 7
  const p7 = new Panel(7, 'End-tidal PO2 and PCO2', tx,
    { min: 60, max: 140, label: 'PETO2 (mmHg)', cls: 'c-a' }, { min: 10, max: 60, label: 'PETCO2 (mmHg)', cls: 'c-b' });
  phaseLines(p7);
  p7.dots(b.map((x) => ({ x: tmin(x.t), y: x.peto2, rec: rec(x) })), 'c-a');
  p7.dots(b.map((x) => ({ x: tmin(x.t), y: x.petco2, rec: rec(x) })), 'c-b', true);
  atMarks(p7, true);
  p7.legend([['PETO2', 'c-a'], ['PETCO2', 'c-b']]);

  // 8
  const p8 = new Panel(8, 'RER', tx, { min: 0.6, max: 1.6, label: 'RER' });
  phaseLines(p8);
  p8.hline(1, 'pred');
  p8.dots(b.map((x) => ({ x: tmin(x.t), y: x.r, rec: rec(x) })), 'c-a');

  // 9
  const vtMax = niceMax(sp.fvc * 1.1, 5);
  const p9 = new Panel(9, 'VT vs VE', { min: 0, max: veMax, label: 'VE (L/min)' }, { min: 0, max: vtMax, label: 'VT (L)' });
  p9.hline(sp.fvc, 'pred', 'VC', false, 'end');
  p9.hline(sp.ic, 'pred', 'IC (rest)', false, 'end');
  p9.vline(sp.mvv, 'pred', 'MVV', 'ref-label', 0);
  p9.dots(ex.map((x) => ({ x: x.ve, y: x.vt })), 'c-a');
  // serial IC maneuvers (rest, then every 2 min of exercise): a falling IC shows dynamic hyperinflation
  const icTimes = [150];
  for (let t = pr.rest + 90; t < pr.tEnd - 10; t += 120) icTimes.push(t);
  const icPts = icTimes.map((t) => b.find((x) => x.t >= t)).filter(Boolean);
  p9.parts.push(`<g class="ic-marks">${icPts.map((x) => {
    const px = p9.sx(x.ve), py = p9.syl(x.ic);
    return `<path d="M${px},${py - 5}L${px + 5},${py + 4}L${px - 5},${py + 4}Z"/>`;
  }).join('')}</g>`);
  p9.legend([['VT', 'c-a'], ['IC maneuver', 'c-ic']]);

  return [p1, p2, p3, p4, p5, p6, p7, p8, p9].map((p) => p.svg());
}
