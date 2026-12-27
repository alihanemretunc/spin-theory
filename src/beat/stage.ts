// The world of Rally Beat: a table that flies through neon space on the beat.

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { NET, TABLE } from '../engine/physics';
import { clamp, smooth } from '../engine/math';
import type { Key } from './rules';

export interface Theme { top: string; mid: string; low: string; sun: string; a: string; b: string; floor: string; shape: 'ring' | 'gate' | 'hex' | 'shard' }
export const THEMES: Record<string, Theme> = {
  'karlsson-jha': { top: '#150a3a', mid: '#8a2bb8', low: '#ff7a4d', sun: '#ffd36b', a: '#ff8a3d', b: '#ff3d9a', floor: '#1a0b33', shape: 'gate' },
  'lebrun-gauzy': { top: '#04123d', mid: '#1552d6', low: '#48e1ff', sun: '#fff27a', a: '#ffe14a', b: '#3d7bff', floor: '#071640', shape: 'ring' },
  'malong-assar': { top: '#0b0207', mid: '#5c0a1d', low: '#ff3b2f', sun: '#ff5a3c', a: '#ff2e4d', b: '#ffb03d', floor: '#170409', shape: 'gate' },
  'lin-harimoto': { top: '#080a2e', mid: '#4a1fa8', low: '#7dffd8', sun: '#d8c6ff', a: '#8dffd6', b: '#a06bff', floor: '#0d0b30', shape: 'hex' },
  'moregardh-falck': { top: '#020d1c', mid: '#0a3f66', low: '#2fb8a8', sun: '#a8e6e0', a: '#38e0c6', b: '#5fa8ff', floor: '#041824', shape: 'shard' },
  'fan-lin': { top: '#12021f', mid: '#a3106e', low: '#ffd23f', sun: '#fff0a8', a: '#ffcf3d', b: '#ff3dbb', floor: '#1f0528', shape: 'ring' },
};
export const KEY_COLOR: Record<Key, string> = { left: '#ff3d8b', right: '#25d0ff', down: '#7dff6b', up: '#ffc53d', hop: '#c79bff' };
export const KEY_GLYPH: Record<Key, string> = { left: '←', right: '→', down: '↓', up: '↑', hop: '⤒' };

const C = (h: string, k = 1) => new THREE.Color(h).multiplyScalar(k), v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const neon = (c: string, k = 1.7, o = 1) => new THREE.MeshBasicMaterial({ color: C(c, k), transparent: o < 1, opacity: o, depthWrite: o >= 1, toneMapped: false, fog: false, side: THREE.DoubleSide });

