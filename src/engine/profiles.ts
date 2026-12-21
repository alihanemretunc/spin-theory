import { AthleteProfile, Attributes, Grip, Hand, Looks, StyleId, ATTR_KEYS } from './types';
import { rubber, blade } from './equipment';
import { Rng, clamp } from './math';

/** Attribute emphasis per style (added to the overall level). */
const STYLE_BIAS: Record<StyleId, Partial<Attributes>> = {
  looper: { forehand: 6, backhand: 4, spin: 6, power: 4, footwork: 3, control: -3 },
  allround: { control: 6, receive: 4, mental: 3, power: -4 },
  hitter: { backhand: 5, power: 6, receive: 3, spin: -6, footwork: 2 },
  penhold: { forehand: 9, serve: 6, receive: 5, backhand: -5, footwork: 4 },
  chopper: { control: 9, stamina: 7, footwork: 11, power: -8, forehand: -2, mental: 4 },
  blocker: { control: 7, backhand: 5, receive: 4, power: -6, footwork: -4 },
};

export const STYLE_EQUIP: Record<StyleId, { fh: string; bh: string; blade: string }> = {
  looper: { fh: 'r-tension', bh: 'r-tension', blade: 'b-carbon' },
  allround: { fh: 'r-tension', bh: 'r-tension', blade: 'b-offminus' },
  hitter: { fh: 'r-tension', bh: 'r-short', blade: 'b-carbon' },
  penhold: { fh: 'r-tacky', bh: 'r-tension', blade: 'b-offminus' },
  chopper: { fh: 'r-tension', bh: 'r-long', blade: 'b-def' },
  blocker: { fh: 'r-tension', bh: 'r-short', blade: 'b-allwood' },
};

export function makeAttrs(level: number, style: StyleId, rng?: Rng): Attributes {
  const a = {} as Attributes;
  for (const k of ATTR_KEYS) {
    const noise = rng ? rng.range(-4, 4) : 0;
    a[k] = Math.round(clamp(level + (STYLE_BIAS[style][k] ?? 0) + noise, 15, 99));
  }
  return a;
}

const SKINS = ['#f1c9a5', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#d4a373'];
const HAIRS = ['#1b1b1b', '#3b2618', '#6b4423', '#a87b44', '#d9b46a', '#8c8c8c', '#b3402a'];
const SHIRTS = ['#d7263d', '#1b998b', '#2e86ab', '#f46036', '#6a4c93', '#ffb400', '#0b3954', '#e84855', '#3f88c5', '#44af69', '#222222', '#f5f5f5'];

export function randomLooks(rng: Rng): Looks {
  return {
    skin: rng.pick(SKINS), hair: rng.pick(HAIRS), hairStyle: rng.int(0, 3) as Looks['hairStyle'],
    shirt: rng.pick(SHIRTS), trim: rng.pick(['#ffffff', '#111111', '#ffd166', '#06d6a0']), shorts: rng.pick(['#111111', '#1d3557', '#2b2d42', '#ffffff']),
    height: rng.range(1.68, 1.88),
  };
}

export interface ProfileSpec {
  id: string; name: string; short?: string; nation: string; style: StyleId; level: number;
  hand?: Hand; grip?: Grip; age?: number; rating?: number; seed?: number; looks?: Partial<Looks>; bio?: string;
  attrs?: Partial<Attributes>;
}

export function makeProfile(s: ProfileSpec): AthleteProfile {
  const rng = new Rng(s.seed ?? hash(s.id));
  const eq = STYLE_EQUIP[s.style];
  const attrs = { ...makeAttrs(s.level, s.style, rng), ...(s.attrs ?? {}) };
  return {
    id: s.id, name: s.name, short: s.short ?? s.name.split(' ').slice(-1)[0].toUpperCase(), nation: s.nation,
    hand: s.hand ?? (rng.chance(0.25) ? -1 : 1), grip: s.grip ?? (s.style === 'penhold' ? 'penhold' : 'shakehand'), style: s.style,
    attrs, fh: rubber(eq.fh), bh: rubber(eq.bh), blade: blade(eq.blade),
    looks: { ...randomLooks(rng), ...(s.looks ?? {}) }, rating: s.rating ?? Math.round(1000 + s.level * 14), age: s.age ?? rng.int(19, 33), bio: s.bio,
  };
}

export function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function overall(a: Attributes): number {
  return Math.round(0.14 * a.forehand + 0.12 * a.backhand + 0.1 * a.serve + 0.1 * a.receive + 0.12 * a.footwork + 0.1 * a.spin + 0.08 * a.power + 0.1 * a.control + 0.06 * a.stamina + 0.08 * a.mental);
}
