// The racket as you know it from your own hand: wood with visible plies, sponge, topsheet, a flared handle.
// The rubber gives way under the ball and swings back.

import * as THREE from 'three';
import { cel, ink } from './cel';

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const RX = 0.0755, RY = 0.0785;
function outline(k = 1): THREE.Shape { const s = new THREE.Shape(), n = 48; for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + 0.23 + (i / n) * (Math.PI * 2 - 0.46), x = Math.cos(a) * RX * k, y = Math.sin(a) * RY * k; if (i) s.lineTo(x, y); else s.moveTo(x, y); } s.quadraticCurveTo(-0.0125, -RY * 1.02, -0.0125, -0.094); s.lineTo(0.0125, -0.094); s.quadraticCurveTo(0.0125, -RY * 1.02, Math.cos(-Math.PI / 2 + 0.23) * RX * k, Math.sin(-Math.PI / 2 + 0.23) * RY * k); return s; }

export class Bat {
  readonly group = new THREE.Group(); private trash: { dispose(): void }[] = []; private sheets: { u: { uDent: { value: THREE.Vector3 }; uRing: { value: THREE.Vector3 } }; side: 1 | -1 }[] = []; private dent = 0; private ring = 9; private at = v3(); private side: 1 | -1 = 1; private power = 0;
  constructor() {
    const keep = <T extends { dispose(): void }>(o: T) => { this.trash.push(o); return o; }, inkM = keep(ink('#1a0d14', 1.5, 0.002)), solid = (g: THREE.BufferGeometry, m: THREE.Material, line = true) => { keep(g); g.setAttribute('aInk', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(1), 1)); const o = new THREE.Mesh(g, m); o.castShadow = true; if (line) o.add(new THREE.Mesh(g, inkM)); this.group.add(o); return o; };
    const wood = keep(cel('#e2b57e', { shade: '#b98a86' })), ply = keep(cel('#6d3b22', { shade: '#9a86ba' })); const slab = (z: number, d: number, k: number, m: THREE.Material, line = false) => { const g = new THREE.ExtrudeGeometry(outline(k), { depth: d, bevelEnabled: false, curveSegments: 6 }); g.translate(0, 0, z); return solid(g, m, line); };
    slab(-0.0029, 0.0058, 1, wood, true); slab(-0.0009, 0.0018, 1.004, ply);
    const face = (color: string, shade: string, side: 1 | -1) => {
      const sponge = keep(cel('#ffb24a', { shade: '#d0785a' })), disc = (r0: number, z: number, h: number, m: THREE.Material) => { const g = new THREE.CylinderGeometry(1, 1, h, 48, 1, true); g.rotateX(Math.PI / 2); g.scale(RX * r0, RY * r0, 1); g.translate(0, 0.002, z); return solid(g, m, false); }; disc(0.985, side * 0.0039, 0.002, sponge);
      const top = keep(cel(color, { shade, spec: 0.16, rim: 0.7 })), u = { uDent: { value: v3() }, uRing: { value: v3(0, 0, 9) } }, was = top.onBeforeCompile.bind(top); this.sheets.push({ u, side });
      top.onBeforeCompile = (s, r) => { was(s, r); Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n uniform vec3 uDent, uRing;').replace('#include <begin_vertex>', `#include <begin_vertex>\n vObj = position; { float r = distance(position.xy, uDent.xy); transformed.z -= ${side.toFixed(1)}*(uDent.z*exp(-r*r/.00016) - uRing.y*.0022*exp(-pow((r-uRing.x)/.007,2.))); }`);
        s.fragmentShader = s.fragmentShader.replace('vec3 cb = diffuseColor.rgb,', `{ vec2 g = vObj.xy/.0022; g.x += .5*step(1.,mod(g.y,2.)); vec2 f = fract(g)-.5; float far = smoothstep(.9,.35,length(vViewPosition)); diffuseColor.rgb *= 1.-.10*far*smoothstep(.34,.24,length(f)); }\n vec3 cb = diffuseColor.rgb,`); }; top.customProgramCacheKey = () => 'sheet' + side;
      const g = new THREE.CircleGeometry(1, 48), rows = 20, P: number[] = [], I: number[] = []; g.dispose(); const q = keep(new THREE.BufferGeometry()); for (let i = 0; i <= rows; i++) for (let j = 0; j < 48; j++) { const a = j / 48 * Math.PI * 2, r = i / rows; P.push(Math.cos(a) * r * RX * 0.985, 0.002 + Math.sin(a) * r * RY * 0.985, side * 0.0062); if (i < rows) { const x = i * 48 + j, y = i * 48 + (j + 1) % 48; if (side > 0) I.push(x, x + 48, y, y, x + 48, y + 48); else I.push(x, y, x + 48, y, y + 48, x + 48); } } q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setIndex(I); q.computeVertexNormals(); solid(q, top, false); disc(0.985, side * 0.0055, 0.0013, keep(cel(color, { shade })));
    };
    face('#e0242f', '#a03a72', 1); face('#1d1a22', '#7a72a4', -1);
    // handle: flared, with a line inlay
    const hs = new THREE.Shape(); const pts: [number, number][] = [[0.0125, -0.0], [0.0128, 0.03], [0.0136, 0.06], [0.0165, 0.092], [0.0175, 0.1]]; hs.moveTo(0.0125, 0); pts.forEach(p => hs.lineTo(p[0], -p[1])); [...pts].reverse().forEach(p => hs.lineTo(-p[0], -p[1])); const hg = new THREE.ExtrudeGeometry(hs, { depth: 0.0185, bevelEnabled: true, bevelSize: 0.0022, bevelThickness: 0.0025, bevelSegments: 3 }); hg.translate(0, -0.0775, -0.00925); solid(hg, keep(cel('#8a4a2a', { shade: '#a58ab0', spec: 0.08 })));
    for (const x of [-0.0058, 0.0058]) { const g = new THREE.BoxGeometry(0.0016, 0.1, 0.0242); g.translate(x, -0.128, 0); solid(g, keep(cel('#f3e3c4', { shade: '#b9a0b0' })), false); }
  }
  /** the ball meets the rubber: place in world space, power 0..1 */
  hit(p: THREE.Vector3, power: number) { this.group.updateMatrixWorld(); const q = this.group.worldToLocal(this.at.copy(p)); this.side = q.z >= 0 ? 1 : -1; q.x = Math.max(-0.05, Math.min(0.05, q.x)); q.y = Math.max(-0.05, Math.min(0.05, q.y)); this.dent = 0.0035 + 0.0055 * power; this.ring = 0; this.power = power; }
  /** how deep the rubber is pressed right now (metres) */
  press(d: number) { this.dent = d; }
  ripple(r: number, k: number) { for (const s of this.sheets) if (s.side === this.side) { s.u.uDent.value.z = 0; s.u.uRing.value.set(r, k * Math.exp(-r * 26), 0); } }
  update(dt: number) { this.ring += dt; this.dent *= Math.exp(-dt * 26); for (const s of this.sheets) { const on = s.side === this.side; s.u.uDent.value.set(this.at.x, this.at.y, on ? this.dent : 0); s.u.uRing.value.set(this.ring * 0.42, on ? this.power * Math.exp(-this.ring * 12) : 0, 0); } }
  dispose() { this.trash.forEach(t => t.dispose()); }
}
