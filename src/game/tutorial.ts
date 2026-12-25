// Learn to Play: a short lesson with the ball-machine coach, on the Easy controls. Each step teaches one thing
// and waits until the player has actually done it before moving on.

import { MatchEvent } from '../engine/match';
import { Lane } from '../engine/human';
import { solveShot } from '../engine/stroke';
import { spinFrom, TABLE, BallState } from '../engine/physics';
import { Rng } from '../engine/math';
import { Feed } from './drills';
import { MatchSession, TutorialHud } from './session';

export type TutStepId = 'hit' | 'aim' | 'run' | 'rally' | 'soft' | 'serve' | 'done';

interface Spot { x: number; z: number; speed: number; top: number }

export interface TutStep {
  id: TutStepId;
  title: string;
  text: string;
  keys: [string, string][];
  need: number;
  /** what the ball machine plays (n = balls fed in this step, fh = world-x sign of the player's forehand) */
  feed?: (n: number, fh: number, rng: Rng) => Spot;
  /** which returns count */
  counts?: 'any' | 'soft' | 'lane';
}

export const TUT_STEPS: TutStep[] = [
  { id: 'hit', title: 'Hit the ball', need: 3, counts: 'any',
    feed: (_n, fh, r) => ({ x: fh * (0.25 + r.range(-0.05, 0.05)), z: 1.0, speed: 7.2, top: 180 }),
    text: 'The ball comes straight to you. Press an arrow key any time after the coach hits it. Your player takes the step, chooses the stroke and times the swing.',
    keys: [['← ↑ →', 'hit (or click the table)']] },
  { id: 'aim', title: 'Choose the side', need: 3, counts: 'lane',
    feed: (_n, fh, r) => ({ x: fh * (0.2 + r.range(-0.05, 0.05)), z: 1.0, speed: 7.2, top: 180 }),
    text: '← sends the ball to the left, ↑ to the middle, → to the right. Hit the side marked in yellow. The earlier you press, the harder you hit.',
    keys: [['←', 'left'], ['↑', 'middle'], ['→', 'right']] },
  { id: 'run', title: 'Run to the ball', need: 4, counts: 'any',
    feed: (n, fh, r) => ({ x: (n % 2 ? -1 : 1) * fh * (0.62 + r.range(-0.04, 0.04)), z: 1.05, speed: 7.6, top: 200 }),
    text: 'Wide balls need your feet. Press A or D when the prompt shows it: you run to the right spot and stop there. Then hit as before.',
    keys: [['A', 'run left'], ['D', 'run right'], ['← ↑ →', 'hit']] },
  { id: 'soft', title: 'Soft touch', need: 2, counts: 'soft',
    feed: (_n, _fh, r) => ({ x: r.range(-0.2, 0.25), z: 0.5, speed: 4.2, top: -380 }),
    text: 'When you are under pressure, play it safe: ↓ returns the ball softly and low. Try it against these short backspin balls.',
    keys: [['↓', 'soft, safe return']] },
  { id: 'serve', title: 'Your serve', need: 2,
    text: 'Press ← ↑ → to serve to that side. The toss and the strike follow by themselves. When you feel ready, pick a spin with 1 to 6 and the length with Z and X.',
    keys: [['← ↑ →', 'serve'], ['1 – 6', 'spin'], ['Z X', 'shorter · longer']] },
  { id: 'done', title: 'Ready to play', need: 0,
    text: 'That is all you need: A and D to run, ← ↑ → to hit, ↓ for a safe ball. Follow the prompt on the screen. Normal is faster with less help; Pro gives you every stroke, the exact aim and the timing.',
    keys: [['A D', 'run to the ball'], ['← ↑ →', 'hit'], ['↓', 'soft return'], ['Tab', 'camera'], ['Esc', 'pause']] },
];

const LANE_X = [-0.48, 0, 0.48];

export class TutorialRun {
  step = 0;
  count = 0;
  fed = 0;
  private nextFeedAt = 1.2;
  private struck: { soft: boolean; lane: Lane | null } | null = null;
  private called: { soft: boolean; lane: Lane | null } | null = null;
  private wantLane: Lane = 1;
  private advanceAt = -1;
  private servePrepared = false;
  done = false;
  rng: Rng;

  constructor(public s: MatchSession, seed = 7) {
    this.rng = new Rng(seed);
    this.enterStep();
  }

  get m() { return this.s.m; }
  get cur(): TutStep { return TUT_STEPS[this.step]; }

  private enterStep() {
    this.count = 0; this.fed = 0; this.servePrepared = false;
    this.nextFeedAt = this.m.time + 1.2; this.next = null;
    this.markLane();
    this.render();
  }

