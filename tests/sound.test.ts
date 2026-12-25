// The ball clips must be clean single hits: valid WAV, a sharp attack, no second hit or room noise in the tail.
import { describe, it, expect } from 'vitest';
import { CLIPS, bytesOf } from '../src/audio/clips';

describe('ball sounds', () => {
  for (const [set, urls] of Object.entries(CLIPS)) it(`${set}: ${urls.length} clean takes`, () => {
    expect(new Set(urls).size).toBe(urls.length);
    for (const u of urls) {
      const v = new DataView(bytesOf(u)), tag = (o: number) => String.fromCharCode(...[0, 1, 2, 3].map(i => v.getUint8(o + i)));
      expect(tag(0)).toBe('RIFF'); expect(tag(8)).toBe('WAVE'); expect(v.getUint16(22, true)).toBe(1); expect(v.getUint32(24, true)).toBe(48000);
      const n = (v.byteLength - 44) / 2, x = Array.from({ length: n }, (_, i) => v.getInt16(44 + i * 2, true) / 32768);
      const peak = (a: number, b: number) => x.slice(a * 48, b * 48).reduce((m, s) => Math.max(m, Math.abs(s)), 0);
      expect(peak(0, 12)).toBeGreaterThan(0.85);        // the hit comes at once ...
      expect(peak(0, 200)).toBeLessThan(0.95);          // ... without clipping
      expect(peak(45, 200)).toBeLessThan(0.06);         // and is over quickly
      expect(Math.abs(x[n - 1])).toBeLessThan(0.001);   // no click at the end
    }
  });
});
