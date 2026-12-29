import type { AiLevel } from '../ai';
import { PRESETS } from '../engine';

export type Speed = 'slow' | 'normal' | 'fast';

export interface Settings {
  rulesCode: string;
  presetId: string | null;
  aiLevels: AiLevel[]; // index = seat (seat 0 is you; ignored)
  speed: Speed;
  crt: boolean;
  sound: boolean;
  reducedMotion: boolean;
  tooltips: boolean;
}

export interface RoleRecord {
  w: number;
  l: number;
}

export interface Stats {
  hands: number;
  money: number;
  declarer: RoleRecord;
  friend: RoleRecord;
  defense: RoleRecord;
  /** Money after each hand of the current/last match, for the chart. */
  timeline: number[];
  best: number;
}

const prefersReduced = (() => {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
})();

export const DEFAULT_SETTINGS: Settings = {
  rulesCode: PRESETS[0].code,
  presetId: PRESETS[0].id,
  aiLevels: ['normal', 'normal', 'normal', 'normal', 'normal', 'normal'],
  speed: 'normal',
  crt: true,
  sound: true,
  reducedMotion: prefersReduced,
  tooltips: true,
};

export const EMPTY_STATS: Stats = {
  hands: 0,
  money: 0,
  declarer: { w: 0, l: 0 },
  friend: { w: 0, l: 0 },
  defense: { w: 0, l: 0 },
  timeline: [],
  best: 0,
};

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: keep running without persistence */
  }
}

export const loadSettings = () => load('mighty.settings', DEFAULT_SETTINGS);
export const saveSettings = (s: Settings) => save('mighty.settings', s);
export const loadStats = () => load('mighty.stats', EMPTY_STATS);
export const saveStats = (s: Stats) => save('mighty.stats', s);
