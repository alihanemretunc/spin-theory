// A real player's movement on the game's player model: measured joints -> pose, plus the racket, which the cameras
// did not measure. Its face follows from the shot: the change of the ball's speed and spin says how it was struck.

import * as THREE from 'three';
import { HumanDims, HumanPose, createHumanPose } from '../render/human';
import { BLADE_FROM_GRIP, GRIP_ANGLE } from '../render/motion';
import { V3, clamp, smooth } from '../engine/math';
import { Rally, ballAt } from './rally';

const v3 = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const enum J { hips, spine, spine1, neck, head, shL, armL, foreL, handL, shR, armR, foreR, handR, upL, legL, footL, toeL, upR, legR, footR, toeR }
const PALM = 0.022;
const _a = v3(), _b = v3(), _c = v3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

/** Direction the racket face points when it turns (vIn, wIn) into (vOut, wOut): the hit pushes the ball along the face,
 *  the brush gives it spin. */
export function faceOf(vIn: V3, wIn: V3, vOut: V3, wOut: V3, out = v3()): THREE.Vector3 {
  const dv = _a.set(vOut.x - vIn.x, vOut.y - vIn.y, vOut.z - vIn.z), dw = _b.set(wOut.x - wIn.x, wOut.y - wIn.y, wOut.z - wIn.z).multiplyScalar(2 / 3 * 0.02);
  out.copy(dv).normalize();
  for (let i = 0; i < 12; i++) out.lerp(_c.crossVectors(out, dw).multiplyScalar(-1).add(dv).normalize(), 0.5).normalize();
  return out;
}

interface Hit { t: number; ball: THREE.Vector3; fh: boolean; loc: THREE.Quaternion; shift: THREE.Vector3; reach: THREE.Vector3; blade: THREE.Vector3; /** gap left at the hit once the arm has moved */ rest: THREE.Vector3 }

export class ProBody {
  readonly pose: HumanPose = createHumanPose(); readonly blade = v3();
  /** where the player stands (hips on the floor) */
  readonly ground = v3();
  private hits: Hit[] = []; private hand: 1 | -1;
  private f = v3(); private n0 = v3();
  constructor(public rally: Rally, public who: 0 | 1, public dims: HumanDims) {
    this.hand = rally.hands[who]; const k = dims.height / 1.78;
    rally.shots.forEach((s, i) => {
      if (s.who !== who) return;
      const prev = rally.shots[i - 1], inn = prev ? ballAt(prev, prev.T) : { v: { x: 0, y: -2.5, z: 0 }, w: { x: 0, y: 0, z: 0 } };
      const n = faceOf(inn.v, inn.w, s.state.v, s.state.w), ball = new THREE.Vector3().copy(s.state.p as THREE.Vector3);
      this.measured(s.t, null); const P = this.pose, R = this.hand === 1, wr = R ? P.wristR : P.wristL;
      const right = _a.crossVectors(P.chestFwd, UP).normalize(), fh = (ball.x - P.chest.x) * right.x * this.hand + (ball.z - P.chest.z) * right.z * this.hand > -0.02;
      // palm side = forehand rubber; the hand stays in line with the forearm as far as the face allows
      const palm = n.clone().multiplyScalar(fh ? 1 : -1), h = v3().copy(this.f).addScaledVector(palm, -this.f.dot(palm));
      if (h.lengthSq() < 0.12) h.addScaledVector(right, this.hand * (fh ? 1 : -1) * 0.6).addScaledVector(palm, -h.dot(palm));
      h.normalize();
      const tip = h.clone().applyAxisAngle(palm, -this.hand * GRIP_ANGLE);
      const want = ball.clone().addScaledVector(n, -0.024).addScaledVector(tip, -BLADE_FROM_GRIP).addScaledVector(palm, -PALM * k).addScaledVector(h, -dims.handToGrip);
      const gap = want.clone().sub(wr), shift = gap.clone().setY(0), l = shift.length(); // the tracker misplaces a body by some decimetres: move all of it
      if (l > 0.55) shift.multiplyScalar(0.55 / l);
      const loc = this.frame(_q).clone().invert().multiply(this.handQ(h, palm, _q2));
      this.hits.push({ t: s.t, ball, fh, loc, shift: shift.multiplyScalar(0.8), reach: want.clone(), blade: ball.clone().addScaledVector(n, -0.024), rest: v3() });
    });
    for (const q of this.hits) { this.update(q.t, q.ball); q.rest.subVectors(q.blade, this.blade); }
  }
  private frame(out: THREE.Quaternion) { return this.handQ(this.f, _a.copy(this.n0).addScaledVector(this.f, -this.n0.dot(this.f)).normalize(), out); }
  private handQ(h: THREE.Vector3, palm: THREE.Vector3, out: THREE.Quaternion) { return out.setFromRotationMatrix(_m.makeBasis(_c.crossVectors(h, palm).normalize(), h, palm)); }

