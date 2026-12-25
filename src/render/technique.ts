// Technique library: the key body positions of every stroke and serve.
//
// The topspins follow frame-by-frame study of Ma Long's training footage (side view, slow motion and real
// speed): a long relaxed arm that drops past the back knee, a deep load on the back leg with the trunk
// leaning ~40°, a forward swing three times faster than the backswing, contact well in front with an elbow of
// ~140°, and a finish with the upper arm level, the forearm upright and the racket above the forehead while
// the trunk comes up almost straight. On the backhand the body sinks, the racket drops between the knees,
// both hands stay close together, and the forearm then unrolls forward to face height. Joint angles for the
// remaining strokes come from the coaching manuals and motion-capture studies listed in the README.
//
// Frame ("stance"): x = toward the forehand side, y = up, z = toward the net, origin on the floor under the
// player, for a right-hander of 1.78 m. Left-handers are mirrored. Angles in degrees, + = toward the forehand.

import { ServeStyle, StrokeType, Wing } from '../engine/types';

export type V = [number, number, number];
export type P2 = [number, number];

export interface KF {
  hand?: V;        // racket-hand wrist (at contact the ball decides)
  tip: V;          // handle -> blade direction
  face: V;         // direction the hitting rubber faces
  pole: V;         // where the elbow points, relative to the chest (x = racket side, z = chest forward)
  hip: number;     // pelvis turn
  chest: number;   // shoulder-line turn
  drop: number;    // how far the hips sink (knee bend), m
  lean: number;    // trunk forward lean
  bend?: number;   // trunk side bend (+ = racket shoulder lower)
  shift: number;   // weight: -1 on the free-side foot .. +1 on the racket-side foot
  free: V;         // free hand
  heel?: number;   // racket-side heel lift 0..1 (the back foot pivots on its toes)
}

export interface StrokeKF {
  back: KF; contact: KF; finish: KF;
  fwd: number;      // forward swing, s
  follow: number;   // contact -> finish, s
  at: P2;           // where the ball is met, relative to the feet centre
  yaw: number;      // stance turn
  feet: [P2, P2];   // free-side foot, racket-side foot
}

export const READY: KF = { hand: [0.1, 0.95, 0.44], tip: [-0.35, 0.12, 0.93], face: [-0.9, -0.12, -0.35], pole: [0.75, -0.6, -0.3], hip: 3, chest: 4, drop: 0.12, lean: 27, shift: 0, free: [-0.12, 0.99, 0.42] };
export const RECEIVE: KF = { ...READY, hand: [0.1, 0.92, 0.47], drop: 0.16, lean: 36, free: [-0.13, 0.95, 0.44] };
/** Between points: standing at ease. */
export const RELAX: KF = { hand: [0.27, 0.86, 0.12], tip: [0.05, -0.55, 0.8], face: [-1, 0, 0.1], pole: [0.35, 0, -1], hip: 0, chest: 0, drop: 0.04, lean: 5, shift: 0, free: [-0.27, 0.84, 0.1] };

/** Point won: both fists up beside the face, chest out. The pumping is added live (motion.ts). */
export const CHEER: KF = { hand: [0.35, 1.62, 0.27], tip: [0.12, 0.95, 0.2], face: [-0.7, 0, 0.7], pole: [0.45, -0.95, -0.3], hip: 0, chest: 0, drop: 0.05, lean: 2, shift: 0, free: [-0.27, 1.6, 0.3] };
export const CHEER_FEET: [P2, P2] = [[-0.23, 0.07], [0.23, -0.07]];

export const READY_FEET: [P2, P2] = [[-0.36, 0.06], [0.36, -0.07]];
export const RELAX_FEET: [P2, P2] = [[-0.15, 0.02], [0.15, -0.02]];
const FH_FEET: [P2, P2] = [[-0.33, 0.2], [0.33, -0.24]];
const BH_FEET: [P2, P2] = [[-0.38, 0.04], [0.38, -0.02]];
const STEP_IN: [P2, P2] = [[-0.3, -0.1], [0.26, 0.34]];

