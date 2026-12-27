// The players of Rally Beat: real anatomy in anime proportions (built by tools/beat/hero.py), drawn with cel.ts,
// moved by the same skeleton as everyone else. Original characters, not portraits of the real players.

import * as THREE from 'three';
import binUrl from './data/hero.bin?url';
import meta from './data/hero.json';
import { CharacterView } from '../render/character';
import { HumanModel, HumanPose } from '../render/human';
import { makeProfile } from '../engine/profiles';
import { cel, ink } from './cel';
import { CAST, Cast, Mood } from './cast';
import { Bat } from './bat';

type Slice = [number, number];
interface HeroMeta { parts: Record<string, any>; head: any; eye: any; line: any; hair: Record<string, any>; cast: Record<string, any>; moods: string[] }
const M = meta as unknown as HeroMeta; let buf: ArrayBuffer | null = null, loading: Promise<void> | null = null;
export function loadHero(): Promise<void> { return (loading ??= fetch(binUrl).then(r => { if (!r.ok) throw new Error('hero.bin ' + r.status); return r.arrayBuffer(); }).then(b => { buf = b; }).catch(e => { loading = null; throw e; })); }
export const heroReady = () => !!buf;
const vec = (s: Slice, k = 1 / 8000) => { const a = new Int16Array(buf!, s[0], s[1]), o = new Float32Array(s[1]); for (let i = 0; i < o.length; i++) o[i] = a[i] * k; return o; };
const u8 = (s: Slice) => new Uint8Array(buf!, s[0], s[1]), u16 = (s: Slice) => new Uint16Array(buf!, s[0], s[1]), f32 = (s: Slice) => new Float32Array(buf!, s[0], s[1]);
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), col = (c: string) => new THREE.Color(c);

/** the colour a painter would mix for the shadow: darker, a little to the violet or the red */
export const shadeOf = (c: string, skin = false) => { const h = { h: 0, s: 0, l: 0 }; col(c).getHSL(h); return skin ? '#e6ada2' : h.l > 0.75 ? '#a9a6d6' : h.l < 0.16 ? '#77709c' : '#9a86ba'; };
const lineOf = (c: string, k = 0.32) => '#' + col(c).multiplyScalar(k).lerp(col('#1a0c22'), 0.45).getHexString();

function skinned(pos: Float32Array, part: any, idx: ArrayLike<number>, k: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), p = pos.slice(); if (k !== 1) for (let i = 0; i < p.length; i++) p[i] *= k; g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(u8(part.bone), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(u8(part.weight), 4, true)); g.setIndex(Array.from(idx)); g.computeVertexNormals(); return g;
}
const inkAttr = (g: THREE.BufferGeometry, f: (i: number) => number) => { const n = g.getAttribute('position').count, a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = f(i); g.setAttribute('aInk', new THREE.BufferAttribute(a, 1)); };

