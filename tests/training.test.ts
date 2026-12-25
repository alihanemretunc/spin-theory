// Every exercise of the Training Center must run as designed: the partner plays the pattern to the right spots and
// keeps the rally going, and an ordinary player who follows the prompt can do it.
import { describe, it, expect } from 'vitest';
import { MatchEngine } from '../src/engine/match';
import { HumanController, newHumanInput } from '../src/engine/human';
import { makeProfile } from '../src/engine/profiles';
import { npcProfile, STORY } from '../src/game/roster';
import { DRILLS, DrillRun, FeederController } from '../src/game/drills';
import { PartnerController } from '../src/game/routines';
import { ASSIST_PRESETS } from '../src/game/state';
import { Rng } from '../src/engine/math';

function practise(id: string, hand: 1 | -1 = 1) {
  const d = DRILLS.find(x => x.id === id)!, inp = newHumanInput(), rng = new Rng(9); inp.assists = { ...ASSIST_PRESETS.easy.assists }; inp.tempo = ASSIST_PRESETS.easy.tempo;
  const hc = new HumanController(inp);
  const m = new MatchEngine(makeProfile({ id: 'you', name: 'You', nation: 'TUR', style: 'looper', level: 55, hand }), npcProfile(STORY.coach), hc, d.routine ? new PartnerController(d.routine, 3) : new FeederController(),
    { format: { bestOf: 1, pointsPerGame: 11 }, seed: 11, practice: true, firstServer: d.id === 'serve' || d.routine?.serve ? 0 : 1 });
  const s: any = { m, hc, inp, hud: null, drillHud: null, view: { opts: {}, setTargets() {}, setFloorTarget() {} }, finish() {} };
  const run = new DrillRun(d, s, 77); m.on(e => run.onEvent(e));
  const landed: { fh: boolean; z: number }[] = []; const strokes: Record<string, number> = {};
  m.on(e => { if (e.type === 'bounce' && e.side === 1 && m.lastHitter === 1 && m.bouncesSinceHit <= 1 && !m.isServeFlight) landed.push({ fh: e.x * m.athletes[0].fhX > 0, z: e.z }); if (e.type === 'hit' && e.who === 0) strokes[e.shot.stroke] = (strokes[e.shot.stroke] ?? 0) + 1; });
  let t = 0, seen = -1, at = 0, hit = false, srv = 0;
  while (!run.done && t < 400) {
    t += 1 / 60; inp.moveX = inp.moveY = 0; inp.holding = false;
    const cue = hc.cue; // reacts to the prompt with a human delay
    if (m.phase === 'rally') {
      const k = m.curShots.length + Math.round(m.pointStart * 50) * 100;
      if (k !== seen) { seen = k; at = t + 0.28 + rng.range(-0.05, 0.08); hit = false; }
      if (t > at) { if (cue === 'left') inp.moveX = -1; if (cue === 'right') inp.moveX = 1; if (cue === 'in') inp.moveY = 1; if (cue === 'back') inp.moveY = -1; if (!hit && m.lastHitter === 1 && t > at + 0.1) { hit = true; inp.queue.push({ kind: 'hit', lane: d.routine ? (Math.sign(Math.round(d.routine.aim.x * m.athletes[0].fhX * 2)) as 0) : 0, power: 0.45 }); } }
    }
    if (m.phase === 'serveWait' && m.score.server === 0 && (srv += 1 / 60) > 0.8) { srv = 0; inp.queue.push({ kind: 'serve', lane: 0 }); }
    m.update(1 / 60 * inp.tempo); run.update(1 / 60);
  }
  return { d, run, t, landed, strokes };
}

describe('training', () => {
  const lines: string[] = [];
  for (const d of DRILLS.filter(x => x.routine)) it(`${d.name}`, () => {
    const r = practise(d.id), share = r.run.score / d.balls;
    lines.push(`${d.name.padEnd(28)} ${r.run.score}/${d.balls} good, best run ${r.run.streakBest}, ${r.t.toFixed(0)} s, partner to FH ${(r.landed.filter(l => l.fh).length / r.landed.length * 100).toFixed(0)}%, strokes ${JSON.stringify(r.strokes)}`);
    expect(r.run.done).toBe(true);
    expect(share).toBeGreaterThan(d.id === 'thirdball' || d.id === 'pivot' || d.id === 'falkenbergrally' ? 0.4 : 0.55);
  });
  it('the pattern is mirrored for left-handers and 2-2 really is two and two', () => {
    const l = practise('twotwo', -1); let ok = 0, n = 0; const f = l.landed.map(x => x.fh);
    for (let i = 3; i < f.length; i++) { n++; if (f[i] !== f[i - 2]) ok++; }
    console.log(lines.join('\n') + `\n2-2 pattern kept ${(ok / n * 100).toFixed(0)}%`);
    expect(ok / n).toBeGreaterThan(0.75);
  });
});
