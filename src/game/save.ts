// Progress, customisation and settings, saved per device in localStorage.
// Roadbound uses a fresh key; only settings are carried over from the old game.

export type Finish = 'gloss' | 'metallic' | 'matte' | 'pearl';
export type Trim = 'chrome' | 'black' | 'bronze';
export type WheelStyle = 'spoke' | 'cast' | 'disc' | 'blade';
export type ExhaustStyle = 'chrome' | 'black' | 'titanium';
export type HeadlightStyle = 'classic' | 'led' | 'quad';
export type Quality = 'low' | 'medium' | 'high';
export type CamPref = 'standard' | 'close' | 'cinematic' | 'first';
export type SubLang = 'both' | 'ja' | 'en';
export type HandlingPreset = 'arcade' | 'sim';
export type Gearbox = 'auto' | 'manual';

export interface BikeCustom {
  color: string;
  finish: Finish;
  trim: Trim;
  wheels: WheelStyle;
  headlight: HeadlightStyle;
  exhaust: ExhaustStyle;
  luggage: boolean;
  plate: string;
}

export type UpgradeKey = 'engine' | 'brakes' | 'suspension' | 'steering' | 'tyres' | 'exhaust';
export type Upgrades = Record<UpgradeKey, number>; // 0..3

export interface Settings {
  quality: Quality;
  master: number;
  music: number;
  engine: number; // motorcycle volume
  sfx: number; // interface + world effects
  voice: number;
  subtitles: SubLang;
  cameraShake: boolean;
  musicOn: boolean;
  autoQuality: boolean;
  showFps: boolean;
  cameraDistance: number; // 0.7 .. 1.5 multiplier
  camera: CamPref;
  handling: HandlingPreset;
  steering: number; // sensitivity 0.5 .. 1.5
  gearbox: Gearbox;
  clutchAssist: boolean;
  markers: boolean; // objective markers in the world + minimap
  tracker: boolean; // mission tracker panel
  mouseSens: number; // walking camera 0.5 .. 2
}

export interface ActivityProgress {
  done: boolean;
  best?: number; // seconds (courses)
  medal?: 'gold' | 'silver' | 'bronze';
}

export interface MapProgress {
  visited: boolean;
  locations: string[];
  segments: number[]; // explored road segment indices
  activities: Record<string, ActivityProgress>;
  secrets: string[];
  rewarded: boolean;
}

export interface SaveData {
  version: 2;
  started: boolean;
  selectedBike: string;
  owned: string[];
  custom: Record<string, BikeCustom>;
  upgrades: Record<string, Upgrades>;
  damage: Record<string, number>; // 0..1 per bike
  fuel: Record<string, number>; // 0..1 per bike
  cash: number;
  maps: Record<string, MapProgress>;
  lastMap: string;
  lastSpot: { map: string; x: number; z: number; heading: number } | null;
  odometerKm: number;
  achievements: string[];
  stats: { crashes: number; photos: number; horn: number; deliveries: number; refuels: number; topKmh: number };
  settings: Settings;
  seenTutorial: boolean;
}

const KEY = 'roadbound-v1';
const OLD_KEY = 'harley-birthday-v1'; // previous game's key: only its settings are carried over

export const DEFAULT_SETTINGS: Settings = {
  quality: 'medium',
  master: 0.9,
  music: 0.55,
  engine: 0.85,
  sfx: 0.8,
  voice: 1,
  subtitles: 'both',
  cameraShake: true,
  musicOn: true,
  autoQuality: true,
  showFps: false,
  cameraDistance: 1,
  camera: 'standard',
  handling: 'arcade',
  steering: 1,
  gearbox: 'auto',
  clutchAssist: true,
  markers: true,
  tracker: true,
  mouseSens: 1,
};

export const NO_UPGRADES: Upgrades = { engine: 0, brakes: 0, suspension: 0, steering: 0, tyres: 0, exhaust: 0 };

export function freshMapProgress(): MapProgress {
  return { visited: false, locations: [], segments: [], activities: {}, secrets: [], rewarded: false };
}

function fresh(): SaveData {
  return {
    version: 2,
    started: false,
    selectedBike: 'street-cruiser',
    owned: ['street-cruiser', 'heritage-kyoto'],
    custom: {},
    upgrades: {},
    damage: {},
    fuel: {},
    cash: 1500,
    maps: {},
    lastMap: 'mountain',
    lastSpot: null,
    odometerKm: 0,
    achievements: [],
    stats: { crashes: 0, photos: 0, horn: 0, deliveries: 0, refuels: 0, topKmh: 0 },
    settings: { ...DEFAULT_SETTINGS },
    seenTutorial: false,
  };
}

function load(): SaveData {
  const base = fresh();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      // carry over only settings from the old game
      const old = localStorage.getItem(OLD_KEY);
      if (old) {
        const o = JSON.parse(old) as { settings?: Partial<Settings> };
        base.settings = { ...base.settings, ...(o.settings ?? {}) };
      }
      return base;
    }
    const data = JSON.parse(raw) as Partial<SaveData>;
    return {
      ...base,
      ...data,
      version: 2,
      settings: { ...base.settings, ...(data.settings ?? {}) },
      stats: { ...base.stats, ...(data.stats ?? {}) },
      custom: { ...(data.custom ?? {}) },
      upgrades: { ...(data.upgrades ?? {}) },
      damage: { ...(data.damage ?? {}) },
      fuel: { ...(data.fuel ?? {}) },
      maps: { ...(data.maps ?? {}) },
      owned: Array.isArray(data.owned) && data.owned.length ? data.owned : base.owned,
      achievements: Array.isArray(data.achievements) ? data.achievements : [],
    } as SaveData;
  } catch {
    return base;
  }
}

export const save: SaveData = load();

export function mapProgress(id: string): MapProgress {
  let m = save.maps[id];
  if (!m) {
    m = freshMapProgress();
    save.maps[id] = m;
  } else {
    const f = freshMapProgress();
    m.locations ??= f.locations;
    m.segments ??= f.segments;
    m.activities ??= f.activities;
    m.secrets ??= f.secrets;
  }
  return m;
}

export function upgradesOf(bike: string): Upgrades {
  return { ...NO_UPGRADES, ...(save.upgrades[bike] ?? {}) };
}

let timer: number | undefined;
export function persist(immediate = false) {
  const write = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(save));
    } catch {
      /* storage full or blocked: the game still runs */
    }
  };
  if (immediate) {
    write();
    return;
  }
  if (timer) clearTimeout(timer);
  timer = window.setTimeout(write, 400);
}

/** New game: wipe progress, keep settings. */
export function resetProgress() {
  const keepSettings = save.settings;
  Object.assign(save, fresh(), { settings: keepSettings });
  persist(true);
}

// Autosave every 20 s and when the tab hides.
setInterval(() => persist(true), 20000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) persist(true);
});
window.addEventListener('beforeunload', () => persist(true));
