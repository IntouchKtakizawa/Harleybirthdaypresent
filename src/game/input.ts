// Keyboard + gamepad input, normalised into one control state for riding and
// walking, plus edge-triggered actions. Menus are navigated with arrows / D-pad
// via src/ui/nav.ts (which listens to the 'nav*' actions).

export interface Controls {
  throttle: number; // 0..1
  brake: number; // 0..1 (front + rear)
  rearBrake: number; // 0..1 (Space / A): a strong rear brake, holds the bike when stopped
  steer: number; // -1 (left) .. 1 (right)
  clutch: number; // 0..1 (only used without clutch assist)
}

export interface FootControls {
  moveX: number; // -1..1 (strafe right +)
  moveZ: number; // -1..1 (forward +)
  sprint: boolean;
  lookX: number; // right stick -1..1
  lookY: number;
}

export type Action =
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
  | 'interact' // F (E on foot): mount / dismount / use
  | 'shiftUp'
  | 'shiftDown'
  | 'reset'
  | 'map'
  | 'jump'
  | 'tracker'
  | 'navUp'
  | 'navDown'
  | 'navLeft'
  | 'navRight'
  | 'navOk'
  | 'navBack';

const KEYMAP: Record<string, Action> = {
  KeyR: 'engine',
  KeyC: 'camera',
  KeyL: 'headlights',
  KeyM: 'music',
  Escape: 'pause',
  KeyG: 'horn',
  KeyZ: 'indLeft',
  KeyX: 'indRight',
  KeyP: 'photo',
  KeyN: 'nextTrack',
  KeyT: 'time',
  KeyY: 'weather',
  KeyF: 'interact',
  KeyE: 'shiftUp', // also 'interact' on foot (see Game)
  KeyQ: 'shiftDown',
  Backspace: 'reset',
  Tab: 'map',
  Space: 'jump',
  KeyJ: 'tracker',
};

const NAV: Record<string, Action> = {
  ArrowUp: 'navUp',
  ArrowDown: 'navDown',
  ArrowLeft: 'navLeft',
  ArrowRight: 'navRight',
  Enter: 'navOk',
  Escape: 'navBack',
};

class Input {
  keys = new Set<string>();
  private handlers = new Map<Action, Set<() => void>>();
  enabled = true;
  private padPrev: boolean[] = [];
  private padAxisPrev = { x: 0, y: 0 };
  hornHeld = false;
  padConnected = false;
  /** Fired on the very first user gesture (audio unlock). */
  onGesture?: () => void;

