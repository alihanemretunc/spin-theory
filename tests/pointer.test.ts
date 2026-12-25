// Mouse play from click to landing, through the real controller, engine and referee.
import { describe, it, expect } from 'vitest';
import { MatchEngine } from '../src/engine/match';
import { HumanController, newHumanInput, POWER } from '../src/engine/human';
import { FeederController } from '../src/game/drills';
import { makeProfile } from '../src/engine/profiles';
import { solveShot, onTable } from '../src/engine/stroke';
import { spinFrom, TABLE, SURFACE_Y } from '../src/engine/physics';
import { ASSIST_PRESETS } from '../src/game/state';

function rig(mode: 'easy' | 'normal', firstServer: 0 | 1, seed = 5) {
  const inp = newHumanInput(); inp.assists = { ...ASSIST_PRESETS[mode].assists, autoReturn: false }; inp.tempo = ASSIST_PRESETS[mode].tempo;
  const hc = new HumanController(inp);
  const m = new MatchEngine(makeProfile({ id: 'you', name: 'You', nation: 'TUR', style: 'looper', level: 55, hand: 1 }), makeProfile({ id: 'c', name: 'C C', nation: 'SWE', style: 'allround', level: 50, hand: 1 }), hc, new FeederController(), { format: { bestOf: 1, pointsPerGame: 11 }, seed, practice: true, firstServer });
  return { inp, hc, m };
}

/** One fed ball, one click held for `hold` seconds; returns where the ball came down and how the point ended. */
function click(mode: 'easy' | 'normal', target: { x: number; z: number }, hold: number, seed: number, from = 0.3) {
  const { inp, hc, m } = rig(mode, 1, seed);
  m.forceServeWait();
  const p0 = { x: 0, y: 1, z: -(TABLE.halfL + 0.25) }, sol = solveShot(p0, { x: 0.25, z: 1.0 }, 7.5, 180, 0, 'rally', -1, 0.06);
  let down: { x: number; z: number } | null = null, speed = 0, how = '', winner = -1, py = 0, power = 0;
  m.on(e => { if (e.type === 'hit' && e.who === 0) { speed = e.shot.speed; power = hc.lastPower; if (process.env.MOTION_DIAG) console.log('HIT', e.shot.stroke, e.shot.wing, e.shot.power.toFixed(2), e.shot.speed.toFixed(1), 'at', e.shot.contact.y.toFixed(2), e.shot.contact.z.toFixed(2), 'top', e.shot.top.toFixed(0)); } if (e.type === 'bounce' && e.side === -1 && speed && !down) down = { x: e.x, z: e.z }; if (e.type === 'point') { how = e.rec.how; winner = e.rec.winner; } });
  m.feedBall(1, { p: p0, v: sol.v, w: spinFrom(180, 0, sol.v.x, sol.v.z) });
  let t = 0; inp.aim = { ...target };
  const dt = 1 / 240 / inp.tempo;
  while ((m.phase as string) === 'rally' && t < 8) {
    if (t === 0) { /* reaction */ } else if (Math.abs(t - from) < dt / 2) { inp.queue.push({ kind: 'hit', lane: null, aimed: true }); inp.holding = true; }
    if (t > from + hold) inp.holding = false;
    py = m.ball.p.y; m.update(1 / 240); t += dt;
    if (speed && !down && py >= SURFACE_Y && m.ball.p.y < SURFACE_Y && m.ball.p.z < 0) down = { x: m.ball.p.x, z: m.ball.p.z };
  }
  return { down: down as { x: number; z: number } | null, speed, how, winner, power };
}

