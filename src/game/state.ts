// Persistent settings and save data (localStorage; Electron keeps it in the user profile).

import { Assists } from '../engine/human';
import { CameraMode } from '../render/view';
import { AthleteProfile } from '../engine/types';
import { BrainData } from '../engine/ai';
import type { Tournament } from './career';

export type AssistPreset = 'rookie' | 'club' | 'pro' | 'custom';
export type MatchLength = 'quick' | 'standard' | 'full';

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
  matchLength: MatchLength;
  showControls: boolean;
}

export const ASSIST_PRESETS: Record<Exclude<AssistPreset, 'custom'>, { assists: Assists; tempo: number; spinVision: boolean; showLanding: boolean; label: string; desc: string }> = {
  rookie: { assists: { guide: true, timing: true, read: 'full' }, tempo: 0.6, spinVision: true, showLanding: true, label: 'Rookie', desc: 'Footwork guide on the floor, auto-timing, exact spin read, 60% speed. You always move yourself.' },
  club: { assists: { guide: true, timing: true, read: 'read' }, tempo: 0.72, spinVision: true, showLanding: false, label: 'Club', desc: 'You read the spin (with uncertainty); footwork guide and timing assist on. 72% speed.' },
  pro: { assists: { guide: false, timing: false, read: 'pro' }, tempo: 1.0, spinVision: false, showLanding: false, label: 'Pro', desc: 'Your feet, your timing, your racket angle. Spin is read from the opponent\'s stroke only. Real speed.' },
};

export const defaultSettings = (): Settings => ({
  tempo: 0.72, preset: 'club', assists: { ...ASSIST_PRESETS.club.assists }, camera: 'behind', spinVision: true, showLanding: false,
  volume: 0.8, music: 0.35, voice: true, shadows: true, crowd: 0.8, matchLength: 'standard', showControls: true,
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

export interface SaveData { version: number; settings: Settings; career: Career | null; drills: Record<string, DrillRecord>; quickPlayed: number; savedAt?: number; tutorialDone?: boolean }

const KEY = 'spin-theory-save-v1';

function loadSaveFrom(d: SaveData): SaveData {
  d.settings = { ...defaultSettings(), ...d.settings, assists: { ...defaultSettings().assists, ...(d.settings?.assists ?? {}) } };
  // older saves had an auto-footwork assist; it no longer exists (players always move themselves)
  delete (d.settings.assists as unknown as Record<string, unknown>).footwork;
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
