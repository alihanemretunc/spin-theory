// Rally Beat: every level can be played, is fair, and its players move like people.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Level, loadIndex, loadLevel } from '../src/beat/level';
import { MODES, Run, RuleEvent, keyOf, notesFor } from '../src/beat/rules';
import { Dancer } from '../src/beat/dancer';
import { CHAPTERS } from '../src/beat/story';
import { SONGS, section } from '../src/beat/music';
import { createHumanPose, humanDims } from '../src/render/human';
import { TABLE } from '../src/engine/physics';

const index = await loadIndex(), levels: Level[] = await Promise.all(index.map(l => loadLevel(l.id)));
type Bot = (r: Run, ev: RuleEvent[]) => void;
function play(L: Level, mode: number, bot: Bot, max = 400) { const ev: RuleEvent[] = [], r = new Run(L, MODES[mode], e => ev.push(e)); for (let i = 0; i < 60 * max && r.state !== 'clear' && r.state !== 'over'; i++) { r.step(MODES[mode].speed / 60); bot(r, ev); } return { r, ev }; }
let k = 1; const rnd = () => ((k = (k * 16807) % 2147483647) / 2147483647);
const human = (sd: number, slip: number): Bot => { const plan = new Map<object, number>(); return r => { if (r.state !== 'play') { plan.clear(); return; } for (const n of r.upcoming(3)) { if (!plan.has(n)) plan.set(n, rnd() < slip ? 9 : (rnd() + rnd() + rnd() - 1.5) * sd * 1.6 * r.mode.speed); if (r.t >= n.t + plan.get(n)!) { plan.set(n, 99); r.press(n.key); } } }; };

describe('rally beat', () => {
  it('levels: legal balls from hit to hit, on the beat', () => {
    expect(index.length).toBe(6); expect(CHAPTERS.map(c => c.id)).toEqual(index.map(l => l.id)); for (const l of index) expect(SONGS[l.id]).toBeTruthy();
    for (const L of levels) { const a = { x: 0, y: 0, z: 0 }; L.hits.forEach((h, i) => {
      const n = L.hits[i + 1], at = `${L.raw.id} hit ${i}`; expect((h.beat * 2) % 1, at).toBe(0); expect(h.who, at).toBe((L.hits[0].who + i) % 2); if (!n) return; expect(n.beat - h.beat, at).toBeGreaterThanOrEqual(1); expect(n.beat - h.beat, at).toBeLessThanOrEqual(2);
      L.ball(i, n.t, false, a); expect(Math.hypot(a.x - n.p.x, a.y - n.p.y, a.z - n.p.z), `${at} joins`).toBeLessThan(0.16); expect(h.bounce, `${at} bounces`).not.toBeNull(); expect(Math.sign(h.bounce!.z), at).toBe(h.who ? 1 : -1); expect(Math.abs(h.bounce!.x), at).toBeLessThan(TABLE.halfW + 0.02); expect(h.bounce!.u, at).toBeLessThan(1);
    }); expect(L.hits[L.hits.length - 1].who).toBe(0); }
  });
  it('a perfect player clears every level with an S, on every difficulty', () => { for (const L of levels) for (let m = 0; m < 4; m++) { const { r } = play(L, m, human(0.001, 0)); expect(r.state, `${L.raw.id} ${m}`).toBe('clear'); expect(r.rank).toBe('S'); expect(r.best).toBe(notesFor(L, MODES[m]).length); } });
  it('nobody at the keys: hearts run out', () => { for (const L of levels) { const { r, ev } = play(L, 1, () => {}); expect(r.state).toBe('over'); expect(ev.filter(e => e.type === 'break').length).toBe(MODES[1].hearts); expect(r.score).toBe(0); } });
  it('difficulty climbs: beginners manage Easy, Pro asks for precision', () => {
    const rate = (sd: number, slip: number, m: number, lv = levels) => { let c = 0, n = 0; for (const L of lv) for (let i = 0; i < 6; i++) { n++; if (play(L, m, human(sd, slip)).r.state === 'clear') c++; } return c / n; };
    const beginner = [0, 1, 2, 3].map(m => rate(0.075, 0.02, m)), gamer = [0, 1, 2, 3].map(m => rate(0.035, 0.004, m)), first = rate(0.075, 0.02, 0, levels.slice(0, 1)); console.log('clears  beginner', beginner.map(x => x.toFixed(2)).join(' '), ' rhythm player', gamer.map(x => x.toFixed(2)).join(' '), ' beginner first level', first);
    expect(first).toBeGreaterThan(0.6); expect(gamer[1]).toBeGreaterThan(0.8); expect(beginner[0]).toBeGreaterThan(beginner[3]); expect(beginner[3]).toBeLessThan(0.3);
  });
  it('wrong keys, early keys and the way back after a miss', () => {
    const L = levels[1], ev: RuleEvent[] = [], r = new Run(L, MODES[1], e => ev.push(e)), n = r.notes[0]; while (r.t < n.t - 0.3) r.step(0.01); expect(r.press(n.key)).toBeNull(); while (r.t < n.t) r.step(0.01);
    expect(r.press(n.key === 'left' ? 'right' : 'left')).toBe('wrong'); expect(r.hearts).toBe(MODES[1].hearts - 1); expect(r.state).toBe('broken'); expect(r.press(n.key)).toBeNull(); while (r.state === 'broken') r.step(0.01); expect(ev.at(-1)!.type).toBe('rewind'); expect(r.t).toBeLessThan(n.t); expect(r.notes[0].state).toBe(0);
    const e = new Run(L, MODES[0]); while (e.t < e.notes[0].t) e.step(0.01); expect(e.press(e.notes[0].key === 'left' ? 'right' : 'left')).toBe('ok'); // Easy only asks for the beat
    const keys = new Set(levels.flatMap(q => notesFor(q, MODES[2]).map(x => x.key))); expect([...keys].sort()).toEqual(['down', 'hop', 'left', 'right', 'up']); for (const q of levels) { const mine = q.hits.filter(h => h.who === 0), l = mine.filter(h => keyOf(h, MODES[0]) === 'left').length / mine.length; expect(l, q.raw.id).toBeGreaterThan(0.25); expect(l, q.raw.id).toBeLessThan(0.75); }
  });
  it('the players move like people: no sliding feet, no jerks, racket on the ball', () => {
    let slide = 0, acc = 0, gap = 0, sink = 9, stretch = 0, hand = 0, cross = 0, frames = 0; const look = new THREE.Vector3(), d = humanDims(1.78, 0.2);
    for (const L of levels) for (const who of [0, 1] as const) {
      const D = new Dancer(L, who, d, L.raw.hands[who]), X = createHumanPose(), dt = 1 / 120, V: THREE.Vector3[] = []; let pf: THREE.Vector3[] | null = null, pw: THREE.Vector3 | null = null;
      for (let t = 0; t < Math.min(L.end, 34); t += dt) {
        D.eval(t, look.set(0, 1, 0), X); frames++; for (const q of Object.values(X)) if (typeof q === 'object') expect(Number.isFinite(q.x + q.y + q.z)).toBe(true); const f = [X.toeL.clone(), X.toeR.clone()];
        if (pf) f.forEach((p, i) => { if (p.y < 0.0255 && pf![i].y < 0.0255) slide = Math.max(slide, Math.hypot(p.x - pf![i].x, p.z - pf![i].z) / dt); }); pf = f; V.push(X.pelvis.clone()); sink = Math.min(sink, X.pelvis.y);
        for (const [h, a] of [[X.hipL, X.ankleL], [X.hipR, X.ankleR]]) stretch = Math.max(stretch, h.distanceTo(a) / (d.thigh + d.shin)); const w = L.raw.hands[who] === 1 ? X.wristR.clone() : X.wristL.clone(); if (pw) hand = Math.max(hand, w.distanceTo(pw) / dt); pw = w; cross = Math.max(cross, (X.toeL.x - X.toeR.x) * (who ? -1 : 1));
      }
      const s = V.map((_, i) => i > 5 && i < V.length - 6 ? V[i + 6].clone().add(V[i - 6]).addScaledVector(V[i], -2).multiplyScalar(400).setY(0).length() : 0).sort((a, b) => a - b); acc = Math.max(acc, s[Math.floor(s.length * 0.98)]);
      for (const h of L.hits) if (h.who === who && h.t < 34) { D.eval(h.t, look, X); gap = Math.max(gap, Math.hypot(D.blade.x - h.p.x, D.blade.y - h.p.y, D.blade.z - h.p.z)); }
    }
    console.log(`movement over ${frames} frames: planted foot ${slide.toFixed(2)} m/s, hips p98 ${acc.toFixed(0)} m/s2, lowest hips ${(sink * 100).toFixed(0)} cm, leg stretch ${stretch.toFixed(2)}, hand up to ${hand.toFixed(0)} m/s, blade-ball ${(gap * 100).toFixed(1)} cm, feet cross ${(cross * 100).toFixed(0)} cm`);
    expect(slide).toBeLessThan(0.6); expect(acc).toBeLessThan(26); expect(sink).toBeGreaterThan(0.45); expect(stretch).toBeLessThan(1.02); expect(gap).toBeLessThan(0.045); expect(hand).toBeLessThan(32);
  });
  it('the song has a shape', () => { expect(section(-8, 100).kick).toBe(false); expect(section(0, 100).kick).toBe(true); expect(section(40, 200).big).toBe(true); expect(section(180, 200).big).toBe(true); });
});

