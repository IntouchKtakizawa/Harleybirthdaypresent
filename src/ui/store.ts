// A tiny observable store shared by the Three.js game and the React UI.
import { useSyncExternalStore } from 'react';

export type Screen =
  | 'boot'
  | 'menu'
  | 'garage'
  | 'worlds'
  | 'journey'
  | 'settings'
  | 'credits'
  | 'loading'
  | 'ride'
  | 'paused'
  | 'photo'
  | 'chapterClear'
  | 'finale';

export interface Subtitle {
  key: number;
  speaker: string;
  ja: string;
  en: string;
}

export interface Toast {
  key: number;
  title: string;
  body: string;
  kind: 'achievement' | 'info' | 'checkpoint' | 'collectible';
}

export interface MissionState {
  chapterTitle: string;
  objective: string;
  progress: string;
}

export interface HudState {
  speed: number; // km/h
  rpm: number;
  gear: number | 'N' | 'R';
  odometer: number; // km, lifetime
  trip: number; // km, this ride
  engineOn: boolean;
  headlights: boolean;
  parking: boolean;
  braking: boolean;
  indicator: -1 | 0 | 1;
  indicatorBlink: boolean;
  camera: string;
  worldName: string;
  timeOfDay: string;
  weather: string;
}

export interface UIState {
  screen: Screen;
  prevScreen: Screen;
  loadingText: string;
  loadingProgress: number;
  subtitle: Subtitle | null;
  toasts: Toast[];
  mission: MissionState | null;
  hud: HudState;
  musicTrack: { title: string; mood: string; playing: boolean; index: number };
  garageIndex: number;
  garageMode: 'showroom' | 'walk' | 'customize';
  hint: string | null;
  chapterCard: { ja: string; en: string } | null;
  finaleStage: number;
  doorOpen: boolean;
  photoFilter: string;
  started: boolean;
  fps: number;
  resScale: number;
}

const initial: UIState = {
  screen: 'boot',
  prevScreen: 'boot',
  loadingText: '',
  loadingProgress: 0,
  subtitle: null,
  toasts: [],
  mission: null,
  hud: {
    speed: 0,
    rpm: 0,
    gear: 'N',
    odometer: 0,
    trip: 0,
    engineOn: false,
    headlights: true,
    parking: false,
    braking: false,
    indicator: 0,
    indicatorBlink: false,
    camera: 'Chase',
    worldName: '',
    timeOfDay: '',
    weather: '',
  },
  musicTrack: { title: '', mood: '', playing: false, index: 0 },
  garageIndex: 0,
  garageMode: 'showroom',
  hint: null,
  chapterCard: null,
  finaleStage: 0,
  doorOpen: false,
  photoFilter: 'none',
  started: false,
  fps: 0,
  resScale: 1,
};

let state: UIState = initial;
const listeners = new Set<() => void>();

export const store = {
  get: () => state,
  set(patch: Partial<UIState>) {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  },
  setHud(patch: Partial<HudState>) {
    state = { ...state, hud: { ...state.hud, ...patch } };
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

let toastKey = 1;
export function pushToast(t: Omit<Toast, 'key'>, ms = 4200) {
  const toast = { ...t, key: toastKey++ };
  store.set({ toasts: [...store.get().toasts, toast].slice(-4) });
  setTimeout(() => {
    store.set({ toasts: store.get().toasts.filter((x) => x.key !== toast.key) });
  }, ms);
}

export function useStore<T>(sel: (s: UIState) => T): T {
  return useSyncExternalStore(store.subscribe, () => sel(store.get()));
}
