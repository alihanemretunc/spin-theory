// Synthesised sound: no audio files, everything generated with WebAudio.

export class Sfx {
  ctx: AudioContext | null = null;
  master!: GainNode;
  private music: { stop: () => void } | null = null;
  volume = 0.8;
  musicVolume = 0.35;
  voice = true;
  private noiseBuf: AudioBuffer | null = null;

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

  /** racket contact: brighter and louder for power shots, "brushier" for spin strokes */
  hit(power: number, spinny: boolean, pan = 0) {
    this.ensure();
    const p = Math.max(0.15, power);
    this.tone(1250 + p * 900, 0.045, 0.22 + p * 0.25, 'triangle');
    this.noise(spinny ? 0.06 : 0.03, 0.25 + p * 0.3, spinny ? 3200 : 2200, 1.2);
    void pan;
  }
  bounce(speed: number) {
    this.ensure();
    const k = Math.min(1, speed / 12);
    this.tone(980 + k * 300, 0.035, 0.12 + k * 0.2, 'sine', 0, 0.8);
    this.noise(0.025, 0.12 + k * 0.15, 1800, 2);
  }
  net() { this.ensure(); this.noise(0.12, 0.25, 420, 1.5); this.tone(180, 0.1, 0.1, 'sine'); }
  floor(speed: number) { this.ensure(); const k = Math.min(1, speed / 8); this.tone(620, 0.05, 0.05 + k * 0.1, 'sine', 0, 0.7); }
  whoosh() { this.ensure(); this.noise(0.14, 0.05, 900, 0.7, 'bandpass', 0, 0.06); }
  applause(level: number) {
    this.ensure();
    const n = Math.round(10 + level * 30);
    for (let i = 0; i < n; i++) this.noise(0.05 + Math.random() * 0.05, 0.02 + level * 0.05 * Math.random(), 1500 + Math.random() * 2500, 2, 'bandpass', Math.random() * (0.6 + level * 1.4));
    if (level > 0.6) this.noise(1.6, 0.06 * level, 700, 0.6, 'bandpass', 0, 0.15);
  }
  ui(kind: 'move' | 'select' | 'back' | 'error' | 'level' = 'move') {
    this.ensure();
    if (kind === 'move') this.tone(880, 0.04, 0.05, 'square');
    if (kind === 'select') { this.tone(660, 0.06, 0.07, 'square'); this.tone(990, 0.08, 0.06, 'square', 0.05); }
    if (kind === 'back') this.tone(440, 0.07, 0.06, 'square', 0, 0.7);
    if (kind === 'error') this.tone(160, 0.18, 0.1, 'sawtooth');
    if (kind === 'level') [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.16, 0.08, 'triangle', i * 0.09));
  }

  /** Umpire score call (speech synthesis, if available). */
  call(text: string) {
    if (!this.voice || typeof speechSynthesis === 'undefined') return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.05; u.pitch = 0.9; u.volume = Math.min(1, this.volume + 0.1);
      const v = speechSynthesis.getVoices().find(v => /en-GB|en_GB/.test(v.lang)) ?? speechSynthesis.getVoices().find(v => v.lang.startsWith('en'));
      if (v) u.voice = v;
      speechSynthesis.speak(u);
    } catch { /* ignore */ }
  }

  /** Slow ambient pad for menus. */
  startMusic() {
    this.ensure();
    if (this.music || !this.ctx || this.musicVolume <= 0) return;
    const ctx = this.ctx;
    const g = ctx.createGain(); g.gain.value = 0; g.connect(this.master);
    g.gain.linearRampToValueAtTime(0.06 * this.musicVolume / 0.35, ctx.currentTime + 3);
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 900; filter.connect(g);
    const chords = [[220, 277.2, 329.6], [196, 246.9, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]];
    const oscs: OscillatorNode[] = [];
    for (let v = 0; v < 3; v++) {
      const o = ctx.createOscillator(); o.type = v === 0 ? 'sawtooth' : 'triangle';
      const og = ctx.createGain(); og.gain.value = v === 0 ? 0.25 : 0.4;
      o.connect(og); og.connect(filter); o.start(); oscs.push(o);
    }
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 400;
    lfo.connect(lg); lg.connect(filter.frequency); lfo.start();
    let i = 0;
    const step = () => {
      const c = chords[i++ % chords.length];
      oscs.forEach((o, k) => o.frequency.setTargetAtTime(c[k] / (k === 0 ? 2 : 1), ctx.currentTime, 0.8));
    };
    step();
    const iv = window.setInterval(step, 6000);
    this.music = {
      stop: () => {
        window.clearInterval(iv);
        g.gain.cancelScheduledValues(ctx.currentTime);
        g.gain.setTargetAtTime(0, ctx.currentTime, 0.6);
        setTimeout(() => { oscs.forEach(o => o.stop()); lfo.stop(); g.disconnect(); }, 2500);
      },
    };
  }
  stopMusic() { this.music?.stop(); this.music = null; }
}

export const sfx = new Sfx();
