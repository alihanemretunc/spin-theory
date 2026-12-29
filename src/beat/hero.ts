// The players of Rally Beat: a sculpted human model with scanned skin, simulated cloth and real strands of hair
// (built by tools/beat/people.py), moved by the same skeleton as everyone else and lit by the world around them.

import * as THREE from 'three';
import binUrl from './data/people.bin?url';
import meta from './data/people.json';
import { CharacterView } from '../render/character';
import { HumanModel, HumanPose } from '../render/human';
import { makeProfile } from '../engine/profiles';
import { CAST, Cast, Mood } from './cast';
import { Bat } from './bat';

type Slice = [number, number];
interface Person { pos: Slice; nor: Slice; scalp: Slice; eyes: [number, number, number, number][]; hair: [Slice, number]; brow: [Slice, number]; lash: [Slice, number]; browM: string; lashM: string }
interface Meta { cast: Record<string, Person>; moods: string[]; head: any; shirt: any; shorts: any; shoes: any; [k: string]: any }
const M = meta as unknown as Meta; let buf: ArrayBuffer | null = null, loading: Promise<void> | null = null;
const FILES = import.meta.glob('./data/skin/*.webp', { query: '?url', import: 'default', eager: true }) as Record<string, string>; const TEX: Record<string, THREE.Texture> = {}; const COLOR = new Set(['face_light', 'face_dark', 'arm_light', 'arm_dark', 'leg_light', 'leg_dark', 'mouth', 'eye_white', 'eye_iris', 'shoe']);
export function loadHero(): Promise<void> {
  return (loading ??= Promise.all([fetch(binUrl).then(r => { if (!r.ok) throw new Error('people.bin ' + r.status); return r.arrayBuffer(); }).then(b => { buf = b; }), ...Object.entries(FILES).map(([f, url]) => new THREE.TextureLoader().loadAsync(url).then(t => { const n = f.replace(/.*\/|\.webp/g, ''); t.colorSpace = COLOR.has(n) ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; TEX[n] = t; }))]).then(() => {}).catch(e => { loading = null; throw e; }));
}
export const heroReady = () => !!buf;
const vec = (s: Slice, k = 1) => { const a = new Int16Array(buf!, s[0], s[1]), o = new Float32Array(s[1]), q = k / 16000; for (let i = 0; i < o.length; i++) o[i] = a[i] * q; return o; };
const nor = (s: Slice) => new THREE.BufferAttribute(new Int8Array(buf!, s[0], s[1]), 3, true), u8 = (s: Slice) => new Uint8Array(buf!, s[0], s[1]), u16 = (s: Slice) => new Uint16Array(buf!, s[0], s[1]);
/** bone weights must add up to exactly one: a rounding error of 1/255 would pull a point of the face down by 7 mm */
export function whole(w: Uint8Array): Uint8Array { const o = w.slice(); for (let i = 0; i < o.length; i += 4) { let m = i; for (let k = 1; k < 4; k++) if (o[i + k] > o[m]) m = i + k; o[m] += 255 - (o[i] + o[i + 1] + o[i + 2] + o[i + 3]); } return o; }
/** a coarser net for people further away: points closer together than `cell` become one */
export function coarser(ix: Uint16Array, pos: Float32Array, cell: number, until = ix.length): Uint16Array { const m = new Map<number, number>(), to = (i: number) => { const k = (Math.round(pos[i * 3] / cell) + 512) * 1048576 + (Math.round(pos[i * 3 + 1] / cell) + 128) * 1024 + Math.round(pos[i * 3 + 2] / cell) + 512, o = m.get(k); if (o !== undefined) return o; m.set(k, i); return i; }, out: number[] = []; for (let i = 0; i < until; i += 3) { const a = to(ix[i]), b = to(ix[i + 1]), c = to(ix[i + 2]); if (a !== b && b !== c && a !== c) out.push(a, b, c); } return Uint16Array.from(out); }
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), col = (c: string) => new THREE.Color(c);
type Hook = (s: THREE.WebGLProgramParametersWithUniforms) => void;
/** three's physical material with a few lines of our own */
function phys(o: THREE.MeshPhysicalMaterialParameters, key: string, u: Record<string, THREE.IUniform>, hook: Hook) { const m = new THREE.MeshPhysicalMaterial(o); m.onBeforeCompile = s => { Object.assign(s.uniforms, u); hook(s); }; m.customProgramCacheKey = () => key; m.userData.u = u; return m; }
const cut = (s: string, a: string, b: string) => { if (!s.includes(a)) throw new Error('shader part missing: ' + a.slice(0, 50)); return s.replace(a, b); };

