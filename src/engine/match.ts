// The match engine: fixed-step simulation of two athletes, the ball, and the umpire.
// Rendering and input live elsewhere; this file is fully headless and deterministic per seed.

import { BallState, BALL, PHYS, TABLE, SURFACE_Y, Path, predict, stepBall, spinComponents, cloneBall } from './physics';
import { Rng, V3, clamp, copy } from './math';
import { Score, MatchFormat, PlayerIdx } from './rules';
import { AthleteProfile, ServeChoice, ServeLength, ServeStyle, Side, STYLE_INFO, StrokeType, Wing } from './types';
import { STROKES, executeServe, executeShot, HitterInfo, phaseOf, Phase, isShortBall } from './stroke';

export type PointReason = 'ace' | 'unreturned' | 'whiff' | 'net' | 'long' | 'wide' | 'ownSide' | 'serveFault' | 'tossFault';

export interface ShotRecord {
  who: PlayerIdx; n: number; stroke: StrokeType; wing: Wing; power: number;
  speed: number; top: number; side: number; quality: number; phase: Phase;
  contact: V3; inTop: number; inSide: number; perceivedTop: number;
  land?: { x: number; z: number }; result: 'pending' | 'in' | 'net' | 'out' | 'ownSide';
  serve?: { spin: ServeChoice['spin']; length: ServeLength; short: boolean };
  difficulty: number; // 0..1 how hard the incoming ball was
  spinErr?: number;   // rad of trajectory error caused by misreading spin
  sigma?: number;     // execution scatter (m)
  ideal?: boolean;    // the intended shot was physically achievable
}

export interface PointRecord {
  idx: number; game: number; server: PlayerIdx; winner: PlayerIdx; reason: PointReason;
  shots: ShotRecord[]; scoreBefore: [number, number]; gamesBefore: [number, number];
  pressure: number; winProbAfter?: number; duration: number;
  /** who made the last error, if the point ended on an error */
  errorBy?: PlayerIdx; unforced?: boolean;
  /** what the ball physically did to end the rally (Law 2.10) */
  how: PointEnd;
}

export type PointEnd = 'secondBounce' | 'floor' | 'net' | 'long' | 'wide' | 'ownCourt' | 'side' | 'serveOwnMissed' | 'serveTwice' | 'serveOut' | 'toss';

export type MatchEvent =
  | { type: 'serveReady'; who: PlayerIdx }
  | { type: 'toss'; who: PlayerIdx }
  | { type: 'hit'; who: PlayerIdx; shot: ShotRecord }
  | { type: 'swing'; who: PlayerIdx; stroke: StrokeType; wing: Wing }
  | { type: 'bounce'; side: Side; x: number; z: number; edge: boolean; speed: number }
  | { type: 'net'; cord: boolean; over: boolean }
  | { type: 'floor'; speed: number }
  | { type: 'after'; surface: 'table' | 'floor'; speed: number } // the dead ball still bouncing after the point (sound only)
  | { type: 'side' }                      // the ball hit the side of the table top, which is not the playing surface (Law 2.01.02)
  | { type: 'whiff'; who: PlayerIdx }
  | { type: 'let' }
  | { type: 'point'; rec: PointRecord }
  | { type: 'game'; winner: PlayerIdx; games: [number, number]; history: [number, number][] }
  | { type: 'match'; winner: PlayerIdx }
  | { type: 'celebrate'; who: PlayerIdx }
  | { type: 'changeEnds' };

export interface Swing {
  stroke: StrokeType; wing: Wing; power: number;
  t0: number; tContact: number; tEnd: number;
  contactDone: boolean; hit: boolean;
  aimPoint: V3 | null;        // predicted ball position at contact (animation)
  target: { x: number; z: number };
  manualOpen: number;
}

/** A stroke being prepared: what, when and where the ball will be met, and where the body will stand. */
export interface StrokePlan { stroke: StrokeType; wing: Wing; tContact: number; ball: V3; body: { x: number; z: number } | null }

/** What a player believes about the spin of the incoming ball *at contact* (after its bounce).
 *  errTop/errSide are the reading errors; zero = the player assumes no spin at all (Pro mode). */
export interface SpinRead { errTop: number; errSide: number; sigma: number; zero: boolean; top: number; side: number; actualTop: number; actualSide: number }

/** Movement + swing state of one player on court. */
export class Athlete {
  pos = { x: 0, z: 0 };
  vel = { x: 0, z: 0 };
  /** desired movement: direction in world x/z, magnitude 0..1 (controllers set this) */
  move = { x: 0, z: 0 };
  moveTarget: { x: number; z: number } | null = null;
  /** render-only hint for the footwork guide: where this player should stand for the next ball */
  guideSpot: { x: number; z: number; wing: Wing | null } | null = null;
  /** help for a human player (Easy / Normal controls): extra reach, a floor under contact quality, steadier shots */
  help: { reach: number; floor: number; noise: number; speed: number } | null = null;
  /** render-only: no split steps or bouncing on the toes (human players move only when told to) */
  still = false;
  /** when this player last celebrated a point (engine time) and which point it was */
  cheerT = -99; cheered = -1;
  /** render-only: the stroke this player is preparing for the incoming ball (set by the controllers) */
  intent: StrokePlan | null = null;
  sprint = false;
  stamina = 1;
  swing: Swing | null = null;
  lastSwing: Swing | null = null;
  cooldownUntil = 0;
  read: SpinRead | null = null; // perception of the ball currently coming at me
  serveChoice: ServeChoice | null = null;
  holdingBall = false;
  /** serve technique for this player's next serve (controllers set it before the point) */
  serveStyle: ServeStyle = 'pendulum';

