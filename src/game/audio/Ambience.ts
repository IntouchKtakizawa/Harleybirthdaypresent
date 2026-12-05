// Environmental audio beds. Continuous layers (breeze, gusts, waves, traffic,
// rain, leaves, crickets, room hum) are built once and crossfaded by gain;
// sparse events (birds, gulls, owls, frogs, distant horns, clanks, plops) are
// cheap one-shots fired from a slow timer.
import { Buffers, Shots, T, filter, gainNode, lfo, loop, osc, pulseWave } from './dsp';

export type AmbienceKind = 'country' | 'city' | 'coast' | 'forest' | 'desert' | 'rain' | 'lake' | 'mountain' | 'garage' | 'none';

type Layer = 'breeze' | 'gust' | 'leaves' | 'waves' | 'foam' | 'lap' | 'traffic' | 'trafficMid' | 'rain' | 'rainLow' | 'patter' | 'crickets' | 'hum' | 'buzz';
type Ev = 'birds' | 'gulls' | 'horns' | 'owl' | 'frogs' | 'clank' | 'plop' | 'raptor';

interface Profile {
  layers: Partial<Record<Layer, number>>;
  day: Partial<Record<Ev, number>>; // events per second
  night: Partial<Record<Ev, number>>;
  crickets?: number; // night layer level
  nightScale?: Partial<Record<Layer, number>>;
}

const PROFILES: Record<AmbienceKind, Profile> = {
  country: { layers: { breeze: 0.5, leaves: 0.22 }, day: { birds: 0.45 }, night: { owl: 0.03 }, crickets: 0.55 },
  city: { layers: { traffic: 0.6, trafficMid: 0.4, breeze: 0.12 }, day: { horns: 0.05, birds: 0.06 }, night: { horns: 0.03 }, nightScale: { traffic: 0.6, trafficMid: 0.5 } },
  coast: { layers: { waves: 0.75, foam: 0.35, breeze: 0.35 }, day: { gulls: 0.13 }, night: {}, crickets: 0.15 },
  forest: { layers: { leaves: 0.55, breeze: 0.25 }, day: { birds: 0.8 }, night: { owl: 0.06 }, crickets: 0.6 },
  desert: { layers: { gust: 0.55, breeze: 0.2 }, day: { raptor: 0.02 }, night: {}, crickets: 0.2 },
  rain: { layers: { breeze: 0.3, rain: 1, rainLow: 0.6, patter: 0.6 }, day: {}, night: {} },
  lake: { layers: { lap: 0.6, breeze: 0.3, leaves: 0.15 }, day: { birds: 0.35, plop: 0.12 }, night: { frogs: 0.45, plop: 0.08 }, crickets: 0.45 },
  mountain: { layers: { gust: 0.5, breeze: 0.35 }, day: { birds: 0.1, raptor: 0.03 }, night: {}, crickets: 0.25 },
  garage: { layers: { hum: 0.5, buzz: 0.22 }, day: { clank: 0.05 }, night: { clank: 0.03 } },
  none: { layers: {}, day: {}, night: {} },
};

export class Ambience {
  readonly out: GainNode;
  private shots: Shots;
  private g = {} as Record<Layer, GainNode>;
  private rates: Partial<Record<Ev, number>> = {};
  private kind: AmbienceKind = 'none';
  private timer: ReturnType<typeof setInterval> | null = null;
  private frog: PeriodicWave;

