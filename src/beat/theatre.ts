// Scenes between the rallies: the friends stand in a place, talk, listen, look at each other. Also the picture behind the menu.

import * as THREE from 'three';
import { app } from '../app';
import { LIGHT, cel, ink } from './cel';
import { HeroView, CAST } from './hero';
import type { Mood } from './cast';
import { Place } from './place';
import { Poser } from './poses';

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
interface Actor { id: string; v: HeroView; p: Poser; at: THREE.Vector3; yaw: number; mood: Mood; k: number }

export class Theatre {
  readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.05, 160); private place!: Place; private cast: Actor[] = []; private stop: () => void; private t = 0; private shotT = 0; private focus: Actor | null = null; private side = 1; private old: { tone: THREE.ToneMapping; exp: number; ratio: number; sh: boolean }; private trash: { dispose(): void }[] = []; private menu = false; private props = new THREE.Group(); private talkT = 0;
  constructor() {
    app.endSession(); const r = app.arena.renderer; this.old = { tone: r.toneMapping, exp: r.toneMappingExposure, ratio: r.getPixelRatio(), sh: r.shadowMap.enabled }; r.toneMapping = THREE.NoToneMapping; r.toneMappingExposure = 1; r.shadowMap.enabled = true; r.setPixelRatio(Math.min(window.devicePixelRatio, 1.5)); this.scene.background = new THREE.Color('#1a1226'); this.scene.add(this.props);
    app.arena.takeover = this; this.resize(window.innerWidth, window.innerHeight); this.stop = app.onFrame(dt => this.frame(Math.min(dt, 0.05)));
  }
  /** talk: around a high table, or beside the playing table. menu: one player, ready to play */
  set(place: string, who: string[], menu = false) {
    this.clear(); this.menu = menu; this.place = new Place(place, true, place !== 'cafe'); this.scene.add(this.place.group); const sun = this.place.key.position; sun.set(sun.x >= 0 ? 3.2 : -3.2, 5, 4.4).add(_a.set(0, 0, 2)); this.place.key.target.position.set(0, 0.9, 2); const cafe = place === 'cafe', n = who.length;
    who.forEach((id, i) => { const v = new HeroView(CAST[id], 1), o = i - (n - 1) / 2, at = menu ? v3(0.1, 0, 2.35) : v3(o * 0.8, 0, (cafe ? -0.42 : 2.35) + o * o * 0.05), yaw = menu ? 0.32 : -o * 0.34; this.scene.add(v.group); this.cast.push({ id, v, p: new Poser(v.body.model), at, yaw, mood: 'calm', k: i }); });
    if (cafe) this.table(); this.focus = this.cast[0]; this.t = 0; this.shotT = 0; this.talkT = 0;
  }
  private table() { // high table, three cups and the telephone everybody looks at
    const keep = <T extends { dispose(): void }>(o: T) => { this.trash.push(o); return o; }, line = keep(ink('#1a1024', 1.4, 0.004)), add = (g: THREE.BufferGeometry, c: string, x: number, y: number, z: number) => { keep(g); g.setAttribute('aInk', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(1), 1)); const m = new THREE.Mesh(g, keep(cel(c, { shade: '#9a86ba', rim: 0.4 }))); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; m.add(new THREE.Mesh(g, line)); this.props.add(m); return m; };
    add(new THREE.CylinderGeometry(0.36, 0.36, 0.035, 48), '#c78a55', 0, 1.04, 0.2); add(new THREE.CylinderGeometry(0.03, 0.03, 1.02, 16), '#3a3f55', 0, 0.52, 0.2); add(new THREE.CylinderGeometry(0.24, 0.26, 0.03, 40), '#3a3f55', 0, 0.02, 0.2); for (const [x, z, c] of [[-0.2, 0.08, '#fff6e6'], [0.21, 0.12, '#ff7a3d'], [0.13, 0.36, '#fff6e6']] as const) add(new THREE.CylinderGeometry(0.036, 0.028, 0.075, 24), c, x, 1.095, z); const ph = add(new THREE.BoxGeometry(0.16, 0.012, 0.085), '#20243a', -0.03, 1.07, 0.22); ph.rotation.y = 0.2; add(new THREE.BoxGeometry(0.146, 0.002, 0.073), '#7fd6ff', -0.03, 1.078, 0.22).rotation.y = 0.2;
  }
  say(who: string, mood: Mood) { const a = this.cast.find(c => c.id === who); for (const c of this.cast) c.mood = c === a ? mood : mood === 'shout' ? 'smile' : c.mood === 'shout' ? 'smile' : c.mood === 'hurt' ? 'calm' : c.mood; if (a && a !== this.focus) { this.side = this.focus && this.focus.at.x > a.at.x ? 1 : -1; this.shotT = 0; } this.focus = a ?? this.focus; this.talkT = 0; }
  private frame(dt: number) {
    if (!this.cast.length) return; this.t += dt; this.shotT += dt; this.talkT += dt; const F = this.focus!, C = this.camera;
    for (const a of this.cast) { const P = a.p, me = a === F, look = this.menu ? _a.copy(C.position) : me ? _a.copy(this.cast[(this.cast.indexOf(a) + 1) % this.cast.length].v.head).lerp(C.position, 0.62) : _a.copy(F.v.head); if (look.lengthSq() < 0.1) look.set(0, 1.6, 4);
      P.stand(a.at, a.yaw, this.t + a.k * 1.9, look); const m = a.mood, e = Math.min(1, this.talkT * 4);
      if (this.menu) { P.lean(0.05); P.hand('R', 0.1, -0.2, 0.24, { elbow: [0.17, -0.25, 0.0], dir: [0.2, 0.15, 0.95], palm: [-0.9, 0.2, 0.3] }); P.P.gripR = true; P.hand('L', 0.1, -0.36, 0.17, { elbow: [0.14, -0.26, 0.0], palm: [-1, 0.1, 0] }); }
      else if (me && m === 'shout') P.hand('R', 0.12, -0.2 + 0.42 * e, 0.3, { elbow: [0.2, -0.16, 0.12], dir: [0.1, 0.9, 0.4], palm: [-0.4, 0, 1] }); else if (me && m === 'fierce') P.hand('R', 0.02, -0.12, 0.2 + 0.28 * e, { elbow: [0.16, -0.2, 0.12], dir: [0, 0.15, 1], fist: true }); else if (me && m === 'smile') P.hand('L', 0.14, -0.16, 0.26, { elbow: [0.14, -0.25, 0.04], dir: [0.4, 0.35, 0.8], palm: [-0.2, 1, 0] }); else if (m === 'hurt') { P.lean(0.1); P.hand('R', -0.1, 0.12, 0.13, { elbow: [0.22, -0.1, 0.2], dir: [-0.6, 0.7, -0.1], palm: [0, 0, -1] }); } else if (a.k % 2 && a.id !== 'aren') P.crossed();
      a.v.bat.group.visible = this.menu; const b = this.menu ? _b.copy(P.P.wristR).addScaledVector(P.P.handDirR, 0.13).add(_c.set(0, 0.07, 0)) : P.P.wristR; a.v.place(P.P, b, dt, this.menu ? 'fierce' : m, look); a.v.bat.group.visible = this.menu; }
    // ---- camera: a slow push in on whoever speaks
    const h = F.v.head; if (this.menu) { const w = C.aspect < 1.1 ? 0 : -0.06; C.fov = 30; C.position.set(0.35 + Math.sin(this.t * 0.16) * 0.12, 1.5, 5.25); C.lookAt(F.at.x - w, 1.16, F.at.z); }
    else { const u = 1 - Math.exp(-this.shotT * 0.5), d = 1.9 - 0.2 * u, a = -F.at.x * 0.12 + (F.at.x > 0.2 ? -1 : F.at.x < -0.2 ? 1 : this.side) * 0.3; C.fov = C.aspect < 1 ? 46 : 32; C.position.set(h.x + Math.sin(a) * d, h.y + 0.02, h.z + Math.cos(a) * d); C.lookAt(h.x + (C.aspect < 1 ? 0 : Math.cos(a) * 0.2 * (F.at.x > 0.2 ? -1 : F.at.x < -0.2 ? 1 : this.side)), h.y - 0.13, h.z); } C.updateProjectionMatrix();
  }
  render() { this.place?.light(); LIGHT.uFlash.value = 0; app.arena.renderer.render(this.scene, this.camera); }
  resize(w: number, h: number) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  private clear() { this.cast.forEach(c => { this.scene.remove(c.v.group); c.v.dispose(); }); this.cast = []; if (this.place) { this.scene.remove(this.place.group); this.place.dispose(); } this.props.clear(); this.trash.forEach(t => t.dispose()); this.trash = []; }
  dispose() { this.stop(); this.clear(); const r = app.arena.renderer; r.toneMapping = this.old.tone; r.toneMappingExposure = this.old.exp; r.setPixelRatio(this.old.ratio); r.shadowMap.enabled = this.old.sh; if (app.arena.takeover === this) app.arena.takeover = null; }
}
const _a = v3(), _b = v3(), _c = v3();
