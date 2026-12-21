import { describe, it, expect } from 'vitest';
import { MatchEngine, MatchEvent } from '../src/engine/match';
import { AIController } from '../src/engine/ai';
import { makeProfile } from '../src/engine/profiles';
import { StyleId } from '../src/engine/types';
import * as fs from 'fs';

function runMatch(styleA: StyleId, styleB: StyleId, levelA: number, levelB: number, seed: number, bestOf: 1 | 3 | 5 = 3) {
  const A = makeProfile({ id: 'a' + seed, name: 'Alpha One', nation: 'SWE', style: styleA, level: levelA, hand: 1 });
  const B = makeProfile({ id: 'b' + seed, name: 'Beta Two', nation: 'JPN', style: styleB, level: levelB, hand: seed % 2 ? -1 : 1 });
  const m = new MatchEngine(A, B, new AIController({ seed: seed * 3 + 1 }), new AIController({ seed: seed * 7 + 2 }), { format: { bestOf, pointsPerGame: 11 }, seed });
  const events: MatchEvent[] = [];
  m.on(e => events.push(e));
  let steps = 0;
  while (m.phase !== 'matchOver' && steps < 240 * 60 * 60) { m.update(1 / 60); steps += 4; }
  return { m, events };
}

describe('AI vs AI', () => {
  it('plays complete, legal matches with plausible rallies', () => {
    const styles: StyleId[] = ['looper', 'allround', 'hitter', 'penhold', 'chopper', 'blocker'];
    const stats: Record<string, number> = {};
    let pts = 0, shots = 0, rallyHist: number[] = new Array(12).fill(0);
    const bump = (k: string) => (stats[k] = (stats[k] ?? 0) + 1);
    const strokeCount: Record<string, number> = {};
    let matches = 0;
    const diag: Record<string, { n: number; spin: number; sig: number; q: number }> = {};
    for (let i = 0; i < 12; i++) {
      const sa = styles[i % 6], sb = styles[(i * 5 + 1) % 6];
      const { m, events } = runMatch(sa, sb, 60, 60, i + 1, 1);
      expect(m.phase).toBe('matchOver');
      expect(m.score.matchOver).toBe(true);
      matches++;
      for (const p of m.points) {
        pts++; bump(p.reason);
        const n = p.shots.length; shots += n;
        rallyHist[Math.min(11, n)]++;
        for (const s of p.shots) {
          const k = s.stroke + ':' + s.result;
          strokeCount[k] = (strokeCount[k] ?? 0) + 1;
          if (s.stroke !== 'serve') { const d = (diag[s.stroke] ??= { n: 0, spin: 0, sig: 0, q: 0, bad: 0 } as any); d.n++; d.spin += Math.abs(s.spinErr ?? 0); d.sig += s.sigma ?? 0; d.q += s.quality; if (!s.ideal) (d as any).bad++; }
          else if (s.result !== 'in') { const k2 = 'fault:' + s.serve!.spin + '/' + s.serve!.length + ':' + p.reason; strokeCount[k2] = (strokeCount[k2] ?? 0) + 1; }
        }
        // consistency: the winner of an error-ended point is not the error maker
        if (p.errorBy !== undefined) expect(p.winner).not.toBe(p.errorBy);
      }
      // the score history must agree with recorded points
      const won = [0, 0];
      for (const p of m.points) won[p.winner]++;
      const fromScore = m.score.history.reduce((acc, [a, b]) => [acc[0] + a, acc[1] + b], [0, 0]);
      expect(won).toEqual(fromScore);
      expect(events.filter(e => e.type === 'match').length).toBe(1);
    }
    for (const k in diag) { const d = diag[k]; (d as any).spin = +(d.spin / d.n).toFixed(4); (d as any).sig = +(d.sig / d.n).toFixed(4); (d as any).q = +(d.q / d.n).toFixed(3); }
    const report = { matches, pts, avgShots: shots / pts, reasons: stats, rallyHist, strokeCount, diag };
    fs.writeFileSync('sim-report.json', JSON.stringify(report, null, 1));
    expect(shots / pts).toBeGreaterThan(2.2);
  });
  it('skill matters: a much stronger player wins most games', () => {
    let strongWins = 0, pts = [0, 0]; const br: Record<string, number> = {}; const sh: Record<string, number> = {};
    for (let i = 0; i < 8; i++) {
      const { m } = runMatch('looper', 'allround', 84, 50, 100 + i, 1);
      if (m.score.matchWinner === 0) strongWins++;
      for (const p of m.points) { pts[p.winner]++; const k = 'w' + p.winner + ':' + p.reason; br[k] = (br[k] ?? 0) + 1; for (const s of p.shots) { if (s.stroke !== 'serve') { const kk = 'p' + s.who + ':' + s.stroke + ':' + s.result; sh[kk] = (sh[kk] ?? 0) + 1; } } }
    }
    fs.writeFileSync('sim-gap.json', JSON.stringify({ strongWins, pts, br, sh }));
    expect(strongWins).toBeGreaterThanOrEqual(6);
    expect(pts[0] / (pts[0] + pts[1])).toBeGreaterThan(0.6);
  });
  it('is deterministic for a given seed', () => {
    const a = runMatch('penhold', 'chopper', 65, 65, 42, 1).m.points.map(p => p.winner + p.reason).join();
    const b = runMatch('penhold', 'chopper', 65, 65, 42, 1).m.points.map(p => p.winner + p.reason).join();
    expect(a).toBe(b);
  });
});