  constructor() {
    window.addEventListener('keydown', (e) => {
      this.onGesture?.();
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab', 'Backspace'].includes(e.code)) e.preventDefault();
      if (!e.repeat) {
        const a = KEYMAP[e.code];
        if (a) this.emit(a);
        const n = NAV[e.code];
        if (n) this.emit(n);
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('pointerdown', () => this.onGesture?.());
    window.addEventListener('blur', () => this.keys.clear());
  }

  on(a: Action, fn: () => void) {
    if (!this.handlers.has(a)) this.handlers.set(a, new Set());
    this.handlers.get(a)!.add(fn);
    return () => {
      this.handlers.get(a)!.delete(fn);
    };
  }

  emit(a: Action) {
    this.handlers.get(a)?.forEach((fn) => fn());
  }

  down(...codes: string[]) {
    return codes.some((c) => this.keys.has(c));
  }

  private pad(): Gamepad | null {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) if (p && p.connected) return p;
    return null;
  }

  /** Poll gamepad buttons once per frame (edges → actions). */
  poll(mode: 'ride' | 'walk' | 'menu') {
    const p = this.pad();
    this.padConnected = !!p;
    if (!p) return;
    const b = (i: number) => p.buttons[i];
    const edgeMap: [number, Action][] =
      mode === 'menu'
        ? [
            [0, 'navOk'],
            [1, 'navBack'],
            [12, 'navUp'],
            [13, 'navDown'],
            [14, 'navLeft'],
            [15, 'navRight'],
            [9, 'pause'],
          ]
        : mode === 'ride'
          ? [
              [2, 'interact'],
              [3, 'camera'],
              [5, 'shiftUp'],
              [4, 'shiftDown'],
              [12, 'engine'],
              [14, 'indLeft'],
              [15, 'indRight'],
              [13, 'headlights'],
              [9, 'pause'],
              [8, 'map'],
              [10, 'reset'],
            ]
          : [
              [0, 'jump'],
              [2, 'interact'],
              [3, 'camera'],
              [9, 'pause'],
              [8, 'map'],
            ];
    const seen = new Set<number>();
    for (const [i, a] of edgeMap) {
      seen.add(i);
      const pressed = !!b(i)?.pressed;
      if (pressed && !this.padPrev[i]) this.emit(a);
      this.padPrev[i] = pressed;
    }
    for (let i = 0; i < p.buttons.length; i++) if (!seen.has(i)) this.padPrev[i] = !!p.buttons[i]?.pressed;
    if (mode === 'menu') {
      // left stick as D-pad in menus
      const x = p.axes[0] ?? 0;
      const y = p.axes[1] ?? 0;
      const sx = Math.abs(x) > 0.6 ? Math.sign(x) : 0;
      const sy = Math.abs(y) > 0.6 ? Math.sign(y) : 0;
      if (sx !== this.padAxisPrev.x && sx !== 0) this.emit(sx > 0 ? 'navRight' : 'navLeft');
      if (sy !== this.padAxisPrev.y && sy !== 0) this.emit(sy > 0 ? 'navDown' : 'navUp');
      this.padAxisPrev = { x: sx, y: sy };
    }
  }

  read(): Controls {
    let throttle = this.down('KeyW', 'ArrowUp') ? 1 : 0;
    let brake = this.down('KeyS', 'ArrowDown') ? 1 : 0;
    let steer = (this.down('KeyD', 'ArrowRight') ? 1 : 0) - (this.down('KeyA', 'ArrowLeft') ? 1 : 0);
    let rearBrake = this.down('Space') ? 1 : 0;
    let clutch = this.down('ShiftLeft', 'ShiftRight') ? 1 : 0;
    this.hornHeld = this.down('KeyG');
    const p = this.pad();
    if (p) {
      const b = (i: number) => p.buttons[i];
      throttle = Math.max(throttle, b(7)?.value ?? 0);
      brake = Math.max(brake, b(6)?.value ?? 0);
      const ax = p.axes[0] ?? 0;
      if (Math.abs(ax) > 0.1) steer = Math.max(-1, Math.min(1, steer + (ax - Math.sign(ax) * 0.1) / 0.9));
      if (b(0)?.pressed) rearBrake = 1;
      if (b(11)?.pressed) clutch = 1; // right stick click
      if (b(1)?.pressed) this.hornHeld = true;
    }
    if (!this.enabled) return { throttle: 0, brake: 0, steer: 0, rearBrake: 0, clutch: 0 };
    return { throttle, brake, steer, rearBrake, clutch };
  }

  readFoot(): FootControls {
    let mx = (this.down('KeyD', 'ArrowRight') ? 1 : 0) - (this.down('KeyA', 'ArrowLeft') ? 1 : 0);
    let mz = (this.down('KeyW', 'ArrowUp') ? 1 : 0) - (this.down('KeyS', 'ArrowDown') ? 1 : 0);
    let sprint = this.down('ShiftLeft', 'ShiftRight');
    let lookX = 0;
    let lookY = 0;
    const p = this.pad();
    if (p) {
      const dz = (v: number) => (Math.abs(v) > 0.15 ? (v - Math.sign(v) * 0.15) / 0.85 : 0);
      mx = Math.max(-1, Math.min(1, mx + dz(p.axes[0] ?? 0)));
      mz = Math.max(-1, Math.min(1, mz - dz(p.axes[1] ?? 0)));
      lookX = dz(p.axes[2] ?? 0);
      lookY = dz(p.axes[3] ?? 0);
      if ((p.buttons[7]?.value ?? 0) > 0.5 || p.buttons[10]?.pressed) sprint = true;
    }
    if (!this.enabled) return { moveX: 0, moveZ: 0, sprint: false, lookX: 0, lookY: 0 };
    return { moveX: mx, moveZ: mz, sprint, lookX, lookY };
  }
}

export const input = new Input();
