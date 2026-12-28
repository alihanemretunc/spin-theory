// The rules of Rally Beat, without graphics or sound: which key, when, and what happens then.

import { Hit, Level } from './level';

export type Key = 'left' | 'right' | 'down' | 'up' | 'hop';
export interface Mode { id: string; label: string; speed: number; hearts: number; /** s in the song's own time either side */ window: number; great: number; perfect: number; soft: boolean; power: boolean; hop: boolean; strict: boolean; text: string }
export const MODES: Mode[] = [
  { id: 'easy', label: 'Easy', speed: 0.78, hearts: 6, window: 0.2, great: 0.12, perfect: 0.065, soft: false, power: false, hop: false, strict: false, text: 'Two keys, slower. The side is a hint, only the timing counts.' },
  { id: 'normal', label: 'Normal', speed: 1, hearts: 5, window: 0.16, great: 0.095, perfect: 0.052, soft: true, power: false, hop: false, strict: true, text: 'The real tempo. Three keys: left, right and the soft touch.' },
  { id: 'hard', label: 'Hard', speed: 1.18, hearts: 4, window: 0.15, great: 0.085, perfect: 0.047, soft: true, power: true, hop: true, strict: true, text: 'Faster. Power shots, and a split step with Space when the opponent hits.' },
  { id: 'pro', label: 'Pro', speed: 1.36, hearts: 3, window: 0.14, great: 0.08, perfect: 0.045, soft: true, power: true, hop: true, strict: true, text: 'Faster than the real players. Three hearts.' },
];
/** beats of the opening, and of the count before every restart */
export const INTRO = 8, COUNT = 4;
export const POWER_SPEED = 14.2;

export interface Note { t: number; key: Key; hit: number; state: 0 | 1 | 2; /** what the player did */ err: number; /** how far this ball let the world grow, 0..1; stays when the rally is played again */ grew: number }
export type Grade = 'perfect' | 'great' | 'ok' | 'miss' | 'wrong';
export type RuleEvent = { type: 'note'; note: Note; grade: Grade; combo: number } | { type: 'break'; hit: number; hearts: number } | { type: 'rewind'; to: number } | { type: 'over' } | { type: 'clear' } | { type: 'phrase'; n: number } | { type: 'rush' };

/** which side: where you meet the ball */
export function keyOf(h: Hit, m: Mode): Key { if (m.soft && h.touch) return 'down'; if (m.power && h.speed > POWER_SPEED) return 'up'; return h.p.x < 0 ? 'left' : 'right'; }
export function notesFor(L: Level, m: Mode): Note[] {
  const out: Note[] = [], H = L.hits;
  for (const h of H) {
    if (h.who === 0) out.push({ t: h.t, key: keyOf(h, m), hit: h.i, state: 0, err: 0, grew: 0 });
    else if (m.hop && h.i > 0 && H[h.i + 1] && h.beat % 1 === 0) out.push({ t: h.t, key: 'hop', hit: h.i, state: 0, err: 0, grew: 0 });
  }
  return out;
}
export const PER_NOTE = { perfect: 300, great: 200, ok: 100, miss: 0, wrong: 0 } as const;

export class Run {
  notes: Note[]; hearts: number; combo = 0; best = 0; score = 0; count: Record<Grade, number> = { perfect: 0, great: 0, ok: 0, miss: 0, wrong: 0 }; tries = 1;
  /** song time; before 0 = count-in */
  t: number; /** until then the opponent holds the ball: the count before every start */ serveT = 0; /** hit that opens the rally (always the opponent's) */ first = 0;
  state: 'play' | 'broken' | 'over' | 'clear' = 'play'; phrase = 0; breakHit = -1; private breakT = 0; private next = 0;
  // ---- patience: the world grows with every ball that is met in its time. Grabbing at it too early makes it wither a
  // little; a miss takes nothing away - you fall, you get up, what has grown stays.
  rushed = 0; private wilt = 0; private lastRush: Note | null = null;
  get growth(): number { let g = 0, n = 0; for (const q of this.notes) if (q.key !== 'hop') { n++; g += q.grew; } return n ? Math.max(0, Math.min(1, g / n - this.wilt)) : 0; }
  private rush(n: Note) { if (this.lastRush === n) return; this.lastRush = n; this.rushed++; this.wilt = Math.min(0.3, this.wilt + 0.035); this.emit({ type: 'rush' }); }
  constructor(public L: Level, public mode: Mode, private emit: (e: RuleEvent) => void = () => {}, start = 0) {
    this.notes = notesFor(L, mode); this.hearts = mode.hearts; this.t = -INTRO * L.spb; if (start) this.jump(start);
  }
  /** the opponent's hit a phrase starts with: every start is a ball served to you, never one already on its way */
  opening(phrase: number): number { const h = this.L.raw.phrases[phrase].hit; return this.L.hits[h].who === 1 ? h : Math.max(0, h - 1); }
  /** practice on from the rally where the hearts ran out */
  refill() { this.hearts = this.mode.hearts; this.tries++; this.assisted = true; this.state = 'play'; this.jump(this.phrase); this.emit({ type: 'rewind', to: this.t }); }
  /** after a break in play: this rally from its serve, nothing lost */
  again() { this.tries++; this.jump(this.phrase); this.emit({ type: 'rewind', to: this.t }); }
  assisted = false;
  private jump(phrase: number) {
    this.first = this.opening(phrase); const from = this.L.hits[this.first].t; this.serveT = from; this.t = from - COUNT * this.L.spb; this.phrase = phrase;
    // everything before the serve is done; the rest is open again
    for (const n of this.notes) if (n.t > from + 1e-6) { n.state = 0; n.err = 0; } else n.state = 1; this.next = this.notes.findIndex(n => n.state === 0); if (this.next < 0) this.next = this.notes.length;
  }
  get duration() { return this.L.end; }
  get accuracy() { const n = this.count.perfect + this.count.great + this.count.ok + this.count.miss + this.count.wrong; return n ? (this.count.perfect + this.count.great * 0.8 + this.count.ok * 0.5) / n : 1; }
  get rank() { const a = this.accuracy; if (this.assisted) return a > 0.62 ? 'C' : 'D'; return this.count.miss + this.count.wrong === 0 && a > 0.9 ? 'S' : a > 0.9 ? 'A' : a > 0.78 ? 'B' : a > 0.62 ? 'C' : 'D'; }
  /** the notes that are still coming, soonest first */
  *upcoming(max: number): Generator<Note> { for (let i = this.next, k = 0; i < this.notes.length && k < max; i++) if (this.notes[i].state === 0) { k++; yield this.notes[i]; } }

