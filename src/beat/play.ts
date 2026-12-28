// One run of a level: keeps ball, bodies, song and keys on the same beat.

import * as THREE from 'three';
import { app } from '../app';
import { sfx } from '../audio/sfx';
import { HumanPose, createHumanPose } from '../render/human';
import { clamp, smooth } from '../engine/math';
import { clear, h } from '../ui/dom';
import { HeroView as AnimeView, CAST } from './hero';
import type { Cast, Mood } from './cast';
import { Dancer } from './dancer';
import { Level } from './level';
import { Music, songOf } from './music';
import { Grade, Key, Mode, Note, RuleEvent, Run, keyOf } from './rules';
import { KEY_COLOR, KEY_GLYPH, Stage, placeOf } from './stage';
import { levelPlace } from './place';
import { Memory, memoriesOf } from './memory';
import { Poser } from './poses';

export interface PlayHooks { onEnd(run: Run, won: boolean): void; onPause(): void }
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const KEYS: Record<string, Key> = { ArrowLeft: 'left', KeyA: 'left', KeyF: 'left', ArrowRight: 'right', KeyD: 'right', KeyJ: 'right', ArrowDown: 'down', KeyS: 'down', ArrowUp: 'up', KeyW: 'up', Space: 'hop' };
const SAY: Record<Grade, string> = { perfect: 'PERFECT', great: 'GREAT', ok: 'OK', miss: 'MISS', wrong: 'WRONG KEY' };

/** Time as you hear it. The audio clock is exact but moves in small jumps; the screen clock is smooth. */
export class Clock {
  private off = 0; private set = false; constructor(private ctx: AudioContext | null) {}
  now(p = performance.now()): number { const s = p / 1000, c = this.ctx; if (!c || c.state !== 'running') { return s + this.off; } const e = c.currentTime - s - this.off; if (!this.set || Math.abs(e) > 0.06) { this.off += e; this.set = true; } else this.off += e * 0.04; return s + this.off; }
  /** the same clock at an earlier moment, without correcting it */
  at(p: number): number { return p / 1000 + this.off; }
  get latency(): number { const c = this.ctx as (AudioContext & { outputLatency?: number }) | null; return c ? clamp((c.outputLatency || 0) + (c.baseLatency || 0), 0, 0.25) : 0; }
}

export interface PlayOptions { /** position in the list of levels */ index: number; bare: boolean; music: number; offset: number; lite: boolean; flashes: boolean; rumble: boolean; memories: boolean }
const PAD: [number, Key][] = [[14, 'left'], [2, 'left'], [15, 'right'], [1, 'right'], [13, 'down'], [0, 'down'], [12, 'up'], [3, 'up'], [4, 'hop'], [5, 'hop'], [6, 'hop'], [7, 'hop']];

