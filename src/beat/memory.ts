// What the players remember: scenes from years of training, drawn on the wall behind the rally.
// Animated "on twos" (12 pictures a second), like hand-drawn film.

import * as THREE from 'three';
import { HeroView, CAST } from './hero';
import { Dancer } from './dancer';
import type { Level } from './level';
import { Place } from './place';
import { Poser } from './poses';
import { BALL_R } from './macro';

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export interface MemoryDef { id: string; place: string; text: string; court?: boolean }
/** two memories for every level */
export const MEMORIES: Record<string, [MemoryDef, MemoryDef]> = {
  'karlsson-jha': [{ id: 'first', place: 'club', text: 'Age 8. The first lesson.', court: true }, { id: 'alone', place: 'mirror', text: 'One thousand swings. No ball.' }],
  'lebrun-gauzy': [{ id: 'multiball', place: 'club', text: 'Age 11. Two hundred balls, no break.', court: true }, { id: 'run', place: 'night', text: 'Every evening, five kilometres.' }],
  'malong-assar': [{ id: 'lost', place: 'locker', text: 'The final he lost.' }, { id: 'multiball', place: 'court', text: 'The next morning, he was there first.', court: true }],
  'lin-harimoto': [{ id: 'run', place: 'roof', text: 'Summer camp. Forty stairs, ten times.' }, { id: 'friends', place: 'cafe', text: 'Pancakes after training.' }],
  'moregardh-falck': [{ id: 'alone', place: 'court', text: 'The winter without heating.' }, { id: 'first', place: 'club', text: 'He never told him it was good. He smiled.', court: true }],
  'fan-lin': [{ id: 'lost', place: 'locker', text: 'Do you want to stop?' }, { id: 'friends', place: 'club', text: 'Nobody gets here alone.' }],
};

