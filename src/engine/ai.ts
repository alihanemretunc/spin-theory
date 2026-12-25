// AI opponents. They play through exactly the same engine as the human: they must move,
// time the swing, read the spin (with noise) and live with the same error model.
// Placement and serve choice are learned online with Thompson sampling (a Beta-Bernoulli
// bandit per zone), which is what powers the "Rival Brain".

import { Athlete, Controller, MatchEngine, MatchEvent, contactQuality, ShotRecord } from './match';
import { PHYS, TABLE, SURFACE_Y } from './physics';
import { Rng, V3, clamp } from './math';
import { ServeChoice, ServeLength, ServeSpin, ServeStyle, StrokeType, Wing, StyleId } from './types';
import { STROKES } from './stroke';

// ------------------------------------------------------------------ bandit brain

export const ZONES = ['fhLong', 'midLong', 'bhLong', 'fhShort', 'midShort', 'bhShort'] as const;
export type Zone = typeof ZONES[number];
export const ZONE_LABEL: Record<Zone, string> = {
  fhLong: 'Deep forehand', midLong: 'Deep elbow', bhLong: 'Deep backhand', fhShort: 'Short forehand', midShort: 'Short middle', bhShort: 'Short backhand',
};
export const SERVES: { spin: ServeSpin; length: ServeLength }[] = [
  { spin: 'back', length: 'short' }, { spin: 'noSpin', length: 'short' }, { spin: 'sideBack', length: 'short' },
  { spin: 'sideTop', length: 'short' }, { spin: 'side', length: 'half' }, { spin: 'back', length: 'half' },
  { spin: 'top', length: 'long' }, { spin: 'sideTop', length: 'long' }, { spin: 'back', length: 'long' },
];
export const serveKey = (s: { spin: ServeSpin; length: ServeLength }) => `${s.spin}/${s.length}`;

export interface BrainData {
  zones: Record<string, [number, number]>;   // Beta(alpha, beta): success = opponent struggled
  serves: Record<string, [number, number]>;  // success = server won the point within 3 shots
  matches: number;
}
export const newBrain = (): BrainData => ({ zones: {}, serves: {}, matches: 0 });

export class Brain {
  constructor(public data: BrainData = newBrain()) {}
  private get(map: Record<string, [number, number]>, k: string): [number, number] { return map[k] ?? (map[k] = [1, 1]); }
  sampleZone(z: string, rng: Rng): number { const [a, b] = this.get(this.data.zones, z); return rng.beta(a, b); }
  sampleServe(k: string, rng: Rng): number { const [a, b] = this.get(this.data.serves, k); return rng.beta(a, b); }
  rewardZone(z: string, r: number) { const e = this.get(this.data.zones, z); e[0] += r; e[1] += 1 - r; this.decay(e); }
  rewardServe(k: string, r: number) { const e = this.get(this.data.serves, k); e[0] += r; e[1] += 1 - r; this.decay(e); }
  /** keep the posterior responsive: cap the effective sample size */
  private decay(e: [number, number]) { const n = e[0] + e[1]; if (n > 60) { e[0] *= 60 / n; e[1] *= 60 / n; } }
  mean(map: 'zones' | 'serves', k: string): number { const e = this.data[map][k]; return e ? e[0] / (e[0] + e[1]) : 0.5; }
  count(map: 'zones' | 'serves', k: string): number { const e = this.data[map][k]; return e ? e[0] + e[1] - 2 : 0; }
}

// ------------------------------------------------------------------ helpers shared with the human assist

export interface HitWindow { i0: number; i1: number }

