import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import { hasScore } from '../src/audio/umpire';
import { Score } from '../src/engine/rules';
import { Rng } from '../src/engine/math';

describe('umpire voice', () => {
  it('a recording exists for every score a match can reach (up to 22)', () => {
    const rng = new Rng(5), missing = new Set<string>(); let calls = 0;
    for (let i = 0; i < 400; i++) { const s = new Score({ bestOf: 5, pointsPerGame: 11 }, rng.int(0, 1) as 0 | 1); while (!s.matchOver) { const n = s.history.length; s.awardPoint(rng.chance(0.5) ? 0 : 1);
      const id = s.history.length > n ? s.history[n].slice().sort((a, b) => b - a).join('-') : `${s.points[s.server]}-${s.points[s.receiver]}`; const [a, b] = id.split('-').map(Number); calls++;
      if (Math.max(a, b) <= 22 && (!hasScore(a, b) || !fs.existsSync(`public/voice/${id}.mp3`))) missing.add(id); } }
    for (const f of ['let', 'fault', 'game', 'match', 'ends', 'timeout', 'time', '0-0']) if (!fs.existsSync(`public/voice/${f}.mp3`)) missing.add(f);
    expect(calls).toBeGreaterThan(20000); expect([...missing]).toEqual([]);
  });
});
