// Pro Rally: the real rally replays, your shots decide how it goes on. Uses a rally made by the game's own computer
// players, plus the real ones when their files are on this computer.
import { describe, it, expect } from 'vitest';
import { MatchEngine } from '../src/engine/match';
import { AIController } from '../src/engine/ai';
import { makeProfile } from '../src/engine/profiles';
import { TABLE } from '../src/engine/physics';
import { CharacterView } from '../src/render/character';
import { JOINTS, RawRally, Rally, loadRallies } from '../src/pov/rally';
import { ProBody, faceOf, heightOf } from '../src/pov/body';
import { LEAD, PovEvent, PovGame, landingFor } from '../src/pov/game';

/** a computer rally written in the format of the real ones */
function made(seed: number, min = 5): RawRally {
  const P = (id: string) => makeProfile({ id, name: 'A B', nation: 'CHN', style: 'looper', level: 85, hand: 1 }), m = new MatchEngine(P('a'), P('b'), new AIController({ seed }), new AIController({ seed: seed + 1 }), { format: { bestOf: 5, pointsPerGame: 11 }, seed });
  const cv = m.athletes.map(a => new CharacterView(a.profile, false)); let shots: any[] = [], fr: [number[], number[]] = [[], []], t0 = 0, done: RawRally | null = null, on = false;
  m.on(e => {
    if (e.type === 'hit') { if (e.shot.stroke === 'serve') { shots = []; fr = [[], []]; t0 = m.time; on = true; } const b = m.ball; if (shots.length) shots[shots.length - 1].T = m.time - t0 - shots[shots.length - 1].t; shots.push({ t: m.time - t0, who: e.who === 0 ? 1 : 0, T: 0.6, p: [b.p.x, b.p.y, b.p.z], v: [b.v.x, b.v.y, b.v.z], w: [b.w.x, b.w.y, b.w.z], land: null, top: e.shot.top, side: e.shot.side }); }
    if (e.type === 'bounce' && shots.length) { const s = shots[shots.length - 1]; if ((e.z > 0) === (s.who === 0)) s.land ??= [e.x, e.z]; }
    if (e.type === 'point') { on = false; if (shots.length >= min && !done) done = { id: 'made' + seed, start: 0, fps: 60, hand: [1, 1], shots, frames: fr[0].length / 63, bodies: fr.map(f => Buffer.from(Int16Array.from(f.map(v => Math.round(v * 1000))).buffer).toString('base64')) }; }
  });
  for (let i = 0; i < 60 * 400 && !done; i++) {
    m.update(1 / 60); m.athletes.forEach(a => cv[a.idx].update(a, m, m.time)); if (!on) continue;
    m.athletes.forEach(a => { const p = cv[a.idx].motion.pose, o = fr[1 - a.idx]; for (const q of [p.pelvis, p.pelvis, p.pelvis, p.chest, p.head, p.chest, p.shoulderL, p.elbowL, p.wristL, p.chest, p.shoulderR, p.elbowR, p.wristR, p.hipL, p.kneeL, p.ankleL, p.toeL, p.hipR, p.kneeR, p.ankleR, p.toeR]) o.push(q.x, q.y, q.z); });
  }
  return done!;
}
type Bot = (g: PovGame, due: number) => boolean | void;
function play(r: Rally, speed: number, bot: Bot, seed = 3) {
  const ev: PovEvent[] = [], b = [0, 1].map(w => new ProBody(r, w as 0 | 1, new CharacterView(makeProfile({ id: 'h', name: 'H H', nation: 'CHN', style: 'looper', level: 80, hand: 1 }), false).model.dims));
  const g: PovGame = new PovGame(r, 'play', speed, e => ev.push(e), w => ({ x: b[w].ground.x, z: b[w].ground.z }), seed);
  for (let i = 0; i < 60 * 240 && g.phase !== 'end'; i++) { b.forEach(q => q.update(g.t, g.ball.p)); g.update(1 / 60); const d = g.due; if (d !== null) bot(g, d); }
  return { g, ev };
}
/** plays what the pro played, a little off in time */
const copy: Bot = (g, due) => { if (due < 0.012) { const n = g.next; if (n?.land) g.click(n.land, n.kind); else g.click({ x: 0.3, z: -1.1 }, (g.incoming ?? 0) < -60 && due > 0.05 ? 'touch' : 'attack'); } };

const real = await loadRallies(), all = [...[11, 23, 37].map(s => made(s)), ...real];

