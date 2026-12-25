// Training drills: a ball-machine feeder on the far side plus scoring logic.

import { MatchEngine, MatchEvent, Athlete, Controller, Swing } from '../engine/match';
import { solveShot, STROKES } from '../engine/stroke';
import { spinFrom, spinComponents, TABLE, BallState } from '../engine/physics';
import { Rng, clamp } from '../engine/math';
import { AttrKey, StrokeType, Wing } from '../engine/types';
import { MatchSession } from './session';
import { PartnerController, ROUTINES, Routine, RoutineId } from './routines';

export type DrillId = 'loopback' | 'spinread' | 'serve' | 'counter' | 'bhloopback' | RoutineId;
export type DrillGroup = 'Warm-up and basics' | 'Footwork and combinations' | 'Attack' | 'Serve and read';
export const DRILL_GROUPS: DrillGroup[] = ['Warm-up and basics', 'Footwork and combinations', 'Attack', 'Serve and read'];

export interface DrillDef { group: DrillGroup; routine?: Routine; id: DrillId; name: string; teaches: string; desc: string; balls: number; attrs: AttrKey[]; maxScore: number; how: string }

export const DRILLS: DrillDef[] = [
  { id: 'fhdrive', group: 'Warm-up and basics', routine: ROUTINES.fhdrive, name: 'Forehand Drives (şutop)', teaches: 'Forehand · rhythm', balls: 40, maxScore: 40, attrs: ['forehand', 'control'],
    desc: 'Forehand against forehand on the diagonal: the first exercise of every session. Short, relaxed swings, always the same contact point.',
    how: 'Every drive on the table counts. Stay on your forehand side and find the rhythm.' },
  { id: 'bhdrive', group: 'Warm-up and basics', routine: ROUTINES.bhdrive, name: 'Backhand Drives (şutop)', teaches: 'Backhand · rhythm', balls: 40, maxScore: 40, attrs: ['backhand', 'control'],
    desc: 'Backhand against backhand on the other diagonal. The hips start the stroke, the elbow stays in front of the body.',
    how: 'Every backhand drive on the table counts.' },
  { id: 'fhtopspin', group: 'Warm-up and basics', routine: ROUTINES.fhtopspin, name: 'Forehand Topspin vs Block', teaches: 'Forehand · spin', balls: 40, maxScore: 40, attrs: ['forehand', 'spin'],
    desc: 'Your partner blocks, you play forehand topspin after forehand topspin. Turn the whole trunk, recover, turn again.',
    how: 'Hold for power, but keep the rally alive: count your balls in a row.' },
  { id: 'bhtopspin', group: 'Warm-up and basics', routine: ROUTINES.bhtopspin, name: 'Backhand Topspin vs Block', teaches: 'Backhand · spin', balls: 40, maxScore: 40, attrs: ['backhand', 'spin'],
    desc: 'The same on the backhand side: load on the left leg, drive with the hips, unroll the forearm.',
    how: 'Every backhand topspin on the table counts.' },
  { id: 'pushes', group: 'Warm-up and basics', routine: ROUTINES.pushes, name: 'Push Rally', teaches: 'Touch · control', balls: 30, maxScore: 30, attrs: ['control', 'receive'],
    desc: 'Backspin against backspin, one backhand push, one forehand push. Low over the net, racket open.',
    how: 'Every push on the table counts. Step in with the ball.' },
  { id: 'oneone', group: 'Footwork and combinations', routine: ROUTINES.oneone, name: '1 Backhand – 1 Forehand', teaches: 'Footwork · transition', balls: 40, maxScore: 40, attrs: ['footwork', 'backhand'],
    desc: 'One topspin from the backhand corner, one from the forehand corner, without a pause. Side-steps, never crossed feet.',
    how: 'The prompt shows the next side. Right side and on the table = 1 point.' },
  { id: 'twotwo', group: 'Footwork and combinations', routine: ROUTINES.twotwo, name: '2 Backhands – 2 Forehands', teaches: 'Footwork · transition', balls: 40, maxScore: 40, attrs: ['footwork', 'forehand'],
    desc: 'The classic 2-2: two backhand topspins, two forehand topspins, again and again. The second ball of each pair is your time to get ready to move.',
    how: 'Right side and on the table = 1 point.' },
  { id: 'falkenbergrally', group: 'Footwork and combinations', routine: ROUTINES.falkenbergrally, name: 'Falkenberg', teaches: 'Footwork · stamina', balls: 36, maxScore: 36, attrs: ['footwork', 'stamina'],
    desc: 'The Swedish classic, now as a real rally: backhand, forehand from the backhand corner, wide forehand.',
    how: 'The second ball must be a forehand: run around your backhand.' },
  { id: 'pivot', group: 'Footwork and combinations', routine: ROUTINES.pivot, name: 'Pivot Forehand', teaches: 'Footwork · forehand', balls: 36, maxScore: 36, attrs: ['footwork', 'forehand'],
    desc: 'Forehand from the backhand corner, then a wide forehand, then back. All forehand, all legs.',
    how: 'Only forehands count. Start moving as soon as you have hit.' },
  { id: 'random', group: 'Footwork and combinations', routine: ROUTINES.random, name: 'Random Topspin', teaches: 'Reaction · footwork', balls: 40, maxScore: 40, attrs: ['footwork', 'stamina'],
    desc: 'Your partner blocks anywhere on the table. Read, move, topspin with the right side. This is the step from drill to match.',
    how: 'Forehand or backhand is up to the ball: the prompt helps you.' },
  { id: 'twostep', group: 'Attack', routine: ROUTINES.twostep, name: 'Backspin, then Topspin', teaches: 'Attack · spin', balls: 36, maxScore: 36, attrs: ['spin', 'forehand'],
    desc: 'Two-step loop: lift the first ball against backspin, attack the second one against the block. Long swing up, short swing forward.',
    how: 'Every topspin on the table counts.' },
  { id: 'thirdball', group: 'Attack', routine: ROUTINES.thirdball, name: 'Serve and Third Ball', teaches: 'Serve · attack', balls: 20, maxScore: 20, attrs: ['serve', 'forehand'],
    desc: 'You serve short, your partner pushes long to one of the corners, you attack with topspin. The most important pattern in the modern game.',
    how: 'The attack on the table = 1 point. Then serve again.' },
  { id: 'loopback', group: 'Attack', name: 'Forehand Loop vs Backspin', teaches: 'Forehand · spin', balls: 20, maxScore: 40, attrs: ['forehand', 'spin'],
    desc: 'Heavy, long backspin balls. Lift them with topspin (a click or any arrow; ↓ only pushes). Deep landings score double.',
    how: '2 points for a loop landing in the deep third, 1 for any attacking return on the table, 0 for pushes.' },
  { id: 'bhloopback', group: 'Attack', name: 'Backhand Loop vs Backspin', teaches: 'Backhand · spin', balls: 20, maxScore: 40, attrs: ['backhand', 'spin'],
    desc: 'Heavy backspin into your backhand. Sink low, load the hips, brush up and forward.',
    how: '2 points for a backhand topspin in the deep third, 1 for any attacking return on the table.' },
  { id: 'spinread', group: 'Serve and read', name: 'Spin Reader', teaches: 'Receive / read', balls: 24, maxScore: 24, attrs: ['receive'],
    desc: 'No spin display, no trail colours. Before each ball bounces on your side, call its spin: 1 topspin · 2 backspin · 3 sidespin · 4 no-spin.',
    how: 'Read the feeder\'s stroke, the ball\'s arc and its speed. Ends with your confusion matrix.' },
  { id: 'serve', group: 'Serve and read', name: 'Serve Targets', teaches: 'Serve', balls: 15, maxScore: 150, attrs: ['serve'],
    desc: 'Hit the rings. Short serves must be short, long ones long. Click on the ring, or use ← ↑ → with Z/X for the length. Choose the spin with 1-6.',
    how: 'Up to 10 points per serve by distance from the ring centre. Ends with your dispersion plot.' },
  { id: 'counter', group: 'Attack', name: 'Counter-Pressure', teaches: 'Backhand · control', balls: 25, maxScore: 25, attrs: ['backhand', 'control'],
    desc: 'Fast, heavy topspin to random spots. Counter with a held click, or play ↓ to block softly.',
    how: 'Score = balls returned onto the table.' },
];

