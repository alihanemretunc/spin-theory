// The fictional world: story characters and a deterministic field of ~60 circuit players.

import { AthleteProfile, StyleId, Hand, Rubber } from '../engine/types';
import { rubber, blade } from '../engine/equipment';
import { makeProfile, hash } from '../engine/profiles';
import { Rng } from '../engine/math';

export interface NPCDef { id: string; name: string; nation: string; style: StyleId; hand: Hand; rating: number; story?: boolean; bio?: string; looks?: Partial<AthleteProfile['looks']> }

/** Attribute level from an Elo-style rating (1200 club ~ 30, 2350 world #1 ~ 88). */
export const levelFromRating = (r: number) => Math.max(18, Math.min(92, 20 + (r - 1000) / 20));

export const STORY: Record<string, NPCDef> = {
  coach: { id: 'coach', name: 'Henrik Lindqvist', nation: 'SWE', style: 'allround', hand: 1, rating: 1650, story: true,
    bio: 'Former European top-10. Runs the Northside club on a shoestring. Believes footwork is a form of honesty.',
    looks: { hair: '#d9b46a', hairStyle: 1, shirt: '#1b998b', skin: '#ffdbac', height: 1.83 } },
  kai: { id: 'kai', name: 'Kai Varga', nation: 'HUN', style: 'looper', hand: -1, rating: 1380, story: true,
    bio: 'Left-handed prodigy from your club. Left at 15 for a national academy. Plays fast, talks faster.',
    looks: { hair: '#1b1b1b', hairStyle: 0, shirt: '#d7263d', trim: '#111111', skin: '#e0ac69', height: 1.82 } },
  oskar: { id: 'oskar', name: 'Oskar Brandt', nation: 'GER', style: 'chopper', hand: 1, rating: 1560, story: true,
    bio: 'Thirty-six, long pips, endless patience. "The Wall of Kassel" has ended more careers than injuries.',
    looks: { hair: '#8c8c8c', hairStyle: 1, shirt: '#222222', trim: '#ffd166', skin: '#f1c9a5', height: 1.86 } },
  ren: { id: 'ren', name: 'Ren Takeda', nation: 'JPN', style: 'penhold', hand: 1, rating: 1840, story: true,
    bio: 'Penhold artist with a reverse backhand and fifty variations of the same-looking serve.',
    looks: { hair: '#1b1b1b', hairStyle: 3, shirt: '#f5f5f5', trim: '#d7263d', skin: '#f1c9a5', height: 1.72 } },
  zhao: { id: 'zhao', name: 'Zhao Tianyi', nation: 'CHN', style: 'looper', hand: 1, rating: 2360, story: true,
    bio: 'World No. 1. Two-winged, two-paced, zero weaknesses anyone has found in a dataset.',
    looks: { hair: '#1b1b1b', hairStyle: 0, shirt: '#c1121f', trim: '#ffd166', skin: '#e0ac69', height: 1.8 } },
};

const NAMES: Record<string, { first: string[]; last: string[] }> = {
  CHN: { first: ['Wei', 'Hao', 'Jun', 'Lei', 'Bo', 'Yuchen', 'Kang', 'Ming'], last: ['Lin', 'Xu', 'Chen', 'Gao', 'Shen', 'Fang', 'Tang', 'Qiao'] },
  JPN: { first: ['Haruto', 'Sora', 'Yuto', 'Kaito', 'Riku', 'Daiki'], last: ['Mori', 'Okada', 'Fujita', 'Sakai', 'Hoshino', 'Kudo'] },
  KOR: { first: ['Min-jun', 'Ji-ho', 'Seo-jun', 'Do-yun', 'Hyun-woo'], last: ['Park', 'Cho', 'Yoon', 'Han', 'Seo'] },
  GER: { first: ['Lukas', 'Jonas', 'Felix', 'Niklas', 'Moritz'], last: ['Keller', 'Vogt', 'Hahn', 'Brenner', 'Lang'] },
  SWE: { first: ['Elias', 'Viktor', 'Anton', 'Linus', 'Hugo'], last: ['Ekström', 'Berglund', 'Nyqvist', 'Lindahl', 'Sjöberg'] },
  FRA: { first: ['Théo', 'Hugo', 'Louis', 'Mathis', 'Enzo'], last: ['Moreau', 'Girard', 'Faure', 'Lambert', 'Rousseau'] },
  BRA: { first: ['Rafael', 'Thiago', 'Bruno', 'Caio', 'Diego'], last: ['Monteiro', 'Barros', 'Teixeira', 'Pinto', 'Moura'] },
  EGY: { first: ['Omar', 'Youssef', 'Karim', 'Hassan'], last: ['Farouk', 'Saleh', 'Nasser', 'Hamdy'] },
  TUR: { first: ['Emre', 'Can', 'Mert', 'Burak', 'Deniz'], last: ['Yıldız', 'Kaya', 'Aksoy', 'Demir', 'Çelik'] },
  IND: { first: ['Arjun', 'Rohan', 'Vikram', 'Aditya'], last: ['Rao', 'Menon', 'Iyer', 'Kapoor'] },
  POR: { first: ['Tiago', 'João', 'Rui', 'Diogo'], last: ['Ferreira', 'Carvalho', 'Lopes', 'Rocha'] },
  SLO: { first: ['Luka', 'Matej', 'Žan', 'Nejc'], last: ['Kovač', 'Horvat', 'Novak', 'Zupan'] },
  USA: { first: ['Ethan', 'Mason', 'Ryan', 'Caleb'], last: ['Hayes', 'Brooks', 'Porter', 'Reyes'] },
  TPE: { first: ['Yu-hsuan', 'Chih-wei', 'Po-han'], last: ['Huang', 'Tsai', 'Wu'] },
  NGR: { first: ['Tunde', 'Chidi', 'Emeka'], last: ['Okafor', 'Adeyemi', 'Balogun'] },
  CRO: { first: ['Ivan', 'Marko', 'Tomislav'], last: ['Babić', 'Perić', 'Jurić'] },
};