  constructor(
    private ctx: BaseAudioContext,
    bufs: Buffers,
    dest: AudioNode,
  ) {
    this.shots = new Shots(ctx, bufs);
    this.shots.max = 16;
    this.out = gainNode(ctx, 0.55);
    this.out.connect(dest);
    this.frog = pulseWave(ctx, 0.2, 32);

    const white = loop(ctx, bufs.white);
    const brown = loop(ctx, bufs.brown);
    const crackle = loop(ctx, bufs.crackle, 0.9);
    const mk = (name: Layer) => {
      const g = gainNode(ctx, 0);
      g.connect(this.out);
      this.g[name] = g;
      return g;
    };
    const mod = (base: number, lfos: [number, number][]) => {
      const m = gainNode(ctx, base);
      for (const [f, d] of lfos) lfo(ctx, f, d, m.gain);
      return m;
    };

    brown.connect(filter(ctx, 'bandpass', 450, 0.5)).connect(mod(0.7, [[0.11, 0.3]])).connect(gainNode(ctx, 1.2)).connect(mk('breeze'));
    const gustBP = filter(ctx, 'bandpass', 700, 0.9);
    lfo(ctx, 0.05, 260, gustBP.frequency);
    white.connect(gustBP).connect(mod(0.45, [[0.06, 0.3], [0.17, 0.15]])).connect(mk('gust'));
    white.connect(filter(ctx, 'bandpass', 3000, 0.5)).connect(mod(0.55, [[0.23, 0.35], [0.07, 0.1]])).connect(gainNode(ctx, 0.5)).connect(mk('leaves'));

    const swell = osc(ctx, 'sine', 0.085);
    swell.start();
    const wavesM = gainNode(ctx, 0.45);
    swell.connect(gainNode(ctx, 0.45)).connect(wavesM.gain);
    brown.connect(filter(ctx, 'lowpass', 520, 0.7)).connect(wavesM).connect(gainNode(ctx, 1.4)).connect(mk('waves'));
    const foamM = gainNode(ctx, 0.3);
    swell.connect(gainNode(ctx, 0.3)).connect(foamM.gain);
    white.connect(filter(ctx, 'highpass', 1800, 0.6)).connect(filter(ctx, 'lowpass', 7000, 0.6)).connect(foamM).connect(gainNode(ctx, 0.35)).connect(mk('foam'));
    brown.connect(filter(ctx, 'bandpass', 330, 1.1)).connect(mod(0.5, [[0.7, 0.45], [0.23, 0.1]])).connect(gainNode(ctx, 1.4)).connect(mk('lap'));

    brown.connect(filter(ctx, 'lowpass', 170, 0.8)).connect(gainNode(ctx, 1.6)).connect(mk('traffic'));
    white.connect(filter(ctx, 'bandpass', 650, 0.5)).connect(mod(0.6, [[0.045, 0.4]])).connect(gainNode(ctx, 0.35)).connect(mk('trafficMid'));

    white.connect(filter(ctx, 'bandpass', 4200, 0.35)).connect(gainNode(ctx, 0.5)).connect(mk('rain'));
    brown.connect(filter(ctx, 'lowpass', 480, 0.7)).connect(gainNode(ctx, 0.9)).connect(mk('rainLow'));
    crackle.connect(filter(ctx, 'highpass', 1600, 0.7)).connect(gainNode(ctx, 0.35)).connect(mk('patter'));

    const cr = osc(ctx, 'sine', 4700);
    const cv1 = gainNode(ctx, 0.5);
    lfo(ctx, 27, 0.5, cv1.gain, 'square');
    const cv2 = gainNode(ctx, 0.5);
    lfo(ctx, 0.9, 0.5, cv2.gain, 'square');
    cr.connect(cv1).connect(cv2).connect(gainNode(ctx, 0.05)).connect(mk('crickets'));
    cr.start();

    const h1 = osc(ctx, 'sine', 50);
    const h2 = osc(ctx, 'sine', 100);
    const hum = mk('hum');
    h1.connect(gainNode(ctx, 0.25)).connect(hum);
    h2.connect(gainNode(ctx, 0.12)).connect(hum);
    const bz = osc(ctx, 'sawtooth', 120);
    bz.connect(filter(ctx, 'bandpass', 2400, 3)).connect(gainNode(ctx, 0.05)).connect(mk('buzz'));
    for (const o of [h1, h2, bz]) o.start();
  }

  set(kind: AmbienceKind, opts: { night: boolean; rain: boolean }) {
    const p = PROFILES[kind] ?? PROFILES.none;
    this.kind = kind;
    const t = this.ctx.currentTime;
    const target: Partial<Record<Layer, number>> = { ...p.layers };
    if (opts.night) {
      for (const [k, s] of Object.entries(p.nightScale ?? {})) target[k as Layer] = (target[k as Layer] ?? 0) * (s as number);
      if (p.crickets) target.crickets = p.crickets;
    }
    if (opts.rain && kind !== 'none') {
      const indoor = kind === 'garage';
      target.rain = Math.max(target.rain ?? 0, indoor ? 0.15 : 0.8);
      target.rainLow = Math.max(target.rainLow ?? 0, indoor ? 0.7 : 0.5);
      target.patter = Math.max(target.patter ?? 0, 0.5);
      if (target.crickets) target.crickets *= 0.2;
    }
    for (const k of Object.keys(this.g) as Layer[]) T(this.g[k].gain, target[k] ?? 0, t, 0.9);

    const ev = { ...(opts.night ? p.night : p.day) };
    if (opts.rain) for (const k of Object.keys(ev) as Ev[]) if (k !== 'clank') ev[k] = (ev[k] ?? 0) * 0.15;
    this.rates = ev;
    if (!this.timer && typeof setInterval === 'function') this.timer = setInterval(() => this.events(), 250);
  }

