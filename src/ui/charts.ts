// Small canvas chart library in the game's broadcast style (no dependencies).

import { TABLE } from '../engine/physics';

export const C = {
  bg: 'rgba(8,12,22,0.0)', grid: 'rgba(148,163,184,0.14)', axis: 'rgba(203,213,225,0.55)', text: '#cbd5e1', dim: '#64748b',
  me: '#22d3ee', opp: '#f43f5e', good: '#4ade80', bad: '#f87171', warn: '#fbbf24', top: '#fb923c', back: '#60a5fa', side: '#4ade80',
};
const FONT = '"Bahnschrift", "DIN Alternate", "Segoe UI", sans-serif';

export function chartCanvas(w: number, h: number, cls = 'chart'): { c: HTMLCanvasElement; x: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  c.style.width = w + 'px'; c.style.height = h + 'px';
  c.className = cls;
  const x = c.getContext('2d')!;
  x.scale(dpr, dpr);
  x.font = `12px ${FONT}`;
  return { c, x };
}

function text(x: CanvasRenderingContext2D, s: string, px: number, py: number, color = C.text, size = 12, align: CanvasTextAlign = 'left', base: CanvasTextBaseline = 'alphabetic', weight = 400) {
  x.fillStyle = color; x.font = `${weight} ${size}px ${FONT}`; x.textAlign = align; x.textBaseline = base; x.fillText(s, px, py);
}

export interface Series { values: number[]; color: string; label?: string; fill?: boolean; width?: number; dash?: number[] }

/** Line chart. markers: vertical lines with labels (e.g. game ends). */
export function lineChart(w: number, h: number, series: Series[], o: { yMin?: number; yMax?: number; ref?: number; yFmt?: (v: number) => string; markers?: { i: number; label: string }[]; xLabel?: string; title?: string } = {}): HTMLCanvasElement {
  const { c, x } = chartCanvas(w, h);
  const L = 42, R = 12, T = o.title ? 26 : 12, B = 26;
  const n = Math.max(2, ...series.map(s => s.values.length));
  const all = series.flatMap(s => s.values);
  const yMin = o.yMin ?? Math.min(...all, 0), yMax = o.yMax ?? Math.max(...all, 1);
  const X = (i: number) => L + (i / (n - 1)) * (w - L - R);
  const Y = (v: number) => T + (1 - (v - yMin) / (yMax - yMin || 1)) * (h - T - B);
  if (o.title) text(x, o.title, L, 16, C.text, 13, 'left', 'alphabetic', 600);
  x.strokeStyle = C.grid; x.lineWidth = 1;
  for (let k = 0; k <= 4; k++) {
    const v = yMin + ((yMax - yMin) * k) / 4, py = Y(v);
    x.beginPath(); x.moveTo(L, py); x.lineTo(w - R, py); x.stroke();
    text(x, o.yFmt ? o.yFmt(v) : v.toFixed(0), L - 6, py, C.dim, 11, 'right', 'middle');
  }
  if (o.ref !== undefined) { x.setLineDash([4, 4]); x.strokeStyle = C.axis; x.beginPath(); x.moveTo(L, Y(o.ref)); x.lineTo(w - R, Y(o.ref)); x.stroke(); x.setLineDash([]); }
  for (const mk of o.markers ?? []) {
    x.strokeStyle = 'rgba(251,191,36,0.35)'; x.beginPath(); x.moveTo(X(mk.i), T); x.lineTo(X(mk.i), h - B); x.stroke();
    text(x, mk.label, X(mk.i) + 3, T + 10, C.warn, 10);
  }
  for (const s of series) {
    if (!s.values.length) continue;
    x.strokeStyle = s.color; x.lineWidth = s.width ?? 2; x.setLineDash(s.dash ?? []);
    x.beginPath();
    s.values.forEach((v, i) => (i ? x.lineTo(X(i), Y(v)) : x.moveTo(X(i), Y(v))));
    x.stroke(); x.setLineDash([]);
    if (s.fill) {
      x.lineTo(X(s.values.length - 1), Y(yMin)); x.lineTo(X(0), Y(yMin)); x.closePath();
      const g = x.createLinearGradient(0, T, 0, h - B); g.addColorStop(0, s.color + '55'); g.addColorStop(1, s.color + '00');
      x.fillStyle = g; x.fill();
    }
  }
  if (o.xLabel) text(x, o.xLabel, w - R, h - 6, C.dim, 11, 'right');
  let lx = L + 4;
  for (const s of series) if (s.label) { x.fillStyle = s.color; x.fillRect(lx, h - 14, 10, 3); text(x, s.label, lx + 14, h - 9, C.text, 11); lx += 24 + x.measureText(s.label).width; }
  return c;
}