  /** dt in song time */
  step(dt: number) {
    if (this.state === 'over') return; this.t += dt;
    if (this.state === 'broken') { if (this.t - this.breakT > 1.8 * this.L.spb) { if (this.hearts <= 0) { this.state = 'over'; this.emit({ type: 'over' }); } else { this.tries++; this.state = 'play'; this.jump(this.phrase); this.emit({ type: 'rewind', to: this.t }); } } return; }
    if (this.state === 'clear') return;
    const p = this.L.raw.phrases; while (this.phrase + 1 < p.length && this.t >= this.L.hits[p[this.phrase + 1].hit].t) { this.phrase++; this.emit({ type: 'phrase', n: this.phrase }); }
    while (this.next < this.notes.length) { const n = this.notes[this.next]; if (n.state !== 0) { this.next++; continue; } if (this.t <= n.t + this.mode.window) break; this.fail(n, 'miss'); this.next++; if ((this.state as string) !== 'play') return; }
    if (this.t >= this.L.end - 0.02) { this.state = 'clear'; this.emit({ type: 'clear' }); }
  }
  private fail(n: Note, g: 'miss' | 'wrong') {
    n.state = 2; this.count[g]++; this.combo = 0; this.emit({ type: 'note', note: n, grade: g, combo: 0 }); if (n.key === 'hop') return; // a missed split step only costs the combo
    this.hearts--; this.state = 'broken'; this.breakHit = n.hit; this.breakT = this.t; this.emit({ type: 'break', hit: n.hit, hearts: this.hearts });
  }
  /** a key press; `any` = mouse or touch, where only the side is known. `late` = how long ago it really happened (song time) */
  press(key: Key, any = false, late = 0): Grade | null {
    if (this.state !== 'play' || this.t < this.serveT) return null; const t = this.t - late, m = this.mode; let best: Note | null = null, d = 1e9;
    for (let i = this.next; i < this.notes.length; i++) { const n = this.notes[i]; if (n.t > t + m.window) break; if (n.state !== 0 || (n.key === 'hop') !== (key === 'hop')) continue; const e = Math.abs(n.t - t); if (e <= m.window && e < d) { d = e; best = n; } }
    if (!best) { const n = this.upcoming(1).next().value as Note | undefined; if (n && key !== 'hop' && n.key !== 'hop' && n.t - t < 1.6 * this.L.spb && n.t > this.serveT) this.rush(n); return null; } const h = this.L.hits[best.hit], side = h.p.x < 0 ? 'left' : 'right', right = key === best.key || (any && key === side);
    if (!right && m.strict) { this.fail(best, 'wrong'); return 'wrong'; }
    best.state = 1; best.err = t - best.t; const g: Grade = !right ? 'ok' : d <= m.perfect ? 'perfect' : d <= m.great ? 'great' : 'ok'; this.count[g]++; this.combo++; this.best = Math.max(this.best, this.combo);
    if (best.key !== 'hop') { const early = best.err < -m.great; if (early) this.rush(best); best.grew = Math.max(best.grew, early ? 0.3 : g === 'perfect' ? 1 : g === 'great' ? 0.95 : 0.7); if (!early) this.wilt = Math.max(0, this.wilt - 0.012); }
    this.score += Math.round(PER_NOTE[g] * (1 + Math.min(this.combo, 50) / 50) * (0.6 + 0.4 * m.speed)); this.emit({ type: 'note', note: best, grade: g, combo: this.combo }); return g;
  }
}
