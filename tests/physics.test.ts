import { describe, it, expect } from 'vitest';
import { stepBall, predict, TABLE, SURFACE_Y, PHYS, spinComponents, spinFrom, BallState } from '../src/engine/physics';

const ball = (p: any, v: any, w = { x: 0, y: 0, z: 0 }): BallState => ({ p: { ...p }, v: { ...v }, w: { ...w } });

describe('physics', () => {
  it('dropped from 30cm bounces to about 23cm (ITTF table law 2.1.3)', () => {
    const b = ball({ x: 0, y: SURFACE_Y + 0.30, z: 0.5 }, { x: 0, y: 0, z: 0 });
    let bounced = false, maxY = 0;
    for (let i = 0; i < 400; i++) {
      const ev = stepBall(b, PHYS.dt);
      if (ev?.kind === 'table') { if (bounced) break; bounced = true; }
      if (bounced) maxY = Math.max(maxY, b.p.y - SURFACE_Y);
    }
    expect(maxY).toBeGreaterThan(0.215);
    expect(maxY).toBeLessThan(0.245);
  });
  it('topspin dips, backspin floats', () => {
    const range = (top: number) => {
      const w = spinFrom(top, 0, 0, -1);
      const p = predict(ball({ x: 0, y: 1.0, z: 1.6 }, { x: 0, y: 1.2, z: -14 }, w), 2, 1);
      const e = p.events.find(e => e.ev.kind === 'table' || e.ev.kind === 'floor')!;
      return p.samples[e.index].p.z;
    };
    const top = range(600), none = range(0), back = range(-300);
    expect(top).toBeGreaterThan(none); // lands shorter (less negative z travelled)
    expect(back).toBeLessThan(none);
  });
  it('backspin checks up on the bounce, topspin kicks', () => {
    const after = (top: number) => {
      const b = ball({ x: 0, y: SURFACE_Y + 0.001, z: -0.5 }, { x: 0, y: -3, z: -5 }, spinFrom(top, 0, 0, -1));
      stepBall(b, PHYS.dt);
      return -b.v.z;
    };
    expect(after(400)).toBeGreaterThan(after(0));
    expect(after(0)).toBeGreaterThanOrEqual(after(-400) - 0.05);
  });
  it('spin decomposition round-trips', () => {
    const w = spinFrom(300, -120, 0.3, -1);
    const c = spinComponents(w, { x: 0.3 * 5, y: 0, z: -5 });
    expect(c.top).toBeCloseTo(300, 6);
    expect(c.side).toBeCloseTo(-120, 6);
  });
  it('sidespin curves to the hitter right when side > 0', () => {
    const p = predict(ball({ x: 0, y: 1.0, z: 1.6 }, { x: 0, y: 1.5, z: -10 }, spinFrom(0, 400, 0, -1)), 2, 1);
    const last = p.samples[p.events[0].index].p;
    expect(last.x).toBeGreaterThan(0.05); // near player's right is +x
  });
  it('net stops a low ball', () => {
    const p = predict(ball({ x: 0, y: 0.88, z: 0.4 }, { x: 0, y: 0, z: -6 }), 2, 2);
    expect(p.events[0].ev.kind).toBe('net');
  });
  it('loop at 18 m/s with heavy topspin lands on the table', () => {
    const w = spinFrom(650, 0, 0, -1);
    const p = predict(ball({ x: 0, y: 1.0, z: 1.8 }, { x: 0, y: 2.2, z: -18 }, w), 2, 1);
    const e = p.events[0];
    expect(e.ev.kind).toBe('table');
    if (e.ev.kind === 'table') expect(e.ev.side).toBe(-1);
  });
});