  constructor(public idx: PlayerIdx, public profile: AthleteProfile, public side: Side) {}

  get hand() { return this.profile.hand; }
  /** world-x sign of the forehand side */
  get fhX(): number { return this.profile.hand * this.side; }
  get hitter(): HitterInfo {
    const p = this.profile;
    return { attrs: p.attrs, fh: p.fh, bh: p.bh, blade: p.blade, hand: p.hand, side: this.side };
  }
  maxSpeed(): number {
    const f = this.profile.attrs.footwork / 100;
    return Math.min(4.3, (2.2 + 1.7 * f) * (this.sprint ? 1.18 : 1) * (this.help?.speed ?? 1) * (0.78 + 0.22 * this.stamina)); // nobody side-steps faster than about 4.3 m/s
  }
  accel(): number { return Math.min(18, (8 + 10 * (this.profile.attrs.footwork / 100)) * (this.help?.speed ?? 1)); } // shoes only grip so much
  /**
   * Ready position. Everyone serves and receives close to the table; in the rally each style drifts to
   * its natural distance. Defenders only retreat fully after a defensive stroke (chop / lob).
   */
  readyPos(afterOwn?: StrokeType): { x: number; z: number } {
    const styleD = STYLE_INFO[this.profile.style].distance;
    let d: number;
    if (!afterOwn) d = Math.min(styleD, 0.7);                       // serve / receive
    else if (afterOwn === 'serve') d = Math.min(styleD, 0.9);
    else if (styleD > 1.3) d = afterOwn === 'chop' || afterOwn === 'lob' ? styleD : 1.3;
    else d = styleD;
    return { x: -this.fhX * 0.12, z: this.side * (TABLE.halfL + d) };
  }
  /** local coords of a world point: u = toward forehand side, f = toward the net, y = height */
  toLocal(p: V3): { u: number; f: number; y: number } {
    const lat = (p.x - this.pos.x) * this.side;
    return { u: lat * this.hand, f: (this.pos.z - p.z) * this.side, y: p.y };
  }
  /** world position of the body for a desired local contact point */
  bodyFor(ball: V3, wing: Wing, stroke: StrokeType): { x: number; z: number } {
    const ideal = idealContact(wing, stroke);
    // invert toLocal: lat = u*hand; x = ball.x - lat*side ; z = ball.z + f*side
    return { x: ball.x - ideal.u * this.hand * this.side, z: ball.z + ideal.f * this.side };
  }
}

/** Ideal contact point relative to the body (u: forehand-side lateral, f: forward, y: height). */
export function idealContact(wing: Wing, stroke: StrokeType): { u: number; f: number; y: number } {
  const u = wing === 'fh' ? 0.52 : -0.1;
  let f = wing === 'fh' ? 0.28 : 0.38;
  let y = 1.0;
  switch (stroke) {
    case 'loop': y = 0.98; f -= 0.04; break;
    case 'drive': y = 1.02; break;
    case 'smash': y = 1.3; break;
    case 'flick': y = 0.92; f += 0.3; break;
    case 'push': y = 0.9; f += 0.3; break;
    case 'block': y = 1.0; f += 0.08; break;
    case 'chop': y = 0.82; f -= 0.05; break;
    case 'lob': y = 0.9; break;
    case 'serve': y = SURFACE_Y + 0.15; f = 0.25; break;
  }
  return { u, f, y };
}

/** Contact quality 0..1 for a ball at local coords, or -1 if out of reach. */
export function contactQuality(loc: { u: number; f: number; y: number }, wing: Wing, stroke: StrokeType, reachBonus = 0): number {
  const id = idealContact(wing, stroke);
  // the chop is played stretched out to the side from a wide, low stance: more lateral reach
  const wide = stroke === 'chop' ? 0.18 : 0;
  const uMin = wing === 'fh' ? -0.15 : -0.85 - reachBonus - wide;
  const uMax = wing === 'fh' ? 1.08 + reachBonus + wide : 0.3;
  const yMin = stroke === 'chop' || stroke === 'lob' ? 0.22 : 0.5;
  if (loc.u < uMin || loc.u > uMax || loc.f < -0.3 || loc.f > 1.0 + reachBonus * 0.5 || loc.y < yMin || loc.y > 1.95) return -1;
  const d2 = ((loc.u - id.u) / 0.42) ** 2 + ((loc.f - id.f) / 0.45) ** 2 + ((loc.y - id.y) / 0.5) ** 2;
  return Math.exp(-0.9 * d2);
}

