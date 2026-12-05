// Menu focus navigation shared by keyboard, mouse and gamepad.
//
// - The game emits navUp/navDown/navLeft/navRight/navOk/navBack (arrows, Enter,
//   Escape, and the D-pad / left stick / A / B while a menu is up).
// - Focus moves spatially among the buttons inside the top-most `[data-nav-root]`.
// - An element with `data-nav-adjust` (our sliders) receives left/right as a
//   `navadjust` CustomEvent (detail -1 / +1) instead of moving focus.
// - Escape is pressed once but emitted twice (`pause` then `navBack`). The game
//   already handles Escape on play / pause / overlays, so keyboard Escape is
//   ignored here on those screens; gamepad B (which only emits navBack) still
//   works everywhere. Sub-views registered with `intercept` swallow Escape first.
import { useEffect, useRef } from 'react';
import { input } from '../game/input';
import { store, type Screen } from './store';

type Dir = 'up' | 'down' | 'left' | 'right';

/** Screens where the game itself reacts to Escape (pause / resume / close overlay). */
const GAME_ESC: ReadonlySet<Screen> = new Set<Screen>(['play', 'paused', 'mapView', 'shop', 'dialog', 'photo']);
/** Screens with no menu focus (arrows steer the bike there). */
const NAV_OFF: ReadonlySet<Screen> = new Set<Screen>(['play', 'loading', 'boot']);

const FOCUSABLE = 'button:not([disabled]), [data-nav]:not([disabled]), input[type="text"]';

interface BackEntry {
  fn: () => void;
  intercept: boolean;
}
const backStack: BackEntry[] = [];

let lastKey: { code: string; screen: Screen } | null = null;
let clearKey = 0;

function setInputMode(m: 'nav' | 'pointer') {
  const d = document.documentElement.dataset;
  if (d.input !== m) d.input = m;
}

function scope(): HTMLElement | null {
  const roots = document.querySelectorAll<HTMLElement>('[data-nav-root]');
  return roots.length ? roots[roots.length - 1] : null;
}

function visible(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function focusables(root = scope()): HTMLElement[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.closest('[data-nav-skip]') && visible(el));
}

function current(): HTMLElement | null {
  const a = document.activeElement as HTMLElement | null;
  const root = scope();
  return a && root && a !== root && root.contains(a) ? a : null;
}