const FINAL = {
  uniforms: { tDiffuse: { value: null }, uAb: { value: 0 }, uFlash: { value: 0 }, uTint: { value: new THREE.Color('#fff') }, uLines: { value: 0 }, uGray: { value: 0 }, uT: { value: 0 }, uAsp: { value: 1.7 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uAb,uFlash,uLines,uGray,uT,uAsp; uniform vec3 uTint; varying vec2 vUv;
    float h(float n){ return fract(sin(n)*43758.5453); }
    void main(){ vec2 d = vUv-.5; float r = length(d*vec2(uAsp,1.)); vec2 o = d*uAb*r; vec3 c = vec3(texture2D(tDiffuse,vUv+o).r, texture2D(tDiffuse,vUv).g, texture2D(tDiffuse,vUv-o).b);
      if(uLines>.01){ float a = atan(d.y,d.x*uAsp)/6.2832+.5, k = floor(a*150.), q = h(k+floor(uT*18.)*7.), f = abs(fract(a*150.)-.5)*2.; c += uTint*uLines*step(.8,q)*(1.-f)*smoothstep(.42,.95,r)*.55; }
      c = mix(c, vec3(dot(c,vec3(.3,.59,.11)))*vec3(1.12,.82,.92), uGray); c += uTint*uFlash; c *= 1.-smoothstep(.55,1.25,r)*.55; gl_FragColor = vec4(c,1.); }`,
};

export class Stage {
  scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.05, 260);
  private composer: EffectComposer | null = null; private final: ShaderPass; private bloom: UnrealBloomPass; private oldTone: THREE.ToneMapping; private oldExp: number; private oldRatio: number;
  private sky: THREE.ShaderMaterial; private grid: THREE.ShaderMaterial; private deck: THREE.ShaderMaterial; private frames: THREE.Mesh[] = []; private shards: THREE.InstancedMesh; private shardAt: { x: number; y: number; z: number; r: number; s: number }[] = [];
  private lanes: THREE.Mesh[] = []; private edge: THREE.MeshBasicMaterial; private rings: { m: THREE.Mesh; t: number; life: number; k: number; flat: boolean }[] = []; private sparks: THREE.Points; private sp: { v: THREE.Vector3; t: number }[] = []; private spN = 0;
  private ball: THREE.Mesh; private glow: THREE.Sprite; private ribbon: THREE.Mesh; private pts: THREE.Vector3[] = []; private rib = C('#ffffff');
  private mark = new THREE.Group(); private markRing: THREE.Mesh; private markCore: THREE.Mesh; private markIcon: THREE.Sprite; private icons: Partial<Record<Key, THREE.Texture>> = {}; private hopRing: THREE.Mesh; private laneK = [0, 0];
  private flash = 0; private ab = 0; private punch = 0; private gray = 0; private grayT = 0; private energy = 0; private time = 0; private wave = { t: 9, x: 0, z: 0 }; private frameN = 0; private slow = 0; private tex: THREE.Texture[] = [];
  readonly cam = { pos: v3(0, 1.8, 5), look: v3(0, 0.9, 0), fov: 60 };
  constructor(private renderer: THREE.WebGLRenderer, public th: Theme, private lite = false) {
    this.oldTone = renderer.toneMapping; this.oldExp = renderer.toneMappingExposure; this.oldRatio = renderer.getPixelRatio(); const S = this.scene; S.fog = new THREE.Fog(th.top, 16, 90);
    // ---- light for the cel shading: a key light, a coloured edge from behind
    S.add(new THREE.HemisphereLight('#ffffff', th.mid, 1.35)); const key = new THREE.DirectionalLight('#ffffff', 1.7); key.position.set(2.5, 6, 4); const rim = new THREE.DirectionalLight(th.a, 0.9); rim.position.set(-4, 3, -6); S.add(key, rim);
    this.sky = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: C(th.top) }, b: { value: C(th.mid) }, c: { value: C(th.low) }, s: { value: C(th.sun) }, uP: { value: 0 }, uT: { value: 0 }, uE: { value: 0 } },
      vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform vec3 a,b,c,s; uniform float uP,uT,uE; varying vec3 p; float h(vec2 q){ return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453); }
        void main(){ float y = p.y; vec3 col = mix(c*1.1, b, smoothstep(-.02,.2,y)); col = mix(col, a, smoothstep(.12,.62,y)); col = mix(col, a*.7, smoothstep(0.,-.25,y));
          vec2 q = vec2(atan(p.x,-p.z), y-.15); float r = length(q)/(.25+.012*uP), bar = step(.5, fract((q.y+.3)*26.-uT*.25)); float sun = smoothstep(1.,.97,r); col = mix(col, s*(1.15+.35*uP)*(1.-.25*max(0.,-q.y*4.)), sun*(q.y>-.02?1.:1.-bar*.85)); col += s*.35*exp(-r*1.4)*(1.+uP*.8);
          float an = atan(q.y,q.x), ray = smoothstep(.6,1.,sin(an*14.+uT*.6)); col += s*ray*.10*exp(-r*.55)*(.4+uE);
          vec2 g = floor(vec2(atan(p.x,-p.z)*60., p.y*90.)); float st = step(.9965,h(g))*smoothstep(.12,.4,y); col += st*(.6+.6*sin(uT*3.+h(g+1.)*20.)); gl_FragColor = vec4(col,1.); }` });
    S.add(new THREE.Mesh(new THREE.SphereGeometry(180, 40, 24), this.sky));
    const gridGL = `varying vec2 q; uniform float uT,uP,uE; uniform vec3 a,b,f; float line(float v,float w){ float d = abs(fract(v)-.5)*2.; float aa = fwidth(v)*2.2; return smoothstep(1.-w-aa,1.-w+aa*.2,d); }`;
    this.grid = new THREE.ShaderMaterial({ fog: false, transparent: true, uniforms: { uT: { value: 0 }, uP: { value: 0 }, uE: { value: 0 }, a: { value: C(th.a) }, b: { value: C(th.b) }, f: { value: C(th.floor) } }, vertexShader: 'varying vec2 q; void main(){ q = vec2(position.x,-position.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: gridGL + `void main(){ vec2 g = vec2(q.x*.16, (q.y-uT)*.16); float l = max(line(g.x,.035),line(g.y,.05)); float d = length(q)/95.; vec3 c = mix(f, mix(a,b,.5+.5*sin(q.x*.05)), l*(.75+.7*uP)); gl_FragColor = vec4(c*(1.+l*.6), 1.-smoothstep(.55,1.,d)); }` });
    const gm = new THREE.Mesh(new THREE.PlaneGeometry(240, 200), this.grid); gm.rotation.x = -Math.PI / 2; gm.position.y = -4.2; S.add(gm);
    // ---- the platform the players stand on: waves run out from every hit
    this.deck = new THREE.ShaderMaterial({ transparent: true, fog: false, uniforms: { uT: { value: 0 }, uP: { value: 0 }, uE: { value: 0 }, uW: { value: 9 }, uC: { value: new THREE.Vector2() }, a: { value: C(th.a) }, b: { value: C(th.b) }, f: { value: C(th.floor) } }, vertexShader: 'varying vec2 q; void main(){ q = vec2(position.x,-position.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: gridGL + `uniform float uW; uniform vec2 uC; void main(){ vec2 e = abs(q)/vec2(3.7,5.7); float edge = max(e.x,e.y); if(edge>1.) discard; float l = max(line(q.x,.03),line(q.y,.03))*.35; float r = length(q-uC), w = exp(-pow((r-uW*7.)*2.2,2.))*exp(-uW*1.8); vec3 c = f*1.25 + mix(b,a,w)*(l*(.5+uE*.6)+w*(.55+uE*.45)) + a*smoothstep(.965,.985,edge)*(1.3+uP*1.4); gl_FragColor = vec4(c, .93); }` });
    const dm = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 11.4), this.deck); dm.rotation.x = -Math.PI / 2; S.add(dm);
    // ---- table
    const top = new THREE.Mesh(new THREE.BoxGeometry(TABLE.W, 0.03, TABLE.L), new THREE.MeshBasicMaterial({ color: C(th.floor, 1.6).lerp(C(th.b), 0.22), fog: false })); top.position.y = TABLE.H - 0.015; S.add(top); this.edge = neon(th.a, 1.9);
    const bar = (w: number, l: number, x: number, z: number, m: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.034, l), m); b.position.set(x, TABLE.H - 0.014, z); S.add(b); }; for (const s of [-1, 1]) { bar(0.022, TABLE.L, s * TABLE.halfW, 0, this.edge); bar(TABLE.W, 0.022, 0, s * TABLE.halfL, this.edge); } bar(0.007, TABLE.L, 0, 0, neon('#ffffff', 1.1));
    const leg = new THREE.MeshBasicMaterial({ color: C(th.floor, 0.7), fog: false }); for (const z of [-0.85, 0.85]) { const l = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.7, 0.05), leg); l.position.set(0, 0.37, z); S.add(l); }
    const net = new THREE.Mesh(new THREE.PlaneGeometry(NET.halfSpan * 2, NET.h), new THREE.MeshBasicMaterial({ color: C(th.b, 0.9), transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, fog: false })); net.position.y = TABLE.H + NET.h / 2; const tape = new THREE.Mesh(new THREE.BoxGeometry(NET.halfSpan * 2, 0.014, 0.008), neon('#ffffff', 1.5)); tape.position.y = NET.top; S.add(net, tape);
    for (const s of [0, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(TABLE.halfW - 0.02, TABLE.halfL - 0.03), neon(KEY_COLOR[s ? 'right' : 'left'], 1, 0.001)); m.rotation.x = -Math.PI / 2; m.position.set((s ? 1 : -1) * TABLE.halfW / 2, TABLE.H + 0.003, TABLE.halfL / 2); S.add(m); this.lanes.push(m); }
    // ---- gates that rush by, one every two beats
    const shape = th.shape === 'ring' ? new THREE.TorusGeometry(7.5, 0.075, 8, 72) : th.shape === 'hex' ? new THREE.TorusGeometry(7.8, 0.085, 6, 6) : th.shape === 'shard' ? new THREE.TorusGeometry(8, 0.085, 6, 3) : new THREE.TorusGeometry(8.4, 0.085, 6, 4); if (th.shape === 'gate') shape.rotateZ(Math.PI / 4);
    for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(shape, neon(i % 2 ? th.a : th.b, 1.7)); this.frames.push(m); S.add(m); }
    this.shards = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.16, 0), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), lite ? 70 : 170); this.shards.frustumCulled = false; const col = new THREE.Color();
    for (let i = 0; i < this.shards.count; i++) { const a = Math.random() * 6.28, r = 7 + Math.random() * 18; this.shardAt.push({ x: Math.cos(a) * r, y: Math.sin(a) * r * 0.7 + 2.5, z: -Math.random() * 90, r: Math.random() * 6, s: 0.5 + Math.random() * 1.8 }); this.shards.setColorAt(i, col.copy(C(i % 3 ? th.a : th.b, 1.4))); } S.add(this.shards);
    // ---- ball, its ribbon, the marks
    const dot = this.softDot(); this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.034, 20, 14), neon('#ffffff', 2.2)); this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); this.glow.scale.setScalar(0.42);
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RIB * 6), 3)); rg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(RIB * 8), 4)); const ix: number[] = []; for (let i = 0; i < RIB - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); rg.setIndex(ix);
    this.ribbon = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false })); this.ribbon.frustumCulled = false; S.add(this.ball, this.glow, this.ribbon);
    const over = (m: THREE.MeshBasicMaterial) => { m.depthTest = false; m.transparent = true; return m; }; this.markRing = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48), over(neon('#ffffff', 1.6, 0.95))); this.markCore = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48), over(neon('#ffffff', 1.3, 0.9))); this.markCore.scale.setScalar(0.17);
    this.markIcon = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, toneMapped: false })); this.markIcon.scale.setScalar(0.25); this.mark.add(this.markRing, this.markCore, this.markIcon); this.mark.renderOrder = 20; this.mark.children.forEach(c => { c.renderOrder = 20; }); S.add(this.mark);
    this.hopRing = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 56), neon(KEY_COLOR.hop, 1.7, 0.9)); this.hopRing.rotation.x = -Math.PI / 2; S.add(this.hopRing);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3).fill(-99), 3)); sg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3)); this.sparks = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.075, map: dot, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); this.sparks.frustumCulled = false; for (let i = 0; i < SPARKS; i++) this.sp.push({ v: v3(), t: 9 }); S.add(this.sparks);
    // ---- picture
    renderer.toneMapping = THREE.NoToneMapping; renderer.toneMappingExposure = 1; renderer.setPixelRatio(Math.min(window.devicePixelRatio, lite ? 1 : 1.25)); const w = window.innerWidth, hh = window.innerHeight;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, hh / 2), 0.62, 0.55, 1.12); this.final = new ShaderPass(FINAL); this.composer = new EffectComposer(renderer); this.composer.addPass(new RenderPass(S, this.camera)); if (!lite) this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass()); this.composer.addPass(this.final); this.resize(w, hh);
  }
  private softDot() { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); this.tex.push(t); return t; }
  private icon(k: Key): THREE.Texture { if (this.icons[k]) return this.icons[k]!; const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!; x.translate(64, 64); x.rotate({ up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2, hop: 0 }[k]); x.fillStyle = '#fff'; x.strokeStyle = 'rgba(10,5,25,.9)'; x.lineWidth = 9; x.lineJoin = 'round'; x.beginPath(); x.moveTo(0, -44); x.lineTo(40, 2); x.lineTo(16, 2); x.lineTo(16, 42); x.lineTo(-16, 42); x.lineTo(-16, 2); x.lineTo(-40, 2); x.closePath(); x.stroke(); x.fill(); const t = new THREE.CanvasTexture(c); this.tex.push(t); return (this.icons[k] = t); }

  // ---------------------------------------------------------------- what the game tells the world
  hit(p: THREE.Vector3, color: string, power: number, mine: boolean) {
    this.wave = { t: 0, x: p.x, z: p.z }; this.ringAt(p, color, 0.5 + power * 0.9, 0.42, false); if (mine) { this.ringAt(p, '#ffffff', 0.35 + power * 0.5, 0.25, false); this.flash = Math.max(this.flash, 0.05 + power * 0.08); this.ab = 0.01 + power * 0.022; this.punch = Math.max(this.punch, power); }
    const c = C(color, 1.8), n = Math.round((mine ? 16 : 7) + power * 22), P = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute, K = this.sparks.geometry.getAttribute('color') as THREE.BufferAttribute; for (let i = 0; i < n; i++) { const j = this.spN = (this.spN + 1) % SPARKS, s = this.sp[j]; P.setXYZ(j, p.x, p.y, p.z); K.setXYZ(j, c.r, c.g, c.b); s.v.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(1.5 + Math.random() * 4 * (0.5 + power)); s.t = 0; }
  }
  bounce(x: number, z: number, color: string) { this.ringAt(v3(x, TABLE.H + 0.006, z), color, 0.34, 0.38, true); }
  private ringAt(p: THREE.Vector3, c: string, k: number, life: number, flat: boolean) { const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40), neon(c, 1.8, 0.9)); (m.material as THREE.MeshBasicMaterial).blending = THREE.AdditiveBlending; m.position.copy(p); if (flat) m.rotation.x = -Math.PI / 2; this.scene.add(m); this.rings.push({ m, t: 0, life, k, flat }); }
  broke() { this.grayT = 1; this.ab = 0.14; this.flash = 0.22; } mend() { this.grayT = 0; this.flash = 0.16; this.pts = []; }
  setBall(p: THREE.Vector3, color: string, on: boolean, dt: number) {
    this.ball.visible = this.glow.visible = this.ribbon.visible = on; if (!on) return; this.ball.position.copy(p); this.glow.position.copy(p); this.rib.lerp(C(color, 1.5), 1 - Math.exp(-dt * 26)); (this.glow.material as THREE.SpriteMaterial).color.copy(this.rib);
    if (!this.pts.length || this.pts[0].distanceToSquared(p) > 1e-6) this.pts.unshift(p.clone()); while (this.pts.length > RIB) this.pts.pop(); const P = this.ribbon.geometry.getAttribute('position') as THREE.BufferAttribute, K = this.ribbon.geometry.getAttribute('color') as THREE.BufferAttribute, n = this.pts.length;
    for (let i = 0; i < RIB; i++) { const a = this.pts[Math.min(i, n - 1)], b = this.pts[Math.min(i + 1, n - 1)] ?? a, d = _a.subVectors(a, b), side = _b.subVectors(this.camera.position, a).cross(d); if (side.lengthSq() < 1e-9) side.set(0, 1, 0); side.normalize().multiplyScalar(0.03 * (1 - i / RIB)); P.setXYZ(i * 2, a.x + side.x, a.y + side.y, a.z + side.z); P.setXYZ(i * 2 + 1, a.x - side.x, a.y - side.y, a.z - side.z); const f = Math.max(0, 1 - i / Math.min(RIB, n)) * 0.85; for (const o of [0, 1]) K.setXYZW(i * 2 + o, this.rib.r, this.rib.g, this.rib.b, f); } P.needsUpdate = K.needsUpdate = true;
  }
  /** the cue: key, place and seconds until the beat (as the player feels them) */
  cue(k: Key | null, p: THREE.Vector3 | null, due: number, late: boolean) {
    this.mark.visible = !!k && !!p; if (k && p) { this.mark.position.copy(p); this.mark.quaternion.copy(this.camera.quaternion); const c = C(KEY_COLOR[k], 1.5), d = this.camera.position.distanceTo(p) * 0.3; this.mark.scale.setScalar(clamp(d, 0.7, 1.5)); (this.markRing.material as THREE.MeshBasicMaterial).color.copy(c); (this.markCore.material as THREE.MeshBasicMaterial).color.copy(Math.abs(due) < 0.05 ? C('#ffffff', 2) : c); this.markRing.scale.setScalar(0.17 + clamp(due, 0, 1) * 0.85); (this.markRing.material as THREE.MeshBasicMaterial).opacity = clamp(1.15 - due, 0, 0.95); const m = this.markIcon.material as THREE.SpriteMaterial; m.map = this.icon(k); m.opacity = late ? 0.4 : clamp(1.6 - due * 1.2, 0.25, 1); m.color.copy(C(KEY_COLOR[k], 1.25)).lerp(C('#ffffff', 1.1), 0.25); m.needsUpdate = true; }
    for (const s of [0, 1]) { const on = k && p && (p.x >= 0 ? 1 : 0) === s ? clamp(1 - due * 0.9, 0.12, 1) * 0.42 : 0; this.laneK[s] += (on - this.laneK[s]) * 0.25; const m = this.lanes[s].material as THREE.MeshBasicMaterial; m.opacity = this.laneK[s]; if (on) m.color.copy(C(KEY_COLOR[k!], 0.9)); }
  }
  hopCue(p: THREE.Vector3 | null, due: number) { this.hopRing.visible = !!p; if (p) { this.hopRing.position.set(p.x, 0.03, p.z); this.hopRing.scale.setScalar(0.42 + clamp(due, 0, 1) * 1.6); (this.hopRing.material as THREE.MeshBasicMaterial).opacity = clamp(1.1 - due * 1.4, 0, 0.9); } }

  /** beat = position in the song, energy 0..1 = how long the streak is */
  update(dt: number, beat: number, energy: number) {
    this.time += dt; const pulse = beat >= -4 ? Math.exp(-((beat % 1 + 1) % 1) * 4.5) : 0.2; this.energy += (energy - this.energy) * (1 - Math.exp(-dt * 2.5)); const E = this.energy, U = this.sky.uniforms, travel = beat * 3.1;
    U.uP.value = pulse; U.uT.value = this.time; U.uE.value = E; for (const m of [this.grid, this.deck]) { m.uniforms.uP.value = pulse; m.uniforms.uE.value = E; } this.grid.uniforms.uT.value = travel; this.wave.t += dt; this.deck.uniforms.uW.value = this.wave.t; this.deck.uniforms.uC.value.set(this.wave.x, this.wave.z); this.edge.color.copy(C(this.th.a, 1.5 + pulse * 0.9 + E));
    this.frames.forEach((m, i) => { const z = ((i * 9 + travel * 2.9) % 108) - 96; m.position.set(0, 2.2, z); const n = clamp((14 - z) / 12, 0, 1); m.scale.setScalar(1 + pulse * 0.03 + E * 0.05); m.rotation.z = this.th.shape === 'ring' ? 0 : Math.sin(beat * 0.196 + i * 0.5) * (0.15 + E * 0.5); m.visible = n > 0.02 && z < 4.5; });
    const q = _q.identity(), s = v3(), p = v3(); for (let i = 0; i < this.shards.count; i++) { const o = this.shardAt[i]; o.z += dt * (9 + 16 * E); if (o.z > 9) o.z -= 98; q.setFromAxisAngle(_a.set(0.4, 1, 0.2).normalize(), this.time * 1.4 + o.r); this.shards.setMatrixAt(i, _m.compose(p.set(o.x, o.y, o.z), q, s.setScalar(o.s * (0.75 + pulse * 0.5)))); } this.shards.instanceMatrix.needsUpdate = true;
    for (const r of this.rings) { r.t += dt; const u = r.t / r.life; r.m.scale.setScalar(r.k * (0.12 + 0.9 * smooth(u))); (r.m.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - u); if (!r.flat) r.m.quaternion.copy(this.camera.quaternion); } this.rings = this.rings.filter(r => { if (r.t < r.life) return true; this.scene.remove(r.m); r.m.geometry.dispose(); (r.m.material as THREE.Material).dispose(); return false; });
    const P = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < SPARKS; i++) { const o = this.sp[i]; if (o.t > 0.7) { if (P.getY(i) > -50) P.setY(i, -99); continue; } o.t += dt; o.v.multiplyScalar(1 - 3.4 * dt); o.v.y -= 3 * dt; P.setXYZ(i, P.getX(i) + o.v.x * dt, P.getY(i) + o.v.y * dt, P.getZ(i) + o.v.z * dt); } P.needsUpdate = true;
    this.flash *= Math.exp(-dt * 9); this.ab *= Math.exp(-dt * 6); this.punch *= Math.exp(-dt * 6); this.gray += (this.grayT - this.gray) * (1 - Math.exp(-dt * 12)); const F = this.final.uniforms; F.uFlash.value = this.flash; F.uAb.value = this.ab; F.uGray.value = this.gray * 0.75; F.uLines.value = clamp(E * 0.7 + this.punch * 0.9 - 0.15, 0, 1); F.uT.value = this.time; F.uTint.value.set(this.th.a).lerp(_c.set('#ffffff'), 0.6); this.bloom.strength = 0.5 + E * 0.25 + pulse * 0.1;
    const c = this.camera; c.position.copy(this.cam.pos); c.lookAt(this.cam.look); const asp = c.aspect, fov = this.cam.fov + this.punch * 5 - pulse * 0.8; c.fov = asp < 1.2 ? Math.min(88, 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.min(1.75, 1.2 / asp)) * 180 / Math.PI) : fov; c.updateProjectionMatrix();
    // a slow computer: drop the glow, then the resolution
    this.frameN++; if (this.frameN > 60) { this.slow += ((dt > 0.026 ? 1 : 0) - this.slow) * 0.02; if (this.slow > 0.7 && !this.lite) { this.lite = true; this.bloom.enabled = false; this.renderer.setPixelRatio(1); this.resize(window.innerWidth, window.innerHeight); this.slow = 0; } }
  }
  render() { this.composer?.render(); }
  resize(w: number, h: number) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.composer?.setPixelRatio(this.renderer.getPixelRatio()); this.composer?.setSize(w, h); this.final.uniforms.uAsp.value = w / h; }
  dispose() {
    this.scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const q = m.material as THREE.Material | THREE.Material[] | undefined; if (Array.isArray(q)) q.forEach(x => x.dispose()); else q?.dispose?.(); }); this.tex.forEach(t => t.dispose()); this.composer?.dispose(); this.bloom.dispose(); this.composer = null;
    this.renderer.toneMapping = this.oldTone; this.renderer.toneMappingExposure = this.oldExp; this.renderer.setPixelRatio(this.oldRatio);
  }
}
const RIB = 26, SPARKS = 420; const _a = v3(), _b = v3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _c = new THREE.Color();
