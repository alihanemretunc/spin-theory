// Gameplay balance regression tests: AI vs AI with the real engine.
import { describe, it, expect } from 'vitest';
import { MatchEngine } from '../src/engine/match';
import { AIController } from '../src/engine/ai';
import { makeProfile } from '../src/engine/profiles';
import { StyleId } from '../src/engine/types';
import { newCareer } from '../src/game/career';
import { STORY, FIELD, npcProfile } from '../src/game/roster';
import { solveShot, solveServe } from '../src/engine/stroke';
import { predict, spinFrom, TABLE, SURFACE_Y } from '../src/engine/physics';

function play(a: any, b: any, seed: number, bestOf: 1 | 3 = 1, la = 1, lb = 1) {
  const m = new MatchEngine(a, b, new AIController({ level: la, seed: seed * 3 + 1 }), new AIController({ level: lb, seed: seed * 7 + 2 }), { format: { bestOf, pointsPerGame: 11 }, seed });
  let steps = 0;
  while (m.phase !== 'matchOver' && steps < 240 * 60 * 40) { m.update(1 / 60); steps += 4; }
  return m;
}
const share = (ms: MatchEngine[]) => { const p = [0, 0]; for (const m of ms) for (const pt of m.points) p[pt.winner]++; return p[0] / (p[0] + p[1]); };

describe('balance', () => {
  it('every style is competitive against an equal looper (30-65% of points)', () => {
    const styles: StyleId[] = ['allround', 'hitter', 'penhold', 'chopper', 'blocker'];
    for (const s of styles) {
      const ms = [1, 2, 3, 4, 5, 6].map(i => play(
        makeProfile({ id: 'A' + i, name: 'A A', nation: 'SWE', style: s, level: 50, hand: 1, seed: i * 101 }),
        makeProfile({ id: 'B' + i, name: 'B B', nation: 'JPN', style: 'looper', level: 50, hand: 1, seed: i * 307 }), i * 11));
      const sh = share(ms);
      expect(sh, s).toBeGreaterThan(0.3);
      expect(sh, s).toBeLessThan(0.65);
    }
  });

  it('the rating ladder holds: a new career player wins fewer points against higher-rated opponents', () => {
    const c = newCareer({ name: 'Test Player', nation: 'TUR', hand: 1, style: 'looper', looks: {}, difficulty: 0.95 } as any);
    const near = (r: number) => FIELD.slice().sort((a, b) => Math.abs(a.rating - r) - Math.abs(b.rating - r))[0];
    const ladder = [near(1150), near(1450), STORY.ren].map(d => share([1, 2, 3, 4, 5, 6].map(s => play(c.player, npcProfile(d, d.rating), s * 17, 1, 1, 0.95))));
    expect(ladder[0]).toBeGreaterThan(ladder[1]);
    expect(ladder[1]).toBeGreaterThan(ladder[2]);
    expect(ladder[2]).toBeLessThan(0.4); // the world No. 4 is far out of reach on day one
  });

  it('the rival is stronger than the new player at the start of the story', () => {
    const c = newCareer({ name: 'Test Player', nation: 'TUR', hand: 1, style: 'looper', looks: {}, difficulty: 0.95 } as any);
    expect(share([1, 2, 3, 4, 5, 6].map(s => play(c.player, npcProfile(STORY.kai, STORY.kai.rating), s * 29, 1, 1, 0.95)))).toBeLessThan(0.5);
  });

  it('serve faults stay rare (< 6% of serves)', () => {
    let faults = 0, serves = 0;
    for (let i = 1; i <= 6; i++) {
      const m = play(makeProfile({ id: 'A' + i, name: 'A A', nation: 'SWE', style: (['looper', 'chopper', 'penhold'] as StyleId[])[i % 3], level: 45, hand: 1, seed: i * 13 }),
        makeProfile({ id: 'B' + i, name: 'B B', nation: 'JPN', style: (['blocker', 'hitter', 'allround'] as StyleId[])[i % 3], level: 45, hand: -1, seed: i * 31 }), i * 5);
      for (const p of m.points) { serves++; if (p.reason === 'serveFault' || p.reason === 'tossFault') faults++; }
    }
    expect(faults / serves).toBeLessThan(0.06);
  });

  it('solvers never accept a trajectory that passes under the net and table', () => {
    // a low chop from far back: whatever the solver returns must really land on the far half
    for (const top of [-500, -300, 0]) for (const zBack of [2.0, 2.6, 3.2]) {
      const p0 = { x: 0.2, y: TABLE.H + 0.03, z: -zBack };
      const sol = solveShot(p0, { x: 0.3, z: 1.15 }, 7.5, top, 0, 'rally', -1, 0.1);
      if (!sol.ok) continue;
      const path = predict({ p: p0, v: sol.v, w: spinFrom(top, 0, sol.v.x, sol.v.z) }, 3, 1);
      const first = path.events.find(e => e.ev.kind !== 'net' || !e.ev.over);
      expect(first?.ev.kind, `top ${top} back ${zBack}`).toBe('table');
      if (first?.ev.kind === 'table') expect(first.ev.side).toBe(1);
    }
    const s = solveServe({ x: 0.3, y: SURFACE_Y + 0.09, z: TABLE.halfL + 0.1 }, { x: 0, z: -1.15 }, 8.6, -245, 0, 1); // the in-game spin of a strong player's long backspin serve
    expect(s.netClear).toBeGreaterThan(0);
    expect(s.netClear).toBeLessThan(0.3);
  });
});
