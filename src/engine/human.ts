// The human player's controller. The UI layer fills `input`; this turns it into movement, swings and serves.
//
// Three control schemes:
//  - easy / normal ("guided"): two decisions per ball. WHERE TO GO: tap or hold a direction and the player runs to
//    the hitting spot on that side and stops there. WHERE TO HIT: one key (or click) per side of the table. The
//    stroke, the footwork of the last step and the exact timing are taken care of. With the mouse the pointer is the
//    target, on the table or off it. Holding the key or button builds power: a tap is a controlled ball, a long hold
//    a hard one, and holding too long costs control.
//    Without input the player does nothing at all: no step, no swing, no recovery. Pressing a hit key includes the
//    last step into the ball.
//  - pro: full manual control. Free movement, a stroke per key, exact aim, timing, racket angle.

import { Athlete, Controller, MatchEngine, MatchEvent, contactQuality } from './match';
import { PHYS, SURFACE_Y, TABLE } from './physics';
import { RAD, Rng, V3, clamp } from './math';
import { ServeLength, ServeSpin, ServeStyle, StrokeType, StyleId, Wing } from './types';
import { STROKES } from './stroke';
import { ReturnPlan, StrokeIntent, hitWindow, planReturn, chooseStroke, lastOwnStroke } from './ai';

export type ReadMode = 'full' | 'read' | 'pro';
export type ControlMode = 'easy' | 'normal' | 'pro';
/** guide = floor marker at the best hitting position (it never moves the player) */
export interface Assists { mode: ControlMode; guide: boolean; timing: boolean; read: ReadMode }

/** -1 left, 0 middle, 1 right (as the player sees the table) */
export type Lane = -1 | 0 | 1;
export type HumanCmd =
  | { kind: 'stroke'; stroke: StrokeType; power: number }
  /** guided shot: the game picks the stroke (unless one is given); lane null = the open side */
  /** aimed = the pointer is the target; power = fixed power (tests, gamepads), otherwise it grows while held */
  | { kind: 'hit'; lane: Lane | null; soft?: boolean; stroke?: StrokeType; aimed?: boolean; power?: number }
  | { kind: 'serve'; lane?: Lane | null; aimed?: boolean };

export interface HumanInput {
  moveX: number;   // -1..1 screen right
  moveY: number;   // -1..1 screen forward (toward the net)
  sprint: boolean;
  aim: { x: number; z: number };   // world target on the opponent's half
  queue: HumanCmd[];
  holding: boolean;                // the hit key / button is still down: power keeps building
  tempo: number;                   // game speed, so that power builds at the same real-time rate on every level
  openDeg: number;                 // manual racket angle, + = open
  serveSpin: ServeSpin;
  serveLength: ServeLength;
  serveStyle: ServeStyle;
  assists: Assists;
}

export const newHumanInput = (): HumanInput => ({
  moveX: 0, moveY: 0, sprint: false, aim: { x: 0, z: -1.0 }, queue: [], holding: false, tempo: 1, openDeg: 0,
  serveSpin: 'back', serveLength: 'short', serveStyle: 'pendulum', assists: { mode: 'easy', guide: true, timing: true, read: 'full' },
});

/** How much each scheme helps. step = how far the last step into the ball may go (m). */
const HELP: Record<'easy' | 'normal', { step: number; reach: number; floor: number; noise: number; speed: number }> = {
  easy: { step: 1.5, reach: 0.3, floor: 0.8, noise: 0.14, speed: 1.6 },
  normal: { step: 0.95, reach: 0.18, floor: 0.65, noise: 0.34, speed: 1.2 },
};

/** Easy / Normal: the stroke that fits the ball, the spot you point at and how long you held the key. */
export function aimedStroke(ball: { p: V3; v: V3 }, top: number, charge: number, target: { x: number; z: number } | null, wing: Wing, style: StyleId): { stroke: StrokeType; power: number } {
  const c = chooseStroke(ball, top, wing, { r1: charge < 0.3 ? 0.62 : 0.2, r2: 0.4, aggression: clamp(0.25 + charge * 0.7, 0, 0.95), style, pressure: 0, servePhase: false });
  const depth = target ? Math.abs(target.z) : 1, high = ball.p.y - SURFACE_Y;
  let stroke = c.stroke;
  // the flick is for balls that stay over the table; one that comes out past the end line gets a full swing
  if (stroke === 'flick' && Math.abs(ball.p.z) > 1.08) stroke = charge < 0.4 ? 'drive' : 'loop';
  // a drop shot needs touch, not topspin
  if (depth < 0.62 && (stroke === 'loop' || stroke === 'drive' || stroke === 'smash' || stroke === 'lob')) stroke = top < 60 ? 'push' : 'block';
  if (stroke === 'smash' && charge < 0.45) stroke = high > 0.55 ? 'smash' : 'drive';
  return { stroke, power: charge };
}

