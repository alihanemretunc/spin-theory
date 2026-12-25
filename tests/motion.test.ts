import { describe, it, expect } from 'vitest';
import { MatchEngine, MatchEvent } from '../src/engine/match';
import { AIController } from '../src/engine/ai';
import { makeProfile } from '../src/engine/profiles';
import { StyleId } from '../src/engine/types';
import { CharacterView } from '../src/render/character';
import type { HumanPose } from '../src/render/human';

function finitePose(p: HumanPose): boolean {
  return Object.values(p).every((v: any) => typeof v === 'boolean' || (Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)));
}

function play(styleA: StyleId, styleB: StyleId, handB: 1 | -1, seed: number, seconds: number) {
  const A = makeProfile({ id: 'ma' + seed, name: 'Alpha One', nation: 'SWE', style: styleA, level: 65, hand: 1 });
  const B = makeProfile({ id: 'mb' + seed, name: 'Beta Two', nation: 'JPN', style: styleB, level: 65, hand: handB });
  const m = new MatchEngine(A, B, new AIController({ seed: seed * 3 + 1 }), new AIController({ seed: seed * 7 + 2 }), { format: { bestOf: 5, pointsPerGame: 11 }, seed });
  const cv = [new CharacterView(A, false), new CharacterView(B, false)];
  const mo = cv.map(c => c.motion);
  const contactErr: number[] = [];
  const serveErr: number[] = [];
  let nan = 0, slides = 0, footFrames = 0;
  const prevFeet = [[0, 0, 0, 0], [0, 0, 0, 0]];
  const pending: { who: number; t: number; serve: boolean }[] = [];
  m.on((e: MatchEvent) => { if (e.type === 'swing') { const a = m.athletes[e.who]; pending.push({ who: e.who, t: a.swing!.tContact, serve: e.stroke === 'serve' }); } });
  const frames = Math.round(seconds * 240);
  for (let f = 0; f < frames && m.phase !== 'matchOver'; f++) {
    m.update(1 / 240);
    for (let i = 0; i < 2; i++) {
      const a = m.athletes[i];
      cv[i].update(a, m, m.time);
      const p = mo[i].pose;
      if (!finitePose(p)) nan++;
      // planted feet must not slide: compare ankles between frames when neither foot is in the air
      const fe = [p.ankleL.x, p.ankleL.z, p.ankleR.x, p.ankleR.z];
      const grounded = p.ankleL.y < 0.09 && p.ankleR.y < 0.09;
      if (grounded && f > 0) {
        footFrames++;
        const moved = Math.max(Math.hypot(fe[0] - prevFeet[i][0], fe[1] - prevFeet[i][1]), Math.hypot(fe[2] - prevFeet[i][2], fe[3] - prevFeet[i][3]));
        // a planted foot may rotate a little in place, but not glide
        if (moved > 0.02) slides++;
      }
      prevFeet[i] = fe;
    }
    // racket centre at the moment of contact
    for (let k = pending.length - 1; k >= 0; k--) {
      const pc = pending[k];
      if (m.time >= pc.t) {
        const d = cv[pc.who].bladeCenter.distanceTo({ x: m.ball.p.x, y: m.ball.p.y, z: m.ball.p.z } as never);
        (pc.serve ? serveErr : contactErr).push(d);
        if (process.env.MOTION_DIAG && (d > 0.15 || (pc.serve && d > 0.03))) {
          const a = m.athletes[pc.who], p = mo[pc.who].pose, sh = a.hand === 1 ? p.shoulderR : p.shoulderL, wr = a.hand === 1 ? p.wristR : p.wristL;
          const rc = cv[pc.who].bladeCenter;
          console.log(`gap ${(d * 100).toFixed(0)}cm ${a.swing?.stroke ?? a.lastSwing?.stroke}/${a.swing?.wing ?? a.lastSwing?.wing} ball ${[m.ball.p.x, m.ball.p.y, m.ball.p.z].map(v => v.toFixed(2))} racket ${[rc.x, rc.y, rc.z].map(v => v.toFixed(2))} pos ${a.pos.x.toFixed(2)},${a.pos.z.toFixed(2)} sh-ball ${sh.distanceTo(m.ball.p as never).toFixed(2)} sh-wr ${sh.distanceTo(wr).toFixed(2)} motion-vs-held ${(mo[pc.who].racket.center.distanceTo(rc) * 100).toFixed(1)}cm reach ${(cv[pc.who].model.dims.upperArm + cv[pc.who].model.dims.forearm).toFixed(2)}`);
        }
        pending.splice(k, 1);
      }
    }
  }
  return { contactErr, serveErr, nan, slides, footFrames };
}

describe('procedural motion', () => {
  it('keeps every joint finite, plants the feet and brings the racket to the ball', () => {
    const runs = [play('looper', 'chopper', 1, 1, 90), play('hitter', 'looper', -1, 2, 90), play('penhold', 'blocker', -1, 3, 60)];
    const all = runs.flatMap(r => r.contactErr), serves = runs.flatMap(r => r.serveErr);
    const nan = runs.reduce((s, r) => s + r.nan, 0);
    const slideRate = runs.reduce((s, r) => s + r.slides, 0) / Math.max(1, runs.reduce((s, r) => s + r.footFrames, 0));
    const med = (xs: number[]) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    const within = all.filter(d => d < 0.15).length / all.length;
    console.log(`motion: ${all.length} strokes, median racket-ball gap ${(med(all) * 100).toFixed(1)} cm, ${(within * 100).toFixed(0)}% within 15 cm; serves median ${(med(serves) * 100).toFixed(1)} cm (n=${serves.length}); foot slide rate ${(slideRate * 100).toFixed(2)}%`);
    expect(nan).toBe(0);
    expect(all.length).toBeGreaterThan(60);
    expect(med(all)).toBeLessThan(0.025);
    expect(within).toBeGreaterThan(0.98);
    expect(med(serves)).toBeLessThan(0.015);
    expect(slideRate).toBeLessThan(0.01);
  });
});
