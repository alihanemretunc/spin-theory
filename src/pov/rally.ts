// A real rally, reconstructed from match video: the ball as shots of the game's own physics, both players as joints.
// Files are made by tools/pov; they stay on the computer that made them (see docs/HANDOFF.md).

import { BallState, Path, SURFACE_Y, TABLE, predict } from '../engine/physics';
import { V3 } from '../engine/math';

export interface RawShot { t: number; who: 0 | 1; T: number; p: number[]; v: number[]; w: number[]; land: [number, number] | null; top: number; side: number }
export interface RawRally { id: string; start: number; fps: number; hand: (1 | -1)[]; shots: RawShot[]; frames: number; /** [far, near], int16 millimetres, base64 */ bodies: string[] }

export type Kind = 'attack' | 'touch';
export interface Shot {
  t: number; T: number;
  /** 0 = you, 1 = the opponent */
  who: 0 | 1;
  state: BallState; path: Path;
  /** where it comes down if nobody touches it; null = it misses the table */
  land: { x: number; z: number } | null;
  /** bounce on the receiver's side, s after the hit */
  tBounce: number | null;
  speed: number; kind: Kind;
  /** measured spin, rad/s: topspin +, backspin - */
  top: number; side: number;
}
export const JOINTS = 21;

/** The rally seen by one of its players, who always stands on the near side. */
export class Rally {
  shots: Shot[]; hands: [1 | -1, 1 | -1]; end: number;
  private joints: [Float32Array, Float32Array];
  constructor(public raw: RawRally, /** 1 = the near player of the file, 0 = the far one */ public seat: 0 | 1) {
    const s = seat === 1 ? 1 : -1, V = (a: number[]): V3 => ({ x: a[0] * s, y: a[1], z: a[2] * s });
    this.hands = [raw.hand[seat], raw.hand[1 - seat]];
    this.shots = raw.shots.map((r, i) => {
      const state = { p: V(r.p), v: V(r.v), w: V(r.w) }, path = predict(state, r.T + 1.6, i === 0 ? 3 : 2), who = (r.who === seat ? 0 : 1) as 0 | 1, speed = Math.hypot(...r.v);
      const b = path.events.find(e => e.ev.kind === 'table' && e.ev.side === (who ? 1 : -1));
      return { t: r.t, T: r.T, who, state, path, land: r.land ? { x: r.land[0] * s, z: r.land[1] * s } : null, tBounce: b ? b.t : null, speed, kind: speed < 7 && r.top < 170 ? 'touch' : 'attack', top: r.top, side: r.side };
    });
    const last = this.shots[this.shots.length - 1]; this.end = last.t + last.T;
    const dec = (b64: string) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const q = new Int16Array(u.buffer), f = new Float32Array(q.length); for (let i = 0; i < q.length; i++) f[i] = q[i] / 1000 * (i % 3 === 1 ? 1 : s); return f; };
    this.joints = [dec(raw.bodies[seat]), dec(raw.bodies[1 - seat])];
  }
  /** joint j of a player at time t (cubic between video frames) */
  joint(who: 0 | 1, j: number, t: number, out: V3): V3 {
    const a = this.joints[who], n = this.raw.frames, x = Math.min(n - 1, Math.max(0, t * this.raw.fps)), i = Math.min(n - 2, Math.floor(x)), u = x - i;
    const at = (k: number, c: number) => a[(Math.min(n - 1, Math.max(0, k)) * JOINTS + j) * 3 + c];
    const f = (c: number) => { const p0 = at(i - 1, c), p1 = at(i, c), p2 = at(i + 1, c), p3 = at(i + 2, c); return p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0))); };
    out.x = f(0); out.y = f(1); out.z = f(2); return out;
  }
  /** Shots you have to play: your own ones, plus the ball your player lost the point on. */
  get mine(): number { return this.shots.filter((s, i) => s.who === 0 && i > 0).length + (this.lostHere ? 1 : 0); }
  /** the last ball was on the table and your player did not return it */
  get lostHere(): boolean { const l = this.shots[this.shots.length - 1]; return l.who === 1 && !!l.land; }
  /** your player won the real point */
  get won(): boolean { const l = this.shots[this.shots.length - 1]; return (l.who === 0) === !!l.land; }
}

/** ball of a shot, `t` seconds after it was hit */
export function ballAt(s: Shot, t: number): BallState {
  const q = s.path.samples, x = Math.max(0, t) * 240, i = Math.min(q.length - 1, Math.floor(x)), n = Math.min(q.length - 1, i + 1), u = Math.min(1, x - i), a = q[i], b = q[n];
  return { p: { x: a.p.x + (b.p.x - a.p.x) * u, y: a.p.y + (b.p.y - a.p.y) * u, z: a.p.z + (b.p.z - a.p.z) * u }, v: a.v, w: a.w };
}

/** "deep to the forehand", as the hitter would say it. hand = the receiver's playing hand; side = the half it lands on */
export function placeName(l: { x: number; z: number }, hand: 1 | -1): string {
  const d = Math.abs(l.z), depth = d > 1.0 ? 'deep' : d > 0.6 ? 'half-long' : 'short', fh = l.x * hand * (l.z > 0 ? 1 : -1);
  return `${depth}, ${fh > 0.25 ? 'to the forehand' : fh < -0.25 ? 'to the backhand' : 'in the middle'}`;
}
export const spinName = (top: number) => (top > 200 ? 'heavy topspin' : top > 60 ? 'topspin' : top < -120 ? 'heavy backspin' : top < -20 ? 'backspin' : 'little spin');
export const onHalf = (l: { x: number; z: number }) => Math.abs(l.x) <= TABLE.halfW && l.z < 0 && l.z >= -TABLE.halfL;
export { SURFACE_Y };

/** Rally files on this computer; none in the public version. */
export async function loadRallies(): Promise<RawRally[]> {
  const files = import.meta.glob('./data/*.json', { import: 'default' }) as Record<string, () => Promise<RawRally[]>>;
  return (await Promise.all(Object.values(files).map(f => f()))).flat();
}
export const hasRallies = () => Object.keys(import.meta.glob('./data/*.json')).length > 0;
