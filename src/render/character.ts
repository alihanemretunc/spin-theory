// Procedural athlete: joints are computed every frame (IK for arms and legs) and
// limb meshes are stretched between joints. Driven entirely by engine state.

import * as THREE from 'three';
import { Athlete, MatchEngine, idealContact } from '../engine/match';
import { AthleteProfile, StrokeType, Wing } from '../engine/types';
import { clamp, lerp, smooth } from '../engine/math';

type L3 = [number, number, number]; // local (u: forehand side, f: forward, y: height)

const READY: L3 = [0.28, 0.36, 1.0];
const BACK: Record<StrokeType, { fh: L3; bh: L3; finFh: L3; finBh: L3; open: number }> = {
  loop:  { fh: [0.62, -0.25, 0.68], bh: [-0.05, 0.12, 0.72], finFh: [-0.05, 0.25, 1.55], finBh: [0.45, 0.35, 1.38], open: -0.55 },
  drive: { fh: [0.62, -0.18, 0.95], bh: [-0.12, 0.15, 0.95], finFh: [0.0, 0.35, 1.3], finBh: [0.4, 0.45, 1.15], open: -0.3 },
  smash: { fh: [0.6, -0.25, 1.55], bh: [-0.2, 0.1, 1.3], finFh: [-0.05, 0.3, 0.85], finBh: [0.35, 0.45, 0.9], open: -0.2 },
  flick: { fh: [0.4, 0.35, 0.9], bh: [0.0, 0.35, 0.88], finFh: [0.25, 0.7, 1.1], finBh: [0.25, 0.7, 1.1], open: -0.15 },
  push:  { fh: [0.42, 0.25, 0.98], bh: [-0.02, 0.3, 0.98], finFh: [0.32, 0.8, 0.88], finBh: [0.05, 0.8, 0.88], open: 0.75 },
  block: { fh: [0.5, 0.25, 1.02], bh: [-0.05, 0.32, 1.02], finFh: [0.45, 0.48, 1.04], finBh: [0.02, 0.5, 1.04], open: -0.25 },
  chop:  { fh: [0.5, -0.05, 1.45], bh: [-0.25, 0.05, 1.4], finFh: [0.35, 0.45, 0.55], finBh: [0.05, 0.5, 0.6], open: 0.9 },
  lob:   { fh: [0.55, -0.1, 0.55], bh: [-0.05, 0.1, 0.6], finFh: [0.1, 0.4, 1.7], finBh: [0.35, 0.4, 1.6], open: 0.3 },
  serve: { fh: [0.48, -0.05, 1.08], bh: [0.48, -0.05, 1.08], finFh: [-0.05, 0.3, 0.95], finBh: [-0.05, 0.3, 0.95], open: 0.45 },
};

const Y = new THREE.Vector3(0, 1, 0);

export class CharacterView {
  group = new THREE.Group();
  private parts: Record<string, THREE.Mesh> = {};
  racket = new THREE.Group();
  private s: number;
  private hand = new THREE.Vector3();
  private freeHand = new THREE.Vector3();
  private disp = new THREE.Vector3();
  private dispInit = false;
  private gait = 0;
  private yawSm = 0;
  private openSm = 0;
  private wingSm = 1; // 1 = forehand face, -1 = backhand
  private lastT = 0;