// ---------------------------------------------------------------- skin: light goes in, turns red and comes out next to where it fell
const LAMBERT = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );';
function skinMat(part: 'face' | 'arm' | 'leg', c: Cast): THREE.MeshPhysicalMaterial {
  const face = part === 'face', u: Record<string, THREE.IUniform> = { tDark: { value: TEX[part + '_dark'] }, tMouth: { value: TEX.mouth }, uTone: { value: c.tone }, uTint: { value: col(c.tint ?? '#ffffff') }, uHair: { value: col(c.hair) }, uBeard: { value: c.beard }, uSock: { value: col(c.sock) }, uTrim: { value: col(c.trim) }, uWet: { value: 0 } };
  return phys({ map: TEX[part + '_light'], normalMap: TEX[part + '_nor'], normalScale: new THREE.Vector2(0.85, 0.85), roughness: 1, roughnessMap: face ? TEX.face_rough : null, sheen: 0.25, sheenRoughness: 0.5, sheenColor: col('#ffd9c4'), specularIntensity: 0.75, envMapIntensity: 1 }, 'skin' + part, u, s => {
    s.vertexShader = cut(cut(s.vertexShader, '#include <common>', `#include <common>\n attribute vec4 aMask; varying vec4 vMask;`), '#include <begin_vertex>', `#include <begin_vertex>\n vMask = aMask;`);
    let f = cut(s.fragmentShader, '#include <common>', '#include <common>\n uniform sampler2D tDark, tMouth; uniform float uTone, uBeard, uWet; uniform vec3 uTint, uHair, uSock, uTrim; varying vec4 vMask; float hsh(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }');
    f = cut(f, '#include <map_fragment>', `vec3 sk = mix(texture2D(map,vMapUv).rgb, texture2D(tDark,vMapUv).rgb, uTone)*uTint; ${face ? `
      sk = mix(sk, sk*vec3(1.06,.72,.70), vMask.z*.55);                                      // lips
      float dots = .55+.45*hsh(floor(vMapUv*1500.)); sk = mix(sk, mix(sk*.42, uHair, .45), vMask.y*uBeard*dots*.72);   // the shadow of a beard
      sk = mix(sk, mix(uHair, sk, .10), vMask.x*(.80+.20*dots));                              // the roots of the hair
      if(vMask.w>.5) sk = texture2D(tMouth,vMapUv).rgb*.8;` : part === 'leg' ? 'float rib = .90+.10*sin(vMapUv.x*900.); sk = mix(sk, uSock*rib, vMask.x);' : ''} diffuseColor.rgb = sk;`);
    f = cut(f, '#include <roughnessmap_fragment>', face ? 'float roughnessFactor = clamp(texture2D(roughnessMap,vRoughnessMapUv).g*.92+.02, .28, 1.); roughnessFactor = mix(roughnessFactor, .9, vMask.x*.8); if(vMask.w>.5) roughnessFactor = .28;' : `float roughnessFactor = ${part === 'leg' ? 'mix(.55,.95,vMask.x)' : '.52'};`);
    const L = THREE.ShaderChunk.lights_physical_pars_fragment; f = cut(f, '#include <lights_physical_pars_fragment>', cut(L, LAMBERT, `{ vec3 wr = vec3(.34,.13,.07); vec3 nl = clamp((vec3(dot(geometryNormal, directLight.direction))+wr)/(1.+wr),0.,1.); reflectedLight.directDiffuse += nl*directLight.color*BRDF_Lambert( material.diffuseColor ); }`)); s.fragmentShader = f;
  });
}

