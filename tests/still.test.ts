// Hands off the keyboard = nothing happens: the player does not walk, swing, prepare or bounce, in any mode.
import { describe, it, expect } from 'vitest';
import { MatchEngine } from '../src/engine/match';
import { AIController } from '../src/engine/ai';
import { ControlMode, HumanController, newHumanInput } from '../src/engine/human';
import { makeProfile } from '../src/engine/profiles';
import { CharacterView } from '../src/render/character';
import { ASSIST_PRESETS } from '../src/game/state';

describe('no input, no action', () => {
  for (const mode of ['easy', 'normal', 'pro'] as ControlMode[]) it(`${mode}: the player stands still through whole points`, () => {
    const inp = newHumanInput(); inp.assists = { ...ASSIST_PRESETS[mode].assists };
    const me = makeProfile({ id: 'you', name: 'You', nation: 'TUR', style: 'looper', level: 60, hand: 1 });
    const m = new MatchEngine(me, makeProfile({ id: 'o', name: 'O O', nation: 'JPN', style: 'looper', level: 60, hand: 1 }), new HumanController(inp), new AIController({ seed: 3 }), { format: { bestOf: 5, pointsPerGame: 11 }, seed: 8, firstServer: 1 });
    const cv = new CharacterView(me, false); let swings = 0, walked = 0, moved = 0, rally = 0, points = 0;
    m.on(e => { if (e.type === 'swing' && e.who === 0) swings++; if (e.type === 'point') points++; });
    let settled = 0, last: any = null, p0 = { x: 0, z: 0 };
    for (let i = 0; i < 60 * 60 && !(m.phase === 'serveWait' && m.score.server === 0); i++) {
      m.update(1 / 60); cv.update(m.athletes[0], m, m.time);
      const w = cv.motion.pose.wristR.clone(), pv = cv.motion.pose.pelvis.clone(), a = m.athletes[0];
      if (m.phase === 'rally') {
        if (settled++ === 0) p0 = { ...a.pos };
        rally++; walked = Math.max(walked, Math.hypot(a.pos.x - p0.x, a.pos.z - p0.z));
        if (last && settled > 2) moved = Math.max(moved, w.distanceTo(last.w), pv.distanceTo(last.p));
        last = { w, p: pv };
      } else { settled = 0; last = null; }
    }
    // the serve is never struck for him either
    const t = m.time; for (let i = 0; i < 600; i++) m.update(1 / 60);
    expect(points).toBe(2); expect(rally).toBeGreaterThan(60);
    expect(swings).toBe(0); expect(walked).toBeLessThan(1e-6); expect(moved).toBeLessThan(0.012);
    expect(m.phase).toBe('serveWait'); expect(m.time - t).toBeGreaterThan(5);
  });
});
