// Anime players: cel-shaded bodies in ink, and a head of their own: big eyes, sharp chin, spiky hair, moods.
// Original characters. They are not portraits of the real players whose shots they play.

import * as THREE from 'three';
import { CharacterView } from '../render/character';
import { HumanPose, inkMaterial, toonSteps } from '../render/human';
import { makeProfile } from '../engine/profiles';

export type Mood = 'calm' | 'fierce' | 'shout' | 'smile' | 'hurt' | 'blink';
export type Hair = 'spikes' | 'swept' | 'long' | 'short' | 'crown' | 'flame' | 'grey';
export interface Cast { id: string; name: string; skin: string; hair: string; tip: string; style: Hair; eye: string; shirt: string; trim: string; shorts: string; height: number; band?: string; beard?: string; glasses?: boolean }

export const CAST: Record<string, Cast> = {
  aren: { id: 'aren', name: 'Aren', skin: '#f3c7a0', hair: '#20243f', tip: '#38e1ff', style: 'spikes', eye: '#22c5ee', shirt: '#dfe7f7', trim: '#18b6e8', shorts: '#1b2350', height: 1.77, band: '#ff3d81' },
  henrik: { id: 'henrik', name: 'Coach Henrik', skin: '#eec3a2', hair: '#c9ced8', tip: '#ffffff', style: 'grey', eye: '#5b7fa6', shirt: '#24466b', trim: '#ffd23f', shorts: '#1d2433', height: 1.84, beard: '#c9ced8', glasses: true },
  sol: { id: 'sol', name: 'Sol', skin: '#f0bd92', hair: '#ff8a1f', tip: '#ffe27a', style: 'flame', eye: '#ff9d2e', shirt: '#ff6b2c', trim: '#ffe27a', shorts: '#3a1530', height: 1.8 },
  volt: { id: 'volt', name: 'Volt', skin: '#f6d2b3', hair: '#ffe14a', tip: '#ffffff', style: 'crown', eye: '#3a6bff', shirt: '#2d3cff', trim: '#ffe14a', shorts: '#141a4a', height: 1.76 },
  onyx: { id: 'onyx', name: 'Onyx', skin: '#e8b88c', hair: '#15101f', tip: '#ff2e4d', style: 'swept', eye: '#ff2e4d', shirt: '#1c1526', trim: '#ff2e4d', shorts: '#2a0f1c', height: 1.79 },
  comet: { id: 'comet', name: 'Comet', skin: '#f3c9a6', hair: '#7a4dff', tip: '#d8c6ff', style: 'spikes', eye: '#a06bff', shirt: '#7a4dff', trim: '#8dffd6', shorts: '#1c1244', height: 1.74 },
  frost: { id: 'frost', name: 'Frost', skin: '#f7d9c4', hair: '#e9f6ff', tip: '#7fe3ff', style: 'long', eye: '#39b8ff', shirt: '#0fb5a6', trim: '#ffffff', shorts: '#0b3b46', height: 1.83 },
  nova: { id: 'nova', name: 'Nova', skin: '#efc09a', hair: '#ff3dbb', tip: '#ffd1f0', style: 'crown', eye: '#ffcf3d', shirt: '#ffcf3d', trim: '#ff3dbb', shorts: '#3c0f45', height: 1.8 },
};

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const toon = (c: string) => new THREE.MeshToonMaterial({ color: c, gradientMap: toonSteps() });