  /** pose straight from the measured joints; `move` shifts the whole body */
  private measured(t: number, move: THREE.Vector3 | null) {
    const P = this.pose, r = this.rally, w = this.who, g = (j: J, o: THREE.Vector3) => { r.joint(w, j, t, o as unknown as V3); if (move) o.add(move); return o; };
    g(J.upL, P.hipL); g(J.upR, P.hipR); P.pelvis.addVectors(P.hipL, P.hipR).multiplyScalar(0.5);
    g(J.neck, P.chest); g(J.head, P.head);
    g(J.armL, P.shoulderL); g(J.foreL, P.elbowL); g(J.handL, P.wristL); g(J.armR, P.shoulderR); g(J.foreR, P.elbowR); g(J.handR, P.wristR);
    g(J.legL, P.kneeL); g(J.footL, P.ankleL); g(J.toeL, P.toeL); g(J.legR, P.kneeR); g(J.footR, P.ankleR); g(J.toeR, P.toeR);
    P.pelvisFwd.crossVectors(UP, _a.subVectors(P.hipR, P.hipL)).normalize();
    P.chestFwd.crossVectors(_b.subVectors(P.chest, P.pelvis).normalize(), _a.subVectors(P.shoulderR, P.shoulderL)).normalize();
    this.ground.copy(P.pelvis).setY(0);
    const R = this.hand === 1, sh = R ? P.shoulderR : P.shoulderL, el = R ? P.elbowR : P.elbowL, wr = R ? P.wristR : P.wristL;
    this.f.subVectors(wr, el).normalize(); this.n0.crossVectors(_b.subVectors(el, sh), this.f).multiplyScalar(-this.hand);
    if (this.n0.lengthSq() < 1e-3) this.n0.copy(P.chestFwd); this.n0.normalize();
  }

