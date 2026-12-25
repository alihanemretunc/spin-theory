// Body physics: over whole matches the arms and racket must stay outside the player's own body (measured on
// the real skinned surface), joints must stay within human range, and nothing may snap from frame to frame.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { MatchEngine } from '../src/engine/match';
import { AIController } from '../src/engine/ai';
import { makeProfile } from '../src/engine/profiles';
import { StyleId } from '../src/engine/types';
import { CharacterView } from '../src/render/character';
import { TABLE } from '../src/engine/physics';

/** Skinned trunk surface points (skeleton bones 0..3 = pelvis, spine, chest), thinned out. */
function trunkSampler(cv: CharacterView) {
  const picks: { mesh: THREE.SkinnedMesh; i: number }[] = [];
  for (const mesh of cv.model.meshes) {
    const si = mesh.geometry.getAttribute('skinIndex'), sw = mesh.geometry.getAttribute('skinWeight');
    if (!mesh.visible) continue;
    for (let i = 0; i < si.count; i += 5) {
      let w = 0;
      for (let k = 0; k < 4; k++) if (si.getComponent(i, k) <= 3) w += sw.getComponent(i, k);
      if (w > 0.97) picks.push({ mesh, i });
    }
  }
  const pts = picks.map(() => new THREE.Vector3());
  return { n: picks.length, update() { cv.model.group.updateMatrixWorld(true); cv.model.skeleton.update(); picks.forEach((p, k) => p.mesh.getVertexPosition(p.i, pts[k])); return pts; } };
}

function run(sa: StyleId, sb: StyleId, handB: 1 | -1, seed: number, seconds: number) {
  const A = makeProfile({ id: 'pa' + seed, name: 'Alpha One', nation: 'SWE', style: sa, level: 70, hand: 1 });
  const B = makeProfile({ id: 'pb' + seed, name: 'Beta Two', nation: 'JPN', style: sb, level: 70, hand: handB });
  const m = new MatchEngine(A, B, new AIController({ seed: seed * 3 + 1 }), new AIController({ seed: seed * 7 + 2 }), { format: { bestOf: 7, pointsPerGame: 11 }, seed });
  const cv = [new CharacterView(A, false), new CharacterView(B, false)];
  const samplers = cv.map(trunkSampler);
  const R = { frames: 0, bad: {} as Record<string, number>, worst: 0, worstAt: '', wristBend: [] as number[], elbow: [] as number[], jerk: {} as Record<string, number>, jumps: 0, steps: 0, table: 0, maxHand: 0 };
  const prev = cv.map(() => null as null | THREE.Vector3[]), pv = cv.map(() => null as null | THREE.Vector3[]);
  const dt = 1 / 120;
  const q = new THREE.Vector3(), ax = new THREE.Vector3(), c = new THREE.Vector3();
  for (let f = 0; f < seconds / dt; f++) {
    m.update(dt);
    for (let i = 0; i < 2; i++) {
      const a = m.athletes[i], v = cv[i], p = v.motion.pose;
      v.update(a, m, m.time);
      const rs = a.hand === 1;
      const tag = `${a.swing?.stroke ?? (v.motion as any).plan?.key ?? (v.motion as any).idleKey}`;
      // ---- frame-to-frame continuity of every joint
      const J = [p.pelvis, p.chest, p.head, p.elbowL, p.wristL, p.elbowR, p.wristR, p.kneeL, p.kneeR, v.bladeCenter].map(x => x.clone());
      if (prev[i] && f > 60) {
        R.steps++;
        const vel = J.map((x, k) => x.clone().sub(prev[i]![k]).multiplyScalar(1 / dt));
        const names = ['pelvis', 'chest', 'head', 'elbowL', 'wristL', 'elbowR', 'wristR', 'kneeL', 'kneeR', 'blade'];
        if (pv[i]) vel.forEach((x, k) => {
          const dv = x.distanceTo(pv[i]![k]), lim = k < 3 ? 2.2 : names[k] === 'blade' ? 9 : k === (rs ? 6 : 4) || k === (rs ? 5 : 3) ? 6 : k >= 7 ? 9 : 5;
          if (dv > lim) { R.jumps++; const key = names[k] + ' ' + tag; R.jerk[key] = (R.jerk[key] ?? 0) + 1; }
        });
        R.maxHand = Math.max(R.maxHand, vel[rs ? 6 : 4].length());
        pv[i] = vel;
      }
      prev[i] = J;
      if (f % 6) continue;
      // ---- arms and racket against the trunk surface
      R.frames++;
      const pts = samplers[i].update();
      ax.subVectors(p.chest, p.pelvis).normalize();
      const S: [string, THREE.Vector3, number][] = [];
      for (const s of ['L', 'R'] as const) {
        const el = p[`elbow${s}`], wr = p[`wrist${s}`], h = p[`handDir${s}`];
        S.push([`elbow`, el, 0.02], [`forearm`, el.clone().lerp(wr, 0.4), 0.02], [`forearm`, el.clone().lerp(wr, 0.75), 0.015], [`wrist`, wr, 0.015], [`hand`, wr.clone().addScaledVector(h, 0.09), 0.015]);
      }
      S.push(['racket', v.bladeCenter.clone(), 0.0], ['racket', v.bladeCenter.clone().addScaledVector(v.motion.racket.tip, 0.06), 0]);
      for (const [n, s, r] of S) {
        let bd = 1e9, bi = 0;
        for (let k = 0; k < pts.length; k++) { const d = pts[k].distanceToSquared(s); if (d < bd) { bd = d; bi = k; } }
        if (bd > 0.05) continue;
        // outward direction at the nearest surface point = away from the spine
        const t = c.subVectors(pts[bi], p.pelvis).dot(ax);
        q.copy(p.pelvis).addScaledVector(ax, t);
        const out = c.subVectors(pts[bi], q).normalize(), depth = r - s.clone().sub(pts[bi]).dot(out);
        const along = s.clone().sub(p.pelvis).dot(ax);
        if (along > -0.12 && along < 0.5 && depth > 0.012) { const key = n + ' ' + tag; R.bad[key] = (R.bad[key] ?? 0) + 1; if (depth > R.worst) { R.worst = depth; R.worstAt = key + ' t' + m.time.toFixed(2) + ' p' + i; } }
      }
      // ---- racket against the table top
      const bc = v.bladeCenter, n = v.motion.racket.normal;
      if (Math.abs(bc.x) < TABLE.halfW && Math.abs(bc.z) < TABLE.halfL) { const low = bc.y - 0.075 * Math.sqrt(1 - n.y * n.y); if (low < TABLE.H - 0.03 && bc.y > TABLE.H - 0.1) R.table++; }
      // ---- joint ranges (racket arm)
      const el = rs ? p.elbowR : p.elbowL, wr = rs ? p.wristR : p.wristL, sh = rs ? p.shoulderR : p.shoulderL, h = rs ? p.handDirR : p.handDirL;
      const fo = wr.clone().sub(el).normalize();
      R.wristBend.push(fo.angleTo(h) * 180 / Math.PI);
      R.elbow.push(180 - el.clone().sub(sh).angleTo(fo) * 180 / Math.PI);
    }
  }
  return R;
}