/** Face drawn on a canvas: what an animator would paint on the cel for each mood. */
function paint(c: Cast, mood: Mood): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512; const x = cv.getContext('2d')!, ink = '#1a1020', dark = new THREE.Color(c.eye).multiplyScalar(0.35).getStyle();
  x.lineCap = 'round'; x.lineJoin = 'round';
  for (const s of [-1, 1]) {
    x.save(); x.translate(256 + s * 98, 262); x.scale(s, 1); // drawn for the outer side to the right
    const shut = mood === 'blink' || mood === 'smile', open = mood === 'shout' ? 1.1 : mood === 'fierce' ? 0.8 : 1;
    if (shut) { x.strokeStyle = ink; x.lineWidth = 13; x.beginPath(); if (mood === 'smile') x.arc(0, 26, 44, Math.PI * 1.14, Math.PI * 1.86); else x.arc(0, -22, 46, Math.PI * 0.16, Math.PI * 0.84); x.stroke(); }
    else {
      const h = 62 * open; x.save(); x.beginPath(); // the shape of the eye: flat top slanting outward, round below
      x.moveTo(-46, mood === 'fierce' ? -h * 0.32 : -h * 0.6); x.quadraticCurveTo(0, -h * 1.12, 50, -h * 0.62); x.quadraticCurveTo(54, h * 0.4, 14, h * 0.86); x.quadraticCurveTo(-34, h * 0.92, -46, -h * 0.1); x.closePath(); x.fillStyle = '#ffffff'; x.fill(); x.clip();
      x.fillStyle = 'rgba(60,40,90,0.28)'; x.fillRect(-60, -h, 130, h * 0.42);
      const g = x.createLinearGradient(0, -h, 0, h); g.addColorStop(0, dark); g.addColorStop(0.5, c.eye); g.addColorStop(1, '#ffffff'); x.fillStyle = g; x.beginPath(); x.ellipse(-2, 0, 31, 47 * open, 0, 0, 7); x.fill(); x.strokeStyle = ink; x.lineWidth = 6; x.stroke();
      x.fillStyle = ink; x.beginPath(); x.ellipse(-2, 2, 12, 21 * open, 0, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.ellipse(-14, -20 * open, 11, 14, 0, 0, 7); x.fill(); x.beginPath(); x.ellipse(11, 20 * open, 6, 7, 0, 0, 7); x.fill(); x.restore();
      x.strokeStyle = ink; x.lineWidth = 15; x.beginPath(); x.moveTo(-50, mood === 'fierce' ? -h * 0.3 : -h * 0.56); x.quadraticCurveTo(0, -h * 1.16, 54, -h * 0.64); x.stroke(); x.lineWidth = 9; x.beginPath(); x.moveTo(52, -h * 0.62); x.lineTo(70, -h * 0.84); x.stroke(); x.lineWidth = 5; x.beginPath(); x.moveTo(-10, h * 0.93); x.quadraticCurveTo(18, h * 0.95, 34, h * 0.6); x.stroke();
    }
    const by = mood === 'hurt' ? -92 : mood === 'calm' ? -96 : -84, tilt = mood === 'fierce' || mood === 'shout' ? 26 : mood === 'hurt' ? -22 : 2; // brows
    x.strokeStyle = c.style === 'long' || c.style === 'grey' ? '#8a93a8' : new THREE.Color(c.hair).multiplyScalar(0.8).getStyle(); x.lineWidth = 15; x.beginPath(); x.moveTo(-48, by + tilt); x.quadraticCurveTo(8, by - 14, 58, by - tilt * 0.15); x.stroke(); x.restore();
  }
  x.strokeStyle = 'rgba(120,60,50,0.85)'; x.lineWidth = 6; x.beginPath(); x.moveTo(262, 318); x.lineTo(252, 334); x.lineTo(264, 337); x.stroke(); // nose
  x.strokeStyle = ink; x.fillStyle = '#7a1c2e'; x.lineWidth = 8; x.beginPath();
  if (mood === 'shout') { x.moveTo(214, 372); x.quadraticCurveTo(256, 362, 298, 372); x.quadraticCurveTo(292, 440, 256, 442); x.quadraticCurveTo(220, 440, 214, 372); x.closePath(); x.fill(); x.stroke(); x.fillStyle = '#fff'; x.fillRect(226, 372, 60, 13); }
  else if (mood === 'smile') { x.moveTo(214, 374); x.quadraticCurveTo(256, 420, 298, 374); x.closePath(); x.fill(); x.stroke(); }
  else if (mood === 'hurt') { x.moveTo(228, 392); x.quadraticCurveTo(244, 378, 256, 390); x.quadraticCurveTo(270, 402, 286, 388); x.stroke(); }
  else if (mood === 'fierce') { x.moveTo(226, 386); x.lineTo(270, 382); x.quadraticCurveTo(282, 380, 290, 372); x.stroke(); }
  else { x.moveTo(236, 384); x.quadraticCurveTo(256, 391, 278, 382); x.stroke(); }
  if (mood === 'shout' || mood === 'smile') { x.strokeStyle = 'rgba(255,90,110,0.5)'; x.lineWidth = 5; for (const s of [-1, 1]) for (const k of [0, 1, 2]) { x.beginPath(); x.moveTo(256 + s * (120 + k * 14), 348); x.lineTo(256 + s * (114 + k * 14), 362); x.stroke(); } }
  if (c.glasses) { x.strokeStyle = '#20283a'; x.lineWidth = 9; for (const s of [-1, 1]) { x.beginPath(); x.roundRect(256 + s * 98 - 66, 198, 132, 116, 34); x.stroke(); } x.beginPath(); x.moveTo(222, 246); x.lineTo(290, 246); x.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** half width / depth of the head at height y (-1 chin .. 1 top) */
const outline = (y: number) => { const a = Math.sqrt(Math.max(0, 1 - y * y)); return y >= -0.1 ? a : a * (1 - 0.5 * Math.pow((-0.1 - y) / 0.9, 1.35)); };

export class AnimeHead {
  readonly group = new THREE.Group(); private face: THREE.MeshBasicMaterial; private tex: Partial<Record<Mood, THREE.CanvasTexture>> = {}; private trash: { dispose(): void }[] = [];
  private strands: { m: THREE.Object3D; q: THREE.Quaternion; k: number }[] = []; private last = v3(); private drag = v3(); private init = false; mood: Mood = 'calm';
  constructor(public c: Cast, size = 1.27) {
    const W = 0.082, Ht = 0.112, Dp = 0.09, skin = toon(c.skin), ink = inkMaterial(0.0036), keep = <T extends { dispose(): void }>(o: T) => { this.trash.push(o); return o; }; keep(skin); keep(ink);
    const solid = (g: THREE.BufferGeometry, m: THREE.Material, line = true) => { keep(g); const o = new THREE.Mesh(g, m); if (line) o.add(new THREE.Mesh(g, ink)); return o; };
    const g = new THREE.SphereGeometry(1, 36, 28), p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), r = outline(y) / Math.max(1e-4, Math.sqrt(Math.max(1e-8, 1 - y * y))), z = p.getZ(i); p.setXYZ(i, p.getX(i) * r * W, y * Ht, z * r * Dp * (z > 0 ? 0.96 : 1) + (y < -0.3 ? (-y - 0.3) * 0.02 : 0)); } g.computeVertexNormals();
    this.group.add(solid(g, skin));
    // the painted face lies on the front of the head
    const f = keep(new THREE.PlaneGeometry(W * 2.02, W * 2.02, 18, 18)), q = f.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i) - 0.012, yn = clamp1(y / Ht), w = outline(yn) * W, z = Math.sqrt(Math.max(0, 1 - (x / Math.max(1e-4, w)) ** 2)) * outline(yn) * Dp * 0.96; q.setXYZ(i, x, y, (Math.abs(x) < w ? z : 0) + 0.0016 + (yn < -0.3 ? (-yn - 0.3) * 0.02 : 0)); }
    this.face = keep(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); const fm = new THREE.Mesh(f, this.face); fm.renderOrder = 2; this.group.add(fm);
    for (const s of [-1, 1]) { const e = solid(keep(new THREE.SphereGeometry(0.02, 10, 8)), skin); e.scale.set(0.5, 1.15, 0.8); e.position.set(s * W * 0.99, -0.008, -0.008); this.group.add(e); }
    this.hairdo(c, W, Ht, Dp, solid, keep);
    if (c.beard) { const b = new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, Math.PI * 0.64, Math.PI * 0.36), a = b.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < a.count; i++) { const y = a.getY(i), r = outline(y) / Math.max(1e-4, Math.sqrt(Math.max(1e-8, 1 - y * y))); a.setXYZ(i, a.getX(i) * r * W * 1.07, y * Ht * 1.07, a.getZ(i) * r * Dp * 1.06 + (y < -0.3 ? (-y - 0.3) * 0.02 : 0)); } b.computeVertexNormals(); this.group.add(solid(b, keep(toon(c.beard)), false)); }
    if (c.band) { const b = solid(new THREE.CylinderGeometry(1, 1, 0.02, 32, 1, true), keep(new THREE.MeshToonMaterial({ color: c.band, gradientMap: toonSteps(), side: THREE.DoubleSide })), false); b.scale.set(W * 1.045, 1, Dp * 1.05); b.position.y = 0.05; this.group.add(b);
      for (const s of [-1, 1]) { const t = this.spike(0.013, 0.13, 0.35, keep(toon(c.band)), solid); t.position.set(s * 0.012, 0.048, -Dp * 1.02); t.quaternion.setFromUnitVectors(v3(0, 1, 0), v3(s * 0.3, -0.5, -0.8).normalize()); this.group.add(t); this.strands.push({ m: t, q: t.quaternion.clone(), k: 2.4 }); } }
    this.group.scale.setScalar(size); this.setMood('calm');
  }
  private spike(r: number, l: number, bend: number, m: THREE.Material, solid: (g: THREE.BufferGeometry, m: THREE.Material, line?: boolean) => THREE.Mesh): THREE.Mesh {
    const g = new THREE.ConeGeometry(r, l, 7, 5), p = g.getAttribute('position') as THREE.BufferAttribute; g.translate(0, l / 2, 0); for (let i = 0; i < p.count; i++) { const u = p.getY(i) / l; p.setZ(i, p.getZ(i) * 0.55 + bend * l * u * u); } g.computeVertexNormals(); return solid(g, m);
  }
  private hairdo(c: Cast, W: number, H: number, D: number, solid: (g: THREE.BufferGeometry, m: THREE.Material, line?: boolean) => THREE.Mesh, keep: <T extends { dispose(): void }>(o: T) => T) {
    const base = keep(toon(c.hair)), tip = keep(toon(c.tip)), cap = new THREE.SphereGeometry(1, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.56), p = cap.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), low = z > 0.2 ? Math.max(y, 0.42) : Math.max(y, -0.18); p.setXYZ(i, x * W * 1.09, low * H * 1.08 + 0.002, z * D * 1.1); } cap.computeVertexNormals(); this.group.add(solid(cap, base));
    let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const put = (dir: THREE.Vector3, at: THREE.Vector3, rad: number, len: number, bend: number, m: THREE.Material, k = 1) => { const o = this.spike(rad, len, bend, m, solid); o.position.set(at.x * W * 1.02, at.y * H * 1.0, at.z * D * 1.02); o.quaternion.setFromUnitVectors(v3(0, 1, 0), dir.normalize()); this.group.add(o); this.strands.push({ m: o, q: o.quaternion.clone(), k }); };
    const wild = c.style === 'spikes' ? 1 : c.style === 'flame' ? 1.25 : c.style === 'crown' ? 0.95 : c.style === 'swept' ? 0.7 : c.style === 'long' ? 0.55 : 0.05;
    // crown of the head, ring by ring
    for (const [ring, n, y] of [[0, 1, 0.98], [1, 6, 0.82], [2, 10, 0.5], [3, 9, 0.1]] as const) for (let i = 0; i < n; i++) {
      const a = (i + (ring % 2) * 0.5) / n * Math.PI * 2, x = Math.sin(a), z = -Math.cos(a), out = Math.sqrt(1 - y * y); if (ring === 3 && z > -0.1) continue; if (ring === 2 && z > 0.72) continue;
      const at = v3(x * out, y, z * out), up = c.style === 'flame' ? 1.5 : c.style === 'crown' ? 0.9 : c.style === 'long' ? -0.5 : c.style === 'swept' ? 0.25 : 0.55, d = v3(at.x * 1.1 + r() * 0.2, at.y * 0.6 + up * (y > 0.3 ? 1 : 0.15), at.z * 1.1 + (c.style === 'swept' ? -1 : -0.25) + r() * 0.2);
      put(d, at, 0.026 + 0.007 * wild, (c.style === 'grey' ? 0.034 : 0.062 + 0.045 * wild) * (1 + r() * 0.18) * (ring === 3 ? 0.9 : 1), -0.25, i % 3 === 1 && c.style !== 'grey' ? tip : base, wild);
    }
    if (c.style === 'long') for (let i = -3; i <= 3; i++) put(v3(i * 0.12, -1, -0.28), v3(Math.sin(i * 0.36) * 0.95, 0.05, -Math.cos(i * 0.36) * 0.95), 0.028, 0.2, 0.1, i % 2 ? tip : base, 2);
    // fringe falling over the forehead
    const bangs = c.style === 'grey' ? 0 : c.style === 'swept' ? 4 : 5; for (let i = 0; i < bangs; i++) { const u = (i / (bangs - 1)) * 2 - 1, sw = c.style === 'swept' ? 0.6 : c.style === 'long' ? 0.25 : 0; put(v3(u * 0.45 + sw, -1, 0.42 - Math.abs(u) * 0.2), v3(u * 0.78 - sw * 0.3, 0.72 - Math.abs(u) * 0.12, 0.72 - Math.abs(u) * 0.3), 0.021, 0.062 + 0.02 * (1 - Math.abs(u)) + (c.style === 'swept' ? 0.02 : 0), 0.22, i === 2 ? tip : base, 0.5); }
  }
  setMood(m: Mood) { if (m === this.mood && this.face.map) return; this.mood = m; this.face.map = this.tex[m] ??= paint(this.c, m); this.face.needsUpdate = true; }
  /** hair lags behind the head */
  update(pos: THREE.Vector3, rot: THREE.Quaternion, dt: number) {
    this.group.position.copy(pos); this.group.quaternion.copy(rot); if (!this.init) { this.last.copy(pos); this.init = true; } if (dt > 1e-4) { const v = _v.subVectors(pos, this.last).divideScalar(dt); if (v.lengthSq() > 200) v.set(0, 0, 0); this.drag.lerp(v, 1 - Math.exp(-dt * 11)); this.last.copy(pos); }
    const l = _w.copy(this.drag).applyQuaternion(_q.copy(rot).invert()).multiplyScalar(-0.1); for (const s of this.strands) { _u.set(0, 1, 0).applyQuaternion(s.q).addScaledVector(l, s.k).normalize(); s.m.quaternion.copy(_r.setFromUnitVectors(_x.set(0, 1, 0).applyQuaternion(s.q), _u)).multiply(s.q); }
  }
  dispose() { this.trash.forEach(t => t.dispose()); Object.values(this.tex).forEach(t => t.dispose()); }
}
const clamp1 = (x: number) => Math.max(-1, Math.min(1, x));
const _v = v3(), _w = v3(), _u = v3(), _x = v3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion();

