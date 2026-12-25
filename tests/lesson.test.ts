// The lesson must be completable by a slow beginner, and the coach's feeds must arrive where they should.
import { describe, it, expect } from 'vitest';
import { MatchEngine } from '../src/engine/match';
import { HumanController, Lane, newHumanInput } from '../src/engine/human';
import { makeProfile } from '../src/engine/profiles';
import { npcProfile, STORY } from '../src/game/roster';
import { FeederController } from '../src/game/drills';
import { TutorialRun, TUT_STEPS } from '../src/game/tutorial';

describe('Learn to Play', () => {
  it('a slow beginner who follows the prompt finishes every step in a few minutes', () => {
    const inp = newHumanInput(); inp.assists = { mode: 'easy', guide: true, timing: true, read: 'full', autoReturn: false, recover: true };
    const hc = new HumanController(inp);
    const m = new MatchEngine(makeProfile({ id: 'you', name: 'You', nation: 'TUR', style: 'looper', level: 50, hand: 1 }), npcProfile(STORY.coach), hc, new FeederController(), { format: { bestOf: 1, pointsPerGame: 11 }, seed: 4242, practice: true, firstServer: 1 });
    let ring = 1, finished = false;
    const session: any = { m, hc, inp, hud: null, tutorialHud: null, view: { setTargets: (l: any[]) => { if (l.length) ring = Math.sign(Math.round(l[0].x * 3)); }, setFloorTarget() {} }, finish: () => { finished = true; } };
    const run = new TutorialRun(session);
    m.on(e => run.onEvent(e));
    let id = -1, seen = 0, pressed = false, t = 0, srv = 0; const stepAt: string[] = [];
    let last = -1, released = 9e9; inp.tempo = 0.6;
    while (!run.done && t < 420) {
      t += 1 / 60;
      if (run.step !== last) { last = run.step; stepAt.push(`${TUT_STEPS[last].id} ${t.toFixed(0)}s`); }
      inp.moveX = 0;
      if (m.phase === 'rally' && m.lastHitter === 1) {
        if (id !== m.pointStart) { id = m.pointStart; seen = t; pressed = false; }
        if (t - seen > 0.5) {
          inp.moveX = hc.cue === 'left' ? -1 : hc.cue === 'right' ? 1 : 0;
          if (hc.cue === 'hit' && !pressed) { pressed = true; inp.queue.push({ kind: 'hit', lane: ring as Lane, soft: run.cur.counts === 'soft', stroke: run.cur.counts === 'special' ? 'smash' : undefined }); inp.holding = run.cur.counts === 'power'; released = t + 0.45; }
          if (t > released) inp.holding = false;
        }
      }
      if (m.phase === 'serveWait' && m.score.server === 0) { srv += 1 / 60; if (srv > 1) { srv = 0; inp.queue.push({ kind: 'serve', lane: 1 }); } }
      m.update(1 / 60 * 0.6);
      run.update(1 / 60 * 0.6);
    }
    console.log(`lesson finished after ${t.toFixed(0)} s: ${stepAt.join(', ')}`);
    expect(run.done).toBe(true);
    expect(t).toBeLessThan(240);
    void finished;
  });
});
