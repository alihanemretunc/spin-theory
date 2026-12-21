// The human player's controller. The UI layer fills `input`; this turns it into
// movement, swings and serves. The player always moves themselves (WASD); assists only help with
// timing, spin reading and an optional footwork guide marker that shows where to stand.

import { Athlete, Controller, MatchEngine, MatchEvent, contactQuality } from './match';
import { PHYS, TABLE } from './physics';
import { RAD, clamp } from './math';
import { ServeLength, ServeSpin, ServeStyle, StrokeType, Wing } from './types';
import { STROKES } from './stroke';
import { hitWindow, planReturn, chooseStroke, lastOwnStroke } from './ai';

export type ReadMode = 'full' | 'read' | 'pro';
/** guide = show a floor marker at the best hitting position (it never moves the player). */
export interface Assists { guide: boolean; timing: boolean; read: ReadMode }

export type HumanCmd = { kind: 'stroke'; stroke: StrokeType; power: number } | { kind: 'serve' };

export interface HumanInput {
  moveX: number;   // -1..1 screen right
  moveY: number;   // -1..1 screen forward (toward the net)
  sprint: boolean;
  aim: { x: number; z: number };   // world target on the opponent's half
  queue: HumanCmd[];
  openDeg: number;                 // manual racket angle, + = open
  serveSpin: ServeSpin;
  serveLength: ServeLength;
  serveStyle: ServeStyle;
  assists: Assists;
}

export const newHumanInput = (): HumanInput => ({
  moveX: 0, moveY: 0, sprint: false, aim: { x: 0, z: -1.0 }, queue: [], openDeg: 0,
  serveSpin: 'back', serveLength: 'short', serveStyle: 'pendulum', assists: { guide: true, timing: true, read: 'read' },
});

export class HumanController implements Controller {
  armed: { stroke: StrokeType; power: number; until: number; prevQ: number } | null = null;
  /** last quality evaluation for the HUD (0..1, or -1 if unreachable) */
  liveQuality = -1;
  private planKey = -1;
  private readKey = -1;
  lastShotFeedback: { timing: string; quality: number; stroke: StrokeType; wing: Wing } | null = null;

  constructor(public input: HumanInput) {}

  update(m: MatchEngine, me: Athlete, _dt: number) {
    const inp = this.input;
    // screen -> world for the near-side player (side +1: forward = -z, right = +x)
    const mx = inp.moveX * me.side, mz = -inp.moveY * me.side;
    const manual = Math.abs(mx) + Math.abs(mz) > 0.01;
    me.sprint = inp.sprint;
    me.serveStyle = inp.serveStyle;
    me.move.x = mx; me.move.z = mz;
    if (manual) me.moveTarget = null;

    // adjust perception according to the read assist
    if (me.read && this.readKey !== m.curShots.length) {
      this.readKey = m.curShots.length;
      if (inp.assists.read === 'full') { me.read.errTop = 0; me.read.errSide = 0; me.read.top = me.read.actualTop; me.read.side = me.read.actualSide; }
      else if (inp.assists.read === 'pro') { me.read.zero = true; }
    }

    switch (m.phase) {
      case 'prePoint': case 'pointOver': case 'matchOver':
        me.moveTarget = null; me.guideSpot = null; this.planKey = -1;
        this.armed = null; inp.queue.length = 0;
        return;
      case 'serveWait': {
        if (m.server !== me) { inp.queue.length = 0; return; }
        const cmd = inp.queue.shift();
        if (cmd) {
          inp.queue.length = 0;
          m.toss({ spin: inp.serveSpin, length: inp.serveLength, target: this.serveTarget(m, me), style: inp.serveStyle });
        }
        return;
      }
      case 'toss': {
        if (m.server !== me) return;
        if (inp.assists.timing) {
          const t = m.idealServeStrikeTime();
          if (t === null || m.time >= t) m.strikeServe();
          inp.queue.length = 0;
        } else {
          const cmd = inp.queue.shift();
          if (cmd) { inp.queue.length = 0; m.strikeServe(); }
        }
        return;
      }
      case 'rally':
        break;
    }

    // ---- rally ----
    const incoming = m.lastHitter !== null && m.lastHitter !== me.idx;
    // The player is never moved automatically. The optional footwork guide only *shows* where to go:
    // the best hitting position for the incoming ball, or the recovery position after your own shot.
    me.moveTarget = null;
    if (!inp.assists.guide) me.guideSpot = null;
    else if (incoming) {
      const key = m.curShots.length * 10 + m.bouncesSinceHit;
      if (key !== this.planKey) {
        this.planKey = key;
        const guess = this.armed?.stroke;
        const plan = planReturn(m, me, m.time + 0.05, { r1: 0.9, r2: 0.5, aggression: 0.5, style: me.profile.style, pressure: 0, servePhase: false },
          me.read ? me.read.top : 0, guess);
        me.guideSpot = plan ? { ...plan.body, wing: plan.wing } : null;
      }
    } else if (m.lastHitter === me.idx) {
      const r = me.readyPos(lastOwnStroke(m, me.idx));
      me.guideSpot = { x: clamp(r.x + m.ball.p.x * 0.25, -1.4, 1.4), z: r.z, wing: null };
      this.planKey = -1;
    }

    // stroke commands
    const cmd = inp.queue.shift();
    if (cmd && cmd.kind === 'stroke') {
      inp.queue.length = 0;
      if (inp.assists.timing) this.armed = { stroke: cmd.stroke, power: cmd.power, until: m.time + 1.6, prevQ: -1 };
      else this.fire(m, me, cmd.stroke, cmd.power);
    }

    // live quality estimate for the HUD and the timing assist
    this.liveQuality = this.evalQuality(m, me, this.armed?.stroke ?? 'drive').q;
    if (this.armed) {
      if (m.time > this.armed.until || me.swing) { this.armed = null; return; }
      const { q, last } = this.evalQuality(m, me, this.armed.stroke);
      const prev = this.armed.prevQ;
      if ((prev > 0.2 && q < prev) || (last && q > 0.06)) {
        this.fire(m, me, this.armed.stroke, this.armed.power);
        this.armed = null;
      } else this.armed.prevQ = q;
    }
  }

