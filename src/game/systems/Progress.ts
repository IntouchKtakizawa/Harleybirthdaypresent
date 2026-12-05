// Map completion, discovery, rewards and unlocks — all derived from the save.
//
// Completion per map = 40·locations + 25·roads + 20·activities + 15·secrets,
// each share being the fraction of that map's content done. Totals are summed
// over maps ("completion points") to unlock further maps.
import { save, persist, mapProgress, type MapProgress } from '../save';
import { MAPS, MAP_BY_ID } from '../world/maps';
import type { BuiltMap } from '../world/maps/types';

/** Static content counts per map, remembered once a map has been built
 *  (so the menu can show accurate percentages for maps not loaded now). */
const COUNTS_KEY = 'roadbound-counts-v1';
export interface MapCounts {
  locations: number;
  segments: number;
  activities: number;
  secrets: number;
}
let counts: Record<string, MapCounts> = {};
try {
  counts = JSON.parse(localStorage.getItem(COUNTS_KEY) ?? '{}');
} catch {
  counts = {};
}

export const SEGMENT_LEN = 80; // metres of road per explored segment

export function countsFor(map: BuiltMap): MapCounts {
  let seg = 0;
  for (const t of map.tracks) seg += Math.max(4, Math.round(t.length / SEGMENT_LEN));
  return { locations: map.locations.length, segments: seg, activities: map.activities.length, secrets: map.secrets.length };
}

export function rememberCounts(id: string, c: MapCounts) {
  counts[id] = c;
  try {
    localStorage.setItem(COUNTS_KEY, JSON.stringify(counts));
  } catch {
    /* ignore */
  }
}

export interface Breakdown {
  locations: [number, number];
  roads: [number, number];
  activities: [number, number];
  secrets: [number, number];
  percent: number; // 0..100, integer (floored so 100 means truly everything)
}

export function breakdown(id: string): Breakdown {
  const c = counts[id];
  const p: MapProgress = save.maps[id] ?? mapProgress(id);
  if (!c) return { locations: [p.locations.length, 0], roads: [p.segments.length, 0], activities: [0, 0], secrets: [p.secrets.length, 0], percent: 0 };
  const doneActs = Object.values(p.activities).filter((a) => a.done).length;
  const f = (a: number, b: number) => (b > 0 ? Math.min(1, a / b) : 1);
  const raw = 40 * f(p.locations.length, c.locations) + 25 * f(p.segments.length, c.segments) + 20 * f(doneActs, c.activities) + 15 * f(p.secrets.length, c.secrets);
  return {
    locations: [p.locations.length, c.locations],
    roads: [p.segments.length, c.segments],
    activities: [doneActs, c.activities],
    secrets: [p.secrets.length, c.secrets],
    percent: Math.floor(raw + 1e-6),
  };
}

/** Sum of every map's completion percentage. */
export function totalPoints() {
  let t = 0;
  for (const m of MAPS) t += breakdown(m.id).percent;
  return t;
}

export function isUnlocked(id: string) {
  const m = MAP_BY_ID[id];
  return !!m && totalPoints() >= m.unlock;
}

export function overallPercent() {
  return Math.floor(totalPoints() / MAPS.length);
}

/** Cash wallet. */
export function earn(amount: number) {
  save.cash = Math.max(0, Math.round(save.cash + amount));
  persist();
}
export function spend(amount: number) {
  if (save.cash < amount) return false;
  save.cash -= amount;
  persist();
  return true;
}

/** Map-complete rewards: cash + a unique paint for every map, the golden bike for all. */
export const MAP_REWARD: Record<string, { cash: number; paint: string; paintName: string }> = {
  mountain: { cash: 3000, paint: '#c9473a', paintName: 'Torii Vermilion' },
  countryside: { cash: 3000, paint: '#7aa95c', paintName: 'Rice Field Green' },
  coast: { cash: 3500, paint: '#3fa7b5', paintName: 'Bay Teal' },
  neon: { cash: 4000, paint: '#d1408a', paintName: 'Neon Magenta' },
  lake: { cash: 4000, paint: '#4f78c4', paintName: 'Lake Blue' },
  forest: { cash: 4500, paint: '#3f6b4e', paintName: 'Cedar Green' },
  desert: { cash: 5000, paint: '#d98a3a', paintName: 'Canyon Copper' },
  rain: { cash: 5000, paint: '#5c6b7d', paintName: 'Storm Slate' },
};

/** Paints unlocked by finishing maps (shown in the paint shop). */
export function unlockedPaints() {
  return MAPS.filter((m) => save.maps[m.id]?.rewarded).map((m) => ({ id: m.id, ...MAP_REWARD[m.id] }));
}
