// A playable match: engine + 3D view + HUD + input + sound + the live win-probability model.

import { MatchEngine, MatchEvent, PointRecord, Controller } from '../engine/match';
import { HumanController, newHumanInput, HumanInput, Assists } from '../engine/human';
import { AIController, Brain } from '../engine/ai';
import { AthleteProfile, StrokeType, STROKE_LABEL, RUBBER_TYPE_LABEL } from '../engine/types';
import { MatchFormat, PlayerIdx } from '../engine/rules';
import { matchProb, priorFromRatings, posterior } from '../engine/winprob';
import { Arena } from '../render/arena';
import { MatchView, CameraMode } from '../render/view';
import { Hud } from '../ui/hud';
import { InputManager } from '../ui/input';
import { sfx } from '../audio/sfx';
import { umpire } from '../audio/umpire';
import { GENTLE, PACE, Settings } from './state';
import { computeStats, MatchStats } from './analytics';
import { clamp } from '../engine/math';

export interface SessionConfig {
  me: AthleteProfile; opp: AthleteProfile;
  format: MatchFormat; seed: number;
  aiLevel: number; brain?: Brain;
  title: string;
  practice?: boolean;
  /** demo: both players are AI, no HUD/input */
  demo?: boolean;
  oppController?: Controller;
  meController?: Controller;
  firstServer?: PlayerIdx;
  /** overrides for guided modes (tutorial): game speed and assists, without touching the saved settings */
  tempo?: number;
  assists?: Assists;
}

/** What the Learn-to-Play lesson shows on screen. */
export interface TutorialHud { step: number; total: number; title: string; text: string; keys: [string, string][]; progress: string; done: boolean }

export interface SessionResult { won: boolean; m: MatchEngine; points: PointRecord[]; winProb: number[]; stats: MatchStats; aborted: boolean; cfg: SessionConfig }

export interface SessionHooks {
  onEnd?(r: SessionResult): void;
  onPause?(): void;
  onTimeout?(): void;
  onEvent?(e: MatchEvent): void;
  onSpinGuess?(k: number): void;
  /** called every frame with game-time dt (drills) */
  onUpdate?(dt: number): void;
}

const CAMS: CameraMode[] = ['behind', 'high', 'broadcast'];

/** What ended the rally, in plain words and by the Laws (seen from player 0). */
export function explainPoint(rec: PointRecord, opp: string): string {
  const winnerIsMe = rec.winner === 0, loser = winnerIsMe ? opp : 'You', last = rec.shots[rec.shots.length - 1];
  const shot = last ? STROKE_LABEL[last.stroke].toLowerCase() : 'ball', whose = winnerIsMe ? `${opp}'s ${shot}` : `Your ${shot}`;
  switch (rec.how) {
    case 'secondBounce': return rec.reason === 'ace' ? `Ace: the serve bounced twice before ${winnerIsMe ? opp : 'you'} reached it` : `Second bounce: ${loser} did not reach the ball`;
    case 'floor': return rec.reason === 'ace' ? `Ace: ${loser} did not touch the serve` : `${loser} did not return the ball`;
    case 'net': return `${whose} went into the net`;
    case 'long': return `${whose} was long: it missed the table`;
    case 'wide': return `${whose} was wide: it missed the table`;
    case 'side': return `${whose} hit the side of the table, not the top`;
    case 'ownCourt': return `${whose} bounced on ${winnerIsMe ? 'their' : 'your'} own half first`;
    case 'serveOwnMissed': return 'Service fault: the serve must bounce on the server\'s half first';
    case 'serveTwice': return 'Service fault: the ball bounced twice on the server\'s half';
    case 'serveOut': return 'Service fault: the serve missed the receiver\'s half';
    case 'toss': return 'Service fault: the ball was not struck';
  }
}

