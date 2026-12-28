// Rally Beat: every level can be played, is fair, and its players move like people.
import { describe, it, expect } from 'vitest';
import { Level, loadIndex, loadLevel } from '../src/beat/level';
import { MODES, Run, RuleEvent, keyOf, notesFor } from '../src/beat/rules';
import { CHAPTERS } from '../src/beat/story';
import { section, songOf } from '../src/beat/music';
import { STEPS, WORLDS, levelPlace, parsePlace } from '../src/beat/place';
import { TABLE } from '../src/engine/physics';

const index = await loadIndex(), levels: Level[] = await Promise.all(index.map(l => loadLevel(l.id)));
type Bot = (r: Run, ev: RuleEvent[]) => void;
function play(L: Level, mode: number, bot: Bot, max = 400) { const ev: RuleEvent[] = [], r = new Run(L, MODES[mode], e => ev.push(e)); for (let i = 0; i < 60 * max && r.state !== 'clear' && r.state !== 'over'; i++) { r.step(MODES[mode].speed / 60); bot(r, ev); } return { r, ev }; }
let k = 1; const rnd = () => ((k = (k * 16807) % 2147483647) / 2147483647);
const human = (sd: number, slip: number): Bot => { const plan = new Map<object, number>(); return r => { if (r.state !== 'play') { plan.clear(); return; } for (const n of r.upcoming(3)) { if (!plan.has(n)) plan.set(n, rnd() < slip ? 9 : (rnd() + rnd() + rnd() - 1.5) * sd * 1.6 * r.mode.speed); if (r.t >= n.t + plan.get(n)!) { plan.set(n, 99); r.press(n.key); } } }; };