  constructor(public profile: AthleteProfile, castShadow = true) {
    const L = profile.looks;
    this.s = L.height / 1.78;
    const skin = new THREE.MeshStandardMaterial({ color: L.skin, roughness: 0.75 });
    const shirt = new THREE.MeshStandardMaterial({ color: L.shirt, roughness: 0.65 });
    const trim = new THREE.MeshStandardMaterial({ color: L.trim, roughness: 0.6 });
    const shorts = new THREE.MeshStandardMaterial({ color: L.shorts, roughness: 0.8 });
    const hair = new THREE.MeshStandardMaterial({ color: L.hair, roughness: 0.9 });
    const shoe = new THREE.MeshStandardMaterial({ color: '#f2f2f2', roughness: 0.5 });
    const sock = new THREE.MeshStandardMaterial({ color: '#fafafa', roughness: 0.8 });
    const cyl = (r: number) => new THREE.CylinderGeometry(r, r, 1, 10);
    const sph = (r: number) => new THREE.SphereGeometry(r, 14, 10);
    const add = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material) => {
      const m = new THREE.Mesh(geo, mat); m.castShadow = castShadow; this.parts[name] = m; this.group.add(m); return m;
    };
    const s = this.s;
    add('torso', new THREE.CapsuleGeometry(0.15 * s, 0.32 * s, 4, 12), shirt);
    add('collar', new THREE.TorusGeometry(0.075 * s, 0.015, 6, 16), trim);
    add('pelvis', new THREE.CapsuleGeometry(0.135 * s, 0.1 * s, 4, 10), shorts);
    add('neck', cyl(0.05 * s), skin);
    add('head', sph(0.105 * s), skin);
    add('hair', new THREE.SphereGeometry(0.112 * s, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
    if (L.hairStyle === 2) add('tail', new THREE.CapsuleGeometry(0.035 * s, 0.14 * s, 3, 8), hair);
    if (L.hairStyle === 3) add('bun', sph(0.05 * s), hair);
    for (const side of ['L', 'R']) {
      add('upper' + side, cyl(0.045 * s), skin);
      add('sleeve' + side, cyl(0.058 * s), shirt);
      add('lower' + side, cyl(0.038 * s), skin);
      add('handM' + side, sph(0.045 * s), skin);
      add('elbow' + side, sph(0.042 * s), skin);
      add('shoulder' + side, sph(0.06 * s), shirt);
      add('thigh' + side, cyl(0.07 * s), skin);
      add('shortsLeg' + side, cyl(0.082 * s), shorts);
      add('shin' + side, cyl(0.052 * s), skin);
      add('sock' + side, cyl(0.055 * s), sock);
      add('knee' + side, sph(0.058 * s), skin);
      add('shoe' + side, new THREE.BoxGeometry(0.1 * s, 0.07 * s, 0.27 * s), shoe);
    }
    // racket: blade with two coloured rubbers and a handle
    const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.006, 28), new THREE.MeshStandardMaterial({ color: '#c9a36b' }));
    blade.rotation.x = Math.PI / 2; blade.scale.set(1, 1, 1.05);
    const red = new THREE.Mesh(new THREE.CircleGeometry(0.077, 28), new THREE.MeshStandardMaterial({ color: '#c81e2b', roughness: 0.55 }));
    red.position.z = 0.0035;
    const black = new THREE.Mesh(new THREE.CircleGeometry(0.077, 28), new THREE.MeshStandardMaterial({ color: '#111111', roughness: 0.5 }));
    black.position.z = -0.0035; black.rotation.y = Math.PI;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.1, 0.024), new THREE.MeshStandardMaterial({ color: '#8a5a2b' }));
    handle.position.y = -0.12;
    const head = new THREE.Group(); head.add(blade, red, black); head.scale.y = 1.06;
    this.racket.add(head, handle);
    this.racket.traverse(o => { (o as THREE.Mesh).castShadow = castShadow; });
    this.group.add(this.racket);
  }

  private limb(name: string, a: THREE.Vector3, b: THREE.Vector3) {
    const m = this.parts[name]; if (!m) return;
    const d = new THREE.Vector3().subVectors(b, a);
    const l = d.length();
    m.position.copy(a).addScaledVector(d, 0.5);
    if (l > 1e-6) m.quaternion.setFromUnitVectors(Y, d.multiplyScalar(1 / l));
    m.scale.set(1, Math.max(0.001, l), 1);
  }
  private at(name: string, p: THREE.Vector3) { const m = this.parts[name]; if (m) m.position.copy(p); }

  /** Two-bone IK: returns the middle joint for root->target with given bone lengths and bend hint. */
  private ik(root: THREE.Vector3, target: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): { mid: THREE.Vector3; end: THREE.Vector3 } {
    const d = new THREE.Vector3().subVectors(target, root);
    let dist = d.length();
    const max = (l1 + l2) * 0.999;
    const end = target.clone();
    if (dist > max) { d.multiplyScalar(max / dist); dist = max; end.copy(root).add(d); }
    dist = Math.max(dist, Math.abs(l1 - l2) + 1e-3);
    const dir = d.clone().normalize();
    const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const poleDir = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
    const mid = root.clone().addScaledVector(dir, a).addScaledVector(poleDir, h);
    return { mid, end };
  }

  update(a: Athlete, m: MatchEngine, time: number) {
    const dt = clamp(time - this.lastT, 0, 0.1); this.lastT = time;
    const s = this.s;
    // display position: follow the engine, but glide over teleports (serve positioning)
    const target = new THREE.Vector3(a.pos.x, 0, a.pos.z);
    if (!this.dispInit) { this.disp.copy(target); this.dispInit = true; }
    const jump = this.disp.distanceTo(target);
    if (jump > 0.35) this.disp.lerp(target, 1 - Math.exp(-dt * 7)); else this.disp.copy(target);
    const root = this.disp;
    const fwd = new THREE.Vector3(0, 0, -a.side);
    const right = new THREE.Vector3(a.side, 0, 0);
    const fhDir = right.clone().multiplyScalar(a.hand);
    const toLocal = (l: L3) => new THREE.Vector3().copy(root).addScaledVector(fhDir, l[0]).addScaledVector(fwd, l[1]).setY(l[2]);

    // ---- swing state ----
    const sw = a.swing;
    let handL: L3 = READY;
    let yaw = 0, open = -0.1, wing: Wing = 'fh', crouch = 0.1;
    if (m.phase === 'serveWait' && a.holdingBall) { handL = [0.45, 0.05, 1.05]; open = 0.4; crouch = 0.14; }
    if (sw) {
      const kf = BACK[sw.stroke];
      wing = sw.wing;
      const bk = wing === 'fh' ? kf.fh : kf.bh;
      const fin = wing === 'fh' ? kf.finFh : kf.finBh;
      let contact: L3;
      const id = idealContact(sw.wing, sw.stroke);
      if (sw.aimPoint && sw.stroke !== 'serve') {
        const lat = (sw.aimPoint.x - a.pos.x) * a.side;
        contact = [clamp(lat * a.hand, -0.85, 1.05), clamp((a.pos.z - sw.aimPoint.z) * a.side, -0.2, 1.0), clamp(sw.aimPoint.y, 0.35, 1.9)];
      } else if (sw.stroke === 'serve') {
        const lat = (m.ball.p.x - a.pos.x) * a.side;
        contact = [lat * a.hand, (a.pos.z - m.ball.p.z) * a.side, m.ball.p.y];
      } else contact = [id.u, id.f, id.y];
      const pre = sw.tContact - sw.t0;
      if (time <= sw.tContact) {
        const p = clamp((time - sw.t0) / pre, 0, 1);
        if (p < 0.45) { const k = smooth(p / 0.45); handL = mixL(READY, bk, k); yaw = -0.55 * k; }
        else { const k = Math.pow((p - 0.45) / 0.55, 1.6); handL = mixL(bk, contact, k); yaw = lerp(-0.55, 0.1, k); }
      } else {
        const q = clamp((time - sw.tContact) / Math.max(0.01, sw.tEnd - sw.tContact), 0, 1);
        const k = 1 - Math.pow(1 - q, 2);
        handL = mixL(contact, fin, k); yaw = lerp(0.1, 0.6, k);
      }
      if (wing === 'bh') yaw *= -0.6;
      if (sw.stroke === 'serve') yaw *= 0.5;
      open = kf.open;
      crouch = sw.stroke === 'chop' || sw.stroke === 'lob' ? 0.2 : sw.stroke === 'push' || sw.stroke === 'flick' ? 0.16 : 0.13;
    } else if (a.lastSwing && time - a.lastSwing.tEnd < 0.3) {
      const kf = BACK[a.lastSwing.stroke];
      const fin = a.lastSwing.wing === 'fh' ? kf.finFh : kf.finBh;
      handL = mixL(fin, READY, smooth((time - a.lastSwing.tEnd) / 0.3));
      wing = a.lastSwing.wing;
    }
    const sp = Math.hypot(a.vel.x, a.vel.z);
    crouch += Math.min(0.06, sp * 0.02);

    this.yawSm += (yaw * a.hand - this.yawSm) * (1 - Math.exp(-dt * 18));
    this.openSm += (open - this.openSm) * (1 - Math.exp(-dt * 14));
    this.wingSm += ((wing === 'fh' ? 1 : -1) - this.wingSm) * (1 - Math.exp(-dt * 20));

    // ---- legs & pelvis ----
    this.gait += sp * dt * 7;
    const lift = Math.min(0.07, sp * 0.03);
    const hipY = 0.93 * s - crouch;
    const pelvis = root.clone().setY(hipY);
    const moveDir = sp > 0.05 ? new THREE.Vector3(a.vel.x, 0, a.vel.z).normalize() : new THREE.Vector3();
    const feet: THREE.Vector3[] = [];
    for (const [i, side] of [[0, -1], [1, 1]] as const) {
      const ph = this.gait + i * Math.PI;
      const stride = Math.sin(ph) * Math.min(0.18, sp * 0.07);
      const stagger = side * a.hand * -0.06; // forehand foot slightly back
      const f = root.clone().addScaledVector(right, side * 0.27 * s).addScaledVector(fwd, stagger).addScaledVector(moveDir, stride);
      f.y = 0.035 + Math.max(0, Math.cos(ph)) * lift;
      feet.push(f);
    }
    const legL1 = 0.44 * s, legL2 = 0.45 * s;
    ['L', 'R'].forEach((k, i) => {
      const hip = pelvis.clone().addScaledVector(right, (i === 0 ? -1 : 1) * 0.1 * s);
      const foot = feet[i];
      const { mid: knee, end } = this.ik(hip, foot.clone().setY(foot.y + 0.06 * s), legL1, legL2, fwd.clone().add(new THREE.Vector3(0, 0.1, 0)));
      this.limb('thigh' + k, hip, knee);
      this.limb('shortsLeg' + k, hip, hip.clone().lerp(knee, 0.55));
      this.limb('shin' + k, knee, end);
      this.limb('sock' + k, end.clone().lerp(knee, 0.25), end);
      this.at('knee' + k, knee);
      const sh = this.parts['shoe' + k];
      sh.position.copy(foot).addScaledVector(fwd, 0.05 * s);
      sh.lookAt(sh.position.clone().add(fwd));
    });

    // ---- torso ----
    const tYaw = this.yawSm * 0.9;
    const rT = right.clone().applyAxisAngle(Y, tYaw);
    const fT = fwd.clone().applyAxisAngle(Y, tYaw);
    const lean = 0.1 + crouch * 0.5;
    const chest = pelvis.clone().add(new THREE.Vector3(0, 0.4 * s, 0)).addScaledVector(fT, lean);
    this.limb('torso', pelvis.clone().add(new THREE.Vector3(0, 0.1 * s, 0)), chest);
    this.parts.torso.scale.y = 1; // capsule keeps its proportions
    this.parts.torso.position.copy(pelvis).lerp(chest, 0.55);
    this.parts.pelvis.position.copy(pelvis).add(new THREE.Vector3(0, 0.02, 0));
    this.parts.pelvis.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
    this.parts.pelvis.rotateOnWorldAxis(Y, Math.atan2(right.x, right.z) - Math.PI / 2);
    const neckBase = chest.clone().add(new THREE.Vector3(0, 0.12 * s, 0));
    const headP = neckBase.clone().add(new THREE.Vector3(0, 0.13 * s, 0)).addScaledVector(fT, 0.03);
    this.limb('neck', neckBase.clone().add(new THREE.Vector3(0, -0.04, 0)), headP);
    this.at('head', headP);
    const hairP = headP.clone().add(new THREE.Vector3(0, 0.012 * s, 0)).addScaledVector(fT, -0.008);
    this.at('hair', hairP);
    this.parts.hair.quaternion.setFromAxisAngle(new THREE.Vector3().crossVectors(fT, Y).normalize(), -0.28);
    if (this.parts.tail) { this.limb('tail', headP.clone().addScaledVector(fT, -0.1 * s), headP.clone().addScaledVector(fT, -0.13 * s).add(new THREE.Vector3(0, -0.16 * s, 0))); this.parts.tail.scale.y = 1; }
    if (this.parts.bun) this.at('bun', headP.clone().add(new THREE.Vector3(0, 0.1 * s, 0)).addScaledVector(fT, -0.05 * s));
    const collar = this.parts.collar;
    collar.position.copy(neckBase); collar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), Y);

    // ---- arms ----
    const shR = neckBase.clone().addScaledVector(rT, 0.19 * s * a.hand).add(new THREE.Vector3(0, -0.03, 0));
    const shL = neckBase.clone().addScaledVector(rT, -0.19 * s * a.hand).add(new THREE.Vector3(0, -0.03, 0));
    const handTarget = toLocal(handL);
    // smooth the hand slightly to remove any discontinuities
    if (this.hand.lengthSq() === 0) this.hand.copy(handTarget);
    this.hand.lerp(handTarget, 1 - Math.exp(-dt * (sw ? 60 : 14)));
    const pole = new THREE.Vector3(0, -1, 0).addScaledVector(fhDir, 0.6).addScaledVector(fwd, -0.3);
    const armR = this.ik(shR, this.hand, 0.29 * s, 0.27 * s, pole);
    // racket arm (named by hand side so a left-hander uses the left arm)
    const rk = a.hand === 1 ? 'R' : 'L', fk = a.hand === 1 ? 'L' : 'R';
    this.limb('upper' + rk, shR, armR.mid);
    this.limb('sleeve' + rk, shR, shR.clone().lerp(armR.mid, 0.45));
    this.limb('lower' + rk, armR.mid, armR.end);
    this.at('elbow' + rk, armR.mid); this.at('handM' + rk, armR.end); this.at('shoulder' + rk, shR);

    // free arm: balance, or holding / tossing the ball
    let freeT = toLocal([-0.25, 0.32, 1.02]);
    if (m.server === a && (m.phase === 'serveWait' || (m.phase === 'toss' && m.ball.v.y > 0 && m.ball.p.y < 1.1))) {
      freeT = new THREE.Vector3(m.ball.p.x, m.ball.p.y - 0.045, m.ball.p.z);
    }
    if (this.freeHand.lengthSq() === 0) this.freeHand.copy(freeT);
    this.freeHand.lerp(freeT, 1 - Math.exp(-dt * 16));
    const armL = this.ik(shL, this.freeHand, 0.29 * s, 0.27 * s, new THREE.Vector3(0, -1, 0).addScaledVector(fhDir, -0.6));
    this.limb('upper' + fk, shL, armL.mid);
    this.limb('sleeve' + fk, shL, shL.clone().lerp(armL.mid, 0.45));
    this.limb('lower' + fk, armL.mid, armL.end);
    this.at('elbow' + fk, armL.mid); this.at('handM' + fk, armL.end); this.at('shoulder' + fk, shL);

    // ---- racket ----
    const forearm = new THREE.Vector3().subVectors(armR.end, armR.mid).normalize();
    const handleAxis = forearm.clone().lerp(Y, 0.35).normalize();
    const center = armR.end.clone().addScaledVector(handleAxis, 0.13);
    // face normal: toward the net, tilted open (+) or closed (-) about the lateral axis
    const lateral = new THREE.Vector3().crossVectors(Y, fwd).normalize();
    let normal = fwd.clone().applyAxisAngle(lateral, -this.openSm * 0.8);
    normal.applyAxisAngle(Y, this.yawSm * 0.4);
    if (this.wingSm < 0) normal = normal.clone(); // the backhand face is the other rubber
    const zAxis = normal.clone().sub(handleAxis.clone().multiplyScalar(normal.dot(handleAxis))).normalize();
    const xAxis = new THREE.Vector3().crossVectors(handleAxis, zAxis).normalize();
    const mat = new THREE.Matrix4().makeBasis(xAxis, handleAxis, this.wingSm >= 0 ? zAxis : zAxis.clone().negate());
    if (this.wingSm < 0) mat.makeBasis(xAxis.clone().negate(), handleAxis, zAxis.clone().negate());
    this.racket.position.copy(center);
    this.racket.quaternion.setFromRotationMatrix(mat);
  }

  dispose() {
    this.group.traverse(o => { const mm = o as THREE.Mesh; if (mm.geometry) mm.geometry.dispose(); });
  }
}

function mixL(a: L3, b: L3, t: number): L3 { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
