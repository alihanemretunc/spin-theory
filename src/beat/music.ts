// The song of a level, made while you play. Drums, bass and chords run on their own; the melody is yours: every ball you
// hit plays the next note, and where the ball flies decides how high it is. No hit, no melody.

export interface Song { key: number; /** chords as scale degrees, one per bar */ chords: number[]; minor: boolean; feel: 'drive' | 'break' | 'gallop'; lead: 'pluck' | 'bell' | 'saw'; seed: number }
const PROG = [[0, 4, 5, 3], [3, 4, 5, 0], [5, 3, 0, 4], [0, 5, 3, 4], [3, 0, 4, 5]], KEYS = [50, 53, 48, 52, 55, 57, 51, 49], FEEL = ['break', 'drive', 'gallop'] as const, LEAD = ['bell', 'pluck', 'saw'] as const;
/** every level has a song of its own; the quicker the level, the more it drives */
export const songOf = (i: number): Song => ({ key: KEYS[(i * 3) % 8], chords: PROG[(i * 2 + (i >> 2)) % 5], minor: false, feel: FEEL[i < 4 ? i % 2 : (i + (i >> 2)) % 3], lead: LEAD[(i + (i >> 2)) % 3], seed: i * 3 + 3 });
const MAJ = [0, 2, 4, 5, 7, 9, 11], PENTA = [0, 2, 4, 7, 9];
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** how full the arrangement is at a beat: grows, breathes, ends big */
export function section(beat: number, total: number): { kick: boolean; clap: boolean; hats: number; bass: boolean; pad: number; arp: boolean; big: boolean } {
  if (beat < 0) return { kick: false, clap: false, hats: beat >= -4 ? 1 : 0, bass: false, pad: 0.8, arp: beat >= -4, big: false };
  if (beat >= total - 24) return { kick: true, clap: true, hats: 2, bass: true, pad: 1, arp: true, big: true };
  const c = beat % 64; return c < 16 ? { kick: true, clap: beat > 8, hats: 1, bass: true, pad: 0.5, arp: beat >= 64, big: false } : c < 32 ? { kick: true, clap: true, hats: 1, bass: true, pad: 0.7, arp: true, big: false }
    : c < 48 ? { kick: true, clap: true, hats: 2, bass: true, pad: 1, arp: true, big: true } : c < 56 ? { kick: false, clap: true, hats: 1, bass: true, pad: 1, arp: true, big: false } : { kick: true, clap: true, hats: 2, bass: true, pad: 0.8, arp: true, big: false };
}

