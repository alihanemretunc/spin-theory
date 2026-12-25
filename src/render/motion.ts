// Player motion: turns engine state (position, planned contact, ball path) into a full-body pose.
//
// How it works
//  1. Each stroke is a plan with a known contact time and place. Its key positions (technique.ts) become one
//     smooth curve per joint channel. The curves carry the current speed over, so nothing ever snaps.
//  2. The kinetic chain is built into the timing: hips turn first, then the shoulders, the arm and the wrist.
//  3. The racket hand is described by shoulder angles and arm extension, not by a point in space. The arm
//     therefore swings on arcs around the shoulder, as a real arm does.
//  4. Anatomy is enforced: elbow and reach by two-bone IK, forearm roll and wrist bend by joint limits, and
//     the arms, hands and racket are solid against the trunk, thighs, head and table.
//  5. The feet stay planted until they step. The body places itself so the ball is met in front with a
//     long arm, which moves the feet, rather than cramping the arm.

import * as THREE from 'three';
import { Athlete, MatchEngine, CHEER_TIME } from '../engine/match';
import { StrokeType, Wing } from '../engine/types';
import { TABLE, PHYS, SURFACE_Y } from '../engine/physics';
import { STROKES } from '../engine/stroke';
import { SERVE_CONTACT_H } from '../engine/match';
import { clamp, lerp, smooth } from '../engine/math';
import type { HumanDims, HumanPose } from './human';
import { CHEER, CHEER_FEET, KF, P2, READY, READY_FEET, RECEIVE, RELAX, RELAX_FEET, V, serveKF, strokeKF } from './technique';

export { STROKE_KF, strokeKF } from './technique';

const DEG = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);
const v3 = () => new THREE.Vector3();
/** Racket axis relative to the knuckles in a shakehand grip (same angle as the model's closed hand). */
export const GRIP_ANGLE = 40 * DEG;
/** Handle centre (inside the fist) to blade centre, m. */
export const BLADE_FROM_GRIP = 0.125;
/** Handle centre sits this far to the palm side of the wrist line (m, 1.78 m player). */
const PALM_OFFSET = 0.022;

function rotY(x: number, y: number, z: number, deg: number, out: THREE.Vector3): THREE.Vector3 {
  const r = deg * DEG, c = Math.cos(r), s = Math.sin(r);
  return out.set(x * c + z * s, y, -x * s + z * c);
}

// ------------------------------------------------------------------ channels

// az/el/r: shoulder angles and arm extension; p*: elbow direction; roll/flex/dev: forearm and wrist angles (deg)
const enum C { az, el, r, px, py, pz, roll, flex, dev, hip, chest, drop, lean, bend, shift, faz, fel, fr, heel, N }
/** Kinetic chain: seconds by which a channel reaches its backswing / finish key before (-) or after (+) the arm. */
const LAG_BACK = new Float64Array(C.N), LAG_FIN = new Float64Array(C.N);
for (let c = 0; c < C.N; c++) {
  const [b, f] = c === C.hip || c === C.shift || c === C.drop ? [-0.045, -0.06] : c === C.chest || c === C.lean || c === C.bend || c === C.faz || c === C.fel || c === C.fr ? [-0.022, -0.03]
    : c === C.el ? [0.012, 0.01] : c >= C.roll && c <= C.dev ? [0.016, 0.0] : [0, 0];
  LAG_BACK[c] = b; LAG_FIN[c] = f;
}

/** Channels that carry small live additions (bounce, sway, lean into the run) on top of the technique. */
const EXTRA = [C.drop, C.shift, C.lean, C.bend] as const;

/** Smooth curve through (t, v) knots: monotone cubic (no overshoot between knots, zero speed at turning points). */
class Curve {
  t: number[] = []; v: number[] = []; m: number[] = [];
  /** speed carried over from the previous motion; fades out over `tb` */
  v0 = 0; tb = 0.2;
  reset(t: number, v: number, vel: number) { this.hit = -1; this.t = [t]; this.v = [v]; this.m = [0]; this.v0 = vel; }
  add(t: number, v: number) { const n = this.t.length; if (t <= this.t[n - 1] + 0.004) t = this.t[n - 1] + 0.004; this.t.push(t); this.v.push(v); }
  /** index of the contact knot: the racket must be fastest there */
  hit = -1;
  tangents() {
    const { t, v, m } = this, n = t.length;
    m.length = n; m[0] = 0; m[n - 1] = 0;
    for (let i = 1; i < n - 1; i++) {
      const h0 = t[i] - t[i - 1], h1 = t[i + 1] - t[i], d0 = (v[i] - v[i - 1]) / h0, d1 = (v[i + 1] - v[i]) / h1;
      if (d0 * d1 <= 0) m[i] = 0;
      else { const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; m[i] = (w1 + w2) / (w1 / d0 + w2 / d1); }
    }
    const i = this.hit;
    if (i > 0 && i < n - 1) {
      const d0 = (v[i] - v[i - 1]) / (t[i] - t[i - 1]), d1 = (v[i + 1] - v[i]) / (t[i + 1] - t[i]);
      // still accelerating into the ball; the arm swings on past it before it folds up
      m[i] = d0 * d1 > 0 ? Math.sign(d0) * Math.max(Math.min(1.9 * Math.abs(d0), 2.8 * Math.abs(d1)), 0.95 * Math.abs(d0)) : 0.95 * d0;
    }
    this.tb = n > 1 ? Math.min(0.2, (t[1] - t[0]) * 0.95) : 0.2;
  }
  at(x: number): number {
    const { t, v, m } = this, n = t.length;
    let y: number;
    if (x <= t[0]) return v[0];
    if (x >= t[n - 1]) y = v[n - 1];
    else {
      let i = 0; while (x > t[i + 1]) i++;
      const h = t[i + 1] - t[i], u = (x - t[i]) / h, u2 = u * u, u3 = u2 * u;
      y = (2 * u3 - 3 * u2 + 1) * v[i] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * v[i + 1] + (u3 - u2) * h * m[i + 1];
    }
    const dt = x - t[0];
    if (this.v0 && dt < this.tb) { const q = 1 - dt / this.tb; y += this.v0 * dt * q * q; }
    return y;
  }
}

// ------------------------------------------------------------------ body geometry

/** Trunk outline (metres for 1.78 m, clothes included): [height above the hips, half width, front, back, centre z] */
const TRUNK: readonly (readonly number[])[] = [
  [-0.12, 0.165, 0.09, 0.115, -0.012], [0, 0.178, 0.104, 0.12, -0.01], [0.12, 0.165, 0.11, 0.106, 0], [0.24, 0.162, 0.115, 0.102, 0.006],
  [0.37, 0.172, 0.126, 0.11, 0.01], [0.455, 0.15, 0.115, 0.108, 0.004], [0.53, 0.09, 0.08, 0.08, 0],
];

/** Everything the arms hang from, for one instant. */
class Body {
  pelvis = v3(); chest = v3(); pf = v3(); cf = v3(); axis = v3(); shR = v3(); shF = v3(); psi = 0;
}

interface Foot { pos: THREE.Vector3; from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; stepping: boolean; yaw: number; fromYaw: number; toYaw: number }
const newFoot = (): Foot => ({ pos: v3(), from: v3(), to: v3(), t: 0, dur: 0.18, stepping: false, yaw: 0, fromYaw: 0, toYaw: 0 });

/** What the curves currently describe. */
interface Plan {
  key: string; kind: 'stroke' | 'serve';
  tc: number; ball: THREE.Vector3; committed: boolean;
  back: KF; contact: KF; finish: KF; fwd: number; follow: number;
  at: P2; yaw: number; feet: [P2, P2]; wing: Wing;
  tPrep: number; tEnd: number;
  /** index of the contact knot in every curve */
  ci: number;
}

const _a = v3(), _b = v3(), _c = v3(), _d = v3(), _e = v3(), _n0 = v3(), _b0 = v3(), _h = v3(), _t = v3(), _q = v3();

export class Motion {
  private root = v3(); private rootInit = false;
  /** where the body stands relative to the engine position, so that the ball is met at arm's length */
  private off = v3(); private offV = v3();
  private lastPos = v3(); private tele = v3(); private teleV = v3();
  private sag = 0; private hopT = -9; private hopKey = 0;
  private prevRoot = v3(); private rootVel = v3();
  private lastT = 0;
  private F = v3(); private R = v3();
  private curves: Curve[] = Array.from({ length: C.N }, () => new Curve());
  private cur = new Float64Array(C.N); private vel = new Float64Array(C.N); private key = new Float64Array(C.N);
  private yaw = 0; private yawV = 0;
  private plan: Plan | null = null;
  private idleKey = '';
  private calm = 0;               // 0 while playing a stroke, 1 while waiting in the ready position
  private walk = 0;               // 1 while strolling between points
  private feet: [Foot, Foot] = [newFoot(), newFoot()]; private feetInit = false;
  private swivel = [0, 0];        // smoothed elbow clearance, racket arm / free arm
  private toss = 0; private tossY = 0;
  private lookAt = v3(); private lookInit = false;
  private body = new Body(); private body2 = new Body();
  private tmpF = v3();
  readonly pose: HumanPose;
  /** racket pose (blade centre, handle direction, forehand-rubber normal) in world space */
  readonly racket = { center: v3(), tip: v3(), normal: v3() };

