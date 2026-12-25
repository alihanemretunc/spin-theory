// The fist pump: only after a point you won, once, and never by itself; the next point waits for it.
import { describe, it, expect } from 'vitest';
import { CHEER_TIME, MatchEngine } from '../src/engine/match';
import { AIController } from '../src/engine/ai';
import { makeProfile } from '../src/engine/profiles';
import { CharacterView } from '../src/render/character';

const prof = (id: string, hand: 1 | -1 = 1) => makeProfile({ id, name: 'A B', nation: 'TUR', style: 'looper', level: 65, hand });

describe('celebration', () => {
  it('follows the rules in a match', () => {
    const me = new AIController({ seed: 4 }), m = new MatchEngine(prof('a'), prof('b'), { update(e: any, a: any, dt: number) { me.update(e, a, dt); a.still = true; }, onEvent: (e: any, a: any, x: any) => me.onEvent?.(e, a, x) } as any, new AIController({ seed: 9 }), { format: { bestOf: 5, pointsPerGame: 11 }, seed: 3 });
    let mine = 0, theirs = 0, won = 0, lost = 0, pause = 0, t0 = 0, refused = 0; const seen: string[] = [];
    m.on(e => {
      if (e.type === 'celebrate') { if (e.who === 0) mine++; else theirs++; seen.push(m.phase); }
      if (e.type === 'point') { t0 = m.time; if (e.rec.winner === 0) won++; else lost++; }
      if (e.type === 'serveReady' && t0) { pause = Math.max(pause, m.time - t0); t0 = 0; }
    });
    for (let i = 0; i < 60 * 900 && m.phase !== 'matchOver'; i++) {
      m.update(1 / 60); const last = m.points[m.points.length - 1];
      if (m.phase === 'rally' || m.phase === 'serveWait' || m.phase === 'toss') { if (m.celebrate(0)) refused++; }
      else if (m.phase === 'pointOver' && m.phaseT > 0.5 && last) { const ok = m.celebrate(0); if (ok && last.winner !== 0) refused++; if (ok && m.celebrate(0)) refused++; }
    }
    expect(m.phase).toBe('matchOver'); expect(refused).toBe(0);
    expect(mine).toBe(won); expect(theirs).toBeGreaterThan(0); expect(theirs).toBeLessThan(lost);
    expect(pause).toBeGreaterThan(CHEER_TIME); expect(pause).toBeLessThan(CHEER_TIME + 2);
    expect(seen.every(p => p === 'pointOver')).toBe(true);
  });

  for (const hand of [1, -1] as const) it(`both fists go up beside a determined face (${hand === 1 ? 'right' : 'left'}-handed)`, () => {
    const m = new MatchEngine(prof('a', hand), prof('b'), { update(_m: any, a: any) { a.still = true; } } as any, { update() {} } as any, { format: { bestOf: 5, pointsPerGame: 11 }, seed: 3 }), a = m.athletes[0], cv = new CharacterView(a.profile, false);
    const step = () => { m.update(1 / 240); cv.update(a, m, m.time); }; for (let i = 0; i < 400; i++) step();
    m.points.push({ idx: 0, winner: 0, shots: [] } as any); m.phase = 'pointOver'; m.phaseT = 0; expect(m.celebrate(0)).toBe(true);
    let up = 0, face = 0, low = 9, high = 0, jump = 0, inside = 0; const p = cv.motion.pose, t0 = m.time; let last = p.wristL.clone();
    while (m.time < t0 + CHEER_TIME) {
      step(); const t = m.time - t0, free = hand === 1 ? p.wristL : p.wristR;
      if (p.wristL.y > p.shoulderL.y && p.wristR.y > p.shoulderR.y) up += 1 / 240;
      if (t > 0.5) { low = Math.min(low, free.y); high = Math.max(high, free.y); }
      jump = Math.max(jump, last.distanceTo(p.wristL)); last = p.wristL.clone(); face = Math.max(face, p.headFwd.z);
      for (const q of [p.wristL, p.wristR, p.elbowL, p.elbowR]) inside = Math.max(inside, cv.motion.depth(q, 0.03));
      expect(hand === 1 ? p.fistL : p.fistR, `fist at ${t}`).toBe(t > 0.05 ? true : hand === 1 ? p.fistL : p.fistR);
    }
    expect(up).toBeGreaterThan(0.9); expect(high - low).toBeGreaterThan(0.08); expect(face).toBeGreaterThan(0.6);
    expect(jump).toBeLessThan(0.05); expect(inside).toBeLessThan(0.01);
    for (let i = 0; i < 240 * 1.2; i++) step();
    expect(hand === 1 ? p.fistL : p.fistR).toBe(false); expect(Math.max(p.wristL.y, p.wristR.y)).toBeLessThan(p.shoulderL.y);
  });
});
