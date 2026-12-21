// Career rules: calendar, tournaments and brackets, ranking, Elo, XP, energy, money.
// Pure logic (no DOM) so it can be unit-tested.

import { Career } from './state';
import { STORY, FIELD, NPCDef, npcById, eloUpdate, levelFromRating } from './roster';
import { makeProfile, hash, overall } from '../engine/profiles';
import { AthleteProfile, AttrKey, ATTR_KEYS, Hand, Looks, StyleId } from '../engine/types';
import { rubber, blade } from '../engine/equipment';
import { newBrain } from '../engine/ai';
import { MatchFormat } from '../engine/rules';
import { matchProb, priorFromRatings } from '../engine/winprob';
import { Rng, clamp } from '../engine/math';

export type Tier = 'club' | 'regional' | 'contender' | 'star' | 'champions' | 'masters' | 'finals';

export interface TierInfo { name: string; draw: number; points: number; prize: number; band: [number, number]; entry: { rating: number; rank: number }; xp: number; color: string }

export const TIERS: Record<Tier, TierInfo> = {
  club:      { name: 'Club Open',            draw: 8,  points: 20,   prize: 150,   band: [1100, 1380], entry: { rating: 0, rank: 999 }, xp: 10, color: '#94a3b8' },
  regional:  { name: 'Regional Challenger',  draw: 16, points: 60,   prize: 500,   band: [1180, 1600], entry: { rating: 0, rank: 999 }, xp: 20, color: '#4ade80' },
  contender: { name: 'Circuit Contender',    draw: 16, points: 150,  prize: 1500,  band: [1380, 1850], entry: { rating: 1330, rank: 55 }, xp: 45, color: '#22d3ee' },
  star:      { name: 'Circuit Star',         draw: 32, points: 300,  prize: 4000,  band: [1550, 2050], entry: { rating: 1520, rank: 40 }, xp: 70, color: '#a78bfa' },
  champions: { name: 'Circuit Champions',    draw: 32, points: 600,  prize: 10000, band: [1750, 2300], entry: { rating: 1750, rank: 30 }, xp: 100, color: '#fbbf24' },
  masters:   { name: 'World Masters',        draw: 32, points: 1000, prize: 25000, band: [1850, 2500], entry: { rating: 1900, rank: 22 }, xp: 140, color: '#f97316' },
  finals:    { name: 'World Circuit Finals', draw: 16, points: 1500, prize: 50000, band: [0, 9999],    entry: { rating: 99999, rank: 16 }, xp: 180, color: '#f43f5e' },
};
export const TIER_ORDER: Tier[] = ['club', 'regional', 'contender', 'star', 'champions', 'masters', 'finals'];

/** Share of the winner's points/prize by the round you lost in (counted from the final backwards). */
export const ROUND_SHARE = [1, 0.7, 0.45, 0.25, 0.12, 0.06];
export const roundName = (roundsFromEnd: number) => ['Champion', 'Final', 'Semi-final', 'Quarter-final', 'Round of 16', 'Round of 32'][roundsFromEnd] ?? 'Early round';
export const roundTitle = (playersLeft: number) => (playersLeft === 2 ? 'Final' : playersLeft === 4 ? 'Semi-final' : playersLeft === 8 ? 'Quarter-final' : `Round of ${playersLeft}`);

const SEASON_PLAN: Tier[] = ['club', 'regional', 'club', 'contender', 'regional', 'star', 'club', 'contender', 'champions', 'regional', 'star', 'masters',
  'contender', 'club', 'star', 'regional', 'champions', 'contender', 'star', 'masters', 'regional', 'contender', 'champions', 'star', 'masters'];
const CITIES = ['Malmö', 'Linz', 'Porto', 'Zagreb', 'Doha', 'Busan', 'Lyon', 'Rio', 'Chennai', 'Izmir', 'Ljubljana', 'Houston', 'Taipei', 'Lagos', 'Osaka', 'Düsseldorf',
  'Muscat', 'Szombathely', 'Antalya', 'Chengdu', 'Halmstad', 'Bratislava', 'Santiago', 'Tunis', 'Macau'];

export interface CircuitEvent { id: string; week: number; tier: Tier; name: string; city: string }

