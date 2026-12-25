// Menu music: a soft, hopeful piece in D major (84 bpm, 16 bars), composed for the game. Rendered in the browser with
// an OfflineAudioContext (see record.md) and shipped as src/audio/menu.mp3. Felt piano, warm strings, round bass and a light pulse.

const BPM = 84, BEAT = 60 / BPM, BAR = 4 * BEAT, BARS = 16, TAIL = 4;
export const LOOP_SECONDS = BARS * BAR;
const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
// one chord per bar: bass note, then the voicing (midi)
const CHORDS: [number, number[]][] = [
  [38, [62, 66, 69, 76]], [45, [61, 64, 69, 76]], [47, [62, 66, 69, 74]], [43, [62, 67, 71, 74]],   // D(9)  A  Bm7  G
  [38, [62, 66, 69, 76]], [45, [61, 64, 69, 76]], [47, [62, 66, 69, 74]], [43, [62, 67, 71, 74]],
  [43, [62, 67, 71, 78]], [45, [64, 69, 73, 76]], [42, [61, 66, 69, 76]], [47, [62, 66, 71, 74]],   // G  A  F#m7  Bm
  [43, [62, 67, 71, 74]], [45, [61, 64, 69, 76]], [38, [62, 66, 69, 74]], [45, [61, 64, 69, 76]],   // G  A  D  A
];
// melody: [bar, beat, midi, length in beats]
const TUNE: [number, number, number, number][] = [
  [0, 0, 78, 1.5], [0, 1.5, 81, 0.5], [0, 2, 76, 2], [1, 0, 76, 1], [1, 1, 78, 1], [1, 2, 73, 2], [2, 0, 74, 1.5], [2, 1.5, 78, 0.5], [2, 2, 81, 2], [3, 0, 79, 1], [3, 1, 78, 1], [3, 2, 74, 2],
  [4, 0, 78, 1.5], [4, 1.5, 81, 0.5], [4, 2, 83, 2], [5, 0, 81, 1], [5, 1, 78, 1], [5, 2, 76, 2], [6, 0, 74, 1], [6, 1, 76, 1], [6, 2, 78, 2], [7, 0, 79, 2], [7, 2, 78, 1], [7, 3, 76, 1],
  [8, 0, 83, 2], [8, 2, 86, 2], [9, 0, 85, 1.5], [9, 1.5, 83, 0.5], [9, 2, 81, 2], [10, 0, 81, 1.5], [10, 1.5, 78, 0.5], [10, 2, 76, 2], [11, 0, 78, 3], [11, 3, 81, 1],
  [12, 0, 83, 1.5], [12, 1.5, 81, 0.5], [12, 2, 79, 2], [13, 0, 81, 1], [13, 1, 78, 1], [13, 2, 76, 2], [14, 0, 74, 3], [15, 2, 73, 1], [15, 3, 76, 1],
];