describe('rally beat: fair starts', () => {
  it('after every miss the ball is served again from the opponent, with a full count and a full flight', () => {
    let least = 9; for (const L of levels) for (const m of MODES) for (let p = 0; p < L.raw.phrases.length; p++) {
      const r = new Run(L, m, () => {}, p), at = `${L.raw.id} ${m.id} rally ${p}`; const first = L.hits[r.first]; expect(first.who, at).toBe(1); expect(r.serveT - r.t, at).toBeCloseTo((p ? 4 : 8) * L.spb); expect((r.serveT - r.t) / m.speed, at).toBeGreaterThan(1.1); // seconds to get ready
      const n = [...r.upcoming(1)][0]; if (!n) continue; expect(n.t, at).toBeGreaterThan(r.serveT); const see = (n.t - r.serveT) / m.speed; least = Math.min(least, see); expect(see, `${at}: time from serve to key`).toBeGreaterThan(0.29); expect(L.hits[r.first + 1].t, at).toBe(n.key === 'hop' ? L.hits[r.first + 1].t : n.t);
      expect(r.press(n.key), `${at}: keys during the count do nothing`).toBeNull(); while (r.t < n.t) r.step(0.004); expect(['perfect', 'great'], at).toContain(r.press(n.key));
    }
    console.log(`shortest time from serve to key: ${(least * 1000).toFixed(0)} ms`);
  });
  it('out of hearts: go on from here, for practice', () => { const L = levels[2], r = new Run(L, MODES[1], () => {}, 5); while (r.state !== 'over') r.step(0.02); r.refill(); expect(r.state).toBe('play'); expect(r.phrase).toBe(5); expect(r.hearts).toBe(MODES[1].hearts); expect(r.t).toBeLessThan(r.serveT); });
});