/** Event on absolute week w (or null for a training week). Week 50 of each season = Finals. */
export function eventAt(w: number): CircuitEvent | null {
  const wos = ((w % 52) + 52) % 52;
  const season = Math.floor(w / 52) + 1;
  if (wos === 50) return { id: `s${season}-finals`, week: w, tier: 'finals', name: 'World Circuit Finals', city: 'Macau' };
  if (wos % 2 === 0 || wos > 49) return null;
  const k = (wos - 1) / 2;
  const tier = SEASON_PLAN[k];
  const city = CITIES[(k + season * 7) % CITIES.length];
  const name = tier === 'club' ? `${['Northside', 'Harbour', 'Riverside'][k % 3]} Club Open` : tier === 'masters' ? `${city} Masters` : `${TIERS[tier].name.replace('Circuit ', '')} ${city}`;
  return { id: `s${season}-w${wos}`, week: w, tier, name, city };
}
export const upcoming = (fromWeek: number, n: number) => {
  const out: CircuitEvent[] = [];
  for (let w = fromWeek; out.length < n && w < fromWeek + 60; w++) { const e = eventAt(w); if (e) out.push(e); }
  return out;
};

// ------------------------------------------------------------------ career creation

export interface CreateSpec { name: string; nation: string; hand: Hand; style: StyleId; looks: Partial<Looks>; difficulty: number }

export const START_LEVEL = 32;

export function newCareer(s: CreateSpec): Career {
  const p = makeProfile({ id: 'player', name: s.name, short: s.name.split(' ').slice(-1)[0].toUpperCase().slice(0, 10), nation: s.nation, style: s.style, level: START_LEVEL, hand: s.hand, rating: 1200, looks: s.looks, age: 19, seed: hash(s.name) });
  p.fh = rubber('r-club'); p.bh = s.style === 'chopper' ? rubber('r-long') : rubber('r-club'); p.blade = blade(s.style === 'chopper' ? 'b-def' : 'b-allwood');
  const npcRating: Record<string, number> = {};
  for (const d of [...Object.values(STORY), ...FIELD]) npcRating[d.id] = d.rating;
  return {
    player: p, xp: 0, level: 1, attrPoints: 0, money: 400, energy: 100, week: 0, season: 1,
    rankingResults: [], ratingHistory: [{ week: 0, rating: 1200, rank: 0 }], h2h: {}, rivalBrain: newBrain(), flags: {},
    owned: ['r-club', 'b-allwood', ...(s.style === 'chopper' ? ['r-long', 'b-def'] : [])], matchLog: [], npcPoints: {}, npcRating, difficulty: s.difficulty,
    attrProgress: {}, tournament: null,
  };
}

// ------------------------------------------------------------------ ranking

/** NPC ranking points: smooth function of rating (they play their own circuit off-screen). */
export const npcRankPoints = (rating: number) => Math.round(7500 / (1 + Math.exp(-(rating - 2050) / 160)));

/** Best 8 results in the last 52 weeks. */
export function playerPoints(c: Career, atWeek = c.week): number {
  return c.rankingResults.filter(r => r.week > atWeek - 52 && r.week <= atWeek).map(r => r.points).sort((a, b) => b - a).slice(0, 8).reduce((a, b) => a + b, 0);
}

export interface RankRow { id: string; name: string; nation: string; points: number; rating: number; isPlayer: boolean }

export function rankingTable(c: Career): RankRow[] {
  const rows: RankRow[] = [];
  for (const d of [...Object.values(STORY).filter(s => s.id !== 'coach'), ...FIELD]) {
    const r = c.npcRating[d.id] ?? d.rating;
    rows.push({ id: d.id, name: d.name, nation: d.nation, points: npcRankPoints(r), rating: r, isPlayer: false });
  }
  rows.push({ id: 'player', name: c.player.name, nation: c.player.nation, points: playerPoints(c), rating: c.player.rating, isPlayer: true });
  return rows.sort((a, b) => b.points - a.points || b.rating - a.rating);
}
export const playerRank = (c: Career) => rankingTable(c).findIndex(r => r.isPlayer) + 1;

export function canEnter(c: Career, tier: Tier): { ok: boolean; why: string } {
  const t = TIERS[tier];
  const rank = playerRank(c);
  if (tier === 'finals') return rank <= 16 ? { ok: true, why: '' } : { ok: false, why: `Top 16 only — you are No. ${rank}` };
  if (c.player.rating >= t.entry.rating || rank <= t.entry.rank) return { ok: true, why: '' };
  return { ok: false, why: `Needs rating ${t.entry.rating} or world rank ${t.entry.rank}` };
}

// ------------------------------------------------------------------ tournaments

export interface Tournament {
  eventId: string; week: number; tier: Tier; name: string;
  /** rounds[0] = initial draw (ids; 'player' for you); rounds[k] = winners of round k-1 */
  rounds: string[][];
  scores: Record<string, string>;   // `${round}:${idx}` -> score text
  out: boolean; done: boolean;
  seed: number;
}

