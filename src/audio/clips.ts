// Real table tennis recordings (all CC0, freesound.org), cut into single hits. Inlined, so they also work offline.
//   racket-soft, floor: "ping pong.wav" by bruno.auzet (529788)
//   racket-hard:        "Table Tennis Volley.wav" by cribbler (376508)
//   table:              "ping pong ball" by DigPro120 (859918)
//   audience.mp3:       "Medium Crowd Clapping 6" by jentlemen (432333), loaded by sfx.ts
import rs1 from './clips/racket-soft-1.wav?inline'; import rs2 from './clips/racket-soft-2.wav?inline'; import rs3 from './clips/racket-soft-3.wav?inline'; import rs4 from './clips/racket-soft-4.wav?inline';
import rh1 from './clips/racket-hard-1.wav?inline'; import rh2 from './clips/racket-hard-2.wav?inline'; import rh3 from './clips/racket-hard-3.wav?inline'; import rh4 from './clips/racket-hard-4.wav?inline'; import rh5 from './clips/racket-hard-5.wav?inline';
import t1 from './clips/table-1.wav?inline'; import t2 from './clips/table-2.wav?inline'; import t3 from './clips/table-3.wav?inline'; import t4 from './clips/table-4.wav?inline'; import t5 from './clips/table-5.wav?inline'; import t6 from './clips/table-6.wav?inline';
import f1 from './clips/floor-1.wav?inline'; import f2 from './clips/floor-2.wav?inline'; import f3 from './clips/floor-3.wav?inline';

export const CLIPS = { soft: [rs1, rs2, rs3, rs4], hard: [rh1, rh2, rh3, rh4, rh5], table: [t1, t2, t3, t4, t5, t6], floor: [f1, f2, f3] };
export type ClipSet = keyof typeof CLIPS;

/** data: URL -> bytes (no fetch, so it also works when the game is opened from disk) */
export function bytesOf(dataUrl: string): ArrayBuffer {
  const s = atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b.buffer;
}
