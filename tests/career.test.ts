import { describe, it, expect } from 'vitest';
import {
  seedOrder, eventAt, upcoming, newCareer, buildDraw, advanceRound, finishTournament, tournamentReward, playerMatch, playerPoints,
  addXp, xpForLevel, spendPoint, simMatch, advanceWeek, rankingTable, playerRank, canEnter, TIERS, recordMatch, trainAttr, formatFor, attrRating, matchWinProb, ratingOf,
} from '../src/game/career';
import { Rng } from '../src/engine/math';
import { FIELD, STORY, eloUpdate, eloExpected } from '../src/game/roster';

const mk = () => newCareer({ name: 'Test Player', nation: 'TUR', hand: 1, style: 'looper', looks: {}, difficulty: 1 });

describe('calendar', () => {
  it('has a finals on week 50 and events only on odd weeks', () => {
    for (let s = 0; s < 3; s++) {
      expect(eventAt(s * 52 + 50)?.tier).toBe('finals');
      for (let w = 0; w < 52; w++) {
        const e = eventAt(s * 52 + w);
        if (w === 50) continue;
        if (w % 2 === 0 || w > 49) expect(e).toBeNull(); else expect(e).not.toBeNull();
      }
    }
    const ids = new Set<string>();
    for (let w = 0; w < 156; w++) { const e = eventAt(w); if (e) { expect(ids.has(e.id)).toBe(false); ids.add(e.id); } }
    expect(upcoming(0, 5).length).toBe(5);
  });
});

describe('bracket', () => {
  it('seed order keeps top seeds apart', () => {
    for (const n of [8, 16, 32]) {
      const o = seedOrder(n);
      expect(new Set(o).size).toBe(n);
      expect(Math.floor(o[0] / (n / 2))).not.toBe(Math.floor(o[1] / (n / 2)));
      // seeds 1-4 in different quarters
      const q = o.slice(0, 4).map(s => Math.floor(s / (n / 4)));
      expect(new Set(q).size).toBe(4);
    }
  });

  it('draws are valid for every tier', () => {
    const c = mk();
    for (let w = 0; w < 52; w++) {
      const e = eventAt(w); if (!e) continue;
      const t = buildDraw(c, e);
      const d = t.rounds[0];
      expect(d.length).toBe(TIERS[e.tier].draw);
      expect(new Set(d).size).toBe(d.length);
      expect(d.filter(x => x === 'player').length).toBe(1);
      expect(d.every(x => typeof x === 'string' && x.length > 0)).toBe(true);
      expect(d).not.toContain('coach');
    }
  });

  it('plays through to a single champion with correct rewards', () => {
    const c = mk();
    const e = eventAt(3)!; // regional, 16 draw
    // player wins everything
    const t = buildDraw(c, e);
    while (!t.done) { expect(playerMatch(t)).not.toBeNull(); advanceRound(c, t, true, '2-0'); }
    expect(t.rounds[t.rounds.length - 1]).toEqual(['player']);
    expect(tournamentReward(t)).toEqual({ points: TIERS.regional.points, prize: TIERS.regional.prize, result: 'Champion' });
    // player loses first round
    const t2 = buildDraw(c, e);
    advanceRound(c, t2, false, '0-2');
    expect(t2.out).toBe(true);
    expect(playerMatch(t2)).toBeNull();
    finishTournament(c, t2);
    expect(t2.done).toBe(true);
    expect(t2.rounds.map(r => r.length)).toEqual([16, 8, 4, 2, 1]);
    const rw = tournamentReward(t2);
    expect(rw.result).toBe('Round of 16');
    expect(rw.points).toBe(Math.round(TIERS.regional.points * 0.12));
    // loses the final
    const t3 = buildDraw(c, e);
    advanceRound(c, t3, true); advanceRound(c, t3, true); advanceRound(c, t3, true); advanceRound(c, t3, false);
    expect(tournamentReward(t3).result).toBe('Final');
  });

  it('the rivals first meet in round one, afterwards only in opposite halves', () => {
    const c = mk();
    c.player.rating = 1450;
    let firstChecked = false, laterChecked = 0;
    for (let w = 0; w < 52; w++) {
      const e = eventAt(w); if (!e || e.tier === 'club' || e.tier === 'finals') continue;
      const d = buildDraw(c, e).rounds[0];
      const ki = d.indexOf('kai'); if (ki < 0) continue;
      const pi = d.indexOf('player');
      expect(new Set(d).size).toBe(d.length); // the swap never duplicates or drops anyone
      if (!c.h2h.kai) {
        expect(ki).toBe(pi ^ 1); // first-round opponent
        firstChecked = true;
        recordMatch(c, 'kai', false);
      } else {
        const half = d.length / 2;
        expect(Math.floor(ki / half)).not.toBe(Math.floor(pi / half));
        laterChecked++;
      }
    }
    expect(firstChecked).toBe(true);
    expect(laterChecked).toBeGreaterThan(0);
  });
});

