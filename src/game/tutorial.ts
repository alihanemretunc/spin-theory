// Learn to Play: a guided lesson with the ball-machine coach. Each step teaches one thing and
// waits until the player has actually done it (walked into the rings, returned N balls with the
// right stroke, served legally) before moving on.

import { MatchEvent } from '../engine/match';
import { solveShot } from '../engine/stroke';
import { spinFrom, TABLE, BallState } from '../engine/physics';
import { Rng } from '../engine/math';
import { MatchSession, TutorialHud } from './session';

export type TutStepId = 'move' | 'forehand' | 'backhand' | 'footwork' | 'push' | 'serve' | 'done';

interface Feed { x: number; z: number; speed: number; top: number }

export interface TutStep {
  id: TutStepId;
  title: string;
  text: string;
  keys: [string, string][];
  need: number;
  /** what the ball machine plays (n = balls fed in this step, fh = world-x sign of the player's forehand) */
  feed?: (n: number, fh: number, rng: Rng) => Feed;
  /** which returns count: forehand-only, backhand-only, push-only, or any */
  counts?: 'fh' | 'bh' | 'push' | 'any';
}

export const TUT_STEPS: TutStep[] = [
  { id: 'move', title: 'Your feet', need: 3,
    text: 'Nobody moves you in this game: your footwork is your own. Walk with W A S D (hold Shift to sprint) and step into each yellow ring on the floor.',
    keys: [['W A S D', 'move'], ['Shift', 'sprint']] },
  { id: 'forehand', title: 'Forehand topspin', need: 3, counts: 'fh',
    feed: (_n, fh, r) => ({ x: fh * (0.42 + r.range(-0.05, 0.05)), z: 1.0 + r.range(-0.08, 0.08), speed: 8, top: 200 }),
    text: 'The coach plays to your forehand. Move so the ball arrives beside your forehand hip — the ring on the floor turns green when you are in position — and click the left mouse button as it bounces. Hold the button for more power. The mouse aims: the cyan reticle is where your ball will land.',
    keys: [['LMB', 'forehand loop (hold = power)'], ['Mouse', 'aim on the far half']] },
  { id: 'backhand', title: 'Backhand', need: 3, counts: 'bh',
    feed: (_n, fh, r) => ({ x: -fh * (0.28 + r.range(-0.05, 0.05)), z: 1.0 + r.range(-0.08, 0.08), speed: 8, top: 200 }),
    text: 'Now to your backhand. Let the ball come in front of your body, a little to the backhand side. Space blocks it back, R drives it. Forehand or backhand is decided by where the ball meets you, so your position chooses the stroke.',
    keys: [['Space', 'block'], ['R', 'drive / counter']] },
  { id: 'footwork', title: 'Move and hit', need: 4, counts: 'any',
    feed: (n, fh, r) => ({ x: (n % 2 ? -fh : fh) * (0.45 + r.range(-0.04, 0.04)), z: 1.05, speed: 8.5, top: 230 }),
    text: 'The balls now alternate corners. After every shot recover toward the middle, then follow the floor ring to the next ball. Small side-steps keep you balanced; cross your feet only for long distances.',
    keys: [['W A S D', 'move'], ['LMB / Space / R', 'forehand · block · drive']] },
  { id: 'push', title: 'Push against backspin', need: 2, counts: 'push',
    feed: (_n, _fh, r) => ({ x: r.range(-0.3, 0.3), z: 0.45, speed: 4.2, top: -380 }),
    text: 'Short balls with backspin: step in and push them back low with the right mouse button. If your push goes into the net, open the racket face (mouse wheel up or X); against topspin you close it (wheel down or Z).',
    keys: [['RMB', 'push'], ['Wheel / Z X', 'racket angle']] },
  { id: 'serve', title: 'Your serve', need: 2,
    text: 'Choose the spin with 1–6, the length with Z / X and the technique with V (forehand pendulum, reverse pendulum, backhand, tomahawk). A / D walks along the end line. Space or a click tosses the ball from your flat palm — at least 16 cm up, behind the end line, as the rules require — and the strike follows.',
    keys: [['1–6', 'spin'], ['Z X', 'length'], ['V', 'technique'], ['Space / LMB', 'toss, then strike']] },
  { id: 'done', title: 'Ready to play', need: 0,
    text: 'That is the core of the game. More strokes for later: Q flicks a short ball, F smashes a high one, E chops from far back, C lobs. Tab changes the camera, T calls your one timeout, H hides the key list, Esc pauses.',
    keys: [['Q', 'flick'], ['F', 'smash'], ['E', 'chop'], ['C', 'lob'], ['Tab', 'camera'], ['Esc', 'pause']] },
];

export class TutorialRun {
  step = 0;
  count = 0;
  fed = 0;
  private nextFeedAt = 1.2;
  private ringIdx = 0;
  private hitThisBall: { wing: 'fh' | 'bh'; stroke: string } | null = null;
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

