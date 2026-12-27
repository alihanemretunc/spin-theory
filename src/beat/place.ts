// Places: halls, a rooftop, a café - real rooms photographed for Poly Haven (CC0) and repainted as anime backgrounds
// by tools/beat/paint.py - with a floor you stand on, light that fits, and a wall that can remember.

import * as THREE from 'three';
import { TABLE, NET } from '../engine/physics';
import { LIGHT, cel, ink } from './cel';

const FILES = import.meta.glob('./data/places/*.webp', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
export interface PlaceDef { file: string; name: string; /** what is behind the opponent */ yaw: number; h: number; R: number; sun: [number, number, number]; light: string; amb: string; rim: string; mat: string; rimMat: string; table: string; board: string; a: string; b: string; back?: number }
export const PLACES: Record<string, PlaceDef> = {
  club: { file: 'club', name: 'The club', yaw: 0.625, h: 1.75, R: 11, sun: [1.6, 4.2, -1.4], light: '#fff6e4', amb: '#d9dcff', rim: '#ffe9b8', mat: '#c2452f', rimMat: '#8d2c26', table: '#1f6a86', board: '#17485f', a: '#ff7a3d', b: '#37b6c9' },
  mirror: { file: 'mirror', name: 'The mirror room', yaw: 0.40, h: 1.6, R: 8.5, sun: [-1.8, 4, 0.8], light: '#fff3dc', amb: '#d2cdf2', rim: '#fff0cc', mat: '#3b4f9e', rimMat: '#28356f', table: '#224c9a', board: '#2a2f63', a: '#5f8dff', b: '#ffd166' },
  night: { file: 'night', name: 'The car park, late', yaw: 0.86, h: 1.7, R: 30, sun: [-2.4, 3.6, -1.2], light: '#ffe3c0', amb: '#a9a0e6', rim: '#ffb27a', mat: '#4a3a78', rimMat: '#33285c', table: '#273a7a', board: '#2b2452', a: '#ff9a5c', b: '#8e7bff' },
  roof: { file: 'roof', name: 'The roof', yaw: 0.52, h: 1.7, R: 40, sun: [2.2, 5, -2.2], light: '#fffaf0', amb: '#c9d6ff', rim: '#ffffff', mat: '#2f8a63', rimMat: '#226a4c', table: '#1d5fae', board: '#f3efe4', a: '#ffcf4a', b: '#39a0ff' },
  court: { file: 'court', name: 'The old squash hall', yaw: 0.45, h: 1.7, R: 9.5, sun: [0.6, 5, 0.6], light: '#f4fbff', amb: '#bcc8f2', rim: '#e4f3ff', mat: '#1f7f86', rimMat: '#155c63', table: '#17606b', board: '#efe7d2', a: '#3fd0c0', b: '#d94a4a' },
  hall: { file: 'hall', name: 'The big hall', yaw: 0.79, h: 1.7, R: 24, sun: [1.0, 5, 0.9], light: '#fff1d6', amb: '#c7b6ee', rim: '#ffd88a', mat: '#9c1f2f', rimMat: '#6d1424', table: '#17325f', board: '#1b1c33', a: '#ffc24a', b: '#ff5a5a' },
  cafe: { file: 'cafe', name: 'The café next door', yaw: 0.60, h: 1.55, R: 8, sun: [-1.2, 3.4, 2.0], light: '#fff0d4', amb: '#cfc3ea', rim: '#ffe2a8', mat: '#8a5a3c', rimMat: '#5f3b2a', table: '#1f6a86', board: '#5a3a2a', a: '#ffb45c', b: '#5aa6a0' },
  locker: { file: 'locker', name: 'The locker room', yaw: 0.21, h: 1.6, R: 8, sun: [-1.4, 4, 1.2], light: '#fff3cf', amb: '#b9b4e6', rim: '#fff0b8', mat: '#a56b3a', rimMat: '#7a4c2a', table: '#1f6a86', board: '#24466b', a: '#ffd166', b: '#4a7dff' },
};
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const cache = new Map<string, Promise<THREE.Texture>>();
export function placeTexture(id: string): Promise<THREE.Texture> { const f = PLACES[id].file; if (!cache.has(f)) cache.set(f, new THREE.TextureLoader().loadAsync(FILES[`./data/places/${f}.webp`]).then(t => { t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; return t; }).catch(e => { cache.delete(f); throw e; })); return cache.get(f)!; }

/** hexagonal field of rubber pimples; also the screentone of a manga page */
export const PIPS = `float pips(vec2 p, float r){ vec2 s = vec2(1.,1.732); vec2 a = mod(p,s)-.5*s, b = mod(p+.5*s,s)-.5*s; float d = min(length(a),length(b)); float w = fwidth(p.x)*1.2+.001; return 1.-smoothstep(r-w,r+w,d); }`;

export class Place {
  readonly group = new THREE.Group(); readonly key = new THREE.DirectionalLight('#ffffff', 1); private trash: { dispose(): void }[] = []; readonly dome: THREE.ShaderMaterial; readonly floorU = { uW: { value: new THREE.Vector4(0, 0, 9, 0) }, uW2: { value: new THREE.Vector4(0, 0, 9, 0) }, uPulse: { value: 0 }, uE: { value: 0 }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() } }; def: PlaceDef;
  constructor(id: string, shadow = true, court = true) {
    const d = this.def = PLACES[id], keep = <T extends { dispose(): void }>(o: T) => { this.trash.push(o); return o; }; this.floorU.uA.value.set(d.a); this.floorU.uB.value.set(d.b);
    this.dome = keep(new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { map: { value: null }, uYaw: { value: d.yaw }, uC: { value: v3(0, d.h, 0) }, uOn: { value: 0 }, tMem: { value: null }, uMem: { value: 0 }, uT: { value: 0 }, uE: { value: 0 }, uPulse: { value: 0 }, uHit: { value: new THREE.Vector4(0, 0, 9, 0) }, uA: { value: new THREE.Color(d.a) }, uB: { value: new THREE.Color(d.b) } },
      vertexShader: 'varying vec3 w; void main(){ vec4 q = modelMatrix*vec4(position,1.); w = q.xyz; gl_Position = projectionMatrix*viewMatrix*q; }',
      fragmentShader: `uniform sampler2D map, tMem; uniform float uYaw,uOn,uMem,uT,uE,uPulse; uniform vec3 uC,uA,uB; uniform vec4 uHit; varying vec3 w; ${PIPS}
        float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec3 d = normalize(w-uC); float az = atan(d.x,-d.z); vec2 uv = vec2(az/6.28318+uYaw, .5+asin(clamp(d.y,-1.,1.))/3.14159); vec3 c = textureLod(map,uv,0.).rgb; float L = dot(c,vec3(.3,.59,.11));
          c = mix(c, mix(vec3(L),c,1.22)*vec3(1.07,1.0,.95), uE);                                   // a long rally makes the place glow
          vec2 q = vec2(az, d.y*1.25);
          // every hit sends a ring of pimples over the walls
          float r = length(q-uHit.xy), ring = exp(-pow((r-uHit.z*2.6)*4.5,2.))*uHit.w*exp(-uHit.z*1.9); float up = smoothstep(-.12,.05,d.y);
          c = mix(c, uA*1.08, pips(q*26., .36*ring+.12*uE*uPulse*smoothstep(.1,.9,abs(az)))*min(1.,ring*1.1+uE*.5)*up*.8);
          // the wall that remembers
          if(uMem>.001){ vec2 m = vec2(az/1.42+.5, (d.y+.105)/.62); vec2 e = min(m,1.-m); float edge = min(e.x*1.3,e.y); float br = n2(vec2(q.x*2.2+q.y*3., q.y*13.))*.55+n2(q*7.)*.45; float k = smoothstep(0.,.16, uMem*1.35-br*.62-(.30-min(edge,.30))*1.15 - (1.-uMem)*.4);
            vec3 mm = texture2D(tMem, clamp(m,0.,1.)).rgb; float ml = dot(mm,vec3(.3,.59,.11)); vec3 paper = mix(vec3(.24,.13,.20), vec3(1.,.92,.76), smoothstep(.02,.82,ml)); mm = mix(paper, mm*vec3(1.05,.95,.82), .42); mm = mix(mm, vec3(.42,.24,.28), pips(gl_FragCoord.xy/5.2, .30*smoothstep(.42,.12,ml))*.55);
            float line = smoothstep(.0,.05,k)*(1.-smoothstep(.45,.95,k)); c = mix(mix(c, vec3(1.,.96,.86), line*.9), mm, smoothstep(.4,.9,k)); }
          gl_FragColor = vec4(c*uOn,1.);
          #include <colorspace_fragment>
        }` }));
    // the room: a dome with its floor flattened, so what was photographed on the floor lies on the floor
    const g = keep(new THREE.SphereGeometry(1, 96, 48)), p = g.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), t = y < 0 ? Math.min(d.R, d.h / Math.max(1e-4, -y)) : d.R; p.setXYZ(i, x * t, Math.max(-0.02, d.h + y * t), z * t); }
    const dome = new THREE.Mesh(g, this.dome); dome.frustumCulled = false; dome.renderOrder = -10; this.group.add(dome); placeTexture(id).then(t => { this.dome.uniforms.map.value = t; this.dome.uniforms.uOn.value = 1; });
    // light
    const k = this.key; k.position.set(...d.sun).normalize().multiplyScalar(7); k.castShadow = shadow; k.shadow.mapSize.set(2048, 2048); Object.assign(k.shadow.camera, { left: -4.6, right: 4.6, top: 4.8, bottom: -4.8, near: 1, far: 15 }); k.shadow.bias = -0.0007; k.shadow.normalBias = 0.012; k.shadow.radius = 1.5; this.group.add(k, k.target);
    if (court) this.court(d, keep, shadow);
  }
  /** give the characters the light of this place; call before drawing it */
  light() { const d = this.def; LIGHT.uRim.value.set(d.rim); LIGHT.uAmb.value.set(d.amb); LIGHT.uSun.value.set(d.light); LIGHT.uRimDir.value.set(-d.sun[0] * 0.6, 0.35, -Math.abs(d.sun[2]) - 0.9).normalize(); }
  private court(d: PlaceDef, keep: <T extends { dispose(): void }>(o: T) => T, shadow: boolean) {
    const box = (w: number, h: number, l: number, x: number, y: number, z: number, m: THREE.Material, line = true) => { const g = keep(new THREE.BoxGeometry(w, h, l)); g.setAttribute('aInk', new THREE.BufferAttribute(new Float32Array(24).fill(1), 1)); const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = shadow; if (line) o.add(new THREE.Mesh(g, inkM)); this.group.add(o); return o; }; const inkM = keep(ink('#1a1024', 1.5, 0.006));
    // the mat: every hit runs over it as a wave of raised pimples
    const W = 3.6, Z = 6.3, mat = keep(cel(d.mat, { shade: '#8f7fbe', rim: 0, edge: 0.3, code: { key: 'mat', u: this.floorU, pars: `uniform vec4 uW,uW2; uniform float uPulse,uE; uniform vec3 uA,uB; ${PIPS}`, body: `{ vec2 q = vObj.xz, e = abs(q)/vec2(${W.toFixed(2)},${Z.toFixed(2)}); float br = vn(vec3(q.x*1.2,q.y*9.,0.))*.6+vn(vec3(q.x*5.,q.y*30.,3.))*.4; diffuseColor.rgb *= .94+.12*br; float near = smoothstep(9.,2.,length(vViewPosition));
        vec2 b = vec2(${(W - 0.16).toFixed(2)},${(Z - 0.16).toFixed(2)})-abs(q); float ln = min(b.x,b.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.97,.95,.9), step(0.,ln)*step(ln,.05));
        float r1 = length(q-uW.xy), a1 = exp(-pow((r1-uW.z*5.2)*1.7,2.))*exp(-uW.z*1.7)*uW.w, r2 = length(q-uW2.xy), a2 = exp(-pow((r2-uW2.z*5.2)*1.7,2.))*exp(-uW2.z*1.7)*uW2.w; float d1 = pips(q*11., .16+.32*a1), d2 = pips(q*11., .32*a2); diffuseColor.rgb *= 1.-.045*pips(q*11.,.2)*near; diffuseColor.rgb = mix(diffuseColor.rgb, uA, d1*min(1.,a1*1.5)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.), d2*min(1.,a2*1.2)*.8); }` } }));
    const floor = new THREE.Mesh(keep(new THREE.PlaneGeometry(W * 2, Z * 2).rotateX(-Math.PI / 2)), mat); floor.position.y = 0.004; floor.receiveShadow = shadow; this.group.add(floor);
    // boards around the court, printed with pimples
    const bm = keep(cel(d.board, { shade: '#8f86c0', rim: 0.25, code: { key: 'board', u: this.floorU, pars: `uniform vec4 uW,uW2; uniform float uPulse,uE; uniform vec3 uA,uB; ${PIPS}`, body: `{ float s = abs(vON.x)>.5 ? vObj.z : vObj.x; diffuseColor.rgb = mix(diffuseColor.rgb, uA, pips(vec2(s,vObj.y)*17., .46*smoothstep(-.34,.34,s*.8+vObj.y*.5+.12))*.85); if(abs(vObj.y-.31)<.018) diffuseColor.rgb = uB; }` } }));
    for (let i = -2; i <= 2; i++) box(1.38, 0.7, 0.05, i * 1.42, 0.35, -6.25, bm); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) box(0.05, 0.7, 1.38, s * 3.55, 0.35, -5.5 + i * 1.42, bm);
    // the table
    const top = keep(cel(d.table, { shade: '#8a80c0', rim: 0, edge: 0.3, code: { key: 'table', u: {}, pars: '', body: `{ vec2 a = vec2(${TABLE.halfW.toFixed(4)},${TABLE.halfL.toFixed(4)})-abs(vObj.xz); if(vON.y>.5 && (min(a.x,a.y)<.02 || abs(vObj.x)<.0022)) diffuseColor.rgb = vec3(.97); else { float s = vn(vec3(vObj.x*3.,vObj.z*1.1,1.)); diffuseColor.rgb *= .95+.13*smoothstep(.3,.8,s); } }` } })), dark = keep(cel('#2a2d3f', { shade: '#8a80c0', rim: 0.5 })), steel = keep(cel('#aeb6c8', { shade: '#8a80c0', rim: 0.4 }));
    box(TABLE.W, 0.024, TABLE.L, 0, TABLE.H - 0.012, 0, top); for (const s of [-1, 1]) { box(0.02, 0.06, TABLE.L - 0.12, s * (TABLE.halfW - 0.05), TABLE.H - 0.054, 0, dark, false); box(TABLE.W - 0.1, 0.06, 0.02, 0, TABLE.H - 0.054, s * (TABLE.halfL - 0.06), dark, false); for (const q of [-1, 1]) { box(0.05, TABLE.H - 0.08, 0.05, s * 0.6, (TABLE.H - 0.08) / 2, q * 0.92, dark); } box(1.2, 0.04, 0.05, 0, 0.12, s * 0.92, dark, false); box(0.03, NET.h + 0.03, 0.03, s * NET.halfSpan, TABLE.H + NET.h / 2 - 0.01, 0, steel); }
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d')!; x.strokeStyle = 'rgba(20,24,46,.95)'; x.lineWidth = 9; x.strokeRect(0, 0, 64, 64); const nt = keep(new THREE.CanvasTexture(cv)); nt.wrapS = nt.wrapT = THREE.RepeatWrapping; nt.repeat.set(122, 10); nt.anisotropy = 8;
    const net = new THREE.Mesh(keep(new THREE.PlaneGeometry(NET.halfSpan * 2, NET.h)), keep(new THREE.MeshBasicMaterial({ map: nt, transparent: true, side: THREE.DoubleSide, depthWrite: false }))); net.position.y = TABLE.H + NET.h / 2; this.group.add(net); box(NET.halfSpan * 2, 0.015, 0.006, 0, NET.top - 0.006, 0, keep(cel('#ffffff', { shade: '#a9a6d6', rim: 0 })), false);
  }
  dispose() { this.key.shadow.map?.dispose(); this.trash.forEach(t => t.dispose()); }
}