export interface Controller {
  /** called every fixed step before physics */
  update(m: MatchEngine, me: Athlete, dt: number): void;
  /** match events (for planning) */
  onEvent?(m: MatchEngine, me: Athlete, e: MatchEvent): void;
}

/** Length of the fist-pump celebration, s. */
export const CHEER_TIME = 2;

export type MatchPhase = 'prePoint' | 'serveWait' | 'toss' | 'rally' | 'pointOver' | 'matchOver';

export interface MatchOptions {
  format: MatchFormat;
  seed: number;
  firstServer?: PlayerIdx;
  /** serve-only drills etc. may disable scoring */
  practice?: boolean;
}

export const SERVE_CONTACT_H: Record<ServeLength, number> = { short: 0.2, half: 0.14, long: 0.09 };

export class MatchEngine {
  time = 0;
  rng: Rng;
  ball: BallState = { p: { x: 0, y: 1.2, z: 1.6 }, v: { x: 0, y: 0, z: 0 }, w: { x: 0, y: 0, z: 0 } };
  ballVisible = true;
  athletes: [Athlete, Athlete];
  controllers: [Controller, Controller];
  score: Score;
  phase: MatchPhase = 'prePoint';
  phaseT = 0;
  listeners: ((e: MatchEvent) => void)[] = [];
  points: PointRecord[] = [];
  path: Path | null = null;
  pathT0 = 0;
  private acc = 0;

  // --- rally / umpire state ---
  lastHitter: PlayerIdx | null = null;
  isServeFlight = false;
  serveOwnBounce = false;
  serveNetTouch = false;
  bouncesSinceHit = 0;            // table bounces since the last hit
  bouncedOn: Side | null = null;  // side of the first bounce after the last hit
  curShots: ShotRecord[] = [];
  pointStart = 0;
  deadReason: PointReason | null = null;
  crossedLowAt: { x: number; z: number } | null = null; // where the ball dropped below table level
  netStopped = false;
  private lastContactT = 0;               // last time the ball touched anything
  pendingAward: { winner: PlayerIdx; reason: PointReason; errorBy?: PlayerIdx } | null = null;
  readonly opts: MatchOptions;

  constructor(pA: AthleteProfile, pB: AthleteProfile, cA: Controller, cB: Controller, opts: MatchOptions) {
    this.opts = opts;
    this.rng = new Rng(opts.seed);
    this.athletes = [new Athlete(0, pA, 1), new Athlete(1, pB, -1)];
    this.controllers = [cA, cB];
    this.score = new Score(opts.format, opts.firstServer ?? (this.rng.chance(0.5) ? 0 : 1));
    for (const a of this.athletes) { const r = a.readyPos(); a.pos.x = r.x; a.pos.z = r.z; }
    this.enterPrePoint();
  }