export interface BarItem { label: string; value: number; value2?: number; color?: string; color2?: string; note?: string }

/** Horizontal bars; value2 draws a stacked second segment. */
export function barChart(w: number, items: BarItem[], o: { max?: number; fmt?: (v: number) => string; rowH?: number; labelW?: number; title?: string } = {}): HTMLCanvasElement {
  const rowH = o.rowH ?? 24, top = o.title ? 26 : 6;
  const h = top + items.length * rowH + 6;
  const { c, x } = chartCanvas(w, h);
  const LW = o.labelW ?? 130;
  const max = o.max ?? Math.max(1, ...items.map(i => i.value + (i.value2 ?? 0)));
  x.font = `600 12px ${FONT}`;
  const R = Math.max(46, ...items.map(it => x.measureText(it.note ?? (o.fmt ? o.fmt(it.value) : String(Math.round(it.value)))).width + 14));
  if (o.title) text(x, o.title, 0, 16, C.text, 13, 'left', 'alphabetic', 600);
  items.forEach((it, k) => {
    const y = top + k * rowH;
    text(x, it.label, LW - 8, y + rowH / 2, C.text, 12, 'right', 'middle');
    x.fillStyle = 'rgba(148,163,184,0.08)'; x.fillRect(LW, y + 4, w - LW - R, rowH - 8);
    const w1 = ((w - LW - R) * it.value) / max;
    x.fillStyle = it.color ?? C.me; x.fillRect(LW, y + 4, w1, rowH - 8);
    if (it.value2) { x.fillStyle = it.color2 ?? C.opp; x.fillRect(LW + w1, y + 4, ((w - LW - R) * it.value2) / max, rowH - 8); }
    text(x, it.note ?? (o.fmt ? o.fmt(it.value) : String(Math.round(it.value))), w - R + 6, y + rowH / 2, C.text, 12, 'left', 'middle', 600);
  });
  return c;
}

/** Vertical histogram with won/lost stacking. */
export function columnChart(w: number, h: number, items: { label: string; a: number; b: number }[], o: { aColor?: string; bColor?: string; title?: string; aLabel?: string; bLabel?: string } = {}): HTMLCanvasElement {
  const { c, x } = chartCanvas(w, h);
  const T = o.title ? 28 : 10, B = 34, L = 28, R = 8;
  const max = Math.max(1, ...items.map(i => i.a + i.b));
  if (o.title) text(x, o.title, L, 16, C.text, 13, 'left', 'alphabetic', 600);
  const bw = (w - L - R) / items.length;
  items.forEach((it, k) => {
    const px = L + k * bw + bw * 0.18, ww = bw * 0.64;
    const ha = ((h - T - B) * it.a) / max, hb = ((h - T - B) * it.b) / max;
    x.fillStyle = o.aColor ?? C.me; x.fillRect(px, h - B - ha, ww, ha);
    x.fillStyle = o.bColor ?? C.opp; x.fillRect(px, h - B - ha - hb, ww, hb);
    text(x, it.label, px + ww / 2, h - B + 14, C.dim, 11, 'center');
    if (it.a + it.b) text(x, `${it.a}/${it.a + it.b}`, px + ww / 2, h - B - ha - hb - 4, C.text, 10, 'center');
  });
  if (o.aLabel) { x.fillStyle = o.aColor ?? C.me; x.fillRect(L, h - 10, 10, 4); text(x, o.aLabel, L + 14, h - 5, C.text, 11); }
  if (o.bLabel) { x.fillStyle = o.bColor ?? C.opp; x.fillRect(L + 90, h - 10, 10, 4); text(x, o.bLabel, L + 104, h - 5, C.text, 11); }
  return c;
}