  // ---- what makes a body look alive
  private acc = v3(); private lastVel = v3();     // smoothed acceleration of the body
  private sway = { b: 0, bv: 0, l: 0, lv: 0 };     // the trunk follows the legs like a mass on a spring
  private runW = 0; private arms = 0;             // running: 0..1, and the swing of the arms
  private load = 0;                               // weight on the standing leg while the other one steps
  private breathT = 0; private slump = 0;
  private vary = [0, 0, 0]; private strokes = 0;  // no two strokes are exactly alike
  private sig: number[];                          // personal habits: depth of the stance, lean, rhythm
  /** 0..1 how far into the celebration the body is (the face follows it) */
  cheerW = 0;

  constructor(public dims: HumanDims, public hand: 1 | -1, private seed = 1) {
    this.sig = [1, 2, 3, 4].map(i => this.rand(i));
    this.pose = {
      pelvis: v3(), chest: v3(), head: v3(), pelvisFwd: v3(), chestFwd: v3(), headFwd: v3(),
      shoulderL: v3(), elbowL: v3(), wristL: v3(), shoulderR: v3(), elbowR: v3(), wristR: v3(),
      palmL: v3(), palmR: v3(), handDirL: v3(), handDirR: v3(),
      hipL: v3(), kneeL: v3(), ankleL: v3(), toeL: v3(), hipR: v3(), kneeR: v3(), ankleR: v3(), toeR: v3(),
      gripR: this.hand === 1, gripL: this.hand === -1,
    };
    this.keyOf(RELAX, 'fh', this.cur);
  }

  /** repeatable random number in -1..1 */
  private rand(i: number) { const x = Math.sin((this.seed % 9973) * 12.9898 + i * 78.233) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; }
  private get s() { return this.dims.height / 1.78; }
  /** Stroke the body is showing right now (tests and the lesson read this). */
  get showing(): Wing | null { return this.plan?.wing ?? null; }

