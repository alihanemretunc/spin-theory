// Procedural adult male athlete (table tennis player) - everything is generated in code:
// lofted anatomical cross-sections, a sculpted head, hair/beard shells, hands with a shakehand
// grip, modest sportswear and court shoes, all smooth-skinned to one THREE.Skeleton.
//
// Conventions (world space, metres, y up):
//  - The model is built facing +Z with its anatomical LEFT on +X (bind pose = A-pose, arms 42 deg down).
//  - setPose() receives world-space joints. Bones are flat children of `group` and are written in
//    world space each frame (group stays at the origin). Limb lengths are rigid: arms/legs are re-solved
//    with two-bone IK from the rigid shoulder/hip to the supplied wrist/ankle, using the supplied
//    elbow/knee only as the bend-plane hint, so hands and feet land where the animation wants them.
//  - toe: front of the shoe at roughly toe height; standing: toe = ankle + fwd * 0.74 * footLen at y = 0.014 * height.
//  - Racket hand: see getGripTransform() for the handle centre / blade orientation of the grip mesh.

import * as THREE from 'three';
import { cel, ink } from '../beat/cel';

export interface HumanLooks {
  skin: string; hair: string; hairStyle: 0 | 1 | 2 | 3; beard?: 0 | 1 | 2;
  shirt: string; trim: string; shorts: string;
  height: number;           // metres, 1.65..1.92
  build?: number;           // 0 slim .. 1 stocky, default 0.5
  seed?: number;            // small deterministic facial variation
  toon?: boolean;           // flat anime shading with ink outlines (the head is then drawn by src/beat/anime.ts)
}
/** Neutral segment lengths in metres, derived from height (the animation's IK uses these). */
export interface HumanDims {
  height: number; pelvisY: number;      // hip-joint-centre height when standing straight
  hipHalfWidth: number;                 // pelvis centre -> hip joint, lateral
  spine: number;                        // pelvis centre -> chest (top of sternum / base of neck region)
  neck: number;                         // chest -> head centre
  shoulderHalfWidth: number;            // chest centre -> shoulder joint, lateral
  shoulderDrop: number;                 // how far the shoulder joint sits below the chest point
  upperArm: number; forearm: number; handToGrip: number;
  thigh: number; shin: number; ankleY: number; footLen: number;
}
/** World-space joint positions for one frame (all THREE.Vector3, metres, y up). */
export interface HumanPose {
  pelvis: THREE.Vector3; chest: THREE.Vector3; head: THREE.Vector3;
  pelvisFwd: THREE.Vector3;  // horizontal-ish facing direction of the hips
  chestFwd: THREE.Vector3;   // facing direction of the upper torso (differs from pelvis during trunk rotation)
  headFwd: THREE.Vector3;    // where the face looks (the animation points it at the ball)
  shoulderL: THREE.Vector3; elbowL: THREE.Vector3; wristL: THREE.Vector3;
  shoulderR: THREE.Vector3; elbowR: THREE.Vector3; wristR: THREE.Vector3;
  palmL: THREE.Vector3; palmR: THREE.Vector3;   // unit palm-normal directions (orient the hands)
  handDirL: THREE.Vector3; handDirR: THREE.Vector3; // unit wrist->knuckles direction
  hipL: THREE.Vector3; kneeL: THREE.Vector3; ankleL: THREE.Vector3; toeL: THREE.Vector3;
  hipR: THREE.Vector3; kneeR: THREE.Vector3; ankleR: THREE.Vector3; toeR: THREE.Vector3;
  gripR: boolean; gripL: boolean;   // true = closed racket grip, false = open/relaxed hand
  fistL?: boolean; fistR?: boolean; // the hand without a racket, clenched
}

/** Neutral dimensions for a given height/build (same numbers HumanModel.dims holds). */
export function humanDims(height: number, build = 0.5): HumanDims {
  const h = height;
  return {
    height: h,
    pelvisY: 0.530 * h,
    hipHalfWidth: 0.050 * h * (1 + (build - 0.5) * 0.08),
    spine: 0.288 * h,
    neck: 0.117 * h,
    shoulderHalfWidth: 0.100 * h * (1 + (build - 0.5) * 0.06),
    shoulderDrop: 0.022 * h,
    upperArm: 0.186 * h,
    forearm: 0.146 * h,
    handToGrip: 0.045 * h,
    thigh: 0.245 * h,
    shin: 0.246 * h,
    ankleY: 0.039 * h,
    footLen: 0.152 * h,
  };
}

/** Pose with freshly allocated vectors (zeroed). */
export function createHumanPose(): HumanPose {
  const v = () => new THREE.Vector3();
  return {
    pelvis: v(), chest: v(), head: v(), pelvisFwd: v(), chestFwd: v(), headFwd: v(),
    shoulderL: v(), elbowL: v(), wristL: v(), shoulderR: v(), elbowR: v(), wristR: v(),
    palmL: v(), palmR: v(), handDirL: v(), handDirR: v(),
    hipL: v(), kneeL: v(), ankleL: v(), toeL: v(), hipR: v(), kneeR: v(), ankleR: v(), toeR: v(),
    gripR: true, gripL: false,
  };
}

// ---------------------------------------------------------------------------------------------
// small math

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function sstep(e0: number, e1: number, x: number) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
function mulberry(seed: number) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash3(x: number, y: number, z: number) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
/** smooth value noise, roughly 0..1 */
function vnoise(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  let r = 0;
  for (let c = 0; c < 8; c++) {
    const dx = c & 1, dy = (c >> 1) & 1, dz = (c >> 2) & 1;
    r += hash3(xi + dx, yi + dy, zi + dz) * (dx ? ux : 1 - ux) * (dy ? uy : 1 - uy) * (dz ? uz : 1 - uz);
  }
  return r;
}
/** Hermite (Catmull-Rom) interpolation through table rows [x, v1, v2, ...]; result in out. */
function tab(t: readonly (readonly number[])[], x: number, out: number[]): number[] {
  const n = t.length, w = t[0].length;
  if (x <= t[0][0]) { for (let c = 1; c < w; c++) out[c - 1] = t[0][c]; return out; }
  if (x >= t[n - 1][0]) { for (let c = 1; c < w; c++) out[c - 1] = t[n - 1][c]; return out; }
  let i = 0;
  while (i < n - 2 && x > t[i + 1][0]) i++;
  const p0 = t[Math.max(0, i - 1)], p1 = t[i], p2 = t[i + 1], p3 = t[Math.min(n - 1, i + 2)];
  const dx = p2[0] - p1[0], u = (x - p1[0]) / dx, u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  for (let c = 1; c < w; c++) {
    const m1 = p2[0] - p0[0] > 1e-12 ? (p2[c] - p0[c]) / (p2[0] - p0[0]) * dx : 0;
    const m2 = p3[0] - p1[0] > 1e-12 ? (p3[c] - p1[c]) / (p3[0] - p1[0]) * dx : 0;
    out[c - 1] = h00 * p1[c] + h10 * m1 + h01 * p2[c] + h11 * m2;
  }
  return out;
}
const _tabOut: number[] = [0, 0, 0, 0, 0, 0, 0, 0];
const tab1 = (t: readonly (readonly number[])[], x: number) => tab(t, x, _tabOut)[0];

/** samples a..b with point density proportional to rho (n+1 values). */
function warped(n: number, a: number, b: number, rho: (x: number) => number): number[] {
  const M = 512, cum = new Float64Array(M + 1);
  for (let i = 0; i < M; i++) cum[i + 1] = cum[i] + rho(a + (b - a) * (i + 0.5) / M);
  const out: number[] = [];
  let k = 0;
  for (let s = 0; s <= n; s++) {
    const target = cum[M] * s / n;
    while (k < M - 1 && cum[k + 1] < target) k++;
    const f = (target - cum[k]) / Math.max(1e-12, cum[k + 1] - cum[k]);
    out.push(a + (b - a) * (k + clamp(f, 0, 1)) / M);
  }
  out[0] = a; out[n] = b;
  return out;
}

// ---------------------------------------------------------------------------------------------
// bones

const PELVIS = 0, SPINE1 = 1, SPINE2 = 2, CHEST = 3, NECK = 4, HEAD = 5;
const ARM0 = [6, 16] as const;
const A_CLAV = 0, A_SHMID = 1, A_UARM = 2, A_ELMID = 3, A_FA0 = 4, A_FA1 = 5, A_FA2 = 6, A_HAND = 7, A_GRIP = 8, A_OPEN = 9;
const LEG0 = [26, 31] as const;
const L_HIPMID = 0, L_THIGH = 1, L_KNEEMID = 2, L_SHIN = 3, L_FOOT = 4;
/** closed fists without a racket (left, right) */
const FIST0 = 36;
const NB = 38;
const BONE_NAMES = (() => {
  const n = ['pelvis', 'spine1', 'spine2', 'chest', 'neck', 'head'];
  for (const s of ['L', 'R']) n.push(...['clav', 'shoulderMid', 'upperArm', 'elbowMid', 'forearm0', 'forearm1', 'forearm2', 'hand', 'handGrip', 'handOpen'].map(x => x + s));
  for (const s of ['L', 'R']) n.push(...['hipMid', 'thigh', 'kneeMid', 'shin', 'foot'].map(x => x + s));
  n.push('fistL', 'fistR');
  return n;
})();

const BIND_ARM_ANGLE = 42 * Math.PI / 180;   // arms in the bind pose: down and out
const TOE_FWD = 0.74;                         // * footLen: ankle -> toe horizontal distance when standing
const TOE_Y = 0.014;                          // * height
const GRIP_ANGLE = 40 * Math.PI / 180;        // racket axis: handDir rotated toward the thumb by this

const UP = new THREE.Vector3(0, 1, 0);
const _m4 = new THREE.Matrix4();
const _fx = new THREE.Vector3(), _fz = new THREE.Vector3(), _fy = new THREE.Vector3();

/** rotation whose local Y is `Y` (unit) and whose local Z is as close as possible to `Zh`. */
function frameYZ(q: THREE.Quaternion, Y: THREE.Vector3, Zh: THREE.Vector3) {
  _fx.crossVectors(Y, Zh);
  if (_fx.lengthSq() < 1e-12) { _fz.set(Math.abs(Y.x) < 0.9 ? 1 : 0, 0, Math.abs(Y.x) < 0.9 ? 0 : 1); _fx.crossVectors(Y, _fz); }
  _fx.normalize();
  _fz.crossVectors(_fx, Y);
  _m4.makeBasis(_fx, Y, _fz);
  q.setFromRotationMatrix(_m4);
}
/** rotation whose local Z is `Z` (unit) and whose local Y is as close as possible to `Yh`. */
function frameZY(q: THREE.Quaternion, Z: THREE.Vector3, Yh: THREE.Vector3) {
  _fx.crossVectors(Yh, Z);
  if (_fx.lengthSq() < 1e-12) { _fy.set(0, 1, 0); if (Math.abs(Z.y) > 0.9) _fy.set(0, 0, 1); _fx.crossVectors(_fy, Z); }
  _fx.normalize();
  _fy.crossVectors(Z, _fx);
  _m4.makeBasis(_fx, _fy, Z);
  q.setFromRotationMatrix(_m4);
}
/** out = v - axis*(v.axis) */
function perp(out: THREE.Vector3, v: THREE.Vector3, axis: THREE.Vector3) {
  const d = v.dot(axis);
  return out.set(v.x - axis.x * d, v.y - axis.y * d, v.z - axis.z * d);
}
function wrapPi(a: number) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }

