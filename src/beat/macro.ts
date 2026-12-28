// The moment you feel in the hand, seen from a finger's width away and slowed down thirty times: the ball sinks into
// the sponge, the topsheet grips it and drags it along, then slings it out.

import * as THREE from 'three';
import { Bat } from './bat';

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const BALL_R = 0.02;
/** a real ball: two halves with a seam, three stars, a print - so the spin can be seen */
export function ballMaterial(color = '#ffffff'): { mat: THREE.MeshPhysicalMaterial; tex: THREE.Texture } {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const x = cv.getContext('2d')!; x.fillStyle = '#ffffff'; x.fillRect(0, 0, 512, 256); x.fillStyle = '#d9d4e6'; x.fillRect(0, 125, 512, 5); x.fillStyle = '#1d3f8f'; x.textAlign = 'center'; x.font = '900 38px Arial Black, Arial'; for (const c of [128, 384]) { x.fillText('★★★', c, 78); x.font = '900 26px Arial Black, Arial'; x.fillText('40+', c, 108); x.font = '900 38px Arial Black, Arial'; } x.fillStyle = '#e0303a'; for (const c of [0, 256, 512]) { x.beginPath(); x.arc(c, 192, 22, 0, 7); x.fill(); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; return { mat: new THREE.MeshPhysicalMaterial({ color, map: tex, roughness: 0.38, clearcoat: 0.2, clearcoatRoughness: 0.5, sheen: 0.3, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.10 }), tex };
}

export class Macro {
  readonly target = new THREE.WebGLRenderTarget(640, 360, { samples: 4 }); private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(36, 16 / 9, 0.005, 2); private bat = new Bat(); private ball: THREE.Mesh; private bg: THREE.ShaderMaterial; private key = new THREE.DirectionalLight('#fff', 1); private trash: { dispose(): void }[] = [];
  t = 9; private up = 1; private power = 1; private spin = v3(1, 0, 0); private fh = 1;
  constructor() {
    const b = ballMaterial(), g = new THREE.SphereGeometry(BALL_R, 48, 32); this.ball = new THREE.Mesh(g, b.mat); this.ball.castShadow = true; this.trash.push(b.mat, b.tex, g); this.key.position.set(-0.6, 1, 1.4); this.key.intensity = 2.6; this.key.castShadow = true; Object.assign(this.key.shadow.camera, { left: -0.12, right: 0.12, top: 0.12, bottom: -0.12, near: 0.2, far: 3 }); this.key.shadow.mapSize.set(1024, 1024); this.key.shadow.bias = -0.0002; this.key.shadow.radius = 9; this.key.shadow.intensity = 0.5; this.scene.add(new THREE.HemisphereLight('#ffffff', '#5a5048', 0.9)); this.bat.group.traverse(o => { o.receiveShadow = true; });
    this.bg = new THREE.ShaderMaterial({ depthWrite: false, depthTest: false, uniforms: { a: { value: new THREE.Color('#ff7a3d') }, uT: { value: 0 }, uD: { value: new THREE.Vector2(0, 1) } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy,1.,1.); }', fragmentShader: 'uniform vec3 a; uniform float uT; uniform vec2 uD; varying vec2 u; void main(){ vec2 p = (u-.5)*vec2(1.78,1.); float s = dot(p,vec2(uD.y,-uD.x)); vec3 c = mix(a*.10, a*.42, smoothstep(.9,-.2,length(p-vec2(-.25,.12)))); c += a*.05*sin(s*22.+uT*3.); gl_FragColor = vec4(c,1.); }' }); this.trash.push(this.bg);
    const q = new THREE.PlaneGeometry(2, 2), back = new THREE.Mesh(q, this.bg); back.frustumCulled = false; back.renderOrder = -5; this.trash.push(q); this.scene.add(back, this.bat.group, this.ball, this.key, this.key.target);
  }
  get on() { return this.t < 0.62; }
  /** top = topspin rps (negative: backspin) */
  start(color: string, power: number, top: number, fh: boolean) { this.t = 0; this.power = power; this.up = top >= 0 ? 1 : -1; this.fh = fh ? 1 : -1; this.bg.uniforms.a.value.set(color); this.spin.set(-1, 0, 0); }
  render(r: THREE.WebGLRenderer, dt: number) {
    if (!this.on) return; this.t += dt; const u = this.t / 0.62, f = this.fh, up = this.up;
    // in: 0..0.22, in the rubber: 0.22..0.6, out: 0.6..1
    const IN = 0.2, OUT = 0.6, deep = 0.0052 + 0.0042 * this.power; let d = 0, z: number, y: number; const s = Math.min(1, Math.max(0, (u - IN) / (OUT - IN))), press = Math.sin(Math.PI * Math.min(1, s * 1.02)) ** 0.8;
    if (u < IN) { const k = 1 - u / IN; z = 0.0062 + BALL_R + k * 0.075; y = -up * k * 0.035; } else if (u < OUT) { d = deep * press; z = 0.0062 + BALL_R - d; y = up * (s - 0.35) * 0.012; } else { const k = (u - OUT) / (1 - OUT); z = 0.0062 + BALL_R + k * 0.07; y = up * (0.0078 + k * 0.085); }
    const at = _a.set(0, 0.006 + y, z * f); this.ball.position.copy(at); const sq = 1 - 0.22 * (d / 0.01); this.ball.scale.set(1 + (1 - sq) * 0.45, 1 + (1 - sq) * 0.45, sq); const roll = u < OUT ? -up * (u < IN ? 0.6 * u / IN : 0.6 - 0.9 * s * s) : up * ((u - OUT) * 26 + 0.3); this.ball.rotation.set(-roll * f, 0.5, 0.15);
    // the racket brushes up (topspin) or under the ball
    const g = this.bat.group; g.position.set(-0.047, up * ((u - 0.4) * 0.05), 0); g.rotation.set(0, 0, 0); g.updateMatrixWorld(); _b.set(at.x, at.y, f * 0.0062); this.bat.hit(_b, this.power); this.bat.press(d); this.bat.update(0); if (u > OUT) this.bat.ripple((u - OUT) * 0.12, this.power);
    this.cam.position.set(0.118 - u * 0.01, 0.016 + 0.01 * up, f * (0.05 + 0.008 * u)); this.cam.lookAt(0.0, 0.006 + up * (0.001 + Math.max(0, u - OUT) * 0.05), f * 0.0135); this.bg.uniforms.uT.value = this.t; (this.bg.uniforms.uD.value as THREE.Vector2).set(f * 0.35, -up).normalize();
    this.key.position.set(0.8, 1.1, f * 1.2); const o = r.getRenderTarget(); r.setRenderTarget(this.target); r.clear(); r.render(this.scene, this.cam); r.setRenderTarget(o);
  }
  dispose() { this.target.dispose(); this.bat.dispose(); this.trash.forEach(t => t.dispose()); }
}
const _a = v3(), _b = v3();