/** The far-side "ball machine" athlete: stands still at the table. */
export class FeederController implements Controller {
  update(_m: MatchEngine, me: Athlete) { me.move.x = 0; me.move.z = 0; me.moveTarget = { x: 0, z: me.side * (TABLE.halfL + 0.45) }; }
}

/** A ball the coach is about to feed: he winds up first, then the ball leaves his racket at time `at`. */
export class Feed {
  private swing: Swing | null = null;
  constructor(public at: number, public ball: BallState, public top: number, public target: { x: number; z: number }) {}
  /** Call every frame; returns true once the ball has been hit. */
  update(m: MatchEngine, deception: number): boolean {
    const coach = m.athletes[1], stroke: StrokeType = this.top < -60 ? 'push' : 'drive', p = this.ball.p;
    if (m.time < this.at) {
      if (m.time > this.at - 0.6) coach.intent = { stroke, wing: 'fh', tContact: this.at, ball: p, body: null };
      if (m.time > this.at - STROKES[stroke].lead && !this.swing) {
        this.swing = { stroke, wing: 'fh', power: 0.5, t0: m.time, tContact: this.at, tEnd: this.at + 0.3, contactDone: true, hit: true, aimPoint: { ...p }, target: this.target, manualOpen: 0 };
        coach.swing = this.swing;
      }
      return false;
    }
    m.feedBall(1, this.ball, deception);
    if (this.swing) coach.swing = this.swing; // the follow-through goes on
    return true;
  }
}