/** Effective rating implied by attributes (inverse of levelFromRating). */
export const attrRating = (p: AthleteProfile) => 1000 + (overall(p.attrs) - 20) * 20;

export function buildDraw(c: Career, ev: CircuitEvent): Tournament {
  const t = TIERS[ev.tier];
  const rng = new Rng(hash(ev.id) ^ 0x9e37);
  const all: NPCDef[] = [...Object.values(STORY).filter(s => s.id !== 'coach'), ...FIELD];
  const rating = (d: NPCDef) => c.npcRating[d.id] ?? d.rating;
  let pool: NPCDef[];
  if (ev.tier === 'finals') pool = rankingTable(c).filter(r => !r.isPlayer).slice(0, 15).map(r => npcById(r.id)!);
  else {
    pool = all.filter(d => rating(d) >= t.band[0] && rating(d) <= t.band[1] && d.id !== 'zhao');
    // story appearances
    const kaiIn = pool.find(d => d.id === 'kai');
    if (!kaiIn && rating(STORY.kai) <= t.band[1] + 150 && (ev.tier !== 'club')) pool.push(STORY.kai);
    if (ev.tier === 'masters' || ev.tier === 'champions') { if (!pool.includes(STORY.zhao)) pool.push(STORY.zhao); }
  }
  // pick draw-1 opponents: keep story characters, fill by rating closeness to the band centre (with randomness)
  const centre = (t.band[0] + t.band[1]) / 2;
  // Kai follows the player around the circuit; the other story players enter about half the events they qualify for
  const story = pool.filter(d => d.story && (d.id === 'kai' || d.id === 'zhao' || rng.next() < 0.5));
  const rest = pool.filter(d => !d.story).map(d => ({ d, k: Math.abs(rating(d) - centre) + rng.range(0, 260) })).sort((a, b) => a.k - b.k).map(x => x.d);
  const picked = [...story, ...rest].slice(0, t.draw - 1);
  // fill from the whole field if the band was thin
  if (picked.length < t.draw - 1) {
    const extra = all.filter(d => !picked.includes(d) && d.id !== 'zhao').sort((a, b) => Math.abs(rating(a) - centre) - Math.abs(rating(b) - centre));
    picked.push(...extra.slice(0, t.draw - 1 - picked.length));
  }
  // seeding as on the real tour: the top quarter is seeded into standard bracket positions (1 and 2 meet only in
  // the final), everyone else is drawn at random into the remaining slots
  const entrants = [...picked.map(d => ({ id: d.id, r: rating(d) })), { id: 'player', r: c.player.rating }].sort((a, b) => b.r - a.r);
  const order = seedOrder(t.draw);
  const draw: string[] = new Array(t.draw);
  const seeds = Math.max(2, t.draw / 4);
  entrants.slice(0, seeds).forEach((e, i) => { draw[order[i]] = e.id; });
  const open = order.slice(seeds);
  const unseeded = entrants.slice(seeds);
  const drawRng = new Rng(hash(ev.id) ^ (c.season * 7919) ^ 0x51f1);
  for (let i = unseeded.length - 1; i > 0; i--) { const j = Math.floor(drawRng.next() * (i + 1)); [unseeded[i], unseeded[j]] = [unseeded[j], unseeded[i]]; }
  unseeded.forEach((e, i) => { draw[open[i]] = e.id; });
  // story: the first time both are in a draw, the rivals meet in round one (the reunion the story builds to);
  // after that Kai is moved into the other half so rematches happen late, in front of a crowd
  const half = t.draw / 2;
  const pi = draw.indexOf('player'), ki = draw.indexOf('kai');
  if (ki >= 0 && ev.tier !== 'club' && ev.tier !== 'finals') {
    if (!c.h2h.kai) {
      const opp = pi ^ 1;
      [draw[ki], draw[opp]] = [draw[opp], draw[ki]];
    } else if (Math.floor(pi / half) === Math.floor(ki / half)) {
      const target = (ki + half) % t.draw;
      if (draw[target] !== 'player') [draw[ki], draw[target]] = [draw[target], draw[ki]];
    }
  }
  return { eventId: ev.id, week: ev.week, tier: ev.tier, name: ev.name, rounds: [draw], scores: {}, out: false, done: false, seed: hash(ev.id) };
}

/** Bracket position for each seed (0-based) so that top seeds are spread out. */
export function seedOrder(n: number): number[] {
  let pos = [0];
  while (pos.length < n) {
    const m = pos.length * 2;
    pos = pos.flatMap(p => [p, m - 1 - p]);
  }
  // pos[i] = seed at bracket slot i  ->  invert
  const out = new Array(n);
  pos.forEach((seed, slot) => { out[seed] = slot; });
  return out;
}