/** Indices into m.path during which athlete `a` may legally strike the ball. */
export function hitWindow(m: MatchEngine, a: Athlete): HitWindow | null {
  const path = m.path;
  if (!path || m.phase !== 'rally' || m.lastHitter === a.idx || m.lastHitter === null) return null;
  const nowI = Math.max(0, Math.round((m.time - m.pathT0) / PHYS.dt));
  let i0 = -1;
  if (m.bouncedOn === a.side && m.bouncesSinceHit === 1) i0 = nowI;
  else if (m.bouncesSinceHit === 0) {
    if (m.isServeFlight && !m.serveOwnBounce) {
      // serve still has to bounce on the server's side first
      let own = false;
      for (const e of path.events) {
        if (e.index < nowI) continue;
        if (e.ev.kind === 'net' && e.ev.over) continue;
        if (e.ev.kind === 'table' && !own && e.ev.side !== a.side) { own = true; continue; }
        if (e.ev.kind === 'table' && own && e.ev.side === a.side) { i0 = e.index; }
        break;
      }
    } else {
      for (const e of path.events) {
        if (e.index < nowI) continue;
        if (e.ev.kind === 'net' && e.ev.over) continue;
        if (e.ev.kind === 'table' && e.ev.side === a.side) i0 = e.index;
        break;
      }
    }
  }
  if (i0 < 0) return null;
  let i1 = path.samples.length - 1;
  for (const e of path.events) {
    if (e.index <= i0) continue;
    if (e.ev.kind === 'net' && e.ev.over) continue;
    i1 = e.index - 1; break;
  }
  return i1 > i0 ? { i0, i1 } : null;
}

/**
 * Distance coverable in time t starting from rest AND arriving balanced (accelerate, then brake), which is
 * how athletes are moved: planning with a pure-acceleration model sends them to spots they cannot reach.
 */
export function reachDist(vmax: number, acc: number, t: number): number {
  if (t <= 0) return 0;
  const tPeak = vmax / acc;
  if (t <= 2 * tPeak) return 0.25 * acc * t * t;
  return vmax * tPeak + vmax * (t - 2 * tPeak);
}

export interface ReturnPlan {
  tContact: number; swingAt: number; body: { x: number; z: number };
  stroke: StrokeType; wing: Wing; power: number; quality: number; ball: V3;
}

export interface StrokeIntent { r1: number; r2: number; aggression: number; style: StyleId; pressure: number; servePhase: boolean }

const AGGRESSION: Record<StyleId, number> = { looper: 0.75, allround: 0.55, hitter: 0.82, penhold: 0.72, chopper: 0.18, blocker: 0.35 };

/** Rule-based stroke choice from the ball state (the AI's "coaching manual"). */
export function chooseStroke(ball: { p: V3; v: V3 }, perceivedTop: number, wing: Wing, it: StrokeIntent): { stroke: StrokeType; power: number } {
  const h = ball.p.y - SURFACE_Y;
  const behind = Math.abs(ball.p.z) - TABLE.halfL;          // >0 behind the end line
  const over = behind < -0.08;
  const agg = clamp(it.aggression - it.pressure * 0.15, 0.05, 0.95);
  const st = it.style;
  if (h > 0.45 && behind < 1.3 && it.r1 < 0.35 + agg * 0.6) return { stroke: 'smash', power: 0.55 + agg * 0.35 };
  if (behind > 1.6) {
    if (st === 'chopper' && h < 1.0) return { stroke: 'chop', power: 0.4 + it.r2 * 0.4 };
    if (h > 0.05) return { stroke: 'loop', power: 0.45 + it.r2 * 0.25 };
    return { stroke: 'lob', power: 0.5 };
  }
  if (over && h < 0.28) {
    if (perceivedTop < -60) {
      if (it.r1 < agg * 0.55) return { stroke: 'flick', power: 0.35 + agg * 0.35 };
      return { stroke: 'push', power: 0.3 + it.r2 * 0.4 };
    }
    if (it.r1 < 0.3 + agg * 0.5) return { stroke: 'flick', power: 0.4 + agg * 0.3 };
    return { stroke: 'push', power: 0.35 };
  }
  // long ball
  if (perceivedTop < -90) {
    if (st === 'chopper') return it.r1 < 0.25 ? { stroke: 'loop', power: 0.45 } : behind > 0.8 ? { stroke: 'chop', power: 0.45 } : { stroke: 'push', power: 0.45 };
    if (st === 'blocker') return it.r1 < 0.5 ? { stroke: 'drive', power: 0.45 } : { stroke: 'push', power: 0.5 };
    if (it.r1 < 0.2 + agg * 0.8) return { stroke: 'loop', power: 0.45 + agg * 0.3 + it.r2 * 0.15 };
    return { stroke: 'push', power: 0.5 };
  }
  switch (st) {
    case 'chopper': return behind > 0.9 ? { stroke: 'chop', power: 0.4 + it.r2 * 0.4 } : { stroke: 'block', power: 0.4 };
    case 'blocker': return it.r1 < 0.75 ? { stroke: 'block', power: 0.35 + it.r2 * 0.4 } : { stroke: 'drive', power: 0.55 };
    case 'hitter': return it.r1 < 0.7 ? { stroke: 'drive', power: 0.55 + it.r2 * 0.35 } : { stroke: 'block', power: 0.6 };
    case 'penhold': return wing === 'fh' ? { stroke: 'loop', power: 0.6 + it.r2 * 0.35 } : (it.r1 < 0.5 ? { stroke: 'drive', power: 0.5 } : { stroke: 'block', power: 0.5 });
    default:
      if (behind > 0.45 || it.r1 < agg * 0.8) return { stroke: 'loop', power: 0.5 + agg * 0.3 + it.r2 * 0.15 };
      return { stroke: 'block', power: 0.5 };
  }
}

