// Moves a player through a whole level. The strokes are real: averaged from hundreds of measured pro strokes. Everything
// the cameras cannot measure well is planned instead: where the feet stand (they never slide), a smooth path of the hips,
// constant bone lengths, the racket exactly on the ball, and the whip of the wrist.

import * as THREE from 'three';
import type { HumanDims, HumanPose } from '../render/human';
import { BLADE_FROM_GRIP, GRIP_ANGLE } from '../render/motion';
import { clamp, smooth, lerp } from '../engine/math';
import { faceOf } from '../pov/body';
import { Level } from './level';

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = v3(0, 1, 0);
const N = 23, STEP = 0.04, T0 = -0.44, PALM = 0.022;
/** the directions that make up a pose */
const enum D { axis, line, hips, uaR, faR, uaF, faF, head, thR, thF, N }
type Dirs = THREE.Vector3[]; const dirs = (): Dirs => Array.from({ length: D.N }, () => v3());
const jerk = (u: number) => { const x = clamp(u, 0, 1); return x * x * x * (10 + x * (6 * x - 15)); };

interface Key { t: number; k: number; blade: THREE.Vector3; n: THREE.Vector3; fh: boolean; touch: boolean; root: THREE.Vector3; hipY: number; loc: THREE.Quaternion; fix: THREE.Vector3; power: number }
interface Way { t: number; p: THREE.Vector3; v: THREE.Vector3; y: number }
interface Plant { a: number; b: number; p: THREE.Vector3; yaw: number }

const _a = v3(), _b = v3(), _c = v3(), _d = v3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

export class Dancer {
  keys: Key[] = []; private ways: Way[] = []; private plants: [Plant[], Plant[]] = [[], []];
  private lib: Dirs[][] = []; private ready = dirs(); private hop: number[] = [];
  readonly blade = v3(); readonly ground = v3(); private cur = dirs(); private tmp = dirs(); private sg: 1 | -1;
  constructor(public L: Level, public who: 0 | 1, public d: HumanDims, public hand: 1 | -1) {
    this.sg = who === 0 ? 1 : -1; this.library(); const H = L.hits, k = d.height / 1.78;
    // ---- every own contact: racket face from the shot, place of the body from the stroke
    H.forEach((h, i) => {
      if (h.who !== who) { this.hop.push(h.t); return; }
      const prev = H[i - 1], inn = prev ? prev.path.samples[Math.min(prev.path.samples.length - 1, Math.round(prev.T * 240))] : { v: { x: 0, y: -2, z: 0 }, w: { x: 0, y: 0, z: 0 } };
      const n = faceOf(inn.v, inn.w, h.v, h.w), blade = v3(h.p.x, h.p.y, h.p.z).addScaledVector(n, -0.024), P = this.stroke(h.stroke, 0, false, this.tmp);
      // the hand stays in line with the forearm as far as the face allows; palm = forehand side
      const palm = n.clone().multiplyScalar(h.fh ? 1 : -1), f = P[D.faR], hd = f.clone().addScaledVector(palm, -f.dot(palm)); if (hd.lengthSq() < 0.15) hd.addScaledVector(P[D.line], (h.fh ? 1 : -1) * 0.5).addScaledVector(palm, -hd.dot(palm)); hd.normalize();
      const tip = hd.clone().applyAxisAngle(palm, -hand * GRIP_ANGLE), wrist = blade.clone().addScaledVector(tip, -BLADE_FROM_GRIP).addScaledVector(palm, -PALM * k).addScaledVector(hd, -d.handToGrip);
      const rel = this.wristFrom(P, v3()), root = wrist.clone().sub(rel), hipY = clamp(root.y, d.pelvisY * 0.71, d.pelvisY * 0.985); root.y = 0;
      root.z = this.sg * Math.max(1.62, root.z * this.sg); // legs stay behind the table
      const loc = this.frame(P[D.uaR], P[D.faR], _q).clone().invert().multiply(this.hq(hd, palm, _q2));
      this.keys.push({ t: h.t, k: h.stroke, blade, n, fh: h.fh, touch: h.touch, root, hipY, loc: loc.clone(), fix: v3(), power: h.touch ? 0.35 : clamp(h.speed / 15, 0.6, 1.15) });
    });
    this.path(); this.steps();
    for (const q of this.keys) q.fix.copy(q.blade).sub(this.bladeRaw(q.t));
  }