function focusEl(el: HTMLElement | null | undefined) {
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** Focus the screen's `[data-autofocus]` element, or its first focusable. */
export function focusFirst() {
  const root = scope();
  if (!root) return;
  const pref = root.querySelector<HTMLElement>('[data-autofocus]:not([disabled])');
  focusEl(pref && visible(pref) ? pref : focusables(root)[0]);
}

function gap(a0: number, a1: number, b0: number, b1: number) {
  if (b1 < a0) return a0 - b1;
  if (b0 > a1) return b0 - a1;
  return 0;
}

export function move(dir: Dir) {
  const cur = current();
  if (!cur) return focusFirst();
  if ((dir === 'left' || dir === 'right') && cur.hasAttribute('data-nav-adjust')) {
    cur.dispatchEvent(new CustomEvent<number>('navadjust', { detail: dir === 'left' ? -1 : 1 }));
    return;
  }
  const a = cur.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of focusables()) {
    if (el === cur) continue;
    const b = el.getBoundingClientRect();
    const bx = b.left + b.width / 2;
    const by = b.top + b.height / 2;
    let primary: number;
    let cross: number;
    if (dir === 'down' || dir === 'up') {
      primary = dir === 'down' ? by - ay : ay - by;
      if (primary <= 4) continue;
      cross = gap(a.left, a.right, b.left, b.right);
      primary = dir === 'down' ? Math.max(0, b.top - a.bottom) + primary * 0.25 : Math.max(0, a.top - b.bottom) + primary * 0.25;
      cross = cross * 2.5 + Math.abs(bx - ax) * 0.08;
    } else {
      primary = dir === 'right' ? bx - ax : ax - bx;
      if (primary <= 4) continue;
      cross = gap(a.top, a.bottom, b.top, b.bottom);
      primary = dir === 'right' ? Math.max(0, b.left - a.right) + primary * 0.25 : Math.max(0, a.left - b.right) + primary * 0.25;
      cross = cross * 3 + Math.abs(by - ay) * 0.08;
    }
    const score = primary + cross;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  if (best) focusEl(best);
}

function topBack(): BackEntry | undefined {
  for (let i = backStack.length - 1; i >= 0; i--) if (backStack[i].intercept) return backStack[i];
  return backStack[backStack.length - 1];
}

/** Register the current screen's (or sub-view's) back action. `intercept`
 *  entries win over normal ones and also swallow keyboard Escape before the game sees it. */
export function useBack(fn: (() => void) | null, intercept = false) {
  const ref = useRef(fn);
  ref.current = fn;
  const enabled = fn !== null;
  useEffect(() => {
    if (!enabled) return;
    const e: BackEntry = { fn: () => ref.current?.(), intercept };
    backStack.push(e);
    return () => {
      const i = backStack.indexOf(e);
      if (i >= 0) backStack.splice(i, 1);
    };
  }, [enabled, intercept]);
}

/** Focus the first element of a sub-view when it mounts (or when `key` changes). */
export function useAutoFocus(key: unknown) {
  useEffect(() => {
    const id = requestAnimationFrame(() => focusFirst());
    return () => cancelAnimationFrame(id);
  }, [key]);
}

/** Last chosen button per screen, so "Back" lands where you left. */
const memo = new Map<Screen, number>();
const MEMO: ReadonlySet<Screen> = new Set<Screen>(['menu', 'maps', 'garage']);

/** Called by App whenever the screen changes. */
export function onScreen(screen: Screen) {
  if (NAV_OFF.has(screen)) {
    (document.activeElement as HTMLElement | null)?.blur?.();
    return;
  }
  requestAnimationFrame(() => {
    const i = memo.get(screen);
    const list = i !== undefined ? focusables() : [];
    if (i !== undefined && list[i]) focusEl(list[i]);
    else focusFirst();
  });
}

/** Install the global listeners. Returns a disposer (used by App's effect, so
 *  hot reloads and remounts never stack duplicate handlers). */
export function installNav(): () => void {
  const off: (() => void)[] = [];
  const listen = <K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void, opts: AddEventListenerOptions | boolean) => {
    window.addEventListener(type, fn, opts);
    off.push(() => window.removeEventListener(type, fn, opts));
  };

  // Capture phase: runs before input.ts (bubble), so we know which key produced an action.
  listen(
    'keydown',
    (e) => {
      lastKey = { code: e.code, screen: store.get().screen };
      clearTimeout(clearKey);
      clearKey = window.setTimeout(() => (lastKey = null), 0);
      if (e.code.startsWith('Arrow') || e.code === 'Enter' || e.code === 'Tab') setInputMode('nav');

      const top = topBack();
      if (e.code === 'Escape' && top?.intercept && !e.repeat) {
        e.stopPropagation();
        e.preventDefault();
        top.fn();
        return;
      }
      // Text fields swallow keys in input.ts; let arrows / Enter / Escape leave them.
      const t = e.target as HTMLElement | null;
      if (t instanceof HTMLInputElement && t.type === 'text') {
        if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
          e.preventDefault();
          move(e.code === 'ArrowUp' ? 'up' : 'down');
        } else if (e.code === 'Enter' || e.code === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          const before = document.activeElement;
          move('down');
          if (document.activeElement === before) t.blur();
        }
      }
    },
    true,
  );
  listen(
    'click',
    (e) => {
      const btn = (e.target as HTMLElement | null)?.closest?.('button');
      if (!btn) return;
      const i = focusables().indexOf(btn as HTMLElement);
      const s = store.get().screen;
      if (i >= 0 && MEMO.has(s)) memo.set(s, i);
    },
    true,
  );
  listen('pointermove', () => setInputMode('pointer'), { passive: true });
  listen('pointerdown', () => setInputMode('pointer'), { passive: true });

  const navOn = () => !NAV_OFF.has(store.get().screen);
  const fromKey = (code: string) => lastKey !== null && lastKey.code === code;

  const dirs: [Parameters<typeof input.on>[0], Dir][] = [
    ['navUp', 'up'],
    ['navDown', 'down'],
    ['navLeft', 'left'],
    ['navRight', 'right'],
  ];
  for (const [action, dir] of dirs) {
    off.push(
      input.on(action, () => {
        if (!navOn()) return;
        setInputMode('nav');
        move(dir);
      }),
    );
  }

  off.push(
    input.on('navOk', () => {
      if (!navOn()) return;
      const cur = current();
      if (!cur) return focusFirst();
      // Enter on a focused button already fires a native click.
      if (fromKey('Enter') && cur.tagName === 'BUTTON') return;
      setInputMode('nav');
      if (cur instanceof HTMLInputElement) cur.focus();
      else cur.click();
    }),
  );

  off.push(
    input.on('navBack', () => {
      const s = store.get().screen;
      if (s === 'boot' || s === 'loading') return;
      const top = topBack();
      if (lastKey && lastKey.code === 'Escape') {
        if (top?.intercept) return; // handled in the capture listener
        if (GAME_ESC.has(lastKey.screen)) return; // the game handled this Escape
      }
      top?.fn();
    }),
  );

  return () => off.forEach((f) => f());
}
