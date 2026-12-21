// Exact Markov-chain win probability for table tennis.
// pa = P(player A wins a point on A's serve), pb = P(A wins a point on B's serve).

import { PlayerIdx, Score, MatchFormat } from './rules';

export function deuceProb(pa: number, pb: number): number {
  const w = pa * pb, l = (1 - pa) * (1 - pb);
  return w + l > 0 ? w / (w + l) : 0.5;
}

/** P(A wins the game) from points (a, b); firstServer = who served first in this game (0 = A). */
export function gameProb(pa: number, pb: number, a: number, b: number, firstServer: PlayerIdx, ppg: number): number {
  const deuceAt = ppg - 1;
  const memo = new Map<number, number>();
  const rec = (x: number, y: number): number => {
    if (x >= ppg && x - y >= 2) return 1;
    if (y >= ppg && y - x >= 2) return 0;
    if (x >= deuceAt && y >= deuceAt && x === y) return deuceProb(pa, pb);
    const key = x * 1000 + y;
    const m = memo.get(key); if (m !== undefined) return m;
    const srv = Score.serverFor(x, y, firstServer, deuceAt);
    const p = srv === 0 ? pa : pb;
    const r = p * rec(x + 1, y) + (1 - p) * rec(x, y + 1);
    memo.set(key, r);
    return r;
  };
  return rec(a, b);
}

/** P(A wins the match) from the live score. Player A = index 0. */
export function matchProb(pa: number, pb: number, score: { games: [number, number]; points: [number, number]; format: MatchFormat; firstServer: PlayerIdx }): number {
  const need = Math.ceil(score.format.bestOf / 2);
  const ppg = score.format.pointsPerGame;
  const fsOf = (g: number) => ((score.firstServer + g) % 2) as PlayerIdx;
  const memo = new Map<number, number>();
  const fromGames = (ga: number, gb: number): number => {
    if (ga >= need) return 1;
    if (gb >= need) return 0;
    const key = ga * 10 + gb;
    const m = memo.get(key); if (m !== undefined) return m;
    const g = gameProb(pa, pb, 0, 0, fsOf(ga + gb), ppg);
    const r = g * fromGames(ga + 1, gb) + (1 - g) * fromGames(ga, gb + 1);
    memo.set(key, r);
    return r;
  };
  const [ga, gb] = score.games;
  if (ga >= need) return 1;
  if (gb >= need) return 0;
  const g = gameProb(pa, pb, score.points[0], score.points[1], fsOf(ga + gb), ppg);
  return g * fromGames(ga + 1, gb) + (1 - g) * fromGames(ga, gb + 1);
}

/** Prior point probabilities from ratings (Elo-like scale). */
export function priorFromRatings(rA: number, rB: number): { pa: number; pb: number } {
  const d = (rA - rB) / 1650;
  const s = (x: number) => 1 / (1 + Math.exp(-x));
  return { pa: s(0.1 + d), pb: s(-0.1 + d) };
}

/** Beta-binomial shrinkage of observed serve/receive point rates toward the prior. */
export function posterior(prior: { pa: number; pb: number }, aServeWon: number, aServePlayed: number, aRecvWon: number, aRecvPlayed: number, k = 16) {
  return {
    pa: (prior.pa * k + aServeWon) / (k + aServePlayed),
    pb: (prior.pb * k + aRecvWon) / (k + aRecvPlayed),
  };
}