  update(t: number, look: V3) {
    const P = this.pose, R = this.hand === 1, H = this.hits;
    // correction of the standing place, gliding from hit to hit
    let i = 0, hold = 0; while (i < H.length && H[i].t < t) i++;
    const a = H[i - 1] ?? H[i], b = H[i] ?? H[i - 1], u = a && b && a !== b ? smooth((t - a.t) / (b.t - a.t)) : 0, move = _b.set(0, 0, 0).clone();
    if (a && b) move.lerpVectors(a.shift, b.shift, u);
    this.measured(t, move);
    const el = R ? P.elbowR : P.elbowL, wr = R ? P.wristR : P.wristL, h = R ? P.handDirR : P.handDirL, palm = R ? P.palmR : P.palmL;
    // the hand meets the ball exactly; before and after the measured movement leads
    const near = a && b ? (Math.abs(t - a.t) < Math.abs(b.t - t) ? a : b) : null;
    if (near) { const w = (hold = smooth(1 - Math.abs(t - near.t) / 0.16)); if (w > 0) { this.nudge.subVectors(near.reach, this.measuredWrist(near)); wr.addScaledVector(this.nudge, w); el.addScaledVector(this.nudge, w * 0.45); } }
    this.f.subVectors(wr, el).normalize();
    // racket angle: the one of the shot around the hit, a relaxed one in between
    const q = _q2.identity(), rest = this.rest;
    if (a && b) {
      const wa = smooth(1 - (t - a.t - 0.1) / 0.22), wb = smooth(1 - (b.t - t - 0.16) / 0.26);
      q.copy(rest); if (t >= a.t && wa > 0) q.slerp(a.loc, wa); if (t <= b.t && wb > 0) q.slerp(b.loc, wb);
    }
    const Q = this.frame(_q).multiply(q); h.set(0, 1, 0).applyQuaternion(Q); palm.set(0, 0, 1).applyQuaternion(Q);
    const tip = _a.copy(h).applyAxisAngle(palm, -this.hand * GRIP_ANGLE), k = this.dims.height / 1.78;
    this.blade.copy(wr).addScaledVector(h, this.dims.handToGrip).addScaledVector(palm, PALM * k).addScaledVector(tip, BLADE_FROM_GRIP);
    if (near && hold > 0) { this.blade.addScaledVector(near.rest, hold); wr.addScaledVector(near.rest, hold); }
    // free hand: relaxed, palm to the body
    const fe = R ? P.elbowL : P.elbowR, fw = R ? P.wristL : P.wristR, fh = R ? P.handDirL : P.handDirR, fp = R ? P.palmL : P.palmR;
    fh.subVectors(fw, fe).normalize(); fp.crossVectors(P.chestFwd, UP).multiplyScalar(R ? 1 : -1); fp.addScaledVector(fh, -fp.dot(fh)).normalize();
    P.gripR = R; P.gripL = !R; P.fistL = P.fistR = false;
    // eyes on the ball, within what a neck can do
    const d = P.headFwd.set(look.x - P.head.x, look.y - P.head.y, look.z - P.head.z).normalize(), c = d.dot(P.chestFwd);
    if (c < 0.35) d.lerp(P.chestFwd, clamp((0.35 - c) * 0.8, 0, 1)).normalize();
  }
  private nudge = v3(); private mw = v3();
  private measuredWrist(h: Hit): THREE.Vector3 { this.rally.joint(this.who, this.hand === 1 ? J.handR : J.handL, h.t, this.mw as unknown as V3); return this.mw.add(h.shift); }
  private rest = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0);
}

/** body height that fits the measured legs */
export function heightOf(r: Rally, who: 0 | 1): number {
  const p = v3(), q = v3(), s = v3(), l: number[] = [];
  for (let i = 0; i < 12; i++) { const t = r.end * i / 12; r.joint(who, J.upR, t, p as unknown as V3); r.joint(who, J.legR, t, q as unknown as V3); r.joint(who, J.footR, t, s as unknown as V3); l.push(p.distanceTo(q) + q.distanceTo(s)); }
  l.sort((a, b) => a - b); return clamp(l[6] / 0.468, 1.68, 1.9);
}

const VEC = ['pelvis', 'chest', 'head', 'pelvisFwd', 'chestFwd', 'headFwd', 'shoulderL', 'elbowL', 'wristL', 'shoulderR', 'elbowR', 'wristR', 'palmL', 'palmR', 'handDirL', 'handDirR', 'hipL', 'kneeL', 'ankleL', 'toeL', 'hipR', 'kneeR', 'ankleR', 'toeR'] as const;
/** out = a moved toward b */
export function blendPose(a: HumanPose, b: HumanPose, k: number, out: HumanPose): HumanPose {
  for (const v of VEC) { out[v].lerpVectors(a[v], b[v], k); if (/Fwd|palm|Dir/.test(v)) out[v].normalize(); }
  out.gripL = b.gripL; out.gripR = b.gripR; out.fistL = b.fistL; out.fistR = b.fistR; return out;
}
