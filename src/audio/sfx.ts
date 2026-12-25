// Sound. The ball is real: recorded racket hits and bounces, layered by how hard the ball is struck, coloured by the
// rubber and placed in an arena. Menu clicks and the crowd are generated with WebAudio.

import { CLIPS, ClipSet, bytesOf } from './clips';
import type { RubberType } from '../engine/types';

/** Loudness of the audience: barely there, well below the ball. */
const CLAP_GAIN = 0.02;

/** Where a sound happens on court (world x / z, metres). */
export interface At { x: number; z: number }

/** How each rubber changes the racket sound: pitch, brightness (Hz of the low-pass), click level (dB above 5 kHz). */
const RUBBER_TONE: Record<RubberType, { rate: number; bright: number; click: number }> = {
  inverted: { rate: 1, bright: 16000, click: 0 },
  shortPips: { rate: 1.07, bright: 18000, click: 4 },     // thin and crisp
  longPips: { rate: 1.12, bright: 5500, click: -3 },      // hollow
  anti: { rate: 0.94, bright: 2800, click: -6 },          // dull thud
};

export class Sfx {
  ctx: AudioContext | null = null;
  master!: GainNode;
  volume = 0.8;
  private noiseBuf: AudioBuffer | null = null;
  private clips: Partial<Record<ClipSet, AudioBuffer[]>> = {};
  private last: Partial<Record<ClipSet, number>> = {};
  private court!: GainNode;   // everything the ball does

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.buildCourt();
  }

  /** Dry court microphones plus the quiet echo of a big hall. */
  private buildCourt() {
    const ctx = this.ctx!;
    this.court = ctx.createGain(); this.court.gain.value = 1.35;
    // a fast limiter: several loud hits at once never distort
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -5; lim.knee.value = 4; lim.ratio.value = 12; lim.attack.value = 0.0005; lim.release.value = 0.06;
    lim.connect(this.master); this.court.connect(lim);
    const n = Math.round(ctx.sampleRate * 1.3), ir = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c); let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / ctx.sampleRate;
        if (t < 0.018) continue;                                    // the walls are far away
        const damp = Math.exp(-t * 2.2) * 0.75 + 0.05;               // air and crowd swallow the highs first
        lp += (Math.random() * 2 - 1 - lp) * damp;
        d[i] = lp * Math.exp(-t * 5.2);
      }
      for (const [t, g] of [[0.021, 0.5], [0.034, 0.35], [0.047, 0.28]] as const) d[Math.round((t + c * 0.003) * ctx.sampleRate)] += g; // floor, barriers, stands
    }
    const hall = ctx.createConvolver(); hall.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.34;
    this.court.connect(hall); hall.connect(wet); wet.connect(lim);
    for (const k of Object.keys(CLIPS) as ClipSet[]) Promise.all(CLIPS[k].map(u => ctx.decodeAudioData(bytesOf(u)))).then(b => { this.clips[k] = b; }).catch(e => console.warn('sound clip failed to load', k, e));
  }

  /** Play one recorded hit; never the same take twice in a row, each a touch different in pitch and level. */
  private play(set: ClipSet, gain: number, at: At, o: { rate?: number; bright?: number; click?: number; delay?: number } = {}) {
    const ctx = this.ctx, takes = this.clips[set];
    if (!ctx || !takes || gain < 0.004) return;
    let i = Math.floor(Math.random() * takes.length);
    if (i === this.last[set]) i = (i + 1) % takes.length;
    this.last[set] = i;
    const t = ctx.currentTime + (o.delay ?? 0), s = ctx.createBufferSource(), g = ctx.createGain(), pan = ctx.createStereoPanner();
    s.buffer = takes[i]; s.playbackRate.value = (o.rate ?? 1) * (0.98 + Math.random() * 0.04);
    // the listener sits behind the near end: the far side is a little quieter
    g.gain.value = gain * (0.93 + Math.random() * 0.14) * Math.min(1.1, Math.max(0.55, 0.86 + at.z * 0.1));
    pan.pan.value = Math.max(-0.6, Math.min(0.6, at.x * 0.32));
    let node: AudioNode = s;
    if (o.click) { const f = ctx.createBiquadFilter(); f.type = 'highshelf'; f.frequency.value = 5000; f.gain.value = o.click; node.connect(f); node = f; }
    if (o.bright && o.bright < 16000) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.bright; f.Q.value = 0.4; node.connect(f); node = f; }
    node.connect(g); g.connect(pan); pan.connect(this.court);
    s.start(t); s.onended = () => pan.disconnect();
  }

  setVolume(v: number) { this.volume = v; if (this.ctx) this.master.gain.value = v; }

  private tone(freq: number, dur: number, gain: number, type: OscillatorType = 'sine', when = 0, sweep = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (sweep) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * sweep), t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }

  private noise(dur: number, gain: number, freq: number, q = 1, type: BiquadFilterType = 'bandpass', when = 0, attack = 0.002) {
    if (!this.ctx || !this.noiseBuf) return;
    const t = this.ctx.currentTime + when;
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  /**
   * Racket contact. Soft touches use the woody "tock" recordings, hard ones the sharp crack; in between they blend.
   * A brushed topspin is quieter and darker than a flat hit of the same power, as in a real match.
   */
  hit(power: number, spinny: boolean, at: At = { x: 0, z: 1.5 }, rubber: RubberType = 'inverted', bladeSpeed = 1, level = 1) {
    this.ensure();
    const p = Math.max(0, Math.min(1, power)), k = RUBBER_TONE[rubber], hard = Math.min(1, Math.max(0, (p - 0.15) / 0.55));
    const loud = level * (0.3 + 0.62 * Math.pow(p, 1.2)) * (spinny ? 0.8 : 1);
    const rate = k.rate * (0.9 + 0.1 * bladeSpeed), click = k.click + (spinny ? -3 : 1) + 3 * p, bright = spinny ? Math.min(k.bright, 9000) : k.bright;
    this.play('soft', loud * Math.sqrt(1 - hard) * 0.85, at, { rate: rate * 1.02, bright, click });
    this.play('hard', loud * Math.sqrt(hard), at, { rate: rate * (1.14 + 0.1 * p), bright, click }); // pro blades speak higher than the recorded one
  }
  /** Ball on table: the knock of the table top and the click of the ball. */
  bounce(speed: number, at: At = { x: 0, z: 0 }, level = 1) {
    this.ensure();
    const k = Math.min(1, speed / 13);
    this.play('table', level * (0.16 + 0.5 * Math.pow(k, 1.1)), at, { rate: 1.04 + 0.06 * k, click: 2 + 2 * k });
  }
  /** The ball in the net: a muffled, dead touch and a rustle of the mesh. */
  net(at: At = { x: 0, z: 0 }, cord = false) {
    this.ensure();
    this.play(cord ? 'soft' : 'table', cord ? 0.22 : 0.16, at, { rate: cord ? 1.25 : 0.7, bright: cord ? 5000 : 900 });
    this.noise(0.09, 0.05, 1700, 0.8, 'bandpass', 0.004, 0.012);
  }
  floor(speed: number, at: At = { x: 0, z: 0 }, level = 1) { this.ensure(); const k = Math.min(1, speed / 9); this.play('floor', level * (0.05 + 0.26 * k), at, { rate: 0.94, bright: 7500 }); }
  whoosh() { this.ensure(); this.noise(0.14, 0.05, 900, 0.7, 'bandpass', 0, 0.06); }
  private claps: AudioBuffer | null = null;
  /** Forty people clapping, each at an own pace and with own hands, heard from the court. Built once. */
  private buildClaps(): AudioBuffer {
    const ctx = this.ctx!, sr = ctx.sampleRate, n = Math.round(sr * 4.2), buf = ctx.createBuffer(2, n, sr), L = buf.getChannelData(0), R = buf.getChannelData(1);
    for (let p = 0; p < 40; p++) {
      const every = 0.2 + Math.random() * 0.12, f = 750 + Math.random() * 1100, near = 0.25 + Math.random() * 0.75, pan = Math.random(), stop = 2.2 + Math.random() * 1.9;
      for (let t = 0.05 + Math.random() * 0.5; t < stop; t += every * (0.94 + Math.random() * 0.12)) {
        const i0 = Math.round(t * sr), len = Math.round(sr * 0.045), amp = near * (0.7 + Math.random() * 0.5) * Math.min(1, (stop - t) / 0.7), w = 2 * Math.PI * f * (0.95 + Math.random() * 0.1) / sr;
        let a1 = 0, a2 = 0; const r = 0.955, c1 = 2 * r * Math.cos(w), c2 = -r * r; // cupped palms: noise through a short resonance
        for (let i = 0; i < len && i0 + i < n; i++) {
          const x = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.006)), y = x + c1 * a1 + c2 * a2; a2 = a1; a1 = y;
          L[i0 + i] += y * amp * (1 - pan * 0.7); R[i0 + i] += y * amp * (0.3 + pan * 0.7);
        }
      }
    }
    let e = 0; for (let i = 0; i < n; i++) e += L[i] * L[i] + R[i] * R[i];
    const g = 0.1 / Math.sqrt(e / (2 * n)); for (let i = 0; i < n; i++) { L[i] *= g; R[i] *= g; }
    return buf;
  }
  /** The audience claps, softly and far behind the ball. level 0..1 */
  applause(level: number) {
    this.ensure();
    const ctx = this.ctx!, s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(), t = ctx.currentTime, len = 1.6 + 2.4 * level;
    s.buffer = (this.claps ??= this.buildClaps()); s.playbackRate.value = 0.96 + Math.random() * 0.08;
    f.type = 'lowpass'; f.frequency.value = 3200;
    const top = CLAP_GAIN * (0.45 + 0.55 * level);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(top, t + 0.35); g.gain.setValueAtTime(top, t + len * 0.55); g.gain.linearRampToValueAtTime(0, t + len);
    s.connect(f); f.connect(g); g.connect(this.court); s.start(t, Math.random() * 0.15); s.stop(t + len + 0.05);
  }
  ui(kind: 'move' | 'select' | 'back' | 'error' | 'level' = 'move') {
    this.ensure();
    if (kind === 'move') this.tone(880, 0.04, 0.05, 'square');
    if (kind === 'select') { this.tone(660, 0.06, 0.07, 'square'); this.tone(990, 0.08, 0.06, 'square', 0.05); }
    if (kind === 'back') this.tone(440, 0.07, 0.06, 'square', 0, 0.7);
    if (kind === 'error') this.tone(160, 0.18, 0.1, 'sawtooth');
    if (kind === 'level') [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.16, 0.08, 'triangle', i * 0.09));
  }

}

export const sfx = new Sfx();