const FH: Record<string, StrokeKF> = {
  loop: {
    back: { hand: [0.33, 0.62, -0.27], tip: [0.1, -0.7, -0.7], face: [0.85, -0.45, 0.25], pole: [0.3, -0.1, -0.95], hip: 60, chest: 98, drop: 0.21, lean: 41, bend: 7, shift: 0.95, free: [0.12, 1.0, 0.62] },
    contact: { tip: [0.68, 0.1, 0.72], face: [-0.1, -0.42, 1], pole: [0.6, -0.75, -0.25], hip: -6, chest: 4, drop: 0.13, lean: 21, bend: 2, shift: 0.05, free: [-0.12, 1.14, 0.4], heel: 0.5 },
    finish: { hand: [-0.12, 1.56, 0.34], tip: [-0.35, 0.5, -0.75], face: [-0.75, -0.55, -0.1], pole: [0.55, -0.6, 0.55], hip: -50, chest: -78, drop: 0.09, lean: 9, bend: -3, shift: -0.7, free: [-0.2, 1.1, 0.02], heel: 1 },
    fwd: 0.155, follow: 0.22, at: [0.56, 0.64], yaw: 12, feet: FH_FEET,
  },
  drive: { // counter-topspin close to the table: same shape, shorter
    back: { hand: [0.45, 0.84, -0.15], tip: [0.7, -0.4, -0.55], face: [0.8, -0.4, 0.45], pole: [0.3, -0.1, -0.95], hip: 44, chest: 76, drop: 0.16, lean: 32, bend: 4, shift: 0.7, free: [0.05, 1.06, 0.6] },
    contact: { tip: [0.68, 0.15, 0.7], face: [-0.05, -0.5, 1], pole: [0.6, -0.75, -0.2], hip: -3, chest: 4, drop: 0.125, lean: 22, shift: 0.1, free: [-0.14, 1.14, 0.4], heel: 0.35 },
    finish: { hand: [-0.06, 1.47, 0.42], tip: [-0.5, 0.65, -0.35], face: [-0.7, -0.6, 0.15], pole: [0.55, -0.65, 0.5], hip: -34, chest: -54, drop: 0.1, lean: 14, shift: -0.5, free: [-0.23, 1.1, 0.12], heel: 0.7 },
    fwd: 0.12, follow: 0.18, at: [0.54, 0.62], yaw: 10, feet: [[-0.34, 0.14], [0.34, -0.17]],
  },
  smash: {
    back: { hand: [0.52, 1.28, -0.44], tip: [0.25, 0.85, -0.4], face: [0.9, -0.1, 0.4], pole: [0.5, -0.8, -0.3], hip: 58, chest: 96, drop: 0.1, lean: 14, bend: 6, shift: 0.95, free: [0.12, 1.4, 0.5] },
    contact: { tip: [0.45, 0.5, 0.72], face: [-0.05, -0.3, 1], pole: [0.65, -0.7, -0.1], hip: -6, chest: 2, drop: 0.08, lean: 18, shift: 0.05, free: [-0.14, 1.24, 0.36], heel: 0.6 },
    finish: { hand: [-0.42, 1.1, 0.3], tip: [-0.7, 0.2, -0.6], face: [-0.4, -0.7, -0.6], pole: [0.6, -0.6, 0.3], hip: -54, chest: -84, drop: 0.11, lean: 24, shift: -0.85, free: [-0.18, 1.06, -0.08], heel: 1 },
    fwd: 0.135, follow: 0.22, at: [0.52, 0.66], yaw: 12, feet: FH_FEET,
  },
  flick: { // short ball: the racket-side foot steps under the table, forearm and wrist brush forward and up
    back: { hand: [0.3, 0.98, 0.56], tip: [0.35, -0.05, 0.94], face: [-0.6, 0.3, 0.7], pole: [0.7, -0.6, -0.2], hip: 16, chest: 26, drop: 0.17, lean: 44, shift: 0.55, free: [-0.26, 1.02, 0.34] },
    contact: { tip: [0.45, 0.25, 0.85], face: [-0.5, -0.3, 0.8], pole: [0.7, -0.65, -0.1], hip: 4, chest: 5, drop: 0.16, lean: 45, shift: 0.7, free: [-0.28, 1.02, 0.3] },
    finish: { hand: [0.12, 1.16, 0.74], tip: [-0.1, 0.65, 0.75], face: [-0.5, -0.6, 0.6], pole: [0.6, -0.75, 0.1], hip: -8, chest: -18, drop: 0.15, lean: 40, shift: 0.6, free: [-0.3, 1.02, 0.26] },
    fwd: 0.095, follow: 0.16, at: [0.32, 0.88], yaw: 0, feet: STEP_IN,
  },
  push: {
    back: { hand: [0.27, 1.04, 0.52], tip: [0.3, 0.5, 0.8], face: [-0.7, 0.55, 0.45], pole: [0.7, -0.65, -0.2], hip: 8, chest: 14, drop: 0.17, lean: 44, shift: 0.55, free: [-0.26, 1.02, 0.34] },
    contact: { tip: [0.35, 0.05, 0.94], face: [-0.5, 0.7, 0.5], pole: [0.7, -0.65, -0.1], hip: 3, chest: 4, drop: 0.17, lean: 46, shift: 0.7, free: [-0.28, 1.0, 0.3] },
    finish: { hand: [0.17, 0.95, 0.76], tip: [0.2, 0.05, 0.97], face: [-0.55, 0.75, 0.35], pole: [0.7, -0.65, 0.0], hip: 0, chest: -2, drop: 0.16, lean: 44, shift: 0.65, free: [-0.28, 1.0, 0.28] },
    fwd: 0.095, follow: 0.16, at: [0.3, 0.88], yaw: 0, feet: STEP_IN,
  },
  block: {
    back: { hand: [0.42, 0.96, 0.32], tip: [0.55, 0.3, 0.78], face: [-0.35, -0.5, 0.8], pole: [0.5, -0.75, -0.45], hip: 16, chest: 26, drop: 0.13, lean: 28, shift: 0.25, free: [-0.18, 1.04, 0.42] },
    contact: { tip: [0.5, 0.35, 0.78], face: [-0.35, -0.55, 0.75], pole: [0.65, -0.7, -0.3], hip: 8, chest: 10, drop: 0.13, lean: 27, shift: 0.15, free: [-0.18, 1.04, 0.42] },
    finish: { hand: [0.32, 1.06, 0.52], tip: [0.2, 0.6, 0.75], face: [-0.5, -0.55, 0.65], pole: [0.65, -0.7, -0.2], hip: 2, chest: 0, drop: 0.12, lean: 26, shift: 0.05, free: [-0.18, 1.04, 0.42] },
    fwd: 0.075, follow: 0.14, at: [0.48, 0.56], yaw: 6, feet: READY_FEET,
  },
  chop: { // racket to shoulder height with the face open, then forward and down through a falling ball
    back: { hand: [0.54, 1.26, -0.3], tip: [0.3, 0.9, -0.05], face: [0.55, 0.45, 0.7], pole: [0.4, -0.45, -0.8], hip: 52, chest: 82, drop: 0.12, lean: 18, bend: 4, shift: 0.85, free: [0.1, 1.2, 0.5] },
    contact: { tip: [0.74, 0.05, 0.6], face: [0, 0.6, 0.8], pole: [0.65, -0.6, -0.35], hip: 14, chest: 22, drop: 0.19, lean: 32, shift: 0.4, free: [-0.14, 1.06, 0.46] },
    finish: { hand: [0.2, 0.68, 0.6], tip: [0.15, 0.0, 0.98], face: [-0.6, 0.75, 0.3], pole: [0.7, -0.5, -0.1], hip: -8, chest: -14, drop: 0.2, lean: 38, shift: -0.2, free: [-0.28, 1.0, 0.3] },
    fwd: 0.15, follow: 0.24, at: [0.58, 0.44], yaw: 14, feet: FH_FEET,
  },
  lob: {
    back: { hand: [0.35, 0.62, -0.24], tip: [0.15, -0.7, -0.7], face: [0.9, -0.1, 0.4], pole: [0.3, -0.1, -0.95], hip: 58, chest: 92, drop: 0.2, lean: 32, bend: 6, shift: 0.9, free: [0.1, 1.05, 0.58] },
    contact: { tip: [0.76, -0.08, 0.6], face: [-0.05, 0.05, 1], pole: [0.6, -0.75, -0.2], hip: 6, chest: 10, drop: 0.13, lean: 18, shift: 0.15, free: [-0.14, 1.16, 0.38], heel: 0.4 },
    finish: { hand: [-0.04, 1.7, 0.3], tip: [-0.4, 0.75, -0.4], face: [-0.7, -0.4, 0.3], pole: [0.55, -0.55, 0.6], hip: -38, chest: -58, drop: 0.05, lean: 4, shift: -0.6, free: [-0.22, 1.14, 0.06], heel: 1 },
    fwd: 0.15, follow: 0.26, at: [0.54, 0.58], yaw: 12, feet: FH_FEET,
  },
};

