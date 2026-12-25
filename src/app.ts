// Application shell: owns the arena, the active match session and the frame loop.

import { Arena } from './render/arena';
import { MatchSession, SessionConfig, SessionHooks } from './game/session';
import { save, persist } from './game/state';
import { STORY, npcProfile, FIELD } from './game/roster';
import { sfx } from './audio/sfx';
import { umpire } from './audio/umpire';
import { Rng } from './engine/math';

type FrameHook = (dt: number) => void;

class App {
  arena!: Arena;
  session: MatchSession | null = null;
  hudRoot!: HTMLElement;
  private last = 0;
  private frameHooks = new Set<FrameHook>();
  private demoSeed = 1;
  fps = 60;
  private fpsAcc = 0; private fpsN = 0;

  init() {
    const canvas = document.getElementById('gl') as HTMLCanvasElement;
    this.hudRoot = document.getElementById('hud-root')!;
    this.arena = new Arena(canvas, { shadows: save.settings.shadows, crowd: save.settings.crowd });
    window.addEventListener('resize', () => this.arena.resize());
    sfx.volume = save.settings.volume; sfx.musicVolume = save.settings.music; this.setVoice();
    requestAnimationFrame(t => this.frame(t));
  }

  onFrame(fn: FrameHook) { this.frameHooks.add(fn); return () => this.frameHooks.delete(fn); }

  private frame(t: number) {
    const dt = this.last ? Math.min(0.1, (t - this.last) / 1000) : 1 / 60;
    this.last = t;
    this.fpsAcc += dt; this.fpsN++;
    if (this.fpsAcc > 1) { this.fps = this.fpsN / this.fpsAcc; this.fpsAcc = 0; this.fpsN = 0; }
    try {
      this.session?.update(dt);
      for (const f of this.frameHooks) f(dt);
      this.arena.render();
    } catch (e) {
      console.error(e);
    }
    requestAnimationFrame(tt => this.frame(tt));
  }

  /** AI vs AI exhibition rally behind the menus. */
  startDemo() {
    if (this.session?.cfg.demo) return;
    this.endSession();
    const rng = new Rng(Date.now() & 0xffff);
    const pool = [STORY.zhao, STORY.ren, STORY.kai, ...FIELD.slice(0, 12)];
    const a = rng.pick(pool);
    let b = rng.pick(pool);
    while (b.id === a.id) b = rng.pick(pool);
    const cfg: SessionConfig = {
      me: npcProfile(a), opp: npcProfile(b), format: { bestOf: 5, pointsPerGame: 11 }, seed: this.demoSeed++ * 7919, aiLevel: 1, title: 'Exhibition', demo: true,
    };
    this.session = new MatchSession(this.arena, cfg, save.settings, {
      onEnd: () => { this.session = null; this.startDemo(); },
    });
    this.session.drawScreen();
  }

  startMatch(cfg: SessionConfig, hooks: SessionHooks): MatchSession {
    this.endSession();
    sfx.stopMusic();
    this.session = new MatchSession(this.arena, cfg, save.settings, hooks, this.hudRoot);
    this.session.drawScreen();
    return this.session;
  }

  endSession() {
    umpire.quiet();
    if (this.session) { this.session.dispose(); this.session = null; }
  }

  private setVoice() { umpire.on = save.settings.voice; umpire.volume = Math.min(1, save.settings.volume * 1.2); if (!umpire.on) umpire.quiet(); }

  applySettings() {
    const s = save.settings;
    this.arena.setShadows(s.shadows);
    sfx.setVolume(s.volume); sfx.setMusicVolume(s.music); this.setVoice();
    if (this.session) { this.session.view.opts.spinVision = s.spinVision; this.session.view.opts.showLanding = s.showLanding; this.session.inp.assists = { ...(this.session.cfg.assists ?? s.assists) }; }
    persist();
  }
}

export const app = new App();