export const nameOf = (c: Career, id: string) => (id === 'player' ? c.player.name : npcById(id)?.name ?? id);
export const ratingOf = (c: Career, id: string) => (id === 'player' ? c.player.rating : c.npcRating[id] ?? npcById(id)?.rating ?? 1500);

/** Format for a match in this tier/round according to the match-length setting. */
export function formatFor(tier: Tier, playersLeft: number, length: 'quick' | 'standard' | 'full'): MatchFormat {
  if (length === 'quick') return { bestOf: 1, pointsPerGame: 11 };
  if (length === 'standard') return { bestOf: playersLeft <= 2 && TIER_ORDER.indexOf(tier) >= 4 ? 5 : 3, pointsPerGame: 11 };
  const big = TIER_ORDER.indexOf(tier) >= 3;
  return { bestOf: playersLeft <= 2 && big ? 7 : big || playersLeft <= 4 ? 5 : 3, pointsPerGame: 11 };
}

/** Simulate a match between two rated players; returns winner and a plausible score. */
export function simMatch(ra: number, rb: number, bestOf: number, rng: Rng): { aWins: boolean; score: string } {
  const pr = priorFromRatings(ra, rb);
  const need = Math.ceil(bestOf / 2);
  let ga = 0, gb = 0; const games: string[] = [];
  while (ga < need && gb < need) {
    let a = 0, b = 0; const fs = (ga + gb) % 2;
    while (!((a >= 11 || b >= 11) && Math.abs(a - b) >= 2)) {
      const total = a + b;
      const srv = a >= 10 && b >= 10 ? (total % 2 === 0 ? fs : 1 - fs) : Math.floor(total / 2) % 2 === 0 ? fs : 1 - fs;
      const p = srv === 0 ? pr.pa : pr.pb;
      if (rng.next() < p) a++; else b++;
    }
    if (a > b) ga++; else gb++;
    games.push(`${a}-${b}`);
  }
  return { aWins: ga > gb, score: `${ga}-${gb} (${games.join(', ')})` };
}

export const matchWinProb = (ra: number, rb: number, f: MatchFormat) => {
  const pr = priorFromRatings(ra, rb);
  return 0.5 * (matchProb(pr.pa, pr.pb, { games: [0, 0], points: [0, 0], format: f, firstServer: 0 }) + matchProb(pr.pa, pr.pb, { games: [0, 0], points: [0, 0], format: f, firstServer: 1 }));
};

/** Index of the player's current match in the latest round, or -1. */
export function playerMatch(t: Tournament): { round: number; idx: number; opp: string } | null {
  if (t.done || t.out) return null;
  const r = t.rounds.length - 1;
  const cur = t.rounds[r];
  const i = cur.indexOf('player');
  if (i < 0) return null;
  const idx = Math.floor(i / 2);
  return { round: r, idx, opp: cur[idx * 2 + (i % 2 === 0 ? 1 : 0)] };
}

/**
 * Resolve the current round: the player's result is given (if the player is still in),
 * every other match is simulated. Returns the next round.
 */
export function advanceRound(c: Career, t: Tournament, playerWon: boolean | null, playerScore = ''): void {
  const r = t.rounds.length - 1;
  const cur = t.rounds[r];
  const rng = new Rng(t.seed + r * 101);
  const next: string[] = [];
  const left = cur.length;
  const f = formatFor(t.tier, left, 'standard');
  for (let i = 0; i < cur.length; i += 2) {
    const a = cur[i], b = cur[i + 1];
    if (a === 'player' || b === 'player') {
      const won = !!playerWon;
      next.push(won ? 'player' : a === 'player' ? b : a);
      t.scores[`${r}:${i / 2}`] = playerScore;
      if (!won) t.out = true;
      continue;
    }
    const s = simMatch(ratingOf(c, a), ratingOf(c, b), f.bestOf, rng);
    next.push(s.aWins ? a : b);
    t.scores[`${r}:${i / 2}`] = s.score;
    // NPC ratings react to results too
    const [na, nb] = eloUpdate(ratingOf(c, a), ratingOf(c, b), s.aWins, 8);
    c.npcRating[a] = na; c.npcRating[b] = nb;
  }
  t.rounds.push(next);
  if (next.length === 1) t.done = true;
}

/** Simulate the rest of the tournament after the player is out. */
export function finishTournament(c: Career, t: Tournament) {
  while (!t.done) advanceRound(c, t, null);
}