export type SpinClass = 'top' | 'back' | 'side' | 'none';
export const SPIN_CLASSES: SpinClass[] = ['top', 'back', 'side', 'none'];
export const SPIN_CLASS_LABEL: Record<SpinClass, string> = { top: 'Topspin', back: 'Backspin', side: 'Sidespin', none: 'No-spin' };

export interface DrillResult {
  id: DrillId; score: number; max: number; balls: number;
  returned: number; streakBest: number;
  landings: { x: number; z: number; good: boolean }[];
  serveErrors: { dx: number; dz: number; pts: number }[];
  confusion: number[][]; // [actual][guess]
  aborted: boolean;
}

export class DrillRun {
  rng: Rng;
  fed = 0;
  nextFeedAt: number;
  score = 0; returned = 0; streak = 0; streakBest = 0;
  landings: DrillResult['landings'] = [];
  serveErrors: DrillResult['serveErrors'] = [];
  confusion = SPIN_CLASSES.map(() => SPIN_CLASSES.map(() => 0));
  currentClass: SpinClass | null = null;
  guess: number | null = null;
  guessLocked = false;
  lastFeedback = '';
  done = false;
  private serveTarget = { x: 0, z: -0.4, len: 'short' as 'short' | 'half' | 'long' };
  private servesDone = 0;
  private awaitingServeLanding = false;
  private pendingServe: { dx: number; dz: number; x: number; z: number; pts: number; d: number } | null = null;
  private playerHitThisBall = false;
  private playerStroke: StrokeType | null = null;

  constructor(public def: DrillDef, public s: MatchSession, seed: number) {
    this.rng = new Rng(seed);
    this.nextFeedAt = 1.6;
    if (def.id === 'serve') this.pickServeTarget();
    if (def.id === 'loopback') this.practise({ wing: 'fh' }); if (def.id === 'bhloopback') this.practise({ wing: 'bh' });
    if (def.routine) this.setupRoutine(def.routine);
    if (def.id === 'spinread') { s.inp.assists = { ...s.inp.assists, read: 'pro' }; s.view.opts.spinVision = false; s.view.opts.showLanding = false; }
    this.updateHud();
  }

  get m() { return this.s.m; }

  // --------------------------------------------------------------- routines (a partner keeps the rally going)

