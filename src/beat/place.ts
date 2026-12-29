// The five worlds. Each was built and rendered in Blender (tools/beat/worlds.py) in five states, from barren to full.
// A level begins in one state and can end in the next: the world grows as far as the player's patience goes.

import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { TABLE, NET } from '../engine/physics';
import { clamp } from '../engine/math';
import order from './data/index.json';

const FILES = import.meta.glob('./data/worlds/*.webp', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
export type Drift = 'leaf' | 'chaff' | 'stone' | 'dust' | 'light';
export interface World {
  id: string; name: string; /** where growth starts, radians: right, up */ focus: [number, number]; /** how much the ground mirrors */ mirror: number; water: boolean;
  /** light of the barren and of the full world */ sun: [number, number, number]; light: [string, string]; power: [number, number]; sky: [string, string]; ground: [string, string]; amb: [number, number]; env: [number, number];
  shadow: number; a: string; b: string; drift: Drift; table: string;
  /** the thing that grows, in each state: where it stands (right), how high it reaches above the horizon and how wide it is (radians), so that it can swell from one picture to the next */ body?: [number, number, number][];
}
export const WORLDS: World[] = [
  { id: 'tree', name: 'The Tree', focus: [-0.10, 0.12], mirror: 0.8, water: true, sun: [3.4, 2.6, -2.6], light: ['#dfe4f2', '#ffc78e'], power: [1.82, 4.06], sky: ['#8f94a8', '#cbaaa4'], ground: ['#5a534d', '#3c4a52'], amb: [1.93, 1.84], env: [0.78, 1.03], shadow: 0.34, a: '#e8b65a', b: '#7fb7a0', drift: 'leaf', table: '#16323c', body: [8, 16, 27, 38, 46].map(H => [-Math.atan(11 / (58 + 1.15 * H)), Math.atan(H / (58 + 1.15 * H)), H / (58 + 1.15 * H)]) },
  { id: 'bread', name: 'The Bread', focus: [0.22, 0.02], mirror: 0, water: false, sun: [-3.2, 2.4, -2.8], light: ['#dfe6f5', '#ffb469'], power: [1.82, 4.39], sky: ['#9aa2b5', '#d9a98c'], ground: ['#4b3b2f', '#6a4526'], amb: [1.93, 1.74], env: [0.78, 0.95], shadow: 0.5, a: '#f0a93c', b: '#d9693a', drift: 'chaff', table: '#23303f' },
  { id: 'stairs', name: 'The Stairs', focus: [-0.55, -0.05], mirror: 0.12, water: false, sun: [2.6, 3.6, 2.2], light: ['#c9d8f5', '#ffd9ae'], power: [2.03, 3.74], sky: ['#8ea3c4', '#d8c3bf'], ground: ['#3d4654', '#6e675f'], amb: [1.93, 1.94], env: [0.78, 1.03], shadow: 0.42, a: '#7fc3e8', b: '#f2c79a', drift: 'stone', table: '#1c2b44' },
  { id: 'door', name: 'The Door', focus: [-0.05, 0.06], mirror: 0, water: false, sun: [1.2, 3.0, -3.2], light: ['#b9c6ee', '#ffb884'], power: [1.82, 3.74], sky: ['#76809f', '#d59f88'], ground: ['#5b4334', '#8a5433'], amb: [1.93, 1.84], env: [0.86, 0.95], shadow: 0.42, a: '#ffb45e', b: '#c9774a', drift: 'dust', table: '#2a2440' },
  { id: 'night', name: 'The Night', focus: [-0.12, 0.10], mirror: 0.35, water: false, sun: [-1.6, 3.4, -3.4], light: ['#93a5d6', '#c9dbff'], power: [2.27, 3.94], sky: ['#47536f', '#5f7dbb'], ground: ['#20252f', '#2b3650'], amb: [3.30, 2.56], env: [0.86, 1.29], shadow: 0.4, a: '#ffd9a0', b: '#8fb6ff', drift: 'light', table: '#141c33', body: [0, 0.25, 0.5, 0.75, 1].map(u => { const r = 9 + 15 * u, x = -30 + 16 * u, z = 6 + (r * 0.86 - 6) * u, d = Math.hypot(x, 128); return [Math.atan(x / 128), Math.atan((z - 1.7) / d) + Math.asin(r / d), r / d]; }) },
];
export const STEPS = 4;
const ORDER = (order as { id: string }[]).map(l => l.id);
/** which world a level is played in, and from which state it starts */
export const levelPlace = (id: string): string => { const i = Math.max(0, ORDER.indexOf(id)); return `${WORLDS[Math.min(WORLDS.length - 1, Math.floor(i / STEPS))].id}:${i % STEPS}`; };
export const parsePlace = (p: string): { world: World; from: number } => { const [w, s] = p.split(':'); return { world: WORLDS.find(q => q.id === w) ?? WORLDS[0], from: clamp(Number(s ?? 3), 0, STEPS) }; };

const cache = new Map<string, Promise<THREE.Texture>>();
function load(w: string, state: number, part: 'f' | 'r'): Promise<THREE.Texture> {
  let s = state; for (const d of [0, 1, -1, 2, -2, 3, -3, 4, -4]) if (FILES[`./data/worlds/${w}${state + d}_${part}.webp`]) { s = state + d; break; } const k = `${w}${s}_${part}`;
  if (!cache.has(k)) { cache.set(k, new THREE.TextureLoader().loadAsync(FILES[`./data/worlds/${k}.webp`]).then(t => { t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.wrapS = part === 'r' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; return t; }).catch(e => { cache.delete(k); throw e; })); if (cache.size > 14) { const old = cache.keys().next().value!; const p = cache.get(old)!; cache.delete(old); void p.then(t => t.dispose(), () => {}); } }
  return cache.get(k)!;
}
/** pictures of the places a level needs, fetched while the menu is still open */
export const preload = (p: string) => { const { world, from } = parsePlace(p); for (const s of [from, Math.min(STEPS, from + 1)]) for (const q of ['f', 'r'] as const) void load(world.id, s, q).catch(() => {}); };

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), C = (s: string) => new THREE.Color(s);
const NOISE = `float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }`;
/** height the panoramas were rendered from, and the radius they are shown at: small enough that posts and gates stay upright when the camera moves */
const EYE = 1.7, FAR = 34;