describe('rally beat', () => {
  it('levels: legal balls from hit to hit, on the beat', () => {
    expect(index.length).toBeGreaterThanOrEqual(20); expect(CHAPTERS.map(c => c.id)).toEqual(index.map(l => l.id)); for (const [i, l] of index.entries()) { expect(l.hits, l.id).toBeGreaterThan(30); expect(l.real, l.id + ' real shots').toBeGreaterThan(9); expect(l.a && l.b && l.event).toBeTruthy(); expect(songOf(i).key).toBeGreaterThan(40); if (i) expect(l.bpm, l.id + ' is not slower').toBeGreaterThanOrEqual(index[i - 1].bpm); }
    for (const L of levels) { const a = { x: 0, y: 0, z: 0 }; L.hits.forEach((h, i) => {
      const n = L.hits[i + 1], at = `${L.raw.id} hit ${i}`; expect((h.beat * 2) % 1, at).toBe(0); expect(h.who, at).toBe((L.hits[0].who + i) % 2); if (!n) return; expect(n.beat - h.beat, at).toBeGreaterThanOrEqual(1); expect(n.beat - h.beat, at).toBeLessThanOrEqual(2);
      L.ball(i, n.t, false, a); expect(Math.hypot(a.x - n.p.x, a.y - n.p.y, a.z - n.p.z), `${at} joins`).toBeLessThan(0.16); expect(h.bounce, `${at} bounces`).not.toBeNull(); expect(Math.sign(h.bounce!.z), at).toBe(h.who ? 1 : -1); expect(Math.abs(h.bounce!.x), at).toBeLessThan(TABLE.halfW + 0.02); expect(h.bounce!.u, at).toBeLessThan(1);
    }); expect(L.hits[L.hits.length - 1].who).toBe(0); }
  });
  it('a perfect player clears every level with an S, on every difficulty', () => { for (const L of levels) for (let m = 0; m < 4; m++) { const { r } = play(L, m, human(0.001, 0)); expect(r.state, `${L.raw.id} ${m}`).toBe('clear'); expect(r.rank).toBe('S'); expect(r.best).toBe(notesFor(L, MODES[m]).length); } });
  it('nobody at the keys: hearts run out', () => { for (const L of levels) { const { r, ev } = play(L, 1, () => {}); expect(r.state).toBe('over'); expect(ev.filter(e => e.type === 'break').length).toBe(MODES[1].hearts); expect(r.score).toBe(0); } });
  it('difficulty climbs: beginners manage Easy, Pro asks for precision', () => {
    const rate = (sd: number, slip: number, m: number, lv = levels) => { let c = 0, n = 0; for (const L of lv) for (let i = 0; i < 6; i++) { n++; if (play(L, m, human(sd, slip)).r.state === 'clear') c++; } return c / n; };
    const beginner = [0, 1, 2, 3].map(m => rate(0.075, 0.02, m)), gamer = [0, 1, 2, 3].map(m => rate(0.035, 0.004, m)), first = rate(0.075, 0.02, 0, levels.slice(0, 1)); console.log('clears  beginner', beginner.map(x => x.toFixed(2)).join(' '), ' rhythm player', gamer.map(x => x.toFixed(2)).join(' '), ' beginner first level', first);
    expect(first).toBeGreaterThan(0.6); expect(gamer[1]).toBeGreaterThan(0.8); expect(beginner[0]).toBeGreaterThan(beginner[3]); expect(beginner[3]).toBeLessThan(0.3);
  });
  it('wrong keys, early keys and the way back after a miss', () => {
    const L = levels[1], ev: RuleEvent[] = [], r = new Run(L, MODES[1], e => ev.push(e)), n = r.notes[0]; while (r.t < n.t - 0.3) r.step(0.01); expect(r.press(n.key)).toBeNull(); while (r.t < n.t) r.step(0.01);
    expect(r.press(n.key === 'left' ? 'right' : 'left')).toBe('wrong'); expect(r.hearts).toBe(MODES[1].hearts - 1); expect(r.state).toBe('broken'); expect(r.press(n.key)).toBeNull(); while (r.state === 'broken') r.step(0.01); expect(ev.at(-1)!.type).toBe('rewind'); expect(r.t).toBeLessThan(n.t); expect(r.notes[0].state).toBe(0);
    const e = new Run(L, MODES[0]); while (e.t < e.notes[0].t) e.step(0.01); expect(e.press(e.notes[0].key === 'left' ? 'right' : 'left')).toBe('ok'); // Easy only asks for the beat
    const keys = new Set(levels.flatMap(q => notesFor(q, MODES[2]).map(x => x.key))); expect([...keys].sort()).toEqual(['down', 'hop', 'left', 'right', 'up']); for (const q of levels) { const mine = q.hits.filter(h => h.who === 0), l = mine.filter(h => keyOf(h, MODES[0]) === 'left').length / mine.length; expect(l, q.raw.id).toBeGreaterThan(0.2); expect(l, q.raw.id).toBeLessThan(0.88); let run = 0, most = 0, was = ''; for (const h of mine) { const k = keyOf(h, MODES[0]); run = k === was ? run + 1 : 1; was = k; most = Math.max(most, run); } expect(most, q.raw.id + ': the same key again and again').toBeLessThan(9); }
  });
  it('the song has a shape', () => { expect(section(-8, 100).kick).toBe(false); expect(section(0, 100).kick).toBe(true); expect(section(40, 200).big).toBe(true); expect(section(180, 200).big).toBe(true); });
});