  on(fn: (e: MatchEvent) => void) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter(f => f !== fn); }; }
  emit(e: MatchEvent) {
    for (const a of this.athletes) this.controllers[a.idx].onEvent?.(this, a, e);
    for (const l of this.listeners) l(e);
  }

  get server(): Athlete { return this.athletes[this.score.server]; }
  get receiver(): Athlete { return this.athletes[this.score.receiver]; }
  other(a: Athlete): Athlete { return this.athletes[1 - a.idx]; }

  /** Advance by dt seconds of game time (already tempo-scaled). */
  update(dt: number) {
    this.acc += Math.min(dt, 0.25);
    while (this.acc >= PHYS.dt) {
      this.acc -= PHYS.dt;
      this.fixedStep(PHYS.dt);
    }
  }

  /** Path sample of the ball at absolute time t (null if beyond prediction). */
  ballAt(t: number): { p: V3; v: V3; w: V3 } | null {
    if (!this.path) return null;
    const i = Math.round((t - this.pathT0) / PHYS.dt);
    if (i < 0) return this.path.samples[0];
    if (i >= this.path.samples.length) return null;
    return this.path.samples[i];
  }

  refreshPath() {
    this.path = predict(this.ball, 2.4, 3);
    this.pathT0 = this.time;
  }

  // ------------------------------------------------------------------ phases

  private setPhase(p: MatchPhase) { this.phase = p; this.phaseT = 0; }

  private enterPrePoint() {
    this.setPhase('prePoint');
    this.ballVisible = false;
    this.lastHitter = null;
    this.curShots = [];
    this.pendingAward = null;
    for (const a of this.athletes) { a.swing = null; a.read = null; a.serveChoice = null; a.holdingBall = false; a.moveTarget = null; a.guideSpot = null; a.intent = null; }
  }

  private positionForServe() {
    const s = this.server, r = this.receiver;
    // where a server stands depends on the technique: pendulum serves from the backhand corner,
    // the backhand serve from the middle, reverse / tomahawk in between
    const sx = { pendulum: 0.55, reverse: 0.44, backhand: 0.05, tomahawk: 0.36 }[s.serveStyle];
    s.pos.x = clamp(-s.fhX * sx, -1, 1); s.pos.z = s.side * (TABLE.halfL + 0.36);
    r.pos.x = -r.fhX * 0.22; r.pos.z = r.side * (TABLE.halfL + 0.5 + 0.25 * (r.profile.style === 'chopper' ? 1 : 0));
    s.vel.x = s.vel.z = r.vel.x = r.vel.z = 0;
    s.holdingBall = true;
    this.ballVisible = true;
    this.placeBallInHand();
  }

  placeBallInHand() {
    const s = this.server;
    // ball on the open, flat free hand in front of the chest, behind the end line and above table height
    // (ITTF 2.06). Forehand serves are played side-on, chest toward the forehand sideline, so "in front of
    // the chest" is toward the forehand side of where the server stands.
    const off = { pendulum: 0.22, reverse: 0.2, backhand: 0.12, tomahawk: 0.11 }[s.serveStyle];
    this.ball.p = { x: s.pos.x + s.fhX * off, y: TABLE.H + 0.06, z: s.side * (TABLE.halfL + 0.14) };
    this.ball.v = { x: 0, y: 0, z: 0 }; this.ball.w = { x: 0, y: 0, z: 0 };
  }

  /** Called by the server's controller once it has chosen a serve. */
  toss(choice: ServeChoice) {
    if (this.phase !== 'serveWait') return;
    const s = this.server;
    s.serveChoice = { ...choice, style: choice.style ?? s.serveStyle };
    s.serveStyle = s.serveChoice.style!;
    s.holdingBall = false;
    this.placeBallInHand();
    this.ball.v = { x: 0, y: 2.45, z: 0 }; // ~30 cm toss (ITTF minimum 16 cm)
    this.setPhase('toss');
    this.emit({ type: 'toss', who: s.idx });
  }

  /** Server strikes the tossed ball now (human timing or AI). */
  strikeServe() {
    if (this.phase !== 'toss') return;
    const s = this.server;
    if (s.swing) return;
    // The swing plays a short animation, contact happens after `lead` seconds.
    const lead = STROKES.serve.lead;
    s.swing = {
      stroke: 'serve', wing: 'fh', power: 0.5, t0: this.time, tContact: this.time + lead, tEnd: this.time + lead + 0.3,
      contactDone: false, hit: false, aimPoint: null, target: s.serveChoice!.target, manualOpen: 0,
    };
    this.emit({ type: 'swing', who: s.idx, stroke: 'serve', wing: 'fh' });
  }

  /** Ideal moment to start the serve swing so contact happens at the ideal height. */
  idealServeStrikeTime(): number | null {
    if (this.phase !== 'toss' || !this.server.serveChoice) return null;
    const hIdeal = SURFACE_Y + SERVE_CONTACT_H[this.server.serveChoice.length];
    // ball under gravity only (drag negligible here): find time when falling through hIdeal
    const b = cloneBall(this.ball);
    for (let i = 0; i < 240; i++) {
      stepBall(b, PHYS.dt);
      if (b.v.y < 0 && b.p.y <= hIdeal) return this.time + i * PHYS.dt - STROKES.serve.lead;
    }
    return null;
  }

  // ------------------------------------------------------------------ swing API

  /** Start a rally stroke now. Wing is chosen from the predicted contact position. */
  startSwing(a: Athlete, stroke: StrokeType, power: number, target: { x: number; z: number }, manualOpen = 0, wing?: Wing): boolean {
    if (this.phase !== 'rally' || a.swing || this.time < a.cooldownUntil) return false;
    const def = STROKES[stroke];
    const tContact = this.time + def.lead;
    const pred = this.ballAt(tContact);
    let w: Wing = wing ?? 'fh';
    if (!wing && pred) {
      const loc = a.toLocal(pred.p);
      w = loc.u > -0.08 ? 'fh' : 'bh';
    }
    a.swing = { stroke, wing: w, power: clamp(power, 0, 1), t0: this.time, tContact, tEnd: tContact + 0.32, contactDone: false, hit: false,
      aimPoint: pred ? copy(pred.p) : null, target, manualOpen };
    this.emit({ type: 'swing', who: a.idx, stroke, wing: w });
    return true;
  }

  /** Can athlete `a` legally hit the ball right now? */
  mayHit(a: Athlete): boolean {
    if (this.phase !== 'rally' || this.lastHitter === null || this.lastHitter === a.idx) return false;
    return this.bouncedOn === a.side && this.bouncesSinceHit === 1;
  }

  // ------------------------------------------------------------------ main loop

  private fixedStep(dt: number) {
    this.time += dt;
    this.phaseT += dt;

    for (const a of this.athletes) this.controllers[a.idx].update(this, a, dt);
    for (const a of this.athletes) this.moveAthlete(a, dt);

    switch (this.phase) {
      case 'prePoint':
        if (this.phaseT > 0.55 && this.time > this.holdUntil) {
          this.positionForServe();
          this.setPhase('serveWait');
          this.emit({ type: 'serveReady', who: this.score.server });
        }
        break;
      case 'serveWait':
        this.placeBallInHand();
        break;
      case 'toss': {
        stepBall(this.ball, dt);
        this.processSwing(this.server);
        if (this.phase === 'toss' && this.ball.v.y < 0 && this.ball.p.y < TABLE.H + 0.01) {
          // missed the toss (or struck too late, below table level): fault
          this.decide(this.score.receiver, 'tossFault', 'toss', this.score.server);
          this.setPhase('pointOver');
        }
        break;
      }
      case 'rally': {
        const prevY = this.ball.p.y;
        const ev = stepBall(this.ball, dt, { rng: this.rng });
        if (!ev && prevY >= SURFACE_Y && this.ball.p.y < SURFACE_Y && !this.crossedLowAt) this.crossedLowAt = { x: this.ball.p.x, z: this.ball.p.z };
        if (ev) this.referee(ev);
        if (this.phase === 'rally') for (const a of this.athletes) this.processSwing(a);
        // A rally lasts as long as the ball is in play. Only if the simulation itself hung (no contact of any
        // kind for ten seconds, which gravity rules out) is the rally replayed; a point is never invented.
        if (this.phase === 'rally' && this.time - this.lastContactT > 10) this.callLet();
        break;
      }
      case 'pointOver': {
        const ev = stepBall(this.ball, dt);
        if (ev && (ev.kind === 'table' || ev.kind === 'floor')) { const sp = ev.kind === 'table' ? Math.abs(ev.vIn.y) : Math.abs(this.ball.v.y); if (sp > 0.35) this.emit({ type: 'after', surface: ev.kind, speed: sp }); }
        for (const a of this.athletes) if (a.swing && this.time > a.swing.tEnd) { a.lastSwing = a.swing; a.swing = null; }
        if (this.cheerNext >= 0 && this.phaseT > 0.4) { this.celebrate(this.cheerNext as PlayerIdx); this.cheerNext = -1; }
        if (this.phaseT > 1.5 && this.time > this.holdUntil) this.finishPoint();
        break;
      }
      case 'matchOver':
        stepBall(this.ball, dt);
        break;
    }
    for (const a of this.athletes) {
      if (a.swing && this.time > a.swing.tEnd) { a.lastSwing = a.swing; a.swing = null; }
      // stamina: slow recovery, faster between points
      const rec = this.phase === 'rally' ? 0.004 : 0.03;
      a.stamina = clamp(a.stamina + rec * dt * (0.5 + a.profile.attrs.stamina / 100), 0, 1);
    }
  }

  private moveAthlete(a: Athlete, dt: number) {
    let dx = a.move.x, dz = a.move.z;
    if (a.moveTarget) {
      const ex = a.moveTarget.x - a.pos.x, ez = a.moveTarget.z - a.pos.z;
      const d = Math.hypot(ex, ez);
      if (d < 0.02) { dx = 0; dz = 0; }
      else {
        // arrive smoothly: desired speed proportional to remaining distance
        const vmax = a.maxSpeed();
        const want = Math.min(vmax, Math.sqrt(2 * a.accel() * d) * 0.9);
        dx = (ex / d) * (want / vmax); dz = (ez / d) * (want / vmax);
      }
    }
    const mag = Math.hypot(dx, dz);
    if (mag > 1) { dx /= mag; dz /= mag; }
    const vmax = a.maxSpeed();
    const tvx = dx * vmax, tvz = dz * vmax;
    const acc = a.accel() * dt;
    const ex = tvx - a.vel.x, ez = tvz - a.vel.z;
    const el = Math.hypot(ex, ez);
    if (el <= acc) { a.vel.x = tvx; a.vel.z = tvz; } else { a.vel.x += (ex / el) * acc; a.vel.z += (ez / el) * acc; }
    a.pos.x += a.vel.x * dt; a.pos.z += a.vel.z * dt;
    // court limits: behind the end line (players lean over the table with their arm, not their body)
    const minZ = TABLE.halfL + 0.2;
    const serving = this.phase === 'serveWait' && a === this.server;
    if (a.pos.z * a.side < (serving ? TABLE.halfL + 0.3 : minZ)) { a.pos.z = a.side * (serving ? TABLE.halfL + 0.3 : minZ); a.vel.z = 0; }
    if (a.pos.z * a.side > TABLE.halfL + 5) { a.pos.z = a.side * (TABLE.halfL + 5); a.vel.z = 0; }
    if (Math.abs(a.pos.x) > 2.6) { a.pos.x = Math.sign(a.pos.x) * 2.6; a.vel.x = 0; }
    // stamina drain from running
    const sp = Math.hypot(a.vel.x, a.vel.z);
    a.stamina = clamp(a.stamina - dt * sp * 0.0045 * (a.sprint ? 1.6 : 1) * (1.3 - a.profile.attrs.stamina / 100), 0, 1);
  }

  // ------------------------------------------------------------------ contact

  private processSwing(a: Athlete) {
    const sw = a.swing;
    if (!sw || sw.contactDone || this.time < sw.tContact) return;
    sw.contactDone = true;
    a.intent = null;
    a.cooldownUntil = this.time + STROKES[sw.stroke].recover;
    a.stamina = clamp(a.stamina - 0.006 - 0.012 * sw.power * (1.3 - a.profile.attrs.stamina / 100), 0, 1);

    if (sw.stroke === 'serve') {
      if (this.phase !== 'toss') return;
      const choice = a.serveChoice!;
      const h = this.ball.p.y - SURFACE_Y;
      if (this.ball.p.y < TABLE.H + 0.005) return; // too late: toss fault will trigger
      const ideal = SERVE_CONTACT_H[choice.length];
      const quality = Math.exp(-(((h - ideal) / 0.09) ** 2));
      const out = executeServe(a.hitter, this.ball.p, choice, quality, this.score.pressure(), this.rng);
      this.ball.v = out.v; this.ball.w = out.w;
      sw.hit = true;
      const short = isShortBall(this.ball, this.other(a).side);
      const rec: ShotRecord = {
        who: a.idx, n: 0, stroke: 'serve', wing: 'fh', power: 0.5, speed: out.speed, top: out.top, side: out.side,
        quality, phase: 'peak', contact: copy(this.ball.p), inTop: 0, inSide: 0, perceivedTop: 0, result: 'pending',
        serve: { spin: choice.spin, length: choice.length, short }, difficulty: 0,
      };
      this.curShots.push(rec);
      this.lastHitter = a.idx; this.lastContactT = this.time;
      this.isServeFlight = true; this.serveOwnBounce = false; this.serveNetTouch = false;
      this.bouncesSinceHit = 0; this.bouncedOn = null; this.crossedLowAt = null; this.netStopped = false;
      this.pointStart = this.time;
      this.setPhase('rally');
      this.refreshPath();
      this.giveRead(this.other(a), out.deception);
      this.emit({ type: 'hit', who: a.idx, shot: rec });
      return;
    }

    if (this.phase !== 'rally') return;
    const loc = a.toLocal(this.ball.p);
    const reachBonus = (a.profile.attrs.footwork - 50) / 500 + (a.help?.reach ?? 0);
    let q = this.mayHit(a) ? contactQuality(loc, sw.wing, sw.stroke, reachBonus) : -1;
    if (a.help && q >= 0) q = Math.max(q, a.help.floor);
    if (q < 0.06) {
      this.emit({ type: 'whiff', who: a.idx });
      return;
    }
    // perception of the incoming ball
    const read = a.read;
    const incoming = cloneBall(this.ball);
    const inc = spinComponents(incoming.w, incoming.v);
    const perceivedTop = !read || read.zero ? 0 : inc.top + read.errTop;
    const perceivedSide = !read || read.zero ? 0 : inc.side + read.errSide;
    const vin = Math.hypot(incoming.v.x, incoming.v.y, incoming.v.z);
    const out = executeShot(a.hitter, incoming, {
      stroke: sw.stroke, wing: sw.wing, power: sw.power, target: sw.target, manualOpen: sw.manualOpen,
      perceivedTop, perceivedSide, quality: q, pressure: this.score.pressure(), fatigue: 1 - a.stamina,
      // long rallies end on errors: every shot beyond the fifth is a little harder to control
      steady: a.help?.noise ?? 1 + 0.13 * Math.max(0, this.curShots.length - 5),
    }, this.rng);
    this.ball.v = out.v; this.ball.w = out.w;
    sw.hit = true;
    const prevShot = this.curShots[this.curShots.length - 1];
    const difficulty = clamp((vin - 5) / 20 + Math.abs(inc.top) / 1200 + (1 - q) * 0.5, 0, 1);
    const rec: ShotRecord = {
      who: a.idx, n: this.curShots.length, stroke: sw.stroke, wing: sw.wing, power: sw.power, speed: out.speed,
      top: out.top, side: out.side, quality: q, phase: out.phase, contact: copy(incoming.p), inTop: inc.top, inSide: inc.side,
      perceivedTop, result: 'pending', difficulty, spinErr: out.spinErr - sw.manualOpen, sigma: out.sigma, ideal: out.idealOk,
    };
    if (prevShot && prevShot.result === 'pending') prevShot.result = 'in';
    this.curShots.push(rec);
    this.lastHitter = a.idx; this.lastContactT = this.time;
    this.isServeFlight = false;
    this.bouncesSinceHit = 0; this.bouncedOn = null; this.crossedLowAt = null; this.netStopped = false;
    const deception = clamp(0.12 + (a.profile.fh.type !== 'inverted' || a.profile.bh.type !== 'inverted' ? 0.25 : 0) + 0.15 * (a.profile.attrs.spin / 100), 0, 1);
    this.refreshPath();
    this.giveRead(this.other(a), deception);
    this.emit({ type: 'hit', who: a.idx, shot: rec });
  }

  /** Spin perception for the receiver of the ball just struck (call after refreshPath). */
  giveRead(r: Athlete, deception: number) {
    // spin the ball will have when it reaches the receiver: first sample after its bounce on their side
    let c = spinComponents(this.ball.w, this.ball.v);
    if (this.path) {
      const ev = this.path.events.find(e => e.ev.kind === 'table' && e.ev.side === r.side);
      const smp = ev ? this.path.samples[Math.min(this.path.samples.length - 1, ev.index + 1)] : null;
      if (smp) c = spinComponents(smp.w, smp.v);
    }
    const skill = r.profile.attrs.receive / 100;
    const k = clamp(0.08 + 1.3 * Math.pow(1 - skill, 1.5) + 0.45 * deception, 0.06, 1.4);
    const sigma = (Math.abs(c.top) * 0.2 + 22) * k;
    const sigmaS = (Math.abs(c.side) * 0.2 + 18) * k;
    const errTop = this.rng.normal() * sigma, errSide = this.rng.normal() * sigmaS;
    r.read = { errTop, errSide, sigma, zero: false, top: c.top + errTop, side: c.side + errSide, actualTop: c.top, actualSide: c.side };
  }

  // ------------------------------------------------------------------ umpire

  private referee(ev: ReturnType<typeof stepBall>) {
    if (!ev) return;
    this.lastContactT = this.time;
    const hitter = this.lastHitter;
    if (hitter === null) return;
    const hSide = this.athletes[hitter].side;
    const opp = (1 - hitter) as PlayerIdx;
    const shot = this.curShots[this.curShots.length - 1];

    switch (ev.kind) {
      case 'net':
        this.emit({ type: 'net', cord: ev.cord, over: ev.over });
        if (this.isServeFlight) this.serveNetTouch = true;
        if (!ev.over) this.netStopped = true;
        this.refreshPath();
        return;
      case 'table': {
        const speed = Math.hypot(ev.vIn.x, ev.vIn.y, ev.vIn.z);
        this.emit({ type: 'bounce', side: ev.side, x: ev.x, z: ev.z, edge: ev.edge, speed });
        if (ev.edge) this.refreshPath();
        if (this.isServeFlight) {
          if (!this.serveOwnBounce) {
            if (ev.side === hSide) { this.serveOwnBounce = true; return; }
            this.decide(opp, 'serveFault', 'serveOwnMissed', hitter); return;     // served straight onto the receiver's side
          }
          if (this.bouncesSinceHit === 0) {
            if (ev.side === hSide) { this.decide(opp, 'serveFault', 'serveTwice', hitter); return; } // bounced twice on own side
            // good serve
            if (this.serveNetTouch) { this.callLet(); return; }
            this.bouncesSinceHit = 1; this.bouncedOn = ev.side;
            if (shot) { shot.land = { x: ev.x, z: ev.z }; shot.result = 'in'; }
            this.refreshPath();
            return;
          }
          // receiver never returned it
          this.decide(hitter, 'ace', 'secondBounce');
          return;
        }
        // rally ball
        if (this.bouncesSinceHit === 0) {
          if (ev.side === hSide) { if (shot) shot.result = this.netStopped ? 'net' : 'ownSide'; this.decide(opp, this.netStopped ? 'net' : 'ownSide', this.netStopped ? 'net' : 'ownCourt', hitter); return; }
          this.bouncesSinceHit = 1; this.bouncedOn = ev.side;
          if (shot) { shot.land = { x: ev.x, z: ev.z }; shot.result = 'in'; }
          this.refreshPath();
          return;
        }
        // second bounce anywhere: the opponent failed to return
        this.decide(hitter, this.wasWhiffed(opp) ? 'whiff' : 'unreturned', 'secondBounce');
        return;
      }
      case 'tableSide':
      case 'floor': {
        if (ev.kind === 'tableSide') this.emit({ type: 'side' });
        if (ev.kind === 'floor') this.emit({ type: 'floor', speed: Math.hypot(this.ball.v.x, this.ball.v.y, this.ball.v.z) });
        const goodPending = this.isServeFlight ? (this.serveOwnBounce && this.bouncesSinceHit === 1) : this.bouncesSinceHit === 1;
        if (goodPending) { this.decide(hitter, this.isServeFlight ? 'ace' : (this.wasWhiffed(opp) ? 'whiff' : 'unreturned'), 'floor'); return; }
        if (this.isServeFlight) { this.decide(opp, 'serveFault', this.netStopped ? 'net' : this.serveOwnBounce ? 'serveOut' : 'serveOwnMissed', hitter); return; }
        let reason: PointReason = 'long';
        if (this.netStopped) reason = 'net';
        else if (this.crossedLowAt) reason = Math.abs(this.crossedLowAt.z) <= TABLE.halfL + 0.02 && this.crossedLowAt.z * hSide < 0 ? 'wide' : 'long';
        else if (ev.kind === 'floor' && Math.abs(ev.z) <= TABLE.halfL) reason = 'wide';
        if (shot) shot.result = reason === 'net' ? 'net' : 'out';
        this.decide(opp, reason, ev.kind === 'tableSide' && reason !== 'net' ? 'side' : (reason as PointEnd), hitter);
        return;
      }
    }
  }

  private wasWhiffed(idx: PlayerIdx): boolean {
    const a = this.athletes[idx];
    const s = a.swing ?? a.lastSwing;
    return !!s && s.contactDone && !s.hit && s.t0 >= this.pointStart;
  }

  private callLet() {
    this.emit({ type: 'let' });
    this.pendingAward = null;
    this.setPhase('pointOver');
    this.letPending = true;
  }
  private letPending = false;

  private decide(winner: PlayerIdx, reason: PointReason, how: PointEnd, errorBy?: PlayerIdx) {
    if (this.pendingAward || this.phase === 'pointOver' || this.phase === 'matchOver') return;
    this.pendingAward = { winner, reason, errorBy };
    const gamesBefore: [number, number] = [this.score.games[0], this.score.games[1]];
    const scoreBefore: [number, number] = [this.score.points[0], this.score.points[1]];
    const pressure = this.score.pressure();
    const server = this.score.server;
    // unforced: the error-maker had an easy ball and a decent contact
    let unforced: boolean | undefined;
    if (errorBy !== undefined) {
      const last = [...this.curShots].reverse().find(s => s.who === errorBy);
      unforced = !!last && last.difficulty < 0.45 && last.quality > 0.45;
      if (reason === 'serveFault' || reason === 'tossFault') unforced = true;
    }
    const rec: PointRecord = {
      idx: this.points.length, game: this.score.gameIndex, server, winner, reason, shots: this.curShots,
      scoreBefore, gamesBefore, pressure, duration: this.time - this.pointStart, errorBy, unforced, how,
    };
    if (!this.opts.practice) {
      const info = this.score.awardPoint(winner);
      this.points.push(rec);
      this.emit({ type: 'point', rec });
      // computer players show it now and then: after a long rally, a big point or a game
      if (!this.athletes[winner].still && (rec.shots.length >= 8 || pressure > 0.6 || info.gameWon) && (rec.idx * 7 + rec.shots.length) % 3 !== 0) this.cheerNext = winner;
      if (info.gameWon) this.emit({ type: 'game', winner, games: [this.score.games[0], this.score.games[1]], history: this.score.history.map(h => [h[0], h[1]] as [number, number]) });
      if (info.changeEnds && !info.matchWon && !info.gameWon) this.emit({ type: 'changeEnds' });
      if (info.matchWon) this.emit({ type: 'match', winner });
    } else {
      this.points.push(rec);
      this.emit({ type: 'point', rec });
    }
    this.setPhase('pointOver');
  }

  private holdUntil = -1; private cheerNext = -1;
  /** Celebrate the point just won (once per point). The next point waits until a person has finished. */
  celebrate(who: PlayerIdx): boolean {
    const a = this.athletes[who], last = this.points[this.points.length - 1];
    if (this.opts.practice || this.letPending || !last || last.winner !== who || a.cheered === last.idx) return false;
    if (this.phase !== 'pointOver' && this.phase !== 'prePoint' && this.phase !== 'matchOver') return false;
    a.cheerT = this.time; a.cheered = last.idx;
    if (a.still) this.holdUntil = this.time + CHEER_TIME + 0.15;
    this.emit({ type: 'celebrate', who });
    return true;
  }

  private finishPoint() {
    this.letPending = false;
    if (this.score.matchOver) { this.setPhase('matchOver'); return; }
    this.enterPrePoint();
  }

  /** For drills: start a rally directly from a feeder ball (no serve rules). */
  feedBall(from: PlayerIdx, b: BallState, deception = 0.2) {
    this.ball = cloneBall(b);
    this.ballVisible = true;
    this.curShots = [];
    this.lastHitter = from; this.lastContactT = this.time;
    this.isServeFlight = false;
    this.bouncesSinceHit = 0; this.bouncedOn = null; this.crossedLowAt = null; this.netStopped = false;
    this.pendingAward = null;
    this.pointStart = this.time;
    for (const a of this.athletes) { a.swing = null; a.holdingBall = false; a.intent = null; }
    this.setPhase('rally');
    const c = spinComponents(b.w, b.v);
    const rec: ShotRecord = { who: from, n: 0, stroke: 'drive', wing: 'fh', power: 0.5, speed: Math.hypot(b.v.x, b.v.y, b.v.z), top: c.top, side: c.side,
      quality: 1, phase: 'peak', contact: copy(b.p), inTop: 0, inSide: 0, perceivedTop: 0, result: 'pending', difficulty: 0 };
    this.curShots.push(rec);
    this.refreshPath();
    this.giveRead(this.athletes[1 - from], deception);
    this.emit({ type: 'hit', who: from, shot: rec });
  }

  /** Skip straight into the serve-wait state (used by drills and tests). */
  forceServeWait() {
    this.positionForServe();
    this.setPhase('serveWait');
    this.emit({ type: 'serveReady', who: this.score.server });
  }

  get isLet(): boolean { return this.letPending; }
}

export { phaseOf };
export const BALL_R = BALL.r;