  // ---------------------------------------------------------------- frames
  private L2W(x: number, y: number, z: number, root: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    return out.set(root.x + this.R.x * x * this.hand + this.F.x * z, y, root.z + this.R.z * x * this.hand + this.F.z * z);
  }
  private D2W(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.R.x * x * this.hand + this.F.x * z, y, this.R.z * x * this.hand + this.F.z * z);
  }
  /** stance-frame direction (turned by yaw) -> world */
  private S2W(x: number, y: number, z: number, yaw: number, out: THREE.Vector3): THREE.Vector3 {
    rotY(x, y, z, yaw, out); return this.D2W(out.x, out.y, out.z, out);
  }
  private W2D(p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    return out.set((p.x * this.R.x + p.z * this.R.z) * this.hand, p.y, p.x * this.F.x + p.z * this.F.z);
  }

  // ---------------------------------------------------------------- key positions -> channels

  /** Trunk and shoulders for a set of channel values. */
  private solveBody(k: ArrayLike<number>, yaw: number, root: THREE.Vector3, B: Body, legs: number) {
    const d = this.dims, s = this.s;
    this.S2W(0, 0, 1, yaw + k[C.hip], B.pf).normalize();
    this.S2W(0, 0, 1, yaw + k[C.chest], B.cf).normalize();
    B.psi = yaw + k[C.chest];
    // the trunk leans over the feet, not simply where the chest points
    const lean = k[C.lean] * DEG, bend = k[C.bend] * DEG;
    const ld = this.S2W(0, 0, 1, yaw + k[C.chest] * 0.45, _a).normalize();
    const cr = _b.crossVectors(B.cf, UP).normalize();
    const sh = this.S2W(k[C.shift] * 0.15 * s, 0, -k[C.shift] * 0.07 * s, yaw, _c);
    B.pelvis.copy(root).add(sh).addScaledVector(ld, -Math.sin(lean) * 0.13 * s).setY(d.pelvisY - k[C.drop] * s);
    if (legs >= 0) {
      // never higher than the legs can reach (the hips sink smoothly as the stance widens)
      const L = (d.thigh + d.shin) * 0.985; let top = B.pelvis.y;
      for (const f of this.feet) {
        const hx = Math.max(0, Math.hypot(f.pos.x - B.pelvis.x, f.pos.z - B.pelvis.z) - d.hipHalfWidth);
        top = Math.min(top, Math.sqrt(Math.max(0.02, L * L - hx * hx)) + d.ankleY + f.pos.y * 0.6);
      }
      this.sag += (B.pelvis.y - top - this.sag) * (1 - Math.exp(-legs * 24));
      B.pelvis.y -= this.sag;
    }
    B.axis.copy(UP).multiplyScalar(Math.cos(lean)).addScaledVector(ld, Math.sin(lean)).addScaledVector(cr, Math.sin(bend) * this.hand).normalize();
    B.chest.copy(B.pelvis).addScaledVector(B.axis, d.spine);
    // the shoulder line tips with the trunk
    const across = _d.copy(cr).addScaledVector(B.axis, -cr.dot(B.axis)).normalize();
    B.shR.copy(B.chest).addScaledVector(across, d.shoulderHalfWidth * this.hand).addScaledVector(B.axis, -d.shoulderDrop);
    B.shF.copy(B.chest).addScaledVector(across, -d.shoulderHalfWidth * this.hand).addScaledVector(B.axis, -d.shoulderDrop);
  }

  /** hand position (world) -> shoulder angles and extension, in the chest's own heading */
  private toArm(hand: THREE.Vector3, shoulder: THREE.Vector3, psi: number, k: Float64Array, i: number) {
    const w = this.W2D(_e.subVectors(hand, shoulder), _q);
    const L = w.length() || 1e-6;
    const p = rotY(w.x, w.y, w.z, -psi, _q);
    let az = Math.atan2(p.x, p.z) / DEG;
    // keep the angle on one branch: a hand reaches behind the body on its own side, never across the back
    if (i === C.az && az < -150) az += 360; else if (i === C.faz && az > 150) az -= 360;
    k[i] = az; k[i + 1] = Math.asin(clamp(p.y / L, -1, 1)) / DEG; k[i + 2] = L / (this.dims.upperArm + this.dims.forearm);
  }
  private fromArm(k: ArrayLike<number>, i: number, shoulder: THREE.Vector3, psi: number, out: THREE.Vector3): THREE.Vector3 {
    const L = clamp(k[i + 2], 0.3, 0.985) * (this.dims.upperArm + this.dims.forearm), az = k[i] * DEG, el = k[i + 1] * DEG;
    return this.S2W(Math.sin(az) * Math.cos(el) * L, Math.sin(el) * L, Math.cos(az) * Math.cos(el) * L, psi, out).add(shoulder);
  }

  /** Channel values of a key position (its racket hand comes from `hand`, or stays open for the contact solve). */
  private keyOf(q: KF, wing: Wing, out: Float64Array): Float64Array {
    const s = this.s, R0 = this.R.lengthSq() ? null : (this.R.set(1, 0, 0), this.F.set(0, 0, -1));
    out[C.hip] = q.hip; out[C.chest] = q.chest; out[C.drop] = q.drop; out[C.lean] = q.lean; out[C.bend] = q.bend ?? 0; out[C.shift] = q.shift; out[C.heel] = q.heel ?? 0;
    const n = (v: V) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
    [out[C.px], out[C.py], out[C.pz]] = n(q.pole);
    const o = _h.set(0, 0, 0), B = this.body2;
    this.solveBody(out, 0, o, B, -1);
    const h = q.hand ?? READY.hand!;
    this.toArm(this.D2W(h[0] * s, h[1] * s, h[2] * s, _t), B.shR, B.psi, out, C.az);
    this.toArm(this.D2W(q.free[0] * s, q.free[1] * s, q.free[2] * s, _t), B.shF, B.psi, out, C.faz);
    this.ik(B.shR, this.fromArm(out, C.az, B.shR, B.psi, _t), this.S2W(out[C.px], out[C.py], out[C.pz], B.psi, _a), 0, this.wEl, this.wWr);
    this.wristAngles(q, wing, 0, B.shR, this.wEl, this.wWr, out);
    void R0;
    return out;
  }

  // ---------------------------------------------------------------- per frame

  update(a: Athlete, m: MatchEngine, time: number): void {
    const dt = clamp(time - this.lastT, 0, 0.1); this.lastT = time;
    this.F.set(0, 0, -a.side); this.R.set(a.side, 0, 0);
    const s = this.s, d = this.dims;

    // ---- where the body stands
    const tx = a.pos.x, tz = a.pos.z;
    const base = this.tmpF;
    // the engine places players instantly between points; the body walks there instead
    if (!this.rootInit) { this.root.set(tx, 0, tz); this.prevRoot.copy(this.root); this.lastPos.set(tx, 0, tz); this.rootInit = true; }
    const jx = tx - this.lastPos.x, jz = tz - this.lastPos.z;
    if (Math.hypot(jx, jz) > 0.03 + 6 * dt) { this.tele.x -= jx; this.tele.z -= jz; }
    this.lastPos.set(tx, 0, tz);
    for (const ax of ['x', 'z'] as const) { const w = 3.6, x = this.tele[ax], v = this.teleV[ax], e = Math.exp(-w * dt), q = (v + w * x) * dt; this.tele[ax] = (x + q) * e; this.teleV[ax] = (v - w * q) * e; }
    base.set(tx + this.tele.x, 0, tz + this.tele.z);

    this.choosePlan(a, m, time);
    const pl = this.plan;

    // ---- slide the stance so the ball meets the racket at the technique's distance
    let ox = 0, oz = 0;
    if (pl && time < pl.tc + pl.follow * 0.6) {
      const des = this.S2W(pl.at[0] * s, 0, pl.at[1] * s, pl.yaw, _a);
      const left = Math.max(0, pl.tc - time);
      const bx = a.intent?.body && !pl.committed ? a.intent.body.x : tx + a.vel.x * Math.min(left, 0.12), bz = a.intent?.body && !pl.committed ? a.intent.body.z : tz + a.vel.z * Math.min(left, 0.12);
      ox = pl.ball.x - des.x - bx; oz = pl.ball.z - des.z - bz;
      const l = Math.hypot(ox, oz); if (l > 0.6) { ox *= 0.6 / l; oz *= 0.6 / l; }
      const zMin = TABLE.halfL + 0.24 * s; // legs and hips stay behind the end line
      if ((bz + oz) * a.side < zMin) oz = zMin * a.side - bz;
      if (time < pl.tPrep) { ox = 0; oz = 0; }
    } else if (!pl && m.server === a && m.phase === 'serveWait') {
      const st = serveKF(a.serveStyle), des = this.S2W(st.at[0] * s, 0, st.at[1] * s, st.yaw, _a);
      ox = m.ball.p.x - des.x - tx; oz = m.ball.p.z - des.z - tz;
    }
    {
      const left = pl ? pl.tc - time : 1, w = clamp(4.2 / Math.max(0.12, left), 8, 17); // arrives by contact, relaxes afterwards
      for (const ax of ['x', 'z'] as const) {
        const t = ax === 'x' ? ox : oz, x = this.off[ax] - t, v = this.offV[ax], e = Math.exp(-w * dt), q = (v + w * x) * dt;
        this.off[ax] = t + (x + q) * e; this.offV[ax] = (v - w * q) * e;
      }
    }
    this.root.set(base.x + this.off.x, 0, base.z + this.off.z);
    if (dt > 1e-5) { const k = 1 - Math.exp(-dt * 25); this.rootVel.x += ((this.root.x - this.prevRoot.x) / dt - this.rootVel.x) * k; this.rootVel.z += ((this.root.z - this.prevRoot.z) / dt - this.rootVel.z) * k; }
    this.prevRoot.copy(this.root);
    if (dt > 1e-5) {
      const k = 1 - Math.exp(-dt * 16);
      this.acc.x += ((this.rootVel.x - this.lastVel.x) / dt - this.acc.x) * k; this.acc.z += ((this.rootVel.z - this.lastVel.z) / dt - this.acc.z) * k;
      this.lastVel.copy(this.rootVel);
    }
    const cheer = time - a.cheerT, cheering = cheer >= 0 && cheer < CHEER_TIME;
    this.cheerW += ((cheering ? 1 : 0) - this.cheerW) * (1 - Math.exp(-dt * (cheering ? 9 : 5)));

    // ---- stance yaw follows the plan
    const yawT = pl ? (time >= pl.tPrep && time < pl.tEnd - 0.12 ? pl.yaw : 0) : this.yawHold;
    { const w = this.cheerW > 0.03 ? 6.5 : 11, x = this.yaw - yawT, e = Math.exp(-w * dt), q = (this.yawV + w * x) * dt; this.yaw = yawT + (x + q) * e; this.yawV = (this.yawV - w * q) * e; }

    if (pl && time < pl.tc) this.aimContact(pl, a, time);

    // ---- read the curves
    const k = this.cur;
    for (let c = 0; c < C.N; c++) {
      const y = this.curves[c].at(time);
      if (dt > 1e-5) this.vel[c] = (y - k[c]) / dt;
      k[c] = y;
    }

    // ---- living details: bouncing on the toes while waiting, walking sway, split step
    const waiting = !pl || time < pl.tPrep;
    const alive = m.phase === 'rally' || m.phase === 'serveWait' || m.phase === 'toss';
    this.calm += ((waiting && alive ? 1 : 0) - this.calm) * (1 - Math.exp(-dt * 7));
    const speed = Math.hypot(this.rootVel.x, this.rootVel.z);
    this.walk += ((!alive && speed > 0.25 ? 1 : 0) - this.walk) * (1 - Math.exp(-dt * 6));
    const K = this.key; K.set(k);
    const serving = m.server === a && m.phase !== 'rally', sg = this.sig;
    const amp = this.calm * (a.still ? 0 : serving ? 0.15 : 1), bt = time * (1 + sg[2] * 0.1) + a.idx * 2;
    // on the toes: never quite the same bounce twice
    K[C.drop] += amp * 0.012 * Math.sin(bt * 11) * (0.75 + 0.35 * Math.sin(bt * 1.7));
    K[C.shift] += amp * 0.12 * Math.sin(bt * 5.5) + this.walk * 0.25 * Math.sin(time * 7);
    K[C.drop] += this.calm * 0.014 * sg[0]; K[C.lean] += this.calm * 2.5 * sg[1];
    // slow drift of the weight: nobody stands like a statue
    const idle = 1 - this.runW;
    K[C.shift] += idle * (pl ? 0 : 0.05) * (Math.sin(time * 0.83 + sg[0] * 9) + 0.6 * Math.sin(time * 1.37 + sg[1] * 9));
    // momentum: the trunk leans into a start, swings on when the feet brake, and settles
    {
      const v = this.W2D(this.rootVel, _a), g = this.W2D(this.acc, _b), w = this.sway;
      const tb = clamp(v.x * 1.1 + g.x * 0.34, -8, 8), tl = clamp(v.z * 0.7 + g.z * 0.3, -6, 7);
      for (let i = 0, n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n; i < n; i++) {
        w.bv += ((tb - w.b) * 180 - w.bv * 15) * h; w.b += w.bv * h;
        w.lv += ((tl - w.l) * 180 - w.lv * 15) * h; w.l += w.lv * h;
      }
      K[C.bend] += w.b; K[C.lean] += w.l;
    }
    // running: the hips rise as the feet come together, the arms swing against the legs
    {
      const f0 = this.feet[0], f1 = this.feet[1], wide = Math.hypot(f0.pos.x - f1.pos.x, f0.pos.z - f1.pos.z) / s;
      this.runW += ((this.gaitOn ? 1 : 0) - this.runW) * (1 - Math.exp(-dt * 10));
      this.arms += (Math.sin(this.gait * Math.PI * 2) * this.runW - this.arms) * (1 - Math.exp(-dt * 16));
      this.load += ((f0.stepping ? 1 : 0) - (f1.stepping ? 1 : 0) - this.load) * (1 - Math.exp(-dt * 13));
      K[C.drop] -= this.runW * 0.05 * (1 - clamp((wide - 0.25) / 0.45, 0, 1));
      K[C.shift] += this.load * 0.24 * idle;
      const q = this.arms * this.calm, open = this.runW * this.calm * clamp((wide - 0.3) / 0.5, 0, 1);
      K[C.faz] += 16 * q; K[C.fel] += 9 * open + 3 * q; K[C.fr] += 0.06 * open;
      K[C.az] -= 9 * q; K[C.el] += 4 * open; K[C.chest] += 5 * q; K[C.hip] -= 3 * q;
    }
    if (this.walk > 0.01) { const sw = Math.sin(time * 7) * 9 * this.walk; K[C.az] += sw; K[C.faz] += sw; K[C.chest] += sw * 0.3; }
    // a lost point shows for a moment
    const lp = m.points[m.points.length - 1], lost = !a.still && !alive && !!lp && lp.winner !== a.idx;
    this.slump += ((lost ? 1 : 0) - this.slump) * (1 - Math.exp(-dt * 3));
    K[C.lean] += 7 * this.slump; K[C.drop] += 0.015 * this.slump;
    if (this.cheerW > 0.01) {
      // three pumps of the fists; knees and trunk go with them
      const u = (cheer - 0.4) / 0.42, e = u > 0 && u < 3 ? Math.pow(0.5 - 0.5 * Math.cos(u * Math.PI * 2), 1.4) * (1 - 0.15 * Math.floor(u)) * this.cheerW : 0;
      K[C.fel] -= 34 * e; K[C.fr] -= 0.06 * e; K[C.el] -= 22 * e; K[C.r] -= 0.04 * e;
      K[C.drop] += 0.05 * e; K[C.lean] += 8 * e; K[C.chest] += 7 * e;
    }
    const oa = m.athletes[1 - a.idx], opp = oa.swing ?? oa.lastSwing;
    if (opp && m.phase === 'rally' && opp.tContact !== this.hopKey && time > opp.tContact - 0.05 && time < opp.tContact + 0.1) { this.hopKey = opp.tContact; if (waiting && !a.still) this.hopT = time; }
    const th = time - this.hopT, sq = (x: number) => { const q = Math.sin(Math.PI * clamp(x, 0, 1)); return q * q; };
    const hop = 0.032 * s * sq(th / 0.2);          // unweight ...
    K[C.drop] += 0.045 * sq((th - 0.14) / 0.3);    // ... land and load

    for (const c of EXTRA) this.extra[c] = K[c] - k[c];

    // ---- feet, then the trunk on top of them
    this.updateFeet(a, m, dt, time);
    const B = this.body;
    this.solveBody(K, this.yaw, this.root, B, dt);
    // breathing: slow at rest, deeper and faster when tired
    this.breathT += dt * (1.7 + 2.6 * (1 - a.stamina));
    const air = Math.sin(this.breathT) * (0.0035 + 0.006 * (1 - a.stamina)) * s * (pl ? 0.3 : 1);
    for (const q of [B.shR, B.shF]) { q.y += air; q.addScaledVector(B.cf, air * 0.5); }
    if (hop > 0) { for (const q of [B.pelvis, B.chest, B.shR, B.shF]) q.y += hop; }
    const P = this.pose;
    P.pelvis.copy(B.pelvis); P.chest.copy(B.chest); P.pelvisFwd.copy(B.pf); P.chestFwd.copy(B.cf);
    this.legs(P, B, k[C.heel], dt);
    this.headPose(a, m, time, dt, P, B);
    this.racketArm(P, B, K, pl, time, dt);
    this.freeArm(a, m, P, B, K, dt);
  }

  private D2F(v: { x: number; z: number }) { return v.x * this.F.x + v.z * this.F.z; }

  // ---------------------------------------------------------------- choosing what to do

  private choosePlan(a: Athlete, m: MatchEngine, time: number) {
    const sw = a.swing, it = a.intent;
    let next: Plan | null = null;
    const serverNow = m.server === a;
    if (sw && sw.stroke === 'serve') next = this.servePlan(a, m, sw.tContact, true);
    else if (serverNow && m.phase === 'toss' && !sw) {
      const t = m.idealServeStrikeTime();
      next = this.servePlan(a, m, Math.max(time + 0.02, (t ?? time) + STROKES.serve.lead), false);
    } else if (sw) next = this.strokePlan(sw.stroke, sw.wing, sw.tContact, sw.aimPoint ?? m.ball.p, true);
    else if (it && (m.phase !== 'rally' || m.lastHitter !== a.idx) && it.tContact > time - 0.25) next = this.strokePlan(it.stroke, it.wing, it.tContact, it.ball, false);

    // prepared, but the swing never came: let the ball go and recover instead of playing an air shot
    if (next && next.kind === 'stroke' && !next.committed && time > next.tc - next.fwd + 0.02) next = null;

    const old = this.plan;
    if (next) {
      const same = old && old.key === next.key && Math.abs(old.tc - next.tc) < 0.035 && time < old.tc + 0.01;
      if (same) {
        old.ball.copy(next.ball); old.committed = old.committed || next.committed;
        if (Math.abs(old.tc - next.tc) > 1e-4) this.retime(old, next.tc);
        return;
      }
      if (old && old.committed && old.key === next.key && Math.abs(old.tc - next.tc) < 0.05) return; // follow-through of the same swing
      this.start(next, time);
      return;
    }
    // no stroke to prepare: finish the current one, then settle
    const cheering = time - a.cheerT < CHEER_TIME;
    if (old) {
      if (old.committed && time < (cheering ? old.tc + old.follow : old.tEnd)) return;
      this.plan = null; this.idleKey = '';
    }
    const live = m.phase === 'serveWait' || m.phase === 'toss' || m.phase === 'rally';
    if (cheering) {
      this.settle('cheer', CHEER, 'fh', 0.38, time);
      this.yawHold = a.side === 1 ? 142 * this.hand : 18; // toward the bench and the camera, the far player across the table
    } else if (serverNow && m.phase === 'serveWait') {
      const st = serveKF(a.serveStyle);
      this.settle('hold:' + a.serveStyle, st.hold, st.wing, 0.55, time);
      this.yawHold = st.yaw;
    } else if (live) this.settle(m.phase === 'rally' ? 'ready' : 'receive', m.phase === 'rally' ? READY : RECEIVE, 'fh', m.phase === 'rally' ? 0.32 : 0.6, time);
    else this.settle('relax', RELAX, 'fh', 0.8, time);
  }
  private yawHold = 0;

  private strokePlan(stroke: StrokeType, wing: Wing, tc: number, ball: { x: number; y: number; z: number }, committed: boolean): Plan {
    const q = strokeKF(stroke, wing), lead = STROKES[stroke].lead;
    const fwd = Math.min(q.fwd, lead - 0.012);
    return { key: stroke + wing, kind: 'stroke', tc, ball: v3().set(ball.x, ball.y, ball.z), committed, back: q.back, contact: q.contact, finish: q.finish, fwd, follow: q.follow, at: q.at, yaw: q.yaw, feet: q.feet, wing,
      tPrep: tc - fwd - 0.46, tEnd: tc + q.follow + 0.34, ci: 0 };
  }
  private servePlan(a: Athlete, m: MatchEngine, tc: number, committed: boolean): Plan {
    const st = serveKF(a.serveChoice?.style ?? a.serveStyle), b = m.ball, dtc = Math.max(0, tc - m.time);
    // the ball drops almost straight down onto the racket
    const y = m.phase === 'toss' ? b.p.y + b.v.y * dtc - 0.5 * PHYS.g * dtc * dtc : SURFACE_Y + SERVE_CONTACT_H[a.serveChoice?.length ?? 'short'];
    return { key: 'serve' + (a.serveChoice?.style ?? a.serveStyle), kind: 'serve', tc, ball: v3().set(b.p.x + b.v.x * dtc, y, b.p.z + b.v.z * dtc), committed, back: st.back, contact: st.contact, finish: st.finish,
      fwd: Math.min(st.fwd, STROKES.serve.lead - 0.008), follow: st.follow, at: st.at, yaw: st.yaw, feet: st.feet, wing: st.wing, tPrep: -1e9, tEnd: tc + st.follow + 0.4, ci: 0 };
  }

  /** Lay out the curves of a stroke, starting from the pose and speed the body has now. */
  private start(p: Plan, now: number) {
    const same = this.plan?.key === p.key && this.plan.committed === false; // the same stroke, better timed
    this.plan = p; this.idleKey = '';
    const kb = this.keyOf(p.back, p.wing, new Float64Array(C.N)), kc = this.keyOf(p.contact, p.wing, new Float64Array(C.N)), kf = this.keyOf(p.finish, p.wing, new Float64Array(C.N));
    const kr = this.keyOf(READY, 'fh', new Float64Array(C.N));
    // little time (a fast counter): shorten the backswing instead of rushing a full one
    const room = p.tc - p.fwd - now, amp = p.kind === 'serve' ? 1 : clamp(0.35 + room / 0.42, 0.45, 1);
    if (amp < 1) for (let c = 0; c < C.N; c++) kb[c] = lerp(lerp(kr[c], kc[c], 0.35), kb[c], amp);
    // a person never repeats a stroke exactly: backswing and finish differ a little, the contact does not
    if (p.kind === 'stroke') {
      if (!same) { this.strokes++; this.vary = [0, 1, 2].map(i => this.rand(this.strokes * 3 + i + 10)); }
      const kb1 = 1 + 0.07 * this.vary[0] + 0.05 * this.sig[3], kf1 = 1 + 0.09 * this.vary[1] + 0.05 * this.sig[2];
      for (let c = 0; c < C.N; c++) if (c < C.px || c > C.dev) { kb[c] = kc[c] + (kb[c] - kc[c]) * kb1; kf[c] = kc[c] + (kf[c] - kc[c]) * kf1; }
    }
    const tb = p.tc - p.fwd, wait = p.kind === 'stroke' && p.tPrep - now > 0.12;
    for (let c = 0; c < C.N; c++) {
      const cv = this.curves[c];
      cv.reset(now, this.cur[c], this.vel[c]);
      if (wait) cv.add(Math.min(p.tPrep, now + 0.4), kr[c]);
      if (wait && p.tPrep > now + 0.4) cv.add(p.tPrep, kr[c]);
      // no time left for a backswing: straight to the ball from wherever the arm and body are
      if (tb - now > 0.09) cv.add(Math.max(now + 0.05, tb + LAG_BACK[c]), kb[c]);
      p.ci = cv.hit = cv.t.length;
      cv.add(p.tc, kc[c]);
      cv.add(p.tc + p.follow + LAG_FIN[c], kf[c]);
      cv.add(p.tc + p.follow + 0.05 + LAG_FIN[c] * 0.5, kf[c]);
      cv.add(p.tEnd, kr[c]);
      cv.tangents();
    }
  }
  private retime(p: Plan, tc: number) {
    const dt = tc - p.tc;
    for (const cv of this.curves) { for (let i = p.ci; i < cv.t.length; i++) cv.t[i] += dt; if (cv.t[p.ci] <= cv.t[p.ci - 1]) cv.t[p.ci - 1] = Math.max(cv.t[p.ci - 2] + 0.002, cv.t[p.ci] - 0.01); cv.tangents(); }
    p.tc = tc; p.tEnd += dt;
  }
  private settle(key: string, q: KF, wing: Wing, dur: number, now: number) {
    if (this.idleKey === key) return;
    this.idleKey = key; this.yawHold = 0;
    const k = this.keyOf(q, wing, new Float64Array(C.N));
    for (let c = 0; c < C.N; c++) { const cv = this.curves[c]; cv.reset(now, this.cur[c], this.vel[c]); cv.add(now + dur, k[c]); cv.tangents(); }
  }

  /** Put the contact key exactly where the ball will be, given where the body will stand. */
  private aimContact(p: Plan, a: Athlete, time: number) {
    const left = p.tc - time, kc = this.key;
    for (let c = 0; c < C.N; c++) kc[c] = this.curves[c].v[p.ci];
    // the root at contact: the planned spot while there is time, the actual one as it approaches
    const root = _h.copy(this.root).addScaledVector(this.rootVel, left);
    {
      const des = this.S2W(p.at[0] * this.s, 0, p.at[1] * this.s, p.yaw, _a);
      const w = smooth((left - 0.03) / 0.2);
      root.x = lerp(root.x, p.ball.x - des.x, w); root.z = lerp(root.z, p.ball.z - des.z, w);
      const zMin = TABLE.halfL + 0.24 * this.s; if (root.z * a.side < zMin) root.z = zMin * a.side;
    }
    const rootC = this.aimRoot.copy(root), yaw = lerp(this.yaw, p.yaw, smooth(left / 0.15));
    // bend the knees and lean a little more for low balls, stand taller for high ones
    const base = p.kind === 'serve' ? this.serveRefY : 1.0, dy = clamp(p.ball.y - base * this.s, -0.35, 0.5);
    kc[C.drop] = p.contact.drop - clamp(dy * 0.28, -0.07, 0.07); kc[C.lean] = p.contact.lean - clamp(dy * 22, -7, 9);
    const B = this.bodyAt(kc, yaw, rootC);
    const wrist = this.wristFor(kc, B, p.ball, yaw, _t, p);
    // too far even for a long arm: the trunk goes with it
    const reach = (this.dims.upperArm + this.dims.forearm) * 0.96, dist = wrist.distanceTo(B.shR);
    if (dist > reach) { kc[C.lean] += clamp((dist - reach) * 55, 0, 14); this.bodyAt(kc, yaw, rootC); this.wristFor(kc, B, p.ball, yaw, _t, p); }
    this.toArm(_t, B.shR, B.psi, kc, C.az);
    for (const c of [C.az, C.el, C.r, C.drop, C.lean, C.roll, C.flex, C.dev]) { const cv = this.curves[c]; cv.v[p.ci] = kc[c]; cv.tangents(); }
  }
  private aimRoot = v3(); private extra = new Float64Array(C.N); private aimK = new Float64Array(C.N);
  /** the body at contact as it will really be: with the live additions and the hips lowered by a wide stance */
  private bodyAt(kc: Float64Array, yaw: number, root: THREE.Vector3): Body {
    const k = this.aimK, B = this.body2; k.set(kc);
    for (const c of EXTRA) k[c] += this.extra[c];
    this.solveBody(k, yaw, root, B, -1);
    for (const q of [B.pelvis, B.chest, B.shR, B.shF]) q.y -= this.sag;
    return B;
  }
  private serveRefY = 0.95;

  /** Wrist position that puts the blade centre on `ball`; writes the wrist angles that come closest to the
   *  technique's racket direction into `k`. */
  private wristFor(k: Float64Array, B: Body, ball: THREE.Vector3, yaw: number, out: THREE.Vector3, p: Plan): THREE.Vector3 {
    const el = this.wEl, wr = this.wWr, h = this.wH, n = this.wN, t = this.wT;
    this.S2W(p.contact.tip[0], p.contact.tip[1], p.contact.tip[2], yaw, t).normalize(); out.copy(ball).addScaledVector(t, -0.2 * this.s);
    for (let i = 0; i < 12; i++) {
      this.ik(B.shR, out, this.S2W(k[C.px], k[C.py], k[C.pz], B.psi, _a), 0, el, wr);
      this.wristAngles(p.contact, p.wing, yaw, B.shR, el, wr, k);
      this.orient(k, B.shR, el, wr, h, n, t);
      // move the wrist by the blade's remaining distance to the ball (damped: the wrist limits make this non-linear)
      const err = _q.copy(wr).addScaledVector(t, BLADE_FROM_GRIP).addScaledVector(h, this.dims.handToGrip).addScaledVector(n, PALM_OFFSET * this.s).sub(ball);
      if (err.lengthSq() < 1e-6) break;
      out.copy(wr).addScaledVector(err, i < 4 ? -0.8 : -0.5);
    }
    return out;
  }
  private wEl = v3(); private wWr = v3(); private wH = v3(); private wN = v3(); private wT = v3();

  // ---------------------------------------------------------------- arms

  /** Two-bone IK. `turn` swings the elbow around the shoulder-wrist line (rad). */
  private ik(root: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3, turn: number, mid: THREE.Vector3, end: THREE.Vector3) {
    const l1 = this.dims.upperArm, l2 = this.dims.forearm;
    const ax = _c.subVectors(target, root); let dist = ax.length() || 1e-6; ax.multiplyScalar(1 / dist);
    dist = clamp(dist, 0.17 * this.s, (l1 + l2) * 0.99); // the elbow neither folds flat nor locks straight
    const aa = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), hh = Math.sqrt(Math.max(0, l1 * l1 - aa * aa));
    const p = _d.copy(pole).addScaledVector(ax, -pole.dot(ax));
    if (p.lengthSq() < 1e-6) p.set(0, -1, 0).addScaledVector(ax, ax.y);
    p.normalize();
    if (turn) p.applyAxisAngle(ax, turn);
    mid.copy(root).addScaledVector(ax, aa).addScaledVector(p, hh);
    end.copy(root).addScaledVector(ax, dist);
  }

  /** Forearm axis and neutral palm direction (thumb up, "handshake") of the racket arm. */
  private foreFrame(sh: THREE.Vector3, el: THREE.Vector3, wr: THREE.Vector3, f: THREE.Vector3, neutral: THREE.Vector3) {
    f.subVectors(wr, el).normalize();
    neutral.crossVectors(_b.subVectors(el, sh), f).multiplyScalar(-this.hand).normalize();
  }

  /** Forearm roll and wrist angles that bring the racket closest to a key position, within human range. */
  private wristAngles(q: KF, wing: Wing, yaw: number, sh: THREE.Vector3, el: THREE.Vector3, wr: THREE.Vector3, out: Float64Array) {
    const f = this.oF, n0 = this.oN, sg = wing === 'fh' ? 1 : -1; // the forehand rubber lies on the palm side
    this.foreFrame(sh, el, wr, f, n0);
    const t = this.S2W(q.tip[0], q.tip[1], q.tip[2], yaw, this.oT).normalize(), n = this.S2W(q.face[0] * sg, q.face[1] * sg, q.face[2] * sg, yaw, this.oP);
    n.addScaledVector(t, -n.dot(t)).normalize();
    const h = _h.copy(t).applyAxisAngle(n, this.hand * GRIP_ANGLE);
    const p = _c.copy(n).addScaledVector(f, -n.dot(f));
    if (p.lengthSq() < 1e-4) p.copy(n0);
    p.normalize();
    const roll = soft(Math.atan2(_d.crossVectors(n0, p).dot(f), n0.dot(p)), 88 * DEG, 14 * DEG);
    p.copy(n0).applyAxisAngle(f, roll);
    const b0 = _d.crossVectors(f, p), ca = h.dot(f), cb = h.dot(p), cc = h.dot(b0);
    out[C.roll] = roll / DEG * this.hand;
    out[C.flex] = soft(Math.atan2(cb, Math.max(ca, 0.05)), 50 * DEG, 12 * DEG) / DEG;
    out[C.dev] = soft(Math.atan2(cc, Math.hypot(Math.max(ca, 0), cb)), 26 * DEG, 8 * DEG) / DEG * this.hand;
  }
  private oF = v3(); private oN = v3(); private oT = v3(); private oP = v3();

  /** Hand direction h, palm normal n and racket axis t from the wrist angles. */
  private orient(k: ArrayLike<number>, sh: THREE.Vector3, el: THREE.Vector3, wr: THREE.Vector3, h: THREE.Vector3, n: THREE.Vector3, t: THREE.Vector3) {
    const f = this.oF, n0 = this.oN, flex = k[C.flex] * DEG, dev = k[C.dev] * DEG * this.hand;
    this.foreFrame(sh, el, wr, f, n0);
    n0.applyAxisAngle(f, k[C.roll] * DEG * this.hand);
    const b0 = _d.crossVectors(f, n0);
    h.copy(f).multiplyScalar(Math.cos(dev) * Math.cos(flex)).addScaledVector(n0, Math.cos(dev) * Math.sin(flex)).addScaledVector(b0, Math.sin(dev)).normalize();
    n.copy(n0).multiplyScalar(Math.cos(flex)).addScaledVector(f, -Math.sin(flex));
    n.addScaledVector(h, -n.dot(h)).normalize();
    t.copy(h).applyAxisAngle(n, -this.hand * GRIP_ANGLE).normalize();
  }

  private racketArm(P: HumanPose, B: Body, K: Float64Array, pl: Plan | null, time: number, dt: number) {
    const R = this.hand === 1, sh = R ? P.shoulderR : P.shoulderL, el = R ? P.elbowR : P.elbowL, wr = R ? P.wristR : P.wristL;
    const h = R ? P.handDirR : P.handDirL, palm = R ? P.palmR : P.palmL, r = this.racket;
    sh.copy(B.shR);
    const w = this.fromArm(K, C.az, B.shR, B.psi, _t);
    // solid body: keep the hand and the blade out of the trunk, thighs, head and table
    const near = pl && pl.kind === 'stroke' ? 1 - smooth(1 - Math.abs(time - pl.tc) / 0.05) : 1; // at contact the ball decides
    const target = this.armT.copy(w);
    if (near > 0) {
      for (let i = 0; i < 2; i++) {
        this.clear(target, 0.062 * this.s, B, P);
        this.ik(sh, target, this.S2W(K[C.px], K[C.py], K[C.pz], B.psi, this.poleV), this.swivel[0], el, wr);
        this.orient(K, sh, el, wr, h, palm, r.tip);
        const c = _q.copy(wr).addScaledVector(h, this.dims.handToGrip).addScaledVector(palm, PALM_OFFSET * this.s).addScaledVector(r.tip, BLADE_FROM_GRIP);
        const c0 = this.wT.copy(c);
        this.clear(c, 0.07, B, P); this.offTable(c, r.tip, palm);
        target.add(c.sub(c0));
      }
      target.lerpVectors(w, target, near);
    }
    const pole = this.S2W(K[C.px], K[C.py], K[C.pz], B.psi, this.poleV);
    this.elbowClear(0, sh, target, pole, B, el, wr, dt);
    this.orient(K, sh, el, wr, h, palm, r.tip);
    r.normal.copy(palm);
    r.center.copy(wr).addScaledVector(h, this.dims.handToGrip).addScaledVector(palm, PALM_OFFSET * this.s).addScaledVector(r.tip, BLADE_FROM_GRIP);
    P.gripR = R; P.gripL = !R;
  }
  private armT = v3(); private poleV = v3();

  private freeArm(a: Athlete, m: MatchEngine, P: HumanPose, B: Body, K: Float64Array, dt: number) {
    const R = this.hand === 1, sh = R ? P.shoulderL : P.shoulderR, el = R ? P.elbowL : P.elbowR, wr = R ? P.wristL : P.wristR;
    const h = R ? P.handDirL : P.handDirR, palm = R ? P.palmL : P.palmR, ball = m.ball.p;
    sh.copy(B.shF);
    const w = this.fromArm(K, C.faz, B.shF, B.psi, this.armT);
    // the serving hand: flat open palm under the ball, lifting it into the toss
    const holds = m.server === a && (m.phase === 'serveWait' || (m.phase === 'toss' && m.ball.v.y > 0.6));
    this.toss += ((holds ? 1 : 0) - this.toss) * (1 - Math.exp(-dt * (holds ? 9 : 7)));
    if (m.phase === 'serveWait') this.tossY = ball.y; else if (holds) this.tossY = Math.min(ball.y, this.tossY + dt * 1.7);
    const hs = this.dims.handToGrip * 1.5;
    if (this.toss > 0.01) {
      const under = _q.set(ball.x, this.tossY - 0.032, ball.z);
      const dir = _e.subVectors(under, sh).setY(0).normalize();
      under.addScaledVector(dir, -hs);
      w.lerp(under, smooth(this.toss));
    }
    this.clear(w, 0.055 * this.s, B, P);
    const pole = this.S2W(lerp(-0.75, -0.42, this.cheerW), lerp(-0.62, -0.95, this.cheerW), -0.3, B.psi, this.poleV);
    this.elbowClear(1, sh, w, pole, B, el, wr, dt);
    const f = _a.subVectors(wr, el).normalize();
    // relaxed hand: in line with the forearm, palm toward the body
    h.copy(f).addScaledVector(UP, -0.18).normalize();
    const side = this.S2W(1, 0, 0, B.psi, _b);
    palm.copy(side).addScaledVector(UP, -0.35).addScaledVector(h, 0);
    if (this.toss > 0.01) {
      const q = smooth(this.toss);
      const dir = _e.set(ball.x - wr.x, 0, ball.z - wr.z).normalize();
      h.lerp(dir, q).normalize(); palm.lerp(UP, q);
    }
    palm.addScaledVector(h, -palm.dot(h)).normalize();
    if (R) P.fistL = this.cheerW > 0.2; else P.fistR = this.cheerW > 0.2;
  }

  /** Swing the elbow outward just enough that the upper arm and forearm clear the trunk. */
  private elbowClear(i: 0 | 1, sh: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3, B: Body, el: THREE.Vector3, wr: THREE.Vector3, dt: number) {
    const cost = (turn: number) => {
      this.ik(sh, target, pole, turn, el, wr);
      let c = Math.max(0, this.depth(el, 0.045 * this.s, B));
      for (const q of [0.35, 0.7]) c = Math.max(c, this.depth(_q.lerpVectors(el, wr, q), 0.04 * this.s, B));
      c = Math.max(c, this.depth(_q.lerpVectors(sh, el, 0.72), 0.04 * this.s, B) - 0.02);
      return c;
    };
    let want = 0;
    if (cost(0) > 0.001) {
      let best = 0, bc = 1e9;
      search: for (let d = 10; d <= 110; d += 10) for (const sg of [1, -1]) {
        const c = cost(sg * d * DEG);
        if (c < bc - 0.0005) { bc = c; best = sg * d; }
        if (c <= 0.001) { // refine to the smallest turn that clears
          let lo = (d - 10) * sg, hi = d * sg;
          for (let it = 0; it < 5; it++) { const mid = (lo + hi) / 2; if (cost(mid * DEG) > 0.001) lo = mid; else hi = mid; }
          best = hi; break search;
        }
      }
      want = best * DEG;
    }
    this.swivel[i] += (want - this.swivel[i]) * (1 - Math.exp(-dt * 26));
    this.ik(sh, target, pole, this.swivel[i], el, wr);
  }

  /** How deep a ball of radius r at p sits inside the trunk (m, <= 0 outside). */
  depth(p: THREE.Vector3, r: number, B: Body = this.body): number { return this.trunk(p, r, B, null); }
  private trunk(p: THREE.Vector3, r: number, B: Body, push: THREE.Vector3 | null): number {
    const s = this.s, q = _e.subVectors(p, B.pelvis), h = q.dot(B.axis) / s;
    if (h < TRUNK[0][0] - 0.03 || h > TRUNK[TRUNK.length - 1][0]) return -1;
    let i = 0; while (i < TRUNK.length - 2 && h > TRUNK[i + 1][0]) i++;
    const A = TRUNK[i], Z = TRUNK[i + 1], u = clamp((h - A[0]) / (Z[0] - A[0]), 0, 1);
    const fw = _h.copy(B.pf).lerp(B.cf, clamp(h / 0.45, 0, 1)); fw.addScaledVector(B.axis, -fw.dot(B.axis)).normalize();
    const lx = _n0.crossVectors(fw, B.axis);
    const x = q.dot(lx), z = q.dot(fw) - lerp(A[4], Z[4], u) * s;
    const a = lerp(A[1], Z[1], u) * s + r, b = lerp(z > 0 ? A[2] : A[3], z > 0 ? Z[2] : Z[3], u) * s + r;
    const k = Math.hypot(x / a, z / b);
    if (k >= 1) return -1;
    const len = Math.hypot(x, z) || 1e-4, out = len / Math.max(k, 0.05) - len;
    if (push) push.addScaledVector(lx, (x / len) * out).addScaledVector(fw, (z / len) * out);
    return out;
  }
  /** Push a point (radius r) out of the trunk, thighs and head. */
  private clear(p: THREE.Vector3, r: number, B: Body, P: HumanPose) {
    this.trunk(p, r, B, p);
    this.capsule(p, r + 0.082 * this.s, P.hipL, P.kneeL); this.capsule(p, r + 0.082 * this.s, P.hipR, P.kneeR);
    const hd = _e.subVectors(p, P.head), hl = hd.length(), hr = r + 0.105 * this.s;
    if (hl < hr) p.addScaledVector(hd, (hr - hl) / (hl || 1));
  }
  private capsule(p: THREE.Vector3, r: number, a: THREE.Vector3, b: THREE.Vector3) {
    const ab = _e.subVectors(b, a), u = clamp(_h.subVectors(p, a).dot(ab) / ab.lengthSq(), 0, 1);
    const c = _n0.copy(a).addScaledVector(ab, u), v = _h.subVectors(p, c), l = v.length();
    if (l < r) p.addScaledVector(v, (r - l) / (l || 1));
  }
  /** The blade never cuts through the table top. */
  private offTable(c: THREE.Vector3, tip: THREE.Vector3, n: THREE.Vector3) {
    if (Math.abs(c.x) > TABLE.halfW + 0.07 || Math.abs(c.z) > TABLE.halfL + 0.07) return;
    // lowest point of the disc
    const low = 0.08 * Math.sqrt(Math.max(0, 1 - n.y * n.y)) + 0.006; void tip;
    if (c.y - low < TABLE.H && c.y > TABLE.H - 0.14) c.y = TABLE.H + low;
  }

  // ---------------------------------------------------------------- head and legs

  private headPose(a: Athlete, m: MatchEngine, time: number, dt: number, P: HumanPose, B: Body) {
    const d = this.dims, s = this.s, pl = this.plan;
    // the neck compensates for the lean, so the head stays up
    P.head.copy(P.chest).addScaledVector(B.axis, d.neck * 0.6).addScaledVector(UP, d.neck * 0.4).addScaledVector(P.chestFwd, 0.02 * s);
    P.head.sub(P.chest).setLength(d.neck).add(P.chest);
    // eyes on the ball; still on the contact point through the hit
    const want = _q;
    const lock = pl && Math.abs(time - pl.tc) < 0.12;
    if (lock) want.copy(pl.ball);
    else if (this.cheerW > 0.3) this.S2W(0, 0, 3, this.yaw, want).add(P.head).setY(1.62);
    else if (this.slump > 0.25) this.S2W(0.2, 0, 1.6, this.yaw, want).add(P.head).setY(0.5);
    else if (m.ballVisible && m.phase !== 'pointOver') want.set(m.ball.p.x, Math.max(m.ball.p.y, 0.5), m.ball.p.z);
    else want.copy(m.athletes[1 - a.idx].pos as never as THREE.Vector3).setY(1.25);
    if (!this.lookInit) { this.lookAt.copy(want); this.lookInit = true; }
    this.lookAt.lerp(want, 1 - Math.exp(-dt * 14));
    const g = _c.subVectors(this.lookAt, P.head);
    if (g.lengthSq() < 0.01) g.copy(this.F);
    g.normalize();
    // neck range: about 70° to either side of the chest, 40° up and down
    const side = this.W2D(g, _d), yawG = Math.atan2(side.x, side.z) / DEG;
    let rel = yawG - B.psi; while (rel > 180) rel -= 360; while (rel < -180) rel += 360;
    const yw = B.psi + soft(rel * DEG, 60 * DEG, 14 * DEG) / DEG, pt = clamp(Math.asin(clamp(g.y, -1, 1)), -0.72, 0.6);
    this.S2W(0, Math.tan(pt), 1, yw, P.headFwd).normalize();
  }

  private lift = [0, 0];
  private legs(P: HumanPose, B: Body, heel: number, dt: number) {
    const d = this.dims, R = this.hand === 1;
    const pr = _b0.crossVectors(B.pf, UP).normalize();
    // knees open with the stance; with the feet together they point straight ahead
    const open = 0.3 * clamp((Math.hypot(this.feet[0].pos.x - this.feet[1].pos.x, this.feet[0].pos.z - this.feet[1].pos.z) / this.s - 0.18) / 0.45, 0.1, 1);
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], racketSide = i === 1, right = racketSide === R;
      const hip = right ? P.hipR : P.hipL, knee = right ? P.kneeR : P.kneeL, ankle = right ? P.ankleR : P.ankleL, toe = right ? P.toeR : P.toeL;
      hip.copy(B.pelvis).addScaledVector(pr, d.hipHalfWidth * (right ? 1 : -1));
      const ff = this.S2W(0, 0, 1, f.yaw, _n0).normalize();
      const lift = (this.lift[i] += ((f.stepping ? 0.35 : racketSide ? heel : 0) - this.lift[i]) * (1 - Math.exp(-dt * 22)));
      // the heel rises around the toes
      const toeX = f.pos.x + ff.x * 0.49 * d.footLen, toeZ = f.pos.z + ff.z * 0.49 * d.footLen, L = 0.74 * d.footLen, leg = (d.thigh + d.shin) * 0.985;
      const put = (ang: number) => { ankle.set(toeX - ff.x * L * Math.cos(ang), d.ankleY + f.pos.y + L * Math.sin(ang) * 0.8, toeZ - ff.z * L * Math.cos(ang)); return ankle.distanceTo(hip) - leg; };
      let ang = lift * 0.6;
      if (put(ang) > 0) { let lo = ang, hi = 1.25; for (let it = 0; it < 7; it++) { const mid = (lo + hi) / 2; if (put(mid) > 0) lo = mid; else hi = mid; } put(ang = hi); } // a stretched leg comes up on its toes
      toe.set(toeX, f.pos.y + 0.014 * d.height, toeZ);
      // knees track over the toes, a little outward
      const out = _h.copy(ff).addScaledVector(pr, (right ? 1 : -1) * open).addScaledVector(UP, 0.12);
      const ax = _c.subVectors(ankle, hip); let dist = ax.length(); ax.normalize();
      dist = Math.min(dist, leg);
      const aa = (d.thigh ** 2 - d.shin ** 2 + dist * dist) / (2 * dist), hh = Math.sqrt(Math.max(0, d.thigh ** 2 - aa * aa));
      out.addScaledVector(ax, -out.dot(ax)).normalize();
      knee.copy(hip).addScaledVector(ax, aa).addScaledVector(out, hh);
    }
  }

  /** Where a stepping foot comes down: under the body at that moment, at most one natural stride away. */
  private landing(i: number, des: THREE.Vector3, vx: number, vz: number, left: number, out: THREE.Vector3): THREE.Vector3 {
    const f = this.feet[i], max = 0.82 * this.s;
    out.set(des.x + vx * (left + 0.06), 0, des.z + vz * (left + 0.06));
    const d = Math.hypot(out.x - f.from.x, out.z - f.from.z);
    if (d > max) { out.x = f.from.x + (out.x - f.from.x) * max / d; out.z = f.from.z + (out.z - f.from.z) * max / d; }
    return out;
  }

  /** Running rhythm. Sideways it is the side-step of table tennis: the trailing foot closes in, a tiny hop, the
   *  leading foot opens wide, never crossing. Forward and back the feet alternate. */
  private gait = 0; private gaitOn = false; private gaitKind = -1;
  private gaitInfo = { T: 0.3, side: true, lead: 1, dx: 0, dz: 0, sp: 0, acc: 0 };
  private runFeet(dt: number, live: boolean, vx: number, vz: number, sp: number, fy: number[]) {
    const g = this.gaitInfo, w = this.W2D(_a.set(vx / sp, 0, vz / sp), _b);
    g.side = Math.abs(w.x) > (this.gaitOn && g.side ? 0.42 : 0.55); g.lead = w.x > 0 ? 1 : 0; g.dx = vx / sp; g.dz = vz / sp; g.sp = sp;
    g.T = live ? clamp(0.4 - sp * 0.042, 0.22, 0.36) : clamp(0.78 - sp * 0.13, 0.42, 0.68);
    g.acc = clamp(this.acc.x * g.dx + this.acc.z * g.dz, -14, 14);
    const kind = g.side ? g.lead : 2;
    if (!this.gaitOn || kind !== this.gaitKind) {
      // start, or a new direction: which foot can go? A foot in the air carries on. With the feet together the leading
      // one steps out (the other pushes); from a wide stance the trailing one closes first.
      const along = (f: Foot) => (f.pos.x - this.root.x) * g.dx + (f.pos.z - this.root.z) * g.dz;
      const first = g.side ? g.lead : 1, a0 = g.side ? 0.36 : 0.5, L = this.feet[first], T = this.feet[1 - first];
      if (L.stepping) this.gait = a0 + 0.48 * clamp(L.t / L.dur, 0, 1);
      else if (T.stepping) this.gait = 0.48 * clamp(T.t / T.dur, 0, 1);
      else this.gait = (g.side ? along(L) - along(T) < 0.56 * this.s : along(L) < along(T)) ? a0 - 0.002 : 0.998;
      this.gaitOn = true; this.gaitKind = kind;
    }
    const was = this.gait; this.gait = (was + dt / g.T) % 1;
    const passed = (p: number) => was <= this.gait ? was < p && p <= this.gait : p > was || p <= this.gait;
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], start = g.side ? (i === g.lead ? 0.36 : 0) : i ? 0.5 : 0;
      if (g.side && i === g.lead) fy[i] += (i ? 1 : -1) * 8; // the leading toes open toward the run
      if (f.stepping) continue;
      // left too far behind (a sudden start or change of direction): this foot goes now and the rhythm follows it
      const late = (f.pos.x - this.root.x) * g.dx + (f.pos.z - this.root.z) * g.dz < -0.47 * this.s;
      if (late) this.gait = start; else if (!passed(start || 1e-6)) continue;
      f.stepping = true; f.t = 0; f.from.copy(f.pos); f.fromYaw = f.yaw; f.toYaw = fy[i]; f.dur = g.T * 0.48;
      this.runLanding(i, f.dur, f.to);
    }
  }
  /** Touch-down of a running step: ahead of the body by half of the way it travels while the foot is planted. */
  private runLanding(i: number, left: number, out: THREE.Vector3): THREE.Vector3 {
    const g = this.gaitInfo, s = this.s, ahead = clamp(g.sp + g.acc * (left + 0.05) * 0.7, 0.2, 4.6) * (left + g.T * 0.26); // where the body will be, still speeding up or braking
    const wide = g.side ? (i === g.lead ? 0.38 : 0.27) : 0.17, o = rotY((i ? 1 : -1) * wide * s, 0, (i ? -0.04 : 0.04) * s, this.yaw * 0.5, _a);
    this.L2W(o.x, 0, o.z, this.root, out);
    out.x += g.dx * ahead; out.z += g.dz * ahead;
    // feet never cross: stay on the own side of the other foot
    const n = this.feet[1 - i], q = n.stepping ? n.to : n.pos, sgn = (i ? 1 : -1) * this.hand;
    const gap = ((out.x - q.x) * this.R.x + (out.z - q.z) * this.R.z) * sgn - (g.side ? 0.26 : 0.16) * s;
    if (gap < 0) { out.x -= this.R.x * gap * sgn; out.z -= this.R.z * gap * sgn; }
    // nor do they fly further apart than a comfortable lunge
    const far = Math.hypot(out.x - q.x, out.z - q.z), max = (g.side ? 1.02 : 0.95) * s;
    if (far > max) { out.x = q.x + (out.x - q.x) * max / far; out.z = q.z + (out.z - q.z) * max / far; }
    return out;
  }

  private updateFeet(a: Athlete, m: MatchEngine, dt: number, time: number) {
    const s = this.s, pl = this.plan;
    const live = m.phase === 'serveWait' || m.phase === 'toss' || m.phase === 'rally';
    let set = live ? READY_FEET : RELAX_FEET, yaw = this.yaw;
    if (time - a.cheerT < CHEER_TIME && !pl) set = CHEER_FEET;
    else if (pl && time >= pl.tPrep && time < pl.tEnd - 0.15) { set = pl.feet; yaw = pl.yaw; }
    else if (m.server === a && m.phase === 'serveWait') { const st = serveKF(a.serveStyle); set = st.feet; yaw = this.yawHold; }
    const vx = this.rootVel.x, vz = this.rootVel.z, sp = Math.hypot(vx, vz);
    const des: THREE.Vector3[] = [], fy: number[] = [];
    for (let i = 0; i < 2; i++) {
      const o = rotY(set[i][0] * s, 0, set[i][1] * s, yaw, _a);
      des.push(this.L2W(o.x, 0, o.z, this.root, v3()));
      // toes point slightly outward; the back foot of a forehand is more side-on
      fy.push(yaw + (i ? 20 : -12) * (live ? 1 : 0.5) + (i && set[1][1] < -0.12 ? 14 : 0));
    }
    // walking between points: face the way we go
    if (!live && sp > 0.5) { const w = this.W2D(_a.set(vx, 0, vz), _b); const dir = Math.atan2(w.x, w.z) / DEG; if (Math.abs(dir) < 100) { fy[0] = dir * 0.6 - 5; fy[1] = dir * 0.6 + 5; } }
    if (!this.feetInit) { this.feetInit = true; this.feet.forEach((f, i) => { f.pos.copy(des[i]); f.yaw = fy[i]; }); }
    const run = sp > (this.gaitOn ? 0.45 : 0.6);
    if (run) this.runFeet(dt, live, vx, vz, sp, fy); else this.gaitOn = false;
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], o = this.feet[1 - i];
      if (f.stepping) {
        f.t += dt;
        const u = clamp(f.t / f.dur, 0, 1);
        // land where the body will be, not where it is
        if (run) this.runLanding(i, Math.max(0, f.dur - f.t), _d); else this.landing(i, des[i], vx, vz, Math.max(0, f.dur - f.t), _d);
        if (u < 0.8) f.to.lerp(_d, 1 - Math.exp(-dt * 16)); // small corrections in the air, none just before landing
        const e = u * u * u * (u * (6 * u - 15) + 10), y = Math.sin(Math.PI * u) ** 2 * clamp(0.03 + sp * 0.022, 0.03, 0.09);
        f.pos.lerpVectors(f.from, f.to, e); f.pos.y = y;
        if (u < 0.8) f.toYaw += (fy[i] - f.toYaw) * (1 - Math.exp(-dt * 16));
        f.yaw = lerp(f.fromYaw, f.toYaw, e);
        if (u >= 1) { f.stepping = false; f.pos.y = 0; }
        continue;
      }
      if (run && Math.hypot(f.pos.x - this.root.x, f.pos.z - this.root.z) < 0.8 * s) continue; // the rhythm decides
      // a planted foot that is no longer under the body steps; one foot at a time unless in a hurry
      const err = Math.hypot(f.pos.x - des[i].x, f.pos.z - des[i].z), oErr = Math.hypot(o.pos.x - des[1 - i].x, o.pos.z - des[1 - i].z);
      const hold = pl && pl.committed && time > pl.tc - pl.fwd && time < pl.tc + 0.1; // drive from the ground through the hit
      const P = this.pose, stretched = Math.hypot(f.pos.x - P.pelvis.x, f.pos.z - P.pelvis.z) > 0.62 * s;
      const need = this.sag > 0.15 * s ? 0.1 : hold ? (stretched ? 0.2 : 0.42) : sp > 0.4 ? 0.09 : 0.075;
      if ((err > need || Math.abs(f.yaw - fy[i]) > (hold ? 70 : 24)) && (!o.stepping || ((err > 0.3 || stretched) && o.t > o.dur * 0.4))) {
        if (!o.stepping && oErr > err + 0.02 && oErr > need) continue;
        f.stepping = true; f.t = 0; f.from.copy(f.pos); f.fromYaw = f.yaw; f.toYaw = fy[i];
        this.landing(i, des[i], vx, vz, 0.18, f.to);
        f.dur = clamp(f.from.distanceTo(f.to) / 4.2, 0.15, live ? 0.24 : 0.34);
      }
    }
  }
}

/** Limits an angle smoothly: free inside `lim - ease`, flattening out at `lim`. */
function soft(x: number, lim: number, ease: number): number {
  const a = Math.abs(x), k = lim - ease;
  return a <= k ? x : Math.sign(x) * (k + ease * Math.tanh((a - k) / ease));
}
