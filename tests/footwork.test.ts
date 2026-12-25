// Legs must move like a person's in every direction: no splits, no crossing, no sinking, no sliding feet.
import { describe, it, expect } from 'vitest';
import { MatchEngine } from '../src/engine/match';
import { makeProfile } from '../src/engine/profiles';
import { CharacterView } from '../src/render/character';

/** key presses as people make them: short taps, stops, sudden changes of direction (time, direction) */
const TAPS: [number, number][] = [[0, 1], [0.22, 0], [0.34, 1], [0.6, -1], [0.85, 0], [0.95, -1], [1.1, 1], [1.35, -1], [1.7, 0], [2.1, 1], [2.2, 0], [2.3, 1], [2.5, 0]];
function run(dx: number, dz: number, hand: 1 | -1, boost: number, taps = false) {
  const P = makeProfile({ id: 'r', name: 'R R', nation: 'SWE', style: 'looper', level: 70, hand }); let t0 = 1e9;
  const move = { update(m: MatchEngine, a: any) { const t = m.time - t0, tap = taps && t > 0 ? TAPS.filter(q => q[0] <= t % 3).pop()![1] : 0, on = taps ? tap !== 0 : t > 0 && t % 1.1 < 0.62, k = taps ? tap : Math.floor(t / 1.1) % 2 ? -1 : 1; a.moveTarget = null; a.sprint = true; a.still = true; a.help = { reach: 0, floor: 0, noise: 1, speed: boost }; a.move.x = on ? dx * k : 0; a.move.z = on ? dz * k : 0; } };
  const m = new MatchEngine(P, P, move, { update() {} }, { format: { bestOf: 5, pointsPerGame: 11 }, seed: 1, practice: true }), a = m.athletes[0], cv = new CharacterView(P, false);
  m.feedBall(1, { p: { x: 0, y: 4000, z: -1 }, v: { x: 0, y: 0, z: 0 }, w: { x: 0, y: 0, z: 0 } }); a.pos.x = -dx * 0.8; a.pos.z = 2.8 - dz * 0.8;
  for (let i = 0; i < 240; i++) { m.update(1 / 240); cv.update(a, m, m.time); } t0 = m.time;
  const stand = cv.motion.pose.pelvis.y, R = { spread: 0, cross: 0, sink: 0, speed: 0, slide: 0, near: 9, left: 0 }; let prev: any = null;
  for (let i = 0; i < 240 * 6; i++) {
    m.update(1 / 240); cv.update(a, m, m.time); const p = cv.motion.pose, L = p.toeL, Q = p.toeR; // facing -z: the right foot has the larger x
    R.spread = Math.max(R.spread, Math.hypot(L.x - Q.x, L.z - Q.z)); R.cross = Math.max(R.cross, L.x - Q.x); R.sink = Math.max(R.sink, stand - p.pelvis.y); R.near = Math.min(R.near, Math.hypot(L.x - Q.x, L.z - Q.z));
    const vx = a.vel.x, vz = a.vel.z, v = Math.hypot(vx, vz); // never both feet left behind the hips
    if (v > 1) R.left = Math.max(R.left, -Math.max(...[L, Q].map(f => ((f.x - p.pelvis.x) * vx + (f.z - p.pelvis.z) * vz) / v))); R.speed = Math.max(R.speed, Math.hypot(a.vel.x, a.vel.z));
    if (prev) for (const [n, o] of [[L, prev.L], [Q, prev.Q]]) { if (n.y < 0.026 && o.y < 0.026) R.slide = Math.max(R.slide, Math.hypot(n.x - o.x, n.z - o.z) * 240); }
    prev = { L: L.clone(), Q: Q.clone() };
  }
  return R;
}

describe('footwork', () => {
  for (const [name, dx, dz] of [['sideways', 1, 0], ['forward and back', 0, 1], ['diagonal', 0.7, 0.7]] as const) it(name, () => {
    for (const hand of [1, -1] as const) for (const boost of [1, 1.6]) for (const taps of [false, true]) {
      const r = run(dx, dz, hand, boost, taps), at = `${name} hand ${hand} boost ${boost}${taps ? ' taps' : ''}`;
      if (hand === 1) console.log(`${at}: ${r.speed.toFixed(1)} m/s, widest stance ${(r.spread * 100).toFixed(0)} cm, crossing ${(r.cross * 100).toFixed(0)} cm, closest ${(r.near * 100).toFixed(0)} cm, hips sink ${(r.sink * 100).toFixed(0)} cm, feet behind hips ${(r.left * 100).toFixed(0)} cm, planted foot moves ${r.slide.toFixed(2)} m/s`);
      expect(r.speed, at).toBeLessThan(4.31); expect(r.spread, at).toBeLessThan(1.3); expect(r.cross, at).toBeLessThan(0.02); expect(r.sink, at).toBeLessThan(0.17); expect(r.slide, at).toBeLessThan(1.2);
    }
  });
});
