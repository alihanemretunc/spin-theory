// Simulated people for the playability tests: human reaction times, wrong turns and forgotten key presses.
import { MatchEngine } from '../src/engine/match';
import { AIController } from '../src/engine/ai';
import { ControlMode, HumanController, Lane, newHumanInput } from '../src/engine/human';
import { makeProfile } from '../src/engine/profiles';
import { AthleteProfile } from '../src/engine/types';
import { Rng } from '../src/engine/math';
import { ASSIST_PRESETS, GENTLE, PACE } from '../src/game/state';
import { FIELD, STORY, npcProfile } from '../src/game/roster';

interface Person { react: number; spread: number; wrongWay: number; forget: number; press: number }
export const PEOPLE: Record<string, Person> = {
  // reaction to the opponent's hit (s), its spread, wrong direction, no key at all, extra delay before the hit key
  beginner: { react: 0.42, spread: 0.12, wrongWay: 0.12, forget: 0.12, press: 0.45 },
  casual: { react: 0.33, spread: 0.08, wrongWay: 0.05, forget: 0.04, press: 0.3 },
  idle: { react: 9, spread: 0, wrongWay: 0, forget: 1, press: 9 },
};

export function playAs(who: Person, mode: ControlMode, me: AthleteProfile, opp: AthleteProfile, seed: number, aiLevel = 1) {
  const pr = ASSIST_PRESETS[mode], inp = newHumanInput(); inp.assists = { ...pr.assists };
  const hc = new HumanController(inp), rng = new Rng(seed * 91 + 5);
  const m = new MatchEngine(me, opp, hc, new AIController({ seed: seed * 7 + 2, level: aiLevel, pace: PACE[mode], gentle: GENTLE[mode] }), { format: { bestOf: 1, pointsPerGame: 11 }, seed });
  inp.tempo = pr.tempo;
  let release = 9e9, homeNo = -1, homeAt = 9e9;
  let ballNo = -1, tMove = 9e9, tHit = 9e9, dir = 0, balls = 0, back = 0, onTable = 0, frames = 0, serveAt = 0;
  m.on(e => { if (e.type === 'hit' && e.who === 0 && e.shot.stroke !== 'serve') back++; if (e.type === 'bounce' && e.side === -1 && m.lastHitter === 0 && !m.isServeFlight && m.bouncesSinceHit <= 1) onTable++; });
  const real = 1 / 60;
  while (m.phase !== 'matchOver' && frames < 60 * 60 * 12) {
    frames++;
    const t = frames * real;
    if (t >= release) { inp.holding = false; release = 9e9; }
    if (m.phase === 'serveWait' && m.server === m.athletes[0]) { if (!serveAt) serveAt = t + 0.6; if (t > serveAt) { inp.queue.push({ kind: 'serve', lane: (rng.int(0, 2) - 1) as Lane }); serveAt = 0; } }
    if (m.phase === 'rally' && m.lastHitter === 1) {
      if (ballNo !== m.curShots.length + m.points.length * 100) {
        ballNo = m.curShots.length + m.points.length * 100; balls++;
        const forget = rng.chance(who.forget);
        tMove = t + Math.max(0.15, who.react + rng.normal() * who.spread); tHit = forget ? 9e9 : tMove + rng.range(0.05, who.press); dir = 0;
      }
      if (t >= tMove && dir === 0) {
        const c = hc.cue;
        dir = c === 'left' ? -1 : c === 'right' ? 1 : 0;
        if (dir && rng.chance(who.wrongWay)) dir = -dir;
        if (!dir) dir = 0.001;
      }
      inp.moveX = Math.abs(dir) === 1 ? dir : 0; inp.moveY = 0;
      if (t >= tHit) { inp.queue.push({ kind: 'hit', lane: (rng.int(0, 2) - 1) as Lane }); tHit = 9e9; inp.holding = true; release = t + rng.range(0.05, 0.75); }
    } else {
      // walking back to the middle after the own shot, with the same reaction time
      if (homeNo !== m.curShots.length) { homeNo = m.curShots.length; homeAt = t + Math.max(0.15, who.react + rng.normal() * who.spread); }
      const back = m.phase === 'rally' && hc.cueHome && t > homeAt ? hc.cue : null;
      inp.moveX = back === 'left' ? -1 : back === 'right' ? 1 : 0; inp.moveY = back === 'in' ? 1 : back === 'back' ? -1 : 0;
    }
    m.update(real * pr.tempo);
  }
  const won = m.points.filter(p => p.winner === 0).length;
  const why: Record<string, number> = {};
  for (const p of m.points) if (p.winner === 1) why[p.reason] = (why[p.reason] ?? 0) + 1;
  return { points: m.points.length, won, balls, back, onTable, shots: m.points.reduce((s, p) => s + p.shots.length, 0), why };
}

export const near = (r: number) => FIELD.slice().sort((a, b) => Math.abs(a.rating - r) - Math.abs(b.rating - r))[0];

export function series(who: Person, mode: ControlMode, opp: AthleteProfile, level = 55, n = 5, aiLevel = 1) {
  const me = makeProfile({ id: 'you', name: 'You', nation: 'TUR', style: 'looper', level, hand: 1 });
  const rs = Array.from({ length: n }, (_, i) => playAs(who, mode, me, opp, i * 13 + 3, aiLevel));
  const sum = (k: 'points' | 'won' | 'balls' | 'back' | 'onTable' | 'shots') => rs.reduce((s, r) => s + r[k], 0);
  const why: Record<string, number> = {}; for (const r of rs) for (const [k, v] of Object.entries(r.why)) why[k] = (why[k] ?? 0) + v;
  return { returned: sum('back') / sum('balls'), landed: sum('onTable') / Math.max(1, sum('back')), won: sum('won') / sum('points'), rally: sum('shots') / sum('points'), why };
}

