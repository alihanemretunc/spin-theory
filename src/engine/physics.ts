// Ball flight physics: gravity, quadratic drag, Magnus lift, spin decay,
// a friction-limited bounce model for the table and a net / net-cord model.
//
// Coordinate system (metres, right-handed):
//   x  lateral (+x is the near player's right when facing the net)
//   y  up (floor at 0, table surface at TABLE.H)
//   z  along the table; the near player (side +1) lives at z > 0, the far player (side -1) at z < 0.
// Spin w is the angular velocity vector in rad/s.

import { Rng, V3, clamp, copy } from './math';

export const TABLE = { L: 2.74, W: 1.525, H: 0.76, halfL: 1.37, halfW: 0.7625 } as const;
export const NET = { h: 0.1525, overhang: 0.1525, top: 0.76 + 0.1525, halfSpan: 0.7625 + 0.1525 } as const;
export const BALL = { r: 0.02, m: 0.0027 } as const;

export const PHYS = {
  g: 9.81,
  /** drag accel = kD * |v| * v  (0.5*rho*Cd*A/m with rho=1.2, Cd=0.5) */
  kD: 0.5 * 1.2 * 0.5 * Math.PI * BALL.r * BALL.r / BALL.m,
  /** Magnus accel = kM * (w x v), capped at magnusMax */
  kM: 0.0022,
  magnusMax: 45,
  /** spin e-folding time (s) */
  spinTau: 2.6,
  /** table friction coefficient */
  mu: 0.25,
  dt: 1 / 240,
} as const;

/** Moment of inertia of a thin-walled hollow sphere: (2/3) m r^2 */
const INERTIA = (2 / 3) * BALL.m * BALL.r * BALL.r;
export const SURFACE_Y = TABLE.H + BALL.r; // ball centre height when touching the table

export interface BallState { p: V3; v: V3; w: V3 }

export type BallEvent =
  | { kind: 'table'; side: 1 | -1; x: number; z: number; edge: boolean; vIn: V3; wIn: V3 }
  | { kind: 'net'; cord: boolean; over: boolean; x: number; y: number }
  | { kind: 'tableSide' }
  | { kind: 'floor'; x: number; z: number };

export const cloneBall = (b: BallState): BallState => ({ p: copy(b.p), v: copy(b.v), w: copy(b.w) });

/** Restitution of ball on table as a function of normal impact speed.
 *  Calibrated so a ball dropped from 30 cm bounces to ~23 cm (ITTF Law 2.1.3). */
export function tableRestitution(vn: number): number {
  return clamp(0.935 - 0.013 * vn, 0.74, 0.915);
}

function accel(v: V3, w: V3, out: V3): void {
  const sp = Math.hypot(v.x, v.y, v.z);
  // drag
  let ax = -PHYS.kD * sp * v.x;
  let ay = -PHYS.kD * sp * v.y - PHYS.g;
  let az = -PHYS.kD * sp * v.z;
  // Magnus (w x v)
  let mx = PHYS.kM * (w.y * v.z - w.z * v.y);
  let my = PHYS.kM * (w.z * v.x - w.x * v.z);
  let mz = PHYS.kM * (w.x * v.y - w.y * v.x);
  const mm = Math.hypot(mx, my, mz);
  if (mm > PHYS.magnusMax) { const s = PHYS.magnusMax / mm; mx *= s; my *= s; mz *= s; }
  out.x = ax + mx; out.y = ay + my; out.z = az + mz;
}

/** Applies the table bounce to v/w in place (ball moving downward onto table). */
export function bounceTable(v: V3, w: V3): void {
  const vn = Math.max(0, -v.y);
  const e = tableRestitution(vn);
  v.y = e * vn;
  const Jn = BALL.m * (1 + e) * vn;
  // velocity of the contact point (bottom of ball): u = v_t + w x (-r y)
  const ux = v.x + BALL.r * w.z;
  const uz = v.z - BALL.r * w.x;
  const u = Math.hypot(ux, uz);
  if (u > 1e-9) {
    // impulse that would make the ball roll (hollow sphere: du = 2.5 J / m)
    const jRoll = (BALL.m * u) / 2.5;
    const jt = Math.min(jRoll, PHYS.mu * Jn);
    const jx = (-jt * ux) / u;
    const jz = (-jt * uz) / u;
    v.x += jx / BALL.m; v.z += jz / BALL.m;
    w.x += (-BALL.r * jz) / INERTIA;
    w.z += (BALL.r * jx) / INERTIA;
  }
  // a little spin lost to rubber-less contact deformation
  w.y *= 0.92;
}

