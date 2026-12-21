// Procedural table tennis motion: turns engine state (position, swing timing, ball path) into a
// full-body pose for HumanModel. Technique keyframes are authored for a right-hander in a body
// frame and mirrored for left-handers.
//
// Body frame ("local"): x = toward the forehand side, y = up, z = toward the net, origin on the floor
// under the pelvis. Keyframes are written in the *stance* frame, which is the local frame turned by
// the stance yaw (serves are played side-on). Positive yaw turns the body toward the forehand side.

import * as THREE from 'three';
import { Athlete, MatchEngine, Swing } from '../engine/match';
import { StrokeType, Wing, ServeStyle } from '../engine/types';
import { PHYS, TABLE } from '../engine/physics';
import { clamp, lerp, smooth } from '../engine/math';
import { hitWindow } from '../engine/ai';
import type { HumanDims, HumanPose } from './human';

type V = [number, number, number];

/** One technique keyframe. Angles in degrees; positions in metres for a 1.78 m player (scaled by height). */
export interface KF {
  hand?: V;        // racket-hand wrist (ignored at contact: the ball decides)
  tip: V;          // handle -> blade direction
  face: V;         // direction the hitting rubber faces
  pole: V;         // elbow bend hint
  hip: number;     // pelvis yaw
  chest: number;   // shoulder-line yaw
  drop: number;    // pelvis lowering (knee bend), m
  lean: number;    // trunk forward lean
  bend?: number;   // trunk side bend (+ = racket shoulder lower)
  shift: number;   // weight: -1 on the free-side foot .. +1 on the racket-side foot
  free: V;         // free hand
  stepIn?: number; // racket-side foot steps toward the table (short balls), m
}

export interface StrokeKF { back: KF; contact: KF; finish: KF; fwd: number /* forward-swing duration, s */ }

// Values follow the measured/coached numbers collected in the technique study (USATT Instructor's Guide,
// TT England, Bańkosz & Winiarski 2020, Malagoli Lanzoni 2021, Mao 2023, Xia 2020, Iino & Kojima 2008,
// Yu 2018). drop 0.08 ≈ 40° knee flexion, 0.13 ≈ 60°. Face vectors: [0, -sin a, cos a] is a face closed by a.
const READY: KF = { hand: [0.12, 0.96, 0.36], tip: [0.55, 0.4, 0.75], face: [0, -0.05, 1], pole: [0.35, -1, -0.15], hip: 5, chest: 6, drop: 0.085, lean: 27, shift: 0, free: [-0.24, 1.0, 0.3] };
const RECEIVE: KF = { ...READY, hand: [0.1, 0.95, 0.4], hip: 5, chest: 5, drop: 0.1, lean: 30 };