/** Power meter (0..1): a tap gives TAP, a full bar takes FILL seconds, above RISK the shot loses control. */
export const POWER = { tap: 0.2, fill: 0.6, strong: 0.45, risk: 0.86 } as const;

/** What the player should do now; the HUD shows it as a key prompt. */
export type Cue = 'left' | 'right' | 'in' | 'back' | 'hit' | 'ready' | null;

export interface Shot {
  lane: Lane | null; soft: boolean; stroke?: StrokeType; at: number;
  /** 0..1, still growing while `held` */
  power: number; held: boolean;
  /** exact target (mouse), or null when a side was chosen */
  aim: { x: number; z: number } | null;
  /** small personal variation of lane shots, so they do not always land on the same spot */
  dx: number; dz: number;
}

export class HumanController implements Controller {
  armed: { stroke: StrokeType; power: number; until: number; prevQ: number } | null = null;
  /** last quality evaluation for the HUD (0..1, or -1 if unreachable) */
  liveQuality = -1;
  cue: Cue = null;
  /** the prompt leads back to the ready position (after your own shot) rather than to a ball */
  cueHome = false;
  /** guided modes: the shot the player has called for the incoming ball */
  shot: Shot | null = null;
  private buffered: { cmd: Extract<HumanCmd, { kind: 'hit' }>; t: number } | null = null;
  private spot: ReturnPlan | null = null;      // best hitting position, wherever it is
  private near: ReturnPlan | null = null;      // what can be hit from here with one step
  private spotAt = -1;
  private into: { x: number; z: number } | null = null; // where the body goes while the racket swings
  private home = false;                        // running back to the ready position on the player's key press
  private run = 0;                             // tapped direction: keep running to the spot (-1 / +1 world x)
  private planKey = -1;
  private readKey = -1;
  /** training: the stroke and side being practised (the prompt and the footwork ring follow it) */
  practise: { stroke?: StrokeType; wing?: Wing } | null = null;
  /** power of the last guided shot (for the HUD) */
  lastPower = 0;
  private swingNoise = 0.3;
  private rng = new Rng(20261);
  lastShotFeedback: { timing: string; quality: number; stroke: StrokeType; wing: Wing } | null = null;

  constructor(public input: HumanInput) {}

  get guided(): boolean { return this.input.assists.mode !== 'pro'; }