export class Music {
  private out: GainNode; private low2: GainNode; private low: BiquadFilterNode; private duck: GainNode; private fx: GainNode; private noise: AudioBuffer; private step = -1e9; private last = -1; private playing = false; private spb = 0.5; private total = 100; private alive: AudioScheduledSourceNode[] = [];
  constructor(public ctx: BaseAudioContext, dest: AudioNode, public song: Song, volume: number, /** no instruments: hands, wood and breath only */ private bare = false) {
    this.out = ctx.createGain(); this.out.gain.value = volume; this.low = ctx.createBiquadFilter(); this.low.type = 'lowpass'; this.low.frequency.value = 19000; this.low.Q.value = 0.6;
    const c = ctx.createDynamicsCompressor(); c.threshold.value = -14; c.ratio.value = 4; c.attack.value = 0.004; c.release.value = 0.14; this.low2 = ctx.createGain(); this.low.connect(c); c.connect(this.low2); this.low2.connect(this.out); this.out.connect(dest);
    this.duck = ctx.createGain(); this.duck.connect(this.low); this.fx = ctx.createGain(); this.fx.gain.value = 0.32; // echo on the half beat gives space
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = this.noise.getChannelData(0); let s = 1234567; for (let i = 0; i < d.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; d[i] = s / 0x3fffffff - 1; }
  }
  setVolume(v: number) { this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  /** (re)start the pattern; `beatLen` = seconds per beat as heard */
  start(beatLen: number, total: number) {
    if (!this.playing) { const d1 = this.ctx.createDelay(2), d2 = this.ctx.createDelay(2), f = this.ctx.createGain(), p1 = this.ctx.createStereoPanner(), p2 = this.ctx.createStereoPanner(), hp = this.ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 1700; hp.Q.value = 0.4; d1.delayTime.value = beatLen * 0.75; d2.delayTime.value = beatLen * 0.5; f.gain.value = 0.36; p1.pan.value = -0.6; p2.pan.value = 0.6; this.fx.connect(hp); hp.connect(d1); d1.connect(p1); p1.connect(this.low); d1.connect(d2); d2.connect(p2); p2.connect(this.low); d2.connect(f); f.connect(d1); }
    this.spb = beatLen; this.total = total; this.playing = true; this.step = -1e9;
  }
  /** schedule everything up to `ahead` seconds from now. beat = position now; at(b) = clock time of a beat */
  run(beat: number, at: (b: number) => number, ahead = 0.14) {
    if (!this.playing) return; const from = Math.ceil(beat * 4 - 1e-6), to = Math.floor((beat + ahead / this.spb) * 4); if (this.step < from - 1 || this.step > to + 8) this.step = from - 1;
    while (this.step < to) { this.step++; const t = Math.max(this.ctx.currentTime, at(this.step / 4)); this.tick(this.step, t); }
  }
  private osc(type: OscillatorType, f: number, t: number, dur: number, g: number, to: AudioNode, a = 0.004, det = 0) {
    const o = this.ctx.createOscillator(), e = this.ctx.createGain(); o.type = type; o.frequency.value = f; o.detune.value = det; e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.setTargetAtTime(0.0001, t + a, Math.max(0.01, dur / 3.2)); o.connect(e); e.connect(to); o.start(t); o.stop(t + dur * 1.7 + a); this.keep(o); return o;
  }
  private hiss(t: number, dur: number, g: number, f: number, type: BiquadFilterType, to: AudioNode = this.low, q = 0.8) { const s = this.ctx.createBufferSource(), b = this.ctx.createBiquadFilter(), e = this.ctx.createGain(); s.buffer = this.noise; b.type = type; b.frequency.value = f; b.Q.value = q; e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(b); b.connect(e); e.connect(to); s.start(t, Math.abs(this.step * 0.137) % 0.8 + 0.01, dur + 0.02); this.keep(s); return e; }
  private keep(o: AudioScheduledSourceNode) { this.alive.push(o); if (this.alive.length > 400) this.alive.splice(0, 200); }
  private chord(bar: number): number { const c = this.song.chords; return c[((bar % c.length) + c.length) % c.length]; }
  private note(deg: number, oct = 0): number { const n = MAJ.length; return this.song.key + MAJ[((deg % n) + n) % n] + 12 * (Math.floor(deg / n) + oct); }

  private tick(step: number, t: number) {
    if (this.bare) { this.hands(step, t); return; }
    const beat = step / 4, q = ((step % 4) + 4) % 4, bar = Math.floor(beat / 4), inBar = ((step % 16) + 16) % 16, s = section(beat, this.total), root = this.chord(bar), B = this.spb, feel = this.song.feel; if (beat >= this.total) return;
    // ---- drums
    const kick = s.kick && (feel === 'break' ? inBar === 0 || inBar === 7 || inBar === 10 || (s.big && inBar === 4) : feel === 'gallop' ? q === 0 || (inBar === 14) : q === 0);
    if (kick) { const o = this.ctx.createOscillator(), e = this.ctx.createGain(); o.frequency.setValueAtTime(155, t); o.frequency.exponentialRampToValueAtTime(47, t + 0.075); e.gain.setValueAtTime(0.5, t); e.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.connect(e); e.connect(this.low); o.start(t); o.stop(t + 0.3); this.keep(o); this.hiss(t, 0.014, 0.32, 2600, 'highpass'); this.duck.gain.cancelScheduledValues(t); this.duck.gain.setValueAtTime(0.42, t); this.duck.gain.linearRampToValueAtTime(1, t + B * 0.55); }
    if (s.clap && (inBar === 4 || inBar === 12)) { this.hiss(t, 0.16, 0.6, 1900, 'bandpass'); this.hiss(t + 0.011, 0.12, 0.36, 2800, 'bandpass'); this.osc('triangle', 190, t, 0.07, 0.18, this.low, 0.001); }
    if (s.hats && (s.hats === 2 ? true : q === 2)) this.hiss(t, q === 2 ? 0.075 : 0.03, q === 2 ? 0.24 : 0.11, 7600, 'highpass');
    if (beat === 0 || (s.big && inBar === 0 && bar % 4 === 0)) this.hiss(t, 1.4, 0.2, 5200, 'highpass'); // crash
    if (beat < 0 && beat >= -4 && q === 0) this.osc('square', beat === -1 ? 1320 : 880, t, 0.06, 0.07, this.low, 0.001);
    if (beat === -8) { const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(5200, t + 8 * B); const n = this.ctx.createBufferSource(), e = this.ctx.createGain(); n.buffer = this.noise; n.loop = true; e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(0.13, t + 7.8 * B); e.gain.linearRampToValueAtTime(0, t + 8 * B); n.connect(f); f.connect(e); e.connect(this.low); n.start(t); n.stop(t + 8 * B); this.keep(n); }
    // ---- bass: round, on the off-beats of the kick
    if (s.bass) { const on = feel === 'drive' ? q === 2 || (s.big && q === 3) : feel === 'gallop' ? q !== 0 && q !== 1 : inBar === 0 || inBar === 3 || inBar === 6 || inBar === 10 || inBar === 13; if (on) { const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(1900, t); f.frequency.exponentialRampToValueAtTime(420, t + 0.18); f.Q.value = 2; f.connect(this.duck); const n = hz(this.note(root, -1) - (this.note(root, -1) > this.song.key - 5 ? 0 : 0)); this.osc('sawtooth', n, t, B * 0.4, 0.13, f); this.osc('sine', n, t, B * 0.4, 0.1, this.duck); } }
    // ---- chords: wide and warm; open filter in the big parts
    if (inBar === 0 && s.pad > 0) { const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = s.big ? 6800 : 2900; f.Q.value = 0.4; f.connect(this.duck); const len = B * 4; for (const [i, d] of [0, 2, 4, 7].entries()) for (const det of [-9, 8]) { const o = this.ctx.createOscillator(), e = this.ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = hz(this.note(root + d, i === 3 ? 0 : 1)); o.detune.value = det + i; const g = 0.052 * s.pad; e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(g, t + 0.06); e.gain.setValueAtTime(g, t + len * 0.92); e.gain.linearRampToValueAtTime(0.0001, t + len * 1.04); o.connect(e); e.connect(f); o.start(t); o.stop(t + len * 1.06); this.keep(o); } }
    if (s.big && (inBar === 6 || inBar === 12 || (feel !== 'break' && inBar === 3))) for (const d of [0, 2, 4]) this.osc('sawtooth', hz(this.note(root + d, 1)), t, B * 0.3, 0.085, this.duck, 0.003, 6); // stabs
    // ---- arpeggio
    if (s.arp && (feel === 'gallop' ? q !== 1 : step % 2 === 0)) { const P = [0, 2, 4, 7, 4, 2, 7, 4], n = this.note(root + P[(((step >> 1) % 8) + 8) % 8], 1), g = s.big ? 0.12 : 0.09; const o = this.osc('triangle', hz(n + 12), t, B * 0.3, g, this.duck); void o; this.osc('square', hz(n), t, B * 0.18, g * 0.3, this.fx); }
  }

  /** the same rhythm from palms, a wooden table and feet on the floor */
  private hands(step: number, t: number) {
    const beat = step / 4, q = ((step % 4) + 4) % 4, inBar = ((step % 16) + 16) % 16, s = section(beat, this.total); if (beat >= this.total) return; const L = this.low;
    if (beat < 0) { if (beat >= -4 && q === 0) this.knock(t, beat === -1 ? 900 : 620, 0.5); return; }
    if (s.kick && (inBar === 0 || inBar === 8 || (s.big && inBar === 10))) { this.hiss(t, 0.10, 0.9, 95, 'lowpass', L, 1.2); this.knock(t, 120, 0.7); }            // a foot on the floor
    if (s.clap && (inBar === 4 || inBar === 12)) for (const d of [0, 0.009, 0.017]) this.hiss(t + d, 0.055, 0.34, 1300 + d * 40000, 'bandpass', L, 1.1);              // hands
    if (s.hats && (s.hats === 2 ? q !== 0 : q === 2)) this.knock(t, 1500 + 260 * ((step * 7) % 3), q === 2 ? 0.16 : 0.08); if (s.big && inBar === 14) this.knock(t, 480, 0.3); // fingertips on wood
  }
  private knock(t: number, f: number, g: number) { const b = this.ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 9; b.connect(this.low); this.hiss(t, 0.035, g * 2.6, f, 'bandpass', b, 2); }

  /** Your hit: the melody. x = where the ball goes (-1..1), strong = attack; grade 0..1 */
  hit(beat: number, x: number, strong: boolean, grade: number, t = this.ctx.currentTime) {
    if (this.bare) { this.knock(t, 700 + 500 * (x + 1) * 0.5, strong ? 0.42 : 0.24); if (grade > 0.9) this.knock(t + this.spb / 2, 1900, 0.10); return; }
    const bar = Math.floor(beat / 4), root = this.chord(bar), k = this.song.key + 12; // a pentatonic note near where the ball goes, never the same twice, on strong beats a note of the chord
    // a tune you could hum: small steps up when the ball goes right, down when it goes left, always drawn back to the middle
    const mid = 75, from = this.last < 0 ? mid : this.last, wish = from + x * 5.5 + (mid - from) * 0.38, on = Math.abs(beat % 2) < 0.01, tones = on ? [0, 2, 4].map(d => (((this.note(root + d) - this.song.key) % 12) + 12) % 12) : PENTA;
    let n = mid, best = 1e9; for (let o = -1; o < 3; o++) for (const p of tones) { const c = k + p + 12 * o; if (c < 64 || c > 86) continue; const cost = Math.abs(c - wish) + (c === this.last ? 1.6 : 0) + Math.max(0, Math.abs(c - from) - 7) * 1.5; if (cost < best) { best = cost; n = c; } } this.last = n;
    const g = (strong ? 0.3 : 0.24) * (0.7 + 0.3 * grade), L = this.song.lead, d = this.spb * (strong ? 1.2 : 0.8), bus = this.ctx.createGain(); bus.gain.value = 1; bus.connect(this.low); bus.connect(this.fx);
    if (L === 'bell') { this.osc('sine', hz(n), t, d, g, bus, 0.002); this.osc('sine', hz(n) * 3.01, t, d * 0.4, g * 0.28, bus, 0.001); this.osc('sine', hz(n) * 5.4, t, d * 0.16, g * 0.1, bus, 0.001); }
    else if (L === 'saw') { const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(1300, t + d); f.connect(bus); for (const q of [-11, 0, 11]) this.osc('sawtooth', hz(n), t, d, g * 0.33, f, 0.004, q); this.osc('square', hz(n - 12), t, d * 0.8, g * 0.16, f); }
    else { const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(4600, t); f.frequency.exponentialRampToValueAtTime(700, t + d * 0.6); f.connect(bus); this.osc('square', hz(n), t, d * 0.7, g * 0.42, f, 0.002); this.osc('sawtooth', hz(n), t, d * 0.7, g * 0.42, f, 0.002, 7); }
    if (grade > 0.9) this.osc('sine', hz(n + 12), t + 0.01, d * 0.5, g * 0.25, this.fx, 0.003); // a perfect hit shines
  }
  /** the song makes room for the sound of the rubber */
  duckHit(k: number) { const t = this.ctx.currentTime, g = this.low2.gain; g.cancelScheduledValues(t); g.setTargetAtTime(1 - k, t, 0.004); g.setTargetAtTime(1, t + 0.07, 0.07); }
  hop(t = this.ctx.currentTime) { if (this.bare) { this.knock(t, 300, 0.3); return; } this.hiss(t, 0.05, 0.16, 5200, 'bandpass'); this.osc('sine', 330, t, 0.06, 0.1, this.low, 0.002); }
  /** the rally breaks: the song sinks under water, the melody is gone */
  sink() { const t = this.ctx.currentTime; this.low.frequency.cancelScheduledValues(t); this.low.frequency.setValueAtTime(this.low.frequency.value, t); this.low.frequency.exponentialRampToValueAtTime(260, t + 0.16); if (!this.bare) this.osc('sawtooth', 110, t, 0.35, 0.12, this.out, 0.003).frequency.exponentialRampToValueAtTime(42, t + 0.4); }
  rise() { const t = this.ctx.currentTime; this.low.frequency.cancelScheduledValues(t); this.low.frequency.setValueAtTime(Math.max(200, this.low.frequency.value), t); this.low.frequency.exponentialRampToValueAtTime(19000, t + 0.5); this.last = -1; }
  /** the last ball: the chord resolves and rings out */
  finale() { const t = this.ctx.currentTime; this.playing = false; if (this.bare) { [0, 0.18, 0.36, 0.72].forEach((d, i) => { this.knock(t + d, i === 3 ? 140 : 700 + 200 * i, 0.6); this.hiss(t + d, 0.06, 0.4, 1500, 'bandpass'); }); return; } for (const [i, d] of [0, 2, 4, 7, 9, 11].entries()) for (const q of [-8, 8]) this.osc('sawtooth', hz(this.note(d, i > 3 ? 1 : 0)), t, 2.6, 0.045, this.low, 0.01, q); this.osc('sine', hz(this.note(0, -1)), t, 2.4, 0.3, this.low); this.hiss(t, 2.2, 0.26, 4600, 'highpass'); [0, 2, 4, 7].forEach((d, i) => this.osc('sine', hz(this.note(d, 2)), t + i * 0.07, 1.2, 0.08, this.fx, 0.002)); }
  stop() { this.playing = false; const t = this.ctx.currentTime; this.out.gain.setTargetAtTime(0, t, 0.08); for (const o of this.alive) try { o.stop(t + 0.5); } catch { /* already over */ } setTimeout(() => this.out.disconnect(), 700); }
}