// ---------------------------------------------------------------- cloth: colours of the kit from the place on the body, a fine knit in the light
function clothMat(c: Cast, k: number, back: THREE.Texture, shorts: boolean): THREE.MeshPhysicalMaterial {
  const u: Record<string, THREE.IUniform> = { uA: { value: col(shorts ? c.shorts : c.shirt) }, uB: { value: col(c.trim) }, uC: { value: col(c.second) }, tBack: { value: back }, uK: { value: k }, uCut: { value: c.cut }, uP: { value: col(c.print) } };
  return phys({ color: '#ffffff', roughness: 0.82, sheen: 0.6, sheenRoughness: 0.45, sheenColor: col(shorts ? c.shorts : c.shirt).lerp(col('#ffffff'), 0.35), side: THREE.DoubleSide, envMapIntensity: 1 }, 'cloth' + (shorts ? 1 : 0), u, s => {
    s.vertexShader = cut(cut(s.vertexShader, '#include <common>', '#include <common>\n varying vec3 vB; uniform float uK;'), '#include <begin_vertex>', '#include <begin_vertex>\n vB = position/uK;');
    let f = cut(s.fragmentShader, '#include <common>', '#include <common>\n varying vec3 vB; uniform vec3 uA,uB,uC,uP; uniform sampler2D tBack; uniform float uCut; float band(float x,float a,float b){ float w = fwidth(x)+1e-5; return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x)); }');
    f = cut(f, '#include <map_fragment>', shorts ? `vec3 cc = uA; float az = atan(abs(vB.x)-.10, vB.z*.8); cc = mix(cc, uB, band(az, 1.36,1.52)*step(vB.y,.98)); cc = mix(cc, cc*.72, band(vB.y,.372,.376)); diffuseColor.rgb = cc;`
      : `vec3 cc = uA; float ax = abs(vB.x), y = vB.y; float arm = smoothstep(.17,.20,ax+(1.42-y)*.0);
         if(uCut<.5){ cc = mix(cc, uC, smoothstep(-.001,.001, y-1.40+ax*.10)); cc = mix(cc, uB, band(y+ax*.10,1.392,1.400)); }
         else if(uCut<1.5){ float d = y-ax*.55; cc = mix(cc, uC, band(d,1.235,1.275)*step(0.,vB.z)*step(ax,.2)); cc = mix(cc, uB, band(d,1.205,1.222)*step(0.,vB.z)*step(ax,.2)); }
         else if(uCut<2.5){ float sd = ax-(.125+.10*smoothstep(1.02,1.36,y)); cc = mix(cc, uC, band(sd,0.,.5)*step(y,1.30)); cc = mix(cc, uB, band(sd,-.008,.0)*step(y,1.30)); }
         else { cc = mix(cc, uC, band(y,1.19,1.29)*step(ax,.215)); cc = mix(cc, uB, band(y,1.176,1.184)*step(ax,.215)); }
         vec2 sl = vec2(ax-.171, 1.417-y); float along = dot(sl, vec2(.669,.743)); cc = mix(cc, uB, band(along,.205,.5)); cc = mix(cc, uB, band(y,1.508,1.6));
         if(vB.z<0.){ vec2 q = vec2(.5-vB.x/.29, (y-1.075)/.29); if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){ float a = texture2D(tBack,q).a; cc = mix(cc, uP, a*.94); } }
         diffuseColor.rgb = cc;`);
    // knit: tiny loops, only near enough to be seen
    f = cut(f, '#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n { float far = smoothstep(3.2,.7,length(vViewPosition)); vec2 g = vec2(vB.x+vB.z,vB.y)*2600.; float fine = 1.-smoothstep(.6,1.8,fwidth(g.y)); vec3 nn = vec3(cos(g.x)*.10, cos(g.y+sin(g.x))*.10, 0.)*far*fine; normal = normalize(normal+nn); }`); s.fragmentShader = f;
  });
}
function shoeMat(c: Cast) { return phys({ map: TEX.shoe, roughness: 0.62, envMapIntensity: 1 }, 'shoe', { uA: { value: col(c.shoe) }, uB: { value: col(c.trim) } }, s => { s.fragmentShader = cut(cut(s.fragmentShader, '#include <common>', '#include <common>\n uniform vec3 uA,uB;'), '#include <map_fragment>', 'vec3 t = texture2D(map,vMapUv).rgb; float l = dot(t,vec3(.3,.6,.1)), ye = smoothstep(.02,.12, min(t.r,t.g)-t.b*1.6), wh = smoothstep(.45,.62,l); vec3 cc = uA*(.45+l*5.); cc = mix(cc, uB*(.7+l), ye); cc = mix(cc, vec3(.82), wh); diffuseColor.rgb = min(cc, vec3(.9));'); }); }

// ---------------------------------------------------------------- strands: flat ribbons with a drawing of fine hairs, and the shine that runs across them
let strandTex: THREE.Texture | null = null;
function strands(): THREE.Texture { if (strandTex) return strandTex; const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256; const x = cv.getContext('2d')!; let sd = 7; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); for (let i = 0; i < 34; i++) { const a = 6 + rnd() * 116, b = a + (rnd() - 0.5) * 26, len = 256 * (0.62 + rnd() * 0.38), g = 150 + rnd() * 105; x.strokeStyle = `rgba(${g},${g},${g},1)`; x.lineWidth = 2.2 + rnd() * 2.6; x.beginPath(); x.moveTo(a, 256); x.quadraticCurveTo(a, 256 - len * 0.5, 64 + (b - 64) * 0.75, 256 - len); x.stroke(); } strandTex = new THREE.CanvasTexture(cv); strandTex.anisotropy = 4; return strandTex; }
function hairMat(c: string, thin: boolean): THREE.MeshPhysicalMaterial {
  const u: Record<string, THREE.IUniform> = { uDrag: { value: v3() }, uC: { value: col(c) } };
  return phys({ map: thin ? null : strands(), color: '#ffffff', roughness: 0.7, specularIntensity: 0.2, side: THREE.DoubleSide, alphaTest: thin ? 0 : 0.32, alphaToCoverage: !thin, envMapIntensity: 0.75 }, 'hair' + (thin ? 1 : 0), u, s => {
    s.vertexShader = cut(cut(s.vertexShader, '#include <common>', '#include <common>\n attribute vec4 aDir; varying vec4 vDir; varying float vT; uniform vec3 uDrag;'), '#include <begin_vertex>', '#include <begin_vertex>\n transformed += uDrag*uv.y*uv.y*.5; vDir = vec4(normalize(normalMatrix*aDir.xyz), aDir.w); vT = uv.y;');
    let f = cut(s.fragmentShader, '#include <common>', '#include <common>\n varying vec4 vDir; varying float vT; uniform vec3 uC;'); f = cut(f, '#include <map_fragment>', `${thin ? '' : 'vec4 tx = texture2D(map,vMapUv); diffuseColor.a *= tx.a;'} diffuseColor.rgb = uC*(.62+.75*vDir.w)*${thin ? '1.' : '(.55+.6*tx.r)'}*(.42+.75*smoothstep(0.,.5,vT));`);
    // no mirror normal flips: hair is a volume, not a sheet
    f = cut(f, '#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    f = cut(f, '#include <lights_fragment_end>', `#include <lights_fragment_end>\n #if NUM_DIR_LIGHTS > 0\n { vec3 Ld = directionalLights[0].direction, Vd = normalize(vViewPosition), Hd = normalize(Ld+Vd), T1 = normalize(vDir.xyz+normal*(-.10+.12*vDir.w)), T2 = normalize(vDir.xyz+normal*(.10+.12*vDir.w)); float a = dot(T1,Hd), b = dot(T2,Hd); float s1 = pow(sqrt(max(0.,1.-a*a)),90.), s2 = pow(sqrt(max(0.,1.-b*b)),22.); float vis = smoothstep(-.25,.6,dot(normal,Ld)); reflectedLight.directSpecular += directionalLights[0].color*vis*(s1*.020*vec3(1.)+s2*.22*uC); }\n #endif`); s.fragmentShader = f;
  });
}
/** centre lines -> ribbons. w = width along the strand; the shine needs the direction of the hair */
function ribbons(P: Float32Array, np: number, w: (t: number, i: number) => number, centre: THREE.Vector3, soft: number, share = 1, morphs?: Float32Array[]) {
  const n = Math.floor(P.length / 3 / np * share), pos = new Float32Array(n * np * 6), nr = new Float32Array(n * np * 6), uv = new Float32Array(n * np * 4), dir = new Float32Array(n * np * 8), ix: number[] = [], a = v3(), b = v3(), o = v3(), d = v3(), s = v3(), f = v3();
  for (let i = 0; i < n; i++) { const rnd = (i * 0.6180339) % 1; for (let j = 0; j < np; j++) { const q = (i * np + j) * 3, q0 = (i * np + Math.max(0, j - 1)) * 3, q1 = (i * np + Math.min(np - 1, j + 1)) * 3; a.fromArray(P, q); d.fromArray(P, q1).sub(b.fromArray(P, q0)); if (d.lengthSq() < 1e-12) d.set(0, 1, 0); d.normalize(); o.copy(a).sub(centre).normalize(); s.crossVectors(d, o); if (s.lengthSq() < 1e-6) s.set(1, 0, 0); s.normalize(); f.crossVectors(s, d).normalize(); f.lerp(o, soft).normalize(); const t = j / (np - 1), h = w(t, rnd) / 2, k = (i * np + j) * 2; for (const e of [0, 1]) { const m = k + e, g = e ? h : -h; pos[m * 3] = a.x + s.x * g; pos[m * 3 + 1] = a.y + s.y * g; pos[m * 3 + 2] = a.z + s.z * g; f.toArray(nr, m * 3); uv[m * 2] = e; uv[m * 2 + 1] = t; d.toArray(dir, m * 4); dir[m * 4 + 3] = rnd; } if (j < np - 1) ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aDir', new THREE.BufferAttribute(dir, 4)); g.setIndex(ix);
  if (morphs) { g.morphAttributes.position = morphs.map(D => { const z = new Float32Array(pos.length); for (let i = 0; i < n * np; i++) for (const e of [0, 1]) for (let c = 0; c < 3; c++) z[(i * 2 + e) * 3 + c] = D[i * 3 + c]; return new THREE.BufferAttribute(z, 3); }); g.morphTargetsRelative = true; } return g;
}

// ---------------------------------------------------------------- the eye: white with fine veins, an iris with depth, a wet surface
function eyeMat(c: Cast) {
  return phys({ color: '#ffffff', roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.15 }, 'eye', { tW: { value: TEX.eye_white }, tI: { value: TEX.eye_iris }, uC: { value: col(c.eye) } }, s => {
    s.vertexShader = cut(cut(s.vertexShader, '#include <common>', '#include <common>\n varying vec3 vE; varying vec3 vUpE;'), '#include <begin_vertex>', '#include <begin_vertex>\n vE = normalize(position); vUpE = mat3(modelMatrix)*position;');
    s.fragmentShader = cut(cut(s.fragmentShader, '#include <common>', '#include <common>\n varying vec3 vE, vUpE; uniform sampler2D tW,tI; uniform vec3 uC;'), '#include <map_fragment>', `float r = acos(clamp(vE.z,-1.,1.)); vec2 d = normalize(vE.xy+1e-6); float R = .49; vec3 w = texture2D(tW, .5+d*min(.45,.134*r/R)).rgb; w = mix(w, vec3(dot(w,vec3(.33))), .35)*1.12; vec3 i = texture2D(tI, .5+d*.48*min(1.,r/R)).rgb; i = uC*(.35+2.4*i.g); i *= mix(1.,.35, smoothstep(.72,1.,r/R)); i = mix(i, vec3(.006), 1.-smoothstep(.36,.41,r/R)); float k = smoothstep(R-.045,R+.03,r); vec3 e = mix(i,w,k); e *= .42+.58*smoothstep(1., .25, normalize(vUpE).y+.35*0.); e *= mix(.55,1.,smoothstep(1.25,.75,r)); diffuseColor.rgb = e;`);
  });
}

export class HeroView {
  readonly group = new THREE.Group(); readonly body: CharacterView; readonly bat = new Bat(); private trash: { dispose(): void }[] = []; private arms: THREE.Object3D[][] = [[], []]; private morphs: THREE.Mesh[] = []; private want = new Float32Array(5); private rig = new THREE.Group(); private hairU: THREE.Vector3; private eyes: THREE.Object3D[] = [];
  private look = v3(); private blinkT = 1.5; private last = v3(); private drag = v3(); private vel = v3(); private init = false; private p = v3(); private q = new THREE.Quaternion(); readonly head = v3(); mood: Mood = 'calm'; private mouth: [THREE.BufferGeometry, number, number] | null = null;
  /** detail 1 = in the match, below = further away: fewer hairs */
  constructor(public cast: Cast, public hand: 1 | -1, shadow = true, detail = 1) {
    if (!buf) throw new Error('people data not loaded'); const c = cast, me = M.cast[c.id] ?? M.cast.aren;
    this.body = new CharacterView(makeProfile({ id: 'beat-' + c.id, name: c.name, nation: 'SWE', style: 'looper', level: 90, hand, looks: { skin: '#d8a080', hair: c.hair, hairStyle: 2, shirt: '#ff0000', trim: '#0000ff', shorts: '#00ff00', height: c.height } }), false, true); this.body.racket.visible = false; this.group.add(this.body.group, this.bat.group); const H = this.body.model, k = H.dims.height / 1.78; H.group.traverse(o => { if ((o as THREE.Mesh).isMesh) o.visible = false; }); // the simple body and its outlines only carry the bones
    const keep = <T extends { dispose(): void }>(o: T) => { this.trash.push(o); return o; };
    const geo = (A: any, p: Slice, n: Slice, uv?: Slice) => { const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(vec(p, k), 3)); g.setAttribute('normal', nor(n)); if (uv) g.setAttribute('uv', new THREE.BufferAttribute(u16(uv), 2, true)); if (A.bone) { g.setAttribute('skinIndex', new THREE.BufferAttribute(u8(A.bone), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(whole(u8(A.weight)), 4, true)); } g.setIndex(new THREE.BufferAttribute(detail < 1 ? coarser(u16(A.index), vec(p), A === M.shirt || A === M.shorts ? 0.014 : 0.006) : u16(A.index), 1)); return g; };
    const mask = (g: THREE.BufferGeometry, ...a: (Uint8Array | ((i: number) => number) | null)[]) => { const n = g.getAttribute('position').count, o = new Uint8Array(n * 4); for (let j = 0; j < 4; j++) { const s = a[j]; if (s) for (let i = 0; i < n; i++) o[i * 4 + j] = typeof s === 'function' ? s(i) : s[i]; } g.setAttribute('aMask', new THREE.BufferAttribute(o, 4, true)); };
    const add = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.SkinnedMesh(g, m); o.bind(H.skeleton, new THREE.Matrix4()); o.frustumCulled = false; o.castShadow = shadow; o.receiveShadow = shadow; H.group.add(o); return o; };
    // ---- arms with three hands each, legs with socks
    const am = keep(skinMat('arm', c)), lm = keep(skinMat('leg', c));
    for (const si of [0, 1]) {
      const A = M['arm' + si]; (['open', 'grip', 'fist'] as const).forEach((kind, j) => { const g = geo(A, A[kind], A[kind + 'N'], A.uv); mask(g); this.arms[si][j] = add(g, am); });
      const L = M['leg' + si], g = geo(L, L.pos, L.nor, L.uv), so = u8(L.sock), P = g.getAttribute('position') as THREE.BufferAttribute, Nn = g.getAttribute('normal') as THREE.BufferAttribute; mask(g, so); for (let i = 0; i < P.count; i++) { const w = so[i] / 255 * 0.0035; P.setXYZ(i, P.getX(i) + Nn.getX(i) * w, P.getY(i) + Nn.getY(i) * w, P.getZ(i) + Nn.getZ(i) * w); } add(g, lm);
    }
    // ---- kit
    const back = keep(backPrint(c)); add(geo(M.shirt, M.shirt.pos, M.shirt.nor), keep(clothMat(c, k, back, false))); add(geo(M.shorts, M.shorts.pos, M.shorts.nor), keep(clothMat(c, k, back, true)));
    { const S = M.shoes, g = geo(S, S.pos, S.nor, S.uv), side = u8(S.side), b = new Uint8Array(side.length * 4), w = new Uint8Array(side.length * 4); for (let i = 0; i < side.length; i++) { b[i * 4] = side[i] ? 35 : 30; w[i * 4] = 255; } g.setAttribute('skinIndex', new THREE.BufferAttribute(b, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4, true)); add(g, keep(shoeMat(c))); }
    // ---- head and expressions
    const hd = M.head, g = geo({ ...hd }, me.pos, me.nor, hd.uv); mask(g, u8(me.scalp), u8(hd.beard), u8(hd.lip), i => i >= hd.skin ? 255 : 0); g.morphAttributes.position = M.moods.map(m => new THREE.BufferAttribute(vec(hd.mor[m][0], k), 3)); g.morphAttributes.normal = M.moods.map(m => { const a = new Int8Array(buf!, hd.mor[m][1][0], hd.mor[m][1][1]), o = new Float32Array(a.length); for (let i = 0; i < o.length; i++) o[i] = a[i] / 63.5; return new THREE.BufferAttribute(o, 3); }); g.morphTargetsRelative = true; const head = add(g, keep(skinMat('face', c))); this.morphs.push(head); if (detail >= 1) this.mouth = [g, hd.skinTris * 3, g.index!.count];
    // ---- everything that sits on the head without bending
    this.body.model.group.parent!.add(this.rig); H.headAt(this.p, this.q); const hp = v3(0, 0.9434 + 0.51264 + 0.20826 * Math.cos(0.1), 0.20826 * Math.sin(0.1)), centre = v3(0, 0.03, 0.005).multiplyScalar(k); const er = keep(new THREE.SphereGeometry(1, 40, 28)); er.rotateX(Math.PI / 2); const em = keep(eyeMat(c));
    for (const e of me.eyes) { const o = new THREE.Mesh(er, em), R = Math.min(e[3], 0.0152); o.position.set(e[0] - hp.x, e[1] - hp.y, e[2] - hp.z + (e[3] - R) * 0.9).multiplyScalar(k); o.scale.setScalar(R * 0.985 * k); this.rig.add(o); this.eyes.push(o); }
    const hm = keep(hairMat(c.hair, false)), bm = keep(hairMat(c.brow ?? c.hair, true)), lam = keep(hairMat('#0b0706', true)); this.hairU = hm.userData.u.uDrag.value; bm.side = lam.side = THREE.DoubleSide; const strand = (o: THREE.Mesh, cast: boolean) => { o.castShadow = cast && shadow; o.receiveShadow = false; o.frustumCulled = false; o.userData.noMirror = !cast; this.rig.add(o); return o; };
    strand(new THREE.Mesh(keep(ribbons(vec(me.hair[0], k), me.hair[1], (t, r) => (0.0030 + 0.0020 * r) * k * (1 - 0.82 * t * t) * (detail < 1 ? 1.6 : 1) * (me.hair[1] === 4 ? 0.62 : 1), centre, 0.55, detail < 1 ? 0.42 : 1)), hm), detail >= 1);
    const lines = (s: [Slice, number], mk: string, w: (t: number, r: number) => number, m: THREE.Material, share: number) => { const D = (M[mk] as Slice[]).map(x => vec(x, k)), o = strand(new THREE.Mesh(keep(ribbons(vec(s[0], k), s[1], w, v3(0, 0, -0.02), 0.6, share, D)), m), false); o.updateMorphTargets(); this.morphs.push(o); };
    lines(me.brow, me.browM, t => (detail < 1 ? 0.0011 : 0.00052) * k * (1 - 0.6 * t), bm, detail < 1 ? 0.35 : 1); if (detail >= 1) lines(me.lash, me.lashM, t => 0.00034 * k * (1 - 0.7 * t), lam, 1); else lam.visible = false; // nobody sees lashes from five metres for (const m of this.morphs) m.updateMorphTargets(); if (c.glasses) this.glasses(me, k, hp, keep); H.headSize(c.head ?? 1); this.rig.scale.setScalar(c.head ?? 1);
  }
  private glasses(me: Person, k: number, hp: THREE.Vector3, keep: <T extends { dispose(): void }>(o: T) => T) {
    const m = keep(new THREE.MeshPhysicalMaterial({ color: '#15161a', roughness: 0.35, metalness: 0.6 })), gl = keep(new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.08, roughness: 0.02, envMapIntensity: 1.6 })), z = 0.029, G = new THREE.Group(); G.scale.setScalar(k); this.rig.add(G);
    const E = me.eyes.map(e => v3(e[0] - hp.x, e[1] - hp.y - 0.002, e[2] - hp.z + z)); E.forEach((e, s) => { const sh = new THREE.Shape(); sh.absellipse(0, 0, 0.0245, 0.0205, 0, 6.2832, false, 0); const ho = new THREE.Path(); ho.absellipse(0, 0, 0.0229, 0.0189, 0, 6.2832, true, 0); const disc = keep(new THREE.ShapeGeometry(new THREE.Shape().absellipse(0, 0, 0.0229, 0.0189, 0, 6.2832, false, 0) as THREE.Shape, 32)); sh.holes.push(ho); const g = keep(new THREE.ExtrudeGeometry(sh, { depth: 0.0018, bevelEnabled: true, bevelSize: 0.0004, bevelThickness: 0.0004, bevelSegments: 2, curveSegments: 40 })), o = new THREE.Mesh(g, m), d = new THREE.Mesh(disc, gl); d.position.z = 0.001; o.add(d); o.position.copy(e); o.rotation.y = s ? -0.12 : 0.12; G.add(o); const arm = new THREE.Mesh(keep(new THREE.BoxGeometry(0.0016, 0.003, 0.105)), m); arm.position.set(e.x + (s ? -1 : 1) * 0.0345, e.y + 0.006, e.z - 0.056); arm.rotation.y = (s ? -1 : 1) * 0.10; G.add(arm); });
    const br = new THREE.Mesh(keep(new THREE.TorusGeometry(0.0085, 0.0009, 8, 20, Math.PI)), m); br.position.set(0, E[0].y + 0.001, E[0].z + 0.002); G.add(br);
  }
  get dims() { return this.body.model.dims; }
  /** pose in the world, where the racket is, how he feels, what he looks at */
  place(P: HumanPose, blade: THREE.Vector3, dt: number, mood: Mood, target?: THREE.Vector3 | null) {
    this.body.place(P, blade); const H: HumanModel = this.body.model; H.headAt(this.p, this.q); this.head.copy(this.p); this.bat.group.position.copy(this.body.racket.position); this.bat.group.quaternion.copy(this.body.racket.quaternion); this.bat.update(dt);
    for (const si of [0, 1]) { const grip = si === 0 ? P.gripL : P.gripR, fist = !grip && (si === 0 ? P.fistL : P.fistR), on = grip ? 1 : fist ? 2 : 0; this.arms[si].forEach((a, j) => { a.visible = j === on; }); }
    // ---- face: the mood fades in, the eyes blink and follow the ball
    this.mood = mood; this.blinkT -= dt; if (this.blinkT < -0.15) this.blinkT = 1.6 + Math.random() * 3.4; const b = this.blinkT < 0 ? Math.sin(Math.PI * Math.min(1, -this.blinkT / 0.15)) : 0, W = [0, 0, 0, 0, 0]; if (mood === 'fierce') W[1] = 1; if (mood === 'shout') W[2] = 1; if (mood === 'smile') W[3] = 1; if (mood === 'hurt') W[4] = 1; if (mood === 'blink') W[0] = 1; if (mood === 'calm') W[1] = 0.10;
    const e = 1 - Math.exp(-dt * 13); for (let i = 1; i < 5; i++) this.want[i] += (W[i] - this.want[i]) * e; this.want[0] = Math.max(b * (mood === 'shout' ? 0 : 1), W[0], mood === 'shout' ? 0 : 0.17 + THREE.MathUtils.clamp(-this.look.y * 1.15, 0, 0.42)); // relaxed lids that follow the eyes down: nobody stares for (const m of this.morphs) for (let i = 0; i < 5; i++) m.morphTargetInfluences![i] = this.want[i]; if (this.mouth) this.mouth[0].setDrawRange(0, this.want[2] + this.want[3] > 0.03 ? this.mouth[2] : this.mouth[1]); // teeth only in an open mouth
    if (target) { _a.subVectors(target, this.p).applyQuaternion(_q.copy(this.q).invert()).normalize(); const f = _a.z > 0.1 ? 1 : 0; this.look.lerp(_b.set(THREE.MathUtils.clamp(Math.atan2(_a.x, Math.max(0.2, _a.z)), -0.5, 0.5) * f, THREE.MathUtils.clamp(Math.asin(_a.y), -0.4, 0.3) * f, 0), 1 - Math.exp(-dt * 16)); } for (const o of this.eyes) o.rotation.set(-this.look.y, this.look.x, 0, 'YXZ');
    // ---- the hair follows the head a moment later
    this.rig.position.copy(this.p); this.rig.quaternion.copy(this.q); if (!this.init) { this.last.copy(this.p); this.init = true; } if (dt > 1e-4) { const v = _a.subVectors(this.p, this.last).divideScalar(dt); if (v.lengthSq() > 200) v.set(0, 0, 0); this.last.copy(this.p); const d = Math.min(dt, 0.033); this.vel.addScaledVector(_b.copy(v).multiplyScalar(-0.016).sub(this.drag), 260 * d).multiplyScalar(Math.exp(-14 * d)); this.drag.addScaledVector(this.vel, d); if (this.drag.lengthSq() > 0.0012) this.drag.setLength(0.035); } this.hairU.copy(this.drag).applyQuaternion(_q.copy(this.q).invert());
  }
  dispose() { this.body.dispose(); this.bat.dispose(); this.trash.forEach(t => t.dispose()); }
}
const _a = v3(), _b = v3(), _q = new THREE.Quaternion();

// ---------------------------------------------------------------- the shirt: name and number on the back (alpha only)
function backPrint(c: Cast): THREE.CanvasTexture { const cv = document.createElement('canvas'); cv.width = cv.height = 512; const x = cv.getContext('2d')!; x.textAlign = 'center'; x.fillStyle = '#fff'; x.font = '700 84px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; const w = x.measureText(c.name.toUpperCase()).width; x.save(); x.translate(256, 96); x.scale(Math.min(1.15, 420 / w), 1); x.fillText(c.name.toUpperCase(), 0, 0); x.restore(); x.font = '700 330px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; x.fillText(String(c.number), 256, 390); const t = new THREE.CanvasTexture(cv); t.anisotropy = 8; return t; }
export { CAST };
