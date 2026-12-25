import { describe, it, expect } from 'vitest';
import { headToHead, recordQuickMatch } from '../src/game/h2h';
import { SaveData, defaultSettings } from '../src/game/state';
import { newCareer, recordMatch } from '../src/game/career';
import { FIELD, npcProfile } from '../src/game/roster';

const fresh = (): SaveData => ({ version: 1, settings: defaultSettings(), career: null, drills: {}, quickPlayed: 0 });
const result = (opp: string, won: boolean, aborted = false): any => ({ won, aborted, cfg: { opp: { id: opp }, title: 'Quick Match' }, stats: { won: won ? 33 : 25, points: 58 }, m: { score: { matchOver: !aborted, games: won ? [2, 1] : [1, 2], history: [[11, 7], [9, 11], won ? [11, 6] : [6, 11]] } } });

describe('head to head', () => {
  it('starts empty, then counts quick and career matches together', () => {
    const s = fresh();
    expect(headToHead(s, 'kai')).toMatchObject({ w: 0, l: 0, meetings: [] });
    recordQuickMatch(s, result('kai', true)); recordQuickMatch(s, result('kai', false)); recordQuickMatch(s, result('p3', true)); recordQuickMatch(s, result('kai', true, true)); // the abandoned one does not count
    s.career = newCareer({ name: 'Test Player', nation: 'TUR', hand: 1, style: 'looper', looks: {}, difficulty: 0.95 } as any);
    recordMatch(s.career, 'kai', false);
    s.career.matchLog.unshift({ week: 3, opp: 'kai', oppName: 'Kai Varga', won: false, score: '0-2 (5-11, 9-11)', event: 'Harbour Club Open', pointsWon: 14, pointsPlayed: 36, servePct: 0, recvPct: 0, winners: 0, errors: 0, avgRally: 0, readErr: 0 });
    const H = headToHead(s, 'kai');
    expect([H.w, H.l]).toEqual([1, 2]);
    expect(H.meetings.length).toBe(3);
    expect([H.gamesWon, H.gamesLost]).toEqual([3, 5]);
    expect([H.pointsWon, H.pointsPlayed]).toEqual([72, 152]);
    expect(headToHead(s, 'p3').w).toBe(1);
  });
  it('the circuit uses every kind of rubber', () => {
    const types = new Set(FIELD.flatMap(f => { const p = npcProfile(f); return [p.fh.type, p.bh.type]; }));
    expect([...types].sort()).toEqual(['anti', 'inverted', 'longPips', 'shortPips']);
  });
});