export class MatchSession {
  m: MatchEngine;
  view: MatchView;
  hud: Hud | null = null;
  input: InputManager | null = null;
  inp: HumanInput;
  hc: HumanController | null = null;
  ai: Controller;
  winProb: number[] = [];
  paused = false;
  ended = false;
  private endTimer = -1;
  private prior: { pa: number; pb: number };
  private lastOppStroke: { stroke: StrokeType; rubber: string; type: string } | null = null;
  private camIdx = 0;
  private time = 0;
  timeoutPending = false;
  drillHud: { title: string; score: string; sub: string } | null = null;
  tutorialHud: TutorialHud | null = null;
  private unsub: () => void;

  constructor(public arena: Arena, public cfg: SessionConfig, public settings: Settings, public hooks: SessionHooks = {}, hudRoot?: HTMLElement) {
    this.inp = newHumanInput();
    this.inp.assists = { ...(cfg.assists ?? settings.assists) };
    if (cfg.demo) {
      const a = new AIController({ level: 1, seed: cfg.seed + 1 });
      this.ai = cfg.oppController ?? new AIController({ level: 1, seed: cfg.seed + 2 });
      this.m = new MatchEngine(cfg.me, cfg.opp, cfg.meController ?? a, this.ai, { format: cfg.format, seed: cfg.seed, practice: cfg.practice, firstServer: cfg.firstServer });
    } else {
      this.hc = new HumanController(this.inp);
      this.ai = cfg.oppController ?? new AIController({ level: cfg.aiLevel, brain: cfg.brain, seed: cfg.seed + 7, pace: PACE[this.inp.assists.mode], gentle: GENTLE[this.inp.assists.mode] });
      this.m = new MatchEngine(cfg.me, cfg.opp, cfg.meController ?? this.hc, this.ai, { format: cfg.format, seed: cfg.seed, practice: cfg.practice, firstServer: cfg.firstServer });
    }
    this.camIdx = Math.max(0, CAMS.indexOf(settings.camera));
    this.view = new MatchView(arena, this.m, { spinVision: settings.spinVision, showLanding: settings.showLanding, camera: cfg.demo ? 'orbit' : CAMS[this.camIdx] });
    this.view.snapCamera();
    this.prior = priorFromRatings(cfg.me.rating, cfg.opp.rating);
    if (!cfg.practice) this.winProb.push(this.computeWinProb());

    if (!cfg.demo && hudRoot) {
      this.hud = new Hud(hudRoot, this.m, !!cfg.practice);
      const canvas = arena.renderer.domElement;
      this.input = new InputManager(canvas, this.inp, {
        mode: () => {
          const m = this.m;
          if ((m.phase === 'serveWait' || m.phase === 'toss') && m.score.server === 0) return 'serve';
          return m.phase === 'rally' ? 'rally' : 'idle';
        },
        setAimFromNdc: (nx, ny) => this.view.setAimFromNdc(nx, ny),
        setAimWorld: a => this.view.setAimWorld(a),
        onPause: () => this.hooks.onPause?.(),
        onTimeout: () => this.requestTimeout(),
        onCamera: () => { this.camIdx = (this.camIdx + 1) % CAMS.length; this.view.opts.camera = CAMS[this.camIdx]; this.settings.camera = CAMS[this.camIdx]; },
        onCelebrate: () => { this.m.celebrate(0); },
        onHelp: () => { this.settings.showControls = !this.settings.showControls; },
        onSpinGuess: this.hooks.onSpinGuess ? k => this.hooks.onSpinGuess!(k) : undefined,
      });
    }
    this.unsub = this.m.on(e => this.onEvent(e));
    if (this.hud) this.hud.message(cfg.title, `${cfg.me.name} vs ${cfg.opp.name}`, 'big', 2.6);
  }

  computeWinProb(): number {
    const pts = this.m.points;
    let sw = 0, sn = 0, rw = 0, rn = 0;
    for (const p of pts) {
      if (p.server === 0) { sn++; if (p.winner === 0) sw++; } else { rn++; if (p.winner === 0) rw++; }
    }
    const post = posterior(this.prior, sw, sn, rw, rn);
    const sc = this.m.score;
    return matchProb(clamp(post.pa, 0.05, 0.95), clamp(post.pb, 0.05, 0.95), { games: [sc.games[0], sc.games[1]], points: [sc.points[0], sc.points[1]], format: sc.format, firstServer: sc.firstServer });
  }