// Forehand: hips then shoulders turn back (shoulders 16-20° past the hips), weight onto the racket-side
// leg and the racket drops for spin; legs and hips start the forward swing, the free arm pulls in, and the
// racket finishes around forehead height. Backhand: racket in front of the belly, elbow forward as a pivot,
// a small trunk turn, and the forearm and wrist drive the ball.
const FH: Record<string, StrokeKF> = {
  loop: {
    back: { hand: [0.52, 0.55, -0.1], tip: [0.45, -0.75, -0.35], face: [0.1, -0.18, 1], pole: [0.3, -1, -0.45], hip: 44, chest: 62, drop: 0.14, lean: 33, bend: 12, shift: 0.85, free: [-0.18, 1.24, 0.38] },
    contact: { tip: [0.8, -0.1, 0.4], face: [0, -0.27, 1], pole: [0.35, -1, -0.2], hip: -2, chest: 4, drop: 0.13, lean: 25, bend: 4, shift: 0.1, free: [-0.38, 1.06, 0.08] },
    finish: { hand: [-0.04, 1.52, 0.38], tip: [0.35, 0.9, 0.2], face: [-0.2, -0.7, 1], pole: [0.6, -0.6, 0.2], hip: -25, chest: -40, drop: 0.1, lean: 15, bend: -4, shift: -0.65, free: [-0.36, 1.05, 0.04] },
    fwd: 0.13,
  },
  drive: {
    back: { hand: [0.47, 0.86, 0.0], tip: [0.75, -0.05, -0.3], face: [0.1, -0.27, 1], pole: [0.3, -1, -0.4], hip: 30, chest: 42, drop: 0.1, lean: 25, bend: 5, shift: 0.55, free: [-0.18, 1.18, 0.36] },
    contact: { tip: [0.85, 0.05, 0.45], face: [0, -0.47, 1], pole: [0.35, -1, -0.2], hip: 4, chest: 5, drop: 0.095, lean: 22, shift: 0.1, free: [-0.34, 1.06, 0.12] },
    finish: { hand: [0.05, 1.45, 0.4], tip: [0.25, 0.7, 0.6], face: [-0.2, -0.55, 1], pole: [0.6, -0.7, 0.2], hip: -15, chest: -25, drop: 0.09, lean: 20, shift: -0.45, free: [-0.34, 1.02, 0.06] },
    fwd: 0.1,
  },
  smash: {
    back: { hand: [0.55, 1.4, -0.25], tip: [0.35, 0.8, -0.45], face: [0.1, 0.0, 1], pole: [0.5, -0.6, -0.5], hip: 45, chest: 70, drop: 0.09, lean: 15, bend: 6, shift: 0.85, free: [-0.1, 1.38, 0.4] },
    contact: { tip: [0.7, 0.35, 0.6], face: [0, -0.18, 1], pole: [0.4, -0.8, -0.1], hip: 0, chest: 0, drop: 0.07, lean: 20, shift: 0.15, free: [-0.34, 1.1, 0.1] },
    finish: { hand: [-0.28, 1.0, 0.36], tip: [-0.05, -0.4, 0.9], face: [-0.2, -0.85, 0.5], pole: [0.6, -0.6, 0.3], hip: -35, chest: -60, drop: 0.09, lean: 30, shift: -0.85, free: [-0.36, 1.0, -0.06] },
    fwd: 0.11,
  },
  flick: { // short ball: racket-side foot steps under the table, wrist cocked back, brush forward and up
    back: { hand: [0.33, 0.84, 0.4], tip: [0.6, -0.5, 0.55], face: [0.05, 0.17, 1], pole: [0.45, -1, 0], hip: 15, chest: 20, drop: 0.15, lean: 42, shift: 0.45, free: [-0.26, 1.04, 0.32], stepIn: 0.38 },
    contact: { tip: [0.7, 0.15, 0.7], face: [0, -0.2, 1], pole: [0.45, -1, 0.1], hip: 5, chest: 5, drop: 0.14, lean: 40, shift: 0.55, free: [-0.28, 1.0, 0.26], stepIn: 0.42 },
    finish: { hand: [0.12, 1.05, 0.75], tip: [0.2, 0.7, 0.7], face: [-0.1, -0.55, 1], pole: [0.5, -0.8, 0.3], hip: 0, chest: -5, drop: 0.12, lean: 35, shift: 0.5, free: [-0.3, 1.0, 0.2], stepIn: 0.42 },
    fwd: 0.08,
  },
  push: { // open face (≈45°), racket back toward the right shoulder, forward and slightly down, arm extends
    back: { hand: [0.33, 1.08, 0.32], tip: [0.6, 0.1, 0.75], face: [0, 0.72, 0.7], pole: [0.5, -1, 0], hip: 15, chest: 20, drop: 0.14, lean: 40, shift: 0.5, free: [-0.26, 1.0, 0.3], stepIn: 0.4 },
    contact: { tip: [0.55, 0.0, 0.8], face: [0, 0.7, 0.7], pole: [0.5, -1, 0.1], hip: 3, chest: 4, drop: 0.14, lean: 42, shift: 0.55, free: [-0.26, 1.0, 0.28], stepIn: 0.45 },
    finish: { hand: [0.22, 0.9, 0.78], tip: [0.5, -0.05, 0.85], face: [0, 0.75, 0.65], pole: [0.5, -1, 0.15], hip: 0, chest: 0, drop: 0.13, lean: 40, shift: 0.5, free: [-0.26, 1.0, 0.28], stepIn: 0.45 },
    fwd: 0.09,
  },
  block: { // little backswing, no weight shift, ball on the rise, face closed about 30°
    back: { hand: [0.4, 0.95, 0.3], tip: [0.85, 0.2, 0.4], face: [0, -0.58, 1], pole: [0.35, -1, -0.2], hip: 15, chest: 20, drop: 0.09, lean: 25, shift: 0.2, free: [-0.24, 1.02, 0.28] },
    contact: { tip: [0.85, 0.2, 0.45], face: [0, -0.58, 1], pole: [0.35, -1, -0.15], hip: 12, chest: 15, drop: 0.09, lean: 25, shift: 0.15, free: [-0.24, 1.02, 0.28] },
    finish: { hand: [0.3, 1.0, 0.5], tip: [0.8, 0.25, 0.55], face: [0, -0.58, 1], pole: [0.35, -1, -0.1], hip: 10, chest: 10, drop: 0.09, lean: 25, shift: 0.1, free: [-0.24, 1.02, 0.28] },
    fwd: 0.06,
  },
  chop: { // racket to shoulder height with the face open, then forward and down through a falling ball
    back: { hand: [0.45, 1.4, 0.05], tip: [0.55, 0.65, 0.2], face: [0, 0.7, 0.7], pole: [0.6, -0.6, -0.4], hip: 44, chest: 60, drop: 0.11, lean: 20, bend: 4, shift: 0.7, free: [0.0, 1.22, 0.38] },
    contact: { tip: [0.7, 0.1, 0.55], face: [0, 0.7, 0.7], pole: [0.5, -0.9, -0.1], hip: 18, chest: 25, drop: 0.14, lean: 30, shift: 0.3, free: [-0.25, 1.08, 0.28] },
    finish: { hand: [0.24, 0.56, 0.58], tip: [0.5, -0.4, 0.75], face: [0, 0.77, 0.64], pole: [0.5, -1, 0.1], hip: 0, chest: 0, drop: 0.15, lean: 35, shift: -0.2, free: [-0.3, 1.0, 0.12] },
    fwd: 0.14,
  },
  lob: { // far from the table: big upward sweep with the legs, finishing above the head
    back: { hand: [0.5, 0.6, -0.1], tip: [0.5, -0.7, -0.3], face: [0.1, 0.0, 1], pole: [0.3, -1, -0.45], hip: 48, chest: 60, drop: 0.16, lean: 30, shift: 0.75, free: [-0.15, 1.15, 0.32] },
    contact: { tip: [0.75, -0.05, 0.5], face: [0, 0.0, 1], pole: [0.35, -1, -0.2], hip: 10, chest: 10, drop: 0.11, lean: 20, shift: 0.2, free: [-0.3, 1.06, 0.18] },
    finish: { hand: [0.15, 1.86, 0.34], tip: [0.2, 0.9, 0.35], face: [0, -0.35, 1], pole: [0.6, -0.5, 0.2], hip: -20, chest: -30, drop: 0.04, lean: 5, shift: -0.5, free: [-0.34, 1.08, 0.02] },
    fwd: 0.15,
  },
};

