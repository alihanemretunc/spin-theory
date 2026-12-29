import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CAST } from '../src/beat/cast';
import { CHAPTERS, HASTE, SHORT } from '../src/beat/story';
import { STEPS, WORLDS } from '../src/beat/place';
import { coarser, whole } from '../src/beat/hero';
import index from '../src/beat/data/index.json';
import meta from '../src/beat/data/people.json';

type Slice = [number, number];
const M = meta as any, bin = readFileSync('src/beat/data/people.bin'), buf = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);
const vec = (s: Slice) => Float32Array.from(new Int16Array(buf, s[0], s[1]), v => v / 16000), i8 = (s: Slice) => new Int8Array(buf, s[0], s[1]), u8 = (s: Slice) => new Uint8Array(buf, s[0], s[1]), u16 = (s: Slice) => new Uint16Array(buf, s[0], s[1]);
const box = (p: Float32Array) => { const a = [9, 9, 9], b = [-9, -9, -9]; for (let i = 0; i < p.length; i++) { a[i % 3] = Math.min(a[i % 3], p[i]); b[i % 3] = Math.max(b[i % 3], p[i]); } return { a, b }; };
const PARTS = ['arm0', 'arm1', 'leg0', 'leg1', 'shirt', 'shorts', 'head'];

describe('the people', () => {
  it('everybody has a face of his own, whole and in the right place', () => {
    const faces: [string, Float32Array][] = []; for (const id of Object.keys(CAST)) {
      const c = M.cast[id]; expect(c, id).toBeTruthy(); const p = vec(c.pos), { a, b } = box(p); expect(p.length, id).toBe(M.head.n * 3); expect(i8(c.nor).length, id).toBe(M.head.n * 3);
      expect(b[1], id + ' top of the head').toBeGreaterThan(1.74); expect(b[1], id).toBeLessThan(1.84); expect(b[0] - a[0], id + ' width').toBeLessThan(0.27); expect(b[0], id + ' the same on both sides').toBeCloseTo(-a[0], 1);
      expect(c.eyes.length).toBe(2); for (const e of c.eyes) { expect(Math.abs(e[0]), id + ' eye').toBeCloseTo(0.034, 2); expect(e[3], id + ' eye size').toBeGreaterThan(0.012); expect(e[3], id).toBeLessThan(0.021); }
      expect(vec(c.hair[0]).length / 3 / c.hair[1], id + ' strands of hair').toBeGreaterThan(1500); expect(M[c.browM].length).toBe(M.moods.length); expect(M[c.lashM].length).toBe(M.moods.length); faces.push([id, p]);
    } for (const [a, p] of faces) for (const [b, q] of faces) if (a < b) { let far = 0; for (let i = 0; i < p.length; i += 3) far = Math.max(far, Math.hypot(p[i] - q[i], p[i + 1] - q[i + 1], p[i + 2] - q[i + 2])); expect(far, `${a} and ${b} look different (metres)`).toBeGreaterThan(0.003); }
  });
  it('every mood moves the face, and it stays a face', () => { for (const m of M.moods) { const d = vec(M.head.mor[m][0]); let most = 0; for (const v of d) most = Math.max(most, Math.abs(v)); expect(d.length).toBe(M.head.n * 3); expect(most, m).toBeGreaterThan(0.003); expect(most, m).toBeLessThan(0.045); } });
  it('triangles and bones point to things that exist; weights add up to exactly one', () => {
    for (const k of PARTS) { const p = M[k]; expect(Math.max(...u16(p.index).slice(0, 60000)), k).toBeLessThan(p.n); expect(u16(p.index).length % 3).toBe(0); let bone = 0; for (const b of u8(p.bone)) bone = Math.max(bone, b); expect(bone, k).toBeLessThan(38); const w = whole(u8(p.weight)); for (let i = 0; i < w.length; i += 4) if (w[i] + w[i + 1] + w[i + 2] + w[i + 3] !== 255) throw new Error(`${k} ${i}`); }
    expect([...whole(new Uint8Array([200, 30, 20, 3, 0, 255, 0, 0]))]).toEqual([202, 30, 20, 3, 0, 255, 0, 0]);
  });
  it('people further away use a coarser net of the same shape', () => { const ix = u16(M.head.index), p = vec(M.cast.aren.pos), c = coarser(ix, p, 0.006); expect(c.length).toBeLessThan(ix.length / 3); expect(c.length % 3).toBe(0); const h = (q: Uint16Array) => { let a = 9, b = 0; for (const i of q) { a = Math.min(a, p[i * 3 + 1]); b = Math.max(b, p[i * 3 + 1]); } return b - a; }; expect(h(c)).toBeCloseTo(h(ix), 1); });
  it('dressed as agreed: shorts end below the knee, the shirt covers the waist and reaches the elbow, no torso is shipped', () => {
    const knee = 0.9434 - 0.4361, sh = box(vec(M.shorts.pos)), st = box(vec(M.shirt.pos)); expect(sh.a[1]).toBeLessThan(knee - 0.08); expect(st.a[1]).toBeLessThan(sh.b[1] - 0.05); expect(st.b[0]).toBeGreaterThan(0.36);
    const leg = box(vec(M.leg0.pos)); expect(leg.b[1], 'skin of the leg begins under the hem').toBeLessThan(knee + 0.09); expect(sh.a[1]).toBeLessThan(leg.b[1]); expect(Object.keys(M).some(k => /torso|chest|body/.test(k))).toBe(false); expect(box(vec(M.cast.aren.pos)).a[1], 'the neck ends inside the collar').toBeGreaterThan(1.38);
  });
  it('the racket hand closes around the handle, the open one does not', () => {
    for (const s of [0, 1]) { const P = M['arm' + s], sg = s ? -1 : 1, ax = [sg * Math.sin(0.733), -Math.cos(0.733), 0], along = (k: string) => { const p = vec(P[k]), t: number[] = []; for (let i = 0; i < p.length; i += 3) t.push((p[i] - sg * 0.174) * ax[0] + (p[i + 1] - 1.417) * ax[1]); return t; };
      const open = along('open'), fingers = open.flatMap((t, i) => t > 0.591 + 0.10 ? [i] : []), mean = (k: string) => { const t = along(k); return fingers.reduce((a, i) => a + t[i], 0) / fingers.length; }; expect(fingers.length).toBeGreaterThan(80); expect(mean('open') - mean('grip'), 'fingers round the handle').toBeGreaterThan(0.02); expect(mean('open') - mean('fist'), 'a fist').toBeGreaterThan(0.035); }
  });
  it('pictures of the skin are there', () => { for (const f of ['face_light', 'face_dark', 'face_nor', 'face_rough', 'arm_light', 'arm_dark', 'arm_nor', 'leg_light', 'leg_dark', 'leg_nor', 'mouth', 'eye_white', 'eye_iris', 'shoe']) expect(existsSync(`src/beat/data/skin/${f}.webp`), f).toBe(true); });
});
describe('worlds and story', () => {
  it('every world has all its states, in front and all around', () => { for (const w of WORLDS) for (let s = 0; s <= STEPS; s++) for (const p of ['f', 'r']) expect(existsSync(`src/beat/data/worlds/${w.id}${s}_${p}.webp`), `${w.id}${s}_${p}`).toBe(true); });
  it('a thought for every level, short lines, only people who are there', () => {
    expect(CHAPTERS.map(c => c.id)).toEqual((index as any[]).map(l => l.id)); expect(new Set(CHAPTERS.map(c => c.word)).size).toBe(CHAPTERS.length); expect(HASTE.length).toBeGreaterThan(2);
    for (const c of CHAPTERS) { expect(CAST[c.foe], c.foe).toBeTruthy(); expect(SHORT[c.id], c.id).toBeTruthy(); expect(c.word.length).toBeLessThan(80); for (const s of [c.before, c.after]) { if (!s) continue; expect(WORLDS.some(w => w.id === s.place.split(':')[0]), s.place).toBe(true); for (const l of s.lines) { expect(s.who, l.text).toContain(l.who); expect(l.text.length, l.text).toBeLessThan(150); } } }
    CHAPTERS.forEach((c, i) => { if (i % STEPS === 0) expect(c.before, c.id + ' opens a world').toBeTruthy(); });
  });
});
