// World + interface sound effects: horn, crash impacts and scrape, footsteps,
// fuel pump, and short UI cues. Continuous sounds (horn, scrape, pump) are
// built once and only have their gains changed; everything else is a cheap,
// self-cleaning one-shot from `Shots`.
import type { Surface } from '../world/maps/types';
import { Buffers, Shots, T, clamp, filter, gainNode, hold, lfo, loop, osc } from './dsp';

interface StepSound {
  f: number;
  q: number;
  dur: number;
  g: number;
  thump: number;
  crackle?: boolean;
  click?: number;
}

const STEP: Record<Surface, StepSound> = {
  asphalt: { f: 1500, q: 1, dur: 0.06, g: 0.11, thump: 0.5, click: 2600 },
  concrete: { f: 1800, q: 1.1, dur: 0.055, g: 0.12, thump: 0.45, click: 3000 },
  gravel: { f: 2600, q: 0.7, dur: 0.15, g: 0.16, thump: 0.3, crackle: true },
  dirt: { f: 520, q: 0.8, dur: 0.09, g: 0.12, thump: 0.75 },
  grass: { f: 2900, q: 0.6, dur: 0.12, g: 0.07, thump: 0.25 },
  sand: { f: 1900, q: 0.5, dur: 0.16, g: 0.08, thump: 0.3, crackle: true },
  wood: { f: 230, q: 5, dur: 0.13, g: 0.2, thump: 0.9, click: 1800 },
  cobble: { f: 2300, q: 1.2, dur: 0.05, g: 0.12, thump: 0.5, click: 3400 },
};

export class Sfx {
  private shots: Shots;
  private hornG: GainNode;
  private hornOn = false;
  private scrapeG: GainNode;
  private scrapeBP: BiquadFilterNode;
  private scrapeSrc: AudioBufferSourceNode;
  private pumpG: GainNode;
  private pumpOn = false;

  constructor(
    private ctx: BaseAudioContext,
    bufs: Buffers,
    private dest: AudioNode,
  ) {
    this.shots = new Shots(ctx, bufs);

    // ── horn: dual-tone electromagnetic horn, always running, gated by gain ──
    const hA = osc(ctx, 'sawtooth', 412);
    const hB = osc(ctx, 'sawtooth', 518);
    const hPre = gainNode(ctx, 0.9);
    const hSh = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = Math.tanh(x * 3);
    }
    hSh.curve = curve;
    const hHP = filter(ctx, 'highpass', 260, 0.7);
    const hPk = filter(ctx, 'peaking', 2300, 1.1, 6);
    const hBody = filter(ctx, 'peaking', 560, 1.4, 4);
    const hLP = filter(ctx, 'lowpass', 5200, 0.7);
    this.hornG = gainNode(ctx, 0);
    hA.connect(hPre);
    hB.connect(hPre);
    hPre.connect(hSh).connect(hHP).connect(hBody).connect(hPk).connect(hLP).connect(this.hornG).connect(dest);
    hA.start();
    hB.start();

    // ── crash scrape: metal on asphalt, grinding + resonant shriek + sparks ──
    const white = loop(ctx, bufs.white);
    const brown = loop(ctx, bufs.brown);
    this.scrapeSrc = loop(ctx, bufs.crackle, 1.4);
    this.scrapeG = gainNode(ctx, 0);
    this.scrapeG.connect(dest);
    this.scrapeBP = filter(ctx, 'bandpass', 3000, 1.8);
    white.connect(this.scrapeBP).connect(gainNode(ctx, 0.9)).connect(this.scrapeG);
    for (const [f, q, g] of [
      [1730, 22, 0.9],
      [2960, 26, 0.7],
      [4410, 30, 0.5],
    ] as const) {
      white.connect(filter(ctx, 'bandpass', f, q)).connect(gainNode(ctx, g * 3)).connect(this.scrapeG);
    }
    this.scrapeSrc.connect(filter(ctx, 'highpass', 3500, 0.7)).connect(gainNode(ctx, 0.6)).connect(this.scrapeG);
    brown.connect(filter(ctx, 'lowpass', 260, 0.8)).connect(gainNode(ctx, 0.9)).connect(this.scrapeG);

