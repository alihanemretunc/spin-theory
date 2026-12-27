// The rules of a pro rally played from the player's eyes. Pure logic, no graphics.
//  watch: the real rally, seen by one of its players.
//  play:  the same rally, but your shots are yours: read the ball, point, and click on time. While you play what the pro
//         played, the real rally goes on. Choose something else and the opponent answers live.

import { MatchEngine, Athlete, Controller } from '../engine/match';
import { AIController, ReturnPlan, planReturn } from '../engine/ai';
import { BallState, SURFACE_Y, TABLE, predict } from '../engine/physics';
import { solveShot, onTable } from '../engine/stroke';
import { makeProfile } from '../engine/profiles';
import { AthleteProfile, StrokeType, Wing } from '../engine/types';
import { V3, clamp } from '../engine/math';
import { Kind, Rally, Shot, ballAt } from './rally';

export const SPEEDS = [0.4, 0.55, 0.7, 0.85, 1] as const;
/** the swing takes this long from your click to the ball, s */
export const LEAD = 0.12;
export const WINDOW = { early: 0.3, perfect: 0.045, good: 0.1 };
/** how close to the pro's spot still counts as the pro's shot, m */
export const NEAR = 0.45;

export interface Aim { x: number; z: number }
export interface Press { aim: Aim; kind: Kind; err: number }
export interface Result {
  err: number; timing: 'perfect' | 'good' | 'early' | 'late' | 'missed';
  kind: Kind; aim: Aim; land: Aim | null;
  pro: { kind: Kind; land: Aim } | null; dist: number | null;
  /** the real rally goes on */
  same: boolean; note: string;
}
export type PovEvent =
  | { type: 'hit'; who: 0 | 1; speed: number; top: number; p: V3 }
  | { type: 'bounce'; x: number; z: number; speed: number }
  | { type: 'floor'; speed: number; p: V3 }
  | { type: 'result'; r: Result }
  | { type: 'live'; why: 'choice' | 'lost' }
  | { type: 'end'; won: boolean; text: string };

/** What your timing does to the ball: hit it early and it goes across your body, late and it slides out the other way. */
export function landingFor(aim: Aim, kind: Kind, err: number, inTop: number, wing: Wing, hand: 1 | -1): { land: Aim; net: boolean; note: string } {
  const off = Math.max(0, Math.abs(err) - 0.03), across = (wing === 'fh' ? -1 : 1) * hand, land = { x: aim.x + across * -Math.sign(err) * off * 3.4, z: aim.z + Math.sign(err) * off * 2.2 };
  let note = '', net = false;
  if (kind === 'touch' && inTop > 110) { land.z -= clamp((inTop - 110) / 300, 0, 1) * 0.75; note = 'a soft touch against topspin flies long'; }
  if (kind === 'attack' && inTop < -60 && Math.abs(err) > 0.075) { net = true; note = 'backspin pulled it into the net: brush up, right on time'; }
  return { land, net, note };
}
export const timingName = (err: number): Result['timing'] => (Math.abs(err) <= WINDOW.perfect ? 'perfect' : Math.abs(err) <= WINDOW.good ? 'good' : err < 0 ? 'early' : 'late');