const BH: Record<string, StrokeKF> = {
  loop: { // racket drops between the knees, wrist cocked; elbow forward as the pivot, frisbee-like release
    back: { hand: [-0.08, 0.58, 0.16], tip: [-0.55, -0.65, 0.3], face: [0.05, 0.1, 1], pole: [0.75, -0.2, 0.6], hip: -10, chest: -25, drop: 0.12, lean: 35, shift: 0.0, free: [-0.44, 0.98, 0.16] },
    contact: { tip: [-0.7, 0.15, 0.6], face: [0, -0.36, 1], pole: [0.8, -0.2, 0.55], hip: -5, chest: -10, drop: 0.1, lean: 25, shift: 0.1, free: [-0.44, 1.0, 0.14] },
    finish: { hand: [0.22, 1.33, 0.55], tip: [0.15, 0.8, 0.6], face: [0.1, -0.84, 1], pole: [0.9, 0.1, 0.3], hip: 0, chest: 2, drop: 0.07, lean: 20, shift: 0.2, free: [-0.44, 1.02, 0.1] },
    fwd: 0.11,
  },
  drive: {
    back: { hand: [-0.06, 0.82, 0.22], tip: [-0.8, 0.0, 0.4], face: [0.05, 0.09, 1], pole: [0.8, -0.3, 0.5], hip: 0, chest: -10, drop: 0.09, lean: 25, shift: 0.0, free: [-0.42, 1.0, 0.2] },
    contact: { tip: [-0.75, 0.15, 0.6], face: [0, -0.47, 1], pole: [0.8, -0.3, 0.5], hip: 0, chest: -5, drop: 0.09, lean: 25, shift: 0.05, free: [-0.42, 1.0, 0.18] },
    finish: { hand: [0.15, 1.1, 0.68], tip: [-0.2, 0.5, 0.85], face: [0.05, -0.7, 1], pole: [0.9, -0.1, 0.3], hip: 0, chest: 2, drop: 0.09, lean: 25, shift: 0.1, free: [-0.42, 1.0, 0.16] },
    fwd: 0.08,
  },
  smash: {
    back: { hand: [-0.2, 1.3, 0.12], tip: [-0.6, 0.6, 0.3], face: [0.05, -0.1, 1], pole: [0.8, 0.0, 0.5], hip: -10, chest: -25, drop: 0.07, lean: 15, shift: -0.2, free: [-0.44, 1.08, 0.15] },
    contact: { tip: [-0.7, 0.3, 0.6], face: [0, -0.25, 1], pole: [0.8, -0.2, 0.5], hip: 0, chest: 0, drop: 0.08, lean: 20, shift: 0.1, free: [-0.44, 1.02, 0.12] },
    finish: { hand: [0.3, 0.98, 0.6], tip: [0.1, -0.3, 0.95], face: [0.05, -0.8, 0.6], pole: [0.9, -0.2, 0.3], hip: 6, chest: 16, drop: 0.1, lean: 26, shift: 0.3, free: [-0.44, 1.0, 0.1] },
    fwd: 0.1,
  },
  flick: { // banana flick: step in, elbow up and forward, wrist curled so the tip points down, then uncoil
    back: { hand: [-0.06, 0.84, 0.48], tip: [-0.3, -0.75, 0.55], face: [0.25, 0.36, 1], pole: [0.9, 0.1, 0.4], hip: -15, chest: -25, drop: 0.15, lean: 44, shift: 0.45, free: [-0.38, 1.0, 0.26], stepIn: 0.4 },
    contact: { tip: [-0.6, 0.2, 0.75], face: [0, -0.18, 1], pole: [0.9, -0.1, 0.4], hip: -10, chest: -15, drop: 0.14, lean: 40, shift: 0.5, free: [-0.38, 1.0, 0.25], stepIn: 0.42 },
    finish: { hand: [0.2, 1.1, 0.76], tip: [0.1, 0.7, 0.7], face: [0.05, -0.58, 1], pole: [0.9, 0.1, 0.3], hip: -5, chest: -5, drop: 0.12, lean: 35, shift: 0.45, free: [-0.38, 1.0, 0.22], stepIn: 0.42 },
    fwd: 0.07,
  },
  push: {
    back: { hand: [-0.05, 0.95, 0.4], tip: [-0.6, 0.1, 0.75], face: [0, 0.72, 0.7], pole: [0.8, -0.4, 0.4], hip: -5, chest: -10, drop: 0.14, lean: 40, shift: 0.45, free: [-0.38, 1.0, 0.25], stepIn: 0.4 },
    contact: { tip: [-0.55, 0.0, 0.82], face: [0, 0.7, 0.7], pole: [0.8, -0.4, 0.4], hip: 0, chest: -5, drop: 0.14, lean: 42, shift: 0.5, free: [-0.38, 1.0, 0.25], stepIn: 0.42 },
    finish: { hand: [0.05, 0.86, 0.8], tip: [-0.45, -0.05, 0.9], face: [0, 0.72, 0.7], pole: [0.8, -0.4, 0.4], hip: 0, chest: 0, drop: 0.13, lean: 40, shift: 0.5, free: [-0.38, 1.0, 0.25], stepIn: 0.42 },
    fwd: 0.09,
  },
  block: {
    back: { hand: [-0.04, 0.96, 0.34], tip: [-0.85, 0.2, 0.4], face: [0, -0.58, 1], pole: [0.8, -0.3, 0.5], hip: -3, chest: -6, drop: 0.09, lean: 25, shift: 0.0, free: [-0.4, 1.0, 0.24] },
    contact: { tip: [-0.85, 0.2, 0.45], face: [0, -0.58, 1], pole: [0.8, -0.3, 0.5], hip: -2, chest: -3, drop: 0.09, lean: 25, shift: 0.0, free: [-0.4, 1.0, 0.24] },
    finish: { hand: [0.02, 1.0, 0.5], tip: [-0.8, 0.25, 0.55], face: [0, -0.58, 1], pole: [0.8, -0.3, 0.5], hip: 0, chest: 0, drop: 0.09, lean: 25, shift: 0.05, free: [-0.4, 1.0, 0.24] },
    fwd: 0.06,
  },
  chop: { // the backhand-side foot steps back, racket near the free shoulder, face open
    back: { hand: [-0.4, 1.35, 0.05], tip: [-0.55, 0.65, 0.2], face: [0, 0.7, 0.7], pole: [0.6, 0.2, 0.4], hip: -40, chest: -58, drop: 0.11, lean: 20, shift: -0.65, free: [-0.5, 1.08, -0.05] },
    contact: { tip: [-0.7, 0.1, 0.55], face: [0, 0.7, 0.7], pole: [0.8, -0.3, 0.4], hip: -18, chest: -25, drop: 0.14, lean: 30, shift: -0.3, free: [-0.48, 1.02, 0.0] },
    finish: { hand: [0.02, 0.56, 0.58], tip: [-0.5, -0.4, 0.75], face: [0, 0.77, 0.64], pole: [0.9, -0.3, 0.3], hip: 0, chest: 0, drop: 0.15, lean: 35, shift: 0.1, free: [-0.42, 1.0, 0.06] },
    fwd: 0.14,
  },
  lob: {
    back: { hand: [-0.12, 0.6, 0.12], tip: [-0.5, -0.65, 0.4], face: [0.05, 0.1, 1], pole: [0.8, -0.3, 0.5], hip: -10, chest: -22, drop: 0.13, lean: 28, shift: 0.0, free: [-0.44, 0.98, 0.15] },
    contact: { tip: [-0.7, 0.05, 0.6], face: [0, 0.0, 1], pole: [0.8, -0.2, 0.5], hip: -4, chest: -4, drop: 0.1, lean: 20, shift: 0.1, free: [-0.44, 1.02, 0.12] },
    finish: { hand: [0.2, 1.78, 0.42], tip: [0.1, 0.9, 0.4], face: [0.05, -0.35, 1], pole: [0.9, 0.2, 0.3], hip: 4, chest: 10, drop: 0.04, lean: 6, shift: 0.2, free: [-0.44, 1.06, 0.08] },
    fwd: 0.14,
  },
};

/** Serve stances (ITTF Law 2.06: flat open palm, near-vertical toss of at least 16 cm, ball struck while
 *  falling, behind the end line and above the table). Forehand serves are played side-on. */
