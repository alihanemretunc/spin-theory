import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { HumanModel, HumanLooks, HumanPose, humanDims } from '../src/render/human';

const LOOKS: HumanLooks[] = [
  { skin: '#e0b898', hair: '#3a2416', hairStyle: 0, beard: 0, shirt: '#1d4fa8', trim: '#ffffff', shorts: '#111827', height: 1.78, build: 0.5, seed: 1 },
  { skin: '#9a6a48', hair: '#141010', hairStyle: 3, beard: 2, shirt: '#b3202c', trim: '#f2c14e', shorts: '#1a1a1a', height: 1.86, build: 0.8, seed: 2 },
  { skin: '#5a3a28', hair: '#0d0b0a', hairStyle: 2, beard: 1, shirt: '#0f7a4a', trim: '#ffffff', shorts: '#0d2a1e', height: 1.68, build: 0.2, seed: 3 },
];

function boneMatricesFinite(m: HumanModel): boolean {
  m.group.updateMatrixWorld(true);
  m.skeleton.update();
  for (const v of m.skeleton.boneMatrices) if (!Number.isFinite(v)) return false;
  for (const b of m.bones) for (const v of b.matrixWorld.elements) if (!Number.isFinite(v)) return false;
  return true;
}

/** crouched pose: knees bent ~90 deg, trunk leaning forward, racket arm forward */
function crouchPose(m: HumanModel, root: THREE.Vector3, fwd: THREE.Vector3, knee: number): HumanPose {
  const p = m.standingPose(root, fwd);
  const d = m.dims;
  const F = new THREE.Vector3(fwd.x, 0, fwd.z).normalize();
  const flex = knee * Math.PI / 180;
  // thigh tilted forward by flex/2, shin back by flex/2 (feet stay under the hips)
  const hipH = d.ankleY + (d.thigh + d.shin) * Math.cos(flex / 2);
  const drop = d.pelvisY - hipH;
  for (const k of ['pelvis', 'chest', 'head', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'wristL', 'wristR', 'hipL', 'hipR'] as const) p[k].y -= drop;
  for (const s of ['L', 'R'] as const) {
    const hip = p[`hip${s}`], ankle = p[`ankle${s}`];
    ankle.x = hip.x; ankle.z = hip.z - F.z * 0.0;
    const thighDir = new THREE.Vector3(0, -Math.cos(flex / 2), 0).addScaledVector(F, Math.sin(flex / 2));
    p[`knee${s}`].copy(hip).addScaledVector(thighDir, d.thigh);
  }
  p.chest.addScaledVector(F, 0.15);
  p.head.addScaledVector(F, 0.2);
  p.wristR.copy(p.chest).addScaledVector(F, 0.45).y -= 0.25;
  p.elbowR.lerpVectors(p.shoulderR, p.wristR, 0.5).y -= 0.12;
  return p;
}

describe('HumanModel', () => {
  it('builds three different looks under the triangle budget', () => {
    for (const l of LOOKS) {
      const m = new HumanModel(l, false);
      expect(m.triangles).toBeGreaterThan(5000);
      expect(m.triangles).toBeLessThan(25000);
      let idx = 0;
      for (const mesh of m.meshes) idx += (mesh.geometry.index?.count ?? 0) / 3;
      expect(idx).toBe(m.triangles);
      for (const mesh of m.meshes) {
        expect(mesh.frustumCulled).toBe(false);
        const pos = mesh.geometry.getAttribute('position').array as ArrayLike<number>;
        for (let i = 0; i < pos.length; i++) expect(Number.isFinite(pos[i])).toBe(true);
      }
      m.dispose();
    }
  });

  it('poses without NaN (standing and bent knees)', () => {
    for (const l of LOOKS) {
      const m = new HumanModel(l, true);
      const root = new THREE.Vector3(0.4, 0, -1.2), fwd = new THREE.Vector3(0, 0, -1);
      m.setPose(m.standingPose(root, fwd));
      expect(boneMatricesFinite(m)).toBe(true);
      m.setPose(crouchPose(m, root, fwd, 95));
      expect(boneMatricesFinite(m)).toBe(true);
      // degenerate input (everything at one point) must not produce NaN either
      const p = m.standingPose(root, fwd);
      p.elbowR.copy(p.shoulderR); p.wristR.copy(p.shoulderR); p.kneeL.copy(p.hipL);
      p.palmL.set(0, 0, 0); p.handDirR.set(0, 0, 0); p.chestFwd.set(0, 1, 0);
      m.setPose(p);
      expect(boneMatricesFinite(m)).toBe(true);
    }
  });

  it('places the standing feet and hands where the pose asks', () => {
    const m = new HumanModel(LOOKS[0], false);
    const p = m.standingPose(new THREE.Vector3(1, 0, 2), new THREE.Vector3(1, 0, 0));
    m.setPose(p);
    m.group.updateMatrixWorld(true);
    const pos = new THREE.Vector3();
    m.bones.find(b => b.name === 'footL')!.getWorldPosition(pos);
    expect(pos.distanceTo(p.ankleL)).toBeLessThan(0.01);
    m.bones.find(b => b.name === 'handR')!.getWorldPosition(pos);
    expect(pos.distanceTo(p.wristR)).toBeLessThan(0.02);
  });

  it('dims scale with height', () => {
    const a = humanDims(1.68), b = humanDims(1.9);
    expect(b.pelvisY / a.pelvisY).toBeCloseTo(1.9 / 1.68, 5);
    expect(b.thigh).toBeGreaterThan(a.thigh);
    expect(b.upperArm).toBeGreaterThan(a.upperArm);
    const ma = new HumanModel({ ...LOOKS[0], height: 1.68 }, false), mb = new HumanModel({ ...LOOKS[0], height: 1.9 }, false);
    expect(mb.dims.spine).toBeGreaterThan(ma.dims.spine);
    // whole-body height of the mesh tracks looks.height
    for (const [m, h] of [[ma, 1.68], [mb, 1.9]] as const) {
      const box = new THREE.Box3();
      for (const mesh of m.meshes) { mesh.geometry.computeBoundingBox(); box.union(mesh.geometry.boundingBox!); }
      expect(box.max.y).toBeGreaterThan(h * 0.97);
      expect(box.max.y).toBeLessThan(h * 1.03);
    }
  });
});
