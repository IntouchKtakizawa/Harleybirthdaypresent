import { useStore, store } from './store';
import { save, persist, type Settings } from '../game/save';

export const yen = (n: number) => '¥' + Math.max(0, Math.round(n)).toLocaleString('en-US');

/** mm:ss.s */
export function fmtTime(s: number) {
  const t = Math.max(0, s);
  const m = Math.floor(t / 60);
  const r = t - m * 60;
  return `${String(m).padStart(2, '0')}:${r.toFixed(1).padStart(4, '0')}`;
}

export const pct = (v: number) => `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`;

/** Re-render when save-derived data changes (cash, progress, upgrades, settings). */
export const useRev = () => useStore((s) => s.rev);

/** Write settings, persist, and notify every reader (HUD tracker, FPS meter …). */
export function setSetting(patch: Partial<Settings>) {
  Object.assign(save.settings, patch);
  persist();
  store.bump();
}

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