interface ServeKF { yaw: number; feet: [V, V]; hold: KF; back: KF; contact: KF; finish: KF; wing: Wing }
const SERVE: Record<ServeStyle, ServeKF> = {
  // forehand pendulum: side-on in the backhand corner (chest toward the forehand sideline), left foot in
  // front, elbow up near shoulder height, racket tip down, swinging across the front of the body
  pendulum: {
    yaw: 80, wing: 'fh', feet: [[-0.3, 0, 0.12], [0.3, 0, -0.08]],
    hold: { hand: [0.06, 1.05, 0.3], tip: [0.2, -0.55, 0.8], face: [-0.8, 0.4, 0.2], pole: [0.8, 0.3, -0.4], hip: 0, chest: 4, drop: 0.07, lean: 30, shift: 0.2, free: [-0.2, 1.0, 0.24] },
    back: { hand: [0.12, 1.26, 0.48], tip: [-0.1, -0.95, 0.25], face: [-0.9, 0.35, 0.2], pole: [0.8, 0.6, -0.3], hip: 8, chest: 22, drop: 0.06, lean: 26, bend: 6, shift: 0.55, free: [-0.24, 1.18, 0.24] },
    contact: { tip: [-0.35, -0.85, 0.35], face: [-0.85, 0.45, 0.1], pole: [0.8, 0.5, -0.2], hip: 4, chest: 4, drop: 0.11, lean: 38, shift: 0.3, free: [-0.42, 1.08, 0.0] },
    finish: { hand: [-0.3, 0.96, 0.1], tip: [-0.75, -0.45, 0.4], face: [-0.4, 0.75, 0.45], pole: [0.8, 0.3, 0.1], hip: 0, chest: -6, drop: 0.16, lean: 40, shift: 0.0, free: [-0.42, 1.04, -0.04] },
  },
  // reverse pendulum: same side-on stance, the elbow lifts high and the racket swings away from the body
  reverse: {
    yaw: 70, wing: 'fh', feet: [[-0.3, 0, 0.12], [0.3, 0, -0.08]],
    hold: { hand: [0.02, 1.08, 0.3], tip: [0.1, -0.6, 0.8], face: [0.8, 0.4, 0.2], pole: [0.9, 0.5, -0.2], hip: 0, chest: 2, drop: 0.07, lean: 28, shift: 0.2, free: [-0.2, 1.0, 0.24] },
    back: { hand: [-0.2, 1.2, 0.3], tip: [0.25, -0.95, 0.15], face: [0.9, 0.35, 0.1], pole: [0.9, 0.9, 0.0], hip: -4, chest: -6, drop: 0.07, lean: 28, shift: 0.3, free: [-0.26, 1.18, 0.26] },
    contact: { tip: [0.35, -0.85, 0.35], face: [0.85, 0.45, 0.1], pole: [0.9, 0.8, 0.1], hip: 0, chest: 2, drop: 0.11, lean: 36, shift: 0.35, free: [-0.42, 1.08, 0.02] },
    finish: { hand: [0.3, 1.1, 0.34], tip: [0.75, -0.4, 0.3], face: [0.4, 0.75, 0.45], pole: [0.9, 0.5, -0.1], hip: 6, chest: 12, drop: 0.14, lean: 36, shift: 0.5, free: [-0.42, 1.04, -0.02] },
  },
  // backhand serve: near the middle, racket-side foot in front, racket behind the ball near the free
  // forearm; the upper body winds toward the backhand, then the racket travels under and up across the ball
  backhand: {
    yaw: -18, wing: 'bh', feet: [[-0.27, 0, -0.06], [0.27, 0, 0.1]],
    hold: { hand: [-0.08, 1.0, 0.3], tip: [-0.7, 0.05, 0.6], face: [0.3, 0.7, 0.6], pole: [0.8, -0.2, 0.5], hip: -4, chest: -8, drop: 0.09, lean: 30, shift: 0.0, free: [0.04, 1.0, 0.34] },
    back: { hand: [-0.34, 1.02, 0.2], tip: [-0.75, 0.1, 0.4], face: [0.45, 0.6, 0.5], pole: [0.8, -0.1, 0.4], hip: -12, chest: -30, drop: 0.09, lean: 30, shift: -0.4, free: [0.08, 1.18, 0.36] },
    contact: { tip: [-0.5, -0.05, 0.85], face: [0.6, 0.55, 0.4], pole: [0.8, -0.2, 0.5], hip: -2, chest: -4, drop: 0.11, lean: 32, shift: 0.2, free: [-0.34, 1.05, 0.06] },
    finish: { hand: [0.26, 1.04, 0.36], tip: [0.1, 0.2, 0.95], face: [0.55, 0.6, -0.1], pole: [0.9, 0.0, 0.3], hip: 6, chest: 14, drop: 0.12, lean: 30, shift: 0.45, free: [-0.36, 1.02, 0.08] },
  },
  // tomahawk: fairly square and low, elbow lifted, racket tip up near ear level, brushing down the side of the ball
  tomahawk: {
    yaw: 22, wing: 'fh', feet: [[-0.3, 0, 0.05], [0.3, 0, -0.05]],
    hold: { hand: [0.2, 1.08, 0.24], tip: [0.15, 0.85, 0.5], face: [-0.7, 0.2, 0.6], pole: [0.6, -0.8, -0.2], hip: 0, chest: 4, drop: 0.1, lean: 30, shift: 0.2, free: [-0.16, 1.0, 0.32] },
    back: { hand: [0.14, 1.36, 0.16], tip: [0.05, 0.9, 0.4], face: [0.95, 0.0, 0.25], pole: [0.6, -0.6, -0.3], hip: 6, chest: 12, drop: 0.11, lean: 30, shift: 0.3, free: [-0.24, 1.18, 0.34] },
    contact: { tip: [0.2, 0.85, 0.45], face: [0.9, -0.1, 0.4], pole: [0.6, -0.8, 0.0], hip: 2, chest: 4, drop: 0.14, lean: 34, shift: 0.25, free: [-0.4, 1.08, 0.06] },
    finish: { hand: [0.42, 0.86, 0.3], tip: [0.55, 0.3, 0.75], face: [0.6, -0.4, 0.7], pole: [0.6, -0.8, -0.2], hip: 10, chest: 18, drop: 0.16, lean: 36, shift: 0.55, free: [-0.4, 1.02, 0.02] },
  },
};

export const STROKE_KF = { FH, BH, SERVE, READY };

// ------------------------------------------------------------------ small math helpers (allocation-free)

const DEG = Math.PI / 180;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function rotY(v: V, yawDeg: number, out: THREE.Vector3): THREE.Vector3 {
  const r = yawDeg * DEG, c = Math.cos(r), s = Math.sin(r);
  return out.set(v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c);
}
const lerpV = (a: V, b: V, t: number): V => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
function mixKF(a: KF, b: KF, t: number): KF {
  return {
    hand: lerpV(a.hand ?? READY.hand!, b.hand ?? READY.hand!, t), tip: lerpV(a.tip, b.tip, t), face: lerpV(a.face, b.face, t), pole: lerpV(a.pole, b.pole, t),
    hip: lerp(a.hip, b.hip, t), chest: lerp(a.chest, b.chest, t), drop: lerp(a.drop, b.drop, t), lean: lerp(a.lean, b.lean, t),
    bend: lerp(a.bend ?? 0, b.bend ?? 0, t), shift: lerp(a.shift, b.shift, t), free: lerpV(a.free, b.free, t), stepIn: lerp(a.stepIn ?? 0, b.stepIn ?? 0, t),
  };
}
const cloneKF = (k: KF): KF => mixKF(k, k, 0);