/**
 * Plans a return: picks the contact moment and wing with the best achievable contact quality
 * given footwork limits, preferring the stroke's natural timing.
 */
export function planReturn(m: MatchEngine, me: Athlete, reactAt: number, intent: StrokeIntent, perceivedTop: number,
  forceStroke?: StrokeType | ((ball: { p: V3; v: V3 }, wing: Wing) => { stroke: StrokeType; power: number }), opts: { maxMove?: number; fullLead?: boolean; wing?: Wing } = {}): ReturnPlan | null {
  const win = hitWindow(m, me);
  if (!win || !m.path) return null;
  const vmax = me.maxSpeed(), acc = me.accel();
  const reachBonus = (me.profile.attrs.footwork - 50) / 500 + (me.help?.reach ?? 0);
  let best: ReturnPlan | null = null; let bestScore = -1;
  const minZ = TABLE.halfL + 0.2;
  for (let i = win.i0 + 1; i <= win.i1; i += 2) {
    const s = m.path.samples[i];
    if (s.p.y < 0.3 || s.p.y > 1.9) continue;
    const t = m.pathT0 + i * PHYS.dt;
    if (t - m.time < 0.06) continue;
    for (const wing of ['fh', 'bh'] as Wing[]) {
      if (opts.wing && opts.wing !== wing) continue;
      const ch = typeof forceStroke === 'function' ? forceStroke(s, wing) : forceStroke ? { stroke: forceStroke, power: 0.5 } : chooseStroke(s, perceivedTop, wing, intent);
      if (t - m.time < STROKES[ch.stroke].lead * (opts.fullLead ? 1 : 0.6)) continue;
      let body = me.bodyFor(s.p, wing, ch.stroke);
      if (body.z * me.side < minZ) body = { x: body.x, z: me.side * minZ };
      const dx = body.x - me.pos.x, dz = body.z - me.pos.z;
      const d = Math.hypot(dx, dz);
      const can = Math.min(opts.maxMove ?? 9, reachDist(vmax, acc, t - Math.max(m.time, reactAt)) * 0.92);
      if (d > can && d > 1e-6) body = { x: me.pos.x + (dx / d) * can, z: me.pos.z + (dz / d) * can };
      // quality from the achievable body position
      const lat = (s.p.x - body.x) * me.side;
      const loc = { u: lat * me.hand, f: (body.z - s.p.z) * me.side, y: s.p.y };
      // plan with a safety margin inside the reach envelope (12 cm lateral, 6 cm forward): contact timing is
      // noisy, and a plan on the very edge of reach turns into an air shot
      const q = contactQuality(loc, wing, ch.stroke, reachBonus - 0.12);
      if (q < 0) continue;
      // timing preference: attackers like the top of the bounce, choppers like it late
      const vy = s.v.y;
      let pref = 1;
      if (ch.stroke === 'chop' || ch.stroke === 'lob') pref = vy < -0.4 ? 1 : 0.8;
      else if (ch.stroke === 'block' || ch.stroke === 'flick' || ch.stroke === 'push') pref = vy > -0.6 ? 1 : 0.85;
      else pref = Math.abs(vy) < 1.0 ? 1 : 0.9;
      const wingPref = wing === 'fh' && (intent.style === 'penhold' || intent.style === 'looper') ? 1.06 : 1;
      const score = q * pref * wingPref;
      if (score > bestScore) {
        bestScore = score;
        best = { tContact: t, swingAt: t - STROKES[ch.stroke].lead, body, stroke: ch.stroke, wing, power: ch.power, quality: q, ball: s.p };
      }
    }
  }
  return best;
}

