// Keyboard, mouse and gamepad -> HumanInput. Context-sensitive: the same keys select serves
// while you are serving and play strokes during the rally.

import { HumanInput } from '../engine/human';
import { ServeSpin, StrokeType, SERVE_STYLES } from '../engine/types';
import { TABLE } from '../engine/physics';
import { clamp } from '../engine/math';

export interface InputContext {
  /** 'serve' while the human holds the ball / has tossed it, 'rally' during play, 'idle' otherwise */
  mode(): 'serve' | 'rally' | 'idle';
  setAimFromNdc(nx: number, ny: number): { x: number; z: number };
  setAimWorld(a: { x: number; z: number }): void;
  onPause(): void;
  onTimeout(): void;
  onCamera(): void;
  onHelp(): void;
  onSpinGuess?(k: number): void;
}

export const STROKE_KEYS: { key: string; stroke: StrokeType; power: number; label: string }[] = [
  { key: 'LMB', stroke: 'loop', power: -1, label: 'Loop (hold = power)' },
  { key: 'RMB', stroke: 'push', power: 0.5, label: 'Push' },
  { key: 'Space', stroke: 'block', power: 0.4, label: 'Block' },
  { key: 'R', stroke: 'drive', power: 0.7, label: 'Drive / counter' },
  { key: 'Q', stroke: 'flick', power: 0.7, label: 'Flick' },
  { key: 'F', stroke: 'smash', power: 1, label: 'Smash' },
  { key: 'E', stroke: 'chop', power: 0.5, label: 'Chop' },
  { key: 'C', stroke: 'lob', power: 0.6, label: 'Lob / fish' },
];

const KEY_STROKE: Record<string, { stroke: StrokeType; power: number }> = {
  KeyR: { stroke: 'drive', power: 0.7 }, KeyQ: { stroke: 'flick', power: 0.7 }, KeyF: { stroke: 'smash', power: 1 },
  KeyE: { stroke: 'chop', power: 0.5 }, KeyC: { stroke: 'lob', power: 0.6 }, Space: { stroke: 'block', power: 0.4 },
};

export const SERVE_KEYS: ServeSpin[] = ['back', 'top', 'side', 'sideBack', 'sideTop', 'noSpin'];

export class InputManager {
  keys = new Set<string>();
  charging: { t0: number } | null = null;
  chargeLevel = 0;
  private ndc = { x: 0, y: 0 };
  private padPrev: boolean[] = [];
  private padAim = { x: 0, z: -1 };
  private usingPad = false;
  private disposers: (() => void)[] = [];
  enabled = true;

  constructor(public el: HTMLElement, public inp: HumanInput, public ctx: InputContext) {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, type: K, fn: (e: WindowEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      t.addEventListener(type, fn as EventListener, opts);
      this.disposers.push(() => t.removeEventListener(type, fn as EventListener, opts));
    };
    on(window, 'keydown', e => this.keyDown(e));
    on(window, 'keyup', e => { this.keys.delete(e.code); if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.inp.sprint = false; });
    on(window, 'blur', () => { this.keys.clear(); this.charging = null; });
    on(el, 'mousemove', e => { this.usingPad = false; this.ndc.x = (e.clientX / window.innerWidth) * 2 - 1; this.ndc.y = -(e.clientY / window.innerHeight) * 2 + 1; });
    on(el, 'mousedown', e => this.mouseDown(e));
    on(window, 'mouseup', e => this.mouseUp(e));
    on(el, 'contextmenu', e => e.preventDefault());
    on(el, 'wheel', e => { if (!this.enabled) return; this.adjustAngle(e.deltaY < 0 ? 2 : -2); e.preventDefault(); }, { passive: false });
  }

  dispose() { this.disposers.forEach(d => d()); }

  private adjustAngle(d: number) { this.inp.openDeg = clamp(this.inp.openDeg + d, -24, 24); }

  private keyDown(e: KeyboardEvent) {
    if (!this.enabled) return;
    if (e.repeat && !['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) return;
    this.keys.add(e.code);
    const mode = this.ctx.mode();
    if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); this.ctx.onPause(); return; }
    if (e.code === 'Tab') { e.preventDefault(); this.ctx.onCamera(); return; }
    if (e.code === 'KeyT') { this.ctx.onTimeout(); return; }
    if (e.code === 'KeyH') { this.ctx.onHelp(); return; }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.inp.sprint = true;
    const digit = /^Digit([1-6])$/.exec(e.code);
    if (mode === 'serve') {
      if (digit) { this.inp.serveSpin = SERVE_KEYS[+digit[1] - 1]; return; }
      if (e.code === 'KeyZ') { this.inp.serveLength = this.inp.serveLength === 'long' ? 'half' : 'short'; return; }
      if (e.code === 'KeyX') { this.inp.serveLength = this.inp.serveLength === 'short' ? 'half' : 'long'; return; }
      if (e.code === 'KeyV') { this.inp.serveStyle = SERVE_STYLES[(SERVE_STYLES.indexOf(this.inp.serveStyle) + 1) % SERVE_STYLES.length]; return; }
      if (e.code === 'Space') { e.preventDefault(); this.inp.queue.push({ kind: 'serve' }); return; }
      return;
    }
    if (digit && this.ctx.onSpinGuess) { this.ctx.onSpinGuess(+digit[1]); return; }
    if (e.code === 'KeyZ') { this.adjustAngle(-3); return; }
    if (e.code === 'KeyX') { this.adjustAngle(3); return; }
    const ks = KEY_STROKE[e.code];
    if (ks && mode === 'rally') { e.preventDefault(); this.inp.queue.push({ kind: 'stroke', stroke: ks.stroke, power: ks.power }); }
  }