const tmpA: V3 = { x: 0, y: 0, z: 0 };
const tmpB: V3 = { x: 0, y: 0, z: 0 };

export interface StepOptions {
  /** RNG for net-cord outcomes; when absent (prediction) the cord is resolved deterministically */
  rng?: Rng;
  /** ignore the net (used only by tests) */
  noNet?: boolean;
}

/**
 * Advance the ball by dt with midpoint (RK2) integration and resolve collisions.
 * Returns at most one event (collisions within a 4 ms step are mutually exclusive in practice).
 */
export function stepBall(b: BallState, dt: number, opt: StepOptions = {}): BallEvent | null {
  const p0x = b.p.x, p0y = b.p.y, p0z = b.p.z;
  accel(b.v, b.w, tmpA);
  const vmx = b.v.x + tmpA.x * dt * 0.5, vmy = b.v.y + tmpA.y * dt * 0.5, vmz = b.v.z + tmpA.z * dt * 0.5;
  tmpB.x = vmx; tmpB.y = vmy; tmpB.z = vmz;
  accel(tmpB, b.w, tmpA);
  b.p.x += vmx * dt; b.p.y += vmy * dt; b.p.z += vmz * dt;
  b.v.x += tmpA.x * dt; b.v.y += tmpA.y * dt; b.v.z += tmpA.z * dt;
  const decay = Math.exp(-dt / PHYS.spinTau);
  b.w.x *= decay; b.w.y *= decay; b.w.z *= decay;

  // ---- net (plane z = 0) ----
  if (!opt.noNet && ((p0z > 0 && b.p.z <= 0) || (p0z < 0 && b.p.z >= 0))) {
    const t = p0z / (p0z - b.p.z);
    const cx = p0x + (b.p.x - p0x) * t;
    const cy = p0y + (b.p.y - p0y) * t;
    if (Math.abs(cx) <= NET.halfSpan && cy < NET.top + BALL.r && cy > TABLE.H - 0.01) {
      const dir = p0z > 0 ? 1 : -1; // side the ball came from
      const cordZone = cy > NET.top - BALL.r * 0.35;
      let over = false;
      if (cordZone) {
        const pOver = clamp((cy - (NET.top - BALL.r * 0.35)) / (BALL.r * 1.35), 0, 1);
        over = opt.rng ? opt.rng.next() < pOver : pOver >= 0.5;
      }
      if (over) {
        // trickles over the tape: loses most of its pace and pops up a little
        b.p.x = cx; b.p.y = Math.max(cy, NET.top + BALL.r * 0.6); b.p.z = -dir * 0.012;
        b.v.x *= 0.35; b.v.z *= 0.3; b.v.y = Math.abs(b.v.y) * 0.25 + 0.45;
        b.w.x *= 0.4; b.w.y *= 0.4; b.w.z *= 0.4;
      } else {
        // stopped by the net: drops on the incoming side
        b.p.x = cx; b.p.y = cy; b.p.z = dir * (BALL.r + 0.004);
        b.v.x *= 0.25; b.v.y = Math.min(b.v.y, 0) * 0.3; b.v.z = dir * Math.abs(b.v.z) * 0.08;
        b.w.x *= 0.3; b.w.y *= 0.3; b.w.z *= 0.3;
      }
      return { kind: 'net', cord: cordZone, over, x: cx, y: cy };
    }
  }

  // ---- table top ----
  if (p0y >= SURFACE_Y && b.p.y < SURFACE_Y) {
    const t = (p0y - SURFACE_Y) / (p0y - b.p.y);
    const cx = p0x + (b.p.x - p0x) * t;
    const cz = p0z + (b.p.z - p0z) * t;
    const ax = Math.abs(cx), az = Math.abs(cz);
    const tol = 0.008; // the ball still clips the top edge
    if (ax <= TABLE.halfW + tol && az <= TABLE.halfL + tol) {
      const vIn = copy(b.v); const wIn = copy(b.w);
      b.p.x = cx; b.p.z = cz; b.p.y = SURFACE_Y + 1e-5;
      bounceTable(b.v, b.w);
      const edge = ax > TABLE.halfW - 0.004 || az > TABLE.halfL - 0.004;
      if (edge) {
        // edge balls skid off low and unpredictably
        b.v.y *= 0.45;
        if (opt.rng) { b.v.x += opt.rng.range(-0.4, 0.4); }
      }
      const side: 1 | -1 = cz > 0 ? 1 : cz < 0 ? -1 : (vIn.z >= 0 ? 1 : -1);
      return { kind: 'table', side, x: cx, z: cz, edge, vIn, wIn };
    }
  }

  // ---- table side / end (ball enters the table volume from outside, below the surface) ----
  const insideNow = Math.abs(b.p.x) < TABLE.halfW + BALL.r && Math.abs(b.p.z) < TABLE.halfL + BALL.r;
  const insideBefore = Math.abs(p0x) < TABLE.halfW + BALL.r && Math.abs(p0z) < TABLE.halfL + BALL.r;
  if (insideNow && !insideBefore && b.p.y < SURFACE_Y && b.p.y > TABLE.H - 0.06) {
    b.p.x = p0x; b.p.z = p0z;
    if (Math.abs(p0z) >= TABLE.halfL + BALL.r) b.v.z *= -0.4; else b.v.x *= -0.4;
    b.v.y *= 0.5;
    return { kind: 'tableSide' };
  }

  // ---- floor ----
  if (b.p.y < BALL.r) {
    b.p.y = BALL.r;
    const vn = Math.abs(b.v.y);
    b.v.y = vn * 0.72; b.v.x *= 0.8; b.v.z *= 0.8;
    return { kind: 'floor', x: b.p.x, z: b.p.z };
  }
  return null;
}