/** The stroke this player used last in the current rally (undefined before their first shot). */
export function lastOwnStroke(m: MatchEngine, idx: number): StrokeType | undefined {
  for (let i = m.curShots.length - 1; i >= 0; i--) if (m.curShots[i].who === idx) return m.curShots[i].stroke;
  return undefined;
}

// ------------------------------------------------------------------ AI controller

/** Serve technique for the next point: mostly forehand pendulum (as on the pro tour), with some variety.
 *  Deterministic per point and does not consume the AI's random stream. */
export function pickServeStyle(me: Athlete, pointNo: number): ServeStyle {
  const r = (((pointNo + 1) * 2654435761 + me.idx * 40503 + me.profile.id.length * 977) >>> 0) % 100;
  if (me.profile.style === 'penhold') return r < 55 ? 'pendulum' : r < 85 ? 'reverse' : 'tomahawk';
  return r < 62 ? 'pendulum' : r < 76 ? 'reverse' : r < 89 ? 'backhand' : 'tomahawk';
}

export interface AIOptions {
  brain?: Brain;
  /** 0.6 (easy) .. 1.2 (brutal): scales reaction and timing precision */
  level?: number;
  seed?: number;
  /** how hard this player hits, 1 = full power (Easy / Normal give a person more time on the ball) */
  pace?: number;
  /** 0..1: how gently this player treats a beginner: safer placement and now and then an unforced error */
  gentle?: number;
}

export class AIController implements Controller {
  rng: Rng;
  brain: Brain;
  level: number;
  pace: number;
  gentle: number;
  private plan: ReturnPlan | null = null;
  private planKey = -1;
  private reactAt = 0;
  private serveAt: number | null = null;
  private strikeAt: number | null = null;
  private lastZone: Zone | null = null;
  private lastServe: string | null = null;
  private servedThisPoint = false;
  /** opponent's visible stroke for the ball in flight (read from their body before the ball arrives) */
  private oppSoft = false;
  private replanAt = -1;
  private mind: StrokeIntent | null = null;

  constructor(opts: AIOptions = {}) {
    this.rng = new Rng(opts.seed ?? 77);
    this.brain = opts.brain ?? new Brain();
    this.level = opts.level ?? 1;
    this.pace = opts.pace ?? 1;
    this.gentle = opts.gentle ?? 0;
  }

  private intent(m: MatchEngine, me: Athlete): StrokeIntent {
    return { r1: this.rng.next(), r2: this.rng.next(), aggression: AGGRESSION[me.profile.style], style: me.profile.style, pressure: m.score.pressure(), servePhase: false };
  }