export class Place {
  readonly group = new THREE.Group(); readonly key = new THREE.DirectionalLight('#ffffff', 1); readonly fill = new THREE.HemisphereLight('#ffffff', '#444444', 1); private trash: { dispose(): void }[] = []; readonly dome: THREE.ShaderMaterial; readonly world: World; readonly from: number; private mirror: Reflector | null = null; private mirrorU: Record<string, THREE.IUniform> | null = null; private shadowM: THREE.ShadowMaterial;
  /** 0 = as it was, 1 = all that can grow here has grown */ growth = 0; envMap: THREE.Texture | null = null; private pmrem: THREE.WebGLRenderTarget | null = null; private restTex: THREE.Texture | null = null; ready: Promise<void>;
  constructor(id: string, shadow = true, court = true, mirror = true, /** false = only light and table */ sky = true) {
    const { world: w, from } = parsePlace(id), keep = <T extends { dispose(): void }>(o: T) => { this.trash.push(o); return o; }; this.world = w; this.from = from;
    this.dome = keep(new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { f0: { value: null }, f1: { value: null }, r0: { value: null }, r1: { value: null }, uOn: { value: 0 }, uG: { value: 0 }, uFocus: { value: v3(Math.sin(w.focus[0]) * Math.cos(w.focus[1]), Math.sin(w.focus[1]), -Math.cos(w.focus[0]) * Math.cos(w.focus[1])) }, uC: { value: v3(0, EYE, 0) }, uT: { value: 0 }, uE: { value: 0 }, uPulse: { value: 0 }, uHit: { value: new THREE.Vector4(0, 0, 9, 0) }, uW: { value: new THREE.Vector4(0, 0, 9, 0) }, uW2: { value: new THREE.Vector4(0, 0, 9, 0) }, uA: { value: C(w.a) }, uWater: { value: w.water ? 1 : w.id === 'night' || w.id === 'stairs' ? 0.35 : 0 }, tMem: { value: null }, uMem: { value: 0 }, uMemAt: { value: w.focus[0] > 0 ? -0.48 : 0.50 }, uRush: { value: 0 }, uFA: { value: v3(...(w.body?.[from] ?? [0, 0, 0])) }, uFB: { value: v3(...(w.body?.[Math.min(STEPS, from + 1)] ?? [0, 0, 0])) } },
      vertexShader: 'varying vec3 w; void main(){ vec4 q = modelMatrix*vec4(position,1.); w = q.xyz; gl_Position = projectionMatrix*viewMatrix*q; }',
      fragmentShader: `uniform sampler2D f0,f1,r0,r1,tMem; uniform float uMemAt,uOn,uG,uT,uE,uPulse,uWater,uMem,uRush; uniform vec3 uC,uA,uFocus,uFA,uFB; uniform vec4 uHit,uW,uW2; varying vec3 w; ${NOISE}
        vec3 look(sampler2D F, sampler2D R, float az, float el){ vec2 uv = vec2((az+1.08210)/2.16421, (el+.69813)/1.36136); vec2 e = min(uv,1.-uv); float k = smoothstep(0.,.03,min(e.x,e.y)); vec3 c = textureLod(R, vec2(az/6.28318+.5, el/3.14159+.5), 0.).rgb; if(k>0.) c = mix(c, textureLod(F, uv, 0.).rgb, k); return c; }
        vec2 ring(vec2 p, vec4 W, float v, float s, float d){ vec2 q = p-W.xy; float r = length(q)+1e-4, a = exp(-pow((r-W.z*v)*s,2.))*exp(-W.z*d)*W.w; return q/r*a; }
        void main(){ vec3 d = normalize(w-uC); float az = atan(d.x,-d.z), el = asin(clamp(d.y,-1.,1.)); vec2 g = vec2(az,el); float glint = 0.;
          // a strong hit runs through the picture like a gust of wind
          vec2 q = ring(vec2(az,el), vec4(uHit.xy,uHit.z,uHit.w), 2.4, 5., 2.2); g -= q*.028;
          // on the ground it is a real ring around the feet
          if(d.y<0.){ vec2 a = ring(w.xz,uW,4.6,2.1,1.6), b = ring(w.xz,uW2,4.6,2.1,1.6); vec2 k = a+b; float near = smoothstep(26.,2.,length(w.xz)); g += vec2(k.x,k.y)*.030*near*mix(.35,1.,uWater);
            if(uWater>.5){ float dd = 1./(1.+length(w.xz)*.12); vec2 wv = vec2(n2(w.xz*1.4+uT*.5)-.5, n2(w.zx*1.1-uT*.42)-.5); g += wv*.016*dd; } glint = dot(k,normalize(vec2(.4,-1.)))*near*uWater; }
          // the tree, the moon: both pictures are stretched to the size between them, so they grow instead of fading
          vec2 ga = g, gb = g; if(uFA.z>0.){ float t = smoothstep(0.,1.,uG); vec2 S = mix(uFA.zy,uFB.zy,t), o = vec2(g.x-mix(uFA.x,uFB.x,t), g.y); float w2 = exp(-dot(o,o)/(2.*pow(max(S.x,S.y)*1.7,2.))); ga = mix(g, vec2(uFA.x,0.)+o*uFA.zy/S, w2); gb = mix(g, vec2(uFB.x,0.)+o*uFB.zy/S, w2); }
          vec3 A = look(f0,r0,ga.x,ga.y), c = A;
          if(uG>.001){ float dist = acos(clamp(dot(d,uFocus),-1.,1.))/3.14159, n = n2(vec2(az*2.2+sin(el*3.),el*5.))*.6+n2(vec2(az*7.,el*13.))*.4; float k = smoothstep(0.,.42, uG*1.62-dist*.75-n*.34); vec3 B = look(f1,r1,gb.x,gb.y); c = mix(A,B,k); c += c*.30*uA*k*(1.-k)*4.*smoothstep(1.,.8,uG); }
          c *= 1.+uE*.07; c += uA*max(0.,glint)*.35; float L = dot(c,vec3(.3,.59,.11)); c *= 1.-.13*smoothstep(.78,1.,L); c = mix(c, mix(vec3(L),c,.35)*.80, uRush);
          // what he remembers stands in the sky like a mirage
          if(uMem>.001){ vec2 m = vec2((az-uMemAt)/.98+.5, (d.y-.015)/.40); vec2 e = min(m,1.-m); float edge = min(e.x*1.2,e.y*1.1), br = n2(vec2(m.x*4.+uT*.05,m.y*9.))*.6+n2(m*13.)*.4, k = smoothstep(.02,.34,edge-br*.12)*uMem; if(k>0.){ vec4 mt = texture2D(tMem,clamp(m+vec2(n2(vec2(m.y*9.,uT*.6))-.5,0.)*.006,0.,1.)); vec3 mm = mt.rgb/max(mt.a,.001); float ml = dot(mm,vec3(.3,.59,.11)); mm = mix(vec3(ml),mm,.45)*mix(vec3(1.),uA*1.3,.35)+.04; c = mix(c, c*.35+mm, mt.a*k*.80); } }
          gl_FragColor = vec4(c*uOn,1.);
          #include <colorspace_fragment>
        }` }));
    // a dome whose lower half lies on the ground up to 10 m, then rises into the wall of the dome
    const g = keep(new THREE.SphereGeometry(1, 128, 160)), p = g.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z); let t = FAR; if (y < 0) { const D = EYE * r / Math.max(1e-4, -y), d = D < 10 ? D : 10 + (D - 10) / (1 + (D - 10) / (FAR - 10)); t = r > 1e-3 ? Math.min(FAR, d / r) : EYE / -y; } p.setXYZ(i, x * t, Math.max(-0.02, EYE + y * t), z * t); }
    const dome = new THREE.Mesh(g, this.dome); dome.frustumCulled = false; dome.renderOrder = -10; dome.name = 'dome'; dome.visible = sky; this.group.add(dome); const U = this.dome.uniforms, to = Math.min(STEPS, from + 1);
    this.ready = !sky ? Promise.resolve() : Promise.all([load(w.id, from, 'f'), load(w.id, to, 'f'), load(w.id, from, 'r'), load(w.id, to, 'r')]).then(([a, b, c, d]) => { U.f0.value = a; U.f1.value = b; U.r0.value = c; U.r1.value = d; U.uOn.value = 1; this.restTex = d; }, () => { U.uOn.value = 0; });
    // ---- light
    const k = this.key; k.position.set(...w.sun).normalize().multiplyScalar(8); k.castShadow = shadow; k.shadow.mapSize.set(2048, 2048); Object.assign(k.shadow.camera, { left: -4.4, right: 4.4, top: 4.6, bottom: -4.6, near: 1, far: 17 }); k.shadow.bias = -0.0004; k.shadow.normalBias = 0.016; k.shadow.radius = 2.5; this.group.add(k, k.target, this.fill);
    this.shadowM = keep(new THREE.ShadowMaterial({ opacity: w.shadow, color: '#05070c' })); const floor = new THREE.Mesh(keep(new THREE.PlaneGeometry(26, 26).rotateX(-Math.PI / 2)), this.shadowM); floor.position.y = 0.004; floor.receiveShadow = shadow; floor.renderOrder = -5; floor.name = 'floor'; floor.visible = sky; this.group.add(floor);
    if (w.mirror > 0.05 && mirror && sky) this.reflect(keep); if (court) this.court(w, keep, shadow); this.grow(0);
  }
  /** players and table stand on the water twice */
  private reflect(keep: <T extends { dispose(): void }>(o: T) => T) {
    const g = keep(new THREE.PlaneGeometry(16, 16)), U = this.dome.uniforms, R = new Reflector(g, { textureWidth: 960, textureHeight: 540, clipBias: 0.002, multisample: 0, shader: { name: 'still water', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uK: { value: this.world.mirror }, uT: U.uT, uW: { value: null }, uW2: { value: null } },
      vertexShader: 'uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 w; void main(){ vUv = textureMatrix*vec4(position,1.); w = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uK,uT; uniform vec4 uW,uW2; varying vec4 vUv; varying vec3 w; ${NOISE} vec2 ring(vec4 W){ vec2 q = w.xz-W.xy; float r = length(q)+1e-4; return q/r*exp(-pow((r-W.z*4.6)*2.1,2.))*exp(-W.z*1.6)*W.w; }
        void main(){ vec2 o = (vec2(n2(w.xz*2.3+uT*.5),n2(w.zx*1.9-uT*.4))-.5)*.022 + (ring(uW)+ring(uW2))*.05; vec4 c = vec4(0.); vec2 uv = vUv.xy/vUv.w+o; for(int i=0;i<3;i++) c += texture2D(tDiffuse, uv+vec2(0.,float(i)-1.)*.0035); c /= 3.; vec3 V = normalize(cameraPosition-w); float f = .42+.58*pow(1.-max(0.,V.y),2.2), e = smoothstep(8.,5.,max(abs(w.x),abs(w.z))); gl_FragColor = vec4(c.rgb/max(c.a,.001), c.a*uK*f*e);
          #include <colorspace_fragment>
        }` } });
    const m = R.material as THREE.ShaderMaterial; m.transparent = true; m.depthWrite = false; m.uniforms.uT = U.uT; m.uniforms.uW = U.uW; m.uniforms.uW2 = U.uW2; this.mirrorU = m.uniforms; R.rotation.x = -Math.PI / 2; R.position.y = 0.008; R.renderOrder = -4; R.name = 'mirror'; this.group.add(R); this.mirror = R; const was = R.onBeforeRender; let busy = false;
    R.onBeforeRender = (r, s, c, a, b, d) => { if (busy) return; busy = true; const bg = s.background, col = r.getClearColor(new THREE.Color()).clone(), al = r.getClearAlpha(), hid: THREE.Object3D[] = []; s.background = null; r.setClearColor('#000000', 0); s.traverse(o => { if (o.visible && (o.name === 'dome' || o.name === 'floor' || o.userData.noMirror)) { o.visible = false; hid.push(o); } }); was.call(R, r, s, c, a, b, d); hid.forEach(o => { o.visible = true; }); s.background = bg; r.setClearColor(col, al); busy = false; }; this.trash.push({ dispose: () => { R.getRenderTarget().dispose(); m.dispose(); } });
  }
  mirrorOn(on: boolean) { if (this.mirror) this.mirror.visible = on; }
  /** the light of this place on the people in it. Call once the pictures are there */
  light(scene: THREE.Scene, r: THREE.WebGLRenderer) {
    if (!this.pmrem && this.restTex) { const G = new THREE.PMREMGenerator(r), t = this.restTex; t.mapping = THREE.EquirectangularReflectionMapping; const old = r.getRenderTarget(); this.pmrem = G.fromEquirectangular(t); r.setRenderTarget(old); t.mapping = THREE.UVMapping; G.dispose(); this.envMap = this.pmrem.texture; }
    if (scene.environment !== this.envMap) { scene.environment = this.envMap; scene.environmentRotation.set(0, -Math.PI / 2, 0); } const w = this.world, k = this.state; scene.environmentIntensity = w.env[0] + (w.env[1] - w.env[0]) * k;
  }
  /** how full the world is, 0..1 over all its states */
  get state() { return clamp((this.from + this.growth) / STEPS, 0, 1); }
  grow(g: number) { this.growth = this.from >= STEPS ? 0 : clamp(g, 0, 1); const w = this.world, k = this.state; this.dome.uniforms.uG.value = this.growth; this.key.color.set(w.light[0]).lerp(_c.set(w.light[1]), k); this.key.intensity = w.power[0] + (w.power[1] - w.power[0]) * k; this.fill.color.set(w.sky[0]).lerp(_c.set(w.sky[1]), k); this.fill.groundColor.set(w.ground[0]).lerp(_c.set(w.ground[1]), k); this.fill.intensity = w.amb[0] + (w.amb[1] - w.amb[0]) * k; this.shadowM.opacity = w.shadow * (0.55 + 0.45 * k); }
  // ---------------------------------------------------------------- the table: the one thing from home
  private court(w: World, keep: <T extends { dispose(): void }>(o: T) => T, shadow: boolean) {
    const box = (a: number, h: number, l: number, x: number, y: number, z: number, m: THREE.Material) => { const o = new THREE.Mesh(keep(new THREE.BoxGeometry(a, h, l)), m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = shadow; this.group.add(o); return o; };
    const top = keep(new THREE.MeshPhysicalMaterial({ color: w.table, roughness: 0.52, clearcoat: 0.25, clearcoatRoughness: 0.45, specularIntensity: 0.6 })); top.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vP, vPN;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vP = position; vPN = normal;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n varying vec3 vP, vPN; ${NOISE}`).replace('#include <map_fragment>', `{ vec2 a = vec2(${TABLE.halfW.toFixed(4)},${TABLE.halfL.toFixed(4)})-abs(vP.xz); float aw = fwidth(vP.x)*1.2; float ln = max(1.-smoothstep(.02-aw,.02+aw,min(a.x,a.y)), 1.-smoothstep(.0015,.0015+aw,abs(vP.x))); if(vPN.y>.5) diffuseColor.rgb = mix(diffuseColor.rgb*(.94+.12*n2(vP.xz*vec2(160.,40.))), vec3(.80), ln); }`); }; top.customProgramCacheKey = () => 'top';
    const dark = keep(new THREE.MeshPhysicalMaterial({ color: '#17191f', roughness: 0.38, metalness: 0.7 })), steel = keep(new THREE.MeshPhysicalMaterial({ color: '#8d929c', roughness: 0.3, metalness: 0.9 }));
    box(TABLE.W, 0.025, TABLE.L, 0, TABLE.H - 0.0125, 0, top); for (const s of [-1, 1]) { box(0.02, 0.05, TABLE.L - 0.14, s * (TABLE.halfW - 0.06), TABLE.H - 0.05, 0, dark); box(TABLE.W - 0.12, 0.05, 0.02, 0, TABLE.H - 0.05, s * (TABLE.halfL - 0.07), dark); for (const q of [-1, 1]) { const l = box(0.045, TABLE.H - 0.07, 0.07, s * 0.56, (TABLE.H - 0.07) / 2, q * 0.86, dark); l.rotation.x = q * 0.09; box(0.09, 0.03, 0.30, s * 0.56, 0.02, q * 0.89, dark); } box(1.12, 0.035, 0.05, 0, 0.16, s * 0.885, dark); box(0.022, NET.h + 0.03, 0.022, s * NET.halfSpan, TABLE.H + NET.h / 2 - 0.01, 0, steel); }
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d')!; x.strokeStyle = 'rgba(12,14,20,1)'; x.lineWidth = 10; x.strokeRect(0, 0, 64, 64); const nt = keep(new THREE.CanvasTexture(cv)); nt.wrapS = nt.wrapT = THREE.RepeatWrapping; nt.repeat.set(122, 10); nt.anisotropy = 8;
    const net = new THREE.Mesh(keep(new THREE.PlaneGeometry(NET.halfSpan * 2, NET.h)), keep(new THREE.MeshStandardMaterial({ map: nt, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.9 }))); net.position.y = TABLE.H + NET.h / 2; this.group.add(net); box(NET.halfSpan * 2, 0.014, 0.004, 0, NET.top - 0.006, 0, keep(new THREE.MeshStandardMaterial({ color: '#d9d9d6', roughness: 0.9 })));
  }
  dispose() { this.key.shadow.map?.dispose(); this.pmrem?.dispose(); this.trash.forEach(t => t.dispose()); void this.mirrorU; }
}
const _c = new THREE.Color(); void v3;
