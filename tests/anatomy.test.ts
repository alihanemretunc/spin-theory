// Every key position of every stroke must be possible for a human arm, and the body must turn like a pro's:
// hips and shoulders drive the forehand, and the hips lead the backhand from the free side to the racket side.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Motion } from '../src/render/motion';
import { humanDims } from '../src/render/human';
import { STROKE_KF, StrokeKF, KF } from '../src/render/technique';

const enumC = { az: 0, px: 3, roll: 6, flex: 7, dev: 8 };
const v = () => new THREE.Vector3(), D = 180 / Math.PI;

describe('technique', () => {
  it('every key position is anatomically possible', () => {
    const mo: any = new Motion(humanDims(1.78), 1); mo.R.set(1, 0, 0); mo.F.set(0, 0, -1);
    const out: { name: string; reach: number; elbow: number; tip: number; face: number; gap: number; inside: number }[] = [];
    const look = (name: string, q: KF, wing: 'fh' | 'bh', at: readonly number[] | null, y: number) => {
      const k: Float64Array = mo.keyOf(q, wing, new Float64Array(24)), B = mo.body2; mo.solveBody(k, 0, v(), B, -1);
      const ball = v(); let w: THREE.Vector3;
      if (at) { mo.S2W(at[0], y, at[1], 0, ball); w = mo.wristFor(k, B, ball, 0, v(), { contact: q, wing }).clone(); } else w = mo.fromArm(k, enumC.az, B.shR, B.psi, v());
      const el = v(), wr = v(), h = v(), n = v(), t = v();
      mo.ik(B.shR, w, mo.S2W(k[3], k[4], k[5], B.psi, v()), 0, el, wr); mo.orient(k, B.shR, el, wr, h, n, t);
      const td = v(), nd = v(), sg = wing === 'fh' ? 1 : -1; mo.S2W(...q.tip, 0, td).normalize(); mo.S2W(q.face[0] * sg, q.face[1] * sg, q.face[2] * sg, 0, nd); nd.addScaledVector(td, -nd.dot(td)).normalize();
      const c = wr.clone().addScaledVector(h, mo.dims.handToGrip).addScaledVector(n, 0.022).addScaledVector(t, 0.125);
      out.push({ name, reach: w.distanceTo(B.shR) / (mo.dims.upperArm + mo.dims.forearm), elbow: 180 - el.clone().sub(B.shR).angleTo(wr.clone().sub(el)) * D, tip: t.angleTo(td) * D, face: n.angleTo(nd) * D, gap: at ? c.distanceTo(ball) * 100 : 0,
        inside: Math.max(mo.depth(el, 0.03, B), mo.depth(wr, 0.03, B), mo.depth(c, 0.05, B)) * 100 });
    };
    const Y: Record<string, number> = { loop: 1, drive: 1, smash: 1.25, flick: 0.9, push: 0.88, block: 0.98, chop: 0.85, lob: 0.95 };
    for (const [tab, w] of [[STROKE_KF.FH, 'fh'], [STROKE_KF.BH, 'bh']] as const) for (const [s, k] of Object.entries(tab)) { look(`${w} ${s} back`, k.back, w, null, 0); look(`${w} ${s} contact`, k.contact, w, k.at, Y[s]); look(`${w} ${s} finish`, k.finish, w, null, 0); }
    for (const [s, k] of Object.entries(STROKE_KF.SERVE)) { look(`serve ${s} hold`, k.hold, k.wing, null, 0); look(`serve ${s} back`, k.back, k.wing, null, 0); look(`serve ${s} contact`, k.contact, k.wing, k.at, 0.95); look(`serve ${s} finish`, k.finish, k.wing, null, 0); }
    const odd = out.filter(o => o.gap > 1.5 || o.reach > 1.0 || o.reach < 0.4 || o.inside > 2 || (!o.name.startsWith('serve') && (o.tip > 45 || o.face > 45)));
    if (process.env.MOTION_DIAG || odd.length) console.log((process.env.MOTION_DIAG === '2' ? out : odd).map(o => `${o.name.padEnd(20)} reach ${o.reach.toFixed(2)} elbow ${o.elbow.toFixed(0)} tip off ${o.tip.toFixed(0)} face off ${o.face.toFixed(0)} gap ${o.gap.toFixed(1)} cm inside ${o.inside.toFixed(1)}`).join('\n'));
    expect(odd.map(o => o.name)).toEqual([]);
  });

  it('the body does the work: large trunk turn on the forehand, hips lead the backhand', () => {
    const turn = (k: StrokeKF, c: 'hip' | 'chest') => k.finish[c] - k.back[c];
    for (const s of ['loop', 'drive', 'smash']) {
      expect(turn(STROKE_KF.FH[s], 'chest'), `fh ${s} chest`).toBeLessThan(-105);
      expect(turn(STROKE_KF.FH[s], 'hip'), `fh ${s} hip`).toBeLessThan(-68);
      expect(turn(STROKE_KF.BH[s], 'hip'), `bh ${s} hip`).toBeGreaterThan(36);
      expect(turn(STROKE_KF.BH[s], 'chest'), `bh ${s} chest`).toBeGreaterThan(50);
      expect(STROKE_KF.BH[s].back.shift).toBeLessThan(-0.4);   // load the free-side leg ...
      expect(STROKE_KF.BH[s].finish.shift).toBeGreaterThan(0.4); // ... finish on the racket-side leg
    }
  });
});