function build(ctx: OfflineAudioContext) {
  const out = ctx.createGain(); out.connect(ctx.destination);
  // a warm room
  const n = Math.round(ctx.sampleRate * 2.6), ir = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const t = i / ctx.sampleRate; lp += (Math.random() * 2 - 1 - lp) * (0.12 + 0.4 * Math.exp(-t * 3)); d[i] = lp * Math.exp(-t * 2.1) * Math.min(1, t * 60); } }
  const room = ctx.createConvolver(); room.buffer = ir; const send = ctx.createGain(); send.gain.value = 0.5; send.connect(room); room.connect(out);
  const bus = (g: number, wet: number, cut: number) => { const b = ctx.createGain(), f = ctx.createBiquadFilter(), w = ctx.createGain(); b.gain.value = g; f.type = 'lowpass'; f.frequency.value = cut; f.Q.value = 0.3; w.gain.value = wet; b.connect(f); f.connect(out); f.connect(w); w.connect(send); return b; };
  const piano = bus(0.55, 0.65, 5200), strings = bus(0.2, 0.9, 1500), bass = bus(0.3, 0.1, 500), pulse = bus(0.5, 0.25, 6500);

  /** felt piano: soft hammer, a few slightly stretched partials that fade at their own pace */
  const key = (t: number, midi: number, vel: number, len: number) => {
    const f = hz(midi), hold = Math.max(0.9, len * BEAT * 1.2);
    [[1, 1, 3.2], [2.002, 0.4, 1.9], [3.006, 0.2, 1.1], [4.012, 0.1, 0.7]].forEach(([k, a, d]) => {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f * k; const amp = vel * a * 0.3;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + 0.012); g.gain.exponentialRampToValueAtTime(amp * 0.35, t + 0.25 * d); g.gain.exponentialRampToValueAtTime(0.0001, t + hold + d * 0.5);
      o.connect(g); g.connect(piano); o.start(t); o.stop(t + hold + d * 0.5 + 0.05);
    });
  };
  const string = (t: number, midi: number, len: number, a: number) => {
    for (const det of [-6, 5]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = hz(midi); o.detune.value = det; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(a, t + 0.9); g.gain.setValueAtTime(a, t + len - 0.3); g.gain.linearRampToValueAtTime(0.0001, t + len + 0.8); o.connect(g); g.connect(strings); o.start(t); o.stop(t + len + 0.9); }
  };
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

  CHORDS.forEach(([low, v], b) => {
    const t = b * BAR, lift = b < 8 ? 0.75 : 1; // the second half opens up
    v.forEach((x, i) => string(t, x, BAR, 0.16 * lift));
    // flowing broken chords under the tune
    [0, 1, 2, 3, 2, 1, 2, 3].forEach((i, k) => key(t + k * BEAT / 2 + (k % 2) * 0.012, v[i] - 12, (k === 0 ? 0.62 : 0.4) * (0.85 + 0.15 * lift), 0.6));
    for (const [at, len, a] of [[0, 2.4, 1], [2.5, 1.3, 0.7]]) { const o = ctx.createOscillator(), g = ctx.createGain(), s = t + at * BEAT; o.type = 'sine'; o.frequency.value = hz(low); g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(a * 0.5, s + 0.03); g.gain.exponentialRampToValueAtTime(0.001, s + len * BEAT); o.connect(g); g.connect(bass); o.start(s); o.stop(s + len * BEAT + 0.05); }
    if (b >= 4) { // a light heartbeat and shaker: it walks forward without pushing
      for (const at of [0, 2]) { const o = ctx.createOscillator(), g = ctx.createGain(), s = t + at * BEAT; o.frequency.setValueAtTime(110, s); o.frequency.exponentialRampToValueAtTime(48, s + 0.09); g.gain.setValueAtTime(0.42 * lift, s); g.gain.exponentialRampToValueAtTime(0.001, s + 0.24); o.connect(g); g.connect(pulse); o.start(s); o.stop(s + 0.26); }
      for (let k = 1; k < 8; k += 2) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), at = t + k * BEAT / 2; s.buffer = noise; f.type = 'highpass'; f.frequency.value = 5200; g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.05 * lift, at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.09); s.connect(f); f.connect(g); g.connect(pulse); s.start(at, (k * 0.11) % 0.8, 0.12); }
    }
  });
  for (const [b, beat, midi, len] of TUNE) { const t = b * BAR + beat * BEAT; key(t + 0.008, midi, 0.85, len); if (b >= 8) key(t + 0.014, midi - 12, 0.3, len); }
}

/** Render the piece; the reverb tail is folded back onto the beginning, so the loop has no seam. */
export async function renderMusic(sampleRate = 44100): Promise<AudioBuffer> {
  const n = Math.round(LOOP_SECONDS * sampleRate), ctx = new OfflineAudioContext(2, n + TAIL * sampleRate, sampleRate);
  build(ctx);
  const full = await ctx.startRendering(), loop = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate });
  let peak = 0;
  for (let c = 0; c < 2; c++) { const a = full.getChannelData(c), b = loop.getChannelData(c); for (let i = 0; i < n; i++) b[i] = a[i] + (i < TAIL * sampleRate ? a[n + i] : 0); for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(b[i])); }
  for (let c = 0; c < 2; c++) { const b = loop.getChannelData(c); for (let i = 0; i < n; i++) b[i] *= 0.7 / peak; }
  return loop;
}
