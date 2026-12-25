// Normal should be a fair fight for someone who knows the keys.
import { describe, it, expect } from 'vitest';
import { PEOPLE, near, series } from './people';
import { STORY, npcProfile } from '../src/game/roster';

const show = (n: string, r: ReturnType<typeof series>) => console.log(`${n.padEnd(28)} reaches ${(r.returned * 100).toFixed(0)}% of balls, ${(r.landed * 100).toFixed(0)}% land, wins ${(r.won * 100).toFixed(0)}% of points, ${r.rally.toFixed(1)} shots per rally  lost by ${JSON.stringify(r.why)}`);

describe('playability: Normal', () => {
  it('a casual player has a fair match against a club player', () => {
    const c = series(PEOPLE.casual, 'normal', npcProfile(near(1150)), 55, 5), b = series(PEOPLE.beginner, 'normal', npcProfile(near(1150)), 55, 4), k = series(PEOPLE.casual, 'normal', npcProfile(STORY.kai), 55, 4);
    show('casual vs club player', c); show('beginner vs club player', b); show('casual vs Kai (the rival)', k);
    expect(c.returned).toBeGreaterThan(0.7);
    expect(c.won).toBeGreaterThan(0.38);
    expect(b.won).toBeLessThan(c.won + 0.05);
  });
});