  requestTimeout() {
    if (this.cfg.practice || this.m.score.timeoutsUsed[0] || this.m.phase === 'matchOver') { this.hud?.message('No timeout available', '', 'bad', 1.2); return; }
    if (this.m.phase === 'rally' || this.m.phase === 'toss') { this.timeoutPending = true; this.hud?.message('Timeout requested', 'after this rally', 'info', 1.2); return; }
    this.m.score.timeoutsUsed[0] = true;
    this.timeoutPending = false;
    this.hooks.onTimeout?.();
  }

  private onEvent(e: MatchEvent) {
    const m = this.m;
    const demo = !!this.cfg.demo;
    const vol = demo ? 0.35 : 1;
    switch (e.type) {
      case 'serveReady': {
        const sc = m.score;
        if (!demo && !this.cfg.practice && !m.points.length && sc.points[0] + sc.points[1] === 0) umpire.score(0, 0, 0.3); // "love all"
        break;
      }
      case 'hit': {
        const sh = e.shot;
        const pr = m.athletes[e.who].profile, rub = sh.wing === 'fh' ? pr.fh : pr.bh;
        // how hard the racket meets the ball: from the speed it leaves with (3 m/s touch .. 20 m/s smash)
        sfx.hit(clamp((sh.speed - 3) / 17, 0, 1), sh.stroke === 'loop' || sh.stroke === 'chop' || sh.stroke === 'serve' || sh.stroke === 'lob', sh.contact, rub.type, pr.blade.speed, vol);
        if (e.who === 1) {
          const p = m.athletes[1].profile;
          const r = sh.stroke === 'serve' || sh.wing === 'fh' ? p.fh : p.bh;
          this.lastOppStroke = { stroke: sh.stroke, rubber: r.name, type: RUBBER_TYPE_LABEL[r.type] };
        }
        if (e.who === 0 && this.hud && sh.stroke !== 'serve') {
          const guided = this.inp.assists.mode !== 'pro';
          const ph = sh.phase === 'rising' ? 'Early' : sh.phase === 'peak' ? 'Top of bounce' : 'Late';
          const q = Math.round(sh.quality * 100);
          this.hud.shotFeedback(`${STROKE_LABEL[sh.stroke]} · ${sh.wing === 'fh' ? 'FH' : 'BH'}`, guided ? `${Math.round(this.hc!.lastPower * 100)}% power · ${Math.round(sh.speed * 3.6)} km/h` : `${ph} · contact ${q}% · ${sh.speed.toFixed(1)} m/s`, sh.quality > 0.55);
        }
        break;
      }
      case 'swing': if (!demo && e.who === 0 && e.stroke !== 'serve') sfx.whoosh(); break;
      case 'bounce': sfx.bounce(e.speed, e, vol); if (e.edge && this.hud) this.hud.message('EDGE!', '', 'info', 1); break;
      case 'net': if (!demo) sfx.net(m.ball.p, e.cord); break;
      case 'floor': if (!demo) sfx.floor(e.speed, m.ball.p); break;
      case 'after': if (!demo) { if (e.surface === 'table') sfx.bounce(e.speed, m.ball.p, 0.8); else sfx.floor(e.speed, m.ball.p); } break;
      case 'whiff': if (this.hud && e.who === 0) this.hud.shotFeedback('Missed', this.inp.assists.mode === 'pro' ? 'swing timing or position' : 'just out of reach', false); break;
      case 'let': if (this.hud) { this.hud.message('LET', 'the serve touched the net — replay', 'info', 1.6); if (!demo) umpire.say(['let'], 0.2); } break;
      case 'point': {
        if (!this.cfg.practice) this.winProb.push(this.computeWinProb());
        const rec = e.rec;
        const level = clamp(0.25 + rec.shots.length * 0.07 + rec.pressure * 0.5, 0, 1);
        if (!demo && !this.cfg.practice) sfx.applause(level * (rec.winner === 0 ? 0.5 : 0.35));
        if (this.hud && !this.cfg.practice) {
          const sc = m.score;
          const who = rec.winner === 0 ? 'POINT' : `POINT ${m.athletes[1].profile.short}`;
          const gameOrMatch = m.phase === 'matchOver' || sc.matchOver;
          if (!gameOrMatch) {
            const sub = explainPoint(rec, m.athletes[1].profile.name.split(' ')[0]);
            const flags: string[] = [];
            if (sc.isMatchPoint(0)) flags.push('MATCH POINT'); else if (sc.isMatchPoint(1)) flags.push(`MATCH POINT ${m.athletes[1].profile.short}`);
            else if (sc.isGamePoint(0)) flags.push('GAME POINT'); else if (sc.isGamePoint(1)) flags.push(`GAME POINT ${m.athletes[1].profile.short}`);
            this.hud.message(flags[0] ?? who, flags.length ? `${who} — ${sub}` : sub, rec.winner === 0 ? 'good' : 'bad', 2.2);
          }
          if (sc.points[0] + sc.points[1] > 0) {
            // server's score first; a service fault is called before the score
            const sv = sc.server, fault = rec.reason === 'serveFault' || rec.reason === 'tossFault';
            umpire.score(sc.points[sv], sc.points[1 - sv], 0.55, fault ? ['fault'] : []);
          }
        }
        if (this.timeoutPending) setTimeout(() => this.requestTimeout(), 900);
        this.drawScreen();
        break;
      }
      case 'game': {
        if (this.hud && !m.score.matchOver) {
          const p = m.athletes[e.winner].profile;
          this.hud.message(`GAME ${e.winner === 0 ? 'YOU' : p.short}`, `${e.games[0]}-${e.games[1]} in games · ${e.history.map(g => g.join('-')).join(', ')}`, e.winner === 0 ? 'good' : 'bad', 2.6);
          const g = e.history[e.history.length - 1];
          umpire.say(['game', `${g[e.winner]}-${g[1 - e.winner]}`], 0.5);
        }
        break;
      }
      case 'celebrate':
        if (!demo) sfx.applause(e.who === 0 ? 1 : 0.5);
        if (e.who === 0 && this.endTimer > 0) this.endTimer = Math.max(this.endTimer, 3); // after match point: enjoy it first
        break;
      case 'changeEnds': if (!demo) umpire.also('ends'); if (this.hud) this.hud.message('CHANGE OF ENDS', 'deciding game — 5 points reached', 'info', 2); break;
      case 'match': {
        const won = e.winner === 0;
        if (this.hud) {
          this.hud.message(won ? 'VICTORY' : 'DEFEAT', `${m.score.history.map(g => g.join('-')).join('  ')}`, won ? 'good' : 'bad', 4);
          umpire.say(['match'], 0.5);
          sfx.applause(won ? 1 : 0.5);
        }
        this.arena.cheer(1);
        this.endTimer = 3.2;
        break;
      }
    }
    this.hooks.onEvent?.(e);
  }