  // ---------------------------------------------------------------- the stroke library
  private library() {
    const S = this.L.strokes, n = S.length / (N * 60), len = this.L.raw.len, m = this.hand; // m = -1: mirrored for a left-hander
    const mean = dirs();
    for (let s = 0; s < n; s++) {
      const fr: Dirs[] = [];
      for (let i = 0; i < N; i++) {
        const o = (s * N + i) * 60, g = (j: number, out: THREE.Vector3, l = 1) => out.set(S[o + j * 3] * m, S[o + j * 3 + 1], S[o + j * 3 + 2]).multiplyScalar(l / 127), q = dirs();
        // library = right-hander seen from behind; bones by child joint - 1
        const add = (js: number[], out: THREE.Vector3) => { out.set(0, 0, 0); for (const j of js) out.add(g(j, _a, len[j])); return out; };
        add([0, 1, 2], q[D.axis]).normalize();
        const r = add([8, 9], v3()), l = add([4, 5], v3()); q[D.line].subVectors(r, l).normalize(); // toward the racket side
        q[D.hips].subVectors(g(16, _b, 1), g(12, _c, 1)).normalize();
        g(10, q[D.uaR]).normalize(); g(11, q[D.faR]).normalize(); g(6, q[D.uaF]).normalize(); g(7, q[D.faF]).normalize(); g(3, q[D.head]).normalize(); g(17, q[D.thR]).normalize(); g(13, q[D.thF]).normalize();
        fr.push(q); if (i < 2 || i > N - 3) q.forEach((v, j) => mean[j].add(v));
      }
      this.lib.push(fr);
    }
    // the ready position between the strokes: the average of what pros do long before and after a hit, square to the table
    mean.forEach((v, j) => this.ready[j].copy(v).normalize()); const R = this.ready, sq = (v: THREE.Vector3, w: number) => { v.y *= 0.4; v.z *= 1 - w; v.normalize(); };
    sq(R[D.line], 0.85); sq(R[D.hips], 0.85); R[D.axis].x *= 0.2; R[D.axis].normalize(); if (this.sg < 0) R.forEach(v => { v.x *= -1; v.z *= -1; });
  }
  /** pose directions of stroke k, tau seconds from the contact. Attacks get their snap back: video blurs the fastest moment */
  private stroke(k: number, tau: number, snap: boolean, out: Dirs): Dirs {
    const w = snap ? tau + 0.05 * Math.tanh(tau / 0.055) * Math.exp(-((tau / 0.26) ** 2)) : tau, x = clamp((w - T0) / STEP, 0, N - 1.001), i = Math.floor(x), u = x - i, F = this.lib[k], a = F[i], b = F[i + 1];
    for (let j = 0; j < D.N; j++) { out[j].lerpVectors(a[j], b[j], u).normalize(); if (this.sg < 0) { out[j].x *= -1; out[j].z *= -1; } } return out;
  }

