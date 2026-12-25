// Stroke model: what a racket does to the ball.
//
// Design: for a stroke we first compute the *intended* shot (speed, spin, target)
// and solve the launch velocity that lands it on target with that spin. Then we apply
// errors that mirror real table tennis:
//   * spin misread: an under-estimated incoming topspin makes the ball fly high/long,
//     under-estimated backspin drops it into the net (scaled by rubber sensitivity);
//   * execution noise from skill, power, contact quality, fatigue and pressure;
//   * stroke/ball suitability (pushing a heavy topspin pops it up, blocking backspin dies).

import { BallState, NET, PHYS, TABLE, SURFACE_Y, spinComponents, spinFrom, stepBall } from './physics';
import { Rng, V3, clamp, lerp } from './math';
import { Attributes, Blade, Hand, Rubber, ServeChoice, Side, StrokeType, Wing, SERVE_STYLE_SIDE } from './types';

export interface StrokeDef {
  lead: number;               // seconds from swing start to contact
  speed: [number, number];    // launch speed at power 0..1 (m/s)
  top: [number, number];      // generated topspin at power 0..1 (rad/s, negative = backspin)
  sens: number;               // sensitivity to incoming spin
  noise: number;              // base landing scatter (m, 1 sigma) at skill 50
  carry: number;              // how much of the rubber's spin carry applies
  attack: boolean;            // uses the power attribute
  recover: number;            // seconds after contact before another swing can start
  clear: number;               // preferred minimum net clearance (m)
}

export const STROKES: Record<StrokeType, StrokeDef> = {
  loop:  { lead: 0.17, speed: [11.5, 21], top: [330, 760], sens: 0.62, noise: 0.101, carry: 0.3, attack: true, recover: 0.30, clear: 0.1 },
  drive: { lead: 0.13, speed: [10, 16.5], top: [120, 260], sens: 0.85, noise: 0.095, carry: 0.6, attack: true, recover: 0.24, clear: 0.05 },
  smash: { lead: 0.15, speed: [17, 27], top: [40, 140], sens: 0.5, noise: 0.146, carry: 0.2, attack: true, recover: 0.34, clear: 0.04 },
  flick: { lead: 0.11, speed: [8, 13.5], top: [170, 380], sens: 0.8, noise: 0.112, carry: 0.5, attack: true, recover: 0.24, clear: 0.05 },
  push:  { lead: 0.11, speed: [4.2, 6.6], top: [-170, -390], sens: 1.0, noise: 0.084, carry: 1.0, attack: false, recover: 0.2, clear: 0.035 },
  block: { lead: 0.09, speed: [7, 12], top: [40, 120], sens: 1.05, noise: 0.095, carry: 1.0, attack: false, recover: 0.2, clear: 0.04 },
  chop:  { lead: 0.16, speed: [8, 12], top: [-330, -720], sens: 0.65, noise: 0.101, carry: 1.0, attack: false, recover: 0.3, clear: 0.1 },
  lob:   { lead: 0.16, speed: [8.5, 12.5], top: [260, 520], sens: 0.6, noise: 0.157, carry: 0.5, attack: false, recover: 0.3, clear: 0.5 },
  serve: { lead: 0.12, speed: [3.5, 9], top: [0, 0], sens: 0, noise: 0.055, carry: 0, attack: false, recover: 0.3, clear: 0.02 },
};

/** Test switches for isolating error sources. */
export const DEBUG = { noNoise: false, perfectRead: false };

/** rad of trajectory deviation per rad/s of mis-read spin */
export const SPIN_READ_K = 0.0004;
export const SIDE_READ_K = 0.0003;

// ------------------------------------------------------------------------------------
// Trajectory solver
// ------------------------------------------------------------------------------------

interface Land { cls: -1 | 0 | 1; depth: number; x: number; netClear: number }
const sim: BallState = { p: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 }, w: { x: 0, y: 0, z: 0 } };

function setSim(p0: V3, v: V3, w: V3) {
  sim.p.x = p0.x; sim.p.y = p0.y; sim.p.z = p0.z;
  sim.v.x = v.x; sim.v.y = v.y; sim.v.z = v.z;
  sim.w.x = w.x; sim.w.y = w.y; sim.w.z = w.z;
}

/** How far beside and beyond the table a shot can be aimed (m from the centre). */
export const AIM_LIMIT = { x: 2.0, z: 2.9 } as const;