const BH: Record<string, StrokeKF> = {
  loop: {
    back: { hand: [-0.14, 0.63, 0.4], tip: [-0.9, -0.4, 0.0], face: [-0.05, -0.2, 0.95], pole: [0.95, 0.0, -0.1], hip: -32, chest: -46, drop: 0.25, lean: 43, shift: -0.7, free: [-0.3, 0.8, 0.42] },
    contact: { tip: [-0.75, 0.12, 0.62], face: [0, -0.4, 1], pole: [0.95, -0.25, 0.15], hip: 0, chest: -6, drop: 0.17, lean: 25, shift: 0, free: [-0.24, 1.08, 0.36] },
    finish: { hand: [0.34, 1.34, 0.5], tip: [0.2, 0.75, 0.6], face: [0.6, -0.5, 0.6], pole: [0.75, -0.65, 0.05], hip: 24, chest: 30, drop: 0.13, lean: 12, shift: 0.65, free: [-0.05, 1.26, 0.4] },
    fwd: 0.14, follow: 0.17, at: [-0.1, 0.74], yaw: 0, feet: BH_FEET,
  },
  drive: {
    back: { hand: [-0.09, 0.85, 0.38], tip: [-0.95, -0.1, 0.3], face: [0.1, -0.25, 0.95], pole: [0.95, 0.0, -0.1], hip: -24, chest: -34, drop: 0.18, lean: 33, shift: -0.55, free: [-0.27, 0.94, 0.42] },
    contact: { tip: [-0.76, 0.15, 0.6], face: [0, -0.48, 1], pole: [0.95, -0.25, 0.15], hip: 1, chest: -3, drop: 0.14, lean: 24, shift: 0.05, free: [-0.22, 1.06, 0.4] },
    finish: { hand: [0.27, 1.21, 0.54], tip: [0.05, 0.7, 0.7], face: [0.4, -0.55, 0.75], pole: [0.8, -0.6, 0.05], hip: 17, chest: 22, drop: 0.12, lean: 17, shift: 0.5, free: [-0.09, 1.17, 0.42] },
    fwd: 0.105, follow: 0.15, at: [-0.09, 0.72], yaw: 0, feet: BH_FEET,
  },
  smash: {
    back: { hand: [-0.34, 1.15, 0.24], tip: [-0.9, 0.4, 0.05], face: [-0.25, -0.1, 0.95], pole: [0.9, 0.0, 0.2], hip: -36, chest: -54, drop: 0.09, lean: 18, shift: -0.75, free: [-0.26, 1.12, 0.36] },
    contact: { tip: [-0.72, 0.25, 0.65], face: [0, -0.3, 1], pole: [0.95, -0.2, 0.2], hip: 0, chest: -4, drop: 0.09, lean: 20, shift: 0.1, free: [-0.24, 1.14, 0.36] },
    finish: { hand: [0.38, 1.09, 0.48], tip: [0.4, 0.1, 0.9], face: [0.7, -0.6, 0.3], pole: [0.8, -0.55, 0.0], hip: 22, chest: 32, drop: 0.11, lean: 22, shift: 0.65, free: [-0.14, 1.12, 0.36] },
    fwd: 0.12, follow: 0.18, at: [-0.08, 0.72], yaw: 0, feet: BH_FEET,
  },
  flick: { // banana flick: step in, elbow up and forward, wrist curled in toward the belly, then uncoil
    back: { hand: [0.0, 0.98, 0.58], tip: [-0.8, -0.35, 0.15], face: [-0.45, 0.25, 0.85], pole: [0.9, 0.45, 0.25], hip: -16, chest: -24, drop: 0.17, lean: 46, shift: 0.55, free: [-0.28, 1.0, 0.34] },
    contact: { tip: [-0.65, 0.1, 0.75], face: [0.05, -0.2, 1], pole: [0.92, 0.2, 0.2], hip: -4, chest: -8, drop: 0.16, lean: 46, shift: 0.7, free: [-0.3, 1.0, 0.32] },
    finish: { hand: [0.17, 1.16, 0.74], tip: [0.15, 0.6, 0.78], face: [0.6, -0.5, 0.6], pole: [0.85, -0.45, 0.0], hip: 6, chest: 8, drop: 0.15, lean: 41, shift: 0.6, free: [-0.3, 1.02, 0.28] },
    fwd: 0.095, follow: 0.16, at: [-0.05, 0.83], yaw: 0, feet: STEP_IN,
  },
  push: {
    back: { hand: [0.0, 1.02, 0.54], tip: [-0.85, 0.4, 0.2], face: [0.05, 0.6, 0.75], pole: [0.92, -0.2, 0.1], hip: -5, chest: -9, drop: 0.17, lean: 44, shift: 0.5, free: [-0.28, 1.0, 0.34] },
    contact: { tip: [-0.65, 0.05, 0.75], face: [0, 0.65, 0.75], pole: [0.92, -0.3, 0.05], hip: -2, chest: -4, drop: 0.17, lean: 46, shift: 0.65, free: [-0.3, 1.0, 0.32] },
    finish: { hand: [0.08, 0.96, 0.7], tip: [-0.4, -0.02, 0.9], face: [0.05, 0.75, 0.6], pole: [0.9, -0.4, 0.0], hip: 0, chest: 0, drop: 0.16, lean: 44, shift: 0.6, free: [-0.3, 1.0, 0.3] },
    fwd: 0.095, follow: 0.16, at: [-0.07, 0.84], yaw: 0, feet: STEP_IN,
  },
  block: {
    back: { hand: [0.02, 0.98, 0.4], tip: [-0.8, 0.12, 0.55], face: [0, -0.5, 1], pole: [0.95, -0.25, 0.1], hip: -8, chest: -13, drop: 0.14, lean: 28, shift: -0.2, free: [-0.2, 1.0, 0.46] },
    contact: { tip: [-0.8, 0.15, 0.56], face: [0, -0.55, 1], pole: [0.95, -0.25, 0.1], hip: -1, chest: -3, drop: 0.135, lean: 27, shift: 0, free: [-0.2, 1.02, 0.44] },
    finish: { hand: [0.08, 1.06, 0.56], tip: [-0.6, 0.35, 0.7], face: [0.1, -0.55, 0.9], pole: [0.92, -0.35, 0.05], hip: 5, chest: 6, drop: 0.13, lean: 25, shift: 0.15, free: [-0.2, 1.04, 0.44] },
    fwd: 0.075, follow: 0.14, at: [-0.08, 0.64], yaw: 0, feet: READY_FEET,
  },
  chop: {
    back: { hand: [-0.42, 1.2, 0.34], tip: [-0.85, 0.5, -0.1], face: [-0.2, 0.5, 0.8], pole: [0.85, -0.1, 0.3], hip: -34, chest: -54, drop: 0.12, lean: 18, shift: -0.8, free: [-0.42, 1.1, 0.12] },
    contact: { tip: [-0.85, 0.3, 0.4], face: [0, 0.6, 0.8], pole: [0.9, -0.2, 0.35], hip: -15, chest: -22, drop: 0.19, lean: 32, shift: -0.35, free: [-0.4, 1.02, 0.14] },
    finish: { hand: [0.12, 0.7, 0.58], tip: [-0.35, -0.3, 0.88], face: [0.1, 0.8, 0.55], pole: [0.92, -0.25, 0.1], hip: 0, chest: 2, drop: 0.2, lean: 38, shift: 0.15, free: [-0.38, 1.0, 0.1] },
    fwd: 0.15, follow: 0.24, at: [-0.34, 0.5], yaw: -8, feet: [[-0.36, -0.2], [0.34, 0.16]],
  },
  lob: {
    back: { hand: [-0.15, 0.65, 0.4], tip: [-0.9, -0.4, 0.0], face: [-0.05, -0.2, 0.95], pole: [0.95, 0.0, -0.1], hip: -30, chest: -44, drop: 0.22, lean: 36, shift: -0.6, free: [-0.22, 0.82, 0.48] },
    contact: { tip: [-0.75, 0.05, 0.62], face: [0, 0.05, 1], pole: [0.95, -0.2, 0.2], hip: -3, chest: -6, drop: 0.15, lean: 22, shift: 0.05, free: [-0.24, 1.08, 0.36] },
    finish: { hand: [0.3, 1.6, 0.38], tip: [0.15, 0.9, 0.3], face: [0.55, -0.3, 0.7], pole: [0.75, -0.6, 0.15], hip: 20, chest: 26, drop: 0.07, lean: 6, shift: 0.5, free: [-0.24, 1.2, 0.32] },
    fwd: 0.14, follow: 0.22, at: [-0.1, 0.7], yaw: 0, feet: BH_FEET,
  },
};