describe('draw fairness', () => {
  it('an unseeded player does not always open against the top seed, and no one appears twice', () => {
    const c = mk();
    c.h2h.kai = { w: 1, l: 0 }; // past the scripted first meeting
    let vsTop = 0, n = 0;
    for (let w = 0; w < 52 * 2; w++) {
      const e = eventAt(w); if (!e || e.tier === 'finals') continue;
      c.season = Math.floor(w / 52) + 1;
      const d = buildDraw(c, e).rounds[0];
      expect(new Set(d).size).toBe(d.length);
      expect(d.every(Boolean)).toBe(true);
      const pi = d.indexOf('player');
      const top = d.slice().sort((a, b) => ratingOf(c, b) - ratingOf(c, a))[0];
      if (d[pi ^ 1] === top) vsTop++;
      n++;
    }
    expect(n).toBeGreaterThan(20);
    expect(vsTop / n).toBeLessThan(0.3);
  });
});

describe('ranking & progression', () => {
  it('counts the best 8 results in a rolling 52-week window', () => {
    const c = mk();
    c.week = 60;
    c.rankingResults = [{ week: 5, points: 999, event: 'old' }, ...Array.from({ length: 10 }, (_, i) => ({ week: 20 + i, points: (i + 1) * 10, event: 'e' }))];
    expect(playerPoints(c)).toBe([30, 40, 50, 60, 70, 80, 90, 100].reduce((a, b) => a + b, 0));
  });
  it('ranking table includes everyone once and ranks the player', () => {
    const c = mk();
    const t = rankingTable(c);
    expect(t.length).toBe(FIELD.length + Object.keys(STORY).length - 1 + 1);
    expect(new Set(t.map(r => r.id)).size).toBe(t.length);
    expect(playerRank(c)).toBeGreaterThan(40);
    for (let i = 1; i < t.length; i++) expect(t[i - 1].points).toBeGreaterThanOrEqual(t[i].points);
  });
  it('entry rules', () => {
    const c = mk();
    expect(canEnter(c, 'club').ok).toBe(true);
    expect(canEnter(c, 'masters').ok).toBe(false);
    expect(canEnter(c, 'finals').ok).toBe(false);
    c.player.rating = 2000;
    expect(canEnter(c, 'masters').ok).toBe(true);
  });
  it('xp levels and attribute spending', () => {
    const c = mk();
    const need = xpForLevel(1) + xpForLevel(2);
    expect(addXp(c, need)).toBe(2);
    expect(c.level).toBe(3); expect(c.attrPoints).toBe(10); expect(c.xp).toBe(0);
    const before = c.player.attrs.forehand;
    expect(spendPoint(c, 'forehand')).toBe(true);
    expect(c.player.attrs.forehand).toBe(before + 1);
    c.player.attrs.serve = 90; c.attrPoints = 2;
    expect(spendPoint(c, 'serve')).toBe(false); // costs 3
    c.player.attrs.serve = 99; c.attrPoints = 10;
    expect(spendPoint(c, 'serve')).toBe(false);
    const f = c.player.attrs.footwork;
    expect(trainAttr(c, 'footwork', 250)).toBe(2);
    expect(c.player.attrs.footwork).toBe(f + 2);
    expect(c.attrProgress.footwork).toBe(50);
  });
  it('week advance is deterministic and bounded', () => {
    const a = mk(), b = mk();
    for (let i = 0; i < 120; i++) { advanceWeek(a, i % 2 === 0); advanceWeek(b, i % 2 === 0); }
    expect(a.npcRating).toEqual(b.npcRating);
    expect(a.season).toBe(3);
    expect(a.npcRating.kai).toBeGreaterThan(1900); // the rival keeps growing
    for (const v of Object.values(a.npcRating)) { expect(v).toBeGreaterThanOrEqual(1050); expect(v).toBeLessThanOrEqual(2420); }
    expect(a.energy).toBeLessThanOrEqual(100);
  });
  it('elo is zero-sum and expected score symmetric', () => {
    const [a, b] = eloUpdate(1500, 1700, true);
    expect(a - 1500).toBe(1700 - b);
    expect(eloExpected(1500, 1700) + eloExpected(1700, 1500)).toBeCloseTo(1, 10);
    const c = mk();
    const r0 = c.player.rating;
    recordMatch(c, 'kai', true);
    expect(c.player.rating).toBeGreaterThan(r0);
    expect(c.h2h.kai).toEqual({ w: 1, l: 0 });
  });
});

