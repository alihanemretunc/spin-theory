// A level of Rally Beat: one endless rally made of real shots, every hit on the beat. Files come from tools/beat.
import { Path, TABLE, predict } from '../engine/physics';
import { V3 } from '../engine/math';

export interface RawLevel {
  id: string; event: string; round: string; a: string; b: string; bpm: number; real: number; tempo: number; hands: [1 | -1, 1 | -1]; len: number[];
  phrases: { hit: number; start: number; id: string; n: number }[]; strokes: string; info: number[][];
  hits: { w: 0 | 1; b: number; T: number; p: number[]; v: number[]; s: number[]; k: number; n: 'a' | 't'; top: number; ph: number }[];
}
export interface Hit {
  i: number; who: 0 | 1; beat: number; /** s in the song at normal speed */ t: number; T: number; next: number;
  p: V3; v: V3; w: V3; path: Path; /** bounce, as a share of the flight time */ bounce: { u: number; x: number; z: number } | null;
  stroke: number; fh: boolean; touch: boolean; speed: number; top: number; phrase: number;
}
export interface LevelInfo { id: string; event: string; round: string; a: string; b: string; bpm: number; tempo: number; real: number; hits: number; beats: number; videos: [string, number][] }

export class Level {
  hits: Hit[]; spb: number; end: number; strokes: Int8Array;
  constructor(public raw: RawLevel) {
    this.spb = 60 / raw.bpm; const V = (a: number[]): V3 => ({ x: a[0], y: a[1], z: a[2] });
    this.hits = raw.hits.map((h, i) => {
      const p = V(h.p), v = V(h.v), w = V(h.s), path = predict({ p, v, w }, h.T + 1.2, i === 0 ? 3 : 2), t = h.b * this.spb, n = raw.hits[i + 1], to = h.w === 0 ? -1 : 1, e = path.events.find(q => q.ev.kind === 'table' && q.ev.side === to);
      return { i, who: h.w, beat: h.b, t, T: h.T, next: n ? n.b * this.spb : t + 2 * this.spb, p, v, w, path, bounce: e && e.ev.kind === 'table' ? { u: e.t / h.T, x: e.ev.x, z: e.ev.z } : null, stroke: h.k, fh: !!raw.info[h.k][0], touch: h.n === 't', speed: Math.hypot(...h.v), top: h.top, phrase: h.ph };
    });
    this.end = this.hits[this.hits.length - 1].next;
    const s = atob(raw.strokes); this.strokes = new Int8Array(s.length); for (let i = 0; i < s.length; i++) this.strokes[i] = (s.charCodeAt(i) << 24) >> 24;
  }
  /** index of the shot in the air at song time t */
  at(t: number): number { const H = this.hits; let a = 0, b = H.length - 1; if (t < H[0].t) return -1; while (a < b) { const m = (a + b + 1) >> 1; if (H[m].t <= t) a = m; else b = m - 1; } return a; }
  /** ball position; `over` lets it fly on past the next contact (a miss) */
  ball(i: number, t: number, over: boolean, out: V3): V3 {
    const h = this.hits[Math.max(0, i)]; if (i < 0) { out.x = h.p.x; out.y = h.p.y; out.z = h.p.z; return out; }
    let u = (t - h.t) / (h.next - h.t); if (!over) u = Math.min(1, u); const q = h.path.samples, x = Math.max(0, u * h.T * 240), k = Math.min(q.length - 1, Math.floor(x)), n = Math.min(q.length - 1, k + 1), f = Math.min(1, x - k), a = q[k].p, b = q[n].p;
    out.x = a.x + (b.x - a.x) * f; out.y = a.y + (b.y - a.y) * f; out.z = a.z + (b.z - a.z) * f; return out;
  }
}
export { TABLE };

const FILES = import.meta.glob('./data/*.json', { import: 'default' }) as Record<string, () => Promise<unknown>>;
export const loadIndex = async () => (await FILES['./data/index.json']()) as LevelInfo[];
export const loadLevel = async (id: string) => new Level((await FILES[`./data/${id}.json`]()) as RawLevel);