  // ---------------------------------------------------------------- geometry
  private shoulder(P: Dirs, racket: boolean, out: THREE.Vector3) { const d = this.d; return out.copy(P[D.axis]).multiplyScalar(d.spine).addScaledVector(P[D.line], (racket ? 1 : -1) * d.shoulderHalfWidth).addScaledVector(P[D.axis], -d.shoulderDrop); }
  private wristFrom(P: Dirs, out: THREE.Vector3) { return this.shoulder(P, true, out).addScaledVector(P[D.uaR], this.d.upperArm).addScaledVector(P[D.faR], this.d.forearm); }
  /** frame of the racket forearm: along the bone, and square to the bend of the elbow */
  private frame(ua: THREE.Vector3, fa: THREE.Vector3, out: THREE.Quaternion) { const n = _d.crossVectors(ua, fa).multiplyScalar(-this.hand); if (n.lengthSq() < 0.02) n.set(0, 0, -this.sg).multiplyScalar(0.2).addScaledVector(_c.crossVectors(ua, fa), -this.hand); n.addScaledVector(fa, -n.dot(fa)).normalize(); return this.hq(fa, n, out); }
  private hq(h: THREE.Vector3, palm: THREE.Vector3, out: THREE.Quaternion) { return out.setFromRotationMatrix(_m.makeBasis(_c.crossVectors(h, palm).normalize(), h, palm)); }

