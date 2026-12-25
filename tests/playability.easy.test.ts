// How hard is Easy for a person who has never played?
import { describe, it, expect } from 'vitest';
import { PEOPLE, near, series } from './people';
import { STORY, npcProfile } from '../src/game/roster';

const show = (n: string, r: ReturnType<typeof series>) => console.log(`${n.padEnd(28)} reaches ${(r.returned * 100).toFixed(0)}% of balls, ${(r.landed * 100).toFixed(0)}% land, wins ${(r.won * 100).toFixed(0)}% of points, ${r.rally.toFixed(1)} shots per rally  lost by ${JSON.stringify(r.why)}`);

describe('playability: Easy', () => {
  it('a slow, error-prone beginner keeps the ball in play and wins points', () => {
    const club = npcProfile(near(1150));
    const b = series(PEOPLE.beginner, 'easy', club, 55, 5), k = series(PEOPLE.beginner, 'easy', npcProfile(STORY.kai), 55, 4), idle = series(PEOPLE.idle, 'easy', club, 55, 4);
    show('beginner vs club player', b); show('beginner vs Kai (the rival)', k); show('no keys at all vs club', idle);
    expect(b.returned).toBeGreaterThan(0.8);
    expect(b.landed).toBeGreaterThan(0.9);
    expect(b.won).toBeGreaterThan(0.5);
    expect(k.won).toBeGreaterThan(0.33);
    // pressing keys must matter: the soft automatic return alone does not win
    expect(idle.won).toBeLessThan(b.won - 0.15);
  });
});