  private get partner(): PartnerController | null { const c = this.m.controllers[1]; return c instanceof PartnerController ? c : null; }
  private practise(p: { stroke?: StrokeType; wing?: Wing } | null) { if (this.s.hc) this.s.hc.practise = p; }
  private want: { wing: Wing; stroke: StrokeType } | null = null;
  private setupRoutine(r: Routine) {
    const you = this.m.athletes[0];
    this.s.view.setTargets([{ x: r.aim.x * you.fhX, z: -r.aim.z, r: 0.2, color: '#fbbf24' }]);
    if (r.serve) { this.s.inp.serveSpin = 'back'; this.s.inp.serveLength = 'short'; }
  }
  /** The partner has played a ball: tell the player (and the prompt) what it asks for. */
  private partnerPlayed() {
    const p = this.partner!, b = p.next;
    this.want = { wing: b.wing, stroke: b.stroke }; this.practise(this.want);
    this.fed++; p.played(); this.playerHitThisBall = false; this.updateHud();
  }
  private routineEvent(e: MatchEvent) {
    const p = this.partner!, r = this.def.routine!;
    if (e.type === 'hit' && e.who === 1) this.partnerPlayed();
    if (e.type === 'hit' && e.who === 0) { this.playerHitThisBall = e.shot.stroke !== 'serve'; this.lastWing = e.shot.wing; if (e.shot.stroke === 'serve') p.restart(); }
    if (e.type === 'bounce' && e.side === -1 && this.m.lastHitter === 0 && this.playerHitThisBall) {
      this.playerHitThisBall = false; this.returned++;
      const good = !this.want || this.lastWing === this.want.wing;
      if (good) { this.score++; this.streak++; this.streakBest = Math.max(this.streakBest, this.streak); if (this.streak % 10 === 0) this.s.hud?.shotFeedback(`${this.streak} in a row`, 'keep going', true); }
      else this.s.hud?.shotFeedback(this.want!.wing === 'fh' ? 'Use your forehand' : 'Use your backhand', 'move so the ball comes to that side', false);
      this.landings.push({ x: e.x, z: e.z, good });
      if (this.fed >= this.def.balls) this.finish();
      this.updateHud();
    }
    if (e.type === 'point') {
      if (e.rec.winner !== 0) this.streak = 0;
      this.want = null; p.restart(); this.practise(null);
      this.nextFeedAt = this.m.time + 0.8;
      if (this.fed >= this.def.balls) this.finish();
      if (r.serve) this.m.score.firstServer = 0;
      this.updateHud();
    }
  }
  private lastWing: Wing = 'fh';

  // --------------------------------------------------------------- feeding

  private next: Feed | null = null;
  private prepareFeed() {
    const m = this.m;
    const me = m.athletes[0];
    const fh = me.fhX; // world x of the player's forehand side
    let target = { x: 0, z: 1.0 }, speed = 9, top = 250, side = 0;
    const first = this.def.routine ? this.partner!.next : null; // the partner starts the rally with the first ball of the pattern
    if (first) { target = { x: first.x * fh, z: first.z }; if (first.spin === 'push') { speed = 5.5; top = -260; } else { speed = 7.2; top = 160; } }
    const jitter = () => this.rng.range(-0.06, 0.06);
    switch (this.def.id) {
      case 'bhloopback':
        target = { x: -fh * this.rng.range(0.2, 0.55), z: this.rng.range(0.95, 1.2) };
        speed = 7.5; top = -450;
        break;
      case 'loopback':
        target = { x: fh * this.rng.range(0.05, 0.6), z: this.rng.range(0.95, 1.2) };
        speed = 7.5; top = -480;
        break;
      case 'counter':
        target = { x: this.rng.pick([-0.5, -0.2, 0.15, 0.5]) + jitter(), z: this.rng.range(0.95, 1.2) };
        speed = this.rng.range(13, 16); top = this.rng.range(480, 620);
        break;
      case 'spinread': {
        const cls = this.rng.pick(SPIN_CLASSES);
        this.currentClass = cls;
        this.guess = null; this.guessLocked = false;
        target = { x: this.rng.range(-0.5, 0.5), z: this.rng.range(0.7, 1.15) };
        if (cls === 'top') { speed = 9.5; top = 480; }
        else if (cls === 'back') { speed = 6.5; top = -480; }
        else if (cls === 'side') { speed = 7.5; top = this.rng.range(-80, 80); side = this.rng.chance(0.5) ? 420 : -420; }
        else { speed = 7; top = -15; }
        break;
      }
    }
    const p0 = { x: this.rng.range(-0.25, 0.25), y: 1.0, z: -(TABLE.halfL + 0.25) };
    const sol = solveShot(p0, target, speed, top, side, 'rally', -1, 0.06);
    const b: BallState = { p: p0, v: sol.v, w: spinFrom(top, side, sol.v.x, sol.v.z) };
    this.next = new Feed(this.nextFeedAt, b, top, target);
  }

  private onFed() {
    this.next = null;
    if (this.def.routine) return; // counted when the partner's stroke is announced
    this.fed++;
    this.playerHitThisBall = false; this.playerStroke = null;
    this.updateHud();
  }

