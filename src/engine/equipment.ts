import { Blade, Rubber, RubberType } from './types';

// Fictional equipment, modelled on the real families of rubbers and blades.
export const RUBBERS: Rubber[] = [
  { id: 'r-club', name: 'Clubline Inverted', type: 'inverted', speed: 0.86, spin: 0.82, control: 1.15, sens: 0.95, carry: 0.2, price: 0,
    blurb: 'Soft, forgiving sponge. Great for learning strokes; lacks pace at high level.' },
  { id: 'r-tension', name: 'Vortex 48 Tensor', type: 'inverted', speed: 1.0, spin: 0.98, control: 1.0, sens: 1.0, carry: 0.22, price: 120,
    blurb: 'Factory-tuned high-tension rubber. Fast, spinny, and sensitive to incoming spin.' },
  { id: 'r-tacky', name: 'Dragonhide Tacky', type: 'inverted', speed: 0.94, spin: 1.12, control: 0.98, sens: 1.08, carry: 0.26, price: 180,
    blurb: 'Hard, sticky topsheet. Enormous spin and short-game control, needs a full swing for pace.' },
  { id: 'r-hyper', name: 'Hyperion 52', type: 'inverted', speed: 1.12, spin: 1.04, control: 0.88, sens: 1.04, carry: 0.22, price: 260,
    blurb: 'Hard-sponge pro rubber. Rewards power, punishes sloppy contact.' },
  { id: 'r-short', name: 'Stinger Short Pips', type: 'shortPips', speed: 1.02, spin: 0.55, control: 1.02, sens: 0.55, carry: 0.08, price: 110,
    blurb: 'Pimples-out. Flat, fast hitting that ignores much of the incoming spin; returns a "dead" ball.' },
  { id: 'r-long', name: 'Phantom Long Pips', type: 'longPips', speed: 0.72, spin: 0.18, control: 1.08, sens: 0.26, carry: -0.72, price: 140,
    blurb: 'Long, flexible pimples. Reverses spin: your opponent\'s topspin comes back as backspin.' },
  { id: 'r-anti', name: 'Nullify Anti', type: 'anti', speed: 0.62, spin: 0.1, control: 1.12, sens: 0.2, carry: -0.35, price: 90,
    blurb: 'Frictionless topsheet. Kills incoming spin and pace — and your own attack.' },
];

export const BLADES: Blade[] = [
  { id: 'b-allwood', name: 'Birch ALL+', speed: 0.9, control: 1.15, price: 0, blurb: 'Five-ply all-wood. Long dwell time and feel.' },
  { id: 'b-offminus', name: 'Ash OFF-', speed: 1.0, control: 1.04, price: 140, blurb: 'Seven-ply. The looper\'s workhorse.' },
  { id: 'b-carbon', name: 'Arylate Carbon OFF', speed: 1.08, control: 0.95, price: 240, blurb: 'Fibre layers widen the sweet spot and add pace.' },
  { id: 'b-zlc', name: 'Zylon Carbon OFF+', speed: 1.15, control: 0.88, price: 380, blurb: 'Pro-level speed; very direct, demanding feel.' },
  { id: 'b-def', name: 'Defensive Limba DEF', speed: 0.78, control: 1.22, price: 120, blurb: 'Large head, slow and soft: built for chopping.' },
];

export const rubber = (id: string): Rubber => RUBBERS.find(r => r.id === id) ?? RUBBERS[0];
export const blade = (id: string): Blade => BLADES.find(b => b.id === id) ?? BLADES[0];

/** What to expect from a rubber on the other side of the net. */
export const RUBBER_ADVICE: Record<RubberType, string> = {
  inverted: 'Normal rubber: the spin you see in the stroke is the spin you get. Close the racket against topspin, lift backspin.',
  shortPips: 'Flat, fast balls with little spin that sink early. Your topspin dips less on return, so lift a little more and expect pace.',
  longPips: 'Sends your own spin back reversed: your topspin returns as backspin, your backspin as light topspin. Vary, or play a no-spin ball.',
  anti: 'Kills spin and pace: the ball comes back slow, short and nearly dead. Be patient, lift it and pick the moment to attack.',
};
