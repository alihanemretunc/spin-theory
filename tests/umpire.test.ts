// An independent umpire: re-judges every rally from the raw ball events alone, using the ITTF Laws, and compares
// the verdict with the engine's. A point may only ever be decided by something the ball physically did.
//   2.07 a good return   2.08 order of play   2.09 a let   2.10 a point
import { describe, it, expect } from 'vitest';
import { MatchEngine, MatchEvent } from '../src/engine/match';
import { AIController } from '../src/engine/ai';
import { HumanController, Lane, newHumanInput } from '../src/engine/human';
import { makeProfile } from '../src/engine/profiles';
import { Rng } from '../src/engine/math';
import { StyleId } from '../src/engine/types';

interface Verdict { winner: 0 | 1 | null; why: string }

/** Judge from the event list of one rally (from the serve strike on). */
function judge(ev: MatchEvent[], sideOf: [number, number], server: 0 | 1): Verdict {
  let hitter: 0 | 1 = server, n = 0, own = false, theirs = 0, netOnServe = false, serving = true;
  for (const e of ev) {
    const opp = (1 - hitter) as 0 | 1;
    if (e.type === 'hit') { if (n++ > 0) { if (theirs !== 1) return { winner: hitter, why: 'struck before the bounce / after two bounces' }; serving = false; } hitter = e.who; own = false; theirs = 0; netOnServe = false; }
    else if (e.type === 'net' && serving) netOnServe = true;
    else if (e.type === 'bounce') {
      const mine = e.side === sideOf[hitter];
      if (serving && !own) { if (!mine) return { winner: opp, why: 'serve missed own court' }; own = true; continue; }
      if (mine && theirs === 0) return { winner: opp, why: serving ? 'serve bounced twice on own court' : 'own court' };
      if (theirs === 0) { theirs = 1; if (serving && netOnServe) return { winner: null, why: 'let' }; continue; }
      return { winner: hitter, why: 'second bounce' };
    } else if (e.type === 'floor' || (e.type as string) === 'side') return theirs === 1 ? { winner: hitter, why: 'not returned' } : { winner: opp, why: 'missed the opposite court' };
  }
  return { winner: null, why: 'nothing happened: the ball was still in play' };
}

function audit(m: MatchEngine, dt: number, maxSteps: number, drive?: () => void) {
  const bad: string[] = []; let ev: MatchEvent[] = [], points = 0, lets = 0, longest = 0, longestS = 0, t0 = 0;
  m.on(e => {
    if (e.type === 'hit' && e.shot.stroke === 'serve') { ev = []; t0 = m.time; }
    if (['hit', 'bounce', 'floor', 'net', 'side'].includes(e.type)) ev.push(e);
    if (e.type === 'let') { lets++; const v = judge(ev, [m.athletes[0].side, m.athletes[1].side], m.score.server); if (v.why !== 'let') bad.push(`let called, but: ${v.why}`); }
    if (e.type === 'point') {
      points++;
      if (e.rec.reason === 'tossFault') return;
      longest = Math.max(longest, e.rec.shots.length); longestS = Math.max(longestS, m.time - t0);
      const v = judge(ev, [m.athletes[0].side, m.athletes[1].side], e.rec.server);
      if (v.winner !== e.rec.winner) bad.push(`point ${points} after ${(m.time - t0).toFixed(1)} s and ${e.rec.shots.length} shots: engine gives it to ${e.rec.winner} (${e.rec.reason}), the Laws say ${v.winner ?? 'play on'} (${v.why})`);
    }
  });
  for (let i = 0; i < maxSteps && m.phase !== 'matchOver'; i++) { drive?.(); m.update(dt); }
  return { bad, points, lets, longest, longestS };
}

describe('the umpire follows the Laws of Table Tennis', () => {
  it('AI matches: every verdict matches an independent judge', () => {
    const styles: StyleId[] = ['looper', 'chopper', 'blocker', 'hitter', 'penhold', 'allround'];
    const all = Array.from({ length: 8 }, (_, i) => {
      const A = makeProfile({ id: 'ua' + i, name: 'A A', nation: 'SWE', style: styles[i % 6], level: 45 + i * 6, hand: 1 }), B = makeProfile({ id: 'ub' + i, name: 'B B', nation: 'JPN', style: styles[(i * 5 + 1) % 6], level: 50 + i * 5, hand: i % 2 ? -1 : 1 });
      return audit(new MatchEngine(A, B, new AIController({ seed: i * 3 + 1, pace: i % 3 ? 1 : 0.4 }), new AIController({ seed: i * 7 + 2, pace: i % 3 ? 1 : 0.4 }), { format: { bestOf: 3, pointsPerGame: 11 }, seed: i + 60 }), 1 / 60, 60 * 60 * 40);
    });
    const bad = all.flatMap(r => r.bad), pts = all.reduce((s, r) => s + r.points, 0);
    console.log(`umpire: ${pts} AI points judged, ${all.reduce((s, r) => s + r.lets, 0)} lets, longest rally ${Math.max(...all.map(r => r.longest))} shots / ${Math.max(...all.map(r => r.longestS)).toFixed(0)} s, ${bad.length} wrong calls`);
    if (bad.length) console.log(bad.slice(0, 8).join('\n'));
    expect(bad).toEqual([]);
  });

  it('a person on Easy: rallies may last as long as the players keep the ball in play', () => {
    const inp = newHumanInput(), hc = new HumanController(inp), rng = new Rng(4);
    const m = new MatchEngine(makeProfile({ id: 'you', name: 'You', nation: 'TUR', style: 'looper', level: 60, hand: 1 }), makeProfile({ id: 'opp', name: 'O O', nation: 'JPN', style: 'allround', level: 60, hand: 1 }),
      hc, new AIController({ seed: 5, pace: 0.3 }), { format: { bestOf: 3, pointsPerGame: 11 }, seed: 9 });
    let id = -1;
    const r = audit(m, 1 / 60, 60 * 60 * 25, () => {
      if (m.phase === 'serveWait' && m.score.server === 0) inp.queue.push({ kind: 'serve', lane: 0 });
      inp.moveX = hc.cue === 'left' ? -1 : hc.cue === 'right' ? 1 : 0;
      const k = m.curShots.length + m.points.length * 1000;
      if (m.phase === 'rally' && m.lastHitter === 1 && k !== id && hc.cue === 'hit') { id = k; inp.queue.push({ kind: 'hit', lane: (rng.int(0, 2) - 1) as Lane, soft: rng.chance(0.5) }); }
    });
    console.log(`umpire: ${r.points} points on Easy, longest rally ${r.longest} shots / ${r.longestS.toFixed(0)} s, ${r.bad.length} wrong calls`);
    if (r.bad.length) console.log(r.bad.slice(0, 8).join('\n'));
    expect(r.bad).toEqual([]);
    expect(r.longestS).toBeGreaterThan(13);
  });
});
