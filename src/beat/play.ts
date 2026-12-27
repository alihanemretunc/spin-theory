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
import { Music, SONGS } from './music';
import { Grade, Key, Mode, Note, RuleEvent, Run, keyOf } from './rules';
import { KEY_COLOR, KEY_GLYPH, Stage, THEMES } from './stage';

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

export class BeatPlay {
  run: Run; paused = false; readonly stage: Stage; private me: AnimeView; private op: AnimeView; private dm: Dancer; private dop: Dancer; private music: Music; private clock: Clock;
  private origin = 0; private idx = -1; private bounced = -1; private X = [createHumanPose(), createHumanPose()] as [HumanPose, HumanPose]; private b = v3(); private lagHit = -1; private lagT = 0; private pausedAt = 0; private pressed: Note | null = null;
  private rig = 0; private rigT = 9; private from = { p: v3(), l: v3(), f: 60 }; private energy = 0; private endT = -1; private ended = false; private mood: Mood = 'calm'; private moodT = 0; private breakAt = 0; private lastPerf = 0;
  private el: HTMLElement; private combo: HTMLElement; private grade: HTMLElement; private score: HTMLElement; private hearts: HTMLElement; private bar: HTMLElement; private pads: HTMLElement; private big: HTMLElement; private off: (() => void)[] = []; private stop: () => void; private gradeT = 0; private touch = false;
  constructor(root: HTMLElement, public L: Level, public mode: Mode, public foe: Cast, private opt: { music: number; offset: number; lite: boolean }, private hooks: PlayHooks) {
    app.endSession(); sfx.ensure(); this.stage = new Stage(app.arena.renderer, THEMES[L.raw.id], opt.lite); app.arena.takeover = this.stage;
    this.me = new AnimeView(CAST.aren, L.raw.hands[0], false); this.op = new AnimeView(foe, L.raw.hands[1], false); this.stage.scene.add(this.me.group, this.op.group); this.dm = new Dancer(L, 0, this.me.dims, L.raw.hands[0]); this.dop = new Dancer(L, 1, this.op.dims, L.raw.hands[1]);
    this.run = new Run(L, mode, e => this.onRule(e)); this.clock = new Clock(sfx.ctx); this.music = new Music(sfx.ctx!, sfx.master, SONGS[L.raw.id], opt.music);
    this.el = h('div', { class: 'rb-hud', style: `--a:${THEMES[L.raw.id].a};--b:${THEMES[L.raw.id].b}` }, h('div', { class: 'rb-top' }, h('div', { class: 'rb-title' }, h('b', null, `${L.raw.a} – ${L.raw.b}`), h('span', null, `${L.raw.event} · ${mode.label}`)), this.score = h('div', { class: 'rb-score' }, '0'), this.hearts = h('div', { class: 'rb-hearts' })), h('div', { class: 'rb-bar' }, this.bar = h('i')),
      this.combo = h('div', { class: 'rb-combo' }), this.grade = h('div', { class: 'rb-grade' }), this.big = h('div', { class: 'rb-big' }), this.pads = h('div', { class: 'rb-pads' }));
    for (const k of ['left', 'down', 'up', 'right', 'hop'] as Key[]) if (k === 'left' || k === 'right' || (k === 'down' && mode.soft) || (k === 'up' && mode.power) || (k === 'hop' && mode.hop)) this.pads.append(h('div', { class: `rb-pad ${k}`, 'data-k': k, style: `--c:${KEY_COLOR[k]}` }, k === 'hop' ? 'SPACE' : KEY_GLYPH[k]));
    root.appendChild(this.el); this.drawHearts();
    const on = (t: EventTarget, k: string, f: (e: any) => void, o?: AddEventListenerOptions) => { t.addEventListener(k, f, o); this.off.push(() => t.removeEventListener(k, f, o)); }, canvas = app.arena.renderer.domElement;
    on(window, 'keydown', e => { if (e.defaultPrevented || this.paused || this.ended) return; if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); this.hooks.onPause(); return; } const k = KEYS[e.code]; if (k) { e.preventDefault(); if (!e.repeat) this.press(k, false, e.timeStamp); } });
    on(canvas, 'pointerdown', e => { this.touch = true; this.press(e.clientX < innerWidth / 2 ? 'left' : 'right', true, e.timeStamp); });
    on(window, 'blur', () => { if (!this.paused && !this.ended) this.hooks.onPause(); });
    this.origin = this.clock.now() + 0.25 - this.run.t / mode.speed; this.startMusic(); this.camera(0, true); this.lastPerf = performance.now(); this.stop = app.onFrame(dt => this.frame(dt));
  }
  private get lag() { return this.clock.latency + this.opt.offset; }
  /** song time that is being heard at clock time c */
  private song(c: number) { return (c - this.lag - this.origin) * this.mode.speed; }
  private startMusic() { this.music.start(this.L.spb / this.mode.speed, this.L.end / this.L.spb); }

  // ---------------------------------------------------------------- keys
  press(k: Key, any = false, stamp = performance.now()) {
    if (this.paused || this.ended) return; const pad = this.pads.querySelector<HTMLElement>(`[data-k=${k}]`); if (pad) { pad.classList.remove('hit'); void pad.offsetWidth; pad.classList.add('hit'); }
    const t = this.song(this.clock.at(Math.min(performance.now(), Math.max(stamp, performance.now() - 120)))); let g = this.run.press(k, any, this.run.t - t); if (g === null && any && this.mode.hop) g = this.run.press('hop', true, this.run.t - t);
  }
  private onRule(e: RuleEvent) {
    const S = this.stage, H = this.L.hits;
    if (e.type === 'note') {
      const n = e.note, hit = H[n.hit], ok = e.grade !== 'miss' && e.grade !== 'wrong'; this.say(e.grade, n);
      if (ok && n.key === 'hop') { this.music.hop(); S.bounce(this.dm.ground.x, this.dm.ground.z, KEY_COLOR.hop); }
      else if (ok) { const p = v3(hit.p.x, hit.p.y, hit.p.z), pw = hit.touch ? 0.15 : clamp((hit.speed - 6) / 11, 0.3, 1); S.hit(p, KEY_COLOR[n.key], pw, true); this.music.hit(hit.beat, clamp((hit.bounce?.x ?? 0) / 0.7, -1, 1), !hit.touch, e.grade === 'perfect' ? 1 : e.grade === 'great' ? 0.8 : 0.5); sfx.hit(clamp(hit.speed / 20, 0.12, 0.8), Math.abs(hit.top) > 150, hit.p, 'inverted', 1, 0.55); this.pressed = n; if (this.run.t > hit.t) { this.lagHit = hit.i; this.lagT = 0; } this.setMood(pw > 0.75 ? 'shout' : 'fierce', 0.35); }
      this.combo.textContent = e.combo > 3 ? String(e.combo) : ''; this.combo.classList.toggle('hot', e.combo >= 20); this.score.textContent = this.run.score.toLocaleString('en-US'); if (ok) { this.combo.classList.remove('pop'); void this.combo.offsetWidth; this.combo.classList.add('pop'); }
      if (ok && [25, 50, 100].includes(e.combo)) this.shout(`${e.combo} IN A ROW`, '');
    } else if (e.type === 'break') { this.breakAt = this.run.t; this.music.sink(); S.broke(); this.drawHearts(); this.setMood('hurt', 9); this.rigTo(9); }
    else if (e.type === 'rewind') { this.origin = this.clock.now() - this.lag - e.to / this.mode.speed; this.idx = this.L.at(e.to); this.bounced = this.idx; this.lagHit = -1; this.startMusic(); this.music.rise(); S.mend(); this.setMood('fierce', 0.1); this.rigTo(this.run.phrase % 4); this.shout('AGAIN', 'from the start of this rally'); }
    else if (e.type === 'over') { this.endT = 0.5; this.music.stop(); this.shout('OUT OF HEARTS', ''); }
    else if (e.type === 'clear') { this.endT = 3; this.music.finale(); this.setMood('shout', 9); this.rigTo(8); this.shout('RALLY WON', this.run.count.miss + this.run.count.wrong === 0 ? 'without a single miss' : ''); sfx.applause(1); S.hit(v3(0, 1, -0.9), THEMES[this.L.raw.id].sun, 1, true); }
    else if (e.type === 'phrase') this.rigTo(e.n % 4);
  }
  private drawHearts() { clear(this.hearts); for (let i = 0; i < this.mode.hearts; i++) this.hearts.append(h('i', { class: i < this.run.hearts ? '' : 'gone' }, '♥')); }
  private say(g: Grade, n: Note) { this.grade.textContent = g === 'wrong' ? `${SAY[g]} (${n.key === 'hop' ? 'SPACE' : KEY_GLYPH[n.key]})` : SAY[g] + (g === 'ok' && Math.abs(n.err) > 0.05 ? (n.err < 0 ? ' · early' : ' · late') : ''); this.grade.className = `rb-grade ${g}`; void this.grade.offsetWidth; this.grade.classList.add('show'); this.gradeT = 0.5; }
  private shout(a: string, b: string) { clear(this.big); this.big.append(h('b', null, a), b ? h('span', null, b) : ''); this.big.classList.remove('show'); void this.big.offsetWidth; this.big.classList.add('show'); }
  private setMood(m: Mood, t: number) { this.mood = m; this.moodT = t; }

  // ---------------------------------------------------------------- every frame
  private frame(dtReal: number) {
    if (this.paused) return; const dt = Math.min(dtReal, 0.05), R = this.run, L = this.L, H = L.hits, c = this.clock.now(), sp = this.mode.speed;
    if (R.state === 'over' || R.state === 'clear') R.t += dt * sp; else { const t = this.song(c), d = clamp(t - R.t, 0, 0.25); if (t - R.t > 0.25) this.origin = c - this.lag - (R.t + 0.25) / sp; R.step(d); }
    // the song runs ahead of what is seen by the time the sound needs to come out
    if (R.state === 'play') this.music.run((c - this.origin) * sp / L.spb, b => this.origin + b * L.spb / sp);
    const t = R.t, i = L.at(t), broken = R.state === 'broken' || R.state === 'over';
    if (!broken) while (this.idx < i) { this.idx++; const q = H[this.idx]; if (q.who === 1) { this.stage.hit(v3(q.p.x, q.p.y, q.p.z), this.colorAfter(q.i), q.touch ? 0.05 : 0.22, false); sfx.hit(clamp(q.speed / 20, 0.12, 0.7), Math.abs(q.top) > 150, q.p, 'inverted', 1, 0.4); } else if (this.auto(q.i)) sfx.hit(0.3, true, q.p, 'inverted', 1, 0.3); }
    // ---- ball: waits a blink at your racket for a late key, flies past when the key never comes
    const cur = i >= 0 ? H[i] : null, open = cur && cur.who === 0 && !broken && this.noteOf(cur.i)?.state === 0; let ball = Math.max(0, i), over = false, bt = t;
    if (broken && R.breakHit > 0) { ball = R.breakHit - 1; over = true; const q = H[R.breakHit]; bt = q.t + Math.max(0, t - q.t); }
    if (open && i > 0) { L.ball(i - 1, cur!.t, false, this.b); const x = Math.min(1, (t - cur!.t) / this.mode.window); this.b.z += 0.16 * x; this.b.y -= 0.05 * x; }
    else { L.ball(ball, bt, over, this.b); if (i >= 0 && this.lagHit === i && this.lagT < 0.12) { this.lagT += dt; const w = 1 - smooth(this.lagT / 0.12), p = H[i].p; this.b.lerp(_c.set(p.x, p.y, p.z), w); } }
    if (cur && cur.bounce && this.bounced < i && !open && t >= cur.t + (cur.next - cur.t) * cur.bounce.u && !broken) { this.bounced = i; this.stage.bounce(cur.bounce.x, cur.bounce.z, cur.who ? this.colorAfter(i) : THEMES[L.raw.id].b); sfx.bounce(5, cur.bounce, 0.35); }
    const col = i >= 0 && H[i].who === 1 ? this.colorAfter(i) : '#ffffff'; this.stage.setBall(this.b, col, t > -2.5 * L.spb && !(R.state === 'clear' && t > L.end + 0.8), dt);
    // ---- players
    if (this.moodT > 0 && (this.moodT -= dt) <= 0) this.mood = R.combo >= 10 ? 'fierce' : 'calm'; const stopT = broken ? Math.min(t, this.breakAt + 0.12) : t, win = R.state === 'clear' ? smooth((t - L.end) / 0.5) : 0, lose = broken ? smooth((t - this.breakAt) / 0.4) : 0;
    const intro = t < -2.4 * L.spb && R.tries === 1; this.dm.eval(stopT, intro ? _e.set(0.5, 1.45, -1) : this.b, this.X[0], broken ? 1 : 0); this.dop.eval(t, intro ? _e.set(-0.3, 1.45, 1) : this.b, this.X[1], broken ? 1 : 0); if (win > 0) victory(this.X[0], this.dm.blade, L.raw.hands[0], win, this.time); if (lose > 0) slump(this.X[0], lose);
    this.me.place(this.X[0], this.dm.blade, dt, this.mood); this.op.place(this.X[1], this.dop.blade, dt, R.state === 'clear' ? 'hurt' : broken ? 'smile' : cur && cur.who === 1 && t - cur.t < 0.25 ? 'shout' : 'fierce');
    // ---- cues
    let hit: Note | null = null, hop: Note | null = null; for (const n of R.upcoming(6)) { if (n.key === 'hop') hop ??= n; else hit ??= n; } const vis = R.state === 'play' && t > -6 * L.spb;
    if (hit && vis) { const q = H[hit.hit], due = (hit.t - t) / sp; this.stage.cue(due < 2.2 * L.spb / sp ? hit.key : null, _a.set(q.p.x, q.p.y, q.p.z), due, false); } else this.stage.cue(null, null, 1, false); this.stage.hopCue(hop && vis && hop.t - t < 0.6 ? this.dm.ground : null, hop ? (hop.t - t) / sp : 1);
    this.energy += (clamp(R.combo / 40, 0, 1) - this.energy) * (1 - Math.exp(-dt * 2)); this.time += dt; this.camera(dt, false); this.stage.update(dt, t / L.spb, broken ? 0 : this.energy);
    // ---- text
    this.bar.style.width = `${clamp(t / L.end, 0, 1) * 100}%`; if (this.gradeT > 0 && (this.gradeT -= dt) <= 0) this.grade.classList.remove('show'); this.count(t);
    if (this.endT > 0 && (this.endT -= dt) <= 0 && !this.ended) { this.ended = true; this.hooks.onEnd(R, R.state === 'clear'); }
  }
  private time = 0; private counted = 99;
  private count(t: number) { if (this.run.phrase > 0 || this.run.state !== 'play') return; const b = Math.floor(t / this.L.spb); if (b < 0 && b >= -4 && b !== this.counted) { this.counted = b; this.shout(b === -1 ? 'GO' : String(-b - 1), ''); } if (b >= 0) this.counted = 99; }
  private noteOf(i: number): Note | undefined { return this.run.notes.find(n => n.hit === i && n.key !== 'hop'); }
  /** hits of the lead-in play themselves */
  private auto(i: number) { const n = this.noteOf(i), p = this.L.raw.phrases[this.run.phrase]; return !!n && n.state === 1 && this.run.tries > 1 && i < p.hit; }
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
    this.rigT += dt; const u = snap ? 1 : smooth(this.rigT / ease); if (u >= 1) { C.pos.copy(p); C.look.copy(l); C.fov = f; } else { C.pos.lerpVectors(this.from.p, p, u); C.look.lerpVectors(this.from.l, l, u); C.fov = this.from.f + (f - this.from.f) * u; if (this.rig < 4) C.pos.y += Math.sin(u * Math.PI) * 0.22; }
  }
  private camX = 0; private camZ = 2; private camB = 0;

  setPaused(p: boolean) { if (p === this.paused) return; this.paused = p; if (p) { this.pausedAt = this.clock.now(); this.music.setVolume(0); } else { // back in with two beats to find the rhythm again
      const R = this.run; if (R.state === 'play') { R.t = Math.max(-8 * this.L.spb, R.t - 2 * this.L.spb); for (const n of R.notes) if (n.t > R.t && n.t <= R.t + 2 * this.L.spb && n.state === 1) { /* already played: stays done */ } this.idx = this.L.at(R.t); this.bounced = this.idx; } this.origin = this.clock.now() - this.lag - R.t / this.mode.speed; this.startMusic(); this.music.setVolume(this.opt.music); } }
  dispose() { this.stop(); this.off.forEach(f => f()); this.music.stop(); this.el.remove(); app.arena.takeover = null; this.me.dispose(); this.op.dispose(); this.stage.dispose(); }
}
const _a = v3(), _c = v3(), _p = v3(), _l = v3(), _e = v3();

