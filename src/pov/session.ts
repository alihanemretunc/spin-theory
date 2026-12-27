// A pro rally in 3D from the player's eyes: bodies, ball, camera, sound and the little that is written on the screen.

import * as THREE from 'three';
import { app } from '../app';
import { CharacterView } from '../render/character';
import { HumanPose, createHumanPose, humanDims } from '../render/human';
import { MatchEngine } from '../engine/match';
import { SURFACE_Y, TABLE } from '../engine/physics';
import { onTable } from '../engine/stroke';
import { V3, clamp, smooth } from '../engine/math';
import { sfx } from '../audio/sfx';
import { clear, h } from '../ui/dom';
import { ProBody, blendPose, heightOf } from './body';
import { LEAD, PovEvent, PovGame, Result, SPEEDS } from './game';
import { Kind, Rally, placeName, spinName } from './rally';

export interface PovHooks { onEnd(g: PovGame): void; onPause(): void }
const FOV = 68, v3 = () => new THREE.Vector3();

export class PovSession {
  game: PovGame; paused = false;
  private group = new THREE.Group(); private chars: [CharacterView, CharacterView]; private bodies: [ProBody, ProBody];
  private poses: [HumanPose, HumanPose] = [createHumanPose(), createHumanPose()]; private blade = v3();
  private ball: THREE.Mesh; private shadow: THREE.Mesh; private trail: THREE.Line; private pts: { p: THREE.Vector3; c: THREE.Color }[] = [];
  private ring: THREE.Group; private ghost: THREE.Group; private marks: { m: THREE.Mesh; t: number }[] = [];
  private eye = v3(); private look = v3(); private eyeInit = false;
  private bodyT = 0; private idle: MatchEngine | null = null; private idleK = 0; private time = 0; private endT = -1; private ended = false;
  private ndc = { x: 0, y: 0.1 }; aim = { x: 0, z: -0.9 };
  private el: HTMLElement; private cue: HTMLElement; private outer: HTMLElement; private msg: HTMLElement; private spin: HTMLElement; private chips: HTMLElement; private help: HTMLElement; private msgT = 0;
  private stop: () => void; private off: (() => void)[] = []; private oldFov: number;

