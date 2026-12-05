// Dev-only test harness (not part of the production build): runs the game
// without React and exposes it on window for scripted checks.
import { Game } from '../game/Game';
import { input } from '../game/input';
import { store } from '../ui/store';
import { save } from '../game/save';
import { audio } from '../game/audio/AudioManager';

const game = new Game(document.getElementById('app')!);
const w = window as unknown as Record<string, unknown>;
w.game = game;
w.input = input;
w.store = store;
w.save = save;
w.audio = audio;
/** Step the loop n times with a fixed dt (works while the tab is hidden). */
w.step = (n: number, dt = 1 / 60) => {
  const c = game.clock as unknown as { getDelta: () => number };
  const orig = c.getDelta;
  c.getDelta = () => dt;
  for (let i = 0; i < n; i++) game.loop();
  c.getDelta = orig;
};
w.press = (code: string) => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
w.release = (code: string) => window.dispatchEvent(new KeyboardEvent('keyup', { code }));

// Road-following autopilot (feeds the real controller through input.read).
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const auto = { on: false, vmax: 26, lat: -0.45, g: 1.0 };
w.auto = auto;
const origRead = input.read.bind(input);
input.read = () => {
  if (!auto.on || !game.bike || !game.map) return origRead();
  const b = game.bike;
  const tr = game.map.tracks[b.hint.t ?? 0];
  const sp = Math.abs(b.speed);
  const step = tr.length / tr.count;
  const i2 = tr.wrap(b.hint.i + Math.round((6 + sp * 0.55) / step));
  const s = tr.samples[i2];
  const tx = s.p.x + s.r.x * tr.halfWidth * auto.lat;
  const tz = s.p.z + s.r.z * tr.halfWidth * auto.lat;
  const err = wrap(Math.atan2(tx - b.pos.x, tz - b.pos.z) - b.heading);
  let curv = 0;
  for (let k = 3; k < 70; k += 4) {
    const a = tr.samples[tr.wrap(b.hint.i + k)].t;
    const c = tr.samples[tr.wrap(b.hint.i + k + 4)].t;
    curv = Math.max(curv, Math.acos(Math.min(1, a.x * c.x + a.z * c.z)) / (4 * step));
  }
  const vT = Math.min(auto.vmax, Math.sqrt((9.81 * auto.g) / Math.max(curv, 1e-4)));
  return { throttle: sp < vT ? 1 : 0, brake: sp > vT + 1.5 ? Math.min(1, (sp - vT) / 5) : 0, steer: Math.max(-1, Math.min(1, -err * 3.2 - b.yawRate * 0.15)), rearBrake: 0, clutch: 0 };
};
w.rawRead = origRead;

/** Full map check: load, content counts, render cost at 4 points, autopilot lap. */
w.checkMap = async (id: string, opts: { g?: number; lap?: boolean } = {}) => {
  const t0 = performance.now();
  await game.loadMap(id);
  const loadMs = Math.round(performance.now() - t0);
  const m = game.map!;
  const gl = game.renderer.getContext();
  const px = new Uint8Array(4);
  const perf: { at: number; calls: number; tris: number; ms: number }[] = [];
  const tr = m.tracks[0];
  for (const fr of [0.1, 0.35, 0.6, 0.85]) {
    const f = tr.frameAt(fr);
    game.bike!.place(f.p.clone().addScaledVector(f.r, -tr.halfWidth * 0.45), Math.atan2(f.t.x, f.t.z), f.i, 0);
    game.rig.snapBehind(game.bike!);
    (w.step as (n: number) => void)(20);
    game.renderer.info.autoReset = false;
    game.renderer.info.reset();
    game.render();
    const calls = game.renderer.info.render.calls;
    const tris = game.renderer.info.render.triangles;
    game.renderer.info.autoReset = true;
    const ts: number[] = [];
    for (let i = 0; i < 15; i++) {
      const s = performance.now();
      game.render();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      ts.push(performance.now() - s);
    }
    ts.sort((a, b) => a - b);
    perf.push({ at: fr, calls, tris: Math.round(tris / 1000), ms: +ts[7].toFixed(1) });
  }
  const out: Record<string, unknown> = {
    id,
    loadMs,
    loopM: Math.round(tr.length),
    tracks: m.tracks.length,
    locations: m.locations.length,
    activities: m.activities.map((a) => a.kind === 'course' ? a.style : a.kind),
    secrets: m.secrets.length,
    npcs: m.npcs.length,
    interactables: m.interactables.length,
    colliders: m.colliders.length,
    perf,
  };
  if (opts.lap !== false) {
    const f = tr.frameAt(m.spawn.frac);
    game.bike!.place(f.p.clone().addScaledVector(f.r, -tr.halfWidth * 0.45), Math.atan2(f.t.x, f.t.z), f.i, 0);
    game.bike!.engineOn = true;
    game.traffic?.setDensity(0);
    const crashes: string[] = [];
    const g2 = game as unknown as { startCrash: (k: string, e: { kind: string }) => void };
    const oc = g2.startCrash.bind(game);
    g2.startCrash = (k, e) => {
      crashes.push(`${e.kind}@${(game.bike!.hint.i / tr.count).toFixed(2)}`);
      oc(k, e);
    };
    auto.on = true;
    auto.g = opts.g ?? 0.65;
    auto.vmax = 26;
    const d0 = game.bike!.distance;
    let sim = 0;
    for (let i = 0; i < 60 * 260; i++) {
      (w.step as (n: number) => void)(1);
      sim += 1 / 60;
      if (game.bike!.distance - d0 > tr.length) break;
    }
    auto.on = false;
    g2.startCrash = oc;
    const prog = save.maps[id];
    out.lap = { done: game.bike!.distance - d0 > tr.length, secs: Math.round(sim), crashes, discoveredByRiding: prog?.locations.length ?? 0, roadSegs: prog?.segments.length ?? 0 };
  }
  return out;
};