/** Serve stances (ITTF Law 2.06: flat open palm, near-vertical toss of at least 16 cm, ball struck while
 *  falling, behind the end line and above the table). Forehand serves are played side-on. */
export interface ServeKF { yaw: number; at: P2; feet: [P2, P2]; hold: KF; back: KF; contact: KF; finish: KF; wing: Wing; fwd: number; follow: number }
const SERVE: Record<ServeStyle, ServeKF> = {
  // forehand pendulum (Ma Long's main serve): side-on at the backhand corner, front foot by the table and the
  // back foot well behind; the elbow lifts, the racket hangs from a loose wrist and swings across the front of
  // the belly while the body sinks into the ball, then the back foot swings round into the ready position
  pendulum: {
    yaw: 72, at: [0.1, 0.66], wing: 'fh', feet: [[-0.34, 0.12], [0.36, -0.08]], fwd: 0.115, follow: 0.2,
    hold: { hand: [0.18, 1.0, 0.46], tip: [-0.45, -0.1, 0.88], face: [-0.85, 0.35, -0.4], pole: [0.75, -0.6, -0.2], hip: 0, chest: 2, drop: 0.11, lean: 31, shift: 0.1, free: [-0.2, 1.0, 0.24] },
    back: { hand: [0.4, 1.18, 0.32], tip: [-0.1, 0.05, 1], face: [-0.8, 0.6, 0.0], pole: [0.75, 0.1, -0.65], hip: 10, chest: 26, drop: 0.08, lean: 24, bend: 4, shift: 0.7, free: [-0.22, 1.28, 0.36] },
    contact: { tip: [-0.75, -0.25, 0.6], face: [-0.45, 0.85, -0.05], pole: [0.75, 0.15, -0.6], hip: 2, chest: 2, drop: 0.17, lean: 36, shift: 0.1, free: [-0.3, 1.12, 0.22] },
    finish: { hand: [-0.02, 0.98, 0.5], tip: [-0.95, 0.05, 0.25], face: [-0.1, 0.85, -0.5], pole: [0.85, 0.1, -0.5], hip: -6, chest: -14, drop: 0.2, lean: 36, shift: -0.4, free: [-0.34, 1.08, 0.14] },
  },
  // reverse pendulum: same stance, the elbow lifts high and the racket swings away from the body
  reverse: {
    yaw: 64, at: [0.1, 0.66], wing: 'fh', feet: [[-0.34, 0.12], [0.36, -0.08]], fwd: 0.115, follow: 0.2,
    hold: { hand: [0.18, 1.0, 0.46], tip: [-0.45, -0.1, 0.88], face: [-0.85, 0.35, -0.4], pole: [0.75, -0.6, -0.2], hip: 0, chest: 2, drop: 0.11, lean: 31, shift: 0.1, free: [-0.2, 1.0, 0.24] },
    back: { hand: [0.1, 1.04, 0.44], tip: [-0.85, -0.1, 0.5], face: [-0.35, 0.85, -0.4], pole: [0.8, 0.1, -0.6], hip: -4, chest: -8, drop: 0.09, lean: 28, shift: 0.3, free: [-0.3, 1.26, 0.36] },
    contact: { tip: [-0.75, -0.25, 0.6], face: [-0.45, 0.85, -0.05], pole: [0.75, 0.15, -0.6], hip: 0, chest: 2, drop: 0.16, lean: 35, shift: 0.3, free: [-0.34, 1.12, 0.2] },
    finish: { hand: [0.26, 1.16, 0.6], tip: [-0.45, -0.1, 0.88], face: [-0.8, 0.5, -0.3], pole: [0.75, 0.2, -0.55], hip: 6, chest: 12, drop: 0.17, lean: 34, shift: 0.4, free: [-0.36, 1.08, 0.14] },
  },
  // backhand serve: near the middle, racket behind the ball near the free forearm; the upper body winds
  // toward the backhand, then the racket travels under and across the ball
  backhand: {
    yaw: -14, at: [-0.14, 0.6], wing: 'bh', feet: [[-0.33, -0.05], [0.33, 0.09]], fwd: 0.115, follow: 0.18,
    hold: { hand: [0.02, 1.0, 0.36], tip: [-0.9, 0.2, 0.35], face: [0.1, 0.5, 0.85], pole: [0.92, -0.3, -0.05], hip: -4, chest: -8, drop: 0.12, lean: 30, shift: 0.0, free: [0.0, 1.0, 0.34] },
    back: { hand: [-0.14, 1.02, 0.42], tip: [-0.95, 0.25, -0.1], face: [0.0, 0.6, 0.8], pole: [0.95, -0.1, 0.0], hip: -12, chest: -30, drop: 0.11, lean: 27, shift: -0.4, free: [-0.02, 1.26, 0.42] },
    contact: { tip: [-0.85, 0.15, 0.5], face: [0.25, 0.6, 0.75], pole: [0.95, -0.15, 0.1], hip: -2, chest: -4, drop: 0.16, lean: 34, shift: 0.2, free: [-0.28, 1.1, 0.28] },
    finish: { hand: [0.24, 1.1, 0.5], tip: [-0.2, 0.6, 0.77], face: [0.6, 0.5, 0.6], pole: [0.85, -0.45, -0.1], hip: 6, chest: 14, drop: 0.15, lean: 30, shift: 0.45, free: [-0.3, 1.06, 0.26] },
  },
  // tomahawk: fairly square, racket tip up near ear level, brushing down the side of the ball
  tomahawk: {
    yaw: 22, at: [0.24, 0.6], wing: 'fh', feet: [[-0.34, 0.08], [0.34, -0.1]], fwd: 0.115, follow: 0.18,
    hold: { hand: [0.26, 0.96, 0.44], tip: [0.05, 0.6, 0.8], face: [-0.95, 0.0, 0.15], pole: [0.6, -0.75, -0.3], hip: 0, chest: 4, drop: 0.12, lean: 30, shift: 0.2, free: [-0.16, 1.0, 0.32] },
    back: { hand: [0.3, 1.16, 0.36], tip: [0.1, 0.85, 0.5], face: [-0.95, 0.0, 0.25], pole: [0.7, -0.65, -0.2], hip: 6, chest: 12, drop: 0.11, lean: 26, shift: 0.35, free: [-0.2, 1.28, 0.42] },
    contact: { tip: [0.05, 0.6, 0.8], face: [-0.92, -0.05, 0.35], pole: [0.7, -0.7, 0.0], hip: 2, chest: 4, drop: 0.17, lean: 34, shift: 0.25, free: [-0.32, 1.12, 0.24] },
    finish: { hand: [0.36, 0.86, 0.5], tip: [0.25, 0.35, 0.9], face: [-0.9, -0.2, 0.35], pole: [0.7, -0.6, -0.4], hip: 8, chest: 16, drop: 0.18, lean: 36, shift: 0.5, free: [-0.32, 1.06, 0.2] },
  },
};

export const STROKE_KF = { FH, BH, SERVE, READY };

export function strokeKF(stroke: StrokeType, wing: Wing): StrokeKF {
  const tab = wing === 'fh' ? FH : BH;
  return tab[stroke] ?? tab.drive;
}
export const serveKF = (s: ServeStyle): ServeKF => SERVE[s];
