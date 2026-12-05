// Keyboard + gamepad input, normalised into one control state.

export interface Controls {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. 1 (right)
  parking: boolean;
}

type Action =
  | 'engine'
  | 'camera'
  | 'headlights'
  | 'music'
  | 'pause'
  | 'horn'
  | 'indLeft'
  | 'indRight'
  | 'photo'
  | 'nextTrack'
  | 'time'
  | 'weather'
  | 'interact'
  | 'catchphrase';

const KEYMAP: Record<string, Action> = {
  KeyE: 'engine',
  KeyC: 'camera',
  KeyH: 'headlights',
  KeyM: 'music',
  Escape: 'pause',
  KeyF: 'horn',
  KeyZ: 'indLeft',
  KeyX: 'indRight',
  KeyP: 'photo',
  KeyN: 'nextTrack',
  KeyT: 'time',
  KeyY: 'weather',
  Enter: 'interact',
  KeyV: 'catchphrase',
};

class Input {
  keys = new Set<string>();
  private handlers = new Map<Action, Set<() => void>>();
  enabled = true;
  private padPrev: boolean[] = [];
  hornHeld = false;

  constructor() {
    window.addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!e.repeat) {
        const a = KEYMAP[e.code];
        if (a) this.emit(a);
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  on(a: Action, fn: () => void) {
    if (!this.handlers.has(a)) this.handlers.set(a, new Set());
    this.handlers.get(a)!.add(fn);
    return () => this.handlers.get(a)!.delete(fn);
  }

  emit(a: Action) {
    this.handlers.get(a)?.forEach((fn) => fn());
  }

  down(...codes: string[]) {
    return codes.some((c) => this.keys.has(c));
  }

  read(): Controls {
    let throttle = this.down('KeyW', 'ArrowUp') ? 1 : 0;
    let brake = this.down('KeyS', 'ArrowDown') ? 1 : 0;
    let steer = (this.down('KeyD', 'ArrowRight') ? 1 : 0) - (this.down('KeyA', 'ArrowLeft') ? 1 : 0);
    let parking = this.down('Space');
    this.hornHeld = this.down('KeyF');

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const b = (i: number) => p.buttons[i];
      throttle = Math.max(throttle, b(7)?.value ?? 0);
      brake = Math.max(brake, b(6)?.value ?? 0);
      const ax = p.axes[0] ?? 0;
      if (Math.abs(ax) > 0.12) steer = Math.max(-1, Math.min(1, steer + ax));
      if (b(4)?.pressed && b(5)?.pressed) parking = true;
      const edge: [number, Action][] = [
        [0, 'engine'],
        [1, 'horn'],
        [2, 'camera'],
        [3, 'headlights'],
        [9, 'pause'],
        [8, 'photo'],
        [14, 'indLeft'],
        [15, 'indRight'],
        [12, 'nextTrack'],
      ];
      for (const [i, a] of edge) {
        const pressed = !!b(i)?.pressed;
        if (pressed && !this.padPrev[i]) this.emit(a);
        this.padPrev[i] = pressed;
      }
      if (b(1)?.pressed) this.hornHeld = true;
      break;
    }
    if (!this.enabled) return { throttle: 0, brake: 0, steer: 0, parking: false };
    return { throttle, brake, steer, parking };
  }
}

export const input = new Input();