  update(m: MatchEngine, me: Athlete, _dt: number) {
    me.move.x = 0; me.move.z = 0;
    switch (m.phase) {
      case 'prePoint': case 'pointOver': case 'matchOver':
        me.moveTarget = me.readyPos(); this.plan = null; this.serveAt = null; this.strikeAt = null; me.sprint = false;
        me.serveStyle = pickServeStyle(me, m.points.length);
        return;
      case 'serveWait':
        if (m.server === me) {
          me.moveTarget = null;
          if (this.serveAt === null) this.serveAt = m.time + this.rng.range(0.6, 1.3);
          if (m.time >= this.serveAt) { m.toss(this.chooseServe(m, me)); this.servedThisPoint = true; }
        } else me.moveTarget = null;
        return;
      case 'toss':
        if (m.server === me) {
          if (this.strikeAt === null) {
            const ideal = m.idealServeStrikeTime();
            const sig = 0.004 + 0.02 * (1 - me.profile.attrs.serve / 100) / this.level;
            this.strikeAt = ideal === null ? m.time : ideal + this.rng.normal() * sig;
          }
          if (m.time >= this.strikeAt) m.strikeServe();
        }
        return;
      case 'rally': {
        if (m.lastHitter === me.idx) {
          // recover toward the ready position, shaded toward where the ball is going
          const r = me.readyPos(lastOwnStroke(m, me.idx));
          me.moveTarget = { x: clamp(r.x + m.ball.p.x * 0.25, -1.4, 1.4), z: r.z };
          me.sprint = false;
          this.plan = null;
          return;
        }
        const key = m.curShots.length * 10 + (m.bouncesSinceHit > 0 ? 1 : 0);
        if (this.planKey !== key) {
          const freshHit = Math.floor(this.planKey / 10) !== m.curShots.length;
          this.planKey = key;
          const a = me.profile.attrs;
          if (freshHit) this.reactAt = m.time + (0.08 + 0.16 * (1 - (a.receive + a.footwork) / 200)) / this.level;
          const perceived = me.read ? me.read.top : 0;
          // one decision per incoming ball: the bounce only refines it, it does not change the player's mind
          if (freshHit || !this.mind) this.mind = this.intent(m, me);
          this.plan = planReturn(m, me, this.reactAt, this.mind, perceived);
          if (this.plan) {
            const sig = (0.005 + 0.02 * (1 - (a.forehand + a.backhand + a.control) / 300)) / this.level;
            this.plan.swingAt += this.rng.normal() * sig;
          }
        }
        if (this.plan) {
          const p = this.plan;
          // the turn of the body starts from reading the opponent's racket, a moment before the feet react
          if (!me.swing) me.intent = { stroke: p.stroke, wing: p.wing, tContact: p.swingAt + STROKES[p.stroke].lead, ball: p.ball, body: p.body };
          if (m.time >= this.reactAt) { me.moveTarget = this.plan.body; me.sprint = true; }
          if (!me.swing && m.time >= this.plan.swingAt && m.time < this.plan.tContact) {
            const target = this.chooseTarget(m, me, this.plan.stroke);
            if (this.gentle) {
              target.x *= 1 - 0.4 * this.gentle;
              if (this.rng.chance(0.13 * this.gentle)) target.z = Math.sign(target.z) * (TABLE.halfL + this.rng.range(0.08, 0.3)); // hit long
            }
            m.startSwing(me, this.plan.stroke, this.plan.power * this.pace * (1 - 0.25 * m.score.pressure() * (1 - me.profile.attrs.mental / 100)), target, 0, this.plan.wing);
            this.plan = null;
          }
        } else if (m.time >= this.reactAt) {
          if (me.swing) return; // committed to a stroke: keep going
          const w = hitWindow(m, me);
          if (w && m.path) {
            // still playable but not reachable from here yet: chase it and keep re-planning as we close in
            if (m.time - this.replanAt > 0.07) {
              this.replanAt = m.time;
              this.plan = planReturn(m, me, m.time, this.intent(m, me), me.read ? me.read.top : 0);
              if (this.plan) {
                const a = me.profile.attrs;
                this.plan.swingAt += this.rng.normal() * (0.005 + 0.02 * (1 - (a.forehand + a.backhand + a.control) / 300)) / this.level;
                return;
              }
            }
            const s = m.path.samples[Math.min(w.i1, w.i0 + Math.round((w.i1 - w.i0) * 0.35))];
            me.moveTarget = { x: s.p.x - me.fhX * 0.35, z: me.side * Math.max(TABLE.halfL + 0.2, Math.abs(s.p.z) + 0.35) };
            me.sprint = true;
          } else {
            // ball is going out: stay balanced
            me.moveTarget = me.readyPos(lastOwnStroke(m, me.idx));
          }
        } else if (this.oppSoft && Math.abs(me.pos.z) - TABLE.halfL > 1.2) {
          // reading a soft stroke (push / block / drop) from far back: start running in before the ball is read
          me.moveTarget = { x: me.pos.x * 0.6, z: me.side * (TABLE.halfL + 0.8) };
          me.sprint = true;
        }
        return;
      }
    }
  }

  onEvent(m: MatchEngine, me: Athlete, e: MatchEvent) {
    if (e.type === 'net' || (e.type === 'bounce' && e.edge)) this.planKey = -1; // trajectory changed: replan
    if (e.type === 'swing' && e.who !== me.idx) this.oppSoft = e.stroke === 'push' || e.stroke === 'block';
    if (e.type === 'point') this.oppSoft = false;
    if (e.type === 'hit' && e.who !== me.idx && this.lastZone) {
      // reward the zone if the opponent's reply was weak
      this.brain.rewardZone(this.lastZone, e.shot.quality < 0.45 || e.shot.stroke === 'lob' ? 1 : 0.15);
      this.lastZone = null;
    }
    if (e.type === 'point') {
      const rec = e.rec;
      if (this.lastZone) { // opponent never returned our placement
        this.brain.rewardZone(this.lastZone, rec.winner === me.idx ? 1 : 0);
        this.lastZone = null;
      }
      if (this.servedThisPoint && this.lastServe) {
        const quick = rec.shots.length <= 3;
        this.brain.rewardServe(this.lastServe, rec.winner === me.idx ? (quick ? 1 : 0.6) : 0);
      }
      this.servedThisPoint = false; this.lastServe = null;
    }
    if (e.type === 'let') { this.servedThisPoint = false; this.lastServe = null; }
    if (e.type === 'match') this.brain.data.matches++;
  }