export interface PathSample { t: number; p: V3; v: V3; w: V3 }
export interface PathEvent { t: number; index: number; ev: BallEvent }
export interface Path { samples: PathSample[]; events: PathEvent[] }

/**
 * Deterministic forward prediction of the ball. Stops after `maxT` seconds, on the floor,
 * or once `maxTableBounces` table bounces have happened (the sample at that bounce is included).
 */
export function predict(b0: BallState, maxT: number, maxTableBounces = 2, every = 1): Path {
  const b = cloneBall(b0);
  const samples: PathSample[] = [{ t: 0, p: copy(b.p), v: copy(b.v), w: copy(b.w) }];
  const events: PathEvent[] = [];
  let bounces = 0;
  const n = Math.ceil(maxT / PHYS.dt);
  for (let i = 1; i <= n; i++) {
    const ev = stepBall(b, PHYS.dt);
    if (i % every === 0 || ev) samples.push({ t: i * PHYS.dt, p: copy(b.p), v: copy(b.v), w: copy(b.w) });
    if (ev) {
      events.push({ t: i * PHYS.dt, index: samples.length - 1, ev });
      if (ev.kind === 'floor') break;
      if (ev.kind === 'table' && ++bounces >= maxTableBounces) break;
    }
  }
  return { samples, events };
}

/** Topspin / sidespin of a spinning ball relative to its own horizontal direction of travel.
 *  top > 0 = topspin, top < 0 = backspin; side > 0 = curves to the hitter's right. */
export function spinComponents(w: V3, v: V3): { top: number; side: number } {
  const h = Math.hypot(v.x, v.z);
  const fx = h > 1e-6 ? v.x / h : 0;
  const fz = h > 1e-6 ? v.z / h : 1;
  // axisTop = up x f = (fz, 0, -fx)
  return { top: w.x * fz - w.z * fx, side: -w.y };
}

/** Builds a world spin vector from travel-relative components for a horizontal direction (dx, dz). */
export function spinFrom(top: number, side: number, dx: number, dz: number): V3 {
  const h = Math.hypot(dx, dz) || 1;
  const fx = dx / h, fz = dz / h;
  return { x: fz * top, y: -side, z: -fx * top };
}

/** Classifies spin for UI and analytics. */
export function spinLabel(top: number, side: number): string {
  const rps = (x: number) => Math.abs(x) / (2 * Math.PI);
  const t = rps(top), s = rps(side);
  const parts: string[] = [];
  if (t < 8 && s < 8) return 'No-spin';
  if (s >= 8 && s >= t * 0.6) parts.push(side > 0 ? 'Side (R)' : 'Side (L)');
  if (t >= 8) parts.push(top > 0 ? 'Topspin' : 'Backspin');
  return parts.join(' + ');
}