  update(m: MatchEngine, me: Athlete, _dt: number) {
    const inp = this.input;
    // screen -> world for the near-side player (side +1: forward = -z, right = +x)
    const mx = inp.moveX * me.side, mz = -inp.moveY * me.side;
    const manual = Math.abs(mx) + Math.abs(mz) > 0.01;
    me.sprint = inp.sprint;
    me.serveStyle = inp.serveStyle;
    me.still = true; // a person decides every movement, also the small ones
    me.move.x = mx; me.move.z = mz;
    if (manual) me.moveTarget = null;
    me.help = this.guided ? { ...HELP[inp.assists.mode as 'easy' | 'normal'], noise: me.swing ? this.swingNoise : HELP[inp.assists.mode as 'easy' | 'normal'].noise } : null;

    // adjust perception according to the read assist
    if (me.read && this.readKey !== m.curShots.length) {
      this.readKey = m.curShots.length;
      if (inp.assists.read === 'full') { me.read.errTop = 0; me.read.errSide = 0; me.read.top = me.read.actualTop; me.read.side = me.read.actualSide; }
      else if (inp.assists.read === 'pro') { me.read.zero = true; }
    }

    switch (m.phase) {
      case 'prePoint': case 'pointOver': case 'matchOver':
        me.moveTarget = null; me.guideSpot = null; this.planKey = -1; this.cue = null;
        this.armed = null; this.clearBall(); this.buffered = null; inp.queue.length = 0;
        return;
      case 'serveWait': {
        this.cue = null; this.clearBall();
        if (m.server !== me) { inp.queue.length = 0; return; }
        const cmd = inp.queue.shift();
        if (cmd) {
          inp.queue.length = 0;
          const lane = cmd.kind === 'stroke' ? undefined : cmd.lane, aimed = cmd.kind !== 'stroke' && !!cmd.aimed;
          // with the mouse the pointer also decides how long the serve is
          const depth = Math.abs(inp.aim.z), length = aimed ? (depth < 0.68 ? 'short' : depth < 1.06 ? 'half' : 'long') : inp.serveLength;
          m.toss({ spin: inp.serveSpin, length, target: aimed ? { x: inp.aim.x, z: m.other(me).side * depth } : this.serveTarget(m, me, lane), style: inp.serveStyle, steady: this.guided ? HELP[inp.assists.mode as 'easy' | 'normal'].noise * 1.5 : 1 });
        }
        return;
      }
      case 'toss': {
        if (m.server !== me) return;
        if (inp.assists.timing || this.guided) {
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

    const incoming = m.lastHitter !== null && m.lastHitter !== me.idx;
    if (this.guided) this.guidedRally(m, me, mx, mz, incoming, _dt); else this.proRally(m, me, incoming);
  }

  // ------------------------------------------------------------------ guided play (easy / normal)

  private clearBall() { this.shot = null; this.spot = null; this.near = null; this.spotAt = -1; this.run = 0; }

  private intentFor(me: Athlete, soft: boolean): StrokeIntent {
    // a sensible coach's choice for every ball: topspin whenever it is on, push or flick over the table
    return { r1: soft ? 0.95 : 0.3, r2: 0.4, aggression: soft ? 0.1 : 0.62, style: me.profile.style === 'chopper' ? 'chopper' : 'allround', pressure: 0, servePhase: false };
  }

  private guidedRally(m: MatchEngine, me: Athlete, mx: number, mz: number, incoming: boolean, dt: number) {
    const inp = this.input, help = HELP[inp.assists.mode as 'easy' | 'normal'];
    // a press during the opponent's swing counts for the ball that is about to come
    const cmd = inp.queue.shift(); inp.queue.length = 0;
    if (cmd && cmd.kind !== 'serve') this.buffered = { cmd: cmd.kind === 'hit' ? cmd : { kind: 'hit', lane: null, stroke: cmd.stroke }, t: m.time };
    // ---- calling the shot: power builds while the key is held, the pointer steers until the release. You may call
    // it early, while your last ball is still on its way: that is how the hardest shots are prepared.
    if (this.buffered) {
      const c = this.buffered.cmd; this.buffered = null;
      const aim = c.aimed ? { x: inp.aim.x, z: inp.aim.z } : null, soft = !!c.soft;
      if (!this.shot) this.shot = { lane: c.lane, soft, stroke: c.stroke, at: m.time, power: c.power ?? POWER.tap, held: inp.holding, aim, dx: this.rng.range(-1, 1), dz: this.rng.range(-1, 1) };
      else { this.shot.lane = c.lane; this.shot.soft = soft; this.shot.aim = aim; this.shot.held = inp.holding; if (c.stroke) this.shot.stroke = c.stroke; } // changed your mind before the swing
      this.spotAt = -1;
    }
    if (this.shot?.held) {
      if (inp.holding) this.shot.power = Math.min(1, this.shot.power + (1 - POWER.tap) * dt / (POWER.fill * inp.tempo));
      if (this.shot.aim) this.shot.aim = { x: inp.aim.x, z: inp.aim.z };
      if (!inp.holding) this.shot.held = false;
    }
    if (!incoming) {
      const early = this.shot && (this.shot.held || m.time - this.shot.at < 1.2) ? this.shot : null;
      this.clearBall(); this.shot = early; this.cue = null; me.intent = null;
      const r = me.readyPos(lastOwnStroke(m, me.idx)), dx = clamp(r.x, -1.4, 1.4) - me.pos.x, dz = r.z - me.pos.z;
      me.guideSpot = inp.assists.guide ? { x: me.pos.x + dx, z: r.z, wing: null } : null;
      const swinging = !!me.swing && !me.swing.contactDone;
      if (swinging) me.moveTarget = this.into;                      // finish the step of your own swing, then stand
      else {
        // a direction key toward the middle runs you back to the ready position and stops you there
        if (mx) this.home = Math.sign(dx) === Math.sign(mx) || Math.abs(dx) < 0.1; else if (mz) this.home = Math.sign(dz) === Math.sign(mz);
        me.moveTarget = null;
        if (this.home) { me.move.x = 0; me.move.z = 0; me.moveTarget = { x: me.pos.x + dx, z: r.z }; me.sprint = true; if (Math.hypot(dx, dz) < 0.05) this.home = false; }
        // show the way back
        const sx = dx * me.side, sz = -dz * me.side;
        if (!this.shot && Math.hypot(dx, dz) > 0.4) { this.cueHome = true; this.cue = Math.abs(sx) > 0.25 ? (sx > 0 ? 'right' : 'left') : sz > 0 ? 'in' : 'back'; }
      }
      return;
    }

    this.cueHome = false; this.home = false;
    const top = me.read ? me.read.actualTop : 0;
    if (!me.swing && (m.time - this.spotAt > 0.045 || this.spotAt < 0)) {
      this.spotAt = m.time;
      const sh = this.shot, it = this.intentFor(me, sh?.soft ?? false);
      const style = me.profile.style === 'chopper' ? 'chopper' : 'allround';
      // the stroke follows from the ball, the target and the power called for
      const pr = this.practise, choose = sh?.stroke ?? pr?.stroke ?? (sh && !sh.soft ? (b: { p: V3; v: V3 }, w: Wing) => aimedStroke(b, top, sh.power, sh.aim, w, style) : undefined);
      this.spot = planReturn(m, me, m.time, it, top, choose, { fullLead: true, wing: pr?.wing });
      this.near = planReturn(m, me, m.time, it, top, choose, { maxMove: help.step, fullLead: true, wing: pr?.wing });
    }
    const spot = this.spot, near = this.near, reachable = !!near && near.quality > 0.3;
    me.guideSpot = inp.assists.guide && spot ? { ...spot.body, wing: spot.wing } : null;

    // the step into the ball is finished during the swing
    if (me.swing) { if (!me.swing.contactDone && this.into) { me.move.x = 0; me.move.z = 0; me.moveTarget = this.into; } this.cue = null; return; }

    // ---- movement: a direction key means "go for the ball on that side"
    me.moveTarget = null;
    if (mx) this.run = Math.sign(mx);
    else if (mz) this.run = 0;
    if (spot) {
      const dx = spot.body.x - me.pos.x, dz = spot.body.z - me.pos.z;
      const right = this.run !== 0 && (Math.sign(dx) === this.run || Math.abs(dx) < 0.12);
      const depth = !mx && mz !== 0 && Math.sign(dz) === Math.sign(mz);
      if (right || depth) { me.move.x = 0; me.move.z = 0; me.moveTarget = { ...spot.body }; me.sprint = inp.sprint || inp.assists.mode === 'easy'; }
      else if (mx) { me.move.x *= 0.6; me.move.z *= 0.6; } // the other way: your choice, but not at full speed
    }

    // ---- the shot
    let plan: ReturnPlan | null = null;
    if (this.shot) {
      plan = this.run && spot ? spot : near;
      if (plan) {
        // the last step into the ball belongs to the stroke
        if (!me.moveTarget) { me.moveTarget = { ...plan.body }; me.move.x = 0; me.move.z = 0; }
        if (m.time >= plan.swingAt - 1e-6) {
          const sh = this.shot, power = sh.soft ? Math.min(sh.power, 0.35) : sh.power;
          this.swingAt(m, me, plan, power, sh.aim ? { x: sh.aim.x, z: m.other(me).side * Math.abs(sh.aim.z) } : this.laneTarget(m, me, sh.lane, plan.stroke, power, sh.dx, sh.dz));
          return;
        }
      }
    }

    // the body prepares a stroke only once you have called one
    me.intent = plan ? { stroke: plan.stroke, wing: plan.wing, tContact: plan.tContact, ball: plan.ball, body: plan.body } : null;
    this.liveQuality = near ? near.quality : -1;

    // ---- the prompt
    if (this.shot) this.cue = 'ready';
    else if (reachable || !spot) this.cue = spot || near ? 'hit' : null;
    else {
      const dx = (spot.body.x - me.pos.x) * me.side, dz = (me.pos.z - spot.body.z) * me.side;
      this.cue = Math.abs(dx) > 0.12 ? (dx > 0 ? 'right' : 'left') : dz > 0 ? 'in' : 'back';
    }
  }

  private swingAt(m: MatchEngine, me: Athlete, plan: ReturnPlan, power: number, target: { x: number; z: number }) {
    const base = HELP[this.input.assists.mode as 'easy' | 'normal'].noise;
    this.swingNoise = base * (1 + 4 * clamp((power - POWER.risk) / (1 - POWER.risk), 0, 1));
    this.lastPower = power;
    if (m.startSwing(me, plan.stroke, power, target, 0, plan.wing)) { this.shot = null; this.run = 0; me.intent = null; this.into = { ...plan.body }; me.moveTarget = this.into; }
  }

  /** Target inside a side of the table (keys); null = the side the opponent has left open. More power lands deeper,
   *  and an overhit ball flies past the end line. */
  laneTarget(m: MatchEngine, me: Athlete, lane: Lane | null, stroke: StrokeType, power = 0.5, dx = 0, dz = 0): { x: number; z: number } {
    const opp = m.other(me);
    const l = lane ?? (Math.abs(opp.pos.x) < 0.18 ? (m.curShots.length % 2 ? -1 : 1) : opp.pos.x * me.side > 0 ? -1 : 1);
    const over = clamp((power - POWER.risk) / (1 - POWER.risk), 0, 1);
    const depth = (stroke === 'push' || stroke === 'flick' ? 0.92 : 0.94) + 0.2 * power + dz * 0.12 + over * 0.3;
    return { x: (l * 0.46 + dx * (l ? 0.16 : 0.12)) * me.side, z: opp.side * depth };
  }
  /** Side of the table under the mouse pointer. */
  laneFromAim(): Lane { const x = this.input.aim.x; return x < -0.25 ? -1 : x > 0.25 ? 1 : 0; }

  // ------------------------------------------------------------------ pro play (full manual control)

  private proRally(m: MatchEngine, me: Athlete, incoming: boolean) {
    const inp = this.input;
    this.cue = null;
    // The player is never moved automatically. The optional footwork guide only *shows* where to go:
    // the best hitting position for the incoming ball, or the recovery position after your own shot.
    me.moveTarget = null;
    if (incoming) {
      const key = m.curShots.length * 10 + m.bouncesSinceHit;
      if (key !== this.planKey) {
        this.planKey = key;
        const plan = planReturn(m, me, m.time + 0.05, { r1: 0.9, r2: 0.5, aggression: 0.5, style: me.profile.style, pressure: 0, servePhase: false },
          me.read ? me.read.top : 0, this.armed?.stroke);
        me.guideSpot = plan && inp.assists.guide ? { ...plan.body, wing: plan.wing } : null;
        // the body turns toward the ball it expects; the swing itself is yours
        me.intent = plan && this.armed ? { stroke: plan.stroke, wing: plan.wing, tContact: plan.tContact, ball: plan.ball, body: plan.body } : null;
      }
    } else if (m.lastHitter === me.idx) {
      const r = me.readyPos(lastOwnStroke(m, me.idx));
      me.guideSpot = inp.assists.guide ? { x: clamp(r.x + m.ball.p.x * 0.25, -1.4, 1.4), z: r.z, wing: null } : null;
      this.planKey = -1; me.intent = null;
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
    // exactly where the pointer is, on the table or off it
    return { x: this.input.aim.x, z: m.other(me).side * Math.abs(this.input.aim.z) };
  }

  serveTarget(m: MatchEngine, me: Athlete, lane?: Lane | null): { x: number; z: number } {
    const opp = m.other(me);
    const a = this.input.aim;
    const len = this.input.serveLength;
    if (this.guided) {
      const depth = len === 'short' ? 0.45 : len === 'half' ? 0.95 : 1.15;
      return { x: (lane ?? 0) * (len === 'short' ? 0.4 : 0.48) * me.side, z: opp.side * depth };
    }
    // the serve length setting governs depth; the aim mostly sets direction
    const depth = len === 'short' ? clamp(Math.abs(a.z), 0.3, 0.55) : len === 'half' ? clamp(Math.abs(a.z), 0.85, 1.05) : clamp(Math.abs(a.z), 1.1, 1.25);
    return { x: clamp(a.x, -TABLE.halfW + 0.06, TABLE.halfW - 0.06), z: opp.side * depth };
  }

  onEvent(_m: MatchEngine, me: Athlete, e: MatchEvent) {
    if (e.type === 'hit' && e.who === me.idx && e.shot.stroke !== 'serve') {
      const ph = e.shot.phase;
      this.lastShotFeedback = { timing: ph === 'rising' ? 'Early (rising)' : ph === 'peak' ? 'Top of bounce' : 'Late (falling)', quality: e.shot.quality, stroke: e.shot.stroke, wing: e.shot.wing };
    }
    if (e.type === 'net' || (e.type === 'bounce' && e.edge)) { this.planKey = -1; this.spotAt = -1; }
  }
}

export { chooseStroke };
