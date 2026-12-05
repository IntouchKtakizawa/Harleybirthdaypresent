// A tiny observable store shared by the Three.js game and the React UI.
import { useSyncExternalStore } from 'react';

export type Screen =
  | 'boot'
  | 'menu' // main menu
  | 'garage' // garage scene (bikes, upgrades, paint)
  | 'maps' // map selection
  | 'settings'
  | 'controls'
  | 'credits'
  | 'loading'
  | 'play' // in the world (riding, walking or crashing; see hud.mode)
  | 'paused'
  | 'mapView' // full map overview + progress (from pause or Tab)
  | 'photo'
  | 'shop' // workshop / café / vending overlay in the world
  | 'dialog'; // NPC conversation / notice board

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
  kind: 'achievement' | 'info' | 'discovery' | 'collectible' | 'reward' | 'warning';
}

/** The tracked objective shown in the HUD (and its marker). */
export interface Objective {
  title: string; // "Time trial · Cedar Sprint"
  detail: string; // "Gate 3 / 8 · 00:42.1"
  distance?: number; // metres to marker
  timer?: number; // seconds (course / delivery)
}

export interface HudState {
  mode: 'ride' | 'walk' | 'crash';
  speed: number; // km/h
  rpm: number;
  redline: number;
  gear: number | 'N' | 'R';
  gearbox: 'A' | 'M';
  limiter: boolean;
  clutch: boolean;
  fuel: number; // 0..1
  damage: number; // 0..1
  odometer: number;
  engineOn: boolean;
  headlights: boolean;
  braking: boolean;
  indicator: -1 | 0 | 1;
  indicatorBlink: boolean;
  camera: string;
  mapName: string;
  timeOfDay: string;
  weather: string;
  completion: number; // 0..100 current map
  cash: number;
  sprint: boolean;
}

export interface Prompt {
  key: string; // "F"
  text: string; // "Refuel at Pump 2"
}

export interface ShopState {
  kind: 'workshop' | 'cafe' | 'vending' | 'fuel';
  title: string;
  locationId?: string;
}

export interface DialogState {
  name: string;
  lines: string[];
  index: number;
}

export interface UIState {
  screen: Screen;
  prevScreen: Screen;
  loadingText: string;
  loadingProgress: number;
  subtitle: Subtitle | null;
  toasts: Toast[];
  objective: Objective | null;
  prompt: Prompt | null;
  hint: string | null;
  hud: HudState;
  musicTrack: { title: string; mood: string; playing: boolean; index: number };
  garageIndex: number;
  garageMode: 'showroom' | 'walk' | 'customize' | 'upgrade';
  /** Big centered banner for discoveries / map complete. */
  banner: { title: string; sub: string; key: number } | null;
  shop: ShopState | null;
  dialog: DialogState | null;
  photoFilter: string;
  started: boolean;
  fps: number;
  resScale: number;
  /** Bumped when save-derived data (progress, cash, upgrades) changes. */
  rev: number;
}

const initial: UIState = {
  screen: 'boot',
  prevScreen: 'boot',
  loadingText: '',
  loadingProgress: 0,
  subtitle: null,
  toasts: [],
  objective: null,
  prompt: null,
  hint: null,
  hud: {
    mode: 'ride',
    speed: 0,
    rpm: 0,
    redline: 5600,
    gear: 'N',
    gearbox: 'A',
    limiter: false,
    clutch: false,
    fuel: 1,
    damage: 0,
    odometer: 0,
    engineOn: false,
    headlights: true,
    braking: false,
    indicator: 0,
    indicatorBlink: false,
    camera: 'Chase',
    mapName: '',
    timeOfDay: '',
    weather: '',
    completion: 0,
    cash: 0,
    sprint: false,
  },
  musicTrack: { title: '', mood: '', playing: false, index: 0 },
  garageIndex: 0,
  garageMode: 'showroom',
  banner: null,
  shop: null,
  dialog: null,
  photoFilter: 'none',
  started: false,
  fps: 0,
  resScale: 1,
  rev: 0,
};

let state: UIState = initial;
const listeners = new Set<() => void>();

export const store = {
  get: () => state,
  set(patch: Partial<UIState>) {
    if (patch.screen && patch.screen !== state.screen) patch = { prevScreen: state.screen, ...patch };
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  },
  setHud(patch: Partial<HudState>) {
    let changed = false;
    for (const k in patch) {
      if ((patch as Record<string, unknown>)[k] !== (state.hud as unknown as Record<string, unknown>)[k]) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    state = { ...state, hud: { ...state.hud, ...patch } };
    listeners.forEach((l) => l());
  },
  /** Signal that save-derived data changed (progress, cash, upgrades). */
  bump() {
    state = { ...state, rev: state.rev + 1 };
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

let bannerKey = 1;
export function showBanner(title: string, sub: string, ms = 3600) {
  const key = bannerKey++;
  store.set({ banner: { title, sub, key } });
  setTimeout(() => {
    if (store.get().banner?.key === key) store.set({ banner: null });
  }, ms);
}

export function useStore<T>(sel: (s: UIState) => T): T {
  return useSyncExternalStore(store.subscribe, () => sel(store.get()));
}
