// Who plays: looks of the anime players and of the friends in the club. Shapes of the faces: tools/beat/cast.json.

export type Mood = 'calm' | 'fierce' | 'shout' | 'smile' | 'hurt' | 'blink';
export interface Cast { id: string; name: string; skin: string; hair: string; tip: string; shine?: string; brow?: string; eye: string; shirt: string; trim: string; shorts: string; sock?: string; height: number; head?: number; band?: string; number: number; print?: string; second?: string; cut?: 0 | 1 | 2 | 3; shoe?: string; glasses?: boolean; sculpt?: (p: Float32Array, t: Float32Array, lock: Float32Array) => void }

/** every lock is pushed by one rule: that makes one hairstyle into many */
const push = (f: (x: number, y: number, z: number, t: number, l: number) => [number, number, number]) => (p: Float32Array, t: Float32Array, l: Float32Array) => { for (let i = 0; i < t.length; i++) { const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], d = f(x, y, z, t[i], l[i]); p[i * 3] = x + d[0]; p[i * 3 + 1] = y + d[1]; p[i * 3 + 2] = z + d[2]; } };

const up = (k: number, back = 0) => push((x, y, z, t, l) => { const w = t * t * (0.35 + l), r = Math.hypot(x, z) + 0.01; return [x / r * 0.012 * k * w, (y > 0.02 ? 0.045 : 0.004) * k * w, z / r * 0.012 * k * w - back * w * 0.03]; });

const wind = push((x, y, z, t, l) => { const k = t * t * (0.5 + l), f = z > 0.05 && y < 0.08 ? 1 : 0; return [x * 0.2 * k, (0.014 * (y > 0.03 ? 1 : 0) + 0.03 * f) * k, z * 0.1 * k]; });
export const CAST: Record<string, Cast> = {
  // the friends of the club
  aren: { id: 'aren', name: 'Aren', skin: '#f6cdab', hair: '#2a2f55', tip: '#3f59b8', shine: '#9fd4ff', eye: '#2bb3e6', shirt: '#f4f6ff', trim: '#ff5a2e', shorts: '#22305f', height: 1.77, number: 7, cut: 1, second: '#22305f', sculpt: wind },
  milo: { id: 'milo', name: 'Milo', skin: '#c98d62', hair: '#4a2c22', tip: '#8a4b2c', shine: '#ffcf9a', eye: '#5fbf6a', shirt: '#ffc53d', trim: '#2a5d57', shorts: '#2a5d57', height: 1.72, number: 13, cut: 2, second: '#ffffff', sculpt: up(0.5) },
  kaan: { id: 'kaan', name: 'Kaan', skin: '#eeb98f', hair: '#1c1a22', tip: '#2f2c3c', shine: '#a9b2d8', eye: '#8a5a34', shirt: '#2f7d5b', trim: '#f3e7c8', shorts: '#1f2b33', height: 1.86, number: 1, cut: 3, second: '#143d2c', print: '#f3e7c8' },
  teo: { id: 'teo', name: 'Teo', skin: '#f3c9a8', hair: '#b5713a', tip: '#e0a25a', shine: '#ffe9c0', eye: '#7a8f4a', shirt: '#7a5bd0', trim: '#f7d6ff', shorts: '#2c2550', height: 1.8, number: 22, cut: 0, second: '#2c2550', glasses: true },
  henrik: { id: 'henrik', name: 'Henrik', skin: '#eec3a2', hair: '#c4c8d4', tip: '#eef1f7', shine: '#ffffff', brow: '#a8adbd', eye: '#5b7fa6', shirt: '#24466b', trim: '#ffd23f', shorts: '#1d2433', height: 1.84, number: 58, cut: 0, second: '#ffffff', glasses: true },
  kid: { id: 'kid', name: 'Aren', skin: '#f6cdab', hair: '#2a2f55', tip: '#3f59b8', shine: '#9fd4ff', eye: '#2bb3e6', shirt: '#ffd166', trim: '#e0533d', shorts: '#2f5f8f', height: 1.5, head: 1.2, number: 7, cut: 0, second: '#ffffff', sculpt: wind },
  // the players across the table
  sol: { id: 'sol', name: 'Sol', skin: '#f0bd92', hair: '#c8451a', tip: '#ffb03d', shine: '#ffe9a8', eye: '#e88a1e', shirt: '#ff6b2c', trim: '#ffe27a', shorts: '#3a1530', height: 1.8, number: 10, cut: 2, second: '#3a1530', sculpt: up(1.3) },
  volt: { id: 'volt', name: 'Valentin', skin: '#f6d2b3', hair: '#e8b820', tip: '#fff3a0', shine: '#ffffff', brow: '#b98a1a', eye: '#3a6bff', shirt: '#2d3cff', trim: '#ffe14a', shorts: '#141a4a', height: 1.76, number: 5, cut: 1, second: '#ffffff', sculpt: up(1, 0.6) },
  onyx: { id: 'onyx', name: 'Ryo', skin: '#edc29a', hair: '#17131f', tip: '#4a1526', shine: '#ff8a9c', eye: '#c2263f', shirt: '#1f1a2a', trim: '#ff2e4d', shorts: '#14101c', height: 1.79, number: 4, cut: 1, second: '#7a1c2e', sculpt: up(-0.1) },
  comet: { id: 'comet', name: 'Jun', skin: '#f3c9a6', hair: '#5b3bb8', tip: '#b39bff', shine: '#e6dcff', eye: '#8f5bff', shirt: '#8dffd6', trim: '#5b2fd6', shorts: '#1c1244', height: 1.74, number: 9, cut: 2, second: '#ffffff', sculpt: up(1.1) },
  frost: { id: 'frost', name: 'Elias', skin: '#f7d9c4', hair: '#b9d9ea', tip: '#f4fdff', shine: '#ffffff', brow: '#86a9bd', eye: '#39a8ff', shirt: '#0fb5a6', trim: '#ffffff', shorts: '#0b3b46', height: 1.83, number: 11, cut: 3, second: '#0b3b46' },
  nova: { id: 'nova', name: 'Dario', skin: '#efc09a', hair: '#a3215f', tip: '#ff7ac0', shine: '#ffd1f0', eye: '#d79a12', shirt: '#ffcf3d', trim: '#c81f7c', shorts: '#3c0f45', height: 1.8, number: 88, cut: 1, second: '#3c0f45', sculpt: up(0.7, 0.4) },
};