/** You in the live part: the body finds the ball by itself (as a pro's does); when, what and where are yours. */
export class PovController implements Controller {
  plan: ReturnPlan | null = null; press: Press | null = null;
  /** ideal moment of the click (engine time) for the ball that is coming */
  ideal: number | null = null;
  private at = -1; private kind: Kind = 'attack'; private locked = false;
  onSwing: ((p: Press, wing: Wing) => Aim) | null = null;
  constructor(public skill = 0.75) {}
  reset() { this.plan = null; this.press = null; this.ideal = null; this.locked = false; this.at = -1; }
  private choose = (top: number) => (b: { p: V3; v: V3 }, _w: Wing): { stroke: StrokeType; power: number } => {
    const h = b.p.y - SURFACE_Y, over = Math.abs(b.p.z) < TABLE.halfL - 0.02;
    if (this.kind === 'touch') return { stroke: top > 60 ? 'block' : 'push', power: 0.4 };
    return h > 0.48 ? { stroke: 'smash', power: 0.85 } : over && h < 0.28 ? { stroke: 'flick', power: 0.6 } : { stroke: 'loop', power: 0.72 };
  };
  update(m: MatchEngine, me: Athlete) {
    me.move.x = 0; me.move.z = 0; me.sprint = true; me.help = { reach: 0.06, floor: this.skill, noise: 0.45, speed: 1 };
    if (m.phase !== 'rally') { me.moveTarget = null; return; }
    if (m.lastHitter === 0 || m.lastHitter === null) { this.reset(); me.intent = null; const r = me.readyPos('loop'); if (!me.swing) me.moveTarget = r; return; }
    if (me.swing) return;
    if (this.press) this.kind = this.press.kind;
    if (m.time - this.at > 0.045 || !this.plan) {
      this.at = m.time; const top = me.read?.actualTop ?? 0;
      const p = planReturn(m, me, m.time, { r1: 0.3, r2: 0.4, aggression: 0.7, style: 'allround', pressure: 0, servePhase: false }, top, this.choose(top), { fullLead: true });
      if (p) { this.plan = p; if (!this.locked) this.ideal = p.swingAt; if (this.ideal! - m.time < 0.1) this.locked = true; }
    }
    const p = this.plan; if (!p) return;
    me.moveTarget = p.body; me.intent = { stroke: p.stroke, wing: p.wing, tContact: p.tContact, ball: p.ball, body: p.body };
    if (this.press && m.time >= p.swingAt - 1e-6) {
      const t = this.onSwing ? this.onSwing(this.press, p.wing) : this.press.aim; this.skill = clamp(0.8 - Math.abs(this.press.err) * 4.5, 0.2, 0.8); // a mistimed ball is a weak ball
      m.startSwing(me, p.stroke, p.power, t, 0, p.wing); this.press = null; this.plan = null;
    }
  }
}

export class PovGame {
  t = 0; phase: 'ready' | 'real' | 'live' | 'end' = 'ready';
  /** shot in the air (index) during the real part */
  k = 0;
  ball: BallState; ballVisible = true;
  press: Press | null = null; results: Result[] = [];
  m: MatchEngine | null = null; hc: PovController | null = null; liveAt = 0; livePoint = '';
  won = false; text = '';
  private wait: number; private evN = 0; private endIn = -1;
  readonly profiles: [AthleteProfile, AthleteProfile];
  constructor(public rally: Rally, public mode: 'watch' | 'play', public speed: number, private emit: (e: PovEvent) => void = () => {}, private pos: (who: 0 | 1) => { x: number; z: number } = () => ({ x: 0, z: 2 }), private seed = 7) {
    this.ball = ballAt(rally.shots[0], 0); this.wait = 1.1;
    this.profiles = [proProfile(rally, 0), proProfile(rally, 1)];
  }
  /** scripted shot that you have to play next, if any */
  get next(): Shot | null { const n = this.rally.shots[this.k + 1]; return n && n.who === 0 ? n : null; }
  get flying(): Shot { return this.rally.shots[this.k]; }
  /** seconds (rally time) until the ideal click; null = nothing to hit */
  get due(): number | null {
    if (this.mode !== 'play') return null;
    if (this.phase === 'real') return this.next && !this.press ? this.next.t - LEAD - this.t : null;
    if (this.phase === 'live' && this.m && this.hc && this.m.lastHitter === 1 && this.m.phase === 'rally' && !this.hc.press && !this.m.athletes[0].swing && this.hc.ideal !== null) return this.hc.ideal - this.m.time;
    return null;
  }
  /** where the racket will meet the ball */
  get contact(): V3 | null { return this.phase === 'real' ? this.next?.state.p ?? null : this.phase === 'live' ? this.hc?.plan?.ball ?? null : null; }
  /** spin of the ball that is coming at you */
  get incoming(): number | null {
    if (this.phase === 'real') return this.flying.who === 1 ? this.flying.top : null;
    return this.phase === 'live' && this.m?.lastHitter === 1 ? this.m.athletes[0].read?.actualTop ?? null : null;
  }

  /** Your click. Returns what happened with it. */
  click(aim: Aim, kind: Kind): 'swing' | 'early' | 'nothing' {
    if (this.phase === 'ready') { this.wait = Math.min(this.wait, 0.25); return 'nothing'; }
    const due = this.due; if (due === null) return 'nothing';
    if (due > WINDOW.early) return 'early';
    const p = { aim: { ...aim }, kind, err: -due };
    if (this.phase === 'real') this.press = p; else { this.hc!.press = p; }
    return 'swing';
  }

