// What floats in the air of a world: leaves, chaff, small stones, sand, lights. It answers to the rally.
import * as THREE from 'three';
import type { Drift, World } from './place';

const KIND: Record<Drift, { a: string; b: string; size: number; fall: number; sway: number; shape: number; glow: number; box: [number, number, number] }> = {
  leaf: { a: '#6d7a2c', b: '#c9a23a', size: 0.075, fall: 0.22, sway: 0.5, shape: 0, glow: 0, box: [7, 4.6, 9] },
  chaff: { a: '#e6b75a', b: '#fff0c4', size: 0.030, fall: -0.05, sway: 0.35, shape: 1, glow: 0.35, box: [6, 3.6, 9] },
  stone: { a: '#6d6b68', b: '#b7aea2', size: 0.060, fall: -0.09, sway: 0.08, shape: 2, glow: 0, box: [6, 4.2, 9] },
  dust: { a: '#d99a62', b: '#ffe0b4', size: 0.022, fall: 0.03, sway: 0.7, shape: 1, glow: 0.25, box: [7, 3.0, 9] },
  light: { a: '#ffcf8a', b: '#fff3d8', size: 0.042, fall: -0.06, sway: 0.25, shape: 1, glow: 1.6, box: [7, 3.6, 9] },
};
export class Drifting {
  readonly points: THREE.Points; private U: Record<string, THREE.IUniform>; private wind = new THREE.Vector3(); private phase = 0;
  constructor(w: World, n: number) {
    const k = KIND[w.drift], g = new THREE.BufferGeometry(), s = new Float32Array(n * 4); for (let i = 0; i < s.length; i++) s[i] = Math.random(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('s', new THREE.BufferAttribute(s, 4));
    this.U = { uT: { value: 0 }, uE: { value: 0 }, uFull: { value: 0 }, uWind: { value: this.wind }, uGust: { value: new THREE.Vector4(0, 0, 0, 9) }, uGP: { value: 0 }, uA: { value: new THREE.Color(k.a) }, uB: { value: new THREE.Color(k.b) }, uS: { value: k.size }, uH: { value: 720 }, uBox: { value: new THREE.Vector3(...k.box) }, uFall: { value: k.fall }, uSway: { value: k.sway }, uGlow: { value: k.glow } };
    const m = new THREE.ShaderMaterial({ uniforms: this.U, transparent: true, depthWrite: false, vertexShader: `attribute vec4 s; uniform float uT,uE,uFull,uS,uH,uFall,uSway,uGP; uniform vec3 uBox,uWind; uniform vec4 uGust; varying vec3 vC; uniform vec3 uA,uB; varying float vR,vO; void main(){ vec3 b = uBox; vec3 p = vec3((s.x-.5)*2.*b.x, s.y*b.y, (s.z-.5)*2.*b.z); p.y = mod(p.y-uT*uFall*(.5+s.w)*(1.+uE*.8), b.y); p.x += sin(uT*(.35+s.w*.5)+s.z*40.)*uSway*(.3+p.y/b.y); p.z += cos(uT*(.3+s.x*.4)+s.y*40.)*uSway*.6; p += uWind*(.4+s.w);
        p.x = mod(p.x+b.x,2.*b.x)-b.x; p.z = mod(p.z+b.z,2.*b.z)-b.z; vec3 d = p-uGust.xyz; float r = length(d)+.05, a = exp(-pow((r-uGust.w*5.)*.9,2.))*exp(-uGust.w*1.2)*uGP; p += d/r*a*.55; vec4 mv = modelViewMatrix*vec4(p,1.); gl_Position = projectionMatrix*mv; float px = uS*(.55+.9*s.w)*uH/-mv.z; gl_PointSize = px; vC = mix(uA,uB,s.x); vR = uT*(.6+s.w*2.2)+s.y*6.28; vO = smoothstep(0.,.12,p.y/b.y)*smoothstep(1.,.85,p.y/b.y)*smoothstep(.6,1.6,-mv.z)*step(s.w*.75, .25+.55*uFull+.3*uE); }`,
      fragmentShader: `uniform float uGlow; varying vec3 vC; varying float vR,vO; void main(){ vec2 p = gl_PointCoord*2.-1.; ${k.shape === 0 ? 'float c = cos(vR), s = sin(vR); p = mat2(c,-s,s,c)*p; p.y *= 2.1+1.4*sin(vR*.7); p.y += p.x*p.x*.25; float a = 1.-smoothstep(.8,.95,length(p)*(1.+.35*abs(p.x))); vec3 q = vC*(.55+.5*smoothstep(-.6,.6,p.y+.4*sin(vR)));' : k.shape === 1 ? 'float d = length(p); float a = exp(-d*d*4.5)*step(d,1.); vec3 q = vC*(1.+uGlow);' : 'float c = cos(vR*.3), s = sin(vR*.3); p = mat2(c,-s,s,c)*p; float an = atan(p.y,p.x), d = length(p)*(1.+.12*sin(an*3.+vR*.1)+.08*sin(an*7.)); float a = 1.-smoothstep(.78,.86,d); vec3 q = vC*(.45+.65*smoothstep(-.7,.7,p.y*-1.+p.x*.4));'} if(a*vO<.01) discard; gl_FragColor = vec4(q, a*vO);
        #include <colorspace_fragment>
      }` }); this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = 3; this.points.userData.noMirror = true;
  }
  gust(p: THREE.Vector3, k: number) { (this.U.uGust.value as THREE.Vector4).set(p.x, p.y, p.z, 0); this.U.uGP.value = k; }
  update(dt: number, t: number, energy: number, full: number) { this.phase += dt * (0.12 + energy * 0.5); this.wind.set(this.phase * 0.9, 0, this.phase * 0.35); this.U.uT.value = t; this.U.uE.value = energy; this.U.uFull.value = full; this.U.uGust.value.w += dt; this.U.uH.value = window.innerHeight * 1.1; }
  dispose() { this.points.geometry.dispose(); (this.points.material as THREE.Material).dispose(); }
}