  private mouseDown(e: MouseEvent) {
    if (!this.enabled) return;
    const mode = this.ctx.mode();
    if (mode === 'serve') { if (e.button === 0) this.inp.queue.push({ kind: 'serve' }); return; }
    if (mode !== 'rally' && mode !== 'idle') return;
    if (e.button === 0) this.charging = { t0: performance.now() };
    if (e.button === 2 && mode === 'rally') this.inp.queue.push({ kind: 'stroke', stroke: 'push', power: 0.5 });
  }

  private mouseUp(e: MouseEvent) {
    if (e.button !== 0 || !this.charging) return;
    const p = this.chargeLevel;
    this.charging = null; this.chargeLevel = 0;
    if (this.enabled && this.ctx.mode() === 'rally') this.inp.queue.push({ kind: 'stroke', stroke: 'loop', power: p });
  }

  /** per frame */
  update(dt: number) {
    if (!this.enabled) { this.inp.moveX = 0; this.inp.moveY = 0; return; }
    const k = this.keys;
    let mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let my = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    if (this.charging) this.chargeLevel = clamp(0.35 + (performance.now() - this.charging.t0) / 1000 * 1.3, 0.35, 1);

    // gamepad (standard mapping)
    const pad = navigator.getGamepads ? [...navigator.getGamepads()].find(p => p && p.connected) : null;
    if (pad) {
      const dz = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);
      const lx = dz(pad.axes[0] ?? 0), ly = dz(pad.axes[1] ?? 0), rx = dz(pad.axes[2] ?? 0), ry = dz(pad.axes[3] ?? 0);
      if (lx || ly) { mx = lx; my = -ly; }
      if (rx || ry) {
        this.usingPad = true;
        this.padAim.x = clamp(this.padAim.x + rx * dt * 1.6, -TABLE.halfW + 0.05, TABLE.halfW - 0.05);
        this.padAim.z = clamp(this.padAim.z + ry * dt * 1.6, -TABLE.halfL + 0.05, -0.15);
      }
      const pressed = (i: number) => !!pad.buttons[i]?.pressed;
      const edge = (i: number) => pressed(i) && !this.padPrev[i];
      const mode = this.ctx.mode();
      this.inp.sprint = pressed(7) || k.has('ShiftLeft') || k.has('ShiftRight');
      if (mode === 'serve') {
        if (edge(0)) this.inp.queue.push({ kind: 'serve' });
        if (edge(14)) this.inp.serveSpin = SERVE_KEYS[(SERVE_KEYS.indexOf(this.inp.serveSpin) + 5) % 6];
        if (edge(15)) this.inp.serveSpin = SERVE_KEYS[(SERVE_KEYS.indexOf(this.inp.serveSpin) + 1) % 6];
        if (edge(12)) this.inp.serveLength = this.inp.serveLength === 'short' ? 'half' : 'long';
        if (edge(13)) this.inp.serveLength = this.inp.serveLength === 'long' ? 'half' : 'short';
      } else if (mode === 'rally') {
        if (pressed(0) && !this.padPrev[0]) this.charging = { t0: performance.now() };
        if (!pressed(0) && this.padPrev[0] && this.charging) { this.inp.queue.push({ kind: 'stroke', stroke: 'loop', power: this.chargeLevel }); this.charging = null; this.chargeLevel = 0; }
        if (edge(2)) this.inp.queue.push({ kind: 'stroke', stroke: 'push', power: 0.5 });
        if (edge(1)) this.inp.queue.push({ kind: 'stroke', stroke: 'block', power: 0.4 });
        if (edge(3)) this.inp.queue.push({ kind: 'stroke', stroke: 'smash', power: 1 });
        if (edge(4)) this.inp.queue.push({ kind: 'stroke', stroke: 'flick', power: 0.7 });
        if (edge(5)) this.inp.queue.push({ kind: 'stroke', stroke: 'drive', power: 0.7 });
        if (edge(6)) this.inp.queue.push({ kind: 'stroke', stroke: 'chop', power: 0.5 });
        if (edge(12)) this.adjustAngle(3);
        if (edge(13)) this.adjustAngle(-3);
      }
      if (edge(9)) this.ctx.onPause();
      if (edge(8)) this.ctx.onCamera();
      this.padPrev = pad.buttons.map(b => b.pressed);
    }

    const m = Math.hypot(mx, my);
    if (m > 1) { mx /= m; my /= m; }
    this.inp.moveX = mx; this.inp.moveY = my;
    if (this.usingPad) {
      this.inp.aim = { ...this.padAim };
      this.ctx.setAimWorld(this.padAim);
    } else this.inp.aim = this.ctx.setAimFromNdc(this.ndc.x, this.ndc.y);
  }
}
