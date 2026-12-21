import { describe, it, expect } from 'vitest';
import { Score } from '../src/engine/rules';
import { gameProb, matchProb, deuceProb } from '../src/engine/winprob';
import { Rng } from '../src/engine/math';

describe('ITTF scoring', () => {
  it('serve alternates every two points then every point at 10-10', () => {
    const s = new Score({ bestOf: 5, pointsPerGame: 11 }, 0);
    const seq: number[] = [];
    // A wins points until 10-0? No: alternate to reach 10-10
    for (let i = 0; i < 20; i++) { seq.push(s.server); s.awardPoint((i % 2) as 0 | 1); }
    expect(seq.slice(0, 8)).toEqual([0, 0, 1, 1, 0, 0, 1, 1]);
    expect(s.points).toEqual([10, 10]);
    const deuce: number[] = [];
    for (let i = 0; i < 4; i++) { deuce.push(s.server); s.awardPoint((i % 2) as 0 | 1); }
    expect(deuce).toEqual([0, 1, 0, 1]);
  });
  it('game needs two clear points; next game the other player serves first', () => {
    const s = new Score({ bestOf: 5, pointsPerGame: 11 }, 0);
    for (let i = 0; i < 10; i++) { s.awardPoint(0); s.awardPoint(1); }
    s.awardPoint(0);
    expect(s.games).toEqual([0, 0]);
    const r = s.awardPoint(0);
    expect(r.gameWon).toBe(true);
    expect(s.games).toEqual([1, 0]);
    expect(s.history[0]).toEqual([12, 10]);
    expect(s.server).toBe(1);
  });
  it('11-0 game and match end', () => {
    const s = new Score({ bestOf: 3, pointsPerGame: 11 }, 1);
    for (let g = 0; g < 2; g++) for (let i = 0; i < 11; i++) s.awardPoint(1);
    expect(s.matchOver).toBe(true);
    expect(s.matchWinner).toBe(1);
    expect(() => s.awardPoint(0)).toThrow();
  });
  it('change ends at 5 in the deciding game', () => {
    const s = new Score({ bestOf: 3, pointsPerGame: 11 }, 0);
    for (let i = 0; i < 11; i++) s.awardPoint(0);
    for (let i = 0; i < 11; i++) s.awardPoint(1);
    let changes = 0;
    for (let i = 0; i < 5; i++) if (s.awardPoint(0).changeEnds) changes++;
    expect(changes).toBe(1);
    for (let i = 0; i < 5; i++) if (s.awardPoint(1).changeEnds) changes++;
    expect(changes).toBe(1);
  });
  it('random matches always terminate legally', () => {
    const rng = new Rng(9);
    for (let m = 0; m < 300; m++) {
      const s = new Score({ bestOf: rng.pick([1, 3, 5, 7] as const), pointsPerGame: 11 }, rng.int(0, 1) as 0 | 1);
      let n = 0;
      while (!s.matchOver && n++ < 2000) s.awardPoint(rng.chance(0.5) ? 0 : 1);
      expect(s.matchOver).toBe(true);
      for (const [a, b] of s.history) {
        expect(Math.max(a, b)).toBeGreaterThanOrEqual(11);
        expect(Math.abs(a - b) === 2 || (Math.max(a, b) === 11 && Math.abs(a - b) >= 2)).toBe(true);
      }
    }
  });
});

describe('win probability', () => {
  it('symmetric players are 50/50', () => {
    expect(gameProb(0.5, 0.5, 0, 0, 0, 11)).toBeCloseTo(0.5, 9);
    expect(matchProb(0.55, 0.45, { games: [0, 0], points: [0, 0], format: { bestOf: 5, pointsPerGame: 11 }, firstServer: 0 })).toBeCloseTo(0.5, 2);
  });
  it('deuce formula matches brute force', () => {
    expect(deuceProb(0.6, 0.45)).toBeCloseTo(0.27 / (0.27 + 0.22), 9);
  });
  it('matches Monte Carlo', () => {
    const pa = 0.58, pb = 0.47; const rng = new Rng(4);
    let wins = 0; const N = 20000;
    for (let i = 0; i < N; i++) {
      const s = new Score({ bestOf: 5, pointsPerGame: 11 }, 0);
      while (!s.matchOver) s.awardPoint(rng.chance(s.server === 0 ? pa : pb) ? 0 : 1);
      if (s.matchWinner === 0) wins++;
    }
    const exact = matchProb(pa, pb, { games: [0, 0], points: [0, 0], format: { bestOf: 5, pointsPerGame: 11 }, firstServer: 0 });
    expect(Math.abs(wins / N - exact)).toBeLessThan(0.012);
  });
  it('is monotone in score', () => {
    const f = { bestOf: 5 as const, pointsPerGame: 11 as const };
    const a = matchProb(0.52, 0.48, { games: [1, 1], points: [5, 5], format: f, firstServer: 0 });
    const b = matchProb(0.52, 0.48, { games: [1, 1], points: [6, 5], format: f, firstServer: 0 });
    expect(b).toBeGreaterThan(a);
    expect(matchProb(0.52, 0.48, { games: [3, 1], points: [0, 0], format: f, firstServer: 0 })).toBe(1);
  });
});