/** Is a spot (at table height) on the playing surface? */
export const onTable = (x: number, z: number) => Math.abs(x) <= TABLE.halfW && Math.abs(z) <= TABLE.halfL;

/** Flight of a rally shot: must land on targetSide. With `anywhere` the "landing" is where the ball comes down
 *  through table height, on the table or beside / beyond it: that is how a shot is aimed off the table. */
function flyRally(p0: V3, v: V3, w: V3, targetSide: Side, minClear = -1, anywhere = false): Land {
  setSim(p0, v, w);
  let netClear = NaN;
  const n = Math.ceil(2.8 / PHYS.dt);
  for (let i = 0; i < n; i++) {
    const pz = sim.p.z, py = sim.p.y;
    const ev = stepBall(sim, PHYS.dt);
    if (!ev && ((pz > 0 && sim.p.z <= 0) || (pz < 0 && sim.p.z >= 0))) netClear = sim.p.y - NET.top;
    if (!ev && anywhere && py >= SURFACE_Y && sim.p.y < SURFACE_Y) {
      if (sim.p.z * targetSide <= 0) return { cls: -1, depth: 0, x: sim.p.x, netClear };
      if (Number.isFinite(netClear) && Math.abs(sim.p.x) < NET.halfSpan && netClear < minClear) return { cls: -1, depth: 0, x: sim.p.x, netClear };
      return { cls: 0, depth: Math.abs(sim.p.z), x: sim.p.x, netClear };
    }
    if (!ev) continue;
    switch (ev.kind) {
      case 'table':
        if (ev.side === targetSide) {
          if (Number.isFinite(netClear) && netClear < minClear) return { cls: -1, depth: 0, x: ev.x, netClear };
          return { cls: 0, depth: Math.abs(ev.z), x: ev.x, netClear };
        }
        return { cls: -1, depth: 0, x: ev.x, netClear };
      case 'net':
        return { cls: -1, depth: 0, x: ev.x, netClear: -1 };
      case 'tableSide':
        return { cls: sim.p.z * targetSide > 0 ? 1 : -1, depth: 0, x: sim.p.x, netClear };
      case 'floor':
        // reaching the floor without touching the table: past the far end = long; anywhere else the ball
        // dropped short or passed under the net and table (never a landing)
        if (ev.z * targetSide > 0 && Math.abs(ev.z) > TABLE.halfL) return { cls: 1, depth: 9, x: ev.x, netClear };
        return { cls: -1, depth: 0, x: ev.x, netClear };
    }
  }
  return { cls: 1, depth: 9, x: sim.p.x, netClear };
}

/** Flight of a serve: first bounce on server side, second on receiver side. */
function flyServe(p0: V3, v: V3, w: V3, serverSide: Side, anywhere = false): Land {
  setSim(p0, v, w);
  let own = false;
  let netClear = NaN;
  const n = Math.ceil(2.8 / PHYS.dt);
  for (let i = 0; i < n; i++) {
    const pz = sim.p.z, py = sim.p.y;
    const ev = stepBall(sim, PHYS.dt);
    if (!ev && ((pz > 0 && sim.p.z <= 0) || (pz < 0 && sim.p.z >= 0))) netClear = sim.p.y - NET.top;
    if (!ev && anywhere && own && py >= SURFACE_Y && sim.p.y < SURFACE_Y) return sim.p.z * serverSide < 0 ? { cls: 0, depth: Math.abs(sim.p.z), x: sim.p.x, netClear } : { cls: -1, depth: 0, x: sim.p.x, netClear };
    if (!ev) continue;
    switch (ev.kind) {
      case 'table':
        if (!own) {
          if (ev.side === serverSide) { own = true; continue; }
          return { cls: 1, depth: 9, x: ev.x, netClear };
        }
        if (ev.side === serverSide) return { cls: -1, depth: 0, x: ev.x, netClear };
        return { cls: 0, depth: Math.abs(ev.z), x: ev.x, netClear };
      case 'net':
        return { cls: own ? -1 : 1, depth: 0, x: ev.x, netClear: -1 };
      case 'tableSide':
        return { cls: own ? 1 : -1, depth: 0, x: sim.p.x, netClear };
      case 'floor':
        if (!own) return { cls: ev.z * serverSide > 0 ? -1 : 1, depth: 0, x: ev.x, netClear };
        if (ev.z * serverSide > 0) return { cls: -1, depth: 0, x: ev.x, netClear };
        if (Math.abs(ev.z) > TABLE.halfL) return { cls: 1, depth: 9, x: ev.x, netClear };
        return { cls: -1, depth: 0, x: ev.x, netClear }; // under the table: never a landing
    }
  }
  return { cls: 1, depth: 9, x: sim.p.x, netClear };
}