export function strokeKF(stroke: StrokeType, wing: Wing): StrokeKF {
  const tab = wing === 'fh' ? FH : BH;
  return tab[stroke] ?? tab.drive;
}

// ------------------------------------------------------------------ feet

interface Foot { pos: THREE.Vector3; from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; stepping: boolean; yaw: number; fromYaw: number; toYaw: number }
const newFoot = (): Foot => ({ pos: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0, dur: 0.16, stepping: false, yaw: 0, fromYaw: 0, toYaw: 0 });

// ------------------------------------------------------------------ the motion controller

export class Motion {
  private root = new THREE.Vector3();
  private rootInit = false;
  private cur: KF = cloneKF(READY);
  private yaw = 0;              // stance yaw (deg)
  private start: KF | null = null;
  private startYaw = 0;
  private swingRef: Swing | null = null;
  /** contact keyframe of the current swing, with the wrist placed so the blade meets the ball */
  private contactKF: KF | null = null;
  private swingYaw = 0;
  private contactBase: KF | null = null;
  private contactBallW = new THREE.Vector3();
  /** lunge: how far the upper body reaches toward a wide ball (local x/z, m) */
  private lunge = new THREE.Vector3();
  private lungeT = new THREE.Vector3();
  private lastT = 0;
  private feet: [Foot, Foot] = [newFoot(), newFoot()];
  private feetInit = false;
  private F = new THREE.Vector3(); private R = new THREE.Vector3();
  private tossHandY = 0;
  readonly pose: HumanPose;
  /** racket pose (blade centre, handle direction, forehand-rubber normal) in world space */
  readonly racket = { center: new THREE.Vector3(), tip: new THREE.Vector3(), normal: new THREE.Vector3() };

  constructor(public dims: HumanDims, public hand: 1 | -1) {
    const v = () => new THREE.Vector3();
    this.pose = {
      pelvis: v(), chest: v(), head: v(), pelvisFwd: v(), chestFwd: v(), headFwd: v(),
      shoulderL: v(), elbowL: v(), wristL: v(), shoulderR: v(), elbowR: v(), wristR: v(),
      palmL: v(), palmR: v(), handDirL: v(), handDirR: v(),
      hipL: v(), kneeL: v(), ankleL: v(), toeL: v(), hipR: v(), kneeR: v(), ankleR: v(), toeR: v(),
      gripR: this.hand === 1, gripL: this.hand === -1,
    };
  }

  private get s() { return this.dims.height / 1.78; }

