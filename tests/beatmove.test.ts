// Rally Beat: the players of every level move like people.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Level, loadIndex, loadLevel } from '../src/beat/level';
import { Dancer } from '../src/beat/dancer';
import { createHumanPose, humanDims } from '../src/render/human';

const index = await loadIndex(), levels: Level[] = await Promise.all(index.map(l => loadLevel(l.id)));
describe('rally beat: movement', () => {
  it.each([0, 1, 2, 3])('the players move like people: no sliding feet, no jerks, racket on the ball (part %i)', p => { const part = levels.filter((_, i) => i % 4 === p);
    let slide = 0, acc = 0, gap = 0, sink = 9, stretch = 0, hand = 0, cross = 0, frames = 0; const look = new THREE.Vector3(), d = humanDims(1.78, 0.2);
    for (const L of part) for (const who of [0, 1] as const) {
      const D = new Dancer(L, who, d, L.raw.hands[who]), X = createHumanPose(), dt = 1 / 120, V: THREE.Vector3[] = []; let pf: THREE.Vector3[] | null = null, pw: THREE.Vector3 | null = null;
      for (let t = 0; t < Math.min(L.end, 24); t += dt) {
        D.eval(t, look.set(0, 1, 0), X); frames++; for (const q of Object.values(X)) if (typeof q === 'object') expect(Number.isFinite(q.x + q.y + q.z)).toBe(true); const f = [X.toeL.clone(), X.toeR.clone()];
        if (pf) f.forEach((p, i) => { if (p.y < 0.0255 && pf![i].y < 0.0255) slide = Math.max(slide, Math.hypot(p.x - pf![i].x, p.z - pf![i].z) / dt); }); pf = f; V.push(X.pelvis.clone()); sink = Math.min(sink, X.pelvis.y);
        for (const [h, a] of [[X.hipL, X.ankleL], [X.hipR, X.ankleR]]) stretch = Math.max(stretch, h.distanceTo(a) / (d.thigh + d.shin)); const w = L.raw.hands[who] === 1 ? X.wristR.clone() : X.wristL.clone(); if (pw) hand = Math.max(hand, w.distanceTo(pw) / dt); pw = w; cross = Math.max(cross, (X.toeL.x - X.toeR.x) * (who ? -1 : 1));
      }
      const s = V.map((_, i) => i > 5 && i < V.length - 6 ? V[i + 6].clone().add(V[i - 6]).addScaledVector(V[i], -2).multiplyScalar(400).setY(0).length() : 0).sort((a, b) => a - b); acc = Math.max(acc, s[Math.floor(s.length * 0.98)]);
      for (const h of L.hits) if (h.who === who && h.t < 24) { D.eval(h.t, look, X); gap = Math.max(gap, Math.hypot(D.blade.x - h.p.x, D.blade.y - h.p.y, D.blade.z - h.p.z)); }
    }
    console.log(`movement over ${frames} frames: planted foot ${slide.toFixed(2)} m/s, hips p98 ${acc.toFixed(0)} m/s2, lowest hips ${(sink * 100).toFixed(0)} cm, leg stretch ${stretch.toFixed(2)}, hand up to ${hand.toFixed(0)} m/s, blade-ball ${(gap * 100).toFixed(1)} cm, feet cross ${(cross * 100).toFixed(0)} cm`);
    expect(slide).toBeLessThan(0.6); expect(acc).toBeLessThan(26); expect(sink).toBeGreaterThan(0.45); expect(stretch).toBeLessThan(1.02); expect(gap).toBeLessThan(0.045); expect(hand).toBeLessThan(32);
  });
});