/** Bearing change that moves a straight-line landing point from `land` to `target` (as seen from p0). */
function bearingStep(p0: V3, target: { x: number; z: number }, landX: number, landZ: number): number {
  let d = Math.atan2(target.x - p0.x, target.z - p0.z) - Math.atan2(landX - p0.x, landZ - p0.z);
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

export const velFrom = (speed: number, elev: number, az: number): V3 => ({
  x: speed * Math.cos(elev) * Math.sin(az),
  y: speed * Math.sin(elev),
  z: speed * Math.cos(elev) * Math.cos(az),
});

export interface Solution { v: V3; speed: number; elev: number; az: number; err: number; netClear: number; ok: boolean }

/**
 * Finds a launch velocity from p0 that lands at target (x, depth) with the requested travel-relative spin.
 * Speed is treated as a preference: it is reduced (or raised) when the target cannot be hit at that pace.
 */
export function solveShot(
  p0: V3, target: { x: number; z: number }, speed: number, top: number, side: number,
  mode: 'rally' | 'serve', hitterSide: Side, minClear = 0.02,
): Solution {
  const targetSide = (-hitterSide) as Side;
  const tDepth = Math.abs(target.z), off = !onTable(target.x, target.z);
  const fly = mode === 'rally' ? (p: V3, v: V3, w: V3, sd: Side) => flyRally(p, v, w, sd, minClear, off) : flyServe;
  const flySide = mode === 'rally' ? targetSide : hitterSide;
  const speedFactors = mode === 'rally'
    ? [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.42, 0.35, 0.28, 0.22, 0.17, 1.15, 1.3, 1.5, 1.75, 2.1, 2.5]
    : [1, 0.88, 0.76, 0.66, 0.56, 1.15, 1.3, 1.5];
  const LO = mode === 'serve' ? -1.25 : -0.55;
  // a ball dropped just behind the net needs a high, soft arc that shaves the tape
  const drop = mode === 'rally' && tDepth < 0.35;
  if (drop) minClear = Math.min(minClear, 0.032); // the ball itself needs 2 cm
  const HI = mode === 'serve' ? 0.45 : drop ? 1.38 : 1.05;
  const horiz = Math.hypot(target.x - p0.x, target.z - p0.z);
  let best: Solution | null = null;
  let skipSlower = false;
  let serveScore = Infinity;

  const val = (L: Land) => (L.cls === -1 ? -1e9 : L.cls === 1 ? 1e9 : L.depth - tDepth);

  /** Lowest elevation in [a,b] whose landing depth crosses the target depth. */
  const findElev = (s: number, az: number, a: number, b: number, steps: number): { elev: number; land: Land } | 'short' | 'long' => {
    const w = spinFrom(top, side, Math.sin(az), Math.cos(az));
    const evalAt = (e: number) => fly(p0, velFrom(s, e, az), w, flySide);
    let prevE = a; let prevV = val(evalAt(a));
    let sawNonNeg = prevV >= 0;
    let bestC: { elev: number; land: Land } | null = null;
    let jumped = false;
    for (let k = 1; k <= steps; k++) {
      const e = a + ((b - a) * k) / steps;
      const v = val(evalAt(e));
      if (v >= 0) sawNonNeg = true;
      const up = prevV < 0 && v >= 0;
      const down = prevV >= 0 && prevV < 1e8 && v < 0 && v > -1e8; // depth decreasing through the target
      if (up || down) {
        // l always holds the "short of target" end, h the "at/after target" end
        let l = up ? prevE : e, h = up ? e : prevE;
        for (let it = 0; it < 20; it++) {
          const m = (l + h) / 2;
          if (val(evalAt(m)) < 0) l = m; else h = m;
        }
        const Lh = evalAt(h); const Ll = evalAt(l);
        let c: { elev: number; land: Land } | null = null;
        if (Lh.cls === 0 && (Ll.cls !== 0 || Math.abs(Lh.depth - tDepth) <= Math.abs(Ll.depth - tDepth))) c = { elev: h, land: Lh };
        else if (Ll.cls === 0) c = { elev: l, land: Ll };
        else jumped = true;
        if (c) {
          if (mode === 'rally') return c; // lowest, most direct arc
          // serves: keep the candidate that passes lowest over the net
          const nc = Number.isFinite(c.land.netClear) ? c.land.netClear : 9;
          const bc = bestC ? (Number.isFinite(bestC.land.netClear) ? bestC.land.netClear : 9) : 99;
          if (nc > 0.012 && nc < bc) bestC = c;
          else if (!bestC) bestC = c;
        }
      }
      prevE = e; prevV = v;
    }
    if (bestC) return bestC;
    if (jumped) return 'long';
    return sawNonNeg ? 'long' : 'short';
  };

  if (drop) for (const v of [5, 4.4, 3.9, 3.5, 3.1, 2.8, 2.5, 2.3]) speedFactors.push(v / speed);

  for (const f of speedFactors) {
    const s = speed * f;
    if (s < 2.2) continue;
    if (skipSlower && f < 1 && !drop) continue;
    let az = Math.atan2(target.x - p0.x, target.z - p0.z);
    let cur: { elev: number; land: Land; az: number } | null = null;
    let prev: { az: number; x: number } | null = null;
    let status: 'ok' | 'short' | 'long' = 'ok';
    for (let lat = 0; lat < 7; lat++) {
      let r: ReturnType<typeof findElev> = cur ? findElev(s, az, Math.max(LO, cur.elev - 0.15), Math.min(HI, cur.elev + 0.15), 12) : 'short' as const;
      if (typeof r === 'string') r = findElev(s, az, LO, HI, 40);
      if (typeof r === 'string') { if (!cur) status = r; break; }
      cur = { elev: r.elev, land: r.land, az };
      const dx = target.x - r.land.x;
      if (Math.abs(dx) < 0.008) break;
      // secant step on azimuth -> landing x (falls back to geometric estimate)
      let step = bearingStep(p0, target, r.land.x, targetSide * r.land.depth);
      if (prev && Math.abs(az - prev.az) > 1e-6) {
        const slope = (r.land.x - prev.x) / (az - prev.az);
        if (Math.abs(slope) > 0.05) step = clamp(dx / slope, -0.35, 0.35);
      }
      prev = { az, x: r.land.x };
      az += step;
    }
    if (cur) {
      const err = Math.hypot(cur.land.depth - tDepth, cur.land.x - target.x);
      const sol: Solution = { v: velFrom(s, cur.elev, cur.az), speed: s, elev: cur.elev, az: cur.az, err, netClear: cur.land.netClear, ok: err < 0.06 };
      if (mode === 'rally') {
        if (!best || sol.err < best.err) best = sol;
        if (sol.ok) return sol;
      } else {
        // serves: among on-target solutions prefer low net clearance at close to the intended pace
        const nc = Number.isFinite(sol.netClear) ? sol.netClear : 1;
        const score = (sol.ok ? 0 : 5 + sol.err * 10) + Math.max(0, nc - 0.07) * 3 + Math.abs(f - 1) * 0.35;
        if (!best || score < serveScore) { best = sol; serveScore = score; }
      }
    } else if (status === 'short') {
      skipSlower = true; // cannot reach at this pace: slower will not help
    }
  }
  if (best) return best;
  // Fallback: a gentle ball toward the centre of the target half.
  const az = Math.atan2(0 - p0.x, targetSide * 0.8 - p0.z);
  return { v: velFrom(Math.max(4, speed * 0.4), 0.35, az), speed: Math.max(4, speed * 0.4), elev: 0.35, az, err: 9, netClear: NaN, ok: false };
}

/**
 * Serve solver: 2-D search over (speed, elevation). A serve must bounce on the server's half,
 * then land at the target on the receiver's half, ideally skimming low over the net at close
 * to the intended pace. Grid search, then bisection refine and secant correction for sidespin curve.
 */
export function solveServe(p0: V3, target: { x: number; z: number }, prefSpeed: number, top: number, side: number, serverSide: Side): Solution {
  const tDepth = Math.abs(target.z), off = !onTable(target.x, target.z);
  const horiz = Math.hypot(target.x - p0.x, target.z - p0.z);
  const val = (L: Land) => (L.cls === -1 ? -1e9 : L.cls === 1 ? 1e9 : L.depth - tDepth);
  const E0 = -1.15, E1 = 0.4, NE = 52;
  const speeds: number[] = [];
  for (let k = 0; k < 15; k++) speeds.push(Math.max(2.3, prefSpeed * (0.45 + k * 0.08)));

  let az = Math.atan2(target.x - p0.x, target.z - p0.z);
  let chosen: { s: number; elev: number; land: Land; az: number; total: number } | null = null;
  let prev: { az: number; x: number } | null = null;

  const refineRow = (s: number, azz: number, a: number, b: number, n: number) => {
    const w = spinFrom(top, side, Math.sin(azz), Math.cos(azz));
    const evalAt = (e: number) => flyServe(p0, velFrom(s, e, azz), w, serverSide, off);
    let best: { s: number; elev: number; land: Land; score: number } | null = null;
    let pe = a; let pv = val(evalAt(a));
    for (let k = 1; k <= n; k++) {
      const e = a + ((b - a) * k) / n;
      const v = val(evalAt(e));
      const up = pv < 0 && v >= 0 && v < 1e8;
      const down = pv >= 0 && pv < 1e8 && v < 0 && v > -1e8;
      if (up || down) {
        let l = up ? pe : e, h = up ? e : pe;
        for (let it = 0; it < 18; it++) { const m = (l + h) / 2; if (val(evalAt(m)) < 0) l = m; else h = m; }
        const L = evalAt(h);
        if (L.cls === 0) {
          const nc = Number.isFinite(L.netClear) ? L.netClear : 1;
          const score = Math.abs(L.depth - tDepth) * 20 + Math.max(0, nc - 0.06) * 5 + Math.max(0, nc - 0.2) * 6 + (nc < 0.012 ? 4 : 0) + Math.max(0, 0.035 - nc) * 40
            + Math.abs(s - prefSpeed) / prefSpeed * 0.9;
          if (!best || score < best.score) best = { s, elev: h, land: L, score };
        }
      }
      pe = e; pv = v;
    }
    return best;
  };

  let anchor: { s: number; elev: number } | null = null;
  for (let iter = 0; iter < 7; iter++) {
    let cand: { s: number; elev: number; land: Land; score: number } | null = null;
    const fullGrid = () => {
      let c0: ReturnType<typeof refineRow> = null;
      for (const s of speeds) {
        const c = refineRow(s, az, E0, E1, NE);
        if (c && (!c0 || c.score < c0.score)) c0 = c;
      }
      return c0;
    };
    if (!chosen) cand = fullGrid();
    else {
      const base: { s: number; elev: number } = anchor ?? chosen;
      cand = refineRow(base.s, az, Math.max(E0, base.elev - 0.12), Math.min(E1, base.elev + 0.12), 16)
        ?? refineRow(base.s, az, E0, E1, NE) ?? fullGrid();
      if (cand && Math.abs(cand.s - base.s) > 1e-9) anchor = { s: cand.s, elev: cand.elev };
    }
    if (!cand) break;
    // judge candidates on landing error AND serve quality (net clearance, natural pace): a "perfect" landing
    // from a 40-degree smash-down serve is useless, the slightest execution noise turns it into a fault
    const total = cand.score + Math.abs(cand.land.x - target.x) * 20;
    if (!chosen || total < chosen.total) chosen = { s: cand.s, elev: cand.elev, land: cand.land, az, total };
    if (!anchor) anchor = { s: cand.s, elev: cand.elev };
    const dx = target.x - cand.land.x;
    if (Math.abs(dx) < 0.01) { prev = null; break; }
    let step = bearingStep(p0, target, cand.land.x, -serverSide * cand.land.depth);
    if (prev && Math.abs(az - prev.az) > 1e-6) {
      const slope = (cand.land.x - prev.x) / (az - prev.az);
      if (Math.abs(slope) > 0.05) step = clamp(dx / slope, -0.35, 0.35);
    }
    prev = { az, x: cand.land.x };
    az += step;
  }
  if (chosen) {
    const err = Math.hypot(chosen.land.depth - tDepth, chosen.land.x - target.x);
    return { v: velFrom(chosen.s, chosen.elev, chosen.az), speed: chosen.s, elev: chosen.elev, az: chosen.az, err, netClear: chosen.land.netClear, ok: err < 0.08 };
  }
  // aimed off the table with a short, spinny serve that cannot get there: play it faster and flatter
  if (off && prefSpeed < 9) return solveServe(p0, target, prefSpeed * 1.5, top * 0.5, side * 0.5, serverSide);
  // Fallback: legal but easy serve, straight and medium pace (bounces own half then lands mid-table).
  return solveShot(p0, { x: 0, z: -serverSide * 0.9 }, 5, top * 0.5, side * 0.5, 'serve', serverSide);
}

// ------------------------------------------------------------------------------------
// Shot execution
// ------------------------------------------------------------------------------------

export interface HitterInfo { attrs: Attributes; fh: Rubber; bh: Rubber; blade: Blade; hand: Hand; side: Side }

export type Phase = 'rising' | 'peak' | 'falling';
export const phaseOf = (vy: number): Phase => (vy > 0.45 ? 'rising' : vy < -0.45 ? 'falling' : 'peak');

export interface ShotInput {
  stroke: StrokeType; wing: Wing; power: number;
  target: { x: number; z: number };
  manualOpen: number;          // rad, + opens the racket (ball goes higher)
  perceivedTop: number; perceivedSide: number;
  quality: number;             // contact quality 0..1
  pressure: number;            // 0..1
  fatigue: number;             // 0..1
  steady?: number;             // scales the landing scatter (control assist), default 1
}

export interface ShotOutcome {
  v: V3; w: V3; speed: number; top: number; side: number;
  sigma: number; spinErr: number; suit: number; phase: Phase;
  idealOk: boolean; inTop: number; inSide: number;
}

/** How well a stroke fits the incoming ball (0..1). */
export function suitability(stroke: StrokeType, inTop: number, contactY: number, overTable: boolean): number {
  const h = contactY - SURFACE_Y; // height above the table
  let s = 1;
  switch (stroke) {
    case 'push': s = inTop <= 60 ? 1 : clamp(1 - (inTop - 60) / 520, 0.25, 1); if (h > 0.35) s *= 0.75; break;
    case 'block': s = inTop >= 60 ? 1 : clamp(1 - (60 - inTop) / 520, 0.3, 1); break;
    case 'loop': s = inTop < -250 ? 0.8 : 1; if (overTable && h < 0.12) s *= 0.55; break;
    case 'drive': s = inTop < -150 ? 0.7 : 1; if (overTable && h < 0.1) s *= 0.7; break;
    case 'smash': s = clamp((h - 0.08) / 0.32, 0.2, 1); break;
    case 'flick': s = overTable ? 1 : 0.7; if (inTop > 250) s *= 0.75; break;
    case 'chop': s = inTop > -100 ? 1 : 0.78; if (overTable) s *= 0.6; break;
    case 'lob': s = overTable ? 0.5 : 1; break;
    case 'serve': s = 1; break;
  }
  return s;
}

/** Consistency multiplier: pros are dramatically more consistent than club players. */
export function skillFactor(skill: number): number {
  return 0.25 + 1.5 * Math.pow(clamp(1 - skill / 100, 0, 1), 1.3);
}

/** The attribute mix that governs a stroke. */
export function strokeSkill(a: Attributes, stroke: StrokeType, wing: Wing): number {
  const wingA = wing === 'fh' ? a.forehand : a.backhand;
  switch (stroke) {
    case 'loop': return 0.65 * wingA + 0.2 * a.spin + 0.15 * a.control;
    case 'drive': return 0.7 * wingA + 0.3 * a.control;
    case 'smash': return 0.55 * wingA + 0.3 * a.power + 0.15 * a.control;
    case 'flick': return 0.5 * wingA + 0.3 * a.receive + 0.2 * a.control;
    case 'push': return 0.4 * wingA + 0.3 * a.control + 0.3 * a.receive;
    case 'block': return 0.5 * wingA + 0.5 * a.control;
    case 'chop': return 0.45 * wingA + 0.35 * a.control + 0.2 * a.spin;
    case 'lob': return 0.5 * wingA + 0.3 * a.control + 0.2 * a.footwork;
    case 'serve': return a.serve;
  }
}

export function executeShot(h: HitterInfo, ball: BallState, inp: ShotInput, rng: Rng): ShotOutcome {
  const def = STROKES[inp.stroke];
  const rub = inp.wing === 'fh' ? h.fh : h.bh;
  const a = h.attrs;
  const inc = spinComponents(ball.w, ball.v);
  const vin = Math.hypot(ball.v.x, ball.v.y, ball.v.z);
  const pw = clamp(inp.power, 0, 1);
  const phase = phaseOf(ball.v.y);
  const overTable = Math.abs(ball.p.z) < TABLE.halfL - 0.05 && Math.abs(ball.p.x) < TABLE.halfW;
  const suit = suitability(inp.stroke, inc.top, ball.p.y, overTable);
  const q = clamp(inp.quality, 0, 1);

  // --- intended speed ---
  let speed = lerp(def.speed[0], def.speed[1], pw) * rub.speed * h.blade.speed;
  if (def.attack) speed *= 0.8 + 0.2 * (a.power / 100);
  if (inp.stroke === 'block') speed = clamp(0.42 * vin + lerp(3.5, 7, pw), def.speed[0], def.speed[1] + 3) * rub.speed * h.blade.speed;
  if (phase === 'rising') speed *= 1.05; else if (phase === 'falling') speed *= 0.93;
  speed *= (0.7 + 0.3 * q) * (0.82 + 0.18 * suit);

  // --- intended spin (travel-relative, for the outgoing ball) ---
  let top = lerp(def.top[0], def.top[1], pw) * rub.spin * (0.68 + 0.32 * (a.spin / 100)) * (0.75 + 0.25 * q);
  top += rub.carry * def.carry * inc.top;
  let side = rub.carry * def.carry * 0.45 * inc.side;
  if (inp.stroke === 'flick' && inp.wing === 'bh') side += 120 * h.hand * rub.spin; // "banana" flick

  // --- solve the ideal flight ---
  const tgt = { x: clamp(inp.target.x, -AIM_LIMIT.x, AIM_LIMIT.x), z: inp.target.z }, off = !onTable(tgt.x, tgt.z);
  // the harder the shot, the flatter and lower it passes the net
  const clear = def.attack ? def.clear - Math.max(0, def.clear - 0.045) * clamp((pw - 0.3) / 0.25, 0, 1) : def.clear;
  const sol = solveShot(ball.p, tgt, speed, top, side, 'rally', h.side, clear);

  // --- errors ---
  const skill = strokeSkill(a, inp.stroke, inp.wing);
  const skillF = skillFactor(skill);
  const diff = 1 + Math.max(0, vin - 10) / 25 + Math.abs(inc.top) / 2200;
  const fatigueF = 1 + 0.5 * clamp(inp.fatigue, 0, 1);
  const pressureF = 1 + clamp(inp.pressure, 0, 1) * (0.5 - 0.45 * (a.mental / 100));
  // sigma = landing scatter in metres (1 sd)
  const sigma = def.noise * skillF * diff * (1 + 0.6 * pw * pw) * fatigueF * pressureF
    * (1 + 0.8 * (1 - q)) * (1 + 1.2 * (1 - suit)) / (rub.control * h.blade.control) * (inp.steady ?? 1);

  const phaseSens = phase === 'rising' ? 1.2 : phase === 'falling' ? 0.85 : 1;
  const sens = def.sens * rub.sens * phaseSens;
  const spinErr = DEBUG.perfectRead ? inp.manualOpen : SPIN_READ_K * sens * (inc.top - inp.perceivedTop) + inp.manualOpen;
  const sideErr = DEBUG.perfectRead ? 0 : -SIDE_READ_K * sens * (inc.side - inp.perceivedSide);

  // Unsuitable strokes have a systematic bias, not only noise.
  let bias = 0;
  if (inp.stroke === 'push' && inc.top > 60) bias += (inc.top - 60) * 0.00028;   // pops up
  if (inp.stroke === 'block' && inc.top < -60) bias -= (-60 - inc.top) * 0.00024; // dies into the net

  // convert metric scatter to launch-angle scatter using the trajectory's own sensitivity
  const w0 = spinFrom(top, side, Math.sin(sol.az), Math.cos(sol.az));
  const dE = 0.008;
  const L2 = flyRally(ball.p, velFrom(sol.speed, sol.elev + dE, sol.az), w0, (-h.side) as Side, -1, off);
  const depth0 = Math.abs(tgt.z);
  let dDepth = L2.cls === 0 ? (L2.depth - depth0) / dE : L2.cls === 1 ? 25 : 8;
  dDepth = clamp(Math.abs(dDepth), 5, 60);
  const horiz = Math.hypot(tgt.x - ball.p.x, tgt.z - ball.p.z);

  const nz = DEBUG.noNoise ? 0 : 1;
  const elev = sol.elev + spinErr + bias + (nz * rng.normal() * sigma) / dDepth;
  const az = sol.az + sideErr + (nz * rng.normal() * sigma * 0.7) / Math.max(0.5, horiz);
  const spd = sol.speed * (1 + rng.normal() * 0.005);
  const v = velFrom(spd, elev, az);
  const w = spinFrom(top, side, v.x, v.z);
  return { v, w, speed: spd, top, side, sigma, spinErr, suit, phase, idealOk: sol.ok, inTop: inc.top, inSide: inc.side };
}

// ------------------------------------------------------------------------------------
// Serve
// ------------------------------------------------------------------------------------

export interface ServeOutcome { v: V3; w: V3; top: number; side: number; speed: number; sigma: number; deception: number }

const SERVE_SPIN: Record<ServeChoice['spin'], { top: number; side: number }> = {
  back: { top: -560, side: 0 },
  top: { top: 380, side: 0 },
  side: { top: 0, side: 520 },
  sideBack: { top: -360, side: 380 },
  sideTop: { top: 300, side: 360 },
  noSpin: { top: -25, side: 0 },
};
const SERVE_SPEED: Record<ServeChoice['length'], number> = { short: 3.6, half: 5.4, long: 8.6 };

export function serveSpinFor(h: HitterInfo, choice: ServeChoice): { top: number; side: number } {
  const base = SERVE_SPIN[choice.spin];
  // long serves trade spin for pace (a heavy-spin long serve has almost no margin between net and end line)
  const lengthK = choice.length === 'short' ? 1 : choice.length === 'half' ? 0.85 : 0.65;
  const k = (0.62 + 0.38 * (h.attrs.serve / 100)) * h.fh.spin * (0.7 + 0.3 * h.attrs.spin / 100) * lengthK;
  return { top: base.top * k, side: base.side * k * h.hand * SERVE_STYLE_SIDE[choice.style ?? 'pendulum'] };
}

/** quality: 0..1 from toss timing (low, crisp contact = 1). */
export function executeServe(h: HitterInfo, contact: V3, choice: ServeChoice, quality: number, pressure: number, rng: Rng): ServeOutcome {
  const { top, side } = serveSpinFor(h, choice);
  const speed = SERVE_SPEED[choice.length] * (0.9 + 0.1 * h.fh.speed) * (choice.length === 'long' ? 0.92 + 0.12 * h.attrs.power / 100 : 1);
  const tgt = { x: clamp(choice.target.x, -AIM_LIMIT.x, AIM_LIMIT.x), z: choice.target.z };
  const sol = solveServe(contact, tgt, speed, top, side, h.side);
  const sigma = STROKES.serve.noise * skillFactor(h.attrs.serve) * (1 + 1.2 * (1 - clamp(quality, 0, 1)))
    * (1 + clamp(pressure, 0, 1) * (0.45 - 0.4 * h.attrs.mental / 100)) * (choice.steady ?? 1);
  // metric scatter -> angle via the serve's own depth sensitivity
  const w0 = spinFrom(top, side, Math.sin(sol.az), Math.cos(sol.az));
  const dE = 0.006;
  const L2 = flyServe(contact, velFrom(sol.speed, sol.elev + dE, sol.az), w0, h.side, !onTable(tgt.x, tgt.z));
  let dDepth = L2.cls === 0 ? (L2.depth - Math.abs(tgt.z)) / dE : 10;
  dDepth = clamp(Math.abs(dDepth), 5, 60);
  const horiz = Math.hypot(tgt.x - contact.x, tgt.z - contact.z);
  const elev = sol.elev + (rng.normal() * sigma) / dDepth;
  const az = sol.az + (rng.normal() * sigma * 0.7) / Math.max(0.5, horiz);
  const spd = sol.speed * (1 + rng.normal() * 0.003);
  const v = velFrom(spd, elev, az);
  const w = spinFrom(top, side, v.x, v.z);
  // Deception: good servers hide the spin (no-spin serves are designed to look like backspin).
  const deception = clamp(0.25 + 0.6 * (h.attrs.serve / 100) + (choice.spin === 'noSpin' ? 0.15 : 0), 0, 1);
  return { v, w, top, side, speed: spd, sigma, deception };
}

/** True if, untouched, a ball would bounce twice on the receiver's half ("short"). */
export function isShortBall(b: BallState, receiverSide: Side): boolean {
  setSim(b.p, b.v, b.w);
  let bounces = 0;
  for (let i = 0; i < 700; i++) {
    const ev = stepBall(sim, PHYS.dt);
    if (!ev) continue;
    if (ev.kind === 'table') {
      if (ev.side !== receiverSide) { if (bounces === 0) continue; return false; }
      bounces++;
      if (bounces === 2) return true;
    } else return false;
  }
  return false;
}