export class AnimeView {
  readonly group = new THREE.Group(); readonly body: CharacterView; readonly head: AnimeHead; private p = v3(); private q = new THREE.Quaternion(); private blinkT = 2;
  constructor(public cast: Cast, public hand: 1 | -1, shadow = true) {
    this.body = new CharacterView(makeProfile({ id: 'anime-' + cast.id, name: cast.name, nation: 'SWE', style: 'looper', level: 90, hand, looks: { skin: cast.skin, hair: cast.hair, hairStyle: 2, shirt: cast.shirt, trim: cast.trim, shorts: cast.shorts, height: cast.height } }), shadow, true);
    this.head = new AnimeHead(cast); this.group.add(this.body.group, this.head.group);
  }
  get dims() { return this.body.model.dims; }
  place(P: HumanPose, blade: THREE.Vector3, dt: number, mood: Mood) {
    this.body.place(P, blade); this.body.model.headAt(this.p, this.q); this.p.y += 0.012; this.blinkT -= dt; if (this.blinkT < -0.1) this.blinkT = 1.6 + Math.random() * 3;
    this.head.setMood(this.blinkT < 0 && (mood === 'calm' || mood === 'fierce') ? 'blink' : mood); this.head.update(this.p, this.q, dt);
  }
  dispose() { this.body.dispose(); this.head.dispose(); }
}
