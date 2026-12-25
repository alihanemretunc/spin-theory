// Legs must move like a person's in every direction: no splits, no crossing, no sinking, no sliding feet.
import { describe, it, expect } from 'vitest';
import { MatchEngine } from '../src/engine/match';
import { makeProfile } from '../src/engine/profiles';
import { CharacterView } from '../src/render/character';

function run(dx: number, dz: number, hand: 1 | -1, boost: number) {
  const P = makeProfile({ id: 'r', name: 'R R', nation: 'SWE', style: 'looper', level: 70, hand }); let t0 = 1e9;
  const move = { update(m: MatchEngine, a: any) { const on = m.time > t0 && (m.time - t0) % 1.1 < 0.62, k = Math.floor((m.time - t0) / 1.1) % 2 ? -1 : 1; a.moveTarget = null; a.sprint = true; a.still = true; a.help = { reach: 0, floor: 0, noise: 1, speed: boost }; a.move.x = on ? dx * k : 0; a.move.z = on ? dz * k : 0; } };
  const m = new MatchEngine(P, P, move, { update() {} }, { format: { bestOf: 5, pointsPerGame: 11 }, seed: 1, practice: true }), a = m.athletes[0], cv = new CharacterView(P, false);
  m.feedBall(1, { p: { x: 0, y: 4000, z: -1 }, v: { x: 0, y: 0, z: 0 }, w: { x: 0, y: 0, z: 0 } }); a.pos.x = -dx * 0.8; a.pos.z = 2.8 - dz * 0.8;
  for (let i = 0; i < 240; i++) { m.update(1 / 240); cv.update(a, m, m.time); } t0 = m.time;
  const stand = cv.motion.pose.pelvis.y, R = { spread: 0, cross: 0, sink: 0, speed: 0, slide: 0, steps: 0 }; let prev: any = null;
  for (let i = 0; i < 240 * 6; i++) {
    m.update(1 / 240); cv.update(a, m, m.time); const p = cv.motion.pose, L = p.toeL, Q = p.toeR; // facing -z: the right foot has the larger x
    R.spread = Math.max(R.spread, Math.hypot(L.x - Q.x, L.z - Q.z)); R.cross = Math.max(R.cross, L.x - Q.x); R.sink = Math.max(R.sink, stand - p.pelvis.y); R.speed = Math.max(R.speed, Math.hypot(a.vel.x, a.vel.z));
    if (prev) for (const [n, o] of [[L, prev.L], [Q, prev.Q]]) { if (n.y < 0.026 && o.y < 0.026) R.slide = Math.max(R.slide, Math.hypot(n.x - o.x, n.z - o.z) * 240); }
    prev = { L: L.clone(), Q: Q.clone() };
  }
  return R;
}

describe('footwork', () => {
  for (const [name, dx, dz] of [['sideways', 1, 0], ['forward and back', 0, 1], ['diagonal', 0.7, 0.7]] as const) it(name, () => {
    for (const hand of [1, -1] as const) for (const boost of [1, 1.6]) {
      const r = run(dx, dz, hand, boost), at = `${name} hand ${hand} boost ${boost}`;
      if (hand === 1) console.log(`${at}: ${r.speed.toFixed(1)} m/s, widest stance ${(r.spread * 100).toFixed(0)} cm, crossing ${(r.cross * 100).toFixed(0)} cm, hips sink ${(r.sink * 100).toFixed(0)} cm, planted foot moves ${r.slide.toFixed(2)} m/s`);
      expect(r.speed, at).toBeLessThan(4.31); expect(r.spread, at).toBeLessThan(1.3); expect(r.cross, at).toBeLessThan(0.02); expect(r.sink, at).toBeLessThan(0.17); expect(r.slide, at).toBeLessThan(1.2);
    }
  });
});