/** both arms up, chest out */
function victory(X: HumanPose, blade: THREE.Vector3, hand: 1 | -1, k: number, t: number) {
  const pump = 0.05 * Math.sin(t * 9) * k; for (const s of [1, -1] as const) { const R = s === 1, sh = R ? X.shoulderR : X.shoulderL, el = R ? X.elbowR : X.elbowL, wr = R ? X.wristR : X.wristL, hd = R ? X.handDirR : X.handDirL, pl = R ? X.palmR : X.palmL, side = _a.subVectors(X.shoulderR, X.shoulderL).normalize().multiplyScalar(s); _p.copy(sh).addScaledVector(side, 0.17).add(_l.set(0, 0.24 + pump, 0)); el.lerp(_p, k); _p.addScaledVector(side, -0.03).add(_l.set(0, 0.26 + pump * 1.5, 0)); wr.lerp(_p, k); hd.lerp(_l.set(0, 1, 0), k).normalize(); pl.lerp(X.chestFwd, k); pl.addScaledVector(hd, -pl.dot(hd)).normalize(); if (s === hand) blade.lerp(_c.copy(wr).add(_l.set(0, 0.2, 0)), k); else if (k > 0.4) { if (R) X.fistR = true; else X.fistL = true; } }
}
/** the shoulders drop */
function slump(X: HumanPose, k: number) { const f = X.chestFwd, d = 0.13 * k; for (const p of [X.chest, X.head, X.shoulderL, X.shoulderR]) { p.y -= d * 0.55; p.addScaledVector(f, d * 0.7); } X.head.y -= 0.03 * k; X.headFwd.lerp(_a.copy(f).setY(-0.9).normalize(), k * 0.75).normalize(); }