describe('rally beat: fair starts', () => {
  it('after every miss the ball is served again from the opponent, with a full count and a full flight', () => {
    let least = 9; for (const L of levels) for (const m of MODES) for (let p = 0; p < L.raw.phrases.length; p++) {
      const r = new Run(L, m, () => {}, p), at = `${L.raw.id} ${m.id} rally ${p}`; const first = L.hits[r.first]; expect(first.who, at).toBe(1); expect(r.serveT - r.t, at).toBeCloseTo((p ? 4 : 8) * L.spb); expect((r.serveT - r.t) / m.speed, at).toBeGreaterThan(1.1); // seconds to get ready
      const n = [...r.upcoming(1)][0]; if (!n) continue; expect(n.t, at).toBeGreaterThan(r.serveT); const see = (n.t - r.serveT) / m.speed; least = Math.min(least, see); expect(see, `${at}: time from serve to key`).toBeGreaterThan(0.29); expect(L.hits[r.first + 1].t, at).toBe(n.key === 'hop' ? L.hits[r.first + 1].t : n.t);
      expect(r.press(n.key), `${at}: keys during the count do nothing`).toBeNull(); while (r.t < n.t) r.step(0.004); expect(['perfect', 'great'], at).toContain(r.press(n.key));
    }
    console.log(`shortest time from serve to key: ${(least * 1000).toFixed(0)} ms`);
  });
  it('out of hearts: go on from here, for practice', () => { const L = levels[2], r = new Run(L, MODES[1], () => {}, 5); while (r.state !== 'over') r.step(0.02); r.refill(); expect(r.state).toBe('play'); expect(r.phrase).toBe(5); expect(r.hearts).toBe(MODES[1].hearts); expect(r.t).toBeLessThan(r.serveT); });
});

describe('rally beat: determined, not greedy', () => {
  const perfect = human(0.001, 0);
  it('patience lets the world grow, all the way', () => { for (const L of levels.slice(0, 5)) { const { r } = play(L, 1, perfect); expect(r.growth, L.raw.id).toBeGreaterThan(0.97); expect(r.rushed).toBe(0); } });
  it('grabbing at the ball makes it wither, but costs no heart', () => {
    const L = levels[0], ev: RuleEvent[] = [], r = new Run(L, MODES[1], e => ev.push(e)); let grabbed = 0; const seen = new Set<object>();
    for (let i = 0; i < 60 * 200 && r.state === 'play'; i++) { r.step(1 / 60); for (const n of r.upcoming(1)) { if (!seen.has(n) && n.t - r.t < 0.3 && n.t - r.t > MODES[1].window + 0.02 && r.t > r.serveT) { seen.add(n); r.press(n.key); r.press(n.key); grabbed++; } if (r.t >= n.t) r.press(n.key); } }
    expect(r.state).toBe('clear'); expect(r.hearts).toBe(MODES[1].hearts); expect(r.rushed).toBe(grabbed); expect(ev.filter(e => e.type === 'rush').length).toBe(grabbed); expect(r.growth).toBeLessThan(0.75); expect(r.growth).toBeGreaterThan(0.3);
  });
  it('whoever falls keeps what has grown', () => {
    const L = levels[4], r = new Run(L, MODES[1]); let k = 0; while (r.state === 'play' && k < 14) { r.step(1 / 240); for (const n of r.upcoming(1)) if (r.t >= n.t) { r.press(n.key); k++; } } const was = r.growth; expect(was).toBeGreaterThan(0.2); while (r.state === 'play') r.step(0.01); expect(r.growth).toBeCloseTo(was, 5); while ((r.state as string) === 'broken') r.step(0.01); expect(r.growth).toBeCloseTo(was, 5);
    // playing the same balls again does not count twice
    let m = 0; while ((r.state as string) === 'play' && m < 3) { r.step(1 / 240); for (const n of r.upcoming(1)) if (r.t >= n.t) { r.press(n.key); m++; } } expect(r.growth).toBeLessThanOrEqual((14 + 3) / L.hits.filter(h => h.who === 0).length + 1e-6);
  });
  it('a key without a ball in reach is not greed: the count, long pauses', () => { const L = levels[1], r = new Run(L, MODES[1]); for (let i = 0; i < 50; i++) { r.step(0.01); r.press('left'); } expect(r.rushed).toBe(0); });
  it('five worlds, four steps each, one after the other', () => { expect(index.length).toBe(WORLDS.length * STEPS); index.forEach((l, i) => { const p = parsePlace(levelPlace(l.id)); expect(p.world).toBe(WORLDS[Math.floor(i / STEPS)]); expect(p.from).toBe(i % STEPS); }); });
});
