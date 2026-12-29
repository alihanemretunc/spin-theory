// The picture of Rally Beat: a rendered world, the table, the ball and everything a hit sets in motion.

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { TABLE } from '../engine/physics';
import { clamp, smooth } from '../engine/math';
import { BALL_R, Macro, ballMaterial } from './macro';
import type { Memory } from './memory';
import { Place, World, levelPlace, parsePlace } from './place';
import { Drifting } from './drift';
import type { Key } from './rules';

export const placeOf = (level: string): World => parsePlace(levelPlace(level)).world;
export const KEY_COLOR: Record<Key, string> = { left: '#ff4f93', right: '#2fb9ff', down: '#5fe07a', up: '#ffc233', hop: '#c9a2ff' };
export const KEY_GLYPH: Record<Key, string> = { left: '←', right: '→', down: '↓', up: '↑', hop: '⤒' };
const C = (h: string, k = 1) => new THREE.Color(h).multiplyScalar(k), v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const flat = (c: string, o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide });

const FINAL = {
  uniforms: { tDiffuse: { value: null }, tMacro: { value: null }, uAsp: { value: 1.78 }, uAt: { value: new THREE.Vector2(0.5, 0.5) }, uBurst: { value: 0 }, uFlash: { value: 0 }, uGray: { value: 0 }, uMacro: { value: 0 }, uSide: { value: 1 }, uT: { value: 0 }, uTint: { value: new THREE.Color('#fff') } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse,tMacro; uniform float uAsp,uBurst,uFlash,uGray,uMacro,uSide,uT; uniform vec2 uAt; uniform vec3 uTint; varying vec2 vUv; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    void main(){ vec2 d = (vUv-.5)*vec2(uAsp,1.); float r = length(d); vec3 c = texture2D(tDiffuse,vUv).rgb;
      // the air gives way at the moment of a big hit: everything is drawn towards the ball, the edges blur, colours part
      if(uBurst>.004){ vec2 v = vUv-uAt; float ra = length(v*vec2(uAsp,1.)), k = uBurst*.085*smoothstep(.10,.75,ra); vec3 s = vec3(0.); for(int i=0;i<8;i++){ float f = (float(i)+h(vUv+uT))/8.; vec2 q = vUv-v*k*f; s += vec3(texture2D(tDiffuse,q+v*k*.10).r, texture2D(tDiffuse,q).g, texture2D(tDiffuse,q-v*k*.10).b); } c = mix(c, s/8., smoothstep(0.,.02,k)); c += uTint*uBurst*.10*exp(-ra*5.); }
      // film: soft shoulder, a touch of contrast, fine grain
      c = mix(c, .80+.20*(1.-exp(-(c-.80)/.20)), step(.80,c)); c = mix(c, c*c*(3.-2.*c), .16); float L = dot(c,vec3(.3,.59,.11)); c = mix(c, vec3(L)*vec3(.86,.91,1.)*.82, uGray); c += uFlash*(1.-c)*.8; c *= 1.-smoothstep(.62,1.30,r)*.42; c += (h(vUv*vec2(1920.,1080.)+fract(uT)*61.)-.5)*.018;
      if(uMacro>.001){ vec2 p = vUv; if(uSide<0.) p.x = 1.-p.x; float k = 1.-pow(1.-uMacro,3.); vec2 o = vec2(mix(-.34,.04,k),.10), z = vec2(.27,.27*uAsp*.5625), q = (p-o)/z, hs = z*vec2(uAsp,1.)*.5, w = abs((q-.5)*2.*hs)-hs+.022; float sd = length(max(w,0.))+min(max(w.x,w.y),0.)-.022, aa = .0016; if(sd<.0045){ vec2 m = clamp(q,0.,1.); if(uSide<0.) m.x = 1.-m.x; vec3 t = pow(max(texture2D(tMacro,m).rgb,0.), vec3(.4545)); t *= 1.-smoothstep(.35,.85,length(q-.5))*.4; vec3 e = mix(t, vec3(.95,.93,.88), smoothstep(-aa,aa,sd)); c = mix(e, c, smoothstep(.0045-aa,.0045+aa,sd)); } }
      gl_FragColor = vec4(c,1.); }`,
};

export class Stage {
  scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.05, 160); readonly place: Place;
  private composer: EffectComposer | null = null; private final: ShaderPass; private bloom: UnrealBloomPass; private oldTone: THREE.ToneMapping; private oldExp: number; private oldRatio: number; private oldShadow: boolean; private trash: { dispose(): void }[] = [];
  private drift: Drifting; private lanes: THREE.Mesh[] = []; private rings: { m: THREE.Mesh; t: number; life: number; k: number; flat: boolean }[] = []; private sparks: THREE.Points; private sp: { v: THREE.Vector3; t: number }[] = []; private spN = 0;
  private ball: THREE.Mesh; private halo: THREE.Mesh; private ribbon: THREE.Mesh; private pts: THREE.Vector3[] = []; private rib = C('#ffffff'); private omega = v3(); private squash = 0; private squashN = v3(0, 0, 1); private shadow: THREE.Mesh;
  private mark = new THREE.Group(); private markRing: THREE.Mesh; private markEdge: THREE.Mesh; private markCore: THREE.Mesh; private markIcon: THREE.Sprite; private icons: Partial<Record<Key, THREE.Texture>> = {}; private hopRing: THREE.Mesh; private laneK = [0, 0];
  private flash = 0; private punch = 0; private kick = v3(); private roll = 0; private gray = 0; private grayT = 0; private energy = 0; private time = 0; private frameN = 0; private slow = 0; private step = 0; private tex: THREE.Texture[] = []; private burst = 0; private grown = 0; private rushT = 0; private macro: Macro | null; private macroIn = 0; private mem: Memory | null = null; private memK = 0; private memT = 0;
  readonly cam = { pos: v3(0, 1.8, 5), look: v3(0, 0.9, 0), fov: 60 }; onMemory: ((text: string) => void) | null = null;
  constructor(private renderer: THREE.WebGLRenderer, place: string, private lite = false, private flashes = true) {
    this.oldTone = renderer.toneMapping; this.oldExp = renderer.toneMappingExposure; this.oldRatio = renderer.getPixelRatio(); this.oldShadow = renderer.shadowMap.enabled; renderer.shadowMap.enabled = true; const S = this.scene, keep = <T extends { dispose(): void }>(o: T) => { this.trash.push(o); return o; }; S.background = C('#07080c');
    this.place = new Place(place, true, true, !lite); S.add(this.place.group); this.macro = lite ? null : new Macro(); const d = this.place.world; this.drift = new Drifting(d, lite ? 60 : 220); S.add(this.drift.points);
    for (const s of [0, 1]) { const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(TABLE.halfW - 0.03, TABLE.halfL - 0.04)), keep(flat(KEY_COLOR[s ? 'right' : 'left'], 0))); m.rotation.x = -Math.PI / 2; m.position.set((s ? 1 : -1) * TABLE.halfW / 2, TABLE.H + 0.003, TABLE.halfL / 2); S.add(m); this.lanes.push(m); }
    // ---- the ball: seam and print, so you see it spin; a brush stroke behind it
    const b = ballMaterial(); this.tex.push(b.tex); const g = keep(new THREE.SphereGeometry(BALL_R * 1.3, 28, 20)); this.ball = new THREE.Mesh(g, keep(b.mat)); this.ball.castShadow = true; this.halo = new THREE.Mesh(keep(new THREE.RingGeometry(0.036, 0.047, 40)), keep(flat('#ffffff', 0.85)));
    this.shadow = new THREE.Mesh(keep(new THREE.CircleGeometry(0.03, 24)), keep(flat('#150b22', 0.45))); this.shadow.rotation.x = -Math.PI / 2; const rg = keep(new THREE.BufferGeometry()); rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RIB * 6), 3)); rg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(RIB * 8), 4)); const ix: number[] = []; for (let i = 0; i < RIB - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); rg.setIndex(ix);
    this.ribbon = new THREE.Mesh(rg, keep(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }))); this.ribbon.frustumCulled = false; this.ribbon.renderOrder = 4; S.add(this.ball, this.halo, this.ribbon, this.shadow);
    // ---- the cue: readable on any background, so it carries its own dark edge
    const over = (c: string, o: number) => { const m = keep(flat(c, o)); m.depthTest = false; return m; }; this.markEdge = new THREE.Mesh(keep(new THREE.RingGeometry(0.925, 1.035, 64)), over('#140a22', 0.8)); this.markRing = new THREE.Mesh(keep(new THREE.RingGeometry(0.95, 1.01, 64)), over('#ffffff', 1)); this.markCore = new THREE.Mesh(keep(new THREE.CircleGeometry(1, 48)), over('#140a22', 0.72)); this.markCore.scale.setScalar(0.17); this.markIcon = new THREE.Sprite(keep(new THREE.SpriteMaterial({ transparent: true, depthTest: false }))); this.markIcon.scale.setScalar(0.25);
    this.mark.add(this.markEdge, this.markCore, this.markRing, this.markIcon); this.mark.children.forEach((c, i) => { c.renderOrder = 20 + i; }); this.mark.userData.noMirror = true; S.add(this.mark); this.hopRing = new THREE.Mesh(keep(new THREE.RingGeometry(0.9, 1, 56)), keep(flat(KEY_COLOR.hop, 0.95))); this.hopRing.rotation.x = -Math.PI / 2; this.hopRing.userData.noMirror = true; S.add(this.hopRing);
    const sg = keep(new THREE.BufferGeometry()); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3).fill(-99), 3)); sg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3)); this.sparks = new THREE.Points(sg, keep(new THREE.PointsMaterial({ size: 0.045, map: this.dot(), vertexColors: true, transparent: true, depthWrite: false, alphaTest: 0.4 }))); this.sparks.frustumCulled = false; for (let i = 0; i < SPARKS; i++) this.sp.push({ v: v3(), t: 9 }); S.add(this.sparks);
    // ---- picture
    renderer.toneMapping = THREE.NoToneMapping; renderer.toneMappingExposure = 1; const pr = Math.min(window.devicePixelRatio, lite ? 1 : 1.25); renderer.setPixelRatio(pr); const w = window.innerWidth, hh = window.innerHeight, rt = new THREE.WebGLRenderTarget(w, hh, { type: THREE.HalfFloatType, samples: lite ? 0 : pr > 1.1 ? 2 : 4 });
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, hh / 2), 0.30, 0.55, 0.88); this.final = new ShaderPass(FINAL); this.composer = new EffectComposer(renderer, rt); this.composer.addPass(new RenderPass(S, this.camera)); if (!lite) this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass()); this.composer.addPass(this.final); if (this.macro) this.final.uniforms.tMacro.value = this.macro.target.texture; this.resize(w, hh); void d;
  }
  private dot() { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.beginPath(); x.arc(32, 32, 28, 0, 7); x.fill(); const t = new THREE.CanvasTexture(c); this.tex.push(t); return t; }
  private ringTex: THREE.Texture | null = null;
  /** a thin ring of light, soft on the inside */
  private halfRing() { if (this.ringTex) return this.ringTex; const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!, g = x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.72, 'rgba(255,255,255,0.02)'); g.addColorStop(0.90, 'rgba(255,255,255,0.35)'); g.addColorStop(0.955, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); const t = new THREE.CanvasTexture(c); this.tex.push(t); return (this.ringTex = t); }
  private icon(k: Key): THREE.Texture { if (this.icons[k]) return this.icons[k]!; const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!; x.translate(64, 64); x.rotate({ up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2, hop: 0 }[k]); x.fillStyle = '#fff'; x.strokeStyle = 'rgba(20,10,34,.95)'; x.lineWidth = 12; x.lineJoin = 'round'; x.beginPath(); x.moveTo(0, -44); x.lineTo(40, 2); x.lineTo(16, 2); x.lineTo(16, 42); x.lineTo(-16, 42); x.lineTo(-16, 2); x.lineTo(-40, 2); x.closePath(); x.stroke(); x.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; this.tex.push(t); return (this.icons[k] = t); }

  // ---------------------------------------------------------------- what the game tells the world
  /** dir = where the ball goes, mine = felt in your own hand */
  hit(p: THREE.Vector3, color: string, power: number, mine: boolean, dir?: THREE.Vector3) {
    const U = this.place.dome.uniforms; if (mine) { U.uW.value.set(p.x, p.z, 0, 0.35 + power * 0.65); U.uHit.value.set(p.x * 0.3, 0.02, 0, 0.25 + 0.75 * power); this.drift.gust(p, 0.4 + power); } else U.uW2.value.set(p.x, p.z, 0, 0.3 + power * 0.5);
    this.ringAt(p, '#ffffff', 0.16 + power * 0.34, 0.2, false); if (mine) { this.ringAt(p, color, 0.3 + power * 0.7, 0.34, false); this.punch = Math.max(this.punch, power); if (this.flashes) this.flash = Math.max(this.flash, 0.03 + power * 0.05); }
    if (dir) { this.squash = mine ? 0.55 + 0.45 * power : 0.3; this.squashN.copy(dir).normalize(); if (mine) { this.kick.addScaledVector(this.squashN, 0.035 + 0.075 * power); this.roll += (p.x >= 0 ? -1 : 1) * (0.006 + 0.014 * power); } }
    const c = C(color), n = Math.round((mine ? 8 : 4) + power * 14), P = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute, K = this.sparks.geometry.getAttribute('color') as THREE.BufferAttribute; for (let i = 0; i < n; i++) { const j = this.spN = (this.spN + 1) % SPARKS, s = this.sp[j], w = i % 2; P.setXYZ(j, p.x, p.y, p.z); K.setXYZ(j, w ? 1 : c.r, w ? 1 : c.g, w ? 1 : c.b); s.v.set(Math.random() - 0.5, Math.random() - 0.35, Math.random() - 0.5).normalize().multiplyScalar(1 + Math.random() * 3 * (0.4 + power)); if (dir) s.v.addScaledVector(this.squashN, 1.6 * power); s.t = 0; } K.needsUpdate = true;
  }
  /** the ball stays pressed as long as it touches the rubber */
  squeeze(k: number) { this.squash = Math.max(this.squash, k); }
  /** the air gives way */
  impact(p: THREE.Vector3, color = '#ffffff') { if (!this.flashes) return; this.burst = 1; _a.copy(p).project(this.camera); this.final.uniforms.uAt.value.set(_a.x * 0.5 + 0.5, _a.y * 0.5 + 0.5); this.final.uniforms.uTint.value.set(color); }
  /** how far the world has grown, 0..1 */
  grow(g: number) { this.grown = g; }
  /** a hasty hand: the colour leaves the world for a moment */
  rushed() { this.rushT = 1; }
  get growth() { return this.place.growth; }
  /** everything that appears later is drawn once now, so nothing stutters when it comes */
  warm() { for (const k of Object.keys(KEY_GLYPH) as Key[]) this.icon(k); this.ringAt(v3(0, 0.9, -1), '#ffffff', 0.01, 0.1, true); this.cue('left', v3(0, 0.9, 0), 0.5, false); this.hopCue(v3(0, 0, 1), 0.5); this.macro?.start('#ff7a3d', 0.5, 1, true); this.macro?.render(this.renderer, 0); if (this.macro) this.macro.t = 9; }
  closeUp(color: string, power: number, top: number, fh: boolean, right: boolean) { if (this.macro && !this.lite) { this.macro.start(color, power, top, fh); this.final.uniforms.uSide.value = right ? 1 : -1; } }
  bounce(x: number, z: number, color: string) { this.ringAt(v3(x, TABLE.H + 0.006, z), color, 0.2, 0.3, true); this.squash = Math.max(this.squash, 0.35); this.squashN.set(0, 1, 0); }
  private ringAt(p: THREE.Vector3, c: string, k: number, life: number, lie: boolean) { const m = new THREE.Mesh(RING_G, new THREE.MeshBasicMaterial({ color: C(c).lerp(C('#ffffff'), 0.35), map: this.halfRing(), transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); m.userData.noMirror = true; m.position.copy(p); m.renderOrder = 5; if (lie) m.rotation.x = -Math.PI / 2; this.scene.add(m); this.rings.push({ m, t: 0, life, k, flat: lie }); }
  broke() { this.grayT = 1; if (this.flashes) this.flash = 0.18; } mend() { this.grayT = 0; this.flash = this.flashes ? 0.18 : 0; this.pts = []; this.squash = 0; }
  /** the wall behind the opponent turns into a memory for a while; null = back to today */
  remember(m: Memory | null, seconds = 0) { if (m) { this.mem = m; this.memT = seconds; this.place.dome.uniforms.tMem.value = m.target.texture; m.render(this.renderer, 0, true); this.onMemory?.(m.def.text); } else this.memT = 0; }
  get memory() { return smooth(this.memK); }
  /** spin in rad/s of the real shot (slowed for the eye) */
  setSpin(w: { x: number; y: number; z: number }) { this.omega.set(w.x, w.y, w.z).multiplyScalar(0.16); }
  setBall(p: THREE.Vector3, color: string, on: boolean, dt: number) {
    this.ball.visible = this.halo.visible = this.ribbon.visible = this.shadow.visible = on; if (!on) return; this.ball.position.copy(p); const w = this.omega.length(); if (w > 0.01) this.ball.quaternion.premultiply(_q.setFromAxisAngle(_a.copy(this.omega).divideScalar(w), w * dt)); this.squash *= Math.exp(-dt * 22);
    // squeezed along the direction of the hit: scale in the frame of that direction
    const s = this.squash * 0.42, m = this.ball.matrix; _s.set(1 + s * 0.4, 1 + s * 0.4, 1 - s); _r.setFromUnitVectors(_z, this.squashN); m.makeRotationFromQuaternion(_r).scale(_s).multiply(_m.makeRotationFromQuaternion(_r.invert())).multiply(_m.makeRotationFromQuaternion(this.ball.quaternion)).setPosition(p); this.ball.matrixAutoUpdate = false; this.ball.matrixWorldNeedsUpdate = true;
    const over = Math.abs(p.x) < TABLE.halfW && Math.abs(p.z) < TABLE.halfL; this.shadow.position.set(p.x, over ? TABLE.H + 0.004 : 0.012, p.z); this.shadow.scale.setScalar(1 + Math.max(0, p.y - (over ? TABLE.H : 0)) * 0.8);
    this.rib.lerp(C(color), 1 - Math.exp(-dt * 26)); (this.halo.material as THREE.MeshBasicMaterial).color.copy(this.rib); this.halo.position.copy(p); this.halo.quaternion.copy(this.camera.quaternion); if (!this.pts.length || this.pts[0].distanceToSquared(p) > 1e-6) this.pts.unshift(p.clone()); while (this.pts.length > RIB) this.pts.pop(); const P = this.ribbon.geometry.getAttribute('position') as THREE.BufferAttribute, K = this.ribbon.geometry.getAttribute('color') as THREE.BufferAttribute, n = this.pts.length;
    for (let i = 0; i < RIB; i++) { const a = this.pts[Math.min(i, n - 1)], b = this.pts[Math.min(i + 1, n - 1)] ?? a, d = _a.subVectors(a, b), side = _b.subVectors(this.camera.position, a).cross(d); if (side.lengthSq() < 1e-9) side.set(0, 1, 0); side.normalize().multiplyScalar(0.026 * (1 - i / RIB) * (0.8 + 0.2 * Math.sin(i * 2.1))); P.setXYZ(i * 2, a.x + side.x, a.y + side.y, a.z + side.z); P.setXYZ(i * 2 + 1, a.x - side.x, a.y - side.y, a.z - side.z); const f = Math.max(0, 1 - i / Math.min(RIB, n)) ** 0.8 * 0.85, w = Math.max(0, 1 - i / 7); for (const o of [0, 1]) K.setXYZW(i * 2 + o, this.rib.r + (1 - this.rib.r) * w, this.rib.g + (1 - this.rib.g) * w, this.rib.b + (1 - this.rib.b) * w, f); } P.needsUpdate = K.needsUpdate = true;
  }
  /** the cue: key, place and seconds until the beat (as the player feels them) */
  cue(k: Key | null, p: THREE.Vector3 | null, due: number, late: boolean) {
    this.mark.visible = !!k && !!p; if (k && p) { this.mark.position.copy(p); this.mark.quaternion.copy(this.camera.quaternion); const c = C(KEY_COLOR[k]), d = this.camera.position.distanceTo(p) * 0.3; this.mark.scale.setScalar(clamp(d, 0.7, 1.5)); (this.markRing.material as THREE.MeshBasicMaterial).color.copy(Math.abs(due) < 0.05 ? C('#ffffff') : c); const r = 0.17 + clamp(due, 0, 1) * 0.85; this.markRing.scale.setScalar(r); this.markEdge.scale.setScalar(r); const o = clamp(1.25 - due, 0, 1); (this.markRing.material as THREE.MeshBasicMaterial).opacity = o; (this.markEdge.material as THREE.MeshBasicMaterial).opacity = o * 0.75; const m = this.markIcon.material as THREE.SpriteMaterial; m.map = this.icon(k); m.opacity = late ? 0.4 : clamp(1.7 - due * 1.1, 0.3, 1); m.color.copy(c).lerp(C('#ffffff'), 0.35); (this.markCore.material as THREE.MeshBasicMaterial).opacity = 0.72 * m.opacity; m.needsUpdate = true; }
    for (const s of [0, 1]) { const on = k && p && (p.x >= 0 ? 1 : 0) === s ? clamp(1 - due * 0.9, 0.12, 1) * 0.5 : 0; this.laneK[s] += (on - this.laneK[s]) * 0.25; const m = this.lanes[s].material as THREE.MeshBasicMaterial; m.opacity = this.laneK[s]; if (on) m.color.copy(C(KEY_COLOR[k!])); }
  }
  hopCue(p: THREE.Vector3 | null, due: number) { this.hopRing.visible = !!p; if (p) { this.hopRing.position.set(p.x, 0.03, p.z); this.hopRing.scale.setScalar(0.42 + clamp(due, 0, 1) * 1.6); (this.hopRing.material as THREE.MeshBasicMaterial).opacity = clamp(1.2 - due * 1.4, 0, 1); } }

  /** beat = position in the song, energy 0..1 = how long the streak is */
  update(dt: number, beat: number, energy: number) {
    this.time += dt; const ph = ((beat % 1) + 1) % 1, pulse = beat >= -4 ? Math.exp(-ph * 4.5) : 0.2; this.energy += (energy - this.energy) * (1 - Math.exp(-dt * 2.5)); const E = this.energy, U = this.place.dome.uniforms; U.uPulse.value = pulse; U.uE.value = E; U.uT.value = this.time; U.uW.value.z += dt; U.uW2.value.z += dt; U.uHit.value.z += dt; this.rushT *= Math.exp(-dt * 2.2); U.uRush.value = this.rushT * 0.75; const G = this.place.growth; this.place.grow(G + (this.grown - G) * (1 - Math.exp(-dt * 0.9))); this.drift.update(dt, this.time, E, this.place.state);
    for (const r of this.rings) { r.t += dt; const u = r.t / r.life; r.m.scale.setScalar(r.k * (0.12 + 0.9 * smooth(u))); (r.m.material as THREE.MeshBasicMaterial).opacity = 0.62 * (1 - u) ** 1.4; if (!r.flat) r.m.quaternion.copy(this.camera.quaternion); } this.rings = this.rings.filter(r => { if (r.t < r.life) return true; this.scene.remove(r.m); (r.m.material as THREE.Material).dispose(); return false; });
    const P = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < SPARKS; i++) { const o = this.sp[i]; if (o.t > 0.42) { if (P.getY(i) > -50) P.setY(i, -99); continue; } o.t += dt; o.v.multiplyScalar(1 - 3.4 * dt); o.v.y -= 5 * dt; P.setXYZ(i, P.getX(i) + o.v.x * dt, P.getY(i) + o.v.y * dt, P.getZ(i) + o.v.z * dt); } P.needsUpdate = true;
    // ---- memory on the wall
    if (this.mem) { this.memT -= dt; this.memK = clamp(this.memK + (this.memT > 0 ? dt / 1.1 : -dt / 0.8), 0, 1); U.uMem.value = this.memK; if (this.memK > 0) this.mem.render(this.renderer, dt); else if (this.memT <= 0) this.mem = null; }
    this.flash *= Math.exp(-dt * 11); this.punch *= Math.exp(-dt * 7); this.kick.multiplyScalar(Math.exp(-dt * 13)); this.roll *= Math.exp(-dt * 9); this.gray += (this.grayT - this.gray) * (1 - Math.exp(-dt * 12)); this.burst *= Math.exp(-dt * 9); const X = this.final.uniforms; X.uFlash.value = this.flash; X.uGray.value = this.gray * 0.8; X.uT.value = this.time; X.uBurst.value = Math.max(this.burst, this.flashes ? this.punch * 0.22 : 0);
    const on = this.macro?.on ? 1 : 0; this.macroIn = clamp(this.macroIn + (on ? dt / 0.09 : -dt / 0.13), 0, 1); X.uMacro.value = this.macroIn; if (on) this.macro!.render(this.renderer, dt);
    const c = this.camera; c.position.copy(this.cam.pos).add(this.kick); c.lookAt(_a.copy(this.cam.look).addScaledVector(this.kick, 0.6)); c.rotateZ(this.roll); const asp = c.aspect, fov = this.cam.fov - this.punch * 2.6; c.fov = asp < 1.2 ? Math.min(88, 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.min(1.75, 1.2 / asp)) * 180 / Math.PI) : fov; c.updateProjectionMatrix();
    // a slow computer: first fewer points, then no mirror and no glow
    this.frameN++; if (this.frameN > 60) { this.slow += ((dt > 0.0205 ? 1 : 0) - this.slow) * 0.02; if (this.slow > 0.6 && this.step < 3) { this.step++; this.slow = 0; this.frameN = 0; if (this.step === 1) this.renderer.setPixelRatio(Math.min(1, window.devicePixelRatio)); else if (this.step === 2) this.place.mirrorOn(false); else { this.lite = true; this.bloom.enabled = false; this.renderer.setPixelRatio(0.8); } if (this.step !== 2) this.resize(window.innerWidth, window.innerHeight); } }
  }
  render() { this.place.light(this.scene, this.renderer); this.composer?.render(); }
  resize(w: number, h: number) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.composer?.setPixelRatio(this.renderer.getPixelRatio()); this.composer?.setSize(w, h); this.final.uniforms.uAsp.value = w / h; }
  dispose() {
    this.rings.forEach(r => { (r.m.material as THREE.Material).dispose(); }); this.trash.forEach(t => t.dispose()); this.tex.forEach(t => t.dispose()); this.drift.dispose(); this.place.dispose(); this.macro?.dispose(); this.composer?.dispose(); this.bloom.dispose(); this.composer = null;
    this.renderer.toneMapping = this.oldTone; this.renderer.toneMappingExposure = this.oldExp; this.renderer.setPixelRatio(this.oldRatio); this.renderer.shadowMap.enabled = this.oldShadow;
  }
}
const RING_G = new THREE.PlaneGeometry(2, 2); const RIB = 26, SPARKS = 260; const _a = v3(), _b = v3(), _s = v3(), _z = v3(0, 0, 1), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion();