  private pickServeTarget() {
    const fhOpp = this.m.athletes[1].fhX;
    const opts = [
      { x: fhOpp * 0.45, z: -0.42, len: 'short' as const }, { x: -fhOpp * 0.4, z: -0.42, len: 'short' as const },
      { x: -fhOpp * 0.5, z: -1.15, len: 'long' as const }, { x: fhOpp * 0.5, z: -1.15, len: 'long' as const }, { x: 0, z: -0.95, len: 'half' as const },
    ];
    this.serveTarget = opts[this.servesDone % opts.length];
    this.s.view.setTargets([{ x: this.serveTarget.x, z: this.serveTarget.z, r: 0.14, color: '#fbbf24' }, { x: this.serveTarget.x, z: this.serveTarget.z, r: 0.05, color: '#fbbf24' }]);
    this.s.inp.serveLength = this.serveTarget.len;
  }

  // --------------------------------------------------------------- per frame / events

  update(_dt: number) {
    if (this.done) return;
    const m = this.m;
    if (this.def.id === 'serve' || this.def.routine?.serve) return; // the player drives the pace
    if (this.fed < this.def.balls && m.phase !== 'rally') {
      if (!this.next && m.time >= this.nextFeedAt - 0.65) this.prepareFeed();
      if (this.next && this.next.update(m, 0.35)) this.onFed();
    }
    // spin reader: lock the guess once the ball bounces on the player's side
    if (this.def.id === 'spinread' && m.phase === 'rally' && m.bouncedOn === 1 && !this.guessLocked && m.lastHitter === 1) this.lockGuess();
  }

  onSpinGuess(k: number) {
    if (this.def.id !== 'spinread' || this.guessLocked || this.currentClass === null || k < 1 || k > 4) return;
    this.guess = k - 1;
    this.lastFeedback = `You called: ${SPIN_CLASS_LABEL[SPIN_CLASSES[k - 1]]}`;
    this.updateHud();
  }

  private lockGuess() {
    this.guessLocked = true;
    const actual = SPIN_CLASSES.indexOf(this.currentClass!);
    if (this.guess === null) { this.lastFeedback = `Too late! It was ${SPIN_CLASS_LABEL[this.currentClass!]}`; this.s.hud?.shotFeedback('No call', `It was ${SPIN_CLASS_LABEL[this.currentClass!]}`, false); }
    else {
      this.confusion[actual][this.guess]++;
      const ok = this.guess === actual;
      if (ok) { this.score++; this.streak++; this.streakBest = Math.max(this.streakBest, this.streak); } else this.streak = 0;
      this.lastFeedback = ok ? 'Correct!' : `It was ${SPIN_CLASS_LABEL[this.currentClass!]}`;
      this.s.hud?.shotFeedback(ok ? 'Correct read' : 'Wrong read', `Actual: ${SPIN_CLASS_LABEL[this.currentClass!]}`, ok);
    }
    this.updateHud();
  }

