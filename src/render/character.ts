// A player on court: the procedural human model, posed every frame by the technique-driven
// motion controller, plus the racket in the playing hand.

import * as THREE from 'three';
import { Athlete, MatchEngine } from '../engine/match';
import { AthleteProfile } from '../engine/types';
import { hash } from '../engine/profiles';
import { HumanModel } from './human';
import { BLADE_FROM_GRIP, Motion } from './motion';

const BUILD: Record<string, number> = { looper: 0.6, allround: 0.5, hitter: 0.55, penhold: 0.4, chopper: 0.45, blocker: 0.5 };

export class CharacterView {
  group = new THREE.Group();
  racket = new THREE.Group();
  readonly model: HumanModel;
  readonly motion: Motion;
  private mats: THREE.Material[] = [];
  private gp = new THREE.Vector3();
  private gq = new THREE.Quaternion();
  private gy = new THREE.Vector3();
  private err = new THREE.Vector3();

  constructor(public profile: AthleteProfile, castShadow = true) {
    const L = profile.looks;
    const h = hash(profile.id + ':look');
    this.model = new HumanModel({
      skin: L.skin, hair: L.hair, hairStyle: L.hairStyle,
      beard: (h % 10 < 4 ? 0 : h % 10 < 7 ? 1 : 2) as 0 | 1 | 2,
      shirt: L.shirt, trim: L.trim, shorts: L.shorts, height: L.height,
      build: BUILD[profile.style] ?? 0.5, seed: h,
    }, castShadow);
    this.motion = new Motion(this.model.dims, profile.hand);
    this.group.add(this.model.group);

    // racket: blade with a red forehand rubber (+z) and a black backhand rubber, flared handle (-y)
    const mat = (c: string, r = 0.55) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: r }); this.mats.push(m); return m; };
    const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.0065, 32), mat('#c9a36b', 0.7));
    blade.rotation.x = Math.PI / 2;
    const red = new THREE.Mesh(new THREE.CircleGeometry(0.0765, 32), mat('#c81e2b', 0.5));
    red.position.z = 0.0036;
    const black = new THREE.Mesh(new THREE.CircleGeometry(0.0765, 32), mat('#111111', 0.45));
    black.position.z = -0.0036; black.rotation.y = Math.PI;
    const head = new THREE.Group(); head.add(blade, red, black); head.scale.y = 1.05;
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.1, 10), mat('#8a5a2b', 0.6));
    handle.scale.z = 0.85;
    handle.position.y = -0.125;
    this.racket.add(head, handle);
    this.racket.traverse(o => { (o as THREE.Mesh).castShadow = castShadow; });
    this.group.add(this.racket);
  }

  update(a: Athlete, m: MatchEngine, time: number) {
    this.motion.update(a, m, time);
    const P = this.motion.pose, r = this.motion.racket;
    const side = a.profile.hand === 1 ? 'R' : 'L';
    const wr = side === 'R' ? P.wristR : P.wristL;
    // The motion already gives valid hand and racket directions. The model's shoulder glides a little with
    // the arm, so shift the wrist until the held blade is exactly where the motion put it (on the ball at contact).
    for (let it = 0; it < 2; it++) {
      this.model.setPose(P);
      this.model.getGripTransform(side, this.gp, this.gq);
      this.gy.set(0, 1, 0).applyQuaternion(this.gq);
      this.err.copy(this.gp).addScaledVector(this.gy, BLADE_FROM_GRIP).sub(r.center);
      wr.sub(this.err);
    }
    this.model.setPose(P);
    this.model.getGripTransform(side, this.gp, this.gq);
    this.racket.quaternion.copy(this.gq);
    this.gy.set(0, 1, 0).applyQuaternion(this.gq);
    this.racket.position.copy(this.gp).addScaledVector(this.gy, BLADE_FROM_GRIP);
  }

  /** Blade centre in world space (after update). */
  get bladeCenter(): THREE.Vector3 { return this.racket.position; }

  dispose() {
    this.model.dispose();
    this.racket.traverse(o => { const mm = o as THREE.Mesh; if (mm.geometry) mm.geometry.dispose(); });
    this.mats.forEach(m => m.dispose());
  }
}