    // ── fuel pump: motor hum + fuel flow ──
    this.pumpG = gainNode(ctx, 0);
    this.pumpG.connect(dest);
    const pm = osc(ctx, 'sawtooth', 96);
    pm.connect(filter(ctx, 'lowpass', 420, 1)).connect(gainNode(ctx, 0.5)).connect(this.pumpG);
    const flow = gainNode(ctx, 0.45);
    lfo(ctx, 3.3, 0.12, flow.gain);
    white.connect(filter(ctx, 'bandpass', 950, 1.4)).connect(flow).connect(this.pumpG);
    pm.start();
  }

  // ── horn ──
  hornStart() {
    if (this.hornOn) return;
    this.hornOn = true;
    const t = this.ctx.currentTime;
    hold(this.hornG.gain, t);
    this.hornG.gain.setTargetAtTime(0.3, t, 0.003);
  }

  hornStop() {
    if (!this.hornOn) return;
    this.hornOn = false;
    const t = this.ctx.currentTime;
    hold(this.hornG.gain, t);
    this.hornG.gain.setTargetAtTime(0, t, 0.025);
  }

  // ── crashes ──
  impact(strength: number, kind: 'metal' | 'body' | 'soft') {
    const s = clamp(strength || 0, 0, 1);
    const t = this.ctx.currentTime;
    const d = this.dest;
    const sh = this.shots;
    if (kind === 'metal') {
      const g = 0.14 + 0.5 * s;
      sh.noise(d, { t, dur: 0.06 + 0.12 * s, f: 1800 + Math.random() * 800, q: 0.8, gain: g, attack: 0.001 });
      sh.noise(d, { t, dur: 0.12 + 0.25 * s, f: 3800, q: 0.6, gain: g * 0.5, buf: 'crackle', attack: 0.001 });
      const k = 0.85 + Math.random() * 0.3;
      sh.ring(d, { t, freqs: [612 * k, 1478 * k, 2391 * k, 3870 * k], dur: 0.35 + 0.6 * s, gain: g * 0.32 });
      sh.tone(d, { t, f: 95, f1: 38, dur: 0.18 + 0.15 * s, gain: g * 0.9, attack: 0.002 });
    } else if (kind === 'body') {
      const g = 0.2 + 0.5 * s;
      sh.tone(d, { t, f: 120, f1: 40, dur: 0.2 + 0.1 * s, gain: g, attack: 0.002 });
      sh.noise(d, { t, dur: 0.1 + 0.08 * s, f: 380, type: 'lowpass', q: 0.8, gain: g * 0.9, buf: 'brown', attack: 0.002 });
      sh.noise(d, { t, dur: 0.05, f: 1200, q: 0.9, gain: g * 0.35, attack: 0.001 });
    } else {
      const g = 0.08 + 0.25 * s;
      sh.noise(d, { t, dur: 0.14 + 0.1 * s, f: 900, type: 'lowpass', q: 0.7, gain: g, attack: 0.004 });
      sh.tone(d, { t, f: 75, f1: 45, dur: 0.15, gain: g * 0.8, attack: 0.004 });
    }
  }

  /** Continuous slide; call every frame with 0..1, and 0 when it ends. */
  scrape(level: number) {
    const l = clamp(level || 0, 0, 1);
    const t = this.ctx.currentTime;
    const jitter = l > 0 ? 0.8 + Math.random() * 0.4 : 1;
    T(this.scrapeG.gain, Math.pow(l, 0.8) * 0.32 * jitter, t, l > 0 ? 0.03 : 0.08);
    if (l > 0) {
      T(this.scrapeBP.frequency, 2300 + 1500 * l + Math.random() * 500, t, 0.04);
      T(this.scrapeSrc.playbackRate, 0.8 + 1.2 * l, t, 0.05);
    }
  }

  // ── on foot ──
  footstep(surface: Surface, run: boolean) {
    const p = STEP[surface] ?? STEP.asphalt;
    const t = this.ctx.currentTime;
    const k = 0.9 + Math.random() * 0.2;
    const g = p.g * (run ? 1.35 : 1) * (0.85 + Math.random() * 0.3);
    const dur = p.dur * (run ? 0.85 : 1);
    const pan = (Math.random() - 0.5) * 0.15;
    this.shots.noise(this.dest, { t, dur, f: p.f * k, q: p.q, gain: g, buf: p.crackle ? 'crackle' : 'white', attack: 0.003, pan, rate: p.crackle ? 1.4 : 1 });
    this.shots.tone(this.dest, { t, f: 95 * k, f1: 55, dur: 0.07, gain: g * p.thump, attack: 0.002 });
    if (p.click) this.shots.noise(this.dest, { t, dur: 0.012, f: p.click * k, q: 2, gain: g * 0.5, attack: 0.0005, pan });
  }

  jump() {
    const t = this.ctx.currentTime;
    this.shots.noise(this.dest, { t, dur: 0.18, f: 500, f1: 1400, q: 1.2, gain: 0.1, attack: 0.02 });
    this.shots.tone(this.dest, { t, f: 110, f1: 70, dur: 0.06, gain: 0.08 });
  }

  land() {
    const t = this.ctx.currentTime;
    this.shots.tone(this.dest, { t, f: 95, f1: 42, dur: 0.18, gain: 0.3, attack: 0.002 });
    this.shots.noise(this.dest, { t, dur: 0.1, f: 800, type: 'lowpass', q: 0.8, gain: 0.18, buf: 'brown', attack: 0.002 });
    this.shots.noise(this.dest, { t, dur: 0.08, f: 2200, q: 0.8, gain: 0.06, buf: 'crackle' });
  }

  pump(on: boolean) {
    if (on === this.pumpOn) return;
    this.pumpOn = on;
    const t = this.ctx.currentTime;
    T(this.pumpG.gain, on ? 0.14 : 0, t, on ? 0.08 : 0.05);
    this.shots.noise(this.dest, { t, dur: 0.03, f: 2200, q: 2, gain: 0.12, attack: 0.001 });
    this.shots.tone(this.dest, { t, f: on ? 160 : 120, f1: 80, dur: 0.06, gain: 0.1 });
  }

  // ── interface ──
  tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.2, when = 0, lp?: number) {
    this.shots.tone(this.dest, { t: this.ctx.currentTime + when, f: freq, dur, type, gain, attack: 0.008, lp });
  }

  cash() {
    const t = this.ctx.currentTime;
    this.shots.noise(this.dest, { t, dur: 0.04, f: 4500, q: 1.5, gain: 0.08, attack: 0.001 });
    this.tone(1568, 0.12, 'triangle', 0.12, 0.0);
    this.tone(2093, 0.35, 'triangle', 0.12, 0.07);
    this.tone(3136, 0.3, 'sine', 0.05, 0.07);
    for (let i = 0; i < 4; i++) this.tone(3200 + Math.random() * 1600, 0.08, 'sine', 0.035, 0.12 + i * 0.045);
  }

  discover() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, 0.55, 'triangle', 0.09, i * 0.085);
      this.tone(f * 2, 0.4, 'sine', 0.025, i * 0.085 + 0.01);
    });
    this.tone(261.63, 1.0, 'sine', 0.06, 0.0);
  }

  error() {
    this.tone(220, 0.09, 'square', 0.05, 0, 1200);
    this.tone(165, 0.16, 'square', 0.05, 0.1, 1000);
  }

  mission() {
    const notes = [392, 523.25, 659.25, 783.99];
    notes.forEach((f, i) => this.tone(f, 0.18, 'sawtooth', 0.07, i * 0.11, 2400));
    for (const f of [523.25, 659.25, 783.99, 1046.5]) this.tone(f, 0.9, 'sawtooth', 0.045, 0.46, 2600);
    this.tone(130.81, 1.0, 'sine', 0.12, 0.46);
  }
}