  /** Big arena screen: score + win-probability trace. */
  drawScreen() {
    const m = this.m;
    const [a, b] = m.athletes;
    const wp = this.winProb;
    this.arena.drawScreen((x, w, h) => {
      x.fillStyle = '#050a14'; x.fillRect(0, 0, w, h);
      x.font = '700 54px Bahnschrift, Segoe UI, sans-serif'; x.textBaseline = 'middle';
      const sc = m.score;
      const row = (y: number, name: string, g: number, p: number, col: string, srv: boolean) => {
        x.fillStyle = col; x.fillRect(30, y - 34, 10, 68);
        x.fillStyle = '#e2e8f0'; x.textAlign = 'left'; x.fillText(name.toUpperCase(), 60, y);
        x.fillStyle = '#94a3b8'; x.textAlign = 'right'; x.fillText(String(g), 640, y);
        x.fillStyle = '#ffffff'; x.fillText(String(p), 740, y);
        if (srv) { x.fillStyle = '#fbbf24'; x.beginPath(); x.arc(560, y, 9, 0, 7); x.fill(); }
      };
      row(110, a.profile.short, sc.games[0], sc.points[0], '#22d3ee', sc.server === 0);
      row(210, b.profile.short, sc.games[1], sc.points[1], '#f43f5e', sc.server === 1);
      // win probability panel
      x.fillStyle = '#0b1324'; x.fillRect(780, 40, 220, 300);
      x.font = '600 20px Bahnschrift, Segoe UI, sans-serif'; x.fillStyle = '#94a3b8'; x.textAlign = 'left'; x.fillText('WIN PROBABILITY', 795, 64);
      if (wp.length) {
        x.font = '700 64px Bahnschrift, Segoe UI, sans-serif'; x.fillStyle = '#22d3ee'; x.fillText(`${Math.round(wp[wp.length - 1] * 100)}%`, 795, 120);
        x.strokeStyle = '#22d3ee'; x.lineWidth = 3; x.beginPath();
        const n = Math.max(2, wp.length);
        wp.forEach((v, i) => { const px = 795 + (i / (n - 1)) * 190, py = 320 - v * 160; i ? x.lineTo(px, py) : x.moveTo(px, py); });
        x.stroke();
        x.strokeStyle = 'rgba(255,255,255,0.2)'; x.lineWidth = 1; x.beginPath(); x.moveTo(795, 240); x.lineTo(985, 240); x.stroke();
      }
      x.font = '500 26px Bahnschrift, Segoe UI, sans-serif'; x.fillStyle = '#64748b'; x.textAlign = 'left';
      x.fillText(sc.history.map(g => `${g[0]}-${g[1]}`).join('   ') || this.cfg.title.toUpperCase(), 60, 300);
    });
  }