/** Top-down half table as seen from the near player: for the far half (side -1) the net is at the bottom. */
export function tableHeat(w: number, grid: number[][], dots: { x: number; z: number; color: string }[], o: { title?: string; side: 1 | -1 } = { side: -1 }): HTMLCanvasElement {
  const top = o.title ? 24 : 4;
  const tw = w - 8, th = tw * (TABLE.halfL / TABLE.W);
  const h = top + th + 10;
  const { c, x } = chartCanvas(w, h);
  if (o.title) text(x, o.title, 4, 16, C.text, 13, 'left', 'alphabetic', 600);
  const ox = 4, oy = top + 3;
  // depth fraction (0 = net, 1 = end line) -> canvas y
  const Yd = (d: number) => (o.side === -1 ? oy + (1 - d) * th : oy + d * th);
  x.fillStyle = '#1e3a8a'; x.fillRect(ox, oy, tw, th);
  const max = Math.max(1, ...grid.flat());
  const nz = grid.length, nx = grid[0].length;
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const v = grid[iz][ix] / max;
    if (!v) continue;
    x.fillStyle = `rgba(251,146,60,${0.12 + 0.7 * v})`;
    const y0 = Yd(iz / nz), y1 = Yd((iz + 1) / nz);
    x.fillRect(ox + (ix * tw) / nx, Math.min(y0, y1), tw / nx, Math.abs(y1 - y0));
  }
  x.strokeStyle = '#ffffff'; x.lineWidth = 2; x.strokeRect(ox, oy, tw, th);
  x.lineWidth = 1; x.beginPath(); x.moveTo(ox + tw / 2, oy); x.lineTo(ox + tw / 2, oy + th); x.stroke();
  x.fillStyle = '#e2e8f0'; x.fillRect(ox - 2, Yd(0) - 1.5, tw + 4, 3); // net
  for (const d of dots) {
    const px = (d.x + TABLE.halfW) / TABLE.W;
    const pz = Math.min(1, Math.abs(d.z) / TABLE.halfL);
    x.fillStyle = d.color; x.beginPath(); x.arc(ox + px * tw, Yd(pz), 3, 0, Math.PI * 2); x.fill();
  }
  return c;
}