export class BeatPlay {
  run!: Run; paused = false; readonly stage: Stage; private me: AnimeView; private op: AnimeView; private dm: Dancer; private dop: Dancer; private music!: Music; private clock: Clock;
  private origin = 0; private idx = -1; private bounced = -1; private X = [createHumanPose(), createHumanPose()] as [HumanPose, HumanPose]; private b = v3();
  /** the picture may run a blink ahead of or behind the song, so that ball and rubber meet when YOU press */
  private warp = 0; private early = -1; private touched = -1; private holdT = 0; private closeT = 0; private impT = 0;
  private rig = 0; private rigT = 9; private from = { p: v3(), l: v3(), f: 60 }; private energy = 0; private endT = -1; private ended = false; private mood: Mood = 'calm'; private moodT = 0; private breakAt = 0; private warm = 0; private warmN = 0; private smoothN = 0;
  private el!: HTMLElement; private combo!: HTMLElement; private grade!: HTMLElement; private score!: HTMLElement; private hearts!: HTMLElement; private bar!: HTMLElement; private sprout!: HTMLElement; private pads!: HTMLElement; private big!: HTMLElement; private note!: HTMLElement; private off: (() => void)[] = []; private stop: () => void; private gradeT = 0; private touch = false; private mems: Memory[] = []; private fans: { v: AnimeView; p: Poser; x: number; z: number; k: number }[] = []; private padWas: boolean[] = []; private joy = 0;
  constructor(private root: HTMLElement, public L: Level, public mode: Mode, public foe: Cast, private opt: PlayOptions, private hooks: PlayHooks) {
    app.endSession(); sfx.ensure(); this.stage = new Stage(app.arena.renderer, levelPlace(L.raw.id), opt.lite, opt.flashes); app.arena.takeover = this.stage; this.clock = new Clock(sfx.ctx);
    this.me = new AnimeView(CAST.aren, L.raw.hands[0]); this.op = new AnimeView(foe, L.raw.hands[1]); this.stage.scene.add(this.me.group, this.op.group); this.dm = new Dancer(L, 0, this.me.dims, L.raw.hands[0]); this.dop = new Dancer(L, 1, this.op.dims, L.raw.hands[1]);
    if (!opt.lite) { // friends behind the boards, and what the players remember: all built before the first ball
      const who = ['milo', 'kaan', 'teo', 'henrik'].filter(k => k !== foe.id).slice(0, 3), at = [[-3.55, -0.9, 1], [3.6, -1.6, -1], [-3.7, -2.5, 1]]; who.forEach((k, i) => { const v = new AnimeView(CAST[k], 1, true, 0.5), p = new Poser(v.body.model); this.stage.scene.add(v.group); this.fans.push({ v, p, x: at[i][0], z: at[i][1], k: i }); }); if (opt.memories) this.mems = memoriesOf(opt.index).map(m => new Memory(m, L)); }
    this.stage.onMemory = t => { this.note.textContent = t; this.note.classList.remove('show'); void this.note.offsetWidth; this.note.classList.add('show'); };
    const on = (t: EventTarget, k: string, f: (e: any) => void, o?: AddEventListenerOptions) => { t.addEventListener(k, f, o); this.off.push(() => t.removeEventListener(k, f, o)); }, canvas = app.arena.renderer.domElement;
    on(window, 'keydown', e => { if (e.defaultPrevented || this.paused || this.ended) return; if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); this.hooks.onPause(); return; } const k = KEYS[e.code]; if (k) { e.preventDefault(); if (!e.repeat) this.press(k, false, e.timeStamp); } });
    on(canvas, 'pointerdown', e => { this.touch = true; this.press(e.clientX < innerWidth / 2 ? 'left' : 'right', true, e.timeStamp); });
    on(window, 'blur', () => { if (!this.paused && !this.ended) this.hooks.onPause(); });
    this.begin(mode); this.stop = app.onFrame(dt => this.frame(dt));
  }
  /** a new try in the same hall: nothing is built again, so nothing stutters */
  begin(mode: Mode) {
    this.mode = mode; const L = this.L, d = placeOf(L.raw.id); this.music?.stop(); this.el?.remove(); this.run = new Run(L, mode, e => this.onRule(e)); this.music = new Music(sfx.ctx!, sfx.master, songOf(this.opt.index), this.opt.music, this.opt.bare);
    this.el = h('div', { class: 'rb-hud', style: `--a:${d.a};--b:${d.b}` }, h('div', { class: 'rb-top' }, h('div', { class: 'rb-title' }, h('b', null, `${L.raw.a} – ${L.raw.b}`), h('span', null, `${L.raw.event} · ${mode.label}`)), this.score = h('div', { class: 'rb-score' }, '0'), this.hearts = h('div', { class: 'rb-hearts' })), h('div', { class: 'rb-bar' }, this.bar = h('i')), h('div', { class: 'rb-grow', title: 'Patience' }, h('span', null, 'Patience'), h('u', null, this.sprout = h('i'))),
      this.combo = h('div', { class: 'rb-combo' }), this.grade = h('div', { class: 'rb-grade' }), this.big = h('div', { class: 'rb-big' }), this.note = h('div', { class: 'rb-note' }), this.pads = h('div', { class: 'rb-pads' }));
    for (const k of ['left', 'down', 'up', 'right', 'hop'] as Key[]) if (k === 'left' || k === 'right' || (k === 'down' && mode.soft) || (k === 'up' && mode.power) || (k === 'hop' && mode.hop)) this.pads.append(h('div', { class: `rb-pad ${k}`, 'data-k': k, style: `--c:${KEY_COLOR[k]}` }, k === 'hop' ? 'SPACE' : KEY_GLYPH[k]));
    this.root.appendChild(this.el); this.drawHearts(); this.ended = false; this.endT = -1; this.energy = 0; this.mood = 'calm'; this.moodT = 0; this.rig = 0; this.rigT = 9; this.stage.mend(); this.stage.remember(null); this.paused = false; this.camOn = false; this.reset(); this.warm = 0; this.warmN = 0; this.smoothN = 0; this.camera(0, true);
  }
  /** practice on from the rally where the hearts ran out */
  goOn() { this.ended = false; this.endT = -1; this.music = new Music(sfx.ctx!, sfx.master, songOf(this.opt.index), this.opt.music, this.opt.bare); this.run.refill(); this.drawHearts(); this.paused = false; }
  /** everybody to his place for the next serve */
  private reset() { const R = this.run; this.idx = this.bounced = R.first - 1; this.warp = 0; this.early = this.touched = -1; this.holdT = 0; this.counted = 99; this.dm.hold = this.dop.hold = R.serveT; }
  private get lag() { return this.clock.latency + this.opt.offset; }
  /** song time that is being heard at clock time c */
  private song(c: number) { return (c - this.lag - this.origin) * this.mode.speed; }
  private startMusic() { this.music.start(this.L.spb / this.mode.speed, this.L.end / this.L.spb); }

  // ---------------------------------------------------------------- keys
  press(k: Key, any = false, stamp = performance.now()) {
    if (this.paused || this.ended || this.warm < 1) return; const pad = this.pads.querySelector<HTMLElement>(`[data-k=${k}]`); if (pad) { pad.classList.remove('hit'); void pad.offsetWidth; pad.classList.add('hit'); }
    const t = this.song(this.clock.at(Math.min(performance.now(), Math.max(stamp, performance.now() - 120)))); let g = this.run.press(k, any, this.run.t - t); if (g === null && any && this.mode.hop) g = this.run.press('hop', true, this.run.t - t);
  }
  private gamepad() { const g = navigator.getGamepads?.().find(p => p); if (!g) return; if (g.buttons[9]?.pressed && !this.padWas[9]) this.hooks.onPause(); this.padWas[9] = !!g.buttons[9]?.pressed; for (const [i, k] of PAD) { const d = !!g.buttons[i]?.pressed; if (d && !this.padWas[i]) this.press(k); this.padWas[i] = d; } }
  /** felt in the hand: phone and gamepad */
  private rumble(p: number) { if (!this.opt.rumble) return; if (this.touch) navigator.vibrate?.(Math.round(8 + 22 * p)); const g = navigator.getGamepads?.().find(q => q) as (Gamepad & { vibrationActuator?: { playEffect(t: string, o: object): Promise<unknown> } }) | null | undefined; void g?.vibrationActuator?.playEffect('dual-rumble', { duration: 40 + 70 * p, strongMagnitude: 0.25 + 0.75 * p, weakMagnitude: 0.8 })?.catch(() => undefined); }
  private onRule(e: RuleEvent) {
    const S = this.stage, H = this.L.hits;
    if (e.type === 'note') {
      const n = e.note, hit = H[n.hit], ok = e.grade !== 'miss' && e.grade !== 'wrong'; this.say(e.grade, n);
      if (ok && n.key === 'hop') { this.music.hop(); S.bounce(this.dm.ground.x, this.dm.ground.z, KEY_COLOR.hop); }
      else if (ok) { const pw = this.power(hit.i); this.music.duckHit(0.25 + 0.4 * pw); this.music.hit(hit.beat, clamp((hit.bounce?.x ?? 0) / 0.7, -1, 1), !hit.touch, e.grade === 'perfect' ? 1 : e.grade === 'great' ? 0.8 : 0.5); sfx.hit(clamp(hit.speed / 17, 0.2, 0.95), Math.abs(hit.top) > 150, hit.p, 'inverted', 1, 0.95); sfx.rubber(pw, clamp(Math.abs(hit.top) / 130, 0, 1), hit.p); this.rumble(pw); this.early = hit.i; this.setMood(pw > 0.7 ? 'shout' : 'fierce', 0.4);
        const strong = n.key === 'up' || pw > 0.72; if (strong && e.grade === 'perfect') { this.joy = 1; if (this.impT <= 0) { S.impact(v3(hit.p.x, hit.p.y, hit.p.z), placeOf(this.L.raw.id).a); this.impT = 2.2; } if (this.closeT <= 0) { S.closeUp(placeOf(this.L.raw.id).a, pw, hit.top, hit.fh, hit.p.x >= 0); this.closeT = 4.5; } } }
      this.combo.textContent = e.combo > 3 ? String(e.combo) : ''; this.combo.classList.toggle('hot', e.combo >= 20); this.score.textContent = this.run.score.toLocaleString('en-US'); if (ok) { this.combo.classList.remove('pop'); void this.combo.offsetWidth; this.combo.classList.add('pop'); }
      if (ok && [25, 50, 100].includes(e.combo)) { this.shout(`${e.combo} IN A ROW`, ''); this.joy = 2; }
    } else if (e.type === 'rush') { S.rushed(); this.grade.textContent = 'TOO SOON'; this.grade.className = 'rb-grade rush'; void this.grade.offsetWidth; this.grade.classList.add('show'); this.gradeT = 0.6;
    } else if (e.type === 'break') { this.breakAt = this.run.t; this.music.sink(); S.broke(); S.remember(null); this.drawHearts(); this.setMood('hurt', 9); this.rigTo(9); this.joy = -1; }
    else if (e.type === 'rewind') { this.origin = this.clock.now() - this.lag - e.to / this.mode.speed; this.reset(); this.startMusic(); this.music.rise(); S.mend(); this.setMood('fierce', 0.1); this.rigTo(this.run.phrase % 4); this.joy = 0; }
    else if (e.type === 'over') { this.endT = 0.9; this.music.stop(); this.shout('OUT OF HEARTS', ''); }
    else if (e.type === 'clear') { this.endT = 3.2; this.joy = 9; this.music.finale(); this.setMood('smile', 9); this.rigTo(8); S.remember(null); this.shout('RALLY WON', this.run.count.miss + this.run.count.wrong === 0 ? 'without a single miss' : ''); sfx.applause(1); }
    else if (e.type === 'phrase') { this.rigTo(e.n % 4); const P = this.L.raw.phrases, N = P.length, a = Math.max(1, Math.round(N * 0.3)), b = Math.max(a + 1, Math.round(N * 0.7)), m = e.n === a ? this.mems[0] : e.n === b ? this.mems[1] : undefined; if (m) S.remember(m, Math.min(9, (this.L.end - this.run.t) / this.mode.speed - 3)); }
  }
  private power(i: number) { const q = this.L.hits[i]; return q.touch ? 0.14 : clamp((q.speed - 5) / 10, 0.3, 1); }
  private drawHearts() { clear(this.hearts); for (let i = 0; i < this.mode.hearts; i++) this.hearts.append(h('i', { class: i < this.run.hearts ? '' : 'gone' }, '♥')); }
  private say(g: Grade, n: Note) { this.grade.textContent = g === 'wrong' ? `${SAY[g]} (${n.key === 'hop' ? 'SPACE' : KEY_GLYPH[n.key]})` : SAY[g] + (g === 'ok' && Math.abs(n.err) > 0.05 ? (n.err < 0 ? ' · too soon' : ' · late') : ''); this.grade.className = `rb-grade ${g}`; void this.grade.offsetWidth; this.grade.classList.add('show'); this.gradeT = 0.5; }
  private shout(a: string, b: string) { clear(this.big); this.big.append(h('b', null, a), b ? h('span', null, b) : ''); this.big.classList.remove('show'); void this.big.offsetWidth; this.big.classList.add('show'); }
  private setMood(m: Mood, t: number) { this.mood = m; this.moodT = t; }

  // ---------------------------------------------------------------- every frame
  private frame(dtReal: number) {
    if (this.paused) return; const dt = Math.min(dtReal, 0.05), R = this.run, L = this.L, H = L.hits, c = this.clock.now(), sp = this.mode.speed;
    if (this.warm < 1) { // the count begins only when the picture runs smoothly
      if (this.warmN === 0) { this.stage.grow(0); this.stage.place.grow(0); const r = app.arena.renderer; this.mems.forEach(m => m.render(r, 0, true)); this.stage.warm(); }
      this.warmN += dtReal; this.smoothN = dtReal < 0.034 ? this.smoothN + 1 : 0; if (this.smoothN >= 5 || this.warmN > 1.6) { this.warm = 1; this.origin = this.clock.now() + 0.06 - R.t / sp; this.startMusic(); } }
    else if (R.state === 'over' || R.state === 'clear') R.t += dt * sp; else { const t = this.song(c), d = clamp(t - R.t, 0, 0.25); if (t - R.t > 0.25) this.origin = c - this.lag - (R.t + 0.25) / sp; R.step(d); }
    this.gamepad(); this.closeT -= dt; this.impT -= dt;
    // the song runs ahead of what is seen by the time the sound needs to come out
    if (R.state === 'play' && this.warm >= 1) this.music.run((c - this.origin) * sp / L.spb, b => this.origin + b * L.spb / sp);
    const t = R.t, broken = R.state === 'broken' || R.state === 'over', serving = !broken && t < R.serveT;
    // ---- opponent's hits happen in the time of the song
    if (!broken) while (this.idx < L.at(t)) { this.idx++; const q = H[this.idx]; if (q.who === 1 && this.idx >= R.first) { const dir = v3(q.v.x, q.v.y, q.v.z); this.stage.hit(v3(q.p.x, q.p.y, q.p.z), this.colorAfter(q.i), q.touch ? 0.05 : 0.2, false, dir); this.op.bat.hit(_a.set(q.p.x, q.p.y, q.p.z), this.power(q.i)); this.stage.setSpin(q.w); sfx.hit(clamp(q.speed / 20, 0.12, 0.7), Math.abs(q.top) > 150, q.p, 'inverted', 1, 0.45); } }
    // ---- the picture bends to your key: early keys pull ball and racket together, late ones hold them back
    const now = L.at(t), cur = now >= 0 ? H[now] : null, open = !!cur && cur.who === 0 && !broken && this.noteOf(cur.i)?.state === 0;
    if (open) this.warp = Math.max(cur!.t - t, -this.mode.window * 1.1); else if (this.holdT > 0 && !broken) { this.holdT -= dt; this.warp -= dt * sp * 0.88; } else if (this.early > now && !broken) this.warp += Math.min(Math.max(0, H[this.early].t + 0.002 - t - this.warp), dt * sp * 3.2); else this.warp *= Math.exp(-dt * 13); if (broken || serving) this.warp = 0;
    let tv = t + this.warp, i = Math.max(serving ? -1 : R.first, L.at(tv)); const q = i >= 0 ? H[i] : null;
    // the moment of contact: racket, body and ball stand still together for two or three pictures, exactly at the touch; then everything slings out
    const own = !!q && q.who === 0 && !open && !broken && !serving, touch = own && this.touched !== i; if (touch) { this.touched = i; this.warp = q!.t + 1e-4 - t; tv = t + this.warp; this.holdT = q!.touch ? 0.012 : 0.022 + 0.026 * this.power(i); }
    // ---- players
    if (this.moodT > 0 && (this.moodT -= dt) <= 0) this.mood = R.combo >= 10 ? 'fierce' : 'calm'; const stopT = broken ? Math.min(t, this.breakAt + 0.12) : tv, win = R.state === 'clear' ? smooth((t - L.end) / 0.5) : 0, lose = broken ? smooth((t - this.breakAt) / 0.4) : 0;
    const intro = t < -2.4 * L.spb && R.tries === 1; this.dm.eval(stopT, intro ? _e.set(0.5, 1.45, -1) : this.b, this.X[0], broken ? 1 : 0); this.dop.eval(t, intro ? _e.set(-0.3, 1.45, 1) : this.b, this.X[1], broken ? 1 : 0); if (win > 0) victory(this.X[0], this.dm.blade, L.raw.hands[0], win, this.time); if (lose > 0) slump(this.X[0], lose);
    // ---- ball
    if (serving) this.serve(t); else { let ball = Math.max(0, i), over = false, bt = tv; if (broken && R.breakHit > 0) { ball = R.breakHit - 1; over = true; bt = t; }
      if (open && now > 0) { L.ball(now - 1, cur!.t, false, this.b); this.b.z += 0.05 * Math.min(1, (t - cur!.t) / this.mode.window); } else L.ball(ball, bt, over, this.b); }
    if (touch) { const pw = this.power(i), dir = v3(q!.v.x, q!.v.y, q!.v.z); this.stage.hit(_c.set(q!.p.x, q!.p.y, q!.p.z), KEY_COLOR[keyOf(q!, this.mode)], pw, true, dir); this.me.bat.hit(_c, pw); this.stage.setSpin(q!.w); }
    if (own && this.holdT > 0) { const pw = this.power(i); this.me.bat.press(0.004 + 0.005 * pw); this.stage.squeeze(0.55 + 0.45 * pw); }
    if (q && q.bounce && this.bounced < i && !open && tv >= q.t + (q.next - q.t) * q.bounce.u && !broken) { this.bounced = i; this.stage.bounce(q.bounce.x, q.bounce.z, q.who ? this.colorAfter(i) : '#ffffff'); sfx.bounce(6, q.bounce, 0.6); }
    const col = i >= 0 && H[i].who === 1 ? this.colorAfter(i) : '#ffffff'; this.stage.setBall(this.b, col, !(R.state === 'clear' && t > L.end + 0.8), dt);
    this.me.place(this.X[0], this.dm.blade, dt, this.mood, this.b); this.op.place(this.X[1], this.dop.blade, dt, R.state === 'clear' ? 'hurt' : broken ? 'smile' : cur && cur.who === 1 && t - cur.t < 0.25 ? 'shout' : 'fierce', this.b); this.cheer(dt);
    // ---- cues
    let hit: Note | null = null, hop: Note | null = null; for (const n of R.upcoming(6)) { if (n.key === 'hop') hop ??= n; else hit ??= n; } const vis = R.state === 'play';
    if (hit && vis) { const x = H[hit.hit], due = (hit.t - t) / sp; this.stage.cue(due < 2.2 * L.spb / sp && t > R.serveT - L.spb * 1.5 ? hit.key : null, _a.set(x.p.x, x.p.y, x.p.z), due, false); } else this.stage.cue(null, null, 1, false); this.stage.hopCue(hop && vis && hop.t - t < 0.6 ? this.dm.ground : null, hop ? (hop.t - t) / sp : 1);
    this.energy += (clamp(R.combo / 40, 0, 1) - this.energy) * (1 - Math.exp(-dt * 2)); this.time += dt; this.camera(dt, false); this.stage.grow(R.growth); this.sprout.style.width = `${Math.round(this.stage.growth * 100)}%`; this.stage.update(dt, t / L.spb, broken ? 0 : this.energy);
    // ---- text
    this.bar.style.width = `${clamp(t / L.end, 0, 1) * 100}%`; if (this.gradeT > 0 && (this.gradeT -= dt) <= 0) this.grade.classList.remove('show'); this.count(t);
    if (this.endT > 0 && (this.endT -= dt) <= 0 && !this.ended) { this.ended = true; this.hooks.onEnd(R, R.state === 'clear'); }
  }
  /** the opponent holds the ball, throws it up and starts the rally */
  private serve(t: number) { const R = this.run, q = this.L.hits[R.first].p, u = (R.serveT - t) / this.L.spb, hold = _a.set(q.x + 0.05, Math.max(0.98, q.y - 0.06), q.z + 0.06); if (u > 1) { this.b.copy(hold); this.b.y += Math.sin(this.time * 2) * 0.004; } else { const k = 1 - u; this.b.lerpVectors(hold, _c.set(q.x, q.y, q.z), k); this.b.y += 0.42 * 4 * k * (1 - k); } }
  /** the friends live with the rally */
  private cheer(dt: number) { this.joy = this.joy > 0 ? Math.max(0, this.joy - dt) : this.joy; const J = this.joy, combo = this.run.combo; for (const f of this.fans) { const P = f.p, t = this.time + f.k * 1.7; P.stand(_a.set(f.x, 0, f.z), f.x < 0 ? 1.35 : -1.35, t, this.b); if (J > 0.05) P.cheer(Math.min(1, J * 1.6), t); else if (J < 0) P.hand('R', -0.12, 0.13, 0.05, { elbow: [0.24, 0.0, 0.1], palm: [0, -1, 0.3] }); else if (combo >= 12 && (f.k + Math.floor(t / 5)) % 2 === 0) P.clap(t); else if (f.k % 2) P.crossed(); f.v.bat.group.visible = false; f.v.place(P.P, P.P.wristR, dt, J > 0.05 ? 'shout' : J < 0 ? 'hurt' : combo >= 6 ? 'smile' : 'calm', this.b); } }
  private time = 0; private counted = 99;
  private count(t: number) { if (this.run.state !== 'play' || this.warm < 1) return; const b = Math.floor((t - this.run.serveT) / this.L.spb + 1e-6); if (b < 0 && b >= -4 && b !== this.counted) { this.counted = b; if (b > -4) this.shout(b === -1 ? 'GO' : String(-b - 1), b === -3 && this.run.tries > 1 ? 'from the start of this rally' : ''); } if (b >= 0) this.counted = 99; }
  private noteOf(i: number): Note | undefined { return this.run.notes.find(n => n.hit === i && n.key !== 'hop'); }
  /** the ball already wears the colour of the key you will need */
  private colorAfter(i: number) { const n = this.L.hits[i + 1]; return n && n.who === 0 ? KEY_COLOR[keyOf(n, this.mode)] : '#ffffff'; }

  // ---------------------------------------------------------------- camera
  private rigTo(n: number) { this.rig = n; this.rigT = 0; this.from.p.copy(this.stage.cam.pos); this.from.l.copy(this.stage.cam.look); this.from.f = this.stage.cam.fov; }
  private camera(dt: number, snap: boolean) {
    const g = this.dm.ground, o = this.dop.ground, C = this.stage.cam, t = this.run.t, b = t / this.L.spb, p = _p, l = _l; let f = 60, ease = 0.7; const x = this.camX += (g.x - this.camX) * (1 - Math.exp(-dt * 5)), z = this.camZ += (Math.max(1.9, g.z) - this.camZ) * (1 - Math.exp(-dt * 4)), hx = this.camB += (clamp(this.b.x, -1.2, 1.2) - this.camB) * (1 - Math.exp(-dt * 3));
    if (b < -2.4 && this.run.tries === 1) { // the opening: his eyes, the opponent's eyes, then behind the table
      if (b < -5.2) { const u = (b + 8) / 2.8; p.set(g.x + 0.75 - u * 0.5, 1.42 + u * 0.05, g.z - 1.55); l.set(g.x, 1.36, g.z); f = 38; } else { const u = (b + 5.2) / 2.8; p.set(o.x - 0.8 + u * 0.55, 1.45, o.z + 1.6); l.set(o.x, 1.36, o.z); f = 38; }
      C.pos.copy(p); C.look.copy(l); C.fov = f; this.from.p.copy(p); this.from.l.copy(l); this.from.f = f; this.rigT = 0; return;
    }
    if (this.rig === 9) { const u = smooth((t - this.breakAt) / (1.5 * this.L.spb)); p.set(g.x - 1.3 + u * 0.5, 1.25, g.z - 1.75); l.set(g.x, 1.12, g.z); f = 48; ease = 0.32; }
    else if (this.rig === 8) { const a = -2.5 + (t - this.L.end) * 0.35; p.set(g.x + Math.sin(a) * 2.5, 1.05, g.z + Math.cos(a) * 2.5); l.set(g.x, 1.2, g.z); f = 52; ease = 0.8; }
    else if (this.rig === 1) { p.set(x * 0.72 - 1.15, 1.5, z + 2.3); l.set(x * 0.25 + hx * 0.15 + 0.12, 0.95, -0.5); f = 64; }
    else if (this.rig === 2) { p.set(x * 0.4, 3.1, z + 2.9); l.set(x * 0.15, 0.75, 0.1); f = 56; }
    else if (this.rig === 3) { p.set(x * 0.7 + 1.45, 1.7, z + 2.15); l.set(x * 0.25 + hx * 0.15 - 0.12, 0.92, -0.45); f = 63; }
    else { p.set(x * 0.62 + 0.7, 2.2, z + 2.65); l.set(x * 0.22 + hx * 0.16, 0.86, -0.4); f = 60; }
    if (this.stage.camera.aspect < 1 && this.rig < 4) { p.x = x + (p.x - x) * 0.35; l.x = x * 0.75; } // a narrow screen: stay right behind him
    l.y += 0.2 * this.stage.memory; this.rigT += dt; const u = snap ? 1 : smooth(this.rigT / ease); if (u >= 1) { C.pos.copy(p); C.look.copy(l); C.fov = f; } else { C.pos.lerpVectors(this.from.p, p, u); C.look.lerpVectors(this.from.l, l, u); C.fov = this.from.f + (f - this.from.f) * u; if (this.rig < 4) C.pos.y += Math.sin(u * Math.PI) * 0.22; }
  }
  private camX = 0; private camZ = 2; private camB = 0; private camOn = false;

  setPaused(p: boolean) { if (p === this.paused) return; this.paused = p; if (p) this.music.setVolume(0); else { // back in with a full count: the opponent starts this rally again
      const R = this.run; if (R.state === 'play' && this.warm >= 1) R.again(); else this.origin = this.clock.now() - this.lag - R.t / this.mode.speed; this.startMusic(); this.music.setVolume(this.opt.music); } }
  dispose() { this.stop(); this.off.forEach(f => f()); this.music.stop(); this.el.remove(); app.arena.takeover = null; this.me.dispose(); this.op.dispose(); this.fans.forEach(f => f.v.dispose()); this.mems.forEach(m => m.dispose()); this.stage.dispose(); }
}
const _a = v3(), _c = v3(), _p = v3(), _l = v3(), _e = v3();