  // ---------------------------------------------------------------- tactics

  zoneTarget(zone: Zone, m: MatchEngine, me: Athlete, stroke: StrokeType): { x: number; z: number } {
    const opp = m.other(me);
    const a = me.profile.attrs;
    const margin = 0.1 + (1 - a.control / 100) * 0.16 + m.score.pressure() * 0.05 * (1 - a.mental / 100);
    const lim = TABLE.halfW - margin;
    let x = 0;
    if (zone.startsWith('fh')) x = opp.fhX * lim;
    else if (zone.startsWith('bh')) x = -opp.fhX * lim;
    else x = clamp(opp.pos.x + opp.fhX * 0.12, -lim * 0.6, lim * 0.6); // the crossover / elbow
    const long = zone.endsWith('Long');
    let depth = long ? TABLE.halfL - margin - 0.05 : 0.38 + this.rng.range(-0.05, 0.08);
    if (stroke === 'flick') depth = long ? TABLE.halfL - margin - 0.15 : 0.75;
    x += this.rng.range(-0.06, 0.06) - (zone.startsWith('mid') ? 0 : Math.sign(x) * Math.max(0, this.rng.range(-0.12, 0.2)));
    if (long) depth -= Math.max(0, this.rng.range(-0.15, 0.28));
    return { x: clamp(x, -lim, lim), z: opp.side * depth };
  }

  chooseTarget(m: MatchEngine, me: Athlete, stroke: StrokeType): { x: number; z: number } {
    const opp = m.other(me);
    const oa = opp.profile.attrs;
    const shortOk = stroke === 'push' || stroke === 'block';
    const candidates = ZONES.filter(z => (z.endsWith('Short') ? shortOk : true));
    let bestZ: Zone = 'bhLong'; let best = -1;
    for (const z of candidates) {
      let w = this.brain.sampleZone(z, this.rng);
      // prior knowledge: attack the weaker wing, the elbow against good two-wingers
      if (z.startsWith('fh')) w *= 1 + (oa.backhand - oa.forehand) / 120;
      if (z.startsWith('bh')) w *= 1 + (oa.forehand - oa.backhand) / 120;
      if (z.startsWith('mid')) w *= 0.95;
      if (stroke === 'push' && z.endsWith('Short')) w *= 1.15;
      if (w > best) { best = w; bestZ = z; }
    }
    this.lastZone = bestZ;
    return this.zoneTarget(bestZ, m, me, stroke);
  }

  chooseServe(m: MatchEngine, me: Athlete): ServeChoice {
    const style = me.profile.style;
    let best = SERVES[0]; let bw = -1;
    for (const s of SERVES) {
      let w = this.brain.sampleServe(serveKey(s), this.rng);
      if (s.length === 'short') w *= style === 'chopper' ? 0.9 : 1.12;     // modern serve-and-attack
      if (s.length === 'long') w *= 0.85;
      if (w > bw) { bw = w; best = s; }
    }
    this.lastServe = serveKey(best);
    const opp = m.other(me);
    let target: { x: number; z: number };
    if (best.length === 'short') {
      const toFh = this.rng.chance(0.5);
      target = { x: (toFh ? opp.fhX * 0.42 : -opp.fhX * 0.2), z: opp.side * 0.42 };
    } else if (best.length === 'half') {
      target = { x: -opp.fhX * 0.3, z: opp.side * 0.98 };
    } else {
      const toBh = this.rng.chance(0.65);
      target = { x: toBh ? -opp.fhX * 0.55 : opp.fhX * 0.5, z: opp.side * 1.18 };
    }
    return { spin: best.spin, length: best.length, target };
  }
}

export type { ShotRecord };