/** Radar chart for attributes. */
export function radar(size: number, labels: string[], a: number[], b?: number[], o: { max?: number; aColor?: string; bColor?: string } = {}): HTMLCanvasElement {
  const { c, x } = chartCanvas(size, size);
  const cx = size / 2, cy = size / 2, r = size / 2 - 34, n = labels.length, max = o.max ?? 100;
  const P = (i: number, v: number) => { const a0 = -Math.PI / 2 + (i / n) * Math.PI * 2; return [cx + Math.cos(a0) * r * v, cy + Math.sin(a0) * r * v]; };
  x.strokeStyle = C.grid;
  for (let k = 1; k <= 4; k++) { x.beginPath(); for (let i = 0; i <= n; i++) { const [px, py] = P(i % n, k / 4); i ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke(); }
  for (let i = 0; i < n; i++) { const [px, py] = P(i, 1); x.beginPath(); x.moveTo(cx, cy); x.lineTo(px, py); x.stroke(); const [lx, ly] = P(i, 1.16); text(x, labels[i], lx, ly, C.text, 10, 'center', 'middle'); }
  const poly = (vals: number[], col: string) => {
    x.beginPath(); vals.forEach((v, i) => { const [px, py] = P(i, Math.max(0, v) / max); i ? x.lineTo(px, py) : x.moveTo(px, py); }); x.closePath();
    x.fillStyle = col + '33'; x.fill(); x.strokeStyle = col; x.lineWidth = 2; x.stroke();
  };
  if (b) poly(b, o.bColor ?? C.opp);
  poly(a, o.aColor ?? C.me);
  return c;
}

/** Scatter plot with optional identity line. */
export function scatter(w: number, h: number, pts: { x: number; y: number; color: string }[], o: { xr: [number, number]; yr: [number, number]; xLabel: string; yLabel: string; diag?: boolean; title?: string }): HTMLCanvasElement {
  const { c, x } = chartCanvas(w, h);
  const L = 44, R = 10, T = o.title ? 26 : 10, B = 30;
  const X = (v: number) => L + ((v - o.xr[0]) / (o.xr[1] - o.xr[0])) * (w - L - R);
  const Y = (v: number) => T + (1 - (v - o.yr[0]) / (o.yr[1] - o.yr[0])) * (h - T - B);
  if (o.title) text(x, o.title, L, 16, C.text, 13, 'left', 'alphabetic', 600);
  x.strokeStyle = C.grid;
  for (let k = 0; k <= 4; k++) {
    const vx = o.xr[0] + ((o.xr[1] - o.xr[0]) * k) / 4, vy = o.yr[0] + ((o.yr[1] - o.yr[0]) * k) / 4;
    x.beginPath(); x.moveTo(X(vx), T); x.lineTo(X(vx), h - B); x.stroke();
    x.beginPath(); x.moveTo(L, Y(vy)); x.lineTo(w - R, Y(vy)); x.stroke();
    text(x, vx.toFixed(0), X(vx), h - B + 13, C.dim, 10, 'center');
    text(x, vy.toFixed(0), L - 5, Y(vy), C.dim, 10, 'right', 'middle');
  }
  if (o.diag) { x.strokeStyle = C.axis; x.setLineDash([4, 4]); x.beginPath(); x.moveTo(X(Math.max(o.xr[0], o.yr[0])), Y(Math.max(o.xr[0], o.yr[0]))); x.lineTo(X(Math.min(o.xr[1], o.yr[1])), Y(Math.min(o.xr[1], o.yr[1]))); x.stroke(); x.setLineDash([]); }
  for (const p of pts) { x.fillStyle = p.color; x.globalAlpha = 0.8; x.beginPath(); x.arc(X(p.x), Y(p.y), 3.2, 0, Math.PI * 2); x.fill(); }
  x.globalAlpha = 1;
  text(x, o.xLabel, w - R, h - 4, C.dim, 11, 'right');
  x.save(); x.translate(11, T); x.rotate(-Math.PI / 2); text(x, o.yLabel, 0, 0, C.dim, 11, 'right', 'top'); x.restore();
  return c;
}

/** Beta density curves (for the Rival Brain dashboard). */
export function betaCurves(w: number, h: number, items: { label: string; a: number; b: number; color: string }[], title?: string): HTMLCanvasElement {
  const { c, x } = chartCanvas(w, h);
  const L = 10, R = 10, T = title ? 26 : 8, B = 22;
  if (title) text(x, title, L, 16, C.text, 13, 'left', 'alphabetic', 600);
  const N = 120;
  const lgamma = (z: number): number => {
    const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = z, t = z + 5.5; t -= (z + 0.5) * Math.log(t); let s = 1.000000000190015;
    for (const k of g) s += k / ++y;
    return -t + Math.log((2.5066282746310005 * s) / z);
  };
  const dens = (p: number, a: number, b: number) => Math.exp((a - 1) * Math.log(p) + (b - 1) * Math.log(1 - p) - (lgamma(a) + lgamma(b) - lgamma(a + b)));
  const curves = items.map(it => Array.from({ length: N }, (_, i) => dens((i + 0.5) / N, it.a, it.b)));
  const max = Math.max(1, ...curves.flat().filter(Number.isFinite));
  x.strokeStyle = C.grid; x.beginPath(); x.moveTo(L, h - B); x.lineTo(w - R, h - B); x.stroke();
  for (const v of [0, 0.25, 0.5, 0.75, 1]) text(x, `${v * 100}%`, L + v * (w - L - R), h - 6, C.dim, 10, 'center');
  curves.forEach((cv, k) => {
    x.strokeStyle = items[k].color; x.lineWidth = 2; x.beginPath();
    cv.forEach((d, i) => { const px = L + ((i + 0.5) / N) * (w - L - R), py = h - B - (Math.min(d, max) / max) * (h - T - B); i ? x.lineTo(px, py) : x.moveTo(px, py); });
    x.stroke();
  });
  return c;
}