/** both arms up, chest out */
function victory(X: HumanPose, blade: THREE.Vector3, hand: 1 | -1, k: number, t: number) {
  const pump = 0.05 * Math.sin(t * 9) * k; for (const s of [1, -1] as const) { const R = s === 1, sh = R ? X.shoulderR : X.shoulderL, el = R ? X.elbowR : X.elbowL, wr = R ? X.wristR : X.wristL, hd = R ? X.handDirR : X.handDirL, pl = R ? X.palmR : X.palmL, side = _a.subVectors(X.shoulderR, X.shoulderL).normalize().multiplyScalar(s); _p.copy(sh).addScaledVector(side, 0.17).add(_l.set(0, 0.24 + pump, 0)); el.lerp(_p, k); _p.addScaledVector(side, -0.03).add(_l.set(0, 0.26 + pump * 1.5, 0)); wr.lerp(_p, k); hd.lerp(_l.set(0, 1, 0), k).normalize(); pl.lerp(X.chestFwd, k); pl.addScaledVector(hd, -pl.dot(hd)).normalize(); if (s === hand) blade.lerp(_c.copy(wr).add(_l.set(0, 0.2, 0)), k); else if (k > 0.4) { if (R) X.fistR = true; else X.fistL = true; } }
}
/** the shoulders drop */
function slump(X: HumanPose, k: number) { const f = X.chestFwd, d = 0.13 * k; for (const p of [X.chest, X.head, X.shoulderL, X.shoulderR]) { p.y -= d * 0.55; p.addScaledVector(f, d * 0.7); } X.head.y -= 0.03 * k; X.headFwd.lerp(_a.copy(f).setY(-0.9).normalize(), k * 0.75).normalize(); }