// scratch for the solver (no per-frame allocation)
const V = () => new THREE.Vector3();
const sL = V(), sF = V(), sU = V(), sD = V(), sFc = V(), sT1 = V(), sT2 = V(), sT3 = V();
const sA = V(), sB = V(), sC = V(), sHd = V(), sDir = V(), sTh = V(), sPal = V(), sHdir = V();
const sU2 = V(), sF2 = V(), sZ = V(), sTmp = V(), sCU = V(), sCF = V(), sCL = V(), sIk = V(), sIk2 = V();
const qC = new THREE.Quaternion(), qT = new THREE.Quaternion(), qRq = new THREE.Quaternion(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion();

/** two-bone IK: mid joint and (reach-clamped) end for root->target. */
function ik2(root: THREE.Vector3, target: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, fallback: THREE.Vector3,
  hint: number, outMid: THREE.Vector3, outEnd: THREE.Vector3) {
  sIk.subVectors(target, root);
  let dist = sIk.length();
  if (dist < 1e-6) { sIk.copy(fallback).negate(); dist = 1e-6; }
  sIk.normalize();
  const dd = clamp(dist, Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.9999);
  outEnd.copy(root).addScaledVector(sIk, dd);
  // bend direction: from the pole, with a small fallback bias so a straight hint stays defined
  sIk2.subVectors(pole, root);
  perp(sIk2, sIk2, sIk);
  perp(sTmp, fallback, sIk);
  if (sTmp.lengthSq() > 1e-12) sIk2.addScaledVector(sTmp.normalize(), hint);
  if (sIk2.lengthSq() < 1e-14) { sTmp.set(0, 0, 1); perp(sIk2, sTmp, sIk); if (sIk2.lengthSq() < 1e-10) sIk2.set(1, 0, 0); }
  sIk2.normalize();
  const a = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  outMid.copy(root).addScaledVector(sIk, a).addScaledVector(sIk2, h);
}

class Solver {
  readonly P = Array.from({ length: NB }, () => new THREE.Vector3());
  readonly Q = Array.from({ length: NB }, () => new THREE.Quaternion());
  readonly S = new Float32Array(NB).fill(1);
  bindQinv: THREE.Quaternion[] | null = null;
  readonly twist = [0, 0];
  readonly twistBind = [0, 0];
  readonly fore = [new THREE.Vector3(), new THREE.Vector3()];
  readonly shoulder = [new THREE.Vector3(), new THREE.Vector3()];
  readonly elbow = [new THREE.Vector3(), new THREE.Vector3()];
  readonly wrist = [new THREE.Vector3(), new THREE.Vector3()];
  readonly hip = [new THREE.Vector3(), new THREE.Vector3()];
  readonly knee = [new THREE.Vector3(), new THREE.Vector3()];
  readonly ankle = [new THREE.Vector3(), new THREE.Vector3()];
  readonly clavOff: THREE.Vector3[];
  readonly clavLen: number[];
  readonly s1: number; readonly s2: number; readonly k: number;

  constructor(readonly d: HumanDims) {
    this.k = d.height / 1.78;
    this.s1 = 0.2 * d.spine; this.s2 = 0.5 * d.spine;
    const k = this.k;
    this.clavOff = [new THREE.Vector3(0.018 * k, -0.022 * k, 0.03 * k), new THREE.Vector3(-0.018 * k, -0.022 * k, 0.03 * k)];
    this.clavLen = this.clavOff.map((o, i) => new THREE.Vector3((i === 0 ? 1 : -1) * d.shoulderHalfWidth, -d.shoulderDrop, 0).sub(o).length());
  }

  solve(p: HumanPose) {
    const d = this.d, P = this.P, Q = this.Q, k = this.k;
    // ---- pelvis frame from the hip line and pelvisFwd
    sL.subVectors(p.hipL, p.hipR);
    if (sL.lengthSq() < 1e-10) sL.crossVectors(UP, p.pelvisFwd);
    if (sL.lengthSq() < 1e-10) sL.set(1, 0, 0);
    sL.normalize();
    perp(sF, p.pelvisFwd, sL);
    if (sF.lengthSq() < 1e-10) sF.crossVectors(sL, UP);
    sF.normalize();
    sU.crossVectors(sF, sL).normalize();
    frameYZ(Q[PELVIS], sU, sF);
    P[PELVIS].copy(p.pelvis);

    // ---- spine: three bones blending pelvis -> chest orientation, chain aimed at the chest point
    sD.subVectors(p.chest, p.pelvis);
    if (sD.lengthSq() < 1e-10) sD.copy(sU);
    sD.normalize();
    perp(sFc, p.chestFwd, sD);
    if (sFc.lengthSq() < 1e-8) perp(sFc, sF, sD);
    sFc.normalize();
    frameYZ(qC, sD, sFc);
    Q[SPINE1].slerpQuaternions(Q[PELVIS], qC, 0.34);
    Q[SPINE2].slerpQuaternions(Q[PELVIS], qC, 0.67);
    Q[CHEST].copy(qC);
    sA.set(0, this.s1, 0).applyQuaternion(Q[PELVIS]);
    sB.set(0, this.s2 - this.s1, 0).applyQuaternion(Q[SPINE1]);
    sC.set(0, d.spine - this.s2, 0).applyQuaternion(Q[SPINE2]);
    sT1.copy(sA).add(sB).add(sC).normalize();
    qRq.setFromUnitVectors(sT1, sD);
    sA.applyQuaternion(qRq); sB.applyQuaternion(qRq); sC.applyQuaternion(qRq);
    Q[SPINE1].premultiply(qRq); Q[SPINE2].premultiply(qRq); Q[CHEST].premultiply(qRq);
    P[SPINE1].copy(P[PELVIS]).add(sA);
    P[SPINE2].copy(P[SPINE1]).add(sB);
    P[CHEST].copy(P[SPINE2]).add(sC);
    sCU.set(0, 1, 0).applyQuaternion(Q[CHEST]);
    sCF.set(0, 0, 1).applyQuaternion(Q[CHEST]);
    sCL.set(1, 0, 0).applyQuaternion(Q[CHEST]);

    // ---- neck + head
    sHd.subVectors(p.head, p.chest);
    if (sHd.lengthSq() < 1e-10) sHd.copy(sCU);
    sHd.normalize();
    P[NECK].copy(P[CHEST]);
    P[HEAD].copy(P[CHEST]).addScaledVector(sHd, d.neck);
    sT1.copy(p.headFwd);
    if (sT1.lengthSq() < 1e-10) sT1.copy(sCF);
    sT1.normalize();
    sT2.copy(sCF).add(sT1);
    perp(sT2, sT2, sHd);
    if (sT2.lengthSq() < 1e-8) perp(sT2, sCF, sHd);
    frameYZ(Q[NECK], sHd, sT2.normalize());
    perp(sT3, sHd, sT1);
    if (sT3.lengthSq() < 1e-6) { perp(sT3, sCU, sT1); if (sT3.lengthSq() < 1e-8) perp(sT3, sCF, sT1).negate(); }
    frameZY(Q[HEAD], sT1, sT3.normalize());

    // ---- arms
    for (let si = 0; si < 2; si++) {
      const s = si === 0 ? 1 : -1, b0 = ARM0[si];
      const shS = si === 0 ? p.shoulderL : p.shoulderR, elS = si === 0 ? p.elbowL : p.elbowR, wrS = si === 0 ? p.wristL : p.wristR;
      const palS = si === 0 ? p.palmL : p.palmR, hdS = si === 0 ? p.handDirL : p.handDirR;
      const co = P[b0 + A_CLAV];
      co.copy(this.clavOff[si]).applyQuaternion(Q[CHEST]).add(P[CHEST]);
      sT1.subVectors(shS, p.chest).add(P[CHEST]);
      sDir.subVectors(elS, shS);
      if (sDir.lengthSq() < 1e-10) sDir.copy(sCU).negate();
      sDir.normalize();
      const e = sDir.dot(sCU), fw = sDir.dot(sCF), across = -s * sDir.dot(sCL);
      const raise = sstep(-0.1, 0.9, e) * 0.03 * k;
      const prot = Math.min(1, sstep(0.25, 0.95, fw) * 0.6 + sstep(0.0, 0.75, across)) * 0.022 * k - sstep(-0.25, -0.85, fw) * 0.012 * k;
      sT1.addScaledVector(sCU, raise).addScaledVector(sCF, prot).addScaledVector(sCL, -s * raise * 0.3);
      sT2.subVectors(sT1, co);
      if (sT2.lengthSq() < 1e-10) sT2.copy(sCL).multiplyScalar(s);
      sT2.normalize();
      const sh = this.shoulder[si].copy(co).addScaledVector(sT2, this.clavLen[si]);
      frameYZ(Q[b0 + A_CLAV], sT2, sCF);

      sPal.copy(palS);
      if (sPal.lengthSq() < 1e-10) sPal.copy(sCL).multiplyScalar(-s);
      sPal.normalize();
      sHdir.copy(hdS);
      if (s > 0) sTh.crossVectors(sPal, sHdir); else sTh.crossVectors(sHdir, sPal);
      if (sTh.lengthSq() < 1e-10) sTh.copy(sCF);
      sTh.normalize();
      const el = this.elbow[si], wr = this.wrist[si];
      sZ.copy(sTh).negate();
      ik2(sh, wrS, d.upperArm, d.forearm, elS, sZ, 0.01 * k, el, wr);
      sU2.subVectors(el, sh).normalize();
      sF2.subVectors(wr, el).normalize();
      perp(sZ, sF2, sU2);
      perp(sTmp, sTh, sU2);
      sZ.addScaledVector(sTmp, 0.12);
      if (sZ.lengthSq() < 1e-10) perp(sZ, sCF, sU2);
      frameYZ(Q[b0 + A_UARM], sU2, sZ.normalize());
      qT.setFromUnitVectors(sU2, sF2);
      Q[b0 + A_FA0].copy(Q[b0 + A_UARM]).premultiply(qT);
      if (sHdir.lengthSq() < 1e-10) sHdir.copy(sF2);
      sHdir.normalize();
      frameYZ(Q[b0 + A_HAND], sHdir, sTh);
      sT1.set(0, 0, 1).applyQuaternion(Q[b0 + A_FA0]);
      sT2.set(0, 0, 1).applyQuaternion(Q[b0 + A_HAND]);
      perp(sT2, sT2, sF2);
      if (sT2.lengthSq() > 1e-8) {
        sT2.normalize();
        this.twist[si] = Math.atan2(sTmp.crossVectors(sT1, sT2).dot(sF2), sT1.dot(sT2));
      }
      this.fore[si].copy(sF2);
      P[b0 + A_SHMID].copy(sh); P[b0 + A_UARM].copy(sh);
      P[b0 + A_ELMID].copy(el); P[b0 + A_FA0].copy(el); P[b0 + A_FA1].copy(el); P[b0 + A_FA2].copy(el);
      P[b0 + A_HAND].copy(wr); P[b0 + A_GRIP].copy(wr); P[b0 + A_OPEN].copy(wr); P[FIST0 + si].copy(wr);
      const grip = si === 0 ? p.gripL : p.gripR;
      const fist = !grip && (si === 0 ? p.fistL : p.fistR);
      this.S[b0 + A_GRIP] = grip ? 1 : 1e-4;
      this.S[FIST0 + si] = fist ? 1 : 1e-4;
      this.S[b0 + A_OPEN] = grip || fist ? 1e-4 : 1;
    }

    // ---- legs
    for (let si = 0; si < 2; si++) {
      const s = si === 0 ? 1 : -1, b0 = LEG0[si];
      const knS = si === 0 ? p.kneeL : p.kneeR, anS = si === 0 ? p.ankleL : p.ankleR, toS = si === 0 ? p.toeL : p.toeR;
      const hip = this.hip[si].copy(P[PELVIS]).addScaledVector(sL, s * d.hipHalfWidth);
      sDir.subVectors(toS, anS);
      if (sDir.lengthSq() < 1e-10) sDir.copy(sF);
      const kn = this.knee[si], an = this.ankle[si];
      ik2(hip, anS, d.thigh, d.shin, knS, sDir.normalize(), 0.01 * k, kn, an);
      sU2.subVectors(kn, hip).normalize();
      sF2.subVectors(an, kn).normalize();
      sDir.subVectors(toS, an);
      if (sDir.lengthSq() < 1e-10) sDir.copy(sF);
      sDir.normalize();
      perp(sZ, sF2, sU2).negate();
      perp(sTmp, sDir, sU2);
      sZ.addScaledVector(sTmp, 0.15);
      if (sZ.lengthSq() < 1e-10) perp(sZ, sF, sU2);
      frameYZ(Q[b0 + L_THIGH], sU2, sZ.normalize());
      qT.setFromUnitVectors(sU2, sF2);
      Q[b0 + L_SHIN].copy(Q[b0 + L_THIGH]).premultiply(qT);
      sT1.copy(UP).multiplyScalar(0.75).addScaledVector(sF2, -0.25);
      perp(sT1, sT1, sDir);
      if (sT1.lengthSq() < 1e-8) sT1.set(0, 0, 1).applyQuaternion(Q[b0 + L_SHIN]);
      frameYZ(Q[b0 + L_FOOT], sDir, sT1.normalize());
      P[b0 + L_HIPMID].copy(hip); P[b0 + L_THIGH].copy(hip);
      P[b0 + L_KNEEMID].copy(kn); P[b0 + L_SHIN].copy(kn);
      P[b0 + L_FOOT].copy(an);
    }

    // ---- helper bones (half-way joint rotations, forearm twist, hand variants)
    const Q2 = this.Q, bi = this.bindQinv;
    const mid = (m: number, a: number, b: number) => {
      if (!bi) { Q2[m].identity(); return; }
      qA.multiplyQuaternions(Q2[a], bi[a]);
      qB.multiplyQuaternions(Q2[b], bi[b]);
      Q2[m].slerpQuaternions(qA, qB, 0.5);
    };
    for (let si = 0; si < 2; si++) {
      const a0 = ARM0[si], l0 = LEG0[si];
      mid(a0 + A_SHMID, a0 + A_CLAV, a0 + A_UARM);
      mid(a0 + A_ELMID, a0 + A_UARM, a0 + A_FA0);
      mid(l0 + L_HIPMID, PELVIS, l0 + L_THIGH);
      mid(l0 + L_KNEEMID, l0 + L_THIGH, l0 + L_SHIN);
      const rel = bi ? wrapPi(this.twist[si] - this.twistBind[si]) : 0;
      qT.setFromAxisAngle(this.fore[si], rel / 3);
      Q2[a0 + A_FA1].copy(Q2[a0 + A_FA0]).premultiply(qT);
      qT.setFromAxisAngle(this.fore[si], rel * 2 / 3);
      Q2[a0 + A_FA2].copy(Q2[a0 + A_FA0]).premultiply(qT);
      Q2[a0 + A_GRIP].copy(Q2[a0 + A_HAND]);
      Q2[a0 + A_OPEN].copy(Q2[a0 + A_HAND]); Q2[FIST0 + si].copy(Q2[a0 + A_HAND]);
    }
  }

  captureBind() {
    this.bindQinv = this.Q.map(q => q.clone().invert());
    this.twistBind[0] = this.twist[0]; this.twistBind[1] = this.twist[1];
  }
}

// ---------------------------------------------------------------------------------------------
// geometry building

class Wt {
  readonly b = new Int32Array(8); readonly w = new Float32Array(8); n = 0;
  reset() { this.n = 0; return this; }
  add(bone: number, w: number) {
    if (!(w > 1e-5)) return this;
    for (let k = 0; k < this.n; k++) if (this.b[k] === bone) { this.w[k] += w; return this; }
    if (this.n < 8) { this.b[this.n] = bone; this.w[this.n] = w; this.n++; }
    return this;
  }
  /** blends between consecutive [t, bone] anchors */
  track(t: number, an: readonly (readonly number[])[], scale = 1) {
    if (t <= an[0][0]) return this.add(an[0][1], scale);
    const last = an[an.length - 1];
    if (t >= last[0]) return this.add(last[1], scale);
    let i = 0;
    while (t > an[i + 1][0]) i++;
    const s = sstep(an[i][0], an[i + 1][0], t);
    return this.add(an[i][1], (1 - s) * scale).add(an[i + 1][1], s * scale);
  }
  write(si: number[], sw: number[]) {
    const n = this.n;
    if (n === 0) { si.push(0, 0, 0, 0); sw.push(1, 0, 0, 0); return; }
    const order = [0, 1, 2, 3, 4, 5, 6, 7].slice(0, n).sort((a, b) => this.w[b] - this.w[a]);
    const m = Math.min(4, n);
    let tot = 0;
    for (let q = 0; q < m; q++) tot += this.w[order[q]];
    for (let q = 0; q < 4; q++) {
      if (q < m) { si.push(this.b[order[q]]); sw.push(this.w[order[q]] / tot); } else { si.push(0); sw.push(0); }
    }
  }
}

class Geo {
  p: number[] = []; n: number[] = []; uv: number[] = []; c: number[] = []; si: number[] = []; sw: number[] = []; ix: number[] = [];
  get nv() { return this.p.length / 3; }
  get tris() { return this.ix.length / 3; }
  vert(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, c: THREE.Color, w: Wt) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.uv.push(u, v); this.c.push(c.r, c.g, c.b);
    w.write(this.si, this.sw);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.ix);
    g.computeBoundingSphere();
    return g;
  }
}