const STYLES: StyleId[] = ['looper', 'looper', 'looper', 'allround', 'hitter', 'penhold', 'chopper', 'blocker'];

/** Deterministic field: 60 players spread from club level to world elite. */
export function buildField(): NPCDef[] {
  const rng = new Rng(2027);
  const nations = Object.keys(NAMES);
  const used = new Set<string>();
  const out: NPCDef[] = [];
  for (let i = 0; i < 60; i++) {
    const nat = i < 10 ? (i % 3 === 0 ? 'CHN' : rng.pick(['CHN', 'JPN', 'KOR', 'GER', 'SWE', 'FRA', 'BRA'])) : rng.pick(nations);
    const pool = NAMES[nat];
    let name = '';
    for (let k = 0; k < 20; k++) { name = `${rng.pick(pool.first)} ${rng.pick(pool.last)}`; if (!used.has(name)) break; }
    used.add(name);
    // ratings: a long tail from 1150 (club) to 2300 (elite)
    const q = 1 - i / 60;
    const rating = Math.round(1120 + Math.pow(q, 1.35) * 1180 + rng.range(-40, 40));
    out.push({ id: 'p' + i, name, nation: nat, style: rng.pick(STYLES), hand: rng.chance(0.24) ? -1 : 1, rating });
  }
  return out;
}

export const FIELD = buildField();
export const ALL_NPCS: NPCDef[] = [...Object.values(STORY).filter(s => s.id !== 'coach'), ...FIELD];
export const npcById = (id: string): NPCDef | undefined => STORY[id] ?? FIELD.find(f => f.id === id);

/** Build a playable profile for an NPC at a given (current) rating. */
/**
 * Skill offset that makes an AI of each style perform at its rating. Measured with the headless
 * style matrix (tests): the AI defender converts skill into points less efficiently than attackers.
 */
export const STYLE_LEVEL_ADJ: Partial<Record<StyleId, number>> = { chopper: 6 };

export function npcProfile(def: NPCDef, rating = def.rating): AthleteProfile {
  const level = Math.min(95, levelFromRating(rating) + (STYLE_LEVEL_ADJ[def.style] ?? 0));
  const p = makeProfile({
    id: def.id, name: def.name, nation: def.nation, style: def.style, hand: def.hand, level, rating,
    seed: hash(def.id), looks: def.looks, bio: def.bio,
  });
  // blockers are the tinkerers of the circuit: short pimples, long pimples or anti-spin on the backhand
  if (def.style === 'blocker') p.bh = rubber((['r-short', 'r-long', 'r-anti'] as const)[hash(def.id) % 3]);
  // equipment grows with the player: club players use control gear, pros fast carbon set-ups
  if (level < 60) {
    const pips = (r: Rubber) => r.type !== 'inverted';
    if (!pips(p.fh)) p.fh = rubber(level < 42 ? 'r-club' : 'r-tension');
    if (!pips(p.bh)) p.bh = rubber(level < 42 ? 'r-club' : 'r-tension');
    if (def.style !== 'chopper') p.blade = blade(level < 42 ? 'b-allwood' : 'b-offminus');
  }
  return p;
}

/** Expected score in Elo terms. */
export const eloExpected = (ra: number, rb: number) => 1 / (1 + Math.pow(10, (rb - ra) / 400));
export function eloUpdate(ra: number, rb: number, aWon: boolean, k = 24): [number, number] {
  const e = eloExpected(ra, rb);
  const d = k * ((aWon ? 1 : 0) - e);
  return [Math.round(ra + d), Math.round(rb - d)];
}