// ---------------------------------------------------------------- the painted eye
function eyeTexture(c: Cast): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512; const x = cv.getContext('2d')!, e = col(c.eye), css = (k: number, w = 0) => '#' + e.clone().multiplyScalar(k).lerp(col('#ffffff'), w).getHexString(); x.fillStyle = '#f7f5fb'; x.fillRect(0, 0, 512, 512);
  // the texture is square in face space: 512 px = 2.6 half widths of the eye
  const R = 152, cx = 256, cy = 258, H = 1.2; x.save(); x.translate(cx, cy); x.scale(1, H);
  const rim = x.createRadialGradient(0, 0, R * 0.55, 0, 0, R); rim.addColorStop(0, css(0.75)); rim.addColorStop(0.72, css(0.5)); rim.addColorStop(0.86, css(0.22)); rim.addColorStop(1, css(0.1)); x.fillStyle = rim; x.beginPath(); x.arc(0, 0, R, 0, 7); x.fill();
  const g = x.createLinearGradient(0, -R, 0, R); g.addColorStop(0, css(0.12)); g.addColorStop(0.42, css(0.55)); g.addColorStop(0.75, css(1.1, 0.12)); g.addColorStop(1, css(1.2, 0.45)); x.fillStyle = g; x.beginPath(); x.arc(0, 0, R * 0.86, 0, 7); x.fill();
  x.globalCompositeOperation = 'source-atop'; for (let i = 0; i < 46; i++) { const a = i / 46 * 6.283 + (i % 3) * 0.03; x.strokeStyle = i % 2 ? css(1.35, 0.35) : css(0.4); x.globalAlpha = 0.32; x.lineWidth = 3 + (i % 4); x.beginPath(); x.moveTo(Math.cos(a) * R * 0.4, Math.sin(a) * R * 0.4); x.lineTo(Math.cos(a) * R * (0.7 + 0.12 * (i % 2)), Math.sin(a) * R * (0.7 + 0.12 * (i % 2))); x.stroke(); } x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  x.fillStyle = css(0.06); x.beginPath(); x.ellipse(0, -4, R * 0.36, R * 0.4, 0, 0, 7); x.fill(); x.strokeStyle = css(1.3, 0.4); x.globalAlpha = 0.7; x.lineWidth = 9; x.beginPath(); x.arc(0, 0, R * 0.62, 0.5, 2.64); x.stroke(); x.globalAlpha = 1;
  x.fillStyle = '#fff'; x.beginPath(); x.ellipse(-R * 0.36, -R * 0.42, R * 0.24, R * 0.29, -0.4, 0, 7); x.fill(); x.globalAlpha = 0.9; x.beginPath(); x.ellipse(R * 0.42, R * 0.4, R * 0.11, R * 0.13, 0, 0, 7); x.fill(); x.globalAlpha = 1; x.restore();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class HeroView {
  readonly group = new THREE.Group(); readonly body: CharacterView; readonly bat = new Bat(); private trash: { dispose(): void }[] = []; private arms: THREE.Object3D[][] = [[], []]; private morphs: THREE.Mesh[] = []; private want = new Float32Array(5); private hair!: THREE.Group; private hairU: THREE.Vector3[] = [];
  private eyes: THREE.Texture; private look = v3(); private blinkT = 1.5; private last = v3(); private drag = v3(); private vel = v3(); private init = false; private p = v3(); private q = new THREE.Quaternion(); readonly head = v3(); mood: Mood = 'calm'; private flashU: THREE.MeshToonMaterial[] = [];
  constructor(public cast: Cast, public hand: 1 | -1, shadow = true) {
    if (!buf) throw new Error('hero data not loaded'); const c = cast, me = M.cast[c.id] ?? M.cast.aren;
    this.body = new CharacterView(makeProfile({ id: 'anime-' + c.id, name: c.name, nation: 'SWE', style: 'looper', level: 90, hand, looks: { skin: c.skin, hair: c.hair, hairStyle: 2, shirt: '#ff0000', trim: '#0000ff', shorts: '#00ff00', height: c.height } }), shadow, true); this.body.racket.visible = false; this.group.add(this.body.group, this.bat.group); const H = this.body.model, k = H.dims.height / 1.78;
    const keep = <T extends { dispose(): void }>(o: T) => { this.trash.push(o); return o; }, skin = keep(cel(c.skin, { shade: shadeOf(c.skin, true), rim: 0.42 })), line = keep(ink(lineOf(c.skin), 1.5, 0.004)); this.flashU.push(skin);
    const add = (g: THREE.BufferGeometry, m: THREE.Material, cast = true) => { const o = new THREE.SkinnedMesh(g, m); o.bind(H.skeleton, new THREE.Matrix4()); o.frustumCulled = false; o.castShadow = cast && shadow; o.receiveShadow = shadow; H.group.add(o); return o; };
    // ---- clothes: the colours of the pattern pieces are masks, the cloth itself is painted in the shader
    const back = keep(backPrint(c)); for (const m of H.meshes) {
      if (m.name === 'clothes') m.material = keep(cel('#ffffff', { shade: shadeOf(c.shirt), vertexColors: true, cloth: 0.16, folds: 1, rim: 0.55, side: THREE.DoubleSide, palette: [['#ff0000', c.shirt], ['#00ff00', c.shorts], ['#0000ff', c.trim]], print: { map: back, style: c.cut ?? 0, a: c.trim, b: c.second ?? c.shorts, k } }));
      if (m.name === 'shoes') m.material = keep(cel('#ffffff', { shade: '#a9a6d6', vertexColors: true, rim: 0.5, palette: [['#f3f3f1', c.shoe ?? '#fbfbff'], ['#e4e4e2', '#ffffff'], ['#6e5136', '#b98048'], ['#d9d9d9', c.trim], ['#2b2b2e', '#2b2b3a'], ['#0000ff', c.trim]] }));
    }
    // ---- arms with three hands each, legs with socks
    for (const si of [0, 1]) {
      const A = M.parts['arm' + si], ix = u16(A.index); (['open', 'grip', 'fist'] as const).forEach((kind, j) => { const g = keep(skinned(vec(A[kind]), A, ix, k)); inkAttr(g, () => 1); const a = add(g, skin), b = add(g, line, false); this.arms[si][j] = a; a.userData.line = b; });
      const L = M.parts['leg' + si], g = keep(skinned(vec(L.pos), L, u16(L.index), k)), t = f32(L.t), P = g.getAttribute('position') as THREE.BufferAttribute, Nn = g.getAttribute('normal') as THREE.BufferAttribute, C = new Float32Array(P.count * 3), sk = col(c.skin), so = col(c.sock ?? '#f3f2f7'), tr = col(c.trim); inkAttr(g, () => 1);
      for (let i = 0; i < P.count; i++) { const s = t[i] - 0.215, q = s > 0 ? (s > 0.016 && s < 0.034 ? tr : so) : sk; if (s > 0) { const w = 0.004; P.setXYZ(i, P.getX(i) + Nn.getX(i) * w, P.getY(i) + Nn.getY(i) * w, P.getZ(i) + Nn.getZ(i) * w); } else if (t[i] < 0.105) { const w = -0.014 * THREE.MathUtils.smoothstep(0.105 - t[i], 0, 0.03); P.setXYZ(i, P.getX(i) + Nn.getX(i) * w, P.getY(i) + Nn.getY(i) * w, P.getZ(i) + Nn.getZ(i) * w); } q.toArray(C, i * 3); } g.setAttribute('color', new THREE.BufferAttribute(C, 3)); const lm = keep(cel('#ffffff', { shade: shadeOf(c.skin, true), vertexColors: true, rim: 0.42, palette: [[c.skin, c.skin], [c.sock ?? '#f3f2f7', c.sock ?? '#f3f2f7'], [c.trim, c.trim]] })); add(g, lm); add(g, line, false);
    }
    // ---- head
    const hd = M.head, g = keep(skinned(vec(me.pos), hd, u16(hd.index), k)), kind = u8(hd.kind), face = u8(hd.face), P = g.getAttribute('position') as THREE.BufferAttribute, Nn = g.getAttribute('normal') as THREE.BufferAttribute, C = new Float32Array(P.count * 3), base = col(c.skin), blush = base.clone().lerp(col('#ff6f61'), 0.42), hp = v3(0, 0.943 + 0.5126 + 0.2072, 0.0208).multiplyScalar(k), n = v3(), q = v3();
    H.headAt(this.p, this.q); for (let i = 0; i < P.count; i++) {
      q.fromBufferAttribute(P, i).sub(hp).divideScalar(k); const f = face[i] / 255; if (f > 0) { n.set(q.x / 0.0078, (q.y + 0.01) / 0.022, (q.z + 0.035) / 0.0125).normalize(); n.lerp(_a.fromBufferAttribute(Nn, i), 1 - 0.86 * f).normalize(); Nn.setXYZ(i, n.x, n.y, n.z); }
      const e = me.eyec[q.x > 0 ? 0 : 1], bx = (q.x + hp.x - e[0]) / 0.03, by = (q.y - (e[1] - hp.y / k) + 0.036) / 0.014, b = Math.exp(-bx * bx - by * by) * 0.24 * f, m = [base, base, col('#fbf7f3'), col('#6b1526'), col('#d4566a')][kind[i]]; _c.copy(m); if (!kind[i]) { _c.lerp(blush, b); const hairline = THREE.MathUtils.smoothstep(q.y, 0.04, 0.062) * f; if (hairline > 0) _c.multiply(_d.set(shadeOf(c.skin, true)).lerp(_w, 1 - hairline)); } _c.toArray(C, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(C, 3)); inkAttr(g, i => { if (kind[i]) return 0; const f = face[i] / 255, x = Math.abs(P.getX(i)) / k; const low = THREE.MathUtils.smoothstep(P.getY(i) / k, 1.475, 1.51); return (1 - f * (x < 0.055 ? 1 : 0.35)) * low; }); const mor = (o: THREE.BufferGeometry, which: number) => { o.morphAttributes.position = M.moods.map(m => { const d = vec(me.mor[m][which], 1 / 16000); if (k !== 1) for (let i = 0; i < d.length; i++) d[i] *= k; return new THREE.BufferAttribute(d, 3); }); o.morphTargetsRelative = true; };
    mor(g, 0); const hm = keep(cel('#ffffff', { shade: shadeOf(c.skin, true), vertexColors: true, rim: 0.3, edge: 0.4, side: THREE.DoubleSide })); this.flashU.push(hm); const head = add(g, hm); const hg = keep(new THREE.BufferGeometry()); hg.attributes = g.attributes; hg.morphAttributes = g.morphAttributes; hg.morphTargetsRelative = true; const all = u16(hd.index), out: number[] = []; for (let i = 0; i < hd.skinTris * 3; i += 3) if (!kind[all[i]] && !kind[all[i + 1]] && !kind[all[i + 2]] && [0, 1, 2].some(j => hg.getAttribute('aInk').getX(all[i + j]) > 0.02 && !(face[all[i + j]] > 200 && Math.abs(P.getX(all[i + j])) < 0.062))) out.push(all[i], all[i + 1], all[i + 2]); hg.setIndex(out); const hl = add(hg, line, false); this.morphs.push(head, hl);
    // ---- eyes, and the drawn lines: lashes, brows, mouth
    const rigid = (p: Float32Array, idx: ArrayLike<number>) => { const n = p.length / 3, part = new THREE.BufferGeometry(); if (k !== 1) for (let i = 0; i < p.length; i++) p[i] *= k; part.setAttribute('position', new THREE.BufferAttribute(p, 3)); const b = new Uint8Array(n * 4), w = new Float32Array(n * 4); for (let i = 0; i < n; i++) { b[i * 4] = 5; w[i * 4] = 1; } part.setAttribute('skinIndex', new THREE.BufferAttribute(b, 4)); part.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4)); part.setIndex(Array.from(idx)); part.computeVertexNormals(); return keep(part); };
    const ep = vec(me.eye), eg = rigid(ep, u16(M.eye.index)), uv = new Float32Array(ep.length / 3 * 2); for (let i = 0; i < uv.length / 2; i++) { const e = me.eyec[ep[i * 3] > 0 ? 0 : 1], r = e[3] * k * 1.3; uv[i * 2] = 0.5 + (ep[i * 3] - e[0] * k) / (2 * r); uv[i * 2 + 1] = 0.5 + (ep[i * 3 + 1] - e[1] * k) / (2 * r); } eg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); this.eyes = keep(eyeTexture(c));
    const em = keep(new THREE.MeshBasicMaterial({ map: this.eyes, toneMapped: false })); em.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight *= mix(vec3(.62,.60,.80), vec3(1.), smoothstep(.70,.60,vMapUv.y));\n#include <opaque_fragment>'); }; em.customProgramCacheKey = () => 'eye'; add(eg, em, false);
    const lp = vec(me.line), lg = rigid(lp, u16(M.line.index)), lk = u8(M.line.kind), LC = new Float32Array(lp.length), cols = [col('#1c0f1e'), col(lineOf(c.skin, 0.62)), col(c.brow ?? c.hair).multiplyScalar(0.62), col('#5d1a26')]; for (let i = 0; i < lk.length; i++) cols[lk[i]].toArray(LC, i * 3); lg.setAttribute('color', new THREE.BufferAttribute(LC, 3)); mor(lg, 1); const lm = keep(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })); const dm = add(lg, lm, false); this.morphs.push(dm);
    for (const m of this.morphs) m.updateMorphTargets();
    this.hairdo(me, k, keep, shadow); this.extras(me, k, keep); H.headSize(c.head ?? 1); this.hair.scale.multiplyScalar(c.head ?? 1);
  }
  private hairdo(me: any, k: number, keep: <T extends { dispose(): void }>(o: T) => T, shadow: boolean) {
    const c = this.cast, h = M.hair[me.hair.name], g = keep(new THREE.BufferGeometry()), p = vec(me.hair.pos), T = u8(h.t), L = u8(h.lock); this.hair = new THREE.Group(); this.hair.scale.setScalar(k); this.body.model.group.parent!.add(this.hair);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); const t = new Float32Array(T.length), l = new Float32Array(L.length); for (let i = 0; i < t.length; i++) { t[i] = T[i] / 255; l[i] = L[i] / 255; }
    g.setAttribute('aT', new THREE.BufferAttribute(t, 1)); g.setAttribute('aLock', new THREE.BufferAttribute(l, 1)); const ix = Array.from(u16(h.index)); if (me.hair.flip) ix.reverse(); g.setIndex(ix); inkAttr(g, () => 1); c.sculpt?.(p, t, l); g.computeVertexNormals();
    // round the shading of the whole hairstyle a little, so the light falls on it as on one form
    const N = g.getAttribute('normal') as THREE.BufferAttribute; for (let i = 0; i < t.length; i++) { _a.fromBufferAttribute(N, i).lerp(_b.set(p[i * 3], p[i * 3 + 1] - 0.02, p[i * 3 + 2]).normalize(), 0.42).normalize(); N.setXYZ(i, _a.x, _a.y, _a.z); }
    const m = keep(cel(c.hair, { shade: '#8f7fc0', hair: { tip: c.tip, shine: '#' + col(c.hair).lerp(col(c.shine ?? '#ffffff'), 0.62).getHexString() }, rim: 0.5, side: THREE.DoubleSide })), i = keep(ink(lineOf(c.hair, 0.4), 1.4, 0.0035, true)); this.hairU.push(m.userData.u.uDrag.value, i.userData.u.uDrag.value); const a = new THREE.Mesh(g, m); a.castShadow = a.receiveShadow = false; this.hair.add(a, new THREE.Mesh(g, i));
  }
  private extras(me: any, k: number, keep: <T extends { dispose(): void }>(o: T) => T) {
    const c = this.cast, solid = (g: THREE.BufferGeometry, m: THREE.Material) => { keep(g); inkAttr(g, () => 1); const o = new THREE.Mesh(g, m); o.add(new THREE.Mesh(g, keep(ink('#160b1c', 1.4, 0.003)))); this.hair.add(o); return o; };
    if (c.band) { const m = keep(cel(c.band, { shade: shadeOf(c.band), side: THREE.DoubleSide })), b = solid(new THREE.CylinderGeometry(1, 1, 0.022, 40, 1, true), m); b.scale.set(0.098, 1, 0.118); b.position.set(0, 0.062, -0.008); b.rotation.x = 0.16; }
    if (c.glasses) { const m = keep(new THREE.MeshBasicMaterial({ color: '#23293c' })); for (const s of [0, 1]) { const e = me.eyec[s], w = e[3] * 1.32, hh = e[4] * 1.32, sh = new THREE.Shape(); sh.absellipse(0, 0, w, hh, 0, 6.2832, false, 0); const ho = new THREE.Path(); ho.absellipse(0, 0, w - 0.0022, hh - 0.0022, 0, 6.2832, true, 0); sh.holes.push(ho); const g = keep(new THREE.ExtrudeGeometry(sh, { depth: 0.002, bevelEnabled: false, curveSegments: 28 })), o = new THREE.Mesh(g, m); o.position.set(e[0], e[1] - 1.6628, e[2] - 0.0208 + 0.012); o.rotation.y = s ? -0.22 : 0.22; this.hair.add(o); } const br = new THREE.Mesh(keep(new THREE.BoxGeometry(0.022, 0.0022, 0.002)), m); br.position.set(0, me.eyec[0][1] - 1.6628 + 0.004, me.eyec[0][2] - 0.0208 + 0.017); this.hair.add(br); }
  }
  get dims() { return this.body.model.dims; }
  /** a flash of light on the body at the moment of a strong hit */
  place(P: HumanPose, blade: THREE.Vector3, dt: number, mood: Mood, target?: THREE.Vector3 | null) {
    this.body.place(P, blade); const H: HumanModel = this.body.model; H.headAt(this.p, this.q); this.head.copy(this.p); this.bat.group.position.copy(this.body.racket.position); this.bat.group.quaternion.copy(this.body.racket.quaternion); this.bat.update(dt);
    for (const si of [0, 1]) { const grip = si === 0 ? P.gripL : P.gripR, fist = !grip && (si === 0 ? P.fistL : P.fistR), on = grip ? 1 : fist ? 2 : 0; this.arms[si].forEach((a, j) => { a.visible = (a.userData.line as THREE.Object3D).visible = j === on; }); }
    // ---- face: the mood fades in, the eyes blink and follow the ball
    this.mood = mood; this.blinkT -= dt; if (this.blinkT < -0.13) this.blinkT = 1.4 + Math.random() * 3.2; const b = this.blinkT < 0 ? Math.sin(Math.PI * Math.min(1, -this.blinkT / 0.13)) : 0, W = [0, 0, 0, 0, 0]; if (mood === 'fierce') W[1] = 1; if (mood === 'shout') W[2] = 1; if (mood === 'smile') W[3] = 1; if (mood === 'hurt') W[4] = 1; if (mood === 'blink') W[0] = 1; if (mood === 'calm') W[1] = 0.12;
    const e = 1 - Math.exp(-dt * 16); for (let i = 1; i < 5; i++) this.want[i] += (W[i] - this.want[i]) * e; this.want[0] = Math.max(b * (mood === 'shout' ? 0 : 1), W[0]); for (const m of this.morphs) for (let i = 0; i < 5; i++) m.morphTargetInfluences![i] = this.want[i];
    if (target) { _a.subVectors(target, this.p).applyQuaternion(_q.copy(this.q).invert()).normalize(); const f = _a.z > 0.1 ? 1 : 0; this.look.lerp(_b.set(THREE.MathUtils.clamp(_a.x, -0.5, 0.5) * f, THREE.MathUtils.clamp(_a.y + 0.05, -0.4, 0.3) * f, 0), 1 - Math.exp(-dt * 14)); } this.eyes.offset.set(-this.look.x * 0.16, -this.look.y * 0.13);
    // ---- the hair follows the head a moment later
    this.hair.position.copy(this.p); this.hair.quaternion.copy(this.q); if (!this.init) { this.last.copy(this.p); this.init = true; } if (dt > 1e-4) { const v = _a.subVectors(this.p, this.last).divideScalar(dt); if (v.lengthSq() > 200) v.set(0, 0, 0); this.last.copy(this.p); const d = Math.min(dt, 0.033); this.vel.addScaledVector(_b.copy(v).multiplyScalar(-0.022).sub(this.drag), 260 * d).multiplyScalar(Math.exp(-14 * d)); this.drag.addScaledVector(this.vel, d); if (this.drag.lengthSq() > 0.0036) this.drag.setLength(0.06); } _b.copy(this.drag).applyQuaternion(_q.copy(this.q).invert()); for (const u of this.hairU) u.copy(_b);
  }
  dispose() { this.body.dispose(); this.bat.dispose(); this.trash.forEach(t => t.dispose()); }
}
const _a = v3(), _b = v3(), _q = new THREE.Quaternion(), _c = new THREE.Color(), _d = new THREE.Color(), _w = new THREE.Color('#ffffff');

// ---------------------------------------------------------------- the shirt: name and number on the back
function backPrint(c: Cast): THREE.CanvasTexture { const cv = document.createElement('canvas'); cv.width = cv.height = 512; const x = cv.getContext('2d')!; x.clearRect(0, 0, 512, 512); x.textAlign = 'center'; x.fillStyle = c.print ?? c.trim; x.font = '900 92px "Arial Black", Impact, sans-serif'; const w = x.measureText(c.name.toUpperCase()).width; x.save(); x.translate(256, 112); x.scale(Math.min(1, 440 / w), 1); x.fillText(c.name.toUpperCase(), 0, 0); x.restore(); x.font = '900 300px "Arial Black", Impact, sans-serif'; x.fillText(String(c.number), 256, 400); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
export { CAST };