  update(dtReal: number) {
    if (this.paused || this.ended) return;
    const tempo = this.cfg.demo ? 0.85 : this.cfg.tempo ?? this.settings.tempo;
    const dt = Math.min(dtReal, 0.1) * tempo;
    this.time += dt;
    this.inp.tempo = tempo;
    this.input?.update(dtReal);
    this.m.update(dt);
    this.hooks.onUpdate?.(dt);
    const showRet = !this.cfg.demo && (this.m.phase === 'rally' || ((this.m.phase === 'serveWait' || this.m.phase === 'toss') && this.m.score.server === 0));
    const guided = this.inp.assists.mode !== 'pro', pointer = !guided || !!this.input?.pointer;
    let reticle = showRet && pointer;
    if (this.hc) {
      const shot = this.hc.shot, serving = this.m.phase === 'serveWait' && this.m.score.server === 0;
      const show = guided && showRet && (serving || !!shot || this.m.lastHitter !== 0);
      this.view.setLanes(show && !pointer, shot ? shot.lane : null, !!shot, dtReal);
      if (reticle) this.view.setTarget(shot?.aim ?? this.inp.aim, !!shot?.aim && !shot.held);
      if (guided && !show) reticle = false;
    }
    this.view.update(this.time, dt, reticle);
    this.arena.update(this.time, dt);
    if (this.hud) {
      this.hud.update({
        m: this.m, hc: this.hc, inp: this.inp, charge: this.input?.chargeLevel ?? 0, pointer: this.input?.pointer ? this.input.px : null, winProb: this.winProb, title: this.cfg.title,
        lastOppStroke: this.lastOppStroke, showControls: this.settings.showControls, drill: this.drillHud, tutorial: this.tutorialHud,
      }, dtReal);
    }
    if (this.endTimer > 0) {
      this.endTimer -= dtReal;
      if (this.endTimer <= 0) this.finish(false);
    }
  }

  finish(aborted: boolean) {
    if (this.ended) return;
    this.ended = true;
    const r: SessionResult = { won: this.m.score.matchWinner === 0, m: this.m, points: this.m.points, winProb: this.winProb, stats: computeStats(this.m.points, 0), aborted, cfg: this.cfg };
    this.hooks.onEnd?.(r);
  }

  setPaused(p: boolean) { this.paused = p; if (this.input) this.input.enabled = !p; if (p && this.input) this.input.charging = null; }

  dispose() {
    this.unsub();
    this.input?.dispose();
    this.hud?.destroy();
    this.view.dispose();
  }
}