  /** local (right-hander, body frame) point -> world */
  private L2W(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.root).addScaledVector(this.R, x * this.hand).addScaledVector(this.F, z).setY(y);
  }
  private D2W(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(0, 0, 0).addScaledVector(this.R, x * this.hand).addScaledVector(this.F, z).setY(y);
  }
  private W2L(p: { x: number; y: number; z: number }, out: THREE.Vector3): THREE.Vector3 {
    const dx = p.x - this.root.x, dz = p.z - this.root.z;
    return out.set((dx * this.R.x + dz * this.R.z) * this.hand, p.y, dx * this.F.x + dz * this.F.z);
  }

  update(a: Athlete, m: MatchEngine, time: number): void {
    const dt = clamp(time - this.lastT, 0, 0.1); this.lastT = time;
    const s = this.s;
    this.F.set(0, 0, -a.side); this.R.set(a.side, 0, 0);

    // root follows the engine; glide over the between-point teleports so the feet can walk there
    const tx = a.pos.x, tz = a.pos.z;
    if (!this.rootInit) { this.root.set(tx, 0, tz); this.rootInit = true; }
    const jump = Math.hypot(this.root.x - tx, this.root.z - tz);
    if (jump > 0.35) { const k = 1 - Math.exp(-dt * 5); this.root.x += (tx - this.root.x) * k; this.root.z += (tz - this.root.z) * k; }
    else this.root.set(tx, 0, tz);

    // ---------------------------------------------------------- target technique pose
    const sw = a.swing;
    const ball = m.ball.p;
    let target: KF = a.side === m.receiver.side && m.phase === 'serveWait' ? RECEIVE : READY;
    let yawT = 0;
    let follow = false; // follow the computed pose exactly (inside a swing) instead of easing toward it
    const isServer = m.server === a && (m.phase === 'serveWait' || m.phase === 'toss' || (sw?.stroke === 'serve'));
    let wing: Wing = 'fh';

    if (sw && sw !== this.swingRef) this.beginSwing(a, m, sw);
    else if (sw && this.contactBase && time <= sw.tContact) this.placeContact();
    if (!sw) { this.swingRef = null; this.lungeT.set(0, 0, 0); }

    if (isServer) {
      const st = SERVE[sw?.stroke === 'serve' && a.serveChoice?.style ? a.serveChoice.style : a.serveStyle];
      yawT = st.yaw; wing = st.wing;
      if (sw && sw.stroke === 'serve') {
        follow = true;
        const { k0, k1, t } = this.phase3(sw, time, st.back, this.contactKF ?? st.contact, st.finish, 0.1);
        target = mixKF(k0, k1, t);
      } else if (m.phase === 'toss') {
        // the toss: the free hand lifts and releases; the racket goes back while the ball rises
        const up = clamp((ball.y - TABLE.H - 0.06) / 0.28, 0, 1);
        target = mixKF(st.hold, st.back, smooth(up));
      } else target = st.hold;
    } else if (sw) {
      wing = sw.wing;
      const kf = strokeKF(sw.stroke, sw.wing);
      follow = true;
      const { k0, k1, t } = this.phase3(sw, time, kf.back, this.contactKF ?? kf.contact, kf.finish, kf.fwd);
      target = mixKF(k0, k1, t);
      yawT = this.swingYaw;
    } else if (a.lastSwing && time - a.lastSwing.tEnd < 0.35) {
      // recovery: from the finish back to the ready position (yaw included)
      const kf = a.lastSwing.stroke === 'serve' ? SERVE[a.serveChoice?.style ?? a.serveStyle].finish : strokeKF(a.lastSwing.stroke, a.lastSwing.wing).finish;
      target = mixKF(kf, READY, smooth((time - a.lastSwing.tEnd) / 0.35));
      wing = a.lastSwing.wing;
    } else if (m.phase === 'rally' && m.lastHitter !== null && m.lastHitter !== a.idx) {
      // preparation ("unit turn"): as the ball approaches, turn and take the racket back for the expected wing
      const prep = this.prepare(a, m, time);
      if (prep) { target = prep.kf; wing = prep.wing; yawT = prep.yaw; }
    }

    // ---------------------------------------------------------- ease toward the target (or follow it)
    if (follow) { this.cur = target; this.yaw = lerp(this.startYaw, yawT, smooth(clamp((time - sw!.t0) / Math.max(0.03, (sw!.tContact - sw!.t0) * 0.6), 0, 1))); }
    else {
      const k = 1 - Math.exp(-dt * 9);
      this.cur = mixKF(this.cur, target, k);
      this.yaw += (yawT - this.yaw) * (1 - Math.exp(-dt * 6));
    }
    const c = this.cur;

    // ---------------------------------------------------------- feet (planted, stepping)
    this.updateFeet(a, m, dt, isServer ? SERVE[a.serveChoice?.style ?? a.serveStyle].feet : null, c);

    // ---------------------------------------------------------- pelvis and trunk
    const P = this.pose, d = this.dims;
    const yawHip = this.yaw + c.hip, yawChest = this.yaw + c.chest;
    rotY([0, 0, 1], yawHip, _a); this.D2W(_a.x, 0, _a.z, P.pelvisFwd).normalize();
    rotY([0, 0, 1], yawChest, _a); this.D2W(_a.x, 0, _a.z, P.chestFwd).normalize();
    // weight shift moves the pelvis over one foot; hips sit back a little as the trunk leans
    const fL = this.feet[0].pos, fR = this.feet[1].pos;
    _b.copy(fL).add(fR).multiplyScalar(0.5);
    _c.copy(fR).sub(fL).multiplyScalar(0.5 * clamp(c.shift, -1, 1) * 0.55); // toward the racket-side foot
    const pelvisXZ = _b.add(_c).lerp(this.root, 0.35);
    // reach for wide balls: the upper body moves toward the ball (a lunge); it eases back afterwards
    this.lunge.lerp(this.lungeT, 1 - Math.exp(-dt * (this.lungeT.lengthSq() > 0 ? 14 : 5)));
    pelvisXZ.addScaledVector(this.R, this.lunge.x * this.hand).addScaledVector(this.F, this.lunge.z);
    // pelvis height: knee bend, limited by what the legs can reach
    let py = d.pelvisY - c.drop * s;
    const legMax = (d.thigh + d.shin) * 0.985;
    for (const f of this.feet) {
      const hx = Math.hypot(f.pos.x - pelvisXZ.x, f.pos.z - pelvisXZ.z) - 0.02;
      const reach = Math.sqrt(Math.max(0.01, legMax * legMax - hx * hx));
      py = Math.min(py, reach + d.ankleY + f.pos.y * 0.5);
    }
    // split step: a small unweighting hop as the opponent strikes, landing ready to move
    const oa = m.athletes[1 - a.idx], opp = oa.swing ?? oa.lastSwing;
    if (opp && m.phase === 'rally') {
      const ts = time - opp.tContact + 0.04;
      if (ts > 0 && ts < 0.24) py += 0.03 * s * Math.sin(Math.PI * ts / 0.16) * (ts < 0.16 ? 1 : -0.35);
    }
    P.pelvis.set(pelvisXZ.x, py, pelvisXZ.z).addScaledVector(P.pelvisFwd, -Math.sin(c.lean * DEG) * 0.06);

    // spine: lean forward along the chest direction, side bend toward the racket side
    const lean = c.lean * DEG, bend = (c.bend ?? 0) * DEG;
    const chestRight = _a.crossVectors(P.chestFwd, UP).normalize();
    _b.copy(UP).multiplyScalar(Math.cos(lean)).addScaledVector(P.chestFwd, Math.sin(lean)).addScaledVector(chestRight, -Math.sin(bend) * this.hand).normalize();
    P.chest.copy(P.pelvis).addScaledVector(_b, d.spine);
    // head: on the neck, facing the ball
    P.head.copy(P.chest).addScaledVector(_b, d.neck * 0.85).addScaledVector(UP, d.neck * 0.15).addScaledVector(P.chestFwd, 0.03 * s);
    // gaze follows the ball, then the head stays still on the contact point through the hit
    const lock = sw && this.contactBase && Math.abs(time - sw.tContact) < 0.13;
    const look = lock ? this.contactBallW : ball;
    _c.set(look.x - P.head.x, look.y - P.head.y, look.z - P.head.z);
    if ((!m.ballVisible && !lock) || _c.lengthSq() < 1e-4) _c.copy(this.F).setY(-0.25);
    _c.normalize();
    // keep the head within a natural range of the chest direction
    const dotC = _c.x * P.chestFwd.x + _c.z * P.chestFwd.z;
    if (dotC < 0.2) _c.lerp(P.chestFwd, clamp((0.2 - dotC) / 0.8, 0, 1)).normalize();
    P.headFwd.copy(_c);

    // ---------------------------------------------------------- arms
    // shoulders sit on the chest line
    const shR = this.hand === 1 ? P.shoulderR : P.shoulderL, shF = this.hand === 1 ? P.shoulderL : P.shoulderR;
    const cr = _a.crossVectors(P.chestFwd, UP).normalize(); // anatomical right in world (when facing chestFwd)
    // racket shoulder is on the forehand side: right for right-handers, left for left-handers
    shR.copy(P.chest).addScaledVector(cr, d.shoulderHalfWidth * this.hand).addScaledVector(UP, -d.shoulderDrop);
    shF.copy(P.chest).addScaledVector(cr, -d.shoulderHalfWidth * this.hand).addScaledVector(UP, -d.shoulderDrop);

    // racket direction and face (stance frame -> world)
    const tipW = this.dirStance(c.tip, this.racket.tip);
    const faceW = this.dirStance(c.face, _c);
    // forehand rubber normal: the hitting face for forehand strokes, the opposite side for backhands
    if (wing === 'bh') faceW.negate();
    faceW.addScaledVector(tipW, -faceW.dot(tipW)).normalize();
    this.racket.normal.copy(faceW);
    const gripToCenter = d.handToGrip + 0.125;

    // wrist target: the keyframed hand, or at contact the point that puts the blade on the ball
    const wristT = this.handStance(c.hand!, _b);
    const wristR = this.hand === 1 ? P.wristR : P.wristL, elbowR = this.hand === 1 ? P.elbowR : P.elbowL;
    this.ik(shR, wristT, d.upperArm, d.forearm, this.dirStance(c.pole, _c), elbowR, wristR);
    const handDirR = this.hand === 1 ? P.handDirR : P.handDirL, palmR = this.hand === 1 ? P.palmR : P.palmL;
    handDirR.copy(tipW); palmR.copy(this.racket.normal);
    this.racket.center.copy(wristR).addScaledVector(tipW, gripToCenter);

    // free arm: balance, or the flat palm that holds and tosses the ball
    const wristF = this.hand === 1 ? P.wristL : P.wristR, elbowF = this.hand === 1 ? P.elbowL : P.elbowR;
    const palmF = this.hand === 1 ? P.palmL : P.palmR, handDirF = this.hand === 1 ? P.handDirL : P.handDirR;
    const freeT = this.handStance(c.free, _d);
    let tossing = false;
    if (m.server === a && (m.phase === 'serveWait' || (m.phase === 'toss' && m.ball.v.y > -0.5 && ball.y < TABLE.H + 0.32))) {
      // hand under the ball; after the release it keeps rising a little, then drops
      tossing = true;
      if (m.phase === 'serveWait') this.tossHandY = ball.y;
      else this.tossHandY = Math.min(ball.y, this.tossHandY + dt * 1.4);
      freeT.set(ball.x, this.tossHandY - 0.035, ball.z);
    }
    const poleF = this.dirLocal(-0.4, -1, -0.2, _a);
    this.ik(shF, freeT, d.upperArm, d.forearm, poleF, elbowF, wristF);
    if (tossing) { palmF.set(0, 1, 0); handDirF.copy(this.F); }
    else { palmF.copy(P.chestFwd).multiplyScalar(-0.3).addScaledVector(this.R, this.hand).normalize(); handDirF.set(0, -1, 0).addScaledVector(P.chestFwd, 0.6).normalize(); }
    P.gripR = this.hand === 1; P.gripL = this.hand === -1;

    // ---------------------------------------------------------- legs
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i];
      const isR = i === 1; // feet[1] is the racket-side foot
      const hip = (isR === (this.hand === 1)) ? P.hipR : P.hipL;
      const knee = (isR === (this.hand === 1)) ? P.kneeR : P.kneeL;
      const ankle = (isR === (this.hand === 1)) ? P.ankleR : P.ankleL;
      const toe = (isR === (this.hand === 1)) ? P.toeR : P.toeL;
      const pr = _a.crossVectors(P.pelvisFwd, UP).normalize();
      hip.copy(P.pelvis).addScaledVector(pr, d.hipHalfWidth * (isR ? this.hand : -this.hand));
      const fy = f.yaw * DEG;
      const footFwd = _c.set(Math.sin(fy), 0, Math.cos(fy));
      this.D2W(footFwd.x, 0, footFwd.z, footFwd).normalize();
      ankle.set(f.pos.x, d.ankleY + f.pos.y, f.pos.z).addScaledVector(footFwd, -0.25 * d.footLen);
      // knees point over the toes (slightly outward)
      _d.copy(footFwd).addScaledVector(UP, 0.15);
      this.ik(hip, ankle, d.thigh, d.shin, _d, knee, ankle);
      toe.copy(ankle).addScaledVector(footFwd, 0.75 * d.footLen).setY(Math.max(0.02, f.pos.y + 0.02));
    }
  }

  /** At the start of a swing: remember the pose we start from and place the contact keyframe on the ball. */
  private beginSwing(a: Athlete, m: MatchEngine, sw: Swing) {
    this.swingRef = sw; this.start = cloneKF(this.cur); this.startYaw = this.yaw;
    const s = this.s, d = this.dims;
    let base: KF, ballW: { x: number; y: number; z: number } | null;
    if (sw.stroke === 'serve') {
      const st = SERVE[a.serveChoice?.style ?? a.serveStyle];
      base = st.contact; this.swingYaw = st.yaw;
      const dtc = Math.max(0, sw.tContact - m.time), b = m.ball;
      ballW = { x: b.p.x + b.v.x * dtc, y: b.p.y + b.v.y * dtc - 0.5 * PHYS.g * dtc * dtc, z: b.p.z + b.v.z * dtc };
    } else {
      base = strokeKF(sw.stroke, sw.wing).contact;
      ballW = sw.aimPoint;
      const lx = ballW ? this.W2L(ballW, _a).x : 0;
      this.swingYaw = clamp(lx * (sw.wing === 'fh' ? 18 : -10), -12, 18);
    }
    if (!ballW) { this.contactKF = null; this.contactBase = null; return; }
    this.contactBase = base;
    this.contactBallW.set(ballW.x, ballW.y, ballW.z);
    this.placeContact();
  }

  /** Contact keyframe relative to where the body is now (the player may still be moving during the swing). */
  private placeContact() {
    const base = this.contactBase!, s = this.s, d = this.dims;
    const ballL = this.W2L(this.contactBallW, new THREE.Vector3());
    // into the stance frame at the swing's yaw (inverse rotation), then back off along the handle
    const wrist = rotY([ballL.x, ballL.y, ballL.z], -this.swingYaw, new THREE.Vector3());
    const tip = new THREE.Vector3(...base.tip).normalize();
    wrist.addScaledVector(tip, -(d.handToGrip + 0.125));
    // lunge if the wrist is beyond the arm's reach from where the racket shoulder will be
    const shoulder = rotY([0.19 * s, d.pelvisY - base.drop * s + d.spine * Math.cos(base.lean * DEG) - d.shoulderDrop, d.spine * Math.sin(base.lean * DEG) - 0.04 * s], base.chest, new THREE.Vector3());
    const off = new THREE.Vector3().subVectors(wrist, shoulder);
    const excess = off.length() - (d.upperArm + d.forearm) * 0.97;
    let drop = base.drop;
    this.lungeT.set(0, 0, 0);
    if (excess > 0) {
      const k = Math.min(excess, 0.5) / (Math.hypot(off.x, off.z) || 1);
      const lv = rotY([off.x * k, 0, off.z * k], this.swingYaw, new THREE.Vector3());
      this.lungeT.set(lv.x, 0, lv.z);
      drop += Math.min(0.08, excess * 0.3); // the body drops a little lower when lunging
    }
    this.contactKF = { ...base, drop, hand: [wrist.x / s, wrist.y / s, wrist.z / s] };
  }

  /** Interpolate back -> contact -> finish over a swing, starting from the pose the player was in. */
  private phase3(sw: Swing, time: number, back: KF, contact: KF, finish: KF, fwd: number): { k0: KF; k1: KF; t: number } {
    const start = this.start ?? READY;
    const pre = Math.max(0.02, sw.tContact - sw.t0);
    const fwdDur = Math.min(fwd, pre * 0.75);
    const tb = sw.tContact - fwdDur;
    if (time < tb) return { k0: start, k1: back, t: smooth(clamp((time - sw.t0) / Math.max(0.01, tb - sw.t0), 0, 1)) };
    if (time <= sw.tContact) {
      // accelerating forward swing (legs/hips start it, the arm whips through)
      const u = clamp((time - tb) / fwdDur, 0, 1);
      return { k0: back, k1: mixKF(contact, contact, 0), t: Math.pow(u, 1.7) };
    }
    const q = clamp((time - sw.tContact) / Math.max(0.05, sw.tEnd - sw.tContact), 0, 1);
    return { k0: contact, k1: finish, t: 1 - Math.pow(1 - q, 2.2) };
  }

  /** Unit turn while the ball comes: which wing, how far into the backswing, toward which ball. */
  private prepare(a: Athlete, m: MatchEngine, time: number): { kf: KF; wing: Wing; yaw: number } | null {
    const win = hitWindow(m, a);
    if (!win || !m.path) return null;
    const i = Math.round((win.i0 + win.i1) / 2);
    const smp = m.path.samples[Math.min(i, m.path.samples.length - 1)];
    if (!smp) return null;
    const tHit = m.pathT0 + i * PHYS.dt;
    const loc = this.W2L(smp.p, _a);
    const wing: Wing = loc.x > -0.08 ? 'fh' : 'bh';
    // expected stroke: backspin and short -> push, high -> smash, else the player's natural attack
    const top = a.read ? a.read.top : 0;
    let stroke: StrokeType = top < -150 && smp.p.y < TABLE.H + 0.25 ? 'push' : smp.p.y > TABLE.H + 0.55 ? 'smash' : 'drive';
    if (a.profile.style === 'chopper' && Math.abs(a.pos.z) > TABLE.halfL + 1.3) stroke = 'chop';
    const amt = smooth(clamp((time - (tHit - 0.75)) / 0.45, 0, 1)) * 0.7;
    return { kf: mixKF(READY, strokeKF(stroke, wing).back, amt), wing, yaw: clamp(loc.x * (wing === 'fh' ? 14 : -8), -10, 14) * amt };
  }

  // stance-frame helpers ----------------------------------------------------------------------
  private handStance(v: V, out: THREE.Vector3): THREE.Vector3 {
    const s = this.s;
    rotY([v[0] * s, v[1] * s, v[2] * s], this.yaw, out);
    return this.L2W(out.x, out.y, out.z, out);
  }
  private dirStance(v: V, out: THREE.Vector3): THREE.Vector3 {
    rotY(v, this.yaw, out);
    return this.D2W(out.x, out.y, out.z, out).normalize();
  }
  private dirLocal(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 { return this.D2W(x, y, z, out).normalize(); }

  /** Two-bone IK: writes the middle joint and the (possibly clamped) end joint. */
  private ik(root: THREE.Vector3, target: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, mid: THREE.Vector3, end: THREE.Vector3) {
    const dx = target.x - root.x, dy = target.y - root.y, dz = target.z - root.z;
    let dist = Math.hypot(dx, dy, dz);
    const max = (l1 + l2) * 0.999;
    const ex = dx / (dist || 1), ey = dy / (dist || 1), ez = dz / (dist || 1);
    dist = clamp(dist, Math.abs(l1 - l2) + 1e-3, max);
    const tx = root.x + ex * dist, ty = root.y + ey * dist, tz = root.z + ez * dist;
    const aa = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const hh = Math.sqrt(Math.max(0, l1 * l1 - aa * aa));
    const pd = pole.x * ex + pole.y * ey + pole.z * ez;
    let px = pole.x - ex * pd, py = pole.y - ey * pd, pz = pole.z - ez * pd;
    const pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
    mid.set(root.x + ex * aa + px * hh, root.y + ey * aa + py * hh, root.z + ez * aa + pz * hh);
    end.set(tx, ty, tz);
  }

  // feet ----------------------------------------------------------------------------------------
  private updateFeet(a: Athlete, m: MatchEngine, dt: number, serveFeet: [V, V] | null, c: KF) {
    const s = this.s;
    const w = 0.32 * s;
    // stance-frame foot targets: shoulder-width-plus, racket-side foot a little back; short balls step in
    const lf: V = serveFeet ? serveFeet[0] : [-w, 0, 0.05 * s];
    const rf: V = serveFeet ? serveFeet[1] : [w, 0, -0.07 * s + (c.stepIn ?? 0) * s];
    const desired = [lf, rf].map((v, i) => { rotY([v[0] * (serveFeet ? s : 1), 0, v[2] * (serveFeet ? s : 1)], this.yaw, i ? _b : _a); return this.L2W(i ? _b.x : _a.x, 0, i ? _b.z : _a.z, new THREE.Vector3()); });
    const footYaw = [this.yaw - 14, this.yaw + 18];
    const vx = a.vel.x, vz = a.vel.z, sp = Math.hypot(vx, vz);
    if (!this.feetInit) {
      this.feetInit = true;
      this.feet.forEach((f, i) => { f.pos.copy(desired[i]); f.yaw = footYaw[i]; });
    }
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], o = this.feet[1 - i];
      if (f.stepping) {
        f.t += dt;
        const u = clamp(f.t / f.dur, 0, 1);
        // the step lands where the body will be, so keep retargeting while in the air
        f.to.copy(desired[i]).addScaledVector(_c.set(vx, 0, vz), Math.max(0, f.dur - f.t) * 0.5);
        f.pos.lerpVectors(f.from, f.to, smooth(u));
        f.pos.y = Math.sin(Math.PI * u) * Math.min(0.08, 0.03 + sp * 0.02);
        f.yaw = lerp(f.fromYaw, footYaw[i], smooth(u));
        if (u >= 1) { f.stepping = false; f.pos.y = 0; }
        continue;
      }
      const err = Math.hypot(f.pos.x - desired[i].x, f.pos.z - desired[i].z);
      const yawErr = Math.abs(f.yaw - footYaw[i]);
      const thresh = sp > 0.3 ? 0.07 : 0.11;
      if ((err > thresh || yawErr > 25) && (!o.stepping || err > 0.35)) {
        // step the foot that is further off first; keep the feet from crossing (side-steps)
        const oErr = Math.hypot(o.pos.x - desired[1 - i].x, o.pos.z - desired[1 - i].z);
        if (!o.stepping && oErr > err + 0.03 && !(m.phase === 'toss')) continue;
        f.stepping = true; f.t = 0; f.from.copy(f.pos); f.fromYaw = f.yaw;
        f.dur = clamp(0.2 - sp * 0.025, 0.11, 0.2);
      }
    }
  }
}

export { DEG };