  update(dt: number) { // dt: real seconds
    if (this.phase === 'end') { if (this.m) this.liveStep(dt * this.speed); else this.flyOn(dt * this.speed); return; }
    if (this.phase === 'ready') { this.wait -= dt; if (this.wait <= 0) { this.phase = 'real'; this.launch(0); } return; }
    let left = dt * this.speed;
    while (left > 1e-9 && (this.phase as string) !== 'end') { const h = Math.min(left, 1 / 240); left -= h; if (this.phase === 'live') this.liveStep(h); else this.realStep(h); }
  }

  private launch(k: number) {
    this.k = k; this.evN = 0; const s = this.rally.shots[k]; this.press = null;
    this.emit({ type: 'hit', who: s.who, speed: s.speed, top: s.top, p: s.state.p });
    if (this.mode === 'play' && k === this.rally.shots.length - 1 && this.rally.lostHere) this.goLive(s.state, 1, 'lost');
  }
  private bounces(s: Shot, tau: number) {
    const e = s.path.events[this.evN];
    if (e && tau >= e.t) { this.evN++; const v = s.path.samples[Math.max(0, e.index - 1)].v; if (e.ev.kind === 'table') this.emit({ type: 'bounce', x: e.ev.x, z: e.ev.z, speed: Math.abs(v.y) + 2 }); else if (e.ev.kind === 'floor') this.emit({ type: 'floor', speed: Math.abs(v.y), p: s.path.samples[e.index].p }); }
  }
  private realStep(h: number) {
    this.t += h; const s = this.flying, tau = this.t - s.t; this.bounces(s, tau); this.ball = ballAt(s, tau);
    const n = this.rally.shots[this.k + 1];
    if (n) {
      if (this.t < n.t) return;
      if (n.who === 1 || this.mode === 'watch') return this.launch(this.k + 1);
      if (this.press) return this.strike(n);
      if (this.t > n.t + 0.03) { this.result({ err: 9, timing: 'missed', kind: 'attack', aim: { x: 0, z: 0 }, land: null, pro: n.land ? { kind: n.kind, land: n.land } : null, dist: null, same: false, note: 'no swing' }); this.finish(false, 'The ball went past you'); }
      return;
    }
    // the real rally is over: the last ball drops
    if (tau > Math.min(s.T + 0.35, 1.3)) this.finish(this.rally.won, this.rally.won ? 'Point won, exactly as it happened' : 'The real point ended here');
  }
  private result(r: Result) { this.results.push(r); this.emit({ type: 'result', r }); }

  /** which side of the body the pro plays this ball on */
  wing(p: V3): Wing { return (p.x - this.pos(0).x) * this.rally.hands[0] > -0.02 ? 'fh' : 'bh'; }

  private strike(n: Shot) {
    const p = this.press!, inTop = this.flying.top, w = this.wing(n.state.p), o = landingFor(p.aim, p.kind, p.err, inTop, w, this.rally.hands[0]);
    const pro = n.land ? { kind: n.kind, land: n.land } : null, dist = pro ? Math.hypot(o.land.x - pro.land.x, o.land.z - pro.land.z) : null;
    const same = !!pro && !o.net && p.kind === pro.kind && dist! <= NEAR && onTable(o.land.x, o.land.z);
    this.result({ err: p.err, timing: timingName(p.err), kind: p.kind, aim: p.aim, land: o.land, pro, dist, same, note: o.note });
    if (same) return this.launch(this.k + 1);
    const fast = p.kind === 'attack', speed = fast ? clamp(n.kind === 'attack' ? n.speed : 11, 9, 17) : 5.4, top = fast ? 330 : -70;
    const sol = solveShot(n.state.p, o.land, speed, top, 0, 'rally', 1, 0.03), v = { ...sol.v }; if (o.net) v.y -= 1.3 + speed * 0.05;
    const hd = Math.hypot(v.x, v.z) || 1, state: BallState = { p: { ...n.state.p }, v, w: { x: v.z / hd * top, y: 0, z: -v.x / hd * top } };
    this.emit({ type: 'hit', who: 0, speed: Math.hypot(v.x, v.y, v.z), top, p: state.p });
    this.goLive(state, 0, 'choice');
  }