describe('simulation', () => {
  it('simMatch produces legal scores and respects ratings', () => {
    const rng = new Rng(5);
    let strong = 0;
    for (let i = 0; i < 400; i++) {
      const s = simMatch(1900, 1500, 5, rng);
      if (s.aWins) strong++;
      const [ga, gb] = s.score.split(' ')[0].split('-').map(Number);
      expect(Math.max(ga, gb)).toBe(3);
      for (const g of s.score.match(/\((.*)\)/)![1].split(', ')) {
        const [x, y] = g.split('-').map(Number);
        expect(Math.max(x, y)).toBeGreaterThanOrEqual(11);
        expect(Math.abs(x - y) >= 2).toBe(true);
        if (Math.max(x, y) > 11) expect(Math.abs(x - y)).toBe(2);
      }
    }
    const p = matchWinProb(1900, 1500, { bestOf: 5, pointsPerGame: 11 });
    expect(Math.abs(strong / 400 - p)).toBeLessThan(0.07);
  });
  it('formats follow the match-length setting', () => {
    expect(formatFor('masters', 2, 'full').bestOf).toBe(7);
    expect(formatFor('club', 8, 'full').bestOf).toBe(3);
    expect(formatFor('masters', 2, 'quick').bestOf).toBe(1);
    expect(formatFor('star', 16, 'standard').bestOf).toBe(3);
  });
  it('a whole season of simulated play never breaks', () => {
    const c = mk();
    const rng = new Rng(11);
    let events = 0;
    for (let w = 0; w < 104; w++) {
      const e = eventAt(c.week);
      if (e && canEnter(c, e.tier).ok) {
        const t = buildDraw(c, e);
        while (!t.done) {
          const pm = playerMatch(t);
          if (pm) {
            const s = simMatch(attrRating(c.player) + 150, c.npcRating[pm.opp] ?? 1500, 3, rng);
            recordMatch(c, pm.opp, s.aWins);
            addXp(c, s.aWins ? 120 : 40);
            advanceRound(c, t, s.aWins, s.score);
          } else finishTournament(c, t);
        }
        const rw = tournamentReward(t);
        c.rankingResults.push({ week: c.week, points: rw.points, event: e.name });
        events++;
      }
      while (c.attrPoints > 0 && spendPoint(c, (['forehand', 'backhand', 'footwork', 'receive', 'serve'] as const)[c.attrPoints % 5])) { /* spend */ }
      advanceWeek(c, false);
    }
    expect(events).toBeGreaterThan(30);
    expect(playerRank(c)).toBeLessThan(45);
    expect(Number.isFinite(c.player.rating)).toBe(true);
  });
});