export class Memory {
  readonly target = new THREE.WebGLRenderTarget(960, 460, { samples: 2 }); private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(34, 960 / 460, 0.05, 90); private place: Place; private who: HeroView[] = []; private pose: Poser[] = []; private balls: THREE.Mesh[] = []; private acc = 9; private t = 0; private dance: Dancer | null = null; private trash: { dispose(): void }[] = []; private bench?: THREE.Mesh;
  constructor(readonly def: MemoryDef, L: Level) {
    this.place = new Place(def.place, true, !!def.court); this.scene.add(this.place.group); const add = (id: string) => { const h = new HeroView(CAST[id], 1); this.who.push(h); this.pose.push(new Poser(h.body.model)); this.scene.add(h.group); return h; };
    if (def.id === 'first' || def.id === 'multiball') { const k = add('kid'); add('henrik'); this.dance = new Dancer(L, 0, k.dims, L.raw.hands[0]); k.bat.group.visible = true; } else if (def.id === 'alone') { const k = add('kid'); this.dance = new Dancer(L, 0, k.dims, L.raw.hands[0]); } else if (def.id === 'run') { add('kid'); add('milo'); } else if (def.id === 'lost') { add('kid'); add('kaan'); } else { add('aren'); add('milo'); add('kaan'); }
    if (def.id === 'multiball') { const g = new THREE.SphereGeometry(BALL_R * 1.3, 14, 10), m = new THREE.MeshBasicMaterial({ color: '#fff7e0' }); this.trash.push(g, m); for (let i = 0; i < 9; i++) { const b = new THREE.Mesh(g, m); this.balls.push(b); this.scene.add(b); } }
    if (def.id === 'lost') { const g = new THREE.BoxGeometry(2.6, 0.07, 0.42), m = new THREE.MeshBasicMaterial({ color: '#8a5a34' }); this.trash.push(g, m); this.bench = new THREE.Mesh(g, m); this.bench.position.set(0, 0.42, -0.1); this.scene.add(this.bench); }
  }
  /** draws the next picture when it is due; returns true when it drew */
  render(r: THREE.WebGLRenderer, dt: number, force = false): boolean {
    this.t += dt; this.acc += dt; if (this.acc < 1 / 12 && !force) return false; const step = Math.min(this.acc, 0.12); this.acc = 0; this.pic(this.t, step); { const C = this.cam, l = C.getWorldDirection(_b).multiplyScalar(-1); C.position.addScaledVector(l, this.def.id === 'multiball' ? 2.0 : 0.85); C.position.y += 0.05; } const o = r.getRenderTarget(); this.place.light(); r.setRenderTarget(this.target); r.clear(); r.render(this.scene, this.cam); r.setRenderTarget(o); return true;
  }
  private pic(t: number, dt: number) {
    const [a, b, c] = this.who, [pa, pb, pc] = this.pose, C = this.cam, id = this.def.id; const show = (h: HeroView, p: Poser, m: any, look?: THREE.Vector3) => { h.bat.group.visible = false; h.place(p.P, p.P.wristR, dt, m, look ?? null); h.bat.group.visible = false; };
    if (this.dance) { const T = 1.2 + (t * 0.62) % Math.max(4, 14); this.dance.eval(T, _a.set(0.1, 1.0, 0), pa.P, 0); a.place(pa.P, this.dance.blade, dt, 'fierce', _a.set(0, 1, 0)); a.bat.group.visible = true; const g = this.dance.ground;
      if (id === 'alone') { C.position.set(g.x + 1.7 - t * 0.05, 1.15, g.z - 3.0); C.lookAt(g.x, 0.86, g.z); return; }
      if (id === 'first') { pb.stand(_b.set(g.x + 0.95, 0, g.z - 0.15), -1.9, t, _c.copy(a.head)); pb.crossed(); show(b, pb, Math.sin(t * 0.5) > 0.2 ? 'smile' : 'calm', a.head); C.position.set(g.x - 2.3 + t * 0.04, 1.35, g.z - 2.6); C.lookAt(g.x + 0.32, 0.95, g.z); return; }
      // the coach feeds ball after ball
      const beat = t * 2.1, u = beat % 1; pb.stand(_b.set(-0.5, 0, -1.95), 0.12, t, _c.set(0, 0.9, 1)); pb.lean(0.12); const f = Math.sin(Math.PI * Math.min(1, u * 2)); pb.hand('R', 0.02, -0.2 - 0.05 * f, 0.22 + 0.2 * f, { elbow: [0.12, -0.24, 0.05] }); pb.hand('L', -0.04, -0.22, 0.3, { elbow: [0.1, -0.25, 0.08], palm: [0, 1, 0] }); pb.P.gripR = true; b.place(pb.P, _c.copy(pb.P.wristR).addScaledVector(pb.P.handDirR, 0.15), dt, 'fierce', a.head); b.bat.group.visible = true;
      this.balls.forEach((m, i) => { const q = ((beat + i / this.balls.length * 3) % 3) / 3, back = i % 3 === 0, z = back ? 1.9 - 4 * q : -1.7 + 3.8 * q; m.position.set(-0.3 + 0.12 * (i % 5) + q * 0.3, 0.8 + Math.abs(Math.sin(q * Math.PI * 1.6 + 0.6)) * 0.42, z); }); C.position.set(2.9, 1.55, 0.2 - t * 0.04); C.lookAt(-0.1, 0.98, 0.1); return; }
    if (id === 'run') { const s = t * 1.35; for (const [i, h, p] of [[0, a, pa], [1, b, pb]] as const) { p.stand(_b.set(-0.42 + i * 0.95, 0, -i * 0.55), 0, 0); p.run(s + i * 0.22, 1 - i * 0.05); show(h, p, i ? 'smile' : 'fierce', _c.set(0, 1.4, 9)); } this.place.dome.uniforms.uYaw.value = this.place.def.yaw + t * 0.008; C.position.set(-1.35, 0.95 + Math.sin(s * 12.56) * 0.012, 3.1); C.lookAt(0.12, 0.98, 0); return; }
    if (id === 'lost') { pa.stand(_b.set(0.12, 0, 0.05), 0, t); pa.sit(0.455, 0.75); pa.hand('L', -0.06, -0.42, 0.36, { elbow: [0.1, -0.24, 0.16], dir: [-0.3, -0.7, 0.4] }); pa.hand('R', -0.06, -0.43, 0.36, { elbow: [0.1, -0.24, 0.16], dir: [-0.3, -0.7, 0.4] }); show(a, pa, 'hurt'); const k = Math.min(1, Math.max(0, (t - 1.2) / 0.8)); pb.stand(_b.set(-0.62 - (1 - k) * 0.5, 0, 0.1), 0.65, t, _c.copy(a.head)); pb.lean(0.05, 0); if (k > 0.05) pb.hand('L', 0.16 + 0.2 * k, -0.24 * 1, 0.3, { elbow: [0.2, -0.2, 0.12], palm: [0, -1, 0], dir: [0.8, -0.1, 0.3] }); show(b, pb, 'calm', a.head); C.position.set(1.0 - t * 0.03, 1.1, 2.9); C.lookAt(-0.12, 0.88, 0); return; }
    // friends
    for (const [i, h, p] of [[0, a, pa], [1, b, pb], [2, c, pc]] as const) { p.stand(_b.set([0, -0.72, 0.78][i], 0, [0.1, -0.2, -0.25][i]), [0, 0.35, -0.35][i], t + i, _c.set([-0.2, 0.3, 0][i], 1.5, 2)); if (i === 0) { p.cheer(0.75 + 0.25 * Math.sin(t * 2), t); } else p.clap(t + i * 0.13); show(h, p, 'smile', _c); } C.position.set(0.5 - t * 0.04, 1.3, 3.3); C.lookAt(0, 1.22, 0);
  }
  dispose() { this.target.dispose(); this.who.forEach(h => h.dispose()); this.place.dispose(); this.trash.forEach(t => t.dispose()); }
}
const _a = v3(), _b = v3(), _c = v3();
