// Poses for the story, the memories and the friends at the side: whole bodies set by hand, not animated by files.

import * as THREE from 'three';
import type { HumanDims, HumanModel, HumanPose } from '../render/human';

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
type Arm = 'R' | 'L';
export class Poser {
  readonly P: HumanPose; private L = v3(); private F = v3(); private d: HumanDims;
  constructor(private m: HumanModel) { this.P = m.standingPose(v3(), v3(0, 0, 1)); this.d = m.dims; }
  /** relaxed, breathing, weight shifting a little */
  stand(at: THREE.Vector3, yaw: number, t = 0, look?: THREE.Vector3): HumanPose {
    const F = this.F.set(Math.sin(yaw), 0, Math.cos(yaw)), S = this.m.standingPose(at, F), P = this.P; for (const k of Object.keys(S) as (keyof HumanPose)[]) { const a = S[k]; if (a instanceof THREE.Vector3) (P[k] as THREE.Vector3).copy(a); else (P as any)[k] = a; } P.gripR = P.gripL = false; P.fistL = P.fistR = false; this.L.set(F.z, 0, -F.x);
    const sway = Math.sin(t * 0.9) * 0.012, br = Math.sin(t * 1.7) * 0.004; for (const q of [P.pelvis, P.hipL, P.hipR]) q.addScaledVector(this.L, sway); for (const q of [P.chest, P.head, P.shoulderL, P.shoulderR]) { q.addScaledVector(this.L, sway * 0.5); q.y += br; } if (look) this.look(look); return P;
  }
  look(at: THREE.Vector3) { const f = _a.subVectors(at, this.P.head); f.y *= 0.8; f.normalize(); const k = f.dot(this.P.chestFwd); if (k < 0.1) f.addScaledVector(this.P.chestFwd, 0.5 - k).normalize(); this.P.headFwd.copy(f); }
  /** a hand, given in the body's own directions: out to its side, up from the shoulder, forward */
  hand(s: Arm, out: number, up: number, fwd: number, o: { elbow?: [number, number, number]; dir?: [number, number, number]; palm?: [number, number, number]; fist?: boolean } = {}) {
    const P = this.P, k = s === 'L' ? 1 : -1, sh = P['shoulder' + s as 'shoulderL'], w = P['wrist' + s as 'wristL'], e = P['elbow' + s as 'elbowL'], T = (o: THREE.Vector3, x: number, y: number, z: number) => o.set(0, y, 0).addScaledVector(this.L, x * k).addScaledVector(this.F, z), h = this.d.height / 1.78;
    w.copy(sh).add(T(_a, out * h, up * h, fwd * h)); const q = o.elbow ?? [0.18, -0.24, -0.02]; e.copy(sh).add(T(_a, q[0] * h, q[1] * h, q[2] * h)); const hd = P['handDir' + s as 'handDirL'], pl = P['palm' + s as 'palmL']; if (o.dir) T(hd, ...o.dir).normalize(); else hd.subVectors(w, e).normalize(); T(pl, ...(o.palm ?? [-1, 0, 0])); pl.addScaledVector(hd, -pl.dot(hd)).normalize(); P['fist' + s as 'fistL'] = !!o.fist;
  }
  lean(fwd: number, side = 0) { const P = this.P, a = _b.copy(P.pelvis), h = this.d.height / 1.78; for (const q of [P.chest, P.head, P.shoulderL, P.shoulderR]) { const u = (q.y - a.y) / (this.d.spine); q.addScaledVector(this.F, fwd * u * h).addScaledVector(this.L, side * u * h); q.y -= (fwd * fwd + side * side) * u * 0.9 * h; } }
  crossed() { this.hand('L', -0.17, -0.2, 0.2, { elbow: [0.1, -0.26, 0.1], dir: [-1, 0.12, -0.15], palm: [0, 0, -1] }); this.hand('R', -0.13, -0.235, 0.24, { elbow: [0.1, -0.27, 0.12], dir: [-1, 0.25, -0.1], palm: [0, 0, -1] }); }
  /** both arms up, on the toes; k 0..1 */
  cheer(k: number, t: number) { const b = Math.abs(Math.sin(t * 7)) * 0.07 * k, P = this.P; for (const q of [P.pelvis, P.hipL, P.hipR, P.chest, P.head, P.shoulderL, P.shoulderR, P.kneeL, P.kneeR]) q.y += b; const w = Math.sin(t * 7) * 0.04; if (k > 0.02) for (const s of ['L', 'R'] as const) this.hand(s, 0.16 * k + 0.05, -0.45 + (0.95 + w) * k, 0.12, { elbow: [0.25, -0.2 + 0.35 * k, 0.06], dir: [0.1, 1, 0.1], palm: [-0.3, 0, 1], fist: true }); }
  clap(t: number) { const c = 0.035 + 0.07 * Math.abs(Math.sin(t * 9)); for (const s of ['L', 'R'] as const) this.hand(s, -0.175 + c, -0.13, 0.33, { elbow: [0.13, -0.24, 0.12], dir: [0, 0.75, 0.6], palm: [-1, 0, 0] }); }
  /** on a chair or a bench */
  sit(seat: number, slump = 0) { const P = this.P, d = this.d, down = d.pelvisY - 0.008 - seat - 0.09; for (const q of [P.pelvis, P.hipL, P.hipR, P.chest, P.head, P.shoulderL, P.shoulderR, P.elbowL, P.elbowR, P.wristL, P.wristR]) q.y -= down; for (const s of ['L', 'R'] as const) { const k = s === 'L' ? 1 : -1, hip = P['hip' + s as 'hipL'], kn = P['knee' + s as 'kneeL'], an = P['ankle' + s as 'ankleL'], to = P['toe' + s as 'toeL'], gy = to.y; kn.copy(hip).addScaledVector(this.F, d.thigh * 0.97).addScaledVector(this.L, k * 0.07).setY(hip.y - 0.02); an.copy(kn).addScaledVector(this.F, 0.02).setY(d.ankleY); to.copy(an).addScaledVector(this.F, d.footLen * 0.74).setY(gy); } this.lean(0.06 + slump * 0.3); if (slump) { P.headFwd.copy(this.F).setY(-1.1 * slump).normalize(); P.head.addScaledVector(this.F, 0.05 * slump).y -= 0.03 * slump; } }
  /** running; t in strides */
  run(t: number, speed = 1) { const P = this.P, d = this.d; const bob = Math.abs(Math.sin(t * Math.PI * 2)) * 0.05 * speed; for (const q of [P.pelvis, P.hipL, P.hipR, P.chest, P.head, P.shoulderL, P.shoulderR]) q.y += bob - 0.05; this.lean(0.1 * speed); for (const s of ['L', 'R'] as const) { const ph = (t + (s === 'L' ? 0 : 0.5)) * Math.PI * 2, hip = P['hip' + s as 'hipL'], kn = P['knee' + s as 'kneeL'], an = P['ankle' + s as 'ankleL'], to = P['toe' + s as 'toeL'], sw = Math.sin(ph), up = Math.max(0, Math.cos(ph)); an.copy(hip).addScaledVector(this.F, sw * 0.42 * speed - 0.04).setY(d.ankleY + up * 0.34 * speed + Math.max(0, -sw) * 0.16); kn.copy(hip).lerp(an, 0.5).addScaledVector(this.F, 0.3); to.copy(an).addScaledVector(this.F, d.footLen * 0.62).y -= 0.03 + Math.max(0, -sw) * 0.1; if (to.y < 0.02) to.y = 0.02; const a = -sw; this.hand(s, -0.02, -0.22 + Math.max(0, a) * 0.12, 0.1 + a * 0.2, { elbow: [0.07, -0.27, -0.12 + a * 0.16], fist: true }); } }
}
const _a = v3(), _b = v3();