  onEvent(e: MatchEvent) {
    const m = this.m;
    if (this.done) return;
    if (this.def.routine) { this.routineEvent(e); return; }
    if (e.type === 'hit' && e.who === 0) {
      this.playerHitThisBall = true; this.playerStroke = e.shot.stroke;
      if (e.shot.stroke === 'serve') this.awaitingServeLanding = true;
    }
    if (this.def.id === 'serve') {
      if (e.type === 'bounce' && this.awaitingServeLanding && e.side === -1) {
        // first bounce on the receiver's half: measure, but only commit when the point is decided (a let is replayed)
        this.awaitingServeLanding = false;
        const dx = e.x - this.serveTarget.x, dz = e.z - this.serveTarget.z;
        const d = Math.hypot(dx, dz);
        this.pendingServe = { dx, dz, x: e.x, z: e.z, pts: Math.max(0, Math.round(10 * (1 - d / 0.4))), d };
      }
      if (e.type === 'let') { this.awaitingServeLanding = false; this.pendingServe = null; this.s.hud?.shotFeedback('Let', 'net touch — serve again', false); }
      if (e.type === 'point') {
        const ps = this.pendingServe;
        this.pendingServe = null; this.awaitingServeLanding = false;
        if (ps && e.rec.winner === 0) {
          this.score += ps.pts;
          this.serveErrors.push({ dx: ps.dx, dz: ps.dz, pts: ps.pts });
          this.landings.push({ x: ps.x, z: ps.z, good: ps.pts >= 5 });
          this.lastFeedback = `${ps.pts} pts`;
          this.s.hud?.shotFeedback(ps.pts >= 8 ? 'Bullseye' : ps.pts >= 5 ? 'Close' : ps.pts > 0 ? 'Wide of the mark' : 'Missed the ring', `${ps.pts} pts · ${Math.round(ps.d * 100)} cm from centre`, ps.pts >= 5);
        } else {
          this.serveErrors.push({ dx: 0, dz: 0, pts: 0 });
          this.lastFeedback = 'fault';
          this.s.hud?.shotFeedback('Fault', 'the serve was not good', false);
        }
        this.servesDone++;
        if (this.servesDone >= this.def.balls) this.finish();
        else this.pickServeTarget();
        this.updateHud();
      }
      return;
    }
    if (e.type === 'bounce' && e.side === -1 && m.lastHitter === 0 && this.playerHitThisBall) {
      const deep = Math.abs(e.z) > TABLE.halfL * 0.66;
      const attack = this.playerStroke === 'loop' || this.playerStroke === 'drive' || this.playerStroke === 'flick' || this.playerStroke === 'smash';
      let pts = 1, good = true;
      if (this.def.id === 'loopback' || this.def.id === 'bhloopback') { pts = attack ? (deep && this.playerStroke === 'loop' ? 2 : 1) : 0; good = pts > 0; }
      if (this.def.id !== 'spinread') {
        this.score += pts; this.returned++;
        if (good) { this.streak++; this.streakBest = Math.max(this.streakBest, this.streak); }
        if ((this.def.id === 'loopback' || this.def.id === 'bhloopback') && !attack) this.s.hud?.shotFeedback('Attack it!', 'pushes score nothing here', false);
      } else this.returned++;
      this.landings.push({ x: e.x, z: e.z, good });
      this.updateHud();
    }
    if (e.type === 'point') {
      const ok = e.rec.winner === 0;
      if (!ok && this.def.id !== 'spinread') this.streak = 0;
      if (this.def.id === 'spinread' && !this.guessLocked && this.currentClass) this.lockGuess();
      this.nextFeedAt = m.time + 0.75;
      if (this.fed >= this.def.balls) this.finish();
    }
  }

  private updateHud() {
    const d = this.def;
    const n = d.id === 'serve' ? this.servesDone : this.fed;
    let sub = `Ball ${Math.min(n + (d.id === 'serve' ? 1 : 0), d.balls)} / ${d.balls} · streak ${this.streak}`;
    if (d.id === 'spinread') sub = `${this.lastFeedback || 'Call it: 1 top · 2 back · 3 side · 4 none'} · ${this.fed}/${d.balls}`;
    if (d.id === 'serve') sub = `Serve ${Math.min(this.servesDone + 1, d.balls)} / ${d.balls} · target: ${this.serveTarget.len} · ${this.lastFeedback}`;
    if (d.routine) sub = `Ball ${Math.min(this.fed, d.balls)} / ${d.balls} · ${this.streak} in a row (best ${this.streakBest})${this.want ? ` · now ${this.want.wing === 'fh' ? 'FOREHAND' : 'BACKHAND'}` : d.routine.serve ? ' · serve short' : ''}`;
    this.s.drillHud = { title: d.name.toUpperCase(), score: `${this.score}`, sub };
  }

  finish() {
    if (this.done) return;
    this.done = true; this.practise(null);
    this.s.view.setTargets([]);
    setTimeout(() => this.s.finish(false), 900);
  }

  result(aborted: boolean): DrillResult {
    return { id: this.def.id, score: this.score, max: this.def.maxScore, balls: this.def.balls, returned: this.returned, streakBest: this.streakBest,
      landings: this.landings, serveErrors: this.serveErrors, confusion: this.confusion, aborted };
  }
}

/** Classify a ball's spin the way the Spin Reader drill scores it. */
export function classifySpin(w: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }): SpinClass {
  const c = spinComponents(w, v);
  if (Math.abs(c.side) > 250 && Math.abs(c.side) > Math.abs(c.top)) return 'side';
  if (c.top > 150) return 'top';
  if (c.top < -150) return 'back';
  return 'none';
}

export const clampScore = (s: number, max: number) => clamp(s, 0, max);