  /** Floor rings for the movement step, around the player's end of the table. */
  rings(): { x: number; z: number }[] {
    const me = this.m.athletes[0], fh = me.fhX, z0 = me.side * TABLE.halfL;
    return [{ x: fh * 0.85, z: z0 + me.side * 0.6 }, { x: -fh * 0.9, z: z0 + me.side * 0.85 }, { x: 0.1 * fh, z: z0 + me.side * 1.6 }];
  }

  private enterStep() {
    this.count = 0; this.fed = 0; this.ringIdx = 0; this.servePrepared = false;
    this.nextFeedAt = this.m.time + 1.0;
    this.s.view.setFloorTarget(this.cur.id === 'move' ? this.rings()[0] : null);
    this.render();
  }

  private complete() {
    if (this.advanceAt > 0) return;
    this.s.hud?.shotFeedback('Well done', this.step + 1 < TUT_STEPS.length - 1 ? 'next: ' + TUT_STEPS[this.step + 1].title : 'lesson complete', true);
    this.advanceAt = this.m.time + 1.3;
    this.s.view.setFloorTarget(null);
  }

  update(_dt: number) {
    if (this.done) return;
    const m = this.m, st = this.cur;
    if (this.advanceAt > 0) {
      if (m.time >= this.advanceAt && m.phase !== 'rally' && m.phase !== 'toss') {
        this.advanceAt = -1;
        this.step++;
        this.enterStep();
      }
      return;
    }
    if (st.id === 'move') {
      const me = m.athletes[0], r = this.rings()[this.ringIdx];
      if (Math.hypot(me.pos.x - r.x, me.pos.z - r.z) < 0.27) {
        this.count++; this.ringIdx++;
        if (this.count >= st.need) this.complete();
        else { this.s.view.setFloorTarget(this.rings()[this.ringIdx]); this.s.hud?.shotFeedback('Good', `${this.count} / ${st.need}`, true); }
        this.render();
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
    if (st.feed && m.phase !== 'rally' && m.time >= this.nextFeedAt) this.feed(st);
  }

  private feed(st: TutStep) {
    const m = this.m, me = m.athletes[0];
    const f = st.feed!(this.fed, me.fhX, this.rng);
    const p0 = { x: this.rng.range(-0.2, 0.2), y: 1.0, z: -(TABLE.halfL + 0.25) };
    const sol = solveShot(p0, { x: f.x, z: f.z }, f.speed, f.top, 0, 'rally', -1, 0.06);
    const b: BallState = { p: p0, v: sol.v, w: spinFrom(f.top, 0, sol.v.x, sol.v.z) };
    const coach = m.athletes[1];
    coach.swing = { stroke: f.top < 0 ? 'push' : 'drive', wing: 'fh', power: 0.5, t0: m.time - 0.12, tContact: m.time, tEnd: m.time + 0.3, contactDone: true, hit: true, aimPoint: null, target: { x: f.x, z: f.z }, manualOpen: 0 };
    m.feedBall(1, b, 0.1);
    this.fed++;
    this.hitThisBall = null;
  }

  onEvent(e: MatchEvent) {
    if (this.done || this.advanceAt > 0) return;
    const m = this.m, st = this.cur;
    if (e.type === 'hit' && e.who === 0) this.hitThisBall = { wing: e.shot.wing, stroke: e.shot.stroke };
    if (st.id === 'serve') {
      if (e.type === 'point') {
        if (e.rec.winner === 0) { this.count++; this.s.hud?.shotFeedback('Good serve', `${this.count} / ${st.need}`, true); }
        else this.s.hud?.shotFeedback('Fault', e.rec.reason === 'tossFault' ? 'strike the ball before it falls below the table' : 'the serve must bounce once on each side', false);
        if (this.count >= st.need) this.complete();
        this.render();
      }
      return;
    }
    if (!st.feed) return;
    if (e.type === 'bounce' && e.side === -1 && m.lastHitter === 0 && this.hitThisBall) {
      const h = this.hitThisBall;
      const ok = st.counts === 'any' || (st.counts === 'push' ? h.stroke === 'push' : h.wing === st.counts);
      if (ok) { this.count++; this.s.hud?.shotFeedback('Good', `${this.count} / ${st.need}`, true); }
      else this.s.hud?.shotFeedback('On the table — but', st.counts === 'push' ? 'use a push (right mouse button)' : st.counts === 'fh' ? 'play it with your forehand: move so the ball comes to your forehand side' : 'play it with your backhand: move so it meets you in front of your body', false);
      this.hitThisBall = null;
      if (this.count >= st.need) this.complete();
      this.render();
    }
    if (e.type === 'point') this.nextFeedAt = m.time + 0.7;
  }

  render() {
    const st = this.cur;
    const hud: TutorialHud = {
      step: Math.min(this.step + 1, TUT_STEPS.length), total: TUT_STEPS.length, title: st.title, text: st.text, keys: st.keys,
      progress: st.need ? `${Math.min(this.count, st.need)} / ${st.need}` : '', done: st.id === 'done',
    };
    this.s.tutorialHud = hud;
  }
}
