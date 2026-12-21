import { describe, it, expect } from 'vitest';
import { solveShot, executeShot, executeServe, isShortBall, HitterInfo } from '../src/engine/stroke';
import { predict, spinFrom, BallState, SURFACE_Y } from '../src/engine/physics';
import { Rng } from '../src/engine/math';
import { RUBBERS, BLADES } from '../src/engine/equipment';

const attrs = (v: number) => ({ forehand: v, backhand: v, serve: v, receive: v, footwork: v, spin: v, power: v, control: v, stamina: v, mental: v });
const hitter = (v = 70, side: 1 | -1 = 1): HitterInfo => ({ attrs: attrs(v), fh: RUBBERS[1], bh: RUBBERS[1], blade: BLADES[1], hand: 1, side });

function landing(b: BallState) {
  const p = predict(b, 3, 1);
  const e = p.events[0];
  return e;
}

describe('solver', () => {
  const cases: [number, number, number, number, number][] = [
    // contact x,y,z, target x,z
    [0.4, 1.0, 1.7, -0.5, -1.1], [-0.3, 0.95, 1.5, 0.6, -0.9], [0, 1.05, 2.5, 0, -1.2], [0.5, 0.92, 1.2, 0.3, -0.4],
  ];
  for (const [cx, cy, cz, tx, tz] of cases) {
    for (const [spd, top] of [[18, 600], [12, 200], [5.5, -300], [8, -600], [24, 80]]) {
      it(`hits (${tx},${tz}) from (${cx},${cy},${cz}) at ${spd} m/s top ${top}`, () => {
        const sol = solveShot({ x: cx, y: cy, z: cz }, { x: tx, z: tz }, spd, top, 0, 'rally', 1);
        const w = spinFrom(top, 0, sol.v.x, sol.v.z);
        const e = landing({ p: { x: cx, y: cy, z: cz }, v: sol.v, w })!;
        expect(e.ev.kind).toBe('table');
        if (e.ev.kind === 'table') {
          expect(e.ev.side).toBe(-1);
          expect(Math.hypot(e.ev.x - tx, e.ev.z - tz)).toBeLessThan(0.08);
        }
      });
    }
  }
  it('solver is fast enough', () => {
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) solveShot({ x: 0.3, y: 1, z: 1.8 }, { x: -0.4, z: -1.0 }, 18, 600, 0, 'rally', 1);
    expect((performance.now() - t0) / 20).toBeLessThan(25);
  });
});

describe('serve', () => {
  for (const spin of ['back', 'top', 'side', 'sideBack', 'sideTop', 'noSpin'] as const) {
    for (const length of ['short', 'half', 'long'] as const) {
      it(`serve ${spin} ${length} is legal and on target`, () => {
        const tz = length === 'short' ? -0.45 : length === 'half' ? -0.95 : -1.2;
        const contact = { x: 0.3, y: SURFACE_Y + (length === 'short' ? 0.2 : length === 'half' ? 0.14 : 0.09), z: 1.45 };
        const out = executeServe(hitter(85), contact, { spin, length, target: { x: -0.3, z: tz } }, 1, 0, new Rng(5));
        const p = predict({ p: contact, v: out.v, w: out.w }, 3, 2);
        const t = p.events.filter(e => e.ev.kind === 'table');
        expect(t.length).toBe(2);
        const [a, b] = t.map(e => e.ev as any);
        expect(a.side).toBe(1);
        expect(b.side).toBe(-1);
        expect(Math.abs(b.z - tz)).toBeLessThan(0.12);
        expect(Math.abs(b.x - -0.3)).toBeLessThan(0.12);
        if (length === 'short' && (spin === 'back' || spin === 'noSpin' || spin === 'sideBack')) {
          expect(isShortBall({ p: contact, v: out.v, w: out.w }, -1)).toBe(true);
        }
      });
    }
  }
});

describe('spin read', () => {
  it('misreading heavy backspin puts a block/drive into the net more often', () => {
    const rng = new Rng(3);
    let netRead = 0, netMiss = 0;
    for (let i = 0; i < 60; i++) {
      const ball: BallState = { p: { x: 0.3, y: 0.95, z: -1.6 }, v: { x: 0, y: 0.5, z: -3 }, w: spinFrom(-500, 0, 0, -1) };
      for (const perceived of [-500, 0]) {
        const out = executeShot(hitter(70, -1), ball, { stroke: 'drive', wing: 'fh', power: 0.4, target: { x: 0, z: 1.0 }, manualOpen: 0,
          perceivedTop: perceived, perceivedSide: 0, quality: 1, pressure: 0, fatigue: 0 }, rng);
        const e = landing({ p: { ...ball.p }, v: out.v, w: out.w })!;
        const good = e.ev.kind === 'table' && e.ev.side === 1;
        if (!good) { if (perceived === 0) netMiss++; else netRead++; }
      }
    }
    expect(netMiss).toBeGreaterThan(netRead + 20);
  });
});
