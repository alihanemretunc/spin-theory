// Persistent settings and save data (localStorage; Electron keeps it in the user profile).

import { Assists, ControlMode } from '../engine/human';
import { CameraMode } from '../render/view';
import { AthleteProfile } from '../engine/types';
import { BrainData } from '../engine/ai';
import type { Tournament } from './career';
import type { QuickMeeting } from './h2h';

export type AssistPreset = 'easy' | 'normal' | 'pro' | 'custom';

export interface Settings {
  tempo: number;               // 0.55 .. 1.0 game speed
  preset: AssistPreset;
  assists: Assists;
  camera: CameraMode;
  spinVision: boolean;
  showLanding: boolean;
  volume: number;
  music: number;
  voice: boolean;
  shadows: boolean;
  crowd: number;
  showControls: boolean;
}

export const ASSIST_PRESETS: Record<Exclude<AssistPreset, 'custom'>, { assists: Assists; tempo: number; spinVision: boolean; showLanding: boolean; label: string; desc: string }> = {
  easy: { assists: { mode: 'easy', guide: true, timing: true, read: 'full' }, tempo: 0.62, spinVision: true, showLanding: true, label: 'Easy', desc: 'Two decisions: A / D runs to the ball, ← ↑ → hits left, middle or right. Slower ball, big margin for error.' },
  normal: { assists: { mode: 'normal', guide: true, timing: true, read: 'read' }, tempo: 0.72, spinVision: true, showLanding: true, label: 'Normal', desc: 'Same simple keys, faster ball, less help. You have to be in the right place.' },
  pro: { assists: { mode: 'pro', guide: false, timing: false, read: 'pro' }, tempo: 1.0, spinVision: false, showLanding: false, label: 'Pro', desc: 'Everything by hand: free movement, eight strokes, exact mouse aim, timing and racket angle. Real speed.' },
};

/** Opponents hit a little softer on the guided settings, so there is time to think. */
export const PACE: Record<ControlMode, number> = { easy: 0.35, normal: 0.65, pro: 1 };
/** ... and make a beginner's mistakes from time to time. */
export const GENTLE: Record<ControlMode, number> = { easy: 1, normal: 0.2, pro: 0 };

export const defaultSettings = (): Settings => ({
  tempo: ASSIST_PRESETS.easy.tempo, preset: 'easy', assists: { ...ASSIST_PRESETS.easy.assists }, camera: 'behind', spinVision: true, showLanding: true,
  volume: 0.8, music: 0.35, voice: true, shadows: true, crowd: 0.8, showControls: true,
});

export interface DrillRecord { best: number; history: { t: number; score: number }[] }

export interface Career {
  player: AthleteProfile;
  xp: number; level: number; attrPoints: number; money: number; energy: number;
  week: number; season: number;
  rankingResults: { week: number; points: number; event: string }[];   // absolute week index
  ratingHistory: { week: number; rating: number; rank: number }[];
  h2h: Record<string, { w: number; l: number }>;
  rivalBrain: BrainData;
  flags: Record<string, boolean>;
  owned: string[];
  matchLog: MatchLogEntry[];
  npcPoints: Record<string, { week: number; points: number }[]>;
  npcRating: Record<string, number>;
  lastEvent?: string;
  pendingStory?: string;
  difficulty: number;         // AI level multiplier chosen at career start
  attrProgress: Record<string, number>;
  tournament: Tournament | null;
}

export interface MatchLogEntry {
  week: number; opp: string; oppName: string; won: boolean; score: string; event: string;
  pointsWon: number; pointsPlayed: number; servePct: number; recvPct: number; winners: number; errors: number; avgRally: number; readErr: number;
}

export interface SaveData { version: number; settings: Settings; career: Career | null; drills: Record<string, DrillRecord>; quickPlayed: number; savedAt?: number; tutorialDone?: boolean; quickLog?: QuickMeeting[] }

const KEY = 'spin-theory-save-v1';

function loadSaveFrom(d: SaveData): SaveData {
  const raw = d.settings?.assists as Partial<Assists> | undefined;
  d.settings = { ...defaultSettings(), ...d.settings, assists: { ...defaultSettings().assists, ...(d.settings?.assists ?? {}) } };
  // saves from before the simplified controls (rookie / club / pro presets) start on Easy once
  if (!raw?.mode) {
    const e = ASSIST_PRESETS.easy;
    d.settings.preset = 'easy'; d.settings.assists = { ...e.assists }; d.settings.tempo = e.tempo; d.settings.spinVision = e.spinVision; d.settings.showLanding = e.showLanding;
  }
  // older saves had an auto-footwork assist; it no longer exists (players always move themselves)
  // and helpers that moved or swung without input: gone for good
  for (const k of ['footwork', 'autoReturn', 'recover']) delete (d.settings.assists as unknown as Record<string, unknown>)[k];
  d.drills ??= {};
  d.quickPlayed ??= 0;
  return d;
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return loadSaveFrom(JSON.parse(raw) as SaveData);
  } catch { /* corrupted or unavailable storage: start fresh */ }
  return { version: 1, settings: defaultSettings(), career: null, drills: {}, quickPlayed: 0 };
}

let saveListener: ((d: SaveData) => void) | null = null;
/** Called after every local save (the cloud mirror subscribes here). */
export function onSaveWritten(fn: (d: SaveData) => void) { saveListener = fn; }

export function writeSave(d: SaveData, stamp = true) {
  if (stamp) d.savedAt = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage full or unavailable */ }
  if (stamp) saveListener?.(d);
}

/** Replace the live save in place (every screen holds a reference to `save`). */
export function adoptSave(d: SaveData) {
  const fresh = { ...loadSaveFrom(d) };
  for (const k of Object.keys(save) as (keyof SaveData)[]) delete (save as unknown as Record<string, unknown>)[k];
  Object.assign(save, fresh);
  writeSave(save, false);
}

export const save: SaveData = loadSave();
export const persist = () => writeSave(save);
