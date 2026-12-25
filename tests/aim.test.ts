// The cursor decides where the ball goes: every spot of the far half, and every spot beside or beyond the table.
import { describe, it, expect } from 'vitest';
import { executeShot, DEBUG, onTable } from '../src/engine/stroke';
import { predict, spinFrom, TABLE, SURFACE_Y, BallState } from '../src/engine/physics';
import { makeProfile } from '../src/engine/profiles';
import { Rng } from '../src/engine/math';
import { StrokeType } from '../src/engine/types';
import { aimedStroke } from '../src/engine/human';

const me = makeProfile({ id: 'you', name: 'You', nation: 'TUR', style: 'looper', level: 55, hand: 1 });
const hitter = { attrs: me.attrs, fh: me.fh, bh: me.bh, blade: me.blade, hand: 1 as const, side: 1 as const };

/** where the ball comes down through table height (or first touches the table) */
function comesDown(b: BallState): { x: number; z: number; net: boolean } {
  const path = predict(b, 3, 1); let net = false;
  for (const e of path.events) if (e.ev.kind === 'net') net = true;
  for (let i = 1; i < path.samples.length; i++) {
    const a = path.samples[i - 1].p, c = path.samples[i].p, ev = path.events.find(e => e.index === i);
    if (ev?.ev.kind === 'table') return { x: ev.ev.x, z: ev.ev.z, net };
    if (a.y >= SURFACE_Y && c.y < SURFACE_Y) return { x: c.x, z: c.z, net };
  }
  const l = path.samples[path.samples.length - 1].p; return { x: l.x, z: l.z, net };
}

describe('aiming', () => {
  it('the ball lands where the cursor is, on every part of the table and off it', () => {
    DEBUG.noNoise = true; DEBUG.perfectRead = true;
    // typical balls: a deep topspin met behind the table, a high one, and a short backspin ball met over the table
    const balls: { p: { x: number; y: number; z: number }; v: [number, number, number]; top: number; over: boolean }[] = [
      { p: { x: 0.3, y: 1.0, z: 1.75 }, v: [0.3, 0.2, 5.5], top: 180, over: false },
      { p: { x: -0.5, y: 0.95, z: 2.1 }, v: [-0.6, -0.8, 6], top: 200, over: false },
      { p: { x: 0.0, y: 1.25, z: 1.6 }, v: [0, 0, 4], top: 60, over: false },
      { p: { x: 0.2, y: 0.92, z: 0.95 }, v: [0.1, -0.1, 2.4], top: -200, over: true },
    ];
    const errs: { e: number; where: string; on: boolean }[] = [];
    for (const [i, B] of balls.entries()) for (const charge of [0.15, 0.5, 0.9]) for (let x = -1.1; x <= 1.11; x += 0.22) for (const z of [0.12, 0.25, 0.4, 0.6, 0.8, 1.0, 1.15, 1.3, 1.36, 1.6, 2.1]) {
      const ball: BallState = { p: { ...B.p }, v: { x: B.v[0], y: B.v[1], z: B.v[2] }, w: spinFrom(B.top, 0, B.v[0], B.v[2]) };
      const t = { x, z: -z }, st: { stroke: StrokeType; power: number } = aimedStroke(ball, B.top, charge, t, 'fh', 'allround');
      const out = executeShot(hitter, ball, { stroke: st.stroke, wing: 'fh', power: st.power, target: t, manualOpen: 0, perceivedTop: 0, perceivedSide: 0, quality: 0.9, pressure: 0, fatigue: 0 }, new Rng(3));
      const land = comesDown({ p: { ...B.p }, v: out.v, w: out.w });
      errs.push({ e: Math.hypot(land.x - t.x, land.z - t.z), on: onTable(t.x, t.z), where: `ball ${i} charge ${charge} ${st.stroke} target ${x.toFixed(2)},${z} -> ${land.x.toFixed(2)},${(-land.z).toFixed(2)}${land.net ? ' net' : ''}` });
    }
    DEBUG.noNoise = false; DEBUG.perfectRead = false;
    const bad = errs.filter(e => e.e > 0.08).sort((a, b) => b.e - a.e), on = errs.filter(e => e.on);
    console.log(`aim: ${errs.length} spots, mean error on the table ${(on.reduce((s, e) => s + e.e, 0) / on.length * 100).toFixed(1)} cm, ${bad.length} further than 8 cm off`);
    if (bad.length) console.log(bad.filter((_, i) => i % Math.ceil(bad.length / 25) === 0).map(b => `${(b.e * 100).toFixed(0)} cm: ${b.where}`).join('\n'));
    expect(bad.length / errs.length).toBeLessThan(0.02);
  });
});
void TABLE;
