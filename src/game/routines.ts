// Table routines: what a normal hard training session is made of. A partner keeps the rally going and plays the
// pattern; you repeat the stroke. The selection follows the usual club and national-team session (forehand and
// backhand counter drives, topspin against block, 1-1, 2-2, Falkenberg, pivot, random, backspin -> topspin, serve
// and third ball), as in Ti Long's training videos and the coaching plans listed in the README.

import { Athlete, Controller, MatchEngine } from '../engine/match';
import { ReturnPlan, planReturn } from '../engine/ai';
import { StrokeType, Wing } from '../engine/types';
import { TABLE } from '../engine/physics';
import { Rng, V3 } from '../engine/math';

/** One ball of a pattern. x: + = your forehand side (m from the centre line); z: depth on your half. */
export interface PatternBall { x: number; z: number; wing: Wing; spin: 'drive' | 'block' | 'push'; stroke: StrokeType }

export interface Routine {
  /** ball n of the rally (0 = the first one the partner plays) */
  ball: (n: number, rng: Rng) => PatternBall;
  /** where to play back, + = your forehand side seen from you: the partner stands there */
  aim: { x: number; z: number };
  /** the player starts every ball with a serve */
  serve?: boolean;
  /** the partner plays only this many balls per rally, then lets your ball go */
  balls?: number;
}

const FH = 0.46, BH = -0.42, DEEP = 1.08;
const b = (x: number, wing: Wing, stroke: StrokeType, spin: PatternBall['spin'] = 'block', z = DEEP): PatternBall => ({ x, z, wing, stroke, spin });

export const ROUTINES = {
  fhdrive: { ball: () => b(FH, 'fh', 'drive', 'drive'), aim: { x: 0.45, z: 1.0 } },
  bhdrive: { ball: () => b(BH, 'bh', 'drive', 'drive'), aim: { x: -0.42, z: 1.0 } },
  fhtopspin: { ball: () => b(FH, 'fh', 'loop'), aim: { x: 0.45, z: 1.05 } },
  bhtopspin: { ball: () => b(BH, 'bh', 'loop'), aim: { x: -0.42, z: 1.05 } },
  pushes: { ball: n => (n % 2 ? b(0.32, 'fh', 'push', 'push', 0.8) : b(-0.32, 'bh', 'push', 'push', 0.8)), aim: { x: 0, z: 0.85 } },
  oneone: { ball: n => (n % 2 ? b(FH, 'fh', 'loop') : b(BH, 'bh', 'loop')), aim: { x: -0.35, z: 1.05 } },
  twotwo: { ball: n => (n % 4 >= 2 ? b(FH, 'fh', 'loop') : b(BH, 'bh', 'loop')), aim: { x: -0.35, z: 1.05 } },
  falkenbergrally: { ball: n => [b(BH, 'bh', 'loop'), b(BH, 'fh', 'loop'), b(0.55, 'fh', 'loop')][n % 3], aim: { x: -0.35, z: 1.05 } },
  pivot: { ball: n => (n % 2 ? b(0.55, 'fh', 'loop') : b(BH, 'fh', 'loop')), aim: { x: -0.35, z: 1.05 } },
  random: { ball: (_n, r) => { const x = r.range(-0.58, 0.6); return b(x, x > -0.02 ? 'fh' : 'bh', 'loop', 'block', r.range(0.9, 1.2)); }, aim: { x: -0.2, z: 1.05 } },
  twostep: { ball: n => (n % 2 ? b(FH, 'fh', 'loop') : b(FH, 'fh', 'loop', 'push')), aim: { x: 0.3, z: 1.1 } },
  thirdball: { balls: 1, ball: (_n, r) => { const f = r.chance(0.5); return b(f ? FH : BH, f ? 'fh' : 'bh', 'loop', 'push', 1.1); }, aim: { x: -0.35, z: 1.05 }, serve: true },
} satisfies Record<string, Routine>;
export type RoutineId = keyof typeof ROUTINES;

/** The training partner: reaches everything you put on the table and plays the next ball of the pattern. */
export class PartnerController implements Controller {
  /** number of the next pattern ball in this rally */
  n = 0;
  next: PatternBall;
  private plan: ReturnPlan | null = null; private planAt = -1;
  private rng: Rng;
  constructor(public routine: Routine, seed = 5) { this.rng = new Rng(seed); this.next = routine.ball(0, this.rng); }
  restart() { this.n = 0; this.next = this.routine.ball(0, this.rng); this.plan = null; }
  /** the ball `next` has been played: get the following one ready */
  played() { this.n++; this.next = this.routine.ball(this.n, this.rng); this.plan = null; }

  update(m: MatchEngine, me: Athlete) {
    me.move.x = 0; me.move.z = 0; me.sprint = true;
    me.help = { reach: 0.5, floor: 0.9, noise: 0.18, speed: 1.6 };
    const home = { x: this.routine.aim.x * 0.75 * m.other(me).side * m.other(me).hand, z: me.side * (TABLE.halfL + 0.5) };
    if (m.phase !== 'rally' || m.lastHitter === me.idx || m.lastHitter === null) { me.moveTarget = m.phase === 'serveWait' && m.server === me ? null : home; return; }
    if (me.swing) return;
    if (this.routine.balls && this.n >= this.routine.balls) { me.moveTarget = home; me.intent = null; return; }
    if (m.time - this.planAt > 0.06 || !this.plan) {
      this.planAt = m.time;
      const back = (_: { p: V3; v: V3 }, _w: Wing) => ({ stroke: (this.next.spin === 'push' ? 'push' : (me.read?.actualTop ?? 0) < -60 ? 'loop' : this.next.spin === 'drive' ? 'drive' : 'block') as StrokeType, power: 0.12 + Math.min(0.28, this.n * 0.009) }); // the longer the rally, the faster
      this.plan = planReturn(m, me, m.time, { r1: 0.5, r2: 0.5, aggression: 0.3, style: 'allround', pressure: 0, servePhase: false }, me.read?.actualTop ?? 0, back, { fullLead: true });
    }
    const p = this.plan;
    me.moveTarget = p ? p.body : home;
    if (!p) return;
    me.intent = { stroke: p.stroke, wing: p.wing, tContact: p.tContact, ball: p.ball, body: p.body };
    if (m.time >= p.swingAt - 1e-6) {
      const you = m.other(me);
      m.startSwing(me, p.stroke, p.power, { x: this.next.x * you.fhX, z: you.side * this.next.z }, 0, p.wing);
      this.plan = null;
    }
  }
}