describe('mouse play', () => {
  it('Easy: the ball comes down where you clicked, and off the table means out', () => {
    let sum = 0, n = 0, worst = 0, wrong = 0; const log: string[] = [];
    let seed = 1;
    for (let x = -1.0; x <= 1.01; x += 0.25) for (const z of [0.3, 0.6, 0.9, 1.15, 1.3, 1.6, 2.2]) {
      const r = click('easy', { x, z: -z }, 0.3, seed++);
      if (!r.down) { if (onTable(x, -z) || r.winner !== 1) { log.push(`no landing for ${x},${z}: ${r.how}`); wrong++; } continue; } // clipped the net post on the way out
      const e = Math.hypot(r.down.x - x, r.down.z + z), clear = Math.abs(Math.abs(x) - TABLE.halfW) > 0.1 && Math.abs(z - TABLE.halfL) > 0.1;
      sum += e; n++; worst = Math.max(worst, e);
      if (clear && onTable(x, -z) !== (r.winner !== 1 || r.how === 'secondBounce')) { wrong++; log.push(`${x},${z}: ${r.how} winner ${r.winner}`); }
    }
    console.log(`pointer: ${n} clicks, mean ${(sum / n * 100).toFixed(1)} cm from the cursor, worst ${(worst * 100).toFixed(0)} cm, ${wrong} wrong results ${log.slice(0, 6).join('; ')}`);
    expect(sum / n).toBeLessThan(0.06);
    expect(wrong).toBe(0);
  });

  it('holding builds power: harder shots, and overcharged ones scatter', () => {
    const t = { x: -0.3, z: -1.05 }, avg = (h: number, from = 0.3) => { const r = Array.from({ length: 8 }, (_, i) => click('easy', t, h, 100 + i, from)); return { v: r.reduce((s, x) => s + x.speed, 0) / 8, p: r[0].power, e: r.reduce((s, x) => s + (x.down ? Math.hypot(x.down.x - t.x, x.down.z - t.z) : 0.5), 0) / 8 }; };
    const tap = avg(0.03), mid = avg(0.25), full = avg(2, 0.05);
    console.log(`power: tap ${(tap.p * 100).toFixed(0)}% ${(tap.v * 3.6).toFixed(0)} km/h (${(tap.e * 100).toFixed(0)} cm), medium ${(mid.p * 100).toFixed(0)}% ${(mid.v * 3.6).toFixed(0)} km/h (${(mid.e * 100).toFixed(0)} cm), full ${(full.p * 100).toFixed(0)}% ${(full.v * 3.6).toFixed(0)} km/h (${(full.e * 100).toFixed(0)} cm)`);
    expect(mid.v).toBeGreaterThan(tap.v * 1.12);
    expect(full.v).toBeGreaterThan(mid.v * 1.08);
    expect(full.p).toBeGreaterThan(POWER.risk);
    expect(full.e).toBeGreaterThan(mid.e * 1.5);
  });

  it('serves land where you click, and off the table is a fault', () => {
    let sum = 0, n = 0; const bad: string[] = [];
    let seed = 40;
    for (const x of [-0.65, -0.3, 0, 0.3, 0.65, 1.05]) for (const z of [0.3, 0.6, 0.95, 1.25, 1.7]) {
      const { inp, m } = rig('easy', 0, seed++);
      let at: { x: number; z: number } | null = null, fault = false, let_ = false;
      m.on(e => { if (e.type === 'bounce' && e.side === -1 && !at) at = { x: e.x, z: e.z }; if (e.type === 'point' && e.rec.winner === 1) fault = true; if (e.type === 'let') let_ = true; });
      while (m.phase !== 'serveWait') m.update(1 / 60);
      inp.aim = { x, z: -z }; inp.queue.push({ kind: 'serve', lane: null, aimed: true });
      for (let i = 0; i < 400 && !at && !fault; i++) m.update(1 / 60);
      const on = onTable(x, -z);
      if (let_) continue;
      if (on !== !fault) bad.push(`${x},${z} ${fault ? 'fault' : 'good'} at ${at ? `${(at as any).x.toFixed(2)},${(at as any).z.toFixed(2)}` : '-'}`);
      else if (on && at) { sum += Math.hypot((at as any).x - x, (at as any).z + z); n++; }
    }
    console.log(`serves: ${n} good, mean ${(sum / n * 100).toFixed(1)} cm from the cursor; wrong: ${bad.join('; ') || 'none'}`);
    expect(bad).toEqual([]);
    expect(sum / n).toBeLessThan(0.1);
  });
});