/** Points and prize for the player's finishing position. */
export function tournamentReward(t: Tournament): { points: number; prize: number; result: string } {
  const info = TIERS[t.tier];
  // number of rounds the player reached: index of the last round containing the player
  let last = 0;
  t.rounds.forEach((r, i) => { if (r.includes('player')) last = i; });
  const totalRounds = Math.log2(info.draw);
  const fromEnd = totalRounds - last; // 0 = champion
  const share = ROUND_SHARE[Math.min(ROUND_SHARE.length - 1, fromEnd)];
  return { points: Math.round(info.points * share), prize: Math.round(info.prize * share), result: roundName(fromEnd) };
}

// ------------------------------------------------------------------ progression

/** XP per level: tuned so a dedicated player (~50 matches + training per season) contends for the top 10 in 3-5 seasons. */
export const xpForLevel = (lvl: number) => 110 + 2 * lvl;
export const POINTS_PER_LEVEL = 5;

/** Adds XP; returns how many levels were gained. */
export function addXp(c: Career, xp: number): number {
  c.xp += Math.round(xp);
  let gained = 0;
  while (c.xp >= xpForLevel(c.level)) { c.xp -= xpForLevel(c.level); c.level++; c.attrPoints += POINTS_PER_LEVEL; gained++; }
  return gained;
}

export function matchXp(tier: Tier, won: boolean, pointsWon: number, pointsPlayed: number): number {
  const base = won ? 60 : 25;
  return base + TIERS[tier].xp * (won ? 1 : 0.4) + Math.round(30 * (pointsPlayed ? pointsWon / pointsPlayed : 0));
}

/** Spend one attribute point (cap 99). Higher attributes cost more points. */
export const attrCost = (v: number) => (v >= 85 ? 3 : v >= 70 ? 2 : 1);
export function spendPoint(c: Career, k: AttrKey): boolean {
  const v = c.player.attrs[k];
  const cost = attrCost(v);
  if (v >= 99 || c.attrPoints < cost) return false;
  c.attrPoints -= cost; c.player.attrs[k] = v + 1;
  return true;
}

/** Drill progress into an attribute: 100 progress = +1. Returns attribute gain. */
export function trainAttr(c: Career, k: AttrKey, progress: number): number {
  c.attrProgress ??= {};
  const total = (c.attrProgress[k] ?? 0) + progress;
  const gain = Math.floor(total / 100);
  c.attrProgress[k] = total - gain * 100;
  if (gain) c.player.attrs[k] = Math.min(99, c.player.attrs[k] + gain);
  return gain;
}

/** Weekly world update: NPC rating drift, Kai's steady growth, energy recovery. */
export function advanceWeek(c: Career, rest: boolean) {
  const rng = new Rng(hash(`wk${c.week}`) ^ 0x51ed);
  for (const id of Object.keys(c.npcRating)) {
    if (id === 'coach') continue;
    let r = c.npcRating[id] + rng.normal() * 4;
    if (id === 'kai') r += clamp((2250 - r) * 0.012, 0, 9);   // the rival keeps improving
    if (id === 'zhao') r = clamp(r, 2300, 2420);
    c.npcRating[id] = Math.round(clamp(r, 1050, 2420));
  }
  c.week++;
  c.season = Math.floor(c.week / 52) + 1;
  c.energy = clamp(c.energy + (rest ? 45 : 25), 0, 100);
  c.ratingHistory.push({ week: c.week, rating: c.player.rating, rank: playerRank(c) });
  if (c.ratingHistory.length > 400) c.ratingHistory.shift();
}

export function recordMatch(c: Career, oppId: string, won: boolean): { before: number; after: number } {
  const before = c.player.rating;
  const [a, b] = eloUpdate(before, ratingOf(c, oppId), won, 28);
  c.player.rating = a; c.npcRating[oppId] = b;
  const h = (c.h2h[oppId] ??= { w: 0, l: 0 });
  if (won) h.w++; else h.l++;
  return { before, after: a };
}

/** The NPC profile at their current career rating. */
export function careerOpponent(c: Career, id: string): AthleteProfile | null {
  const d = npcById(id);
  if (!d) return null;
  const r = ratingOf(c, id);
  const p = makeProfile({ id: d.id, name: d.name, nation: d.nation, style: d.style, hand: d.hand, level: levelFromRating(r), rating: r, seed: hash(d.id), looks: d.looks, bio: d.bio });
  return p;
}

export const ATTR_TRAINED_BY: Record<string, AttrKey[]> = {
  falkenberg: ['footwork', 'stamina'], loopback: ['forehand', 'spin'], spinread: ['receive'], serve: ['serve'], counter: ['backhand', 'control'], pressure: ['mental'],
};
export { ATTR_KEYS };