type PtFn = (i: number, j: number, o: THREE.Vector3) => void;
type ColFn = (i: number, j: number, p: THREE.Vector3, o: THREE.Color) => void;
type WtFn = (i: number, j: number, p: THREE.Vector3, w: Wt) => void;
interface SurfOut { P: Float32Array; N: Float32Array; R: number; C: number }

const _sp = new THREE.Vector3(), _sn = new THREE.Vector3(), _sc = new THREE.Color();
const _wt = new Wt();

/** A (rows+1) x cols grid wrapped around in j (a tube / closed loop); rings that collapse to a point are caps. */
function surf(g: Geo, rows: number, cols: number, pt: PtFn, colr: ColFn, wt: WtFn, uvRep: readonly [number, number],
  keep?: (i: number, j: number) => boolean): SurfOut {
  const R = rows + 1, C = cols;
  const P = new Float32Array(R * C * 3), N = new Float32Array(R * C * 3), cen = new Float64Array(R * 3);
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
    pt(i, j, _sp);
    const o = (i * C + j) * 3;
    P[o] = _sp.x; P[o + 1] = _sp.y; P[o + 2] = _sp.z;
    cen[i * 3] += _sp.x / C; cen[i * 3 + 1] += _sp.y / C; cen[i * 3 + 2] += _sp.z / C;
  }
  const degen = new Uint8Array(R);
  for (let i = 0; i < R; i++) {
    let m = 0;
    for (let j = 0; j < C; j++) {
      const o = (i * C + j) * 3;
      m = Math.max(m, (P[o] - cen[i * 3]) ** 2 + (P[o + 1] - cen[i * 3 + 1]) ** 2 + (P[o + 2] - cen[i * 3 + 2]) ** 2);
    }
    degen[i] = m < 1e-14 ? 1 : 0;
  }
  let vote = 0;
  for (let i = 0; i < R; i++) {
    if (degen[i]) continue;
    const ip = Math.min(i + 1, R - 1), im = Math.max(i - 1, 0);
    for (let j = 0; j < C; j++) {
      const jp = (j + 1) % C, jm = (j + C - 1) % C;
      const a = (i * C + jp) * 3, b = (i * C + jm) * 3, c = (ip * C + j) * 3, e = (im * C + j) * 3, o = (i * C + j) * 3;
      const ux = P[a] - P[b], uy = P[a + 1] - P[b + 1], uz = P[a + 2] - P[b + 2];
      const vx = P[c] - P[e], vy = P[c + 1] - P[e + 1], vz = P[c + 2] - P[e + 2];
      let nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux;
      let l = Math.hypot(nx, ny, nz);
      if (l < 1e-16) { nx = P[o] - cen[i * 3]; ny = P[o + 1] - cen[i * 3 + 1]; nz = P[o + 2] - cen[i * 3 + 2]; l = Math.hypot(nx, ny, nz) || 1; }
      nx /= l; ny /= l; nz /= l;
      N[o] = nx; N[o + 1] = ny; N[o + 2] = nz;
      vote += nx * (P[o] - cen[i * 3]) + ny * (P[o + 1] - cen[i * 3 + 1]) + nz * (P[o + 2] - cen[i * 3 + 2]);
    }
  }
  if (vote < 0) for (let i = 0; i < R; i++) if (!degen[i]) for (let j = 0; j < C * 3; j++) N[i * C * 3 + j] *= -1;
  for (let i = 0; i < R; i++) {
    if (!degen[i]) continue;
    const nb = i === 0 ? 1 : i - 1;
    let nx = cen[i * 3] - cen[nb * 3], ny = cen[i * 3 + 1] - cen[nb * 3 + 1], nz = cen[i * 3 + 2] - cen[nb * 3 + 2];
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (let j = 0; j < C; j++) { const o = (i * C + j) * 3; N[o] = nx; N[o + 1] = ny; N[o + 2] = nz; }
  }
  const base = g.nv;
  for (let i = 0; i < R; i++) for (let j = 0; j <= C; j++) {
    const jj = j === C ? 0 : j, o = (i * C + jj) * 3;
    _sp.set(P[o], P[o + 1], P[o + 2]); _sn.set(N[o], N[o + 1], N[o + 2]);
    colr(i, jj, _sp, _sc);
    _wt.reset();
    wt(i, jj, _sp, _wt);
    g.vert(_sp, _sn, j / C * uvRep[0], i / rows * uvRep[1], _sc, _wt);
  }
  let wv = 0;
  for (let i = 0; i < rows; i++) {
    if (degen[i] || degen[i + 1]) continue;
    for (let j = 0; j < C; j++) {
      const a = (i * C + j) * 3, b = (i * C + (j + 1) % C) * 3, c = ((i + 1) * C + (j + 1) % C) * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      wv += (uy * vz - uz * vy) * N[a] + (uz * vx - ux * vz) * N[a + 1] + (ux * vy - uy * vx) * N[a + 2];
    }
  }
  const flip = wv < 0;
  for (let i = 0; i < rows; i++) for (let j = 0; j < C; j++) {
    if (keep && !keep(i, j)) continue;
    const a = base + i * (C + 1) + j, b = a + 1, c = a + C + 2, d = a + C + 1;
    if (!degen[i]) { if (flip) g.ix.push(a, c, b); else g.ix.push(a, b, c); }
    if (!degen[i + 1]) { if (flip) g.ix.push(a, d, c); else g.ix.push(a, c, d); }
  }
  return { P, N, R, C };
}

/** tube along a polyline with per-node radius (parallel-transport frames). Last node radius 0 = rounded tip. */
function tube(g: Geo, nodes: THREE.Vector3[], radii: number[], cols: number, ref: THREE.Vector3, flat: [number, number],
  colr: ColFn, wt: WtFn) {
  const n = nodes.length;
  const T: THREE.Vector3[] = [], Nn: THREE.Vector3[] = [], Bn: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const t = new THREE.Vector3().subVectors(nodes[Math.min(n - 1, i + 1)], nodes[Math.max(0, i - 1)]).normalize();
    T.push(t);
    const nn = i === 0 ? perp(new THREE.Vector3(), ref, t) : perp(new THREE.Vector3(), Nn[i - 1], t);
    if (nn.lengthSq() < 1e-10) perp(nn, new THREE.Vector3(1, 0, 0), t);
    nn.normalize();
    Nn.push(nn);
    Bn.push(new THREE.Vector3().crossVectors(t, nn));
  }
  surf(g, n - 1, cols, (i, j, o) => {
    const a = j / cols * Math.PI * 2, r = radii[i];
    o.copy(nodes[i]).addScaledVector(Nn[i], Math.cos(a) * r * flat[1]).addScaledVector(Bn[i], Math.sin(a) * r * flat[0]);
  }, colr, wt, [1, 1]);
}

// ---------------------------------------------------------------------------------------------
// anatomy tables (metres for a 1.78 m athlete, build 0.5; scaled at build time)

// torso body surface: [h above hip joints, halfWidth, front, back, centre z]
const TORSO: readonly (readonly number[])[] = [
  [-0.115, 0.150, 0.078, 0.096, -0.012],
  [-0.07, 0.168, 0.088, 0.118, -0.014],
  [-0.03, 0.172, 0.094, 0.121, -0.012],
  [0.0, 0.170, 0.096, 0.116, -0.010],
  [0.06, 0.163, 0.098, 0.106, -0.006],
  [0.12, 0.154, 0.100, 0.097, 0.0],
  [0.17, 0.149, 0.102, 0.093, 0.003],
  [0.24, 0.151, 0.106, 0.093, 0.006],
  [0.31, 0.159, 0.114, 0.098, 0.008],
  [0.37, 0.168, 0.121, 0.104, 0.010],
  [0.42, 0.176, 0.118, 0.108, 0.008],
  [0.455, 0.182, 0.108, 0.106, 0.004],
  [0.49, 0.19, 0.095, 0.100, 0.0],
];
// arm skin: [t from shoulder joint, front(thumb/biceps), lateral(out), back, medial]
const ARM: readonly (readonly number[])[] = [
  [0.06, 0.052, 0.058, 0.054, 0.044],
  [0.10, 0.050, 0.053, 0.052, 0.042],
  [0.15, 0.048, 0.047, 0.050, 0.040],
  [0.20, 0.048, 0.042, 0.046, 0.039],
  [0.25, 0.042, 0.039, 0.042, 0.037],
  [0.29, 0.036, 0.037, 0.038, 0.036],
  [0.33, 0.034, 0.038, 0.039, 0.039],
  [0.365, 0.038, 0.043, 0.036, 0.040],
  [0.40, 0.039, 0.044, 0.034, 0.039],
  [0.45, 0.034, 0.038, 0.030, 0.034],
  [0.50, 0.029, 0.031, 0.027, 0.029],
  [0.55, 0.027, 0.024, 0.026, 0.023],
  [0.591, 0.027, 0.019, 0.026, 0.020],
  [0.61, 0.026, 0.018, 0.025, 0.019],
];
// leg skin: [t from hip joint, front, lateral, back, medial]
const LEG: readonly (readonly number[])[] = [
  [0.38, 0.060, 0.064, 0.062, 0.062],
  [0.436, 0.053, 0.056, 0.053, 0.056],
  [0.47, 0.047, 0.051, 0.055, 0.054],
  [0.53, 0.044, 0.051, 0.062, 0.056],
  [0.58, 0.041, 0.047, 0.061, 0.052],
  [0.64, 0.038, 0.042, 0.051, 0.044],
  [0.71, 0.034, 0.036, 0.041, 0.036],
  [0.78, 0.030, 0.030, 0.033, 0.030],
  [0.84, 0.028, 0.027, 0.030, 0.028],
  [0.874, 0.030, 0.032, 0.031, 0.033],
  [0.92, 0.033, 0.034, 0.036, 0.034],
];
// shorts leg radius: [t, r]
const SHORTS_LEG: readonly (readonly number[])[] = [
  [-0.04, 0.088], [0.0, 0.096], [0.06, 0.099], [0.12, 0.096], [0.2, 0.089], [0.28, 0.082],
  [0.36, 0.076], [0.436, 0.073], [0.49, 0.072], [0.53, 0.072],
];
// shoe: [z from ankle, half width, top height]
const SHOE: readonly (readonly number[])[] = [
  [-0.088, 0.0, 0.040],
  [-0.084, 0.022, 0.060],
  [-0.068, 0.034, 0.072],
  [-0.04, 0.037, 0.074],
  [-0.01, 0.038, 0.073],
  [0.025, 0.041, 0.078],
  [0.06, 0.045, 0.070],
  [0.10, 0.049, 0.058],
  [0.135, 0.051, 0.050],
  [0.165, 0.048, 0.044],
  [0.19, 0.040, 0.038],
  [0.205, 0.028, 0.032],
  [0.214, 0.0, 0.026],
];
// head hairline height by |angle around the vertical| (0 = front)
const HAIRLINE: readonly (readonly number[])[] = [
  [0, 0.060], [0.3, 0.063], [0.55, 0.069], [0.8, 0.058], [1.0, 0.044], [1.2, 0.022], [1.4, 0.002],
  [1.55, 0.012], [1.75, 0.026], [1.95, 0.022], [2.2, -0.016], [2.6, -0.064], [Math.PI, -0.075],
];
const BEARD_TOP: readonly (readonly number[])[] = [
  [0, -0.049], [0.2, -0.049], [0.4, -0.058], [0.62, -0.046], [0.9, -0.033], [1.2, -0.018], [1.42, -0.006],
  [1.6, -0.03], [1.9, -0.09], [Math.PI, -0.2],
];
// head sculpt bumps: cx, cy, cz, sx, sy, sz, amp, mirror
const HEAD_BUMPS: readonly (readonly number[])[] = [
  [0.030, 0.026, 0.085, 0.028, 0.008, 0.02, 0.0045, 1],    // brow ridge
  [0.032, 0.004, 0.080, 0.018, 0.009, 0.03, -0.0105, 1],   // eye socket
  [0.032, 0.0112, 0.086, 0.017, 0.0048, 0.02, 0.0068, 1],  // upper lid
  [0.032, -0.0058, 0.084, 0.016, 0.0034, 0.02, 0.0042, 1], // lower lid
  [0.050, -0.020, 0.060, 0.018, 0.012, 0.025, 0.0065, 1],  // cheekbone
  [0.045, -0.055, 0.060, 0.016, 0.016, 0.03, -0.0035, 1],  // cheek hollow
  [0.056, -0.083, -0.005, 0.016, 0.018, 0.03, 0.0085, 1],  // jaw angle
  [0.038, -0.100, 0.045, 0.020, 0.010, 0.03, 0.0035, 1],   // mandible
  [0.000, -0.099, 0.082, 0.018, 0.012, 0.025, 0.0125, 0],  // chin
  [0.000, -0.090, 0.070, 0.030, 0.022, 0.03, 0.0090, 0],   // lower face fill
  [0.000, -0.083, 0.088, 0.014, 0.0045, 0.02, -0.0018, 0], // mentolabial sulcus
  [0.000, -0.058, 0.095, 0.020, 0.0045, 0.02, 0.0038, 0],  // upper lip
  [0.000, -0.0715, 0.093, 0.018, 0.005, 0.02, 0.0042, 0],  // lower lip
  [0.000, -0.0648, 0.096, 0.021, 0.0022, 0.02, -0.0016, 0],// mouth line
  [0.025, -0.0645, 0.082, 0.004, 0.004, 0.02, -0.0018, 1], // mouth corners
  [0.070, 0.035, 0.035, 0.012, 0.020, 0.02, -0.0035, 1],   // temple
  [0.000, 0.000, -0.110, 0.040, 0.040, 0.03, 0.0035, 0],   // occiput
  [0.030, -0.045, 0.082, 0.006, 0.016, 0.02, -0.0012, 1],  // nasolabial fold
];
// nose profile [y, protrusion, half width]
const NOSE: readonly (readonly number[])[] = [
  [0.024, 0.0, 0.010], [0.012, 0.0022, 0.0078], [-0.004, 0.0072, 0.0066], [-0.024, 0.0138, 0.0078],
  [-0.035, 0.0178, 0.0092], [-0.042, 0.0135, 0.0118], [-0.048, 0.003, 0.011], [-0.053, 0.0, 0.010],
];