describe('pro rally', () => {
  it('replays every rally: legal shots, no jumps, the blade on the ball', () => {
    expect(real.length === 0 || real.length === 8).toBe(true);
    for (const raw of all) for (const seat of [1, 0] as const) {
      const r = new Rally(raw, seat), at = `${raw.id} seat ${seat}`;
      r.shots.forEach((s, i) => {
        const n = r.shots[i + 1]; if (!n) return; const e = s.path.samples[Math.min(s.path.samples.length - 1, Math.round(s.T * 240))].p;
        expect(Math.hypot(e.x - n.state.p.x, e.y - n.state.p.y, e.z - n.state.p.z), `${at} shot ${i} joins`).toBeLessThan(0.14);
        expect(s.who, at).not.toBe(n.who); expect(s.land, `${at} shot ${i} lands`).not.toBeNull(); expect(Math.sign(s.land!.z), at).toBe(s.who ? 1 : -1); expect(Math.abs(s.land!.x), at).toBeLessThan(TABLE.halfW + 0.02);
      });
      const v = new Rally(raw, (1 - seat) as 0 | 1); expect(v.shots[0].state.p.z).toBeCloseTo(-r.shots[0].state.p.z); expect(v.won).toBe(!r.won);
      for (const w of [0, 1] as const) {
        const cv = new CharacterView(makeProfile({ id: 'q', name: 'Q Q', nation: 'CHN', style: 'looper', level: 80, hand: r.hands[w], looks: { height: heightOf(r, w) } as any }), false), b = new ProBody(r, w, cv.model.dims);
        for (const s of r.shots) if (s.who === w) { b.update(s.t, s.state.p); const d = Math.hypot(b.blade.x - s.state.p.x, b.blade.y - s.state.p.y, b.blade.z - s.state.p.z); expect(d, `${at} player ${w} blade`).toBeLessThan(0.06); }
        for (let t = 0; t < r.end; t += 0.05) { b.update(t, r.shots[0].state.p); for (const q of Object.values(b.pose)) if (typeof q === 'object') expect(Number.isFinite((q as any).x + (q as any).y + (q as any).z)).toBe(true); }
      }
    }
  });
  it('copying the pro keeps the real rally going to its end', () => {
    for (const raw of all) for (const seat of [1, 0] as const) for (const speed of [0.4, 1]) {
      const r = new Rally(raw, seat), { g } = play(r, speed, copy), own = r.shots.filter((s, i) => s.who === 0 && i > 0 && s.land), at = `${raw.id} seat ${seat} speed ${speed}`;
      expect(g.phase, at).toBe('end'); expect(g.results.filter(x => x.same).length, at).toBe(own.length);
      if (r.won) expect(g.won, at).toBe(true);
    }
  });
  it('your own idea turns into a live rally that finishes by the rules', () => {
    let won = 0, n = 0, len = 0;
    for (const raw of all) for (const seat of [1, 0] as const) for (const seed of [1, 2, 3]) {
      const r = new Rally(raw, seat); if (!r.mine) continue;
      const { g, ev } = play(r, 0.7, (q, due) => { if (due < 0.02) q.click({ x: q.next?.land ? -Math.sign(q.next.land.x || 1) * 0.5 : 0.45, z: -1.12 }, (q.incoming ?? 0) < -20 && Math.abs(due) > 0.07 ? 'touch' : 'attack'); }, seed);
      expect(g.phase).toBe('end'); expect(g.text.length).toBeGreaterThan(5); expect(ev.some(e => e.type === 'live')).toBe(true); n++; if (g.won) won++; len += g.results.length;
    }
    const ends: Record<string, number> = {}; let shotsN = 0; let sl = 0, sn = 0; // a person who is learning: 60 to 120 ms off, sometimes the wrong idea
    all.forEach((raw, q) => { for (const seed of [1, 2, 3, 4]) { const r = new Rally(raw, 1); if (!r.mine) return; let k = seed * 7 + q, wait = 0; const { g } = play(r, 0.55, (z, due) => { if (!wait) wait = 0.02 + ((k = (k * 37 + 11) % 101) / 101) * 0.1; if (due < wait) { z.click({ x: ((k * 13) % 100) / 100 - 0.5, z: -1.0 }, 'attack'); wait = 0; } }, seed); sn++; if (g.won) sl++; ends[(g.won ? 'W ' : 'L ') + g.livePoint] = (ends[(g.won ? 'W ' : 'L ') + g.livePoint] ?? 0) + 1; shotsN += g.results.length; } });
    console.log(`a learner wins ${sl} of ${sn}, ${(shotsN / sn).toFixed(1)} own shots`, JSON.stringify(ends)); expect(sl / sn).toBeGreaterThan(0.1); expect(sl / sn).toBeLessThan(0.7);
    console.log(`own ideas: won ${won} of ${n}, ${(len / n).toFixed(1)} own shots per rally`);
    expect(won / n).toBeGreaterThan(0.25); expect(won / n).toBeLessThan(0.95); expect(len / n).toBeGreaterThan(1.2);
  });
  it('no click, no swing: the ball goes past', () => {
    for (const raw of all) { const r = new Rally(raw, 1); if (!r.mine) continue; const { g, ev } = play(r, 1, () => {}); expect(g.won).toBe(false); expect(ev.filter(e => e.type === 'hit' && e.who === 0).length).toBe(r.shots[0].who === 0 ? 1 : 0); }
  });
  it('timing and spin have consequences', () => {
    const a = { x: 0, z: -1 };
    expect(landingFor(a, 'attack', 0, 200, 'fh', 1).land).toEqual(a);
    expect(landingFor(a, 'attack', -0.15, 200, 'fh', 1).land.x).toBeLessThan(-0.2); // early: across the body
    expect(landingFor(a, 'attack', 0.12, 200, 'fh', 1).land.x).toBeGreaterThan(0.15); // late: down the line
    expect(landingFor(a, 'touch', 0, 350, 'bh', 1).land.z).toBeLessThan(-TABLE.halfL); expect(landingFor(a, 'attack', 0.09, -150, 'fh', 1).net).toBe(true);
    const g = new PovGame(new Rally(all[0], 1), 'play', 1); expect(g.click(a, 'attack')).toBe('nothing'); expect(LEAD).toBeGreaterThan(0);
    const n = faceOf({ x: 0, y: 0, z: 8 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 2, z: -12 }, { x: -400, y: 0, z: 0 }); expect(n.z).toBeLessThan(-0.7); expect(n.y).toBeLessThan(0.1); // topspin: closed face
  });
});