describe('body physics', () => {
  it('arms and racket never pass through the body, joints stay human, nothing snaps', () => {
    const runs = [run('looper', 'allround', 1, 1, 70), run('chopper', 'hitter', -1, 2, 60), run('blocker', 'penhold', 1, 3, 50)];
    const frames = runs.reduce((s, r) => s + r.frames, 0);
    const sum = (k: 'bad' | 'jerk') => { const o: Record<string, number> = {}; for (const r of runs) for (const [a, b] of Object.entries(r[k])) o[a] = (o[a] ?? 0) + b; return Object.entries(o).sort((a, b) => b[1] - a[1]); };
    const bad = sum('bad'), jerk = sum('jerk'), inside = bad.reduce((s, x) => s + x[1], 0), steps = runs.reduce((s, r) => s + r.steps, 0), jumps = runs.reduce((s, r) => s + r.jumps, 0);
    const wb = runs.flatMap(r => r.wristBend), el = runs.flatMap(r => r.elbow);
    console.log(`body: ${frames} poses, ${inside} contacts inside the body (${(inside / frames * 100).toFixed(2)}%), deepest ${(Math.max(...runs.map(r => r.worst)) * 100).toFixed(1)} cm; jumps ${jumps} in ${steps} steps; wrist bend max ${wb.reduce((a, b) => Math.max(a, b), 0).toFixed(0)}°, elbow ${el.reduce((a, b) => Math.min(a, b), 999).toFixed(0)}..${el.reduce((a, b) => Math.max(a, b), 0).toFixed(0)}°; blade in table ${runs.reduce((s, r) => s + r.table, 0)}; hand speed max ${Math.max(...runs.map(r => r.maxHand)).toFixed(1)} m/s`);
    if (process.env.MOTION_DIAG) { console.log('inside', bad.slice(0, 25)); console.log('jumps', jerk.slice(0, 25)); console.log(runs.map(r => r.worstAt)); }
    expect(inside / frames).toBeLessThan(0.005);
    expect(jumps / steps).toBeLessThan(0.004);
    expect(wb.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(75);
    expect(el.reduce((a, b) => Math.min(a, b), 999)).toBeGreaterThan(20);
  });
});