  private goLive(b: BallState, from: 0 | 1, why: 'choice' | 'lost') {
    const lvl = 0.95 + 0.25 * this.speed, hc = (this.hc = new PovController());
    const m = (this.m = new MatchEngine(this.profiles[0], this.profiles[1], hc, new AIController({ level: lvl, seed: this.seed, pace: 0.95 + 0.15 * this.speed }), { format: { bestOf: 5, pointsPerGame: 11 }, seed: this.seed, practice: true }));
    for (const a of m.athletes) { const q = this.pos(a.idx as 0 | 1); a.pos.x = clamp(q.x, -2, 2); a.pos.z = a.side * Math.max(TABLE.halfL + 0.22, Math.abs(q.z)); }
    m.athletes[1].help = { reach: 0.06, floor: 0.4, noise: 1, speed: 1.05 }; // a world-class player rarely misses
    hc.onSwing = (p, wing) => {
      const o = landingFor(p.aim, p.kind, p.err, m.athletes[0].read?.actualTop ?? 0, wing, this.rally.hands[0]);
      this.result({ err: p.err, timing: timingName(p.err), kind: p.kind, aim: p.aim, land: o.land, pro: null, dist: null, same: false, note: o.note });
      return o.net ? { x: o.land.x, z: -0.12 } : o.land;
    };
    m.feedBall(from, b, 0.1);
    m.on(e => {
      if (e.type === 'hit') this.emit({ type: 'hit', who: e.who as 0 | 1, speed: e.shot.speed, top: e.shot.top, p: m.ball.p });
      else if (e.type === 'bounce') this.emit({ type: 'bounce', x: e.x, z: e.z, speed: e.speed });
      else if (e.type === 'floor') this.emit({ type: 'floor', speed: e.speed, p: m.ball.p });
      else if (e.type === 'after') { if (e.surface === 'table') this.emit({ type: 'bounce', x: m.ball.p.x, z: m.ball.p.z, speed: e.speed }); else this.emit({ type: 'floor', speed: e.speed, p: m.ball.p }); }
      else if (e.type === 'point') { const r = e.rec, w = r.winner === 0; this.livePoint = r.how; this.finish(w, endText(w, r.how)); }
    });
    this.phase = 'live'; this.liveAt = this.t; this.ball = m.ball;
    this.emit({ type: 'live', why });
  }
  private liveStep(h: number) { this.t += h; const m = this.m!; if (this.phase === 'end' && m.phase !== 'pointOver' && m.phase !== 'rally') return; m.update(h); this.ball = m.ball; this.ballVisible = m.ballVisible; }
  private flyOn(h: number) { this.t += h; const s = this.flying, tau = this.t - s.t; this.bounces(s, tau); this.ball = ballAt(s, tau); this.ballVisible = tau < s.T + 1.5; }
  private finish(won: boolean, text: string) { if (this.phase === 'end') return; this.phase = 'end'; this.won = won; this.text = text; this.emit({ type: 'end', won, text }); void this.endIn; }

  /** what the end card says */
  summary() {
    const r = this.results.filter(x => x.timing !== 'missed'), same = r.filter(x => x.same).length, d = r.filter(x => x.dist !== null);
    return { shots: this.results.length, same, mine: this.rally.mine, timing: r.length ? r.reduce((s, x) => s + Math.abs(x.err), 0) / r.length * 1000 : null, dist: d.length ? d.reduce((s, x) => s + x.dist!, 0) / d.length : null };
  }
}

function endText(won: boolean, how: string): string {
  const t: Record<string, [string, string]> = { net: ['They hit the net', 'Your shot went into the net'], long: ['Their shot was long', 'Your shot was long'], wide: ['Their shot was wide', 'Your shot was wide'], secondBounce: ['They did not reach it', 'The ball bounced twice'], floor: ['They did not return it', 'The ball went past you'] };
  return (t[how] ?? ['Your point', 'Their point'])[won ? 0 : 1];
}
function proProfile(r: Rally, who: 0 | 1): AthleteProfile {
  return makeProfile({ id: r.raw.id + (r.raw.hand.length ? (who === 0 ? r.seat : 1 - r.seat) : who), name: who ? 'The opponent' : 'You', nation: 'CHN', style: 'looper', level: who ? 97 : 90, hand: r.hands[who],
    looks: who ? { shirt: '#c81e2b', trim: '#ffffff', shorts: '#15171d' } as never : { shirt: '#0ea5e9', trim: '#ffffff', shorts: '#111827' } as never });
}
export { predict };
