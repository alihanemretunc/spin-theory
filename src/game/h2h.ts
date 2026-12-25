// Head-to-head record against an opponent: career matches and quick matches together, newest first.

import type { SaveData } from './state';
import type { SessionResult } from './session';

export interface Meeting { won: boolean; score: string; event: string; when: string; pointsWon: number; pointsPlayed: number }
export interface QuickMeeting extends Omit<Meeting, 'when'> { opp: string; t: number }
export interface HeadToHead { w: number; l: number; meetings: Meeting[]; gamesWon: number; gamesLost: number; pointsWon: number; pointsPlayed: number }

export function headToHead(s: SaveData, oppId: string): HeadToHead {
  const c = s.career, quick = (s.quickLog ?? []).filter(q => q.opp === oppId), rec = c?.h2h[oppId] ?? { w: 0, l: 0 };
  const meetings: Meeting[] = [
    ...(c?.matchLog ?? []).filter(m => m.opp === oppId).map(m => ({ won: m.won, score: m.score, event: m.event, when: `Season ${Math.floor(m.week / 52) + 1}, week ${(m.week % 52) + 1}`, pointsWon: m.pointsWon, pointsPlayed: m.pointsPlayed })),
    ...quick.map(q => ({ ...q, when: new Date(q.t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) })),
  ];
  let gamesWon = 0, gamesLost = 0;
  for (const m of meetings) { const g = /^(\d+)-(\d+)/.exec(m.score); if (g) { gamesWon += +g[1]; gamesLost += +g[2]; } }
  return { w: rec.w + quick.filter(q => q.won).length, l: rec.l + quick.filter(q => !q.won).length, meetings, gamesWon, gamesLost,
    pointsWon: meetings.reduce((a, m) => a + m.pointsWon, 0), pointsPlayed: meetings.reduce((a, m) => a + m.pointsPlayed, 0) };
}

export function recordQuickMatch(s: SaveData, r: SessionResult) {
  if (r.aborted || !r.m.score.matchOver) return;
  const sc = r.m.score;
  (s.quickLog ??= []).unshift({ opp: r.cfg.opp.id, won: r.won, score: `${sc.games[0]}-${sc.games[1]} (${sc.history.map(g => g.join('-')).join(', ')})`, event: r.cfg.title, t: Date.now(), pointsWon: r.stats.won, pointsPlayed: r.stats.points });
  if (s.quickLog.length > 200) s.quickLog.pop();
}