  /** the yellow ring to aim at in the "choose the side" step */
  private markLane() {
    if (this.cur.counts !== 'lane') { this.s.view.setTargets([]); return; }
    this.wantLane = ([1, -1, 0] as Lane[])[this.count % 3];
    this.s.view.setTargets([{ x: LANE_X[this.wantLane + 1], z: -1.0, r: 0.2, color: '#fbbf24' }]);
  }

  private complete() {
    if (this.advanceAt > 0) return;
    this.s.hud?.shotFeedback('Well done', this.step + 1 < TUT_STEPS.length - 1 ? 'next: ' + TUT_STEPS[this.step + 1].title : 'lesson complete', true);
    this.advanceAt = this.m.time + 1.2;
    this.s.view.setTargets([]);
  }

  update(_dt: number) {
    if (this.done) return;
    const m = this.m, st = this.cur;
    // remember what the player called for this ball
    const sh = this.s.hc?.shot;
    if (sh) this.called = { soft: sh.soft, lane: sh.lane };
    if (this.advanceAt > 0) {
      if (m.time >= this.advanceAt && m.phase !== 'rally' && m.phase !== 'toss') {
        this.advanceAt = -1;
        this.step++;
        this.enterStep();
      }
      return;
    }
    if (st.id === 'serve') {
      // hand the serve to the player once no ball is in play (practice mode never awards points, so the
      // first server of the game serves every point)
      if (!this.servePrepared && (m.phase === 'serveWait' || m.phase === 'prePoint')) {
        m.score.firstServer = 0;
        if (m.phase === 'serveWait') m.forceServeWait();
        this.servePrepared = true;
      }
      return;
    }
    if (st.id === 'done') {
      // the closing summary is shown on the lesson's result screen
      this.done = true;
      this.render();
      setTimeout(() => this.s.finish(false), 400);
      return;
    }
    if (st.feed && m.phase !== 'rally') {
      if (!this.next && m.time >= this.nextFeedAt - 0.65) this.prepare(st);
      if (this.next && this.next.update(m, 0.1)) { this.next = null; this.fed++; this.struck = null; this.called = null; }
    }
  }

  private next: Feed | null = null;
  private prepare(st: TutStep) {
    const m = this.m, me = m.athletes[0];
    const f = st.feed!(this.fed, me.fhX, this.rng);
    const p0 = { x: this.rng.range(-0.2, 0.2), y: 1.0, z: -(TABLE.halfL + 0.25) };
    const sol = solveShot(p0, { x: f.x, z: f.z }, f.speed, f.top, 0, 'rally', -1, 0.06);
    const b: BallState = { p: p0, v: sol.v, w: spinFrom(f.top, 0, sol.v.x, sol.v.z) };
    this.next = new Feed(this.nextFeedAt, b, f.top, { x: f.x, z: f.z });
  }

  onEvent(e: MatchEvent) {
    if (this.done || this.advanceAt > 0) return;
    const m = this.m, st = this.cur;
    if (e.type === 'hit' && e.who === 0) this.struck = this.called ?? { soft: false, lane: null };
    if (st.id === 'serve') {
      if (e.type === 'point') {
        if (e.rec.winner === 0) { this.count++; this.s.hud?.shotFeedback('Good serve', `${this.count} / ${st.need}`, true); }
        else this.s.hud?.shotFeedback('Fault', 'it happens: serve again', false);
        if (this.count >= st.need) this.complete();
        this.render();
      }
      return;
    }
    if (!st.feed) return;
    if (e.type === 'bounce' && e.side === -1 && m.lastHitter === 0 && this.struck) {
      const h = this.struck;
      this.struck = null;
      const ok = st.counts === 'soft' ? h.soft : st.counts === 'lane' ? h.lane === this.wantLane : true;
      if (ok) { this.count++; this.s.hud?.shotFeedback('Good', `${this.count} / ${st.need}`, true); this.markLane(); }
      else this.s.hud?.shotFeedback('On the table', st.counts === 'soft' ? 'now try the soft return: press ↓' : 'now hit the side with the yellow ring', false);
      if (this.count >= st.need) this.complete();
      this.render();
    }
    if (e.type === 'point') this.nextFeedAt = m.time + 0.7;
  }

  render() {
    const st = this.cur;
    const hud: TutorialHud = {
      step: Math.min(this.step + 1, TUT_STEPS.length), total: TUT_STEPS.length - 1, title: st.title, text: st.text, keys: st.keys,
      progress: st.need ? `${Math.min(this.count, st.need)} / ${st.need}` : '', done: st.id === 'done',
    };
    this.s.tutorialHud = hud;
  }
}
