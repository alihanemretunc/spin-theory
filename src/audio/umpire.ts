// The umpire's voice: recorded American English lines (tools/voice/record.mjs), the same for every player on every
// computer. The server's score is called first, as the Laws of Table Tennis ask.

export type Line = 'let' | 'fault' | 'game' | 'match' | 'ends' | 'timeout' | 'time' | `${number}-${number}`;
/** Scores that exist as recordings: everything up to 11 and every deuce up to 22. */
export const hasScore = (a: number, b: number) => (a <= 11 && b <= 11 && a + b < 22) || (Math.min(a, b) >= 10 && Math.abs(a - b) <= 2 && Math.max(a, b) <= 22);

export class Umpire {
  on = true;
  volume = 1;
  /** lines spoken so far (tests) */
  readonly spoken: Line[] = [];
  private cache = new Map<Line, HTMLAudioElement>();
  private queue: Line[] = [];
  private now: HTMLAudioElement | null = null;
  private timer = 0;
  private waiting: Line[] | null = null;

  private get(id: Line): HTMLAudioElement | null {
    if (typeof Audio === 'undefined') return null;
    let a = this.cache.get(id);
    if (!a) { a = new Audio(`./voice/${id}.mp3`); a.preload = 'auto'; this.cache.set(id, a); }
    return a;
  }
  /** Fetch the lines that may come next, so they start without delay. */
  prepare(...ids: Line[]) { if (this.on) for (const i of ids) this.get(i); }

  /** Say these lines one after another. A newer call always replaces an older one: the latest score wins. */
  say(lines: Line[], delay = 0) {
    window.clearTimeout(this.timer);
    if (!this.on) return;
    this.prepare(...lines);
    const mine = this.waiting = [...lines];
    this.timer = window.setTimeout(() => { this.waiting = null; this.stop(); this.queue = mine; this.next(); }, delay * 1000);
  }
  /** Add a line after whatever is being said or about to be said. */
  also(id: Line) { if (!this.on) return; this.prepare(id); if (this.waiting) this.waiting.push(id); else if (this.now) this.queue.push(id); else this.say([id]); }
  /** Score call after a point; also gets the two possible next scores ready. */
  score(server: number, receiver: number, delay = 0, before: Line[] = []) {
    const s: Line = `${server}-${receiver}`;
    this.say(hasScore(server, receiver) ? [...before, s] : before, delay);
    for (const [a, b] of [[server + 1, receiver], [server, receiver + 1]]) { if (hasScore(a, b)) this.prepare(`${a}-${b}`, `${b}-${a}`); }
  }
  private next() {
    const id = this.queue.shift(), a = id && this.get(id);
    if (!id || !a) { this.now = null; return; }
    this.now = a; a.currentTime = 0; a.volume = Math.max(0, Math.min(1, this.volume));
    a.onended = () => this.next();
    this.spoken.push(id);
    a.play().catch(() => window.setTimeout(() => { if (this.now === a) a.play().catch(e => console.warn('umpire voice could not play', id, e)); }, 250));
  }
  stop() { this.queue = []; if (this.now) { this.now.onended = null; this.now.pause(); this.now = null; } }
  /** Leaving the match: silence, also for a call that is still waiting. */
  quiet() { window.clearTimeout(this.timer); this.waiting = null; this.stop(); }
}
export const umpire = new Umpire();