  // ---------------------------------------------------------------- planning
  /** hips: through every contact place, back toward the middle in between, no jerks */
  private path() {
    const K = this.keys, W: Way[] = [], home = v3(-0.1 * this.hand * this.sg, 0, this.sg * 2.05), at = (t: number, p: THREE.Vector3, y: number) => W.push({ t, p, v: v3(), y });
    at(-3, home.clone(), this.d.pelvisY * 0.86); if (K.length && K[0].t > 0.9) at(K[0].t - 0.85, home.clone(), this.d.pelvisY * 0.84);
    K.forEach((q, i) => { at(q.t, q.root.clone(), q.hipY); const n = K[i + 1]; if (n) { const h = this.hop.find(x => x > q.t + 0.05 && x < n.t) ?? (q.t + n.t) / 2; at(h + 0.02, q.root.clone().lerp(n.root, 0.5).lerp(home, 0.32), this.d.pelvisY * 0.83); } });
    at(W[W.length - 1].t + 1.2, home.clone(), this.d.pelvisY * 0.9); at(W[W.length - 1].t + 6, home.clone(), this.d.pelvisY * 0.9);
    for (let i = 1; i < W.length - 1; i++) { const a = W[i - 1], b = W[i], c = W[i + 1], s1 = v3().subVectors(b.p, a.p).divideScalar(b.t - a.t), s2 = v3().subVectors(c.p, b.p).divideScalar(c.t - b.t);
      for (const ax of ['x', 'z'] as const) { const p = s1[ax] * s2[ax]; b.v[ax] = p > 0 ? 2 * p / (s1[ax] + s2[ax]) : 0; } } // passes through without overshooting, stops where the direction changes
    this.ways = W;
  }
  private hipsAt(t: number, out: THREE.Vector3): THREE.Vector3 {
    const W = this.ways; let i = 0, j = W.length - 1; while (j - i > 1) { const m = (i + j) >> 1; if (W[m].t <= t) i = m; else j = m; }
    const a = W[i], b = W[j], h = b.t - a.t, u = clamp((t - a.t) / h, 0, 1), u2 = u * u, u3 = u2 * u, h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = 3 * u2 - 2 * u3, h3 = u3 - u2;
    out.set(h0 * a.p.x + h1 * h * a.v.x + h2 * b.p.x + h3 * h * b.v.x, lerp(a.y, b.y, smooth(u)), h0 * a.p.z + h1 * h * a.v.z + h2 * b.p.z + h3 * h * b.v.z); return out;
  }
  /** feet: planted through every hit and after every split step; in between they take one or two quick steps, one foot after the other */
  private steps() {
    const K = this.keys, info = this.L.raw.info, r = v3(), sg = this.sg, m = this.hand; interface Stand { a: number; b: number; f: [THREE.Vector3, THREE.Vector3]; yaw: [number, number] }
    const S: Stand[] = [], stand = (t: number, wide: number): Stand => { this.hipsAt(t, r); const s = [-1, 1].map(q => v3(r.x + q * wide * sg, 0, r.z + 0.04 * q * m * sg)) as [THREE.Vector3, THREE.Vector3]; return { a: t, b: t, f: s, yaw: [0, 0] }; };
    const s0 = stand(-2, 0.33); s0.a = -9; s0.b = (K[0]?.t ?? 1) - 0.8; S.push(s0);
    K.forEach((q, i) => {
      // measured foot places around the hips (racket-side foot second in the file), never closer than a stable stance
      const o = info[q.k], F = [v3(o[2] * m * sg, 0, o[3] * sg), v3(o[4] * m * sg, 0, o[5] * sg)]; if (F[0].x * sg > F[1].x * sg) F.reverse(); // [left on the screen side, right]
      const c = v3().addVectors(F[0], F[1]).multiplyScalar(0.5), w = v3().subVectors(F[1], F[0]), l = w.length() || 1, want = clamp(l, 0.55, 0.95); w.multiplyScalar(want / l / 2); c.multiplyScalar(0.55);
      const f = [v3().copy(q.root).add(c).sub(w), v3().copy(q.root).add(c).add(w)] as [THREE.Vector3, THREE.Vector3]; f.forEach(p => { p.y = 0; p.z = sg * Math.max(1.46, p.z * sg); });
      const turn = q.fh ? 22 * m : 0; S.push({ a: q.t - 0.13, b: q.t + (q.touch ? 0.07 : 0.1), f, yaw: [turn, turn] });
      const n = K[i + 1]; if (n) { const h = this.hop.find(x => x > q.t + 0.05 && x < n.t); if (h !== undefined) { const z = stand(h + 0.05, 0.36); z.a = h + 0.03; z.b = h + 0.09; S.push(z); } }
    });
    const e = stand((K[K.length - 1]?.t ?? 1) + 1.3, 0.3); e.b = 1e9; S.push(e);
    for (const side of [0, 1] as const) {
      const P: Plant[] = [];
      S.forEach((s, i) => {
        const pr = S[i - 1]; let a = s.a, b = s.b;
        if (pr) { // one foot after the other: the one on the side we go to leads
          const go = (s.f[0].x + s.f[1].x) - (pr.f[0].x + pr.f[1].x), lead = go * sg > 0 ? 1 : 0, win = s.a - pr.b, d = Math.abs(go) / 2; if (win > 0.12) { const last = P[P.length - 1]; if (side === lead) { last.b = pr.b; a = s.a - win * 0.36; } else { last.b = pr.b + win * 0.36; a = s.a; }
            // a long way: a cross step in the middle, both feet
            if (d > 0.95 && win > 0.3) { const q = 0.5, t = pr.b + win * (side === lead ? 0.36 : 0.62), mid = v3().lerpVectors(pr.f[side], s.f[side], q); last.b = pr.b + (side === lead ? 0 : win * 0.2); P.push({ a: t, b: t + 0.03, p: mid, yaw: 0 }); } } }
        P.push({ a, b: Math.max(a, b), p: s.f[side].clone(), yaw: s.yaw[side] });
      });
      this.plants[side] = P;
    }
  }
  private foot(side: 0 | 1, t: number, out: THREE.Vector3): { yaw: number; air: number } {
    const P = this.plants[side]; let i = 0, j = P.length - 1; while (j - i > 1) { const m = (i + j) >> 1; if (P[m].a <= t) i = m; else j = m; } if (P[j].a <= t) i = j;
    const a = P[i], b = P[i + 1]; if (!b || t <= a.b) { out.copy(a.p); return { yaw: a.yaw, air: 0 }; }
    const u = clamp((t - a.b) / Math.max(0.04, b.a - a.b), 0, 1), d = a.p.distanceTo(b.p), up = Math.sin(Math.PI * u); out.lerpVectors(a.p, b.p, jerk(u)); out.y = up * up * (d < 0.05 ? 0.02 : clamp(0.035 + d * 0.07, 0.035, 0.12)); return { yaw: lerp(a.yaw, b.yaw, smooth(u)), air: up * (d < 0.05 ? 0.3 : 1) };
  }