  /** Contact quality if a swing of `stroke` started now; `last` = this is the final chance. */
  evalQuality(m: MatchEngine, me: Athlete, stroke: StrokeType): { q: number; last: boolean } {
    const lead = STROKES[stroke].lead;
    const win = hitWindow(m, me);
    if (!win || !m.path) return { q: -1, last: false };
    const i = Math.round((m.time + lead - m.pathT0) / PHYS.dt);
    if (i < win.i0 || i > win.i1) return { q: -1, last: false };
    const s = m.path.samples[i];
    const bx = me.pos.x + me.vel.x * lead, bz = me.pos.z + me.vel.z * lead;
    const lat = (s.p.x - bx) * me.side;
    const loc = { u: lat * me.hand, f: (bz - s.p.z) * me.side, y: s.p.y };
    const reachBonus = (me.profile.attrs.footwork - 50) / 500;
    const fh = contactQuality(loc, 'fh', stroke, reachBonus);
    const bh = contactQuality(loc, 'bh', stroke, reachBonus);
    const q = loc.u > -0.08 ? fh : bh;
    return { q, last: i + 3 > win.i1 };
  }

  fire(m: MatchEngine, me: Athlete, stroke: StrokeType, power: number) {
    const target = this.rallyTarget(m, me);
    const ok = m.startSwing(me, stroke, power, target, this.input.openDeg * RAD);
    if (ok) this.input.openDeg = 0;
  }

  rallyTarget(m: MatchEngine, me: Athlete): { x: number; z: number } {
    const opp = m.other(me);
    const a = this.input.aim;
    const z = clamp(Math.abs(a.z), 0.12, TABLE.halfL - 0.02) * opp.side;
    return { x: clamp(a.x, -TABLE.halfW + 0.02, TABLE.halfW - 0.02), z };
  }

  serveTarget(m: MatchEngine, me: Athlete): { x: number; z: number } {
    const opp = m.other(me);
    const a = this.input.aim;
    const len = this.input.serveLength;
    // the serve length setting governs depth; the aim mostly sets direction
    const depth = len === 'short' ? clamp(Math.abs(a.z), 0.3, 0.55) : len === 'half' ? clamp(Math.abs(a.z), 0.85, 1.05) : clamp(Math.abs(a.z), 1.1, 1.25);
    return { x: clamp(a.x, -TABLE.halfW + 0.06, TABLE.halfW - 0.06), z: opp.side * depth };
  }

  onEvent(_m: MatchEngine, me: Athlete, e: MatchEvent) {
    if (e.type === 'hit' && e.who === me.idx && e.shot.stroke !== 'serve') {
      const ph = e.shot.phase;
      this.lastShotFeedback = { timing: ph === 'rising' ? 'Early (rising)' : ph === 'peak' ? 'Top of bounce' : 'Late (falling)', quality: e.shot.quality, stroke: e.shot.stroke, wing: e.shot.wing };
    }
    if (e.type === 'net' || (e.type === 'bounce' && e.edge)) this.planKey = -1;
  }
}

export { chooseStroke };