  private events() {
    if (this.kind === 'none') return;
    const ctx = this.ctx as BaseAudioContext & { state?: AudioContextState };
    if (ctx.state && ctx.state !== 'running') return;
    for (const [k, rate] of Object.entries(this.rates) as [Ev, number][]) {
      if (rate > 0 && Math.random() < rate * 0.25) this.fire(k);
    }
  }

  private fire(e: Ev) {
    const t = this.ctx.currentTime + Math.random() * 0.2;
    const pan = Math.random() * 1.6 - 0.8;
    const o = this.out;
    const r = (a: number, b: number) => a + Math.random() * (b - a);
    switch (e) {
      case 'birds': {
        const base = r(2400, 4200);
        const n = 2 + Math.floor(Math.random() * 5);
        const style = Math.random();
        const notes = [];
        for (let i = 0; i < n; i++) {
          const f = base * r(0.85, 1.15);
          notes.push(style < 0.5 ? { at: i * r(0.09, 0.14), f, f1: f * r(1.2, 1.5), dur: r(0.04, 0.08), g: r(0.04, 0.07) } : { at: i * r(0.12, 0.2), f: f * 1.3, f1: f * 0.8, dur: r(0.06, 0.12), g: r(0.035, 0.06) });
        }
        this.shots.seq(o, { t, notes, pan });
        break;
      }
      case 'gulls': {
        const n = 2 + Math.floor(Math.random() * 3);
        const notes = [];
        for (let i = 0; i < n; i++) notes.push({ at: i * r(0.32, 0.42), f: r(1300, 1550), f1: r(800, 950), dur: r(0.22, 0.3), g: 0.06 });
        this.shots.seq(o, { t, type: 'sawtooth', notes, bp: 1400, bpQ: 2.5, pan });
        break;
      }
      case 'raptor':
        this.shots.seq(o, { t, type: 'sawtooth', notes: [{ at: 0, f: 2600, f1: 1700, dur: 0.9, g: 0.03 }], bp: 2200, bpQ: 3, pan });
        break;
      case 'owl': {
        const f = r(330, 400);
        this.shots.seq(o, {
          t,
          notes: [
            { at: 0, f, f1: f * 0.94, dur: 0.35, g: 0.05 },
            { at: 0.55, f, f1: f * 0.95, dur: 0.18, g: 0.04 },
            { at: 0.8, f, f1: f * 0.9, dur: 0.4, g: 0.05 },
          ],
          lp: 900,
          pan,
        });
        break;
      }
      case 'frogs': {
        const f = r(110, 170);
        const n = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) this.shots.tone(o, { t: t + i * 0.13, f, f1: f * 0.85, dur: 0.07, gain: 0.045, wave: this.frog, lp: 900, pan });
        break;
      }
      case 'horns': {
        const len = r(0.2, 0.55);
        this.shots.tone(o, { t, f: 380, dur: len, gain: 0.02, type: 'square', lp: 1100, pan, attack: 0.02 });
        this.shots.tone(o, { t, f: 478, dur: len, gain: 0.02, type: 'square', lp: 1100, pan, attack: 0.02 });
        break;
      }
      case 'clank': {
        const k = r(0.8, 1.2);
        this.shots.ring(o, { t, freqs: [720 * k, 1810 * k, 2930 * k], dur: r(0.4, 0.9), gain: 0.05 });
        this.shots.noise(o, { t, dur: 0.04, f: 2500, q: 1, gain: 0.06, pan });
        break;
      }
      case 'plop':
        this.shots.tone(o, { t, f: r(500, 700), f1: r(1100, 1500), dur: 0.05, gain: 0.05, pan });
        break;
    }
  }
}
