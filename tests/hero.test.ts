import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CAST } from '../src/beat/cast';
import { CHAPTERS, SHORT } from '../src/beat/story';
import index from '../src/beat/data/index.json';
import meta from '../src/beat/data/hero.json';

const M = meta as any, bin = readFileSync('src/beat/data/hero.bin'), buf = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);
const vec = (s: [number, number], k = 1 / 8000) => Float32Array.from(new Int16Array(buf, s[0], s[1]), v => v * k), u8 = (s: [number, number]) => new Uint8Array(buf, s[0], s[1]), u16 = (s: [number, number]) => new Uint16Array(buf, s[0], s[1]);
const box = (p: Float32Array) => { const a = [9, 9, 9], b = [-9, -9, -9]; for (let i = 0; i < p.length; i++) { a[i % 3] = Math.min(a[i % 3], p[i]); b[i % 3] = Math.max(b[i % 3], p[i]); } return { a, b }; };

describe('anime players', () => {
  it('every character has a face of its own, whole and in the right place', () => {
    for (const id of Object.keys(CAST)) {
      const c = M.cast[id]; expect(c, id).toBeTruthy(); const p = vec(c.pos), { a, b } = box(p); expect(p.length, id).toBe(M.head.n * 3); expect([...p].every(Number.isFinite)).toBe(true);
      expect(b[1], id + ' top of the head').toBeGreaterThan(1.76); expect(b[1], id).toBeLessThan(1.86); expect(b[0] - a[0], id + ' width').toBeLessThan(0.34); expect(b[0], id + ' the same on both sides').toBeCloseTo(-a[0], 1);
      for (const m of M.moods) { const d = vec(c.mor[m][0], 1 / 16000); let most = 0; for (const v of d) most = Math.max(most, Math.abs(v)); expect(most, `${id} ${m} moves the face`).toBeGreaterThan(0.002); expect(most, `${id} ${m} stays a face`).toBeLessThan(0.075); expect(vec(c.mor[m][1]).length).toBe(M.line.n * 3); }
      expect(vec(c.hair.pos).length, id + ' hair').toBe(M.hair[c.hair.name].n * 3); for (const e of c.eyec) { expect(e[3], id + ' eye width').toBeGreaterThan(0.015); expect(e[4], id + ' eye height').toBeGreaterThan(0.007); }
    }
  });
  it('triangles and bones point to things that exist', () => {
    const parts: [string, any, number][] = [...Object.entries(M.parts).map(([k, v]: any) => [k, v, v.n] as [string, any, number]), ['head', M.head, M.head.n]];
    for (const [k, p, n] of parts) { expect(Math.max(...u16(p.index)), k).toBeLessThan(n); expect(u16(p.index).length % 3).toBe(0); expect(Math.max(...u8(p.bone)), k).toBeLessThan(38); const w = u8(p.weight); for (let i = 0; i < w.length; i += 4) expect(Math.abs(w[i] + w[i + 1] + w[i + 2] + w[i + 3] - 255), k).toBeLessThan(4); }
  });
  it('the racket hand closes around the handle, the open one does not', () => { for (const s of [0, 1]) { const P = M.parts['arm' + s], reach = (k: string) => { const p = vec(P[k]); let far = 0; const sh = [(s ? -1 : 1) * 0.174, 1.417, 0]; for (let i = 0; i < p.length; i += 3) far = Math.max(far, Math.hypot(p[i] - sh[0], p[i + 1] - sh[1], p[i + 2] - sh[2])); return far; }; expect(reach('open') - reach('fist')).toBeGreaterThan(0.05); expect(reach('open') - reach('grip')).toBeGreaterThan(0.005); } });
});
describe('story', () => {
  it('has a scene before and after every level, short lines, only people who are there', () => { expect(CHAPTERS.map(c => c.id)).toEqual((index as any[]).map(l => l.id)); for (const c of CHAPTERS) { expect(CAST[c.foe]).toBeTruthy(); expect(SHORT[c.id]).toBeTruthy(); for (const s of [c.before, c.after]) { expect(existsSync(`src/beat/data/places/${s.place}.webp`), s.place).toBe(true); expect(s.lines.length).toBeLessThanOrEqual(4); for (const l of s.lines) { expect(s.who, `${c.id}: ${l.who}`).toContain(l.who); expect(l.text.length).toBeLessThan(150); expect(l.text).not.toMatch(/music|song|melody|radio|grandfather|frequency/i); } } } });
});