  // ---------------------------------------------------------------- evaluation
  /** a rally that starts here: nothing before this moment happened, and nobody walks until the ball is served */
  hold = -1e9;
  private near(t: number): [Key | null, Key | null] { const [a, b] = this.around(t); return a && a.t < this.hold - 1e-6 ? [null, this.keys.find(k => k.t >= this.hold - 1e-6) ?? null] : [a, b]; }
  private around(t: number): [Key | null, Key | null] { const K = this.keys; if (!K.length || t < K[0].t) return [null, K[0] ?? null]; let a = 0, b = K.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (K[m].t <= t) a = m; else b = m - 1; } return [K[a], K[a + 1] ?? null]; }
  private wa = 0; private wb = 0;
  private blend(t: number, a: Key | null, b: Key | null): Dirs {
    const gap = a && b ? b.t - a.t : 2, C = this.cur, S = this.tmp, half = Math.min(0.44, gap * 0.52);
    // follow through, back to ready, take back for the next one
    this.wa = a ? 1 - smooth((t - a.t - half * 0.5) / (half * 0.62)) : 0; this.wb = b ? smooth((t - (b.t - half * 1.02)) / (half * 0.55)) : 0; const wr = Math.max(0, 1 - this.wa - this.wb);
    for (let j = 0; j < D.N; j++) C[j].copy(this.ready[j]).multiplyScalar(wr);
    if (this.wa > 0) { this.stroke(a!.k, t - a!.t, !a!.touch, S); for (let j = 0; j < D.N; j++) C[j].addScaledVector(S[j], this.wa); }
    if (this.wb > 0) { this.stroke(b!.k, t - b!.t, !b!.touch, S); for (let j = 0; j < D.N; j++) C[j].addScaledVector(S[j], this.wb); }
    for (let j = 0; j < D.N; j++) C[j].normalize(); return C;
  }
  private root = v3(); private Q = new THREE.Quaternion(); private wrist = v3(); private hd = v3(); private pl = v3();
  /** racket hand and blade before the last correction */
  private arm(t: number, P: Dirs, a: Key | null, b: Key | null) {
    this.wristFrom(P, this.wrist).add(this.root); const loc = _q2.set(0, 0, 0, 1); let lay = 0;
    // the wrist: laid back before the ball, whipping through it, held on the way out
    const whip = (q: Key, x: number) => { const s = q.touch ? 0.35 : 1; return s * (-34 * Math.exp(-(((x + 0.085) / 0.06) ** 2)) + 26 * Math.exp(-(((x - 0.09) / 0.08) ** 2))) * (q.fh ? 1 : -1); };
    if (a) { loc.slerp(a.loc, smooth(1 - (t - a.t - 0.12) / 0.24)); lay += whip(a, t - a.t); } if (b) { loc.slerp(b.loc, smooth(1 - (b.t - t - 0.14) / 0.26)); lay += whip(b, t - b.t); }
    this.frame(P[D.uaR], P[D.faR], this.Q).multiply(loc); const h = this.hd.set(0, 1, 0).applyQuaternion(this.Q), p = this.pl.set(0, 0, 1).applyQuaternion(this.Q);
    if (Math.abs(lay) > 0.2) { const ax = _a.crossVectors(h, p).normalize(); h.applyAxisAngle(ax, lay * Math.PI / 180); p.applyAxisAngle(ax, lay * Math.PI / 180); }
    const tip = _b.copy(h).applyAxisAngle(p, -this.hand * GRIP_ANGLE); this.blade.copy(this.wrist).addScaledVector(h, this.d.handToGrip).addScaledVector(p, PALM * this.d.height / 1.78).addScaledVector(tip, BLADE_FROM_GRIP);
  }
  private bladeRaw(t: number) { const [a, b] = this.near(t); this.hipsAt(t, this.root); this.arm(t, this.blend(t, a, b), a, b); return this.blade; }

  /** the pose at song time t; `look` = what the eyes follow. `give` 0..1: the ball was missed, let the swing die */
  eval(t: number, look: THREE.Vector3, X: HumanPose, give = 0): void {
    const d = this.d, [a, b] = this.near(t), P = this.blend(t, a, b), tc = Math.max(t, this.hold), r = this.hipsAt(tc, this.root), R = this.hand === 1, sg = this.sg;
    // split step: a small hop as the other one hits
    let hop = 0; for (const h of this.hop) { const x = (t - h + 0.1) / 0.16; if (x > 0 && x < 1) hop = Math.max(hop, Math.sin(Math.PI * x)); if (h > t + 0.3) break; } r.y += 0.05 * hop - 0.02 * Math.sin(clamp((t - (this.lastHop(t) + 0.06)) / 0.2, 0, 1) * Math.PI);
    this.ground.set(r.x, 0, r.z);
    // ---- feet first: the hips never leave their reach
    const fl = _fl, fr = _fr, A = this.foot(0, tc, fl), B = this.foot(1, tc, fr); fl.y += hop * 0.045; fr.y += hop * 0.045; const L = (d.thigh + d.shin) * 0.985;
    // the hips may come down for a lunge, not to the floor; a foot that is still too far away comes along on its toes
    const low = d.pelvisY * 0.68; for (const f of [fl, fr]) { const s = f === fl ? -1 : 1, hx = r.x + s * sg * d.hipHalfWidth - f.x, hz = r.z - f.z, h = Math.hypot(hx, hz), y = Math.min(r.y, low) - d.ankleY - f.y - 0.05, far = Math.sqrt(Math.max(0.01, L * L - y * y)); if (h > far) { const q = (h - far) / h; f.x += hx * q; f.z += hz * q; f.y += Math.min(0.07, (h - far) * 0.6); } }
    for (const f of [fl, fr]) { const s = f === fl ? -1 : 1, hx = r.x + s * sg * d.hipHalfWidth - f.x, hz = r.z - f.z, h = Math.hypot(hx, hz); r.y = Math.max(low - 0.02, Math.min(r.y, Math.sqrt(Math.max(0.05, L * L - h * h)) + d.ankleY + f.y + 0.03)); }
    this.arm(t, P, a, b);
    const k = give < 1 ? Math.max(a ? smooth(1 - (t - a.t) / 0.17) : 0, b ? smooth(1 - (b.t - t) / 0.17) : 0) : 0, q = a && b ? (t - a.t < b.t - t ? a : b) : a ?? b; let fixW = 0; if (q && give < 1) { // the height is adapted over the whole stroke, the last centimetres only around the hit
      const far = Math.abs(t - q.t), ky = smooth(1 - far / 0.42), f = _f.set(q.fix.x * k, q.fix.y * Math.max(k, ky), q.fix.z * k); fixW = Math.max(k, ky * 0.8); this.wrist.add(f); this.blade.add(f); }
    X.pelvis.copy(r); const hipL = X.hipL, hipR = X.hipR, hl = P[D.hips]; // hips: toward the racket side
    hipR.copy(r).addScaledVector(hl, d.hipHalfWidth * (R ? 1 : -1)); hipL.copy(r).addScaledVector(hl, -d.hipHalfWidth * (R ? 1 : -1));
    X.chest.copy(r).addScaledVector(P[D.axis], d.spine); X.head.copy(X.chest).addScaledVector(_c.copy(P[D.head]).lerp(UP, 0.55).normalize(), d.neck);
    X.pelvisFwd.crossVectors(UP, _a.copy(hl).multiplyScalar(R ? 1 : -1)).normalize(); const lineR = _a.copy(P[D.line]).multiplyScalar(R ? 1 : -1); X.chestFwd.crossVectors(P[D.axis], lineR).normalize();
    const sR = R ? X.shoulderR : X.shoulderL, eR = R ? X.elbowR : X.elbowL, wR = R ? X.wristR : X.wristL, sF = R ? X.shoulderL : X.shoulderR, eF = R ? X.elbowL : X.elbowR, wF = R ? X.wristL : X.wristR;
    this.shoulder(P, true, sR).add(r); eR.copy(sR).addScaledVector(P[D.uaR], d.upperArm); if (fixW && q) eR.addScaledVector(_f, 0.5); wR.copy(this.wrist);
    this.shoulder(P, false, sF).add(r); eF.copy(sF).addScaledVector(P[D.uaF], d.upperArm); wF.copy(eF).addScaledVector(P[D.faF], d.forearm);
    (R ? X.handDirR : X.handDirL).copy(this.hd); (R ? X.palmR : X.palmL).copy(this.pl);
    const fh = R ? X.handDirL : X.handDirR, fp = R ? X.palmL : X.palmR; fh.copy(P[D.faF]); fp.copy(P[D.line]); fp.addScaledVector(fh, -fp.dot(fh)).normalize();
    X.gripR = R; X.gripL = !R; X.fistL = X.fistR = false;
    // ---- legs. foot 0 is the one on the -x side seen from behind the player = the left one
    this.leg(X, true, fl, A.yaw, A.air, sg); this.leg(X, false, fr, B.yaw, B.air, sg);
    const g = X.headFwd.set(look.x - X.head.x, look.y - X.head.y, look.z - X.head.z).normalize(), c = g.dot(X.chestFwd); if (c < 0.3) g.lerp(X.chestFwd, clamp((0.3 - c) * 0.9, 0, 1)).normalize();
  }
  private lastHop(t: number) { let l = -9; for (const h of this.hop) { if (h > t) break; l = h; } return l; }
  private leg(X: HumanPose, left: boolean, f: THREE.Vector3, yaw: number, air: number, sg: number) {
    const d = this.d, hip = left ? X.hipL : X.hipR, knee = left ? X.kneeL : X.kneeR, an = left ? X.ankleL : X.ankleR, toe = left ? X.toeL : X.toeR, out = (left ? -1 : 1) * 17 + yaw, c = Math.cos(out * Math.PI / 180), s = Math.sin(out * Math.PI / 180);
    const fx = s * sg, fz = -c * sg, up = 0.5 * air; // toes a little outward; the heel leads the lift
    toe.set(f.x + fx * 0.49 * d.footLen, f.y + 0.014 * d.height, f.z + fz * 0.49 * d.footLen); const l = 0.74 * d.footLen, put = (q: number) => { an.set(toe.x - fx * l * Math.cos(q), d.ankleY + f.y + l * Math.sin(q) * 0.85, toe.z - fz * l * Math.cos(q)); return an.distanceTo(hip) - (d.thigh + d.shin) * 0.985; };
    if (put(up) > 0) { let lo = up, hi = 1.25; for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; if (put(m) > 0) lo = m; else hi = m; } put(hi); }
    const ax = _a.subVectors(an, hip), dist = Math.min(ax.length(), (d.thigh + d.shin) * 0.985); ax.normalize(); const aa = (d.thigh ** 2 - d.shin ** 2 + dist * dist) / (2 * dist), hh = Math.sqrt(Math.max(0, d.thigh ** 2 - aa * aa));
    const o = _b.set(fx, 0.12, fz).addScaledVector(X.pelvisFwd, 0.35).add(_c.set((left ? -0.3 : 0.3) * sg, 0, 0)); o.addScaledVector(ax, -o.dot(ax)).normalize(); knee.copy(hip).addScaledVector(ax, aa).addScaledVector(o, hh);
  }
}
const _fl = v3(), _fr = v3(), _f = v3();