  constructor(root: HTMLElement, public rally: Rally, public mode: 'watch' | 'play', public speed: number, private hooks: PovHooks) {
    app.endSession(); const scene = app.arena.scene;
    this.oldFov = app.arena.camera.fov; app.arena.camera.fov = FOV; app.arena.camera.updateProjectionMatrix();
    this.game = new PovGame(rally, mode, speed, e => this.onEvent(e), who => this.where(who), 7 + Math.floor(Math.random() * 1000));
    const mk = (who: 0 | 1) => { const p = this.game.profiles[who]; p.looks = { ...p.looks, height: heightOf(rally, who) }; return new CharacterView(p); };
    this.chars = [mk(0), mk(1)]; this.chars[0].model.hideHead(true);
    this.bodies = [new ProBody(rally, 0, humanDims(this.chars[0].model.dims.height, 0.6)), new ProBody(rally, 1, humanDims(this.chars[1].model.dims.height, 0.6))];
    this.group.add(this.chars[0].group, this.chars[1].group);

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.02, 20, 14), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, emissive: '#ffffff', emissiveIntensity: 0.35 })); this.ball.castShadow = true;
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.024, 20), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.45, depthWrite: false })); this.shadow.rotation.x = -Math.PI / 2;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(90), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(90), 3));
    this.trail = new THREE.Line(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7 })); this.trail.frustumCulled = false;
    const target = (r: number, col: string, o: number) => { const q = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: o, depthWrite: false }); const a = new THREE.Mesh(new THREE.RingGeometry(r * 0.8, r, 40), m), b = new THREE.Mesh(new THREE.CircleGeometry(r * 0.16, 16), m); a.rotation.x = b.rotation.x = -Math.PI / 2; q.add(a, b); q.position.y = TABLE.H + 0.004; q.visible = false; return q; };
    this.ring = target(0.075, '#22d3ee', 0.95); this.ghost = target(0.17, '#fbbf24', 0.6);
    this.group.add(this.ball, this.shadow, this.trail, this.ring, this.ghost); scene.add(this.group);

    this.outer = h('div', { class: 'pov-outer' }); this.cue = h('div', { class: 'pov-cue' }, this.outer, h('div', { class: 'pov-inner' }));
    this.msg = h('div', { class: 'pov-msg' }); this.spin = h('div', { class: 'pov-spin' }); this.chips = h('div', { class: 'pov-chips' });
    this.help = h('div', { class: 'pov-help' });
    this.el = h('div', { class: 'pov-hud' }, h('div', { class: 'pov-top' }, h('b', null, mode === 'watch' ? 'WATCH' : 'YOUR TURN'), ` ${Math.round(speed * 100)}% speed`), this.chips, this.spin, this.cue, this.msg, this.help);
    root.appendChild(this.el); this.helpText();
    this.say(mode === 'watch' ? 'Through their eyes' : 'Click when the ring closes', mode === 'watch' ? 'The gold ring is where the pro aims' : 'Left click: attack  ·  Right click: soft touch', '', 2.4);

    const canvas = app.arena.renderer.domElement;
    const on = (t: EventTarget, k: string, f: (e: any) => void) => { t.addEventListener(k, f); this.off.push(() => t.removeEventListener(k, f)); };
    on(canvas, 'mousemove', e => { this.ndc = { x: (e.clientX / innerWidth) * 2 - 1, y: 1 - (e.clientY / innerHeight) * 2 }; });
    on(canvas, 'mousedown', e => { if (e.button === 0) this.click('attack'); else if (e.button === 2) this.click('touch'); });
    on(canvas, 'contextmenu', e => e.preventDefault());
    on(window, 'keydown', e => { if (e.repeat || e.defaultPrevented || this.paused || this.ended) return; if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); this.hooks.onPause(); } else if (e.code === 'Space') { e.preventDefault(); this.click('attack'); } else if (e.code === 'KeyE') this.click('touch'); });
    this.stop = app.onFrame(dt => this.frame(dt));
    app.arena.drawScreen((x, w, hh) => { x.fillStyle = '#050a14'; x.fillRect(0, 0, w, hh); });
  }
  private helpText() { clear(this.help); if (this.mode === 'play') this.help.append(h('kbd', null, 'Left click'), ' attack ', h('kbd', null, 'Right click'), ' soft touch ', h('kbd', null, 'Mouse'), ' where ', h('kbd', null, 'Esc'), ' pause'); else this.help.append(h('kbd', null, 'Esc'), ' pause'); }

  /** mouse -> spot on the far half; independent of where the head is looking */
  private aimNow() { this.aim.x = clamp(this.ndc.x * 1.25, -1.2, 1.2); this.aim.z = -clamp(0.15 + (this.ndc.y + 0.45) * 1.35, 0.1, 1.7); }
  click(kind: Kind) {
    if (this.paused || this.ended || this.mode !== 'play') return;
    this.aimNow(); const r = this.game.click(this.aim, kind);
    if (r === 'early') this.say('Too early', 'wait for the ring to close', 'bad', 0.7); else if (r === 'swing') sfx.whoosh();
  }
  private where(who: 0 | 1) { const g = this.bodies?.[who]?.ground; return g ? { x: g.x, z: g.z } : { x: 0, z: who ? -2 : 2 }; }
  private say(a: string, b: string, cls: string, t: number) { clear(this.msg); this.msg.className = `pov-msg show ${cls}`; this.msg.append(h('div', null, a), b ? h('small', null, b) : ''); this.msgT = t; }

  private onEvent(e: PovEvent) {
    if (e.type === 'hit') sfx.hit(clamp((e.speed - 3) / 17, 0, 1), Math.abs(e.top) > 100, e.p, 'inverted', 1, e.who === 0 ? 1 : 0.85);
    else if (e.type === 'bounce') { sfx.bounce(e.speed, e); const m = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.03, 24), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.9, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(e.x, TABLE.H + 0.003, e.z); this.group.add(m); this.marks.push({ m, t: 0 }); }
    else if (e.type === 'floor') sfx.floor(e.speed, e.p);
    else if (e.type === 'result') this.feedback(e.r);
    else if (e.type === 'live') { if (e.why === 'lost') this.say('Here the pro lost the point', 'Can you save it?', 'gold', 1.6); }
    else if (e.type === 'end') { this.endT = 1.5; this.say(e.text, '', e.won ? 'good' : 'bad', 1.5); if (e.won) { sfx.applause(0.8); app.arena.cheer(0.6); app.arena.clap(0.9); } }
  }
  private feedback(r: Result) {
    if (r.timing === 'missed') { this.chips.append(h('i', { class: 'bad' }, '×')); return; }
    const time = { perfect: 'Perfect timing', good: 'Good timing', early: 'A bit early', late: 'A bit late' }[r.timing as 'perfect'], bad = r.note !== '';
    let sub = '';
    if (r.same) sub = `Like the pro · ${Math.round(r.dist! * 100)} cm from their spot`;
    else if (bad) sub = r.note;
    else if (r.pro) sub = r.kind !== r.pro.kind ? `Your own idea: the pro played ${r.pro.kind === 'touch' ? 'a soft touch' : 'an attack'}` : `Your own idea: the pro went ${placeName(r.pro.land, this.rally.hands[1])}`;
    this.chips.append(h('i', { class: r.same ? 'good' : bad ? 'bad' : 'own' }, r.same ? '✓' : bad ? '×' : '●'));
    this.say(time, sub, r.same || r.timing === 'perfect' ? 'good' : bad ? 'bad' : '', 1.1);
  }

  private frame(dtReal: number) {
    const dt = Math.min(dtReal, 0.05), g = this.game; if (this.paused) return;
    this.time += dt; g.update(dt); const sp = dt * this.speed;
    // ---- bodies. Without your click the racket arm waits: the body stops just before the contact
    const n = g.next, hold = g.phase === 'real' && this.mode === 'play' && n && !g.press ? n.t - 0.1 : 1e9;
    this.bodyT = Math.max(this.bodyT, Math.min(g.t, hold, this.bodyT + Math.max(sp * 3.5, 0)));
    if (g.phase === 'end' && !g.m && !this.idle) { this.idle = new MatchEngine(g.profiles[0], g.profiles[1], { update() {} }, { update() {} }, { format: { bestOf: 5, pointsPerGame: 11 }, seed: 1, practice: true }); for (const a of this.idle.athletes) { const w = this.where(a.idx as 0 | 1); a.pos.x = w.x; a.pos.z = w.z; } }
    const m = g.m ?? this.idle; if (m) { this.idleK = Math.min(1, this.idleK + sp / (g.m ? 0.35 : 0.8)); if (m === this.idle) { m.time += sp; } }
    const k = smooth(this.idleK), ballP = g.ball.p;
    for (const w of [0, 1] as const) {
      const b = this.bodies[w], c = this.chars[w];
      if (k < 1) b.update(w ? g.t : this.bodyT, w === 0 ? this.lookAt(ballP) : ballP);
      if (m) c.update(m.athletes[w], m, m.time); else c.model.face(0.4, 0);
      if (k < 1) { if (m) { blendPose(b.pose, c.motion.pose, k, this.poses[w]); this.blade.lerpVectors(b.blade, c.motion.racket.center, k); c.place(this.poses[w], this.blade); } else c.place(b.pose, b.blade); }
    }
    this.camera(sp, k < 1 ? (m ? this.poses[0] : this.bodies[0].pose) : this.chars[0].motion.pose, ballP);
    this.drawBall(dt); this.overlay(dt);
    app.arena.update(this.time, dt);
    if (this.endT > 0 && (this.endT -= dt) <= 0 && !this.ended) { this.ended = true; this.hooks.onEnd(g); }
  }
  private lookV = v3();
  private lookAt(b: V3) { return this.lookV.set(b.x * 0.4, 0.95, -1.2); }

  /** A player's eyes: the head moves with the body, softly; the gaze follows the ball without whipping around. */
  private camera(sp: number, P: HumanPose, b: V3) {
    const d = this.chars[0].model.dims, e = _e.subVectors(P.head, P.chest).normalize().multiplyScalar(d.neck).add(P.chest); e.y += 0.13; e.z += 0.1;
    // looking across the table; the closer the ball, the more the eyes go with it, down to the racket
    const L = _l.set(0, 0.86, -1.1), near = clamp(1 - (e.z - b.z) / 2.4, 0, 1), q = (0.2 + 0.55 * near * near) * clamp((e.z - b.z - 0.1) / 0.3, 0, 1), bz = Math.min(b.z, e.z - 0.75);
    const f = (e.z - L.z) / Math.max(0.75, e.z - bz), bx = e.x + (b.x - e.x) * f, by = e.y + (clamp(b.y, 0.55, 1.6) - e.y) * f; // the ball's direction, carried to the depth we look at
    L.x += (clamp(bx, e.x - 2.6, e.x + 2.6) - L.x) * q; L.y += (Math.max(by, e.y - 1.9) - L.y) * q;
    if (!this.eyeInit) { this.eyeInit = true; this.eye.copy(e); this.look.copy(L); }
    const k = 1 - Math.exp(-sp * 13), ky = 1 - Math.exp(-sp * 6), kl = 1 - Math.exp(-sp * 13);
    this.eye.x += (e.x - this.eye.x) * k; this.eye.z += (e.z - this.eye.z) * k; this.eye.y += (Math.max(1.05, e.y) - this.eye.y) * ky; this.look.lerp(L, kl);
    const c = app.arena.camera; c.position.copy(this.eye); c.lookAt(this.look);
  }

  private drawBall(dt: number) {
    const g = this.game, b = g.ball; this.ball.visible = this.shadow.visible = g.ballVisible; this.ball.position.set(b.p.x, b.p.y, b.p.z);
    const over = Math.abs(b.p.x) <= TABLE.halfW && Math.abs(b.p.z) <= TABLE.halfL && b.p.y >= SURFACE_Y - 0.02, y = over ? TABLE.H + 0.002 : 0.004; this.shadow.position.set(b.p.x, y, b.p.z); (this.shadow.material as THREE.MeshBasicMaterial).opacity = clamp(0.5 - (b.p.y - y) * 0.25, 0.1, 0.5);
    // the trail shows the spin while the game is slow: orange topspin, blue backspin
    const t = this.speed <= SPEEDS[2] ? (g.phase === 'real' ? g.flying.top : g.m ? topOf(b.v, b.w) : 0) : 0, col = new THREE.Color(1, 1, 1); if (t > 60) col.lerp(new THREE.Color(1, 0.4, 0.1), clamp(t / 250, 0.3, 1)); else if (t < -20) col.lerp(new THREE.Color(0.25, 0.6, 1), clamp(-t / 100, 0.4, 1));
    this.pts.push({ p: new THREE.Vector3(b.p.x, b.p.y, b.p.z), c: col }); while (this.pts.length > 30) this.pts.shift();
    const P = this.trail.geometry.getAttribute('position') as THREE.BufferAttribute, C = this.trail.geometry.getAttribute('color') as THREE.BufferAttribute;
    this.pts.forEach((q, i) => { P.setXYZ(i, q.p.x, q.p.y, q.p.z); const f = i / this.pts.length; C.setXYZ(i, q.c.r * f, q.c.g * f, q.c.b * f); }); P.needsUpdate = C.needsUpdate = true; this.trail.geometry.setDrawRange(0, this.pts.length); this.trail.visible = g.ballVisible;
    for (const q of this.marks) { q.t += dt; q.m.scale.setScalar(1 + q.t * 6); (q.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - q.t * 1.6); }
    this.marks = this.marks.filter(q => { if (q.t > 0.6) { this.group.remove(q.m); q.m.geometry.dispose(); return false; } return true; });
  }

  private overlay(dt: number) {
    const g = this.game; this.aimNow();
    this.help.classList.toggle('dim', this.time > 5); // it would lie over the racket
    if (this.msgT > 0 && (this.msgT -= dt) <= 0) this.msg.classList.remove('show');
    const playing = this.mode === 'play' && g.phase !== 'end'; app.arena.renderer.domElement.style.cursor = playing ? 'none' : '';
    this.ring.visible = playing; this.ring.position.x = this.aim.x; this.ring.position.z = this.aim.z;
    for (const c of this.ring.children) ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(onTable(this.aim.x, this.aim.z) ? '#22d3ee' : '#f43f5e');
    // where the pro will put it: always while watching, while playing only at the two slowest speeds
    const n = g.phase === 'real' ? g.next : null, show = !!n?.land && (this.mode === 'watch' || this.speed <= SPEEDS[1]) && !g.press; this.ghost.visible = show; if (show) { this.ghost.position.x = n!.land!.x; this.ghost.position.z = n!.land!.z; }
    // the closing ring around the contact point
    const due = g.due, c = g.contact; let on = false;
    if (due !== null && c && due < 0.75 && this.speed < 1) { _e.set(c.x, c.y, c.z).project(app.arena.camera); if (_e.z < 1) { on = true; this.cue.style.left = `${clamp((_e.x + 1) / 2, 0.06, 0.94) * 100}%`; this.cue.style.top = `${clamp((1 - _e.y) / 2, 0.1, 0.88) * 100}%`; this.outer.style.transform = `scale(${1 + Math.max(0, due) * 5})`; this.cue.classList.toggle('now', Math.abs(due) < 0.05); } }
    this.cue.classList.toggle('show', on);
    const s = g.phase === 'end' ? null : g.incoming, txt = s === null || this.speed > SPEEDS[2] ? '' : spinName(s); if (this.spin.textContent !== txt) { this.spin.textContent = txt; this.spin.className = `pov-spin ${txt ? 'show' : ''} ${s !== null && s > 60 ? 'top' : s !== null && s < -20 ? 'back' : ''}`; }
  }
  setPaused(p: boolean) { this.paused = p; app.arena.renderer.domElement.style.cursor = ''; }
  dispose() {
    this.stop(); this.off.forEach(f => f()); this.el.remove(); app.arena.scene.remove(this.group); this.chars.forEach(c => c.dispose());
    const c = app.arena.camera; c.fov = this.oldFov; c.updateProjectionMatrix(); app.arena.renderer.domElement.style.cursor = '';
  }
}
const _e = v3(), _l = v3();
function topOf(v: V3, w: V3) { const n = Math.hypot(v.x, v.z) || 1; return (w.x * v.z - w.z * v.x) / n; }
export { LEAD };