// ---------------------------------------------------------------------------------------------
// procedural textures (browser only; Node/tests fall back to vertex colours)

const texCache = new Map<string, THREE.Texture>();
function canvasTex(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, srgb: boolean): THREE.Texture | null {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const hit = texCache.get(key);
  if (hit) return hit;
  try {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    draw(ctx, w, h);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    texCache.set(key, t);
    return t;
  } catch { return null; }
}
function noiseFill(c: CanvasRenderingContext2D, w: number, h: number, seed: number, lo: number, hi: number, blobs: number) {
  const r = mulberry(seed);
  const img = c.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const v = lo + (hi - lo) * r();
    img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  for (let i = 0; i < blobs; i++) {
    const x = r() * w, y = r() * h, rad = 2 + r() * 10, a = 0.04 + r() * 0.06;
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
      const dark = r() < 0.5;
      g.addColorStop(0, dark ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
    }
  }
}
const skinTex = () => canvasTex('skin', 128, 128, (c, w, h) => noiseFill(c, w, h, 7, 236, 255, 70), true);
const clothBump = () => canvasTex('cloth', 128, 128, (c, w, h) => {
  const img = c.createImageData(w, h), r = mulberry(11);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const weave = ((x >> 1) + (y >> 1)) & 1 ? 150 : 105;
    const v = weave + (r() - 0.5) * 50;
    const i = (y * w + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  c.putImageData(img, 0, 0);
}, false);
const hairTex = () => canvasTex('hair', 256, 256, (c, w, h) => {
  c.fillStyle = 'rgb(190,190,190)';
  c.fillRect(0, 0, w, h);
  const r = mulberry(23);
  for (let i = 0; i < 2600; i++) {
    const x = r() * w, y = r() * h, len = 10 + r() * 40, v = 120 + r() * 135;
    c.strokeStyle = `rgba(${v},${v},${v},${0.35 + r() * 0.4})`;
    c.lineWidth = 0.6 + r() * 0.9;
    c.beginPath();
    for (const ox of [-w, 0, w]) {
      c.moveTo(x + ox, y);
      c.quadraticCurveTo(x + ox + (r() - 0.5) * 3, y + len / 2, x + ox + (r() - 0.5) * 2, y + len);
      c.moveTo(x + ox, y - h);
      c.lineTo(x + ox + (r() - 0.5) * 2, y - h + len);
    }
    c.stroke();
  }
}, true);

// ---------------------------------------------------------------------------------------------

const IRIS = ['#3b2414', '#2a1a10', '#4a2e18', '#5b4426', '#3f4a37', '#40556a'];

let _steps: THREE.DataTexture | null = null;
/** three flat tones, as in a drawn cel */
export function toonSteps(): THREE.DataTexture {
  if (!_steps) { _steps = new THREE.DataTexture(new Uint8Array([120, 120, 120, 255, 200, 200, 200, 255, 255, 255, 255, 255, 255, 255, 255, 255]), 4, 1, THREE.RGBAFormat); _steps.minFilter = _steps.magFilter = THREE.NearestFilter; _steps.needsUpdate = true; }
  return _steps;
}
/** the ink line: the same shape, a little fatter, only its inside drawn */
export function inkMaterial(width: number, color = '#0b0714'): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, fog: false });
  m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += normalize(normal) * ${width.toFixed(4)};`); };
  m.customProgramCacheKey = () => 'ink' + width; return m;
}

export class HumanModel {
  readonly group: THREE.Group;      // add to scene; do not move it - setPose uses world positions
  readonly dims: HumanDims;
  readonly skeleton: THREE.Skeleton;
  readonly bones: THREE.Bone[];
  readonly meshes: THREE.SkinnedMesh[] = [];
  /** triangles across all meshes (including the hidden hand variants) */
  readonly triangles: number;
  readonly buildMs: number;
  private readonly solver: Solver;
  private readonly looks: Required<HumanLooks>;
  private readonly k: number;
  private readonly mats: THREE.Material[] = [];
  private readonly faces: THREE.SkinnedMesh[] = [];
  private headBind = new THREE.Matrix4();
  private eyeVerts: [number, number] = [0, 0];

  /** Expression: `fierce` 0..1 draws the brows down and presses the lips, `blink` 0..1 closes the eyes. */
  face(fierce: number, blink: number): void {
    for (const m of this.faces) if (m.morphTargetInfluences) { m.morphTargetInfluences[0] = fierce; m.morphTargetInfluences[1] = blink; }
  }

  /** Morph targets for the expression, computed from where each vertex sits on the head. */
  private faceMorphs(geo: THREE.BufferGeometry, skin: boolean) {
    const pos = geo.getAttribute('position'), n = pos.count, fierce = new Float32Array(n * 3), blink = new Float32Array(n * 3);
    const inv = this.headBind.clone().invert(), p = new THREE.Vector3(), d = new THREE.Vector3(), o = new THREE.Vector3(0, 0, 0).applyMatrix4(this.headBind);
    const g = (x: number, w: number) => Math.exp(-((x / w) ** 2));
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(inv);
      const put = (out: Float32Array, x: number, y: number, z: number) => { d.set(x, y, z).applyMatrix4(this.headBind).sub(o); out[i * 3] = d.x; out[i * 3 + 1] = d.y; out[i * 3 + 2] = d.z; };
      if (skin && i >= this.eyeVerts[0] && i < this.eyeVerts[1]) { put(blink, 0, 0, -0.0065); put(fierce, 0, 0, -0.0007); continue; }
      if (p.z < 0.035 || Math.abs(p.x) > 0.075 || p.y > 0.06 || p.y < -0.1) continue;
      const ax = Math.abs(p.x), sx = Math.sign(p.x), front = clamp((p.z - 0.035) / 0.02, 0, 1);
      // brows: inner ends down and together, outer ends up a little; cheeks tighten under the eyes
      const inner = g(ax - 0.014, 0.014) * g(p.y - 0.024, 0.013), outer = g(ax - 0.05, 0.014) * g(p.y - 0.026, 0.012), cheek = g(ax - 0.033, 0.02) * g(p.y + 0.014, 0.01);
      // mouth: lips pressed, corners firm
      const lips = g(p.x, 0.026) * g(p.y + 0.066, 0.013), corner = g(ax - 0.026, 0.009) * g(p.y + 0.066, 0.01);
      put(fierce, front * (-sx * 0.0035 * inner), front * (-0.0075 * inner + 0.0025 * outer + 0.0025 * cheek - (p.y + 0.066) * 0.4 * lips - 0.003 * corner), front * (0.0022 * inner + 0.001 * cheek - 0.0012 * lips));
    }
    geo.morphAttributes.position = [new THREE.BufferAttribute(fierce, 3), new THREE.BufferAttribute(blink, 3)];
    geo.morphTargetsRelative = true;
  }

  constructor(looks: HumanLooks, castShadow = true) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.looks = {
      beard: 0, build: 0.5, seed: 1, ...looks,
      height: clamp(looks.height || 1.78, 1.5, 2.1),
    } as Required<HumanLooks>;
    this.looks.build = clamp(this.looks.build ?? 0.5, 0, 1);
    this.dims = humanDims(this.looks.height, this.looks.build);
    this.k = this.dims.height / 1.78;
    this.solver = new Solver(this.dims);
    this.solver.solve(this.bindPose());
    this.solver.captureBind();
    const S = this.solver;

    this.group = new THREE.Group();
    this.group.name = 'human';
    this.bones = [];
    const inv: THREE.Matrix4[] = [];
    for (let i = 0; i < NB; i++) {
      const b = new THREE.Bone();
      b.name = BONE_NAMES[i];
      b.position.copy(S.P[i]); b.quaternion.copy(S.Q[i]);
      this.bones.push(b);
      this.group.add(b);
      inv.push(new THREE.Matrix4().compose(S.P[i], S.Q[i], new THREE.Vector3(1, 1, 1)).invert());
    }
    this.skeleton = new THREE.Skeleton(this.bones, inv);

    const gSkin = new Geo(), gHair = new Geo(), gCloth = new Geo(), gShoe = new Geo();
    this.buildTorso(gCloth);
    this.buildArms(gSkin, gCloth);
    this.buildLegs(gSkin, gCloth, gShoe);
    this.buildHead(gSkin, gHair);
    this.buildHands(gSkin);

    const L = this.looks;
    const skinMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, vertexColors: true, roughness: 0.56, metalness: 0,
      sheen: 0.35, sheenRoughness: 0.55, sheenColor: new THREE.Color(L.skin).lerp(new THREE.Color('#ff7a5c'), 0.35),
      emissive: new THREE.Color(L.skin).multiplyScalar(0.09),   // cheap subsurface / bounce lift
      specularIntensity: 0.55,
    });
    const st = skinTex();
    if (st) skinMat.map = st;
    const clothMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, vertexColors: true, roughness: 0.78, metalness: 0, side: THREE.DoubleSide,
      sheen: 0.6, sheenRoughness: 0.75, sheenColor: new THREE.Color('#ffffff'), specularIntensity: 0.35,
    });
    const cb = clothBump();
    if (cb) { clothMat.bumpMap = cb; clothMat.bumpScale = 0.6; }
    const hairMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.62, metalness: 0 });
    const ht = hairTex();
    if (ht && L.hairStyle !== 2) { hairMat.map = ht; hairMat.bumpMap = ht; hairMat.bumpScale = 1.2; }
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0 });
    this.mats.push(skinMat, clothMat, hairMat, shoeMat);
    const lines = L.toon ? ink('#1b1020', 1.7, 0.006) : null; if (lines) this.mats.push(lines);
    const flat = (cloth: number) => { const m = cel('#ffffff', { shade: '#a39ccf', vertexColors: true, cloth, rim: 0.55 }); this.mats.push(m); return m; };

    let tris = 0;
    const add = (g: Geo, m: THREE.Material, name: string) => {
      if (!g.nv) return;
      const geo = g.build(), face = name === 'skin' || name === 'hair';
      if (face) this.faceMorphs(geo, name === 'skin');
      tris += g.tris;
      const mesh = new THREE.SkinnedMesh(geo, m);
      mesh.name = name;
      mesh.bind(this.skeleton, new THREE.Matrix4());
      mesh.frustumCulled = false;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = castShadow;
      this.meshes.push(mesh); if (face) this.faces.push(mesh);
      if (lines) { geo.setAttribute('aInk', new THREE.BufferAttribute(new Float32Array(g.nv).fill(1), 1)); const o = new THREE.SkinnedMesh(geo, lines); o.bind(this.skeleton, new THREE.Matrix4()); o.frustumCulled = false; if (mesh.morphTargetInfluences) o.morphTargetInfluences = mesh.morphTargetInfluences; this.group.add(o); }
      this.group.add(mesh);
    };
    if (L.toon) { add(gCloth, flat(0.22), 'clothes'); add(gShoe, flat(0.1), 'shoes'); } else {   // skin, head and hair: src/beat/hero.ts
    add(gSkin, skinMat, 'skin');
    add(gCloth, clothMat, 'clothes');
    add(gHair, hairMat, 'hair');
    add(gShoe, shoeMat, 'shoes'); }
    this.triangles = tris;

    this.setPose(this.standingPose(new THREE.Vector3(), new THREE.Vector3(0, 0, 1)));
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.buildMs = t1 - t0;
  }

  // -------------------------------------------------------------------------------------------
  // posing

  /** head centre and direction in the world (after setPose) */
  headAt(pos: THREE.Vector3, rot: THREE.Quaternion) { pos.copy(this.solver.P[HEAD]); rot.copy(this.solver.Q[HEAD]); }

  /** First-person view: the own head is not drawn (it would sit in front of the eyes). */
  headSize(k: number) { this.solver.S[HEAD] = k; }
  hideHead(on: boolean) { this.solver.S[HEAD] = on ? 1e-4 : 1; }

  /** Orient every bone so the mesh matches the given joints (no allocation). */
  setPose(p: HumanPose): void {
    const S = this.solver;
    S.solve(p);
    for (let i = 0; i < NB; i++) {
      const b = this.bones[i];
      b.position.copy(S.P[i]);
      b.quaternion.copy(S.Q[i]);
      b.scale.setScalar(S.S[i]);
    }
  }

  /** A neutral standing pose built from dims at the given ground position and facing. */
  standingPose(root: THREE.Vector3, fwd: THREE.Vector3): HumanPose {
    const d = this.dims, k = this.k, p = createHumanPose();
    const F = new THREE.Vector3(fwd.x, 0, fwd.z);
    if (F.lengthSq() < 1e-10) F.set(0, 0, 1);
    F.normalize();
    const Lf = new THREE.Vector3().crossVectors(UP, F).normalize();
    p.pelvis.copy(root).addScaledVector(UP, d.pelvisY - 0.008 * k);
    p.chest.copy(p.pelvis).addScaledVector(UP, d.spine);
    p.head.copy(p.chest).addScaledVector(UP, d.neck * Math.cos(0.1)).addScaledVector(F, d.neck * Math.sin(0.1));
    p.pelvisFwd.copy(F); p.chestFwd.copy(F); p.headFwd.copy(F);
    for (const s of [1, -1]) {
      const L = s > 0;
      const hip = L ? p.hipL : p.hipR, knee = L ? p.kneeL : p.kneeR, ankle = L ? p.ankleL : p.ankleR, toe = L ? p.toeL : p.toeR;
      hip.copy(p.pelvis).addScaledVector(Lf, s * d.hipHalfWidth);
      ankle.copy(root).addScaledVector(Lf, s * (d.hipHalfWidth + 0.03 * k)).addScaledVector(UP, d.ankleY);
      knee.copy(hip).lerp(ankle, 0.5).addScaledVector(F, 0.03 * k);
      const toeDir = F.clone().addScaledVector(Lf, s * 0.12).normalize();
      toe.copy(ankle).addScaledVector(toeDir, TOE_FWD * d.footLen).setY(root.y + TOE_Y * d.height);
      const sh = L ? p.shoulderL : p.shoulderR, el = L ? p.elbowL : p.elbowR, wr = L ? p.wristL : p.wristR;
      sh.copy(p.chest).addScaledVector(Lf, s * d.shoulderHalfWidth).addScaledVector(UP, -d.shoulderDrop);
      const ua = new THREE.Vector3().copy(UP).negate().addScaledVector(Lf, s * 0.16).addScaledVector(F, -0.04).normalize();
      el.copy(sh).addScaledVector(ua, d.upperArm);
      const fa = new THREE.Vector3().copy(UP).negate().addScaledVector(F, 0.3).addScaledVector(Lf, s * 0.04).normalize();
      wr.copy(el).addScaledVector(fa, d.forearm);
      (L ? p.handDirL : p.handDirR).copy(fa);
      (L ? p.palmL : p.palmR).copy(Lf).multiplyScalar(-s).addScaledVector(F, -0.15).normalize();
    }
    p.gripR = true; p.gripL = false;
    return p;
  }

  /**
   * World transform of the racket handle held by a gripping hand (valid after setPose).
   * outPos = handle centre (inside the fist); outQuat: local +Y = handle -> blade axis,
   * local +Z = forehand rubber normal (same side as the palm), local +X = Y x Z.
   */
  getGripTransform(side: 'L' | 'R', outPos: THREE.Vector3, outQuat: THREE.Quaternion): void {
    const si = side === 'L' ? 0 : 1, s = si === 0 ? 1 : -1, h = ARM0[si] + A_HAND, S = this.solver, k = this.k;
    const q = S.Q[h];
    sT1.set(0, 1, 0).applyQuaternion(q);               // handDir
    sT2.set(0, 0, 1).applyQuaternion(q);               // thumb
    sT3.set(s, 0, 0).applyQuaternion(q);               // palm normal
    outPos.copy(S.P[h]).addScaledVector(sT1, this.dims.handToGrip).addScaledVector(sT3, 0.022 * k);
    sA.copy(sT1).multiplyScalar(Math.cos(GRIP_ANGLE)).addScaledVector(sT2, Math.sin(GRIP_ANGLE)).normalize();
    frameYZ(outQuat, sA, sT3);
  }

  dispose(): void {
    this.group.parent?.remove(this.group);
    for (const m of this.meshes) m.geometry.dispose();
    for (const m of this.mats) m.dispose();   // procedural textures are shared between models and kept
    this.skeleton.dispose();
  }

  private bindPose(): HumanPose {
    const d = this.dims, k = this.k, p = createHumanPose();
    p.pelvis.set(0, d.pelvisY, 0);
    p.hipL.set(d.hipHalfWidth, d.pelvisY, 0); p.hipR.set(-d.hipHalfWidth, d.pelvisY, 0);
    p.chest.set(0, d.pelvisY + d.spine, 0);
    p.head.set(0, p.chest.y + d.neck * Math.cos(0.1), d.neck * Math.sin(0.1));
    p.pelvisFwd.set(0, 0, 1); p.chestFwd.set(0, 0, 1); p.headFwd.set(0, 0, 1);
    const ca = Math.cos(BIND_ARM_ANGLE), sa = Math.sin(BIND_ARM_ANGLE);
    for (const s of [1, -1]) {
      const L = s > 0;
      const sh = L ? p.shoulderL : p.shoulderR, el = L ? p.elbowL : p.elbowR, wr = L ? p.wristL : p.wristR;
      sh.set(s * d.shoulderHalfWidth, p.chest.y - d.shoulderDrop, 0);
      const a = new THREE.Vector3(s * sa, -ca, 0);
      el.copy(sh).addScaledVector(a, d.upperArm);
      wr.copy(el).addScaledVector(a, d.forearm);
      (L ? p.palmL : p.palmR).set(-s * ca, -sa, 0);
      (L ? p.handDirL : p.handDirR).copy(a);
      const hip = L ? p.hipL : p.hipR, knee = L ? p.kneeL : p.kneeR, ankle = L ? p.ankleL : p.ankleR, toe = L ? p.toeL : p.toeR;
      ankle.set(s * (d.hipHalfWidth + 0.025 * k), d.ankleY, 0);
      knee.copy(hip).lerp(ankle, d.thigh / (d.thigh + d.shin));
      toe.set(ankle.x, TOE_Y * d.height, TOE_FWD * d.footLen);
    }
    p.gripL = false; p.gripR = false;
    return p;
  }

  // -------------------------------------------------------------------------------------------
  // geometry

  /** vertical weight track for torso/shorts (h = height above the bind hip joints) */
  private torsoTrack(h: number, w: Wt, scale: number) {
    const S = this.dims.spine;
    w.track(h, [[0.08 * S, PELVIS], [0.3 * S, SPINE1], [0.55 * S, SPINE2], [0.8 * S, CHEST]], scale);
  }
  private armTrack(t: number, si: number, w: Wt) {
    const b = ARM0[si], k = this.k, d = this.dims, Lu = d.upperArm, Lf = d.forearm;
    w.track(t, [[-0.04 * k, b + A_CLAV], [0, b + A_SHMID], [0.085 * k, b + A_UARM], [Lu - 0.05 * k, b + A_UARM], [Lu, b + A_ELMID],
      [Lu + 0.05 * k, b + A_FA0], [Lu + 0.42 * Lf, b + A_FA1], [Lu + 0.78 * Lf, b + A_FA2], [Lu + Lf + 0.012 * k, b + A_HAND]]);
  }
  private legTrack(t: number, si: number, w: Wt) {
    const b = LEG0[si], k = this.k, d = this.dims, Lt = d.thigh, Ls = d.shin;
    w.track(t, [[-0.035 * k, b + L_HIPMID], [0.11 * k, b + L_THIGH], [Lt - 0.055 * k, b + L_THIGH], [Lt, b + L_KNEEMID],
      [Lt + 0.055 * k, b + L_SHIN], [Lt + Ls - 0.035 * k, b + L_SHIN], [Lt + Ls + 0.012 * k, b + L_FOOT]]);
  }

  /** torso cross-section point on the body surface + outward offset (bind world). */
  private torsoPoint(h: number, phi: number, off: number, bumps: number, o: THREE.Vector3) {
    const k = this.k, b = this.looks.build, tw = k * (0.95 + 0.1 * b);
    const r = tab(TORSO, h / k, _tabOut);
    const waist = 1 + (b - 0.5) * 0.16 * Math.exp(-((((h / k) - 0.17) / 0.12) ** 2));
    const W = r[0] * tw * waist, F = r[1] * tw * waist, B = r[2] * tw, zc = r[3] * k;
    const sp = Math.sin(phi), cp = Math.cos(phi), n = 2.35;
    const ex = Math.pow(Math.abs(sp), 2 / n), ez = Math.pow(Math.abs(cp), 2 / n);
    let x = W * Math.sign(sp) * ex, z = (cp >= 0 ? F : B) * Math.sign(cp) * ez;
    // muscle hints (softened by the fabric)
    const hk = h / k;
    let d = 0;
    if (bumps > 0) {
      const pec = Math.exp(-(((hk - 0.385) / 0.045) ** 2)) * (cp > 0 ? 1 : 0) * Math.exp(-(((Math.abs(phi) - 0.5) / 0.38) ** 2));
      const blade = Math.exp(-(((hk - 0.40) / 0.05) ** 2)) * Math.exp(-(((Math.abs(phi) - (Math.PI - 0.55)) / 0.35) ** 2));
      const spineG = sstep(0.06, 0.12, hk) * sstep(0.44, 0.38, hk) * Math.exp(-(((Math.abs(phi) - Math.PI) / 0.14) ** 2));
      d = (0.010 * pec * (0.85 + 0.3 * b) + 0.006 * blade - 0.004 * spineG) * k * bumps;
    }
    const l = Math.hypot(x, z) || 1;
    const add = d + off;
    x += x / l * add; z += z / l * add;
    o.set(x, this.dims.pelvisY + h, zc + z);
  }

  private buildTorso(g: Geo) {
    const d = this.dims, k = this.k, L = this.looks;
    const shirt = new THREE.Color(L.shirt), trim = new THREE.Color(L.trim), shorts = new THREE.Color(L.shorts);
    const S = d.spine, hSh = S - d.shoulderDrop, chestY = d.pelvisY + S;
    const shirtOff = (h: number) => (0.024 - 0.012 * sstep(0.04, 0.2, h / k) - 0.004 * sstep(0.3, 0.42, h / k)) * k;
    // neck base cross-section (where the collar sits)
    const nk = { rl: 0.066 * k, rf: 0.056 * k, rb: 0.068 * k };
    const neckY = (phi: number) => chestY + k * (-0.016 + 0.048 * (1 - Math.cos(phi)) / 2);
    type Ring = { kind: 0 | 1 | 2; a: number; off: number };
    const hem = 0.02 * k;
    const rings: Ring[] = [
      { kind: 0, a: hem + 0.016 * k, off: shirtOff(hem) - 0.0045 * k },
      { kind: 0, a: hem - 0.0015 * k, off: shirtOff(hem) - 0.002 * k },
      { kind: 0, a: hem + 0.004 * k, off: shirtOff(hem) },
    ];
    for (const h of [0.035, 0.07, 0.11, 0.15, 0.19, 0.235, 0.28, 0.32, 0.355, 0.39, 0.42, 0.445, 0.465]) rings.push({ kind: 0, a: h * k, off: shirtOff(h * k) });
    rings.push({ kind: 0, a: hSh, off: shirtOff(hSh) });
    for (const s of [0.12, 0.25, 0.38, 0.5, 0.62, 0.74, 0.86, 1.0]) rings.push({ kind: 1, a: s, off: 0 });
    for (let c = 0; c < 5; c++) rings.push({ kind: 2, a: c, off: 0 });
    const cols = 40;
    const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
    const neckRing = (phi: number, grow: number, o: THREE.Vector3) => {
      const sp = Math.sin(phi), cp = Math.cos(phi);
      o.set((nk.rl + grow) * sp, neckY(phi), (cp >= 0 ? nk.rf + grow : nk.rb + grow) * cp);
    };
    const collar = [[0, 0.009], [0.011, 0.0085], [0.017, 0.0068], [0.0155, 0.0048], [0.002, 0.0038]];
    const ringPhi = (j: number) => j / cols * Math.PI * 2;
    surf(g, rings.length - 1, cols, (i, j, o) => {
      const r = rings[i], phi = ringPhi(j);
      if (r.kind === 0) this.torsoPoint(r.a, phi, r.off, 0.6, o);
      else if (r.kind === 1) {
        this.torsoPoint(hSh, phi, shirtOff(hSh), 0.6, tmpA);
        neckRing(phi, 0.009 * k, tmpB);
        const s = r.a, bUp = 1 - Math.pow(1 - s, 2.2), aIn = Math.pow(s, 1.6);
        o.set(lerp(tmpA.x, tmpB.x, aIn), lerp(tmpA.y, tmpB.y, bUp), lerp(tmpA.z, tmpB.z, aIn));
      } else {
        const c = collar[r.a];
        neckRing(phi, c[1] * k, o);
        o.y += c[0] * k;
      }
    }, (i, j, p, c) => {
      const r = rings[i];
      if (r.kind === 2) { c.copy(trim); return; }
      c.copy(shirt);
      // contrasting side panels
      const phi = ringPhi(j), side = Math.exp(-(((Math.abs(Math.sin(phi)) - 1) / 0.035) ** 2));
      const hk = (p.y - d.pelvisY) / k;
      if (r.kind === 0) c.lerp(trim, 0.85 * side * sstep(0.06, 0.12, hk) * sstep(0.47, 0.40, hk));
    }, (i, j, p, w) => this.torsoWeights(p, w), [6, 6]);

    // shorts: pelvis part
    const sOff = (h: number) => (0.008 + 0.009 * sstep(0.1, -0.02, h / k)) * k;
    const top = 0.145 * k;
    type SR = { h: number; off: number; sc: number };
    const sr: SR[] = [
      { h: top - 0.018 * k, off: sOff(top) - 0.004 * k, sc: 1 },
      { h: top + 0.002 * k, off: sOff(top) - 0.0015 * k, sc: 1 },
      { h: top - 0.004 * k, off: sOff(top), sc: 1 },
    ];
    for (const h of [0.12, 0.09, 0.06, 0.03, 0.0, -0.03, -0.06]) sr.push({ h: h * k, off: sOff(h * k), sc: 1 });
    sr.push({ h: -0.085 * k, off: sOff(-0.085 * k), sc: 0.95 }, { h: -0.1 * k, off: sOff(-0.1 * k), sc: 0.84 },
      { h: -0.11 * k, off: sOff(-0.1 * k), sc: 0.6 }, { h: -0.116 * k, off: 0, sc: 0 });
    const sideStripe = (phi: number) => Math.exp(-(((Math.abs(Math.sin(phi)) - 1) / 0.05) ** 2));
    surf(g, sr.length - 1, cols, (i, j, o) => {
      const r = sr[i], phi = ringPhi(j);
      this.torsoPoint(Math.max(r.h, -0.1 * k), phi, r.off, 0, o);
      const zc = tab(TORSO, Math.max(r.h, -0.1 * k) / k, _tabOut)[3] * k;
      o.x *= r.sc; o.z = zc + (o.z - zc) * r.sc;
      o.y = d.pelvisY + r.h;
    }, (i, j, p, c) => { c.copy(shorts).lerp(trim, 0.8 * sideStripe(ringPhi(j)) * (i > 2 ? 1 : 0)); },
    (i, j, p, w) => {
      const h = p.y - d.pelvisY;
      const hw = sstep(0.0, -0.08 * k, h) * 0.85 * sstep(0.02 * k, 0.07 * k, Math.abs(p.x));
      if (hw > 0) w.add(LEG0[p.x > 0 ? 0 : 1] + L_HIPMID, hw);
      this.torsoTrack(h, w, 1 - hw);
    }, [6, 3]);
  }

  private torsoWeights(p: THREE.Vector3, w: Wt) {
    const d = this.dims, k = this.k, S = this.solver;
    const si = p.x >= 0 ? 0 : 1, sh = S.shoulder[si];
    const dsh = p.distanceTo(sh);
    let wsm = 0.75 * (1 - sstep(0.05 * k, 0.13 * k, dsh));
    let wcl = 0.6 * sstep(0.05 * k, 0.15 * k, Math.abs(p.x)) * sstep(sh.y - 0.06 * k, sh.y + 0.01 * k, p.y);
    const tot = wsm + wcl;
    if (tot > 0.9) { wsm *= 0.9 / tot; wcl *= 0.9 / tot; }
    if (wsm > 0) w.add(ARM0[si] + A_SHMID, wsm);
    if (wcl > 0) w.add(ARM0[si] + A_CLAV, wcl);
    this.torsoTrack(p.y - d.pelvisY, w, 1 - wsm - wcl);
  }

  private buildArms(gSkin: Geo, gCloth: Geo) {
    const d = this.dims, k = this.k, L = this.looks, S = this.solver;
    const gw = k * (0.93 + 0.14 * L.build);
    const skin = new THREE.Color(L.skin), shirt = new THREE.Color(L.shirt), trim = new THREE.Color(L.trim);
    const Lu = d.upperArm, Lf = d.forearm;
    for (let si = 0; si < 2; si++) {
      const s = si === 0 ? 1 : -1;
      const sh = S.shoulder[si].clone(), wr = S.wrist[si].clone();
      const a = wr.clone().sub(sh).normalize();
      const f = perp(new THREE.Vector3(), new THREE.Vector3(0, 0, 1), a).normalize();
      const out = new THREE.Vector3().crossVectors(f, a).multiplyScalar(s);
      const tOf = (p: THREE.Vector3) => sT1.subVectors(p, sh).dot(a);
      const ell = (t: number, phi: number, rf: number, rl: number, rb: number, rm: number, o: THREE.Vector3) => {
        const c = Math.cos(phi), sn = Math.sin(phi);
        o.copy(sh).addScaledVector(a, t).addScaledVector(f, c * (c >= 0 ? rf : rb)).addScaledVector(out, sn * (sn >= 0 ? rl : rm));
      };
      // skin: from inside the sleeve to the wrist
      const t0 = 0.09 * k, t1 = Lu + Lf + 0.004 * k, rows = 22, cols = 18;
      surf(gSkin, rows, cols, (i, j, o) => {
        const t = lerp(t0, t1, i / rows), r = tab(ARM, t / k, _tabOut);
        ell(t, j / cols * Math.PI * 2, r[0] * gw, r[1] * gw, r[2] * gw, r[3] * gw, o);
      }, (i, j, p, c) => {
        c.copy(skin);
        const n = vnoise(p.x * 40, p.y * 40, p.z * 40);
        c.multiplyScalar(0.96 + 0.08 * n);
      }, (i, j, p, w) => this.armTrack(tOf(p), si, w), [2, 8]);
      // sleeve: dome over the shoulder + tube to the hem (mid upper arm)
      const hem = 0.56 * Lu;
      type SR = { t: number; beta: number; r: number };
      const rr = (t: number) => k * (0.055 + 0.001 * sstep(-0.02, 0.05, t / k) - 0.0045 * sstep(0.04, 0.16, t / k)) * (0.94 + 0.1 * L.build);
      const sr: SR[] = [];
      for (const beta of [90, 74, 56, 36, 16]) sr.push({ t: 0, beta: beta * Math.PI / 180, r: 0 });
      for (const t of [0, 0.03, 0.07, 0.11, 0.15]) sr.push({ t: t * k, beta: 0, r: rr(t * k) });
      sr.push({ t: hem, beta: 0, r: rr(hem) }, { t: hem + 0.003 * k, beta: 0, r: rr(hem) - 0.0025 * k }, { t: hem - 0.016 * k, beta: 0, r: rr(hem) - 0.005 * k });
      const cols2 = 22;
      const dome = { up: 0.036 * k, f: 0.051 * k, b: 0.053 * k, l: 0.059 * k, m: 0.045 * k };
      surf(gCloth, sr.length - 1, cols2, (i, j, o) => {
        const r = sr[i], phi = j / cols2 * Math.PI * 2, c = Math.cos(phi), sn = Math.sin(phi);
        if (r.beta > 0) {
          const cb = Math.cos(r.beta), sb = Math.sin(r.beta);
          o.copy(sh).addScaledVector(a, -dome.up * sb)
            .addScaledVector(f, cb * c * (c >= 0 ? dome.f : dome.b)).addScaledVector(out, cb * sn * (sn >= 0 ? dome.l : dome.m));
        } else {
          const blend = sstep(0.0, 0.06 * k, r.t);
          const rf = lerp(dome.f, r.r, blend), rb = lerp(dome.b, r.r * 1.04, blend), rl = lerp(dome.l, r.r * 1.05, blend), rm = lerp(dome.m, r.r * 0.9, blend);
          ell(r.t, phi, rf, rl, rb, rm, o);
        }
      }, (i, j, p, c) => { c.copy(i >= sr.length - 4 ? trim : shirt); },
      (i, j, p, w) => this.armTrack(tOf(p), si, w), [4, 2]);
    }
  }

  private buildLegs(gSkin: Geo, gCloth: Geo, gShoe: Geo) {
    const d = this.dims, k = this.k, L = this.looks, S = this.solver;
    const gw = k * (0.93 + 0.14 * L.build);
    const skin = new THREE.Color(L.skin), shorts = new THREE.Color(L.shorts), trim = new THREE.Color(L.trim);
    const sock = new THREE.Color('#f1f1ef');
    const Lt = d.thigh, Ls = d.shin;
    for (let si = 0; si < 2; si++) {
      const s = si === 0 ? 1 : -1;
      const hip = S.hip[si].clone(), an = S.ankle[si].clone();
      const a = an.clone().sub(hip).normalize();
      const f = perp(new THREE.Vector3(), new THREE.Vector3(0, 0, 1), a).normalize();
      const lat = new THREE.Vector3().crossVectors(f, a).multiplyScalar(s);
      const tOf = (p: THREE.Vector3) => sT1.subVectors(p, hip).dot(a);
      const ell = (t: number, phi: number, rf: number, rl: number, rb: number, rm: number, o: THREE.Vector3) => {
        const c = Math.cos(phi), sn = Math.sin(phi);
        o.copy(hip).addScaledVector(a, t).addScaledVector(f, c * (c >= 0 ? rf : rb)).addScaledVector(lat, sn * (sn >= 0 ? rl : rm));
      };
      const wfn: WtFn = (i, j, p, w) => this.legTrack(tOf(p), si, w);
      // shorts leg
      const hemT = Lt + 0.09 * k;
      const rs = (t: number) => tab1(SHORTS_LEG, t / k) * gw;
      const st: { t: number; dr: number }[] = [];
      for (const t of [-0.04, 0.0, 0.05, 0.1, 0.16, 0.22, 0.28, 0.34, 0.39, 0.436, 0.48]) st.push({ t: t * k, dr: 0 });
      st.push({ t: hemT, dr: 0 }, { t: hemT + 0.003 * k, dr: -0.0025 * k }, { t: hemT - 0.018 * k, dr: -0.005 * k });
      const colsS = 26;
      surf(gCloth, st.length - 1, colsS, (i, j, o) => {
        const r = st[i], R = rs(r.t) + r.dr, phi = j / colsS * Math.PI * 2;
        // the inner thigh tucks into the pelvis part near the crotch so the two legs never cross the midline
        ell(r.t, phi, R * 1.02, R, R * 1.03, R * lerp(0.66, 0.98, sstep(0.0, 0.2 * k, r.t)), o);
      }, (i, j, p, c) => {
        const phi = j / colsS * Math.PI * 2;
        c.copy(shorts).lerp(trim, 0.8 * Math.exp(-(((Math.sin(phi) - 1) / 0.05) ** 2)));
      }, wfn, [5, 4]);
      // skin: knee to sock top
      const sockTop = Lt + 0.2 * k;
      const rowsK = 12, colsK = 18;
      const legR = (t: number, phi: number, o: THREE.Vector3, add: number) => {
        const r = tab(LEG, t / k, _tabOut);
        ell(t, phi, r[0] * gw + add, r[1] * gw + add, r[2] * gw + add, r[3] * gw + add, o);
      };
      surf(gSkin, rowsK, colsK, (i, j, o) => legR(lerp(Lt - 0.035 * k, sockTop + 0.012 * k, i / rowsK), j / colsK * Math.PI * 2, o, 0),
        (i, j, p, c) => { c.copy(skin).multiplyScalar(0.96 + 0.08 * vnoise(p.x * 40, p.y * 40, p.z * 40)); }, wfn, [2, 4]);
      // sock
      const sockR: { t: number; add: number }[] = [
        { t: sockTop + 0.014 * k, add: 0.001 * k }, { t: sockTop - 0.002 * k, add: 0.0042 * k }, { t: sockTop + 0.006 * k, add: 0.0048 * k },
      ];
      for (const t of [0.035, 0.08, 0.13, 0.18, 0.22]) sockR.push({ t: sockTop + t * k, add: 0.0032 * k });
      sockR.push({ t: Lt + Ls + 0.03 * k, add: 0.003 * k });
      if (!L.toon) surf(gCloth, sockR.length - 1, colsK, (i, j, o) => legR(sockR[i].t, j / colsK * Math.PI * 2, o, sockR[i].add),
        (i, j, p, c) => {
          const tt = tOf(p) - sockTop;
          c.copy(sock).lerp(trim, 0.85 * sstep(0.012 * k, 0.016 * k, tt) * sstep(0.03 * k, 0.026 * k, tt));
        }, wfn, [3, 3]);
      // shoe
      this.buildShoe(gShoe, si, an);
    }
  }

  private buildShoe(g: Geo, si: number, an: THREE.Vector3) {
    const k = this.k, s = si === 0 ? 1 : -1, foot = LEG0[si] + L_FOOT;
    const fk = this.dims.footLen / (0.152 * 1.78);
    const trim = new THREE.Color(this.looks.trim);
    const upper = new THREE.Color('#f3f3f1'), mid = new THREE.Color('#e4e4e2'), gum = new THREE.Color('#6e5136');
    const lace = new THREE.Color('#d9d9d9'), lining = new THREE.Color('#2b2b2e');
    const rows = 18, cols = 22;
    const z0 = SHOE[0][0], z1 = SHOE[SHOE.length - 1][0];
    const zs = warped(rows, z0, z1, x => 1 + 1.5 * Math.exp(-(((x - z0) / 0.012) ** 2)) + 1.5 * Math.exp(-(((x - z1) / 0.012) ** 2)));
    surf(g, rows, cols, (i, j, o) => {
      const z = zs[i], r = tab(SHOE, z, _tabOut);
      const w = Math.max(0, r[0]) * k * fk, top = r[1] * k;
      const lift = 0.007 * k * sstep(0.15, 0.214, z) + 0.004 * k * sstep(-0.06, -0.088, z);
      const phi = j / cols * Math.PI * 2, c = Math.cos(phi), sn = Math.sin(phi);
      const n = c >= 0 ? 2.4 : 5.0;
      const hy = (top - lift) / 2;
      const flare = c < 0 ? 1.04 : 1.0;
      const medial = (s * sn < 0 ? 1 : 0) * 0.004 * k * Math.exp(-(((z - 0.13) / 0.05) ** 2));
      o.set(an.x + s * 0.004 * k * sstep(0.0, 0.15, z) + Math.sign(sn) * Math.pow(Math.abs(sn), 2 / n) * w * flare - Math.sign(sn) * medial,
        lift + hy + Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * hy,
        an.z + z * k * fk);
    }, (i, j, p, c) => {
      const y = p.y / k, z = (p.z - an.z) / (k * fk), xr = (p.x - an.x) / k;
      c.copy(upper);
      if (y < 0.0075) c.copy(gum); else if (y < 0.024) c.copy(mid);
      else {
        // side accent stripe
        const st = Math.abs(y - (0.03 + 0.18 * (z - 0.0))) < 0.007 && z > -0.03 && z < 0.11 ? 1 : 0;
        if (st) c.copy(trim);
        if (z > -0.065 && z < 0.12 && y > 0.065 - 0.12 * Math.max(0, z - 0.02) && Math.abs(xr) < 0.018) c.copy(lace);
        if (z > -0.062 && z < 0.022 && y > 0.068 && Math.abs(xr) < 0.03) c.copy(lining);
        if (z < -0.07 && y > 0.04) c.copy(trim);
      }
    }, (i, j, p, w) => { w.add(foot, 1); }, [3, 3]);
  }

  // ---------------- head ----------------
  private buildHead(gSkin: Geo, gHair: Geo) {
    const L = this.looks, k = this.k, S = this.solver;
    const hs = Math.pow(k, 0.7) * (0.98 + 0.04 * L.build);
    const rnd = mulberry((L.seed ?? 1) * 7919 + 17);
    const vr = (a: number) => 1 + (rnd() * 2 - 1) * a;
    const fv = { nose: vr(0.12), noseW: vr(0.12), jaw: vr(0.06), chin: vr(0.3), brow: vr(0.25), cheek: vr(0.25), lip: vr(0.2), eyeX: vr(0.05), hairline: (rnd() * 2 - 1) * 0.004 };
    const headM = new THREE.Matrix4().compose(S.P[HEAD], S.Q[HEAD], new THREE.Vector3(hs, hs, hs));
    this.headBind.copy(headM);
    const skin = new THREE.Color(L.skin), hairC = new THREE.Color(L.hair);
    const skinRed = skin.clone().multiply(new THREE.Color(1.08, 0.84, 0.82));
    const lipC = skin.clone().multiply(new THREE.Color(0.86, 0.6, 0.58));
    const stubble = hairC.clone().lerp(new THREE.Color('#1c2230'), 0.35);
    const jawRx = 0.067 * fv.jaw;

    const baseR = (dx: number, dy: number, dz: number) => {
      const r1 = rayEll(dx, dy, dz, 0, 0.018, -0.014, 0.0755, 0.104, 0.098);
      const r2 = rayEll(dx, dy, dz, 0, -0.042, 0.016, jawRx, 0.075, 0.073);
      const kk = 0.016, h = Math.max(kk - Math.abs(r1 - r2), 0) / kk;
      return Math.max(r1, r2) + h * h * kk * 0.25;
    };
    const sculpt = (x: number, y: number, z: number) => {
      let r = 0;
      for (let q = 0; q < HEAD_BUMPS.length; q++) {
        const b = HEAD_BUMPS[q];
        const xx = b[7] ? Math.abs(x) : x;
        let amp = b[6];
        if (q === 0) amp *= fv.brow;
        else if (q === 4) amp *= fv.cheek;
        else if (q === 8) amp *= fv.chin;
        else if (q === 11 || q === 12) amp *= fv.lip;
        else if (q === 6) amp *= fv.jaw;
        const cx = q <= 3 ? b[0] * fv.eyeX : b[0];
        const e = ((xx - cx) / b[3]) ** 2 + ((y - b[1]) / b[4]) ** 2 + ((z - b[2]) / b[5]) ** 2;
        if (e < 12) r += amp * Math.exp(-e);
      }
      // nose
      if (z > 0.03 && y < 0.03 && y > -0.06) {
        const np = noseAt(y);
        const sx = np[1] * fv.noseW;
        const across = Math.exp(-Math.pow(Math.abs(x) / sx, 2.2));
        r += np[0] * fv.nose * across * sstep(0.04, 0.07, z);
        // alae
        const ax = (Math.abs(x) - 0.0125 * fv.noseW) / 0.006, ay = (y + 0.0405) / 0.0058;
        r += 0.0058 * Math.exp(-(ax * ax + ay * ay)) * sstep(0.05, 0.075, z);
      }
      return r;
    };

    // grid
    const rows = 44, cols = 58;
    const th = warped(rows, 0, Math.PI, t => 1 + 1.6 * Math.exp(-(((t - 1.85) / 0.5) ** 2)));
    const ph = warped(cols, -Math.PI, Math.PI, f => 1 + 1.5 * Math.exp(-((f / 0.75) ** 2)));
    const R = rows + 1, C = cols;
    const HL = new Float32Array(R * C * 3);   // local (unscaled) sculpted points
    for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
      const t = th[i], f = ph[j];
      const dx = Math.sin(t) * Math.sin(f), dy = Math.cos(t), dz = Math.sin(t) * Math.cos(f);
      const r0 = baseR(dx, dy, dz);
      const r = r0 + sculpt(dx * r0, dy * r0, dz * r0);
      const o = (i * C + j) * 3;
      HL[o] = dx * r; HL[o + 1] = dy * r; HL[o + 2] = dz * r;
    }
    const lx = (i: number, j: number) => HL[(i * C + j) * 3], ly = (i: number, j: number) => HL[(i * C + j) * 3 + 1], lz = (i: number, j: number) => HL[(i * C + j) * 3 + 2];

    // masks
    const style = L.hairStyle;
    const thickTop = style === 0 ? 0.012 : style === 1 ? 0.022 : style === 2 ? 0.003 : 0.03;
    const ramp = 0.03 + 0.4 * thickTop;
    const hairMask = (x: number, y: number, z: number) => {
      const ps = Math.abs(Math.atan2(x, z));
      const yb = tab1(HAIRLINE, ps) + fv.hairline * sstep(1.4, 0.9, ps) + (style === 2 ? 0.003 : 0);
      return clamp((y - yb + 0.004) / ramp, 0, 1);
    };
    const beardMask = (x: number, y: number, z: number) => {
      if (!L.beard) return 0;
      const ps = Math.abs(Math.atan2(x, z));
      const yc = tab1(BEARD_TOP, ps);
      let m = sstep(yc + 0.005, yc - 0.006, y);
      const lxx = Math.abs(x) / 0.027, lyy = (y + 0.066) / 0.0108;
      m *= sstep(0.55, 1.15, Math.pow(lxx, 2.6) + Math.pow(Math.abs(lyy), 2.6));
      m *= sstep(-0.055, -0.03, z);
      return m;
    };
    const browMask = (x: number, y: number, z: number) => {
      if (z < 0.03) return 0;
      const u = (Math.abs(x) - 0.011) / 0.046;
      if (u < -0.15 || u > 1.15) return 0;
      const uc = clamp(u, 0, 1);
      const yc = 0.0238 + 0.0055 * Math.sin(Math.PI * uc * 0.85) - 0.003 * uc;
      const hw = lerp(0.0042, 0.0017, uc);
      return sstep(hw + 0.0013, hw - 0.0008, Math.abs(y - yc)) * sstep(-0.12, 0.05, u) * sstep(1.12, 0.95, u);
    };
    const lipMask = (x: number, y: number, z: number) => {
      const a = Math.abs(x) / 0.025, b = (y + 0.0655) / 0.0098;
      return sstep(1.0, 0.55, Math.pow(a, 2.4) + b * b) * sstep(0.065, 0.08, z);
    };
    const bump = (x: number, y: number, z: number, cx: number, cy: number, cz: number, s: number) =>
      Math.exp(-(((Math.abs(x) - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) / (s * s)));

    const toWorld = (x: number, y: number, z: number, o: THREE.Vector3) => o.set(x, y, z).applyMatrix4(headM);
    const headW: WtFn = (i, j, p, w) => { w.add(HEAD, 1); };
    const head = surf(gSkin, rows, cols, (i, j, o) => toWorld(lx(i, j), ly(i, j), lz(i, j), o), (i, j, p, c) => {
      const x = lx(i, j), y = ly(i, j), z = lz(i, j);
      c.copy(skin).multiplyScalar(0.97 + 0.06 * vnoise(x * 70, y * 70, z * 70));
      const red = 0.5 * bump(x, y, z, 0.045, -0.03, 0.07, 0.022) + 0.6 * bump(x, y, z, 0, -0.035, 0.11, 0.012) + 0.3 * bump(x, y, z, 0, 0.0, 0.1, 0.02);
      c.lerp(skinRed, clamp(red, 0, 1) * 0.35);
      c.lerp(lipC, lipMask(x, y, z) * 0.85);
      c.multiplyScalar(1 - 0.45 * Math.exp(-(((y + 0.0648) / 0.0016) ** 2)) * sstep(0.026, 0.018, Math.abs(x)) * sstep(0.07, 0.085, z));
      c.multiplyScalar(1 - 0.06 * bump(x, y, z, 0.032, -0.012, 0.08, 0.01));
      // nostrils
      c.multiplyScalar(1 - 0.4 * Math.exp(-(((Math.abs(x) - 0.0075) / 0.0035) ** 2) - (((y + 0.0455) / 0.0022) ** 2)) * sstep(0.095, 0.102, z));
      const hm = hairMask(x, y, z);
      c.lerp(hairC.clone().lerp(skin, 0.1), sstep(0, 0.4, hm) * (style === 2 ? 0.8 : 0.92));
      c.lerp(hairC, browMask(x, y, z) * 0.7);
      if (L.beard) c.lerp(stubble, beardMask(x, y, z) * (L.beard === 1 ? 0.42 : 0.55));
    }, headW, [2, 2]);

    // shells over the scalp/face (hair, brows, beard)
    const shell = (i0: number, i1: number, offFn: (x: number, y: number, z: number) => number, maskFn: (x: number, y: number, z: number) => number,
      colFn: (x: number, y: number, z: number, m: number, c: THREE.Color) => void, uvRep: [number, number]) => {
      const n = i1 - i0;
      const M = new Float32Array((n + 1) * C);
      for (let i = 0; i <= n; i++) for (let j = 0; j < C; j++) M[i * C + j] = maskFn(lx(i + i0, j), ly(i + i0, j), lz(i + i0, j));
      surf(gHair, n, C, (i, j, o) => {
        const ii = i + i0, q = (ii * C + j) * 3;
        const off = offFn(lx(ii, j), ly(ii, j), lz(ii, j)) * hs;
        o.set(head.P[q] + head.N[q] * off, head.P[q + 1] + head.N[q + 1] * off, head.P[q + 2] + head.N[q + 2] * off);
      }, (i, j, p, c) => colFn(lx(i + i0, j), ly(i + i0, j), lz(i + i0, j), M[i * C + j], c), headW, uvRep,
      (i, j) => M[i * C + j] > 0.01 || M[i * C + (j + 1) % C] > 0.01 || M[(i + 1) * C + j] > 0.01 || M[(i + 1) * C + (j + 1) % C] > 0.01);
    };
    let iHair = 0;
    while (iHair < rows && th[iHair] < 2.75) iHair++;
    const hairThick = (x: number, y: number, z: number) => {
      const top = sstep(-0.02, 0.1, y), front = sstep(0.0, 0.08, z);
      switch (style) {
        case 0: return 0.0035 + 0.0085 * top + 0.002 * front * top;
        case 1: {
          const part = Math.exp(-(((x - 0.028) / 0.006) ** 2)) * sstep(0.045, 0.08, y) * sstep(-0.07, 0.0, z);
          const sweep = sstep(0.03, -0.05, x) * top;
          return 0.0038 + 0.0135 * top + 0.006 * sweep + 0.007 * front * top * sstep(0.0, 0.04, -x + 0.03) - 0.011 * part;
        }
        case 2: return 0.0022 + 0.0007 * top;
        default: {
          const t2 = sstep(0.02, 0.085, y);
          const curl = vnoise(x * 85 + 3.1, y * 85, z * 85) * 0.65 + vnoise(x * 170, y * 170 + 7, z * 170) * 0.35;
          return 0.0032 + 0.022 * t2 + 0.011 * t2 * (curl - 0.5) * 2;
        }
      }
    };
    shell(0, iHair, (x, y, z) => {
      const m = hairMask(x, y, z);
      return lerp(-0.004, hairThick(x, y, z), m);
    }, hairMask, (x, y, z, m, c) => {
      c.copy(hairC).multiplyScalar(0.88 + 0.24 * vnoise(x * 120, y * 120, z * 120));
      if (style === 3) c.multiplyScalar(0.75 + 0.5 * vnoise(x * 85 + 3.1, y * 85, z * 85));
      c.lerp(skin, (1 - sstep(0.3, 0.8, m)) * (style === 2 ? 0.2 : 0.1));
    }, style === 3 ? [3, 3] : [6, 2]);
    // eyebrows
    let iB0 = 0; while (iB0 < rows && th[iB0] < 1.15) iB0++;
    let iB1 = iB0; while (iB1 < rows && th[iB1] < 1.5) iB1++;
    shell(iB0, iB1, (x, y, z) => lerp(-0.0012, 0.0017, browMask(x, y, z)), browMask,
      (x, y, z, m, c) => { c.copy(hairC).multiplyScalar(0.9); c.lerp(skin, (1 - m) * 0.4); }, [8, 2]);
    // short trimmed beard
    if (L.beard === 2) {
      let i0 = 0; while (i0 < rows && th[i0] < 1.45) i0++;
      shell(i0, rows - 4, (x, y, z) => {
        const m = beardMask(x, y, z);
        return lerp(-0.0015, 0.0034 + 0.0012 * sstep(-0.08, -0.105, y), sstep(0, 1, m));
      }, beardMask, (x, y, z, m, c) => {
        c.copy(hairC).multiplyScalar(0.85 + 0.25 * vnoise(x * 150, y * 150, z * 150));
        c.lerp(skin, (1 - sstep(0.15, 0.8, m)) * 0.45);
      }, [10, 4]);
    }

    // eyes
    const eyeR = 0.0118, eyeX = 0.0322 * fv.eyeX, eyeY = 0.0035;
    const dirE = new THREE.Vector3(eyeX, eyeY, 0.09).normalize();
    const rE = baseR(dirE.x, dirE.y, dirE.z);
    const surfE = rE + sculpt(dirE.x * rE, dirE.y * rE, dirE.z * rE);
    const ez = dirE.z * surfE - (eyeR - 0.003);
    const white = new THREE.Color('#e9e5de'), iris = new THREE.Color(IRIS[Math.floor(rnd() * IRIS.length)]), pupil = new THREE.Color('#060606');
    const eth = [0, 0.13, 0.2, 0.27, 0.36, 0.45, 0.5, 0.56, 0.75, 1.05, 1.45, 1.95, 2.5, Math.PI];
    this.eyeVerts[0] = gSkin.nv;
    for (const sx of [1, -1]) {
      const cx = sx * eyeX;
      surf(gSkin, eth.length - 1, 14, (i, j, o) => {
        const t = eth[i], f = j / 14 * Math.PI * 2;
        toWorld(cx + eyeR * Math.sin(t) * Math.cos(f), eyeY + eyeR * Math.sin(t) * Math.sin(f), ez + eyeR * Math.cos(t), o);
      }, (i, j, p, c) => {
        const t = eth[i];
        if (t < 0.15) c.copy(pupil);
        else if (t < 0.52) c.copy(iris).multiplyScalar(t < 0.3 ? 0.75 : 1.1);
        else c.copy(white).multiplyScalar(t < 0.9 ? 1 : 0.8);
      }, headW, [1, 1]);
    }

    this.eyeVerts[1] = gSkin.nv;

    // ears
    const earC = skin.clone().lerp(skinRed, 0.35);
    for (const sx of [1, -1]) {
      const dirEar = new THREE.Vector3(sx, -0.12, -0.12).normalize();
      const rEar = baseR(dirEar.x, dirEar.y, dirEar.z);
      const ox = sx * (Math.abs(dirEar.x * rEar) - 0.004), oy = -0.012, oz = -0.006;
      const tilt = 0.2, Hh = 0.031, Lm = 0.033;
      const Ue = new THREE.Vector3(0, Math.cos(tilt), -Math.sin(tilt)), We = new THREE.Vector3(0, -Math.sin(tilt), -Math.cos(tilt));
      const rowsE = 9, colsE = 12;
      surf(gSkin, rowsE, colsE, (i, j, o) => {
        const v = lerp(-1, 1, i / rowsE);
        const Lv = Lm * Math.sqrt(Math.max(0, 1 - v * v)) * (v > 0 ? 1 : 0.78);
        const phi = j / colsE * Math.PI * 2;
        const w = Lv * (1 - Math.cos(phi)) / 2, u = w / Math.max(1e-6, Lm);
        const thick = (0.0035 + 0.007 * Math.max(0, 1 - u * 1.6)) * Math.sqrt(Math.max(0, 1 - v * v));
        let nOff = w * 0.42 + thick * 0.5 * Math.sin(phi);
        if (Math.sin(phi) > 0) {
          nOff -= 0.0045 * Math.exp(-(((u - 0.45) / 0.22) ** 2) - (((v + 0.05) / 0.45) ** 2)) * Math.sin(phi);
          nOff += 0.0012 * sstep(0.7, 0.95, u / Math.max(0.2, Math.sqrt(Math.max(0, 1 - v * v))));
        }
        const x = ox + sx * nOff, y = oy + Ue.y * v * Hh + We.y * w, z = oz + Ue.z * v * Hh + We.z * w;
        toWorld(x, y, z, o);
      }, (i, j, p, c) => { c.copy(earC); }, headW, [1, 1]);
    }

    // neck (with sternocleidomastoid and larynx hints)
    const nkQ = S.Q[NECK], nkP = S.P[NECK];
    const ny = new THREE.Vector3(0, 1, 0).applyQuaternion(nkQ), nz = new THREE.Vector3(0, 0, 1).applyQuaternion(nkQ), nx = new THREE.Vector3(1, 0, 0).applyQuaternion(nkQ);
    const dN = this.dims.neck, gw = k * (0.95 + 0.1 * L.build);
    const rowsN = 11, colsN = 24, tA = -0.04 * k, tB = dN - 0.05 * k;
    surf(gSkin, rowsN, colsN, (i, j, o) => {
      const t = lerp(tA, tB, i / rowsN), tk = t / k, phi = j / colsN * Math.PI * 2;
      const base = sstep(0.05, -0.02, tk);
      const rl = (0.06 + 0.01 * base) * gw, rf = (0.054 + 0.004 * base) * gw, rb = (0.06 + 0.013 * base) * gw;
      const c = Math.cos(phi), sn = Math.sin(phi);
      let r = Math.hypot(c * (c >= 0 ? rf : rb), sn * rl);
      const scmPhi = lerp(0.45, 1.75, sstep(0.0, 0.15, tk));
      r += 0.0045 * k * (0.7 + 0.6 * L.build) * Math.exp(-(((Math.abs(wrapPi(phi)) - scmPhi) / 0.32) ** 2)) * sstep(-0.01, 0.03, tk) * sstep(0.17, 0.12, tk);
      r += 0.004 * k * Math.exp(-((wrapPi(phi) / 0.3) ** 2) - (((tk - 0.085) / 0.018) ** 2));
      const zc = 0.008 * k * sstep(0.0, 0.15, tk);
      o.copy(nkP).addScaledVector(ny, t).addScaledVector(nz, zc + c * r).addScaledVector(nx, sn * r);
    }, (i, j, p, c) => { c.copy(skin).multiplyScalar(0.96 + 0.06 * vnoise(p.x * 50, p.y * 50, p.z * 50)); },
    (i, j, p, w) => {
      const t = sT1.subVectors(p, nkP).dot(ny);
      w.track(t, [[-0.012 * k, CHEST], [0.05 * k, NECK], [dN - 0.11 * k, NECK], [dN - 0.06 * k, HEAD]]);
    }, [2, 2]);
  }

  // ---------------- hands ----------------
  private buildHands(g: Geo) {
    const L = this.looks, k = this.k, S = this.solver;
    const hk = k * (0.97 + 0.06 * L.build);
    const skin = new THREE.Color(L.skin);
    const palmC = skin.clone().lerp(new THREE.Color('#f0c6b0'), 0.22);
    for (let si = 0; si < 2; si++) {
      const s = si === 0 ? 1 : -1, b0 = ARM0[si];
      const q = S.Q[b0 + A_HAND], wr = S.P[b0 + A_HAND];
      const A = new THREE.Vector3(0, 1, 0).applyQuaternion(q), T = new THREE.Vector3(0, 0, 1).applyQuaternion(q), Pn = new THREE.Vector3(s, 0, 0).applyQuaternion(q);
      const loc = (a: number, b: number, c: number, o: THREE.Vector3) => o.copy(wr).addScaledVector(A, a * hk).addScaledVector(T, b * hk).addScaledVector(Pn, c * hk);
      for (const kind of ['grip', 'open', 'fist'] as const) {
        const bone = kind === 'fist' ? FIST0 + si : b0 + (kind === 'grip' ? A_GRIP : A_OPEN);
        const wfn: WtFn = (i, j, p, w) => { w.add(bone, 1); };
        const colFn: ColFn = (i, j, p, c) => {
          const cside = sT1.subVectors(p, wr).dot(Pn);
          c.copy(skin).lerp(palmC, sstep(0.004 * hk, 0.012 * hk, cside));
        };
        this.buildHand(g, loc, kind, wfn, colFn, hk);
      }
    }
  }

  private buildHand(g: Geo, loc: (a: number, b: number, c: number, o: THREE.Vector3) => THREE.Vector3, kind: 'grip' | 'open' | 'fist', wfn: WtFn, colFn: ColFn, hk: number) {
    const fist = kind === 'fist', grip = kind === 'grip';
    // palm: rounded box lofted wrist -> knuckles; local a = along fingers, b = toward thumb, c = palm side
    const PALM: readonly (readonly number[])[] = [
      [-0.014, 0.026, 0.0125, 0.013, 0.0],
      [0.01, 0.031, 0.012, 0.0155, 0.001],
      [0.035, 0.037, 0.012, 0.017, 0.002],
      [0.06, 0.041, 0.011, 0.0145, 0.002],
      [0.083, 0.0425, 0.0108, 0.0125, 0.001],
      [0.094, 0.040, 0.0098, 0.010, 0.0],
      [0.101, 0.031, 0.0072, 0.0072, 0.0],
      [0.1055, 0.016, 0.004, 0.004, 0.0],
      [0.107, 0.0, 0.0, 0.0, 0.0],
    ];
    const rows = PALM.length - 1, cols = 12;
    surf(g, rows, cols, (i, j, o) => {
      const r = PALM[i], phi = j / cols * Math.PI * 2, c = Math.cos(phi), sn = Math.sin(phi), n = 3.2;
      const bb = r[4] + r[1] * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / n);
      let cc = (c >= 0 ? r[3] : r[2]) * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
      if (c > 0 && grip) cc *= 0.9;
      // thenar eminence
      cc += c > 0 ? 0.006 * Math.exp(-(((r[0] - 0.025) / 0.022) ** 2)) * sstep(0.0, 0.03, bb) * c : 0;
      loc(r[0], bb, cc, o);
    }, colFn, wfn, [1, 1]);

    // fingers: [baseA, baseB, len1, len2, len3, radius, spreadDeg]
    const F = [
      [0.090, 0.027, 0.042, 0.025, 0.021, 0.0088, 6],
      [0.095, 0.009, 0.047, 0.029, 0.022, 0.0090, 1],
      [0.092, -0.009, 0.044, 0.027, 0.021, 0.0085, -4],
      [0.084, -0.026, 0.035, 0.021, 0.019, 0.0076, -10],
    ];
    const FLEX_GRIP = [[22, 18, 8], [78, 98, 52], [84, 100, 55], [90, 98, 55]];
    const FLEX_OPEN = [[8, 12, 6], [11, 14, 8], [14, 16, 9], [17, 18, 10]];
    const SPREAD_GRIP = [26, 4, -3, -9];
    const cN = new THREE.Vector3(0, 0, 1);
    for (let fi = 0; fi < 4; fi++) {
      const f = F[fi], fl = fist ? [84, 102, 62] : grip ? FLEX_GRIP[fi] : FLEX_OPEN[fi];
      const spread = (fist ? 2 - 2 * fi : grip ? SPREAD_GRIP[fi] : f[6]) * Math.PI / 180;
      const d0 = new THREE.Vector3(Math.cos(spread), Math.sin(spread), 0);
      const axis = new THREE.Vector3().crossVectors(d0, cN).normalize();
      const pts: THREE.Vector3[] = [], rad: number[] = [];
      let p = new THREE.Vector3(f[0] - 0.014, f[1], 0.0);
      pts.push(p.clone()); rad.push(f[5] * 1.15);
      p = new THREE.Vector3(f[0], f[1], 0.0);
      pts.push(p.clone()); rad.push(f[5] * 1.12);
      let dir = d0.clone();
      for (let sgi = 0; sgi < 3; sgi++) {
        dir = dir.clone().applyAxisAngle(axis, fl[sgi] * Math.PI / 180);
        const len = f[2 + sgi];
        const r0 = f[5] * (1 - 0.09 * sgi);
        pts.push(p.clone().addScaledVector(dir, len * 0.5)); rad.push(r0 * 0.93);
        p = p.clone().addScaledVector(dir, len);
        if (sgi < 2) { pts.push(p.clone()); rad.push(r0 * 0.96); }
      }
      const rt = f[5] * 0.8;
      pts.push(p.clone().addScaledVector(dir, -rt * 0.4)); rad.push(rt);
      pts.push(p.clone().addScaledVector(dir, rt * 0.25)); rad.push(rt * 0.72);
      pts.push(p.clone().addScaledVector(dir, rt * 0.62)); rad.push(0);
      const world = pts.map(q => loc(q.x, q.y, q.z, new THREE.Vector3()));
      tube(g, world, rad.map(r => r * hk), 6, loc(0, 0, 1, new THREE.Vector3()).sub(loc(0, 0, 0, new THREE.Vector3())), [1.08, 0.94], colFn, wfn);
    }
    // thumb
    const tpts = fist
      ? [[0.012, 0.016, 0.004], [0.028, 0.028, 0.012], [0.052, 0.036, 0.028], [0.068, 0.027, 0.041], [0.073, 0.012, 0.047], [0.073, -0.003, 0.047]]
      : grip
      ? [[0.012, 0.016, 0.004], [0.022, 0.024, 0.009], [0.045, 0.040, 0.024], [0.062, 0.052, 0.032], [0.078, 0.062, 0.034], [0.094, 0.071, 0.033]]
      : [[0.012, 0.016, 0.002], [0.022, 0.025, 0.006], [0.042, 0.046, 0.016], [0.058, 0.060, 0.020], [0.074, 0.071, 0.021], [0.090, 0.080, 0.020]];
    const trad = [0.0125, 0.0125, 0.0112, 0.0102, 0.0094, 0.0088];
    const tp: THREE.Vector3[] = tpts.map(a => new THREE.Vector3(a[0], a[1], a[2]));
    const tdir = tp[5].clone().sub(tp[4]).normalize();
    const rt = 0.0082;
    tp.push(tp[5].clone().addScaledVector(tdir, rt * 0.3), tp[5].clone().addScaledVector(tdir, rt * 0.7));
    trad.push(rt * 0.72, 0);
    const tw = tp.map(q => loc(q.x, q.y, q.z, new THREE.Vector3()));
    tube(g, tw, trad.map(r => r * hk), 6, loc(0, 0, 1, new THREE.Vector3()).sub(loc(0, 0, 0, new THREE.Vector3())), [1.05, 0.95], colFn, wfn);
  }
}

const _noseOut: number[] = [0, 0, 0];
/** nose [protrusion, halfWidth] at local height y */
function noseAt(y: number): number[] {
  // NOSE is ordered by descending y; tab() wants ascending x, so look up with -y on a mirrored copy
  return tab(NOSE_ASC, -y, _noseOut);
}
const NOSE_ASC: readonly (readonly number[])[] = NOSE.map(r => [-r[0], r[1], r[2]]);

/** distance along unit ray d from the origin to the ellipsoid (centre c, radii r); origin must be inside. */
function rayEll(dx: number, dy: number, dz: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) {
  const ax = dx / rx, ay = dy / ry, az = dz / rz;
  const ox = -cx / rx, oy = -cy / ry, oz = -cz / rz;
  const A = ax * ax + ay * ay + az * az;
  const Bh = ax * ox + ay * oy + az * oz;
  const Cc = ox * ox + oy * oy + oz * oz - 1;
  const disc = Bh * Bh - A * Cc;
  return (-Bh + Math.sqrt(Math.max(0, disc))) / A;
}
