// Shared data types for athletes, equipment and strokes.

export type Side = 1 | -1;          // +1 near end (z > 0), -1 far end
export type Hand = 1 | -1;          // +1 right-handed, -1 left-handed
export type Wing = 'fh' | 'bh';
export type StrokeType = 'loop' | 'drive' | 'smash' | 'flick' | 'push' | 'block' | 'chop' | 'lob' | 'serve';
export type ServeSpin = 'back' | 'top' | 'side' | 'sideBack' | 'sideTop' | 'noSpin';
export type ServeLength = 'short' | 'half' | 'long';
/** Serve technique: decides the server's stance and the direction of the sidespin. */
export type ServeStyle = 'pendulum' | 'reverse' | 'backhand' | 'tomahawk';
export type RubberType = 'inverted' | 'shortPips' | 'longPips' | 'anti';
export type Grip = 'shakehand' | 'penhold';
export type StyleId = 'looper' | 'allround' | 'hitter' | 'penhold' | 'chopper' | 'blocker';

export interface Rubber {
  id: string; name: string; type: RubberType;
  speed: number;   // 0.6..1.15 multiplier on launch speed
  spin: number;    // 0.1..1.15 multiplier on generated spin
  control: number; // 0.8..1.2  divides execution noise
  sens: number;    // sensitivity to incoming spin (1 = classic inverted)
  carry: number;   // fraction of incoming spin returned (negative = reversal)
  price: number;
  blurb: string;
}

export interface Blade { id: string; name: string; speed: number; control: number; price: number; blurb: string }

export const RUBBER_TYPE_LABEL: Record<RubberType, string> = { inverted: 'Inverted (normal)', shortPips: 'Short pimples', longPips: 'Long pimples', anti: 'Anti-spin' };

export const ATTR_KEYS = ['forehand', 'backhand', 'serve', 'receive', 'footwork', 'spin', 'power', 'control', 'stamina', 'mental'] as const;
export type AttrKey = typeof ATTR_KEYS[number];
export type Attributes = Record<AttrKey, number>;

export const ATTR_LABEL: Record<AttrKey, string> = {
  forehand: 'Forehand', backhand: 'Backhand', serve: 'Serve', receive: 'Receive / Read', footwork: 'Footwork',
  spin: 'Spin', power: 'Power', control: 'Control', stamina: 'Stamina', mental: 'Mental',
};

export interface Looks {
  skin: string; hair: string; hairStyle: 0 | 1 | 2 | 3; shirt: string; trim: string; shorts: string; height: number; // metres
}

export interface AthleteProfile {
  id: string;
  name: string;
  short: string;       // scoreboard name
  nation: string;      // 3-letter code
  hand: Hand;
  grip: Grip;
  style: StyleId;
  attrs: Attributes;
  fh: Rubber;
  bh: Rubber;
  blade: Blade;
  looks: Looks;
  rating: number;      // Elo-style rating
  age: number;
  bio?: string;
  perks?: string[];
}

export interface ServeChoice { spin: ServeSpin; length: ServeLength; target: { x: number; z: number }; style?: ServeStyle; /** scales the scatter (control assist) */ steady?: number }

export const SERVE_SPIN_LABEL: Record<ServeSpin, string> = {
  back: 'Backspin', top: 'Topspin', side: 'Sidespin', sideBack: 'Side-backspin', sideTop: 'Side-topspin', noSpin: 'No-spin (float)',
};
export const SERVE_STYLES: ServeStyle[] = ['pendulum', 'reverse', 'backhand', 'tomahawk'];
export const SERVE_STYLE_LABEL: Record<ServeStyle, string> = {
  pendulum: 'Forehand pendulum', reverse: 'Reverse pendulum', backhand: 'Backhand serve', tomahawk: 'Tomahawk',
};
/** Sign of the sidespin a technique produces (the pendulum family curves one way, the others the opposite way). */
export const SERVE_STYLE_SIDE: Record<ServeStyle, 1 | -1> = { pendulum: 1, reverse: -1, backhand: -1, tomahawk: -1 };
export const SERVE_LENGTH_LABEL: Record<ServeLength, string> = { short: 'Short', half: 'Half-long', long: 'Long' };

export const STROKE_LABEL: Record<StrokeType, string> = {
  loop: 'Loop', drive: 'Drive', smash: 'Smash', flick: 'Flick', push: 'Push', block: 'Block', chop: 'Chop', lob: 'Lob', serve: 'Serve',
};

export const STYLE_INFO: Record<StyleId, { name: string; desc: string; distance: number }> = {
  looper: { name: 'Two-winged Looper', desc: 'Heavy topspin from both wings, 1-2 m from the table. The modern standard.', distance: 1.1 },
  allround: { name: 'All-rounder', desc: 'Balanced attack and control; adapts to the opponent.', distance: 0.95 },
  hitter: { name: 'Close-table Hitter', desc: 'Takes the ball early and flat; speed and angles over spin.', distance: 0.55 },
  penhold: { name: 'Penhold Attacker', desc: 'Lethal forehand, short game wizardry, reverse backhand.', distance: 0.85 },
  chopper: { name: 'Modern Defender', desc: 'Chops from far back with long pips, waits for the chance to counter.', distance: 1.7 },
  blocker: { name: 'Pips Blocker', desc: 'Short-pips backhand blocks and spin confusion at the table.', distance: 0.5 },
};
