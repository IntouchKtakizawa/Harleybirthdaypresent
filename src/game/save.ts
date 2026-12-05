// Progress, customisation and settings, saved per device in localStorage.

export type Finish = 'gloss' | 'metallic' | 'matte' | 'pearl';
export type Trim = 'chrome' | 'black' | 'bronze';
export type WheelStyle = 'spoke' | 'cast' | 'disc' | 'blade';
export type ExhaustStyle = 'chrome' | 'black' | 'titanium';
export type HeadlightStyle = 'classic' | 'led' | 'quad';
export type Quality = 'low' | 'medium' | 'high';
export type CamPref = 'standard' | 'close' | 'cinematic' | 'first';
export type SubLang = 'both' | 'ja' | 'en';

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

export interface Settings {
  quality: Quality;
  master: number;
  music: number;
  engine: number;
  voice: number;
  subtitles: SubLang;
  cameraShake: boolean;
  musicOn: boolean;
  autoQuality: boolean;
  showFps: boolean;
  cameraDistance: number; // 0.7 .. 1.5 multiplier
  camera: CamPref;
}

export interface SaveData {
  version: 1;
  selectedBike: string;
  custom: Record<string, BikeCustom>;
  chapter: number; // highest unlocked chapter (1-5), 6 = journey complete
  journeyComplete: boolean;
  unlocked49: boolean;
  odometerKm: number;
  achievements: string[];
  collectibles: string[]; // "<world>:<index>"
  hornCount: number;
  photos: number;
  settings: Settings;
  lastWorld: string;
  seenWelcome: boolean;
  radioSponsorHeard: boolean;
  worldsVisited: string[];
}

const KEY = 'harley-birthday-v1';

export const DEFAULT_SETTINGS: Settings = {
  quality: 'medium',
  master: 0.9,
  music: 0.6,
  engine: 0.8,
  voice: 1,
  subtitles: 'both',
  cameraShake: false,
  musicOn: true,
  autoQuality: true,
  showFps: false,
  cameraDistance: 1,
  camera: 'standard',
};

function fresh(): SaveData {
  return {
    version: 1,
    selectedBike: 'street-cruiser',
    custom: {},
    chapter: 1,
    journeyComplete: false,
    unlocked49: false,
    odometerKm: 0,
    achievements: [],
    collectibles: [],
    hornCount: 0,
    photos: 0,
    settings: { ...DEFAULT_SETTINGS },
    lastWorld: 'kyoto',
    seenWelcome: false,
    radioSponsorHeard: false,
    worldsVisited: [],
  };
}

function load(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh();
    const data = JSON.parse(raw) as Partial<SaveData>;
    const base = fresh();
    return {
      ...base,
      ...data,
      settings: { ...base.settings, ...(data.settings ?? {}) },
      custom: { ...(data.custom ?? {}) },
      achievements: Array.isArray(data.achievements) ? data.achievements : [],
      collectibles: Array.isArray(data.collectibles) ? data.collectibles : [],
      worldsVisited: Array.isArray(data.worldsVisited) ? data.worldsVisited : [],
    } as SaveData;
  } catch {
    return fresh();
  }
}

export const save: SaveData = load();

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
