// Synthesized V-twin engine, tyres/road surface and wind. No samples.
//
// Signal flow (built once; only AudioParams change per frame):
//
//   oscSoft ─ gSoft ┐                         (V-twin pulse trains at cycle rate rpm/120,
//   oscHard ─ gHard ┼─ drive ─ bark ─ shaper ─ post ─ lp ─ boom ─ chest ─ rasp ─ shelf ┐
//   sub ── subVca ─ gSub ┘                                                             │
//   white ─ bpNoise ─ noiseVca(AM by firing pulses) ─ gNoise ─────────────────────────┤
//   brown ─ bpIntake ─ gIntake ───────────────────────────────────────────────────────┤
//                                                                                     ▼
//                        engSum ─ ign(shift/catch cuts) ─ lim(rev-limiter LFO) ─ tailG ─ engOut ┐
//   starter whirr ─ starterG ───────────────────────────────────────────────────────────────────┤
//   tyres (hum, rumble, crunch, clack, wet hiss, squeal, scrub) ────────────────────────────────┤
//   one-shot pops / clunks / chugs ─────────────────────────────────────────────────────────────┤
//                                                                    distLP ─ distG ─ out ◄─────┘
//   wind (low buffet + high rush) ─────────────────────────────────────────────── out
//
// Ownership rule: per-frame code (via `T`) owns oscillator frequencies, filter
// cutoffs and layer gains. One-shot envelopes (shift cut, throttle bark, start
// catch, stop sag) only touch their own nodes: ign, bark, tailG and the
// oscillators' `detune`.
import type { Surface } from '../world/maps/types';
import { Buffers, Shots, T, clamp, filter, gainNode, hold, lfo, loop, osc, pulseWave, rectCurve, satCurve, vtwinWave } from './dsp';

export type { Surface };

export interface EngineState {
  rpm: number;
  idle: number;
  redline: number;
  /** 0..1 (smoothed) */
  throttle: number;
  /** -1..1 : + pulling hard, - engine braking / overrun */
  load: number;
  /** -1 R, 0 N, 1..6 */
  gear: number;
  /** true on frames where the rev limiter cuts ignition */
  limiter: boolean;
  running: boolean;
  cranking: boolean;
  /** m/s (wind + tyres) */
  speed: number;
  /** tyre noise surface ('air' = no tyre contact) */
  surface: Surface | 'air';
  /** 0..1 tyre slide / squeal */
  skid: number;
  /** rain: hiss on tyres */
  wet: boolean;
  /** 0..3 exhaust upgrade: louder, deeper, more pops/crackle */
  exhaust: number;
  /** 0.85..1.15 per-bike character: < 1 bigger/deeper, > 1 smaller/raspier */
  character: number;
  /** metres from listener to the bike (0 when riding) */
  listenerDist: number;
}

interface SurfaceSound {
  hum: number; // smooth rolling tone
  humF: number;
  rumble: number; // low-frequency body
  crunch: number; // granular crackle
  crF: number;
  crQ: number;
  clack: number; // periodic joints / planks / stones
  space: number; // metres between clacks
  clF: number;
  clQ: number;
  jitter: number;
  paved: number; // 1 = squeals, 0 = scrubs
}

const SURF: Record<Surface, SurfaceSound> = {
  asphalt: { hum: 1, humF: 420, rumble: 0.25, crunch: 0.04, crF: 3000, crQ: 0.7, clack: 0, space: 1, clF: 200, clQ: 1, jitter: 0, paved: 1 },
  concrete: { hum: 1.1, humF: 620, rumble: 0.2, crunch: 0.06, crF: 3200, crQ: 0.7, clack: 0.45, space: 5, clF: 110, clQ: 1.5, jitter: 0.02, paved: 1 },
  gravel: { hum: 0.2, humF: 300, rumble: 0.8, crunch: 1, crF: 2300, crQ: 0.8, clack: 0, space: 1, clF: 200, clQ: 1, jitter: 0, paved: 0 },
  dirt: { hum: 0.15, humF: 260, rumble: 1, crunch: 0.35, crF: 1200, crQ: 0.9, clack: 0, space: 1, clF: 200, clQ: 1, jitter: 0, paved: 0 },
  grass: { hum: 0.05, humF: 240, rumble: 0.7, crunch: 0.3, crF: 3400, crQ: 0.5, clack: 0, space: 1, clF: 200, clQ: 1, jitter: 0, paved: 0 },
  sand: { hum: 0.05, humF: 220, rumble: 0.55, crunch: 0.45, crF: 4200, crQ: 0.5, clack: 0, space: 1, clF: 200, clQ: 1, jitter: 0, paved: 0 },
  wood: { hum: 0.3, humF: 340, rumble: 0.45, crunch: 0.1, crF: 2000, crQ: 1, clack: 1, space: 0.3, clF: 190, clQ: 4, jitter: 0.03, paved: 0.6 },
  cobble: { hum: 0.2, humF: 380, rumble: 0.75, crunch: 0.5, crF: 950, crQ: 1, clack: 0.85, space: 0.14, clF: 650, clQ: 1.3, jitter: 0.18, paved: 0.5 },
};

export class EngineSynth {
  readonly out: GainNode;
  private shots: Shots;

  // engine voice
  private oscSoft: OscillatorNode;
  private oscHard: OscillatorNode;
  private sub: OscillatorNode;
  private gSoft: GainNode;
  private gHard: GainNode;
  private gSub: GainNode;
  private drive: GainNode;
  private bark: GainNode;
  private post: GainNode;
  private lp: BiquadFilterNode;
  private boom: BiquadFilterNode;
  private chest: BiquadFilterNode;
  private rasp: BiquadFilterNode;
  private bpNoise: BiquadFilterNode;
  private noiseVca: GainNode;
  private amDepth: GainNode;
  private gNoise: GainNode;
  private bpIntake: BiquadFilterNode;
  private gIntake: GainNode;
  private ign: GainNode;
  private lim: GainNode;
  private limOsc: OscillatorNode;
  private limDepth: GainNode;
  private tailG: GainNode;
  private engOut: GainNode;
  private distLP: BiquadFilterNode;
  private distG: GainNode;
  private fx: GainNode; // one-shot input (pops, clunks) — goes through distance

  // starter
  private starterA: OscillatorNode;
  private starterB: OscillatorNode;
  private starterG: GainNode;

  // tyres
  private humBP: BiquadFilterNode;
  private humG: GainNode;
  private rumbleLP: BiquadFilterNode;
  private rumbleG: GainNode;
  private crunchSrc: AudioBufferSourceNode;
  private crunchBP: BiquadFilterNode;
  private crunchG: GainNode;
  private clackOsc: OscillatorNode;
  private clackBP: BiquadFilterNode;
  private clackG: GainNode;
  private wetG: GainNode;
  private sq1: OscillatorNode;
  private sq2: OscillatorNode;
  private squealG: GainNode;
  private scrubG: GainNode;

  // wind
  private windLoLP: BiquadFilterNode;
  private windLoG: GainNode;
  private windHiBP: BiquadFilterNode;
  private windHiG: GainNode;

  // state
  private lastT = 0;
  private lastThr = 0;
  private barkReady = true;
  private combusting = false;
  private wasCranking = false;
  private whirrUntil = 0;
  private catchArmed = -1;
  private tailUntil = 0;
  private stopping = false;
  private stopAt = -10;
  private lope = 0;
  private lopeNext = 0;
  private lastRpm = 900;
  private lastIdle = 900;
  private lastExhaust = 0;
  private lastThrottle = 0;
  /** 0..1 rough loudness of the engine right now (for music ducking) */
  loudness = 0;

  constructor(
    private ctx: BaseAudioContext,
    bufs: Buffers,
    dest: AudioNode,
  ) {
    this.shots = new Shots(ctx, bufs);
    const white = loop(ctx, bufs.white);
    const brown = loop(ctx, bufs.brown);

    this.out = gainNode(ctx, 1);
    this.out.connect(dest);

    // ── distance stage ──
    this.distLP = filter(ctx, 'lowpass', 18000, 0.6);
    this.distG = gainNode(ctx, 1);
    this.distLP.connect(this.distG).connect(this.out);
    this.fx = gainNode(ctx, 1);
    this.fx.connect(this.distLP);

    // ── engine voice ──
    this.oscSoft = ctx.createOscillator();
    this.oscSoft.setPeriodicWave(vtwinWave(ctx, 0.95));
    this.oscHard = ctx.createOscillator();
    this.oscHard.setPeriodicWave(vtwinWave(ctx, 0.42));
    this.sub = osc(ctx, 'sine', 30);
    for (const o of [this.oscSoft, this.oscHard]) o.frequency.value = 7.5;

    this.gSoft = gainNode(ctx, 0.8);
    this.gHard = gainNode(ctx, 0.2);
    this.gSub = gainNode(ctx, 0.5);
    this.drive = gainNode(ctx, 1.5);
    this.bark = gainNode(ctx, 1);
    const shaper = ctx.createWaveShaper();
    shaper.curve = satCurve();
    shaper.oversample = '2x';
    this.post = gainNode(ctx, 0.5);
    this.lp = filter(ctx, 'lowpass', 500, 0.85);
    this.boom = filter(ctx, 'peaking', 120, 1.0, 7);
    this.chest = filter(ctx, 'peaking', 320, 1.3, 3);
    this.rasp = filter(ctx, 'peaking', 1600, 1.6, -4);
    const shelf = filter(ctx, 'highshelf', 5500, 0.7, -8);

    // firing-pulse envelope: thumps the sub and chops the exhaust noise
    const rect = ctx.createWaveShaper();
    rect.curve = rectCurve();
    this.oscSoft.connect(rect);
    const subVca = gainNode(ctx, 0.45);
    const subAm = gainNode(ctx, 0.55);
    rect.connect(subAm).connect(subVca.gain);

    this.oscSoft.connect(this.gSoft).connect(this.drive);
    this.oscHard.connect(this.gHard).connect(this.drive);
    this.sub.connect(subVca).connect(this.gSub).connect(this.drive);
    this.drive.connect(this.bark).connect(shaper).connect(this.post);
    this.post.connect(this.lp).connect(this.boom).connect(this.chest).connect(this.rasp).connect(shelf);

    const engSum = gainNode(ctx, 1);
    shelf.connect(engSum);

    this.bpNoise = filter(ctx, 'bandpass', 900, 0.8);
    this.noiseVca = gainNode(ctx, 0.08);
    this.amDepth = gainNode(ctx, 0.8);
    rect.connect(this.amDepth).connect(this.noiseVca.gain);
    this.gNoise = gainNode(ctx, 0);
    white.connect(this.bpNoise).connect(this.noiseVca).connect(this.gNoise).connect(engSum);

    this.bpIntake = filter(ctx, 'bandpass', 260, 1.4);
    this.gIntake = gainNode(ctx, 0);
    brown.connect(this.bpIntake).connect(this.gIntake).connect(engSum);

    this.ign = gainNode(ctx, 1);
    this.lim = gainNode(ctx, 1);
    this.limOsc = osc(ctx, 'square', 22);
    this.limDepth = gainNode(ctx, 0);
    this.limOsc.connect(this.limDepth).connect(this.lim.gain);
    this.tailG = gainNode(ctx, 1);
    this.engOut = gainNode(ctx, 0);
    engSum.connect(this.ign).connect(this.lim).connect(this.tailG).connect(this.engOut).connect(this.distLP);

    // ── starter motor whirr ──
    this.starterA = osc(ctx, 'sawtooth', 105);
    this.starterB = osc(ctx, 'square', 245);
    const sLP = filter(ctx, 'lowpass', 1400, 1);
    const sB = gainNode(ctx, 0.25);
    const sAm = gainNode(ctx, 0.6);
    lfo(ctx, 5.2, 0.4, sAm.gain); // compression strokes: whirr-whirr-whirr
    this.starterG = gainNode(ctx, 0);
    this.starterA.connect(sLP);
    this.starterB.connect(sB).connect(sLP);
    sLP.connect(sAm).connect(this.starterG).connect(this.distLP);

    // ── tyres ──
    const tyres = gainNode(ctx, 1);
    tyres.connect(this.distLP);
    this.humBP = filter(ctx, 'bandpass', 420, 1.1);
    this.humG = gainNode(ctx, 0);
    white.connect(this.humBP).connect(this.humG).connect(tyres);
    this.rumbleLP = filter(ctx, 'lowpass', 160, 0.8);
    this.rumbleG = gainNode(ctx, 0);
    brown.connect(this.rumbleLP).connect(this.rumbleG).connect(tyres);
    this.crunchSrc = loop(ctx, bufs.crackle, 0.5);
    this.crunchBP = filter(ctx, 'bandpass', 2200, 0.8);
    this.crunchG = gainNode(ctx, 0);
    this.crunchSrc.connect(this.crunchBP).connect(this.crunchG).connect(tyres);
    this.clackOsc = ctx.createOscillator();
    this.clackOsc.setPeriodicWave(pulseWave(ctx, 0.06));
    this.clackOsc.frequency.value = 1;
    this.clackBP = filter(ctx, 'bandpass', 200, 3);
    this.clackG = gainNode(ctx, 0);
    this.clackOsc.connect(this.clackBP).connect(this.clackG).connect(tyres);
    const wetHP = filter(ctx, 'highpass', 2600, 0.6);
    const wetLP = filter(ctx, 'lowpass', 9000, 0.6);
    this.wetG = gainNode(ctx, 0);
    white.connect(wetHP).connect(wetLP).connect(this.wetG).connect(tyres);
    this.sq1 = osc(ctx, 'triangle', 980);
    this.sq2 = osc(ctx, 'triangle', 1310);
    lfo(ctx, 8.5, 22, this.sq1.frequency);
    lfo(ctx, 6.1, 30, this.sq2.frequency);
    const sqBP = filter(ctx, 'bandpass', 1200, 1.2);
    this.squealG = gainNode(ctx, 0);
    this.sq1.connect(sqBP);
    this.sq2.connect(sqBP);
    sqBP.connect(this.squealG).connect(tyres);
    const scrubBP = filter(ctx, 'bandpass', 1300, 0.7);
    this.scrubG = gainNode(ctx, 0);
    white.connect(scrubBP).connect(this.scrubG).connect(tyres);

    // ── wind (at the rider: not distance-processed) ──
    this.windLoLP = filter(ctx, 'lowpass', 220, 0.7);
    this.windLoG = gainNode(ctx, 0);
    brown.connect(this.windLoLP).connect(this.windLoG).connect(this.out);
    this.windHiBP = filter(ctx, 'bandpass', 800, 0.6);
    this.windHiG = gainNode(ctx, 0);
    white.connect(this.windHiBP).connect(this.windHiG).connect(this.out);

    for (const o of [this.oscSoft, this.oscHard, this.sub, this.limOsc, this.starterA, this.starterB, this.clackOsc, this.sq1, this.sq2]) o.start();
  }

  // ── events ────────────────────────────────────────────────────────────────

  /** Starter whirr (unless the game drives `cranking` itself), then a catch. */
  start() {
    const now = this.ctx.currentTime;
    if (this.combusting && this.tailUntil <= now) return;
    this.whirrUntil = now + 0.6;
    this.catchArmed = now;
    this.stopping = false;
  }

  /** Ignition off: rpm sags over ~1 s with individual chugs, then a final chug. */
  stop() {
    const now = this.ctx.currentTime;
    // also accept a stop that arrives just after the game already cut `running`
    if (!this.combusting && this.tailUntil <= now) return;
    if (now - this.stopAt < 1.3) return;
    this.stopAt = now;
    this.stopping = this.combusting;
    this.beginTail(now, 1.1);
    const ex = this.lastExhaust;
    this.chug(now + 0.82, 0.45 + 0.08 * ex);
    if (Math.random() < 0.35 + 0.15 * ex) this.pop(now + 0.95 + Math.random() * 0.1, 0.5);
  }

  /** Gear change: brief torque cut + mechanical clunk (rpm comes from the game). */
  shift(up: boolean) {
    const t = this.ctx.currentTime;
    if (this.combusting && this.tailUntil <= t) {
      hold(this.ign.gain, t);
      this.ign.gain.setTargetAtTime(0.14, t, 0.007);
      this.ign.gain.setTargetAtTime(1, t + (up ? 0.085 : 0.055), 0.022);
      if (!up) this.doBark(t + 0.03, 0.55);
      else if (this.lastThrottle > 0.5 && Math.random() < 0.25 + 0.15 * this.lastExhaust) this.pop(t + 0.02, 0.6);
    }
    // clunk: gearbox dogs engaging
    this.shots.tone(this.fx, { t, f: up ? 125 : 105, f1: 48, dur: 0.09, gain: 0.32, attack: 0.002 });
    this.shots.noise(this.fx, { t, dur: 0.025, f: 1700, q: 2.2, gain: 0.16, attack: 0.001 });
    this.shots.noise(this.fx, { t: t + 0.012, dur: 0.05, f: 520, q: 1.5, gain: 0.12, attack: 0.001 });
  }

  /** Hard mute of everything this synth makes. */
  silence() {
    const t = this.ctx.currentTime;
    for (const g of [this.engOut, this.starterG, this.humG, this.rumbleG, this.crunchG, this.clackG, this.wetG, this.squealG, this.scrubG, this.windLoG, this.windHiG, this.limDepth]) T(g.gain, 0, t, 0.02);
    T(this.lim.gain, 1, t, 0.02);
    this.combusting = false;
    this.wasCranking = false;
    this.whirrUntil = 0;
    this.catchArmed = -1;
    this.tailUntil = 0;
    this.stopping = false;
    this.loudness = 0;
  }

  // ── per frame ─────────────────────────────────────────────────────────────

  update(s: EngineState) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dt = clamp(now - this.lastT, 0, 0.1);
    this.lastT = now;

    const idle = Math.max(300, s.idle || 900);
    const red = Math.max(idle + 800, s.redline || 6000);
    const ch = clamp(s.character || 1, 0.8, 1.2);
    const ex = clamp(s.exhaust || 0, 0, 3);
    const thr = clamp(s.throttle || 0, 0, 1);
    const load = clamp(s.load || 0, -1, 1);
    const rpm = clamp(s.rpm || 0, 0, red * 1.08);
    this.lastIdle = idle;
    this.lastExhaust = ex;
    this.lastThrottle = thr;

    // ── starter whirr: `cranking` owns it; engineStart() is a fallback ──
    if (s.cranking) this.whirrUntil = 0;
    const whirr = s.cranking || now < this.whirrUntil;
    T(this.starterG.gain, whirr ? 0.24 : 0, now, whirr ? 0.015 : 0.04);
    if (whirr) {
      const w = 100 + Math.sin(now * 31) * 8;
      T(this.starterA.frequency, w, now, 0.02);
      T(this.starterB.frequency, w * 2.37, now, 0.02);
    }

    // ── combustion gate + start/stop edges ──
    const comb = s.running && now >= this.whirrUntil;
    if (comb && !this.combusting) {
      this.combusting = true;
      this.resetTail(now);
      if (this.wasCranking || (this.catchArmed >= 0 && now - this.catchArmed < 6)) this.doCatch(now);
      this.catchArmed = -1;
    } else if (!comb && this.combusting) {
      this.combusting = false;
      if (!this.stopping) this.beginTail(now, 0.35); // stall / kill without engineStop()
      this.stopping = false;
    }
    this.wasCranking = whirr;

    const inTail = this.tailUntil > now;
    if (inTail) {
      // the tail runs on its own scheduled automation; leave it alone
      this.loudness *= 0.95;
    } else if (!this.combusting) {
      T(this.engOut.gain, 0, now, 0.05);
      T(this.limDepth.gain, 0, now, 0.01);
      T(this.lim.gain, 1, now, 0.01);
      this.loudness = 0;
    } else {
      this.voice(now, dt, rpm, idle, red, thr, load, ex, ch, s.limiter);
    }

    this.lastThr = thr;
    this.road(now, s);

    // ── distance: attenuate + low-pass as the listener walks away ──
    const d = Math.max(0, s.listenerDist || 0);
    T(this.distG.gain, 1 / (1 + Math.pow(d / 5, 1.3)), now, 0.08);
    T(this.distLP.frequency, clamp(18000 / (1 + d / 3.5), 650, 18000), now, 0.08);
  }

  private voice(now: number, dt: number, rpmIn: number, idle: number, red: number, thr: number, load: number, ex: number, ch: number, limiter: boolean) {
    const rpm = Math.max(idle * 0.45, rpmIn);
    this.lastRpm = rpm;
    const r = clamp((rpm - idle) / (red - idle), 0, 1);
    const push = thr * (0.3 + 0.7 * Math.max(0, load)); // pulling hard
    const over = Math.max(0, -load) * (1 - thr); // closed-throttle overrun

    // idle lope: cycle-to-cycle wobble that fades as revs rise
    if (now >= this.lopeNext) {
      this.lope = (Math.random() * 2 - 1) * 0.04 * Math.pow(1 - r, 3);
      this.lopeNext = now + 0.07 + Math.random() * 0.14;
    }
    const cyc = (rpm / 120) * Math.pow(ch, 0.3) * (1 + this.lope);
    T(this.oscSoft.frequency, cyc, now, 0.022);
    T(this.oscHard.frequency, cyc, now, 0.022);
    T(this.sub.frequency, cyc * 4, now, 0.022); // = rpm / 30: body note

    // layer balance and saturation
    T(this.gSoft.gain, 0.85 - 0.25 * push, now, 0.04);
    T(this.gHard.gain, clamp(0.16 + 0.6 * push + 0.22 * r + 0.07 * ex - 0.12 * over, 0.05, 1.2), now, 0.035);
    T(this.gSub.gain, (0.42 - 0.2 * r) * (1 + 0.12 * ex), now, 0.05);
    T(this.drive.gain, clamp(1.5 + 2.8 * push + 1.1 * r + 0.45 * ex - 0.6 * over, 0.8, 7), now, 0.03);

    // formants move with rpm (and bike size)
    const lpF = (560 + 800 * r + 3300 * push * (0.35 + 0.65 * r) - 220 * over + 140 * ex) * ch;
    T(this.lp.frequency, clamp(lpF, 260, 9000), now, 0.04);
    T(this.boom.frequency, (105 + 95 * r) * ch, now, 0.05);
    T(this.boom.gain, 6 + 1.6 * ex, now, 0.1);
    T(this.chest.frequency, (270 + 620 * r + 180 * push) * ch, now, 0.05);
    T(this.chest.gain, 4 + 6 * push + 1.2 * ex - 3 * over, now, 0.05);
    T(this.rasp.frequency, (1350 + 1500 * r) * ch, now, 0.05);
    T(this.rasp.gain, -6 + 10 * push * (0.3 + 0.7 * r) + 1.5 * ex, now, 0.05);

    // exhaust / intake noise, chopped by the firing pulses
    const burble = over > 0.1 ? Math.random() * 0.07 * over * (1 + 0.4 * ex) : 0;
    T(this.bpNoise.frequency, (520 + 1650 * r + 450 * push) * ch, now, 0.04);
    T(this.amDepth.gain, 0.95 - 0.5 * r, now, 0.05);
    T(this.gNoise.gain, 0.05 + 0.2 * push * (0.5 + 0.5 * r) + 0.09 * over + 0.035 * ex + burble, now, 0.03);
    T(this.bpIntake.frequency, (180 + 430 * r) * ch, now, 0.05);
    T(this.gIntake.gain, 0.28 * push * (0.25 + 0.75 * r), now, 0.04);

    // overall level
    const lvl = (0.2 + 0.14 * r + 0.42 * push - 0.04 * over) * (1 + 0.06 * ex);
    T(this.engOut.gain, lvl, now, 0.05);
    this.loudness = clamp((lvl - 0.25) / 0.5, 0, 1);

    // rev limiter: ~22 Hz ignition-cut stutter
    const depth = limiter ? 0.46 : 0;
    T(this.limDepth.gain, depth, now, 0.008);
    T(this.lim.gain, 1 - depth, now, 0.008);
    if (limiter) {
      T(this.limOsc.frequency, 18 + Math.random() * 8, now, 0.02);
      if (Math.random() < 5 * dt) this.pop(now, 0.35);
    }

    // throttle blip → bark
    // (lastThr is refreshed every frame in update(), so stale values never bark)
    const rate = dt > 0 && dt <= 0.05 ? (thr - this.lastThr) / dt : 0;
    if (rate > 2.4 && thr > 0.15 && this.barkReady) {
      this.doBark(now, clamp(rate / 6, 0.45, 1) * (1 - 0.45 * r));
      this.barkReady = false;
    } else if (rate < 0.3) this.barkReady = true;

    // snapping the throttle shut at revs → crackle burst
    if (rate < -3 && thr < 0.4 && r > 0.25) {
      const n = Math.floor(Math.random() * (2 + ex)) + (Math.random() < 0.3 + 0.2 * ex ? 1 : 0);
      let at = now + 0.04;
      for (let i = 0; i < n; i++) {
        at += 0.04 + Math.random() * 0.11;
        this.pop(at, 0.35 + Math.random() * 0.4);
      }
    }

    // overrun: random pops / backfires while engine braking
    if (over > 0.1 && rpm > idle * 1.3 && dt > 0) {
      const perSec = (0.5 + 2.4 * ex) * over * (0.3 + r);
      if (Math.random() < Math.min(0.5, perSec * dt)) this.pop(now, 0.3 + Math.random() * 0.5);
    }
  }

  private road(now: number, s: EngineState) {
    const sp = Math.max(0, s.speed || 0);
    const v = Math.min(1.5, sp / 28);
    const surf = s.surface === 'air' ? null : SURF[s.surface] ?? SURF.asphalt;
    const roll = surf ? v : 0;
    const k = surf ?? SURF.asphalt;

    T(this.humG.gain, k.hum * Math.pow(roll, 1.4) * 0.11, now, 0.08);
    T(this.humBP.frequency, k.humF * (0.7 + 0.5 * v), now, 0.1);
    T(this.rumbleG.gain, k.rumble * Math.pow(roll, 1.2) * 0.2, now, 0.08);
    T(this.rumbleLP.frequency, 110 + 130 * v, now, 0.1);
    T(this.crunchG.gain, k.crunch * roll * 0.26 * (0.4 + 0.6 * Math.min(1, v * 3)), now, 0.06);
    T(this.crunchSrc.playbackRate, 0.3 + 1.2 * Math.min(1.3, v), now, 0.1);
    T(this.crunchBP.frequency, k.crF, now, 0.1);
    T(this.crunchBP.Q, k.crQ, now, 0.1);
    const jit = 1 + (Math.random() * 2 - 1) * k.jitter;
    T(this.clackOsc.frequency, Math.max(0.5, (sp / k.space) * jit), now, 0.03);
    T(this.clackBP.frequency, k.clF, now, 0.1);
    T(this.clackBP.Q, k.clQ, now, 0.1);
    T(this.clackG.gain, surf ? k.clack * Math.min(1, v * 4) * 0.13 : 0, now, 0.06);
    T(this.wetG.gain, s.wet && surf ? 0.11 * Math.pow(Math.min(1.2, v), 1.2) : 0, now, 0.1);

    const skid = clamp(s.skid || 0, 0, 1);
    const moving = Math.min(1, sp / 3);
    T(this.squealG.gain, surf ? Math.pow(skid, 1.6) * 0.17 * k.paved * moving : 0, now, 0.04);
    if (skid > 0.05) {
      T(this.sq1.frequency, 940 + 120 * skid + Math.random() * 30, now, 0.05);
      T(this.sq2.frequency, 1280 + 160 * skid + Math.random() * 40, now, 0.05);
    }
    T(this.scrubG.gain, surf ? skid * 0.24 * (1 - 0.6 * k.paved) * moving : 0, now, 0.04);

    // wind: low buffet + high rush, both rising with speed
    const wv = sp / 35;
    const flutter = 0.85 + Math.random() * 0.3;
    T(this.windLoG.gain, Math.min(0.36, 0.17 * wv * wv) * flutter, now, 0.06);
    T(this.windLoLP.frequency, 180 + 90 * Math.min(2, wv), now, 0.1);
    T(this.windHiG.gain, Math.min(0.13, 0.05 * Math.pow(wv, 2.3)), now, 0.08);
    T(this.windHiBP.frequency, clamp(450 + 950 * wv, 450, 3200), now, 0.1);
  }

  // ── one-shot envelopes (own nodes only) ───────────────────────────────────

  private detuneAll(fn: (p: AudioParam) => void) {
    fn(this.oscSoft.detune);
    fn(this.oscHard.detune);
    fn(this.sub.detune);
  }

  private doBark(t: number, a: number) {
    hold(this.bark.gain, t);
    this.bark.gain.linearRampToValueAtTime(1 + 1.7 * a, t + 0.03);
    this.bark.gain.setTargetAtTime(1, t + 0.06, 0.16);
    this.detuneAll((p) => {
      hold(p, t);
      p.linearRampToValueAtTime(110 * a, t + 0.05);
      p.setTargetAtTime(0, t + 0.07, 0.14);
    });
  }

  private doCatch(t: number) {
    // combustion catches: kick of ignition, rpm flare well above idle, settle
    hold(this.ign.gain, t);
    this.ign.gain.setValueAtTime(0.2, t);
    this.ign.gain.linearRampToValueAtTime(1, t + 0.02);
    this.detuneAll((p) => {
      hold(p, t);
      p.setValueAtTime(-500, t);
      p.linearRampToValueAtTime(780, t + 0.13);
      p.setTargetAtTime(0, t + 0.16, 0.2);
    });
    hold(this.bark.gain, t);
    this.bark.gain.linearRampToValueAtTime(2.4, t + 0.05);
    this.bark.gain.setTargetAtTime(1, t + 0.18, 0.22);
    // the blip is a loudness event too (the game's rpm is still at idle)
    hold(this.tailG.gain, t);
    this.tailG.gain.setValueAtTime(1, t);
    this.tailG.gain.linearRampToValueAtTime(2.6, t + 0.1);
    this.tailG.gain.setTargetAtTime(1, t + 0.18, 0.25);
    this.chug(t, 0.5);
    this.pop(t + 0.04, 0.45);
  }

  private beginTail(t: number, dur: number) {
    this.tailUntil = t + dur + 0.25;
    const rpm0 = Math.max(this.lastRpm, this.lastIdle * 0.8);
    const cents = 1200 * Math.log2(200 / rpm0);
    this.detuneAll((p) => {
      hold(p, t);
      p.setTargetAtTime(cents, t, dur * 0.32);
    });
    hold(this.tailG.gain, t);
    this.tailG.gain.setTargetAtTime(0.55, t, dur * 0.3);
    this.tailG.gain.setTargetAtTime(0, t + dur * 0.7, dur * 0.12);
    T(this.gHard.gain, 0.35, t, 0.08); // chuggy, uneven last strokes
    T(this.drive.gain, 2.2, t, 0.08);
    T(this.lp.frequency, 420 * (1 + 0.1 * this.lastExhaust), t, 0.1);
    T(this.gIntake.gain, 0, t, 0.05);
    T(this.gNoise.gain, 0.08, t, 0.05);
    T(this.limDepth.gain, 0, t, 0.01);
    T(this.lim.gain, 1, t, 0.01);
  }

  private resetTail(t: number) {
    this.tailUntil = 0;
    hold(this.tailG.gain, t);
    this.tailG.gain.setTargetAtTime(1, t, 0.01);
    this.detuneAll((p) => {
      hold(p, t);
      p.setTargetAtTime(0, t, 0.01);
    });
  }

  /** Exhaust pop / backfire (bigger and deeper with the exhaust upgrade). */
  private pop(t: number, strength: number) {
    const ex = this.lastExhaust;
    const g = strength * (0.32 + 0.12 * ex);
    this.shots.noise(this.fx, { t, dur: 0.02 + Math.random() * 0.04, f: 450 + Math.random() * 1300, q: 0.9, gain: g, attack: 0.0008 });
    if (strength > 0.4 || Math.random() < 0.25 * ex) {
      this.shots.tone(this.fx, { t, f: 85 - 8 * ex, f1: 40, dur: 0.07 + 0.02 * ex, gain: g * 0.9, attack: 0.001 });
    }
    if (Math.random() < 0.3 + 0.15 * ex) {
      this.shots.noise(this.fx, { t: t + 0.01, dur: 0.06, f: 2600, q: 0.6, gain: g * 0.45, buf: 'crackle', attack: 0.001 });
    }
  }

  /** A single low combustion chug. */
  private chug(t: number, strength: number) {
    this.shots.tone(this.fx, { t, f: 70, f1: 34, dur: 0.22, gain: 0.42 * strength, attack: 0.004 });
    this.shots.noise(this.fx, { t, dur: 0.14, f: 320, q: 0.9, gain: 0.3 * strength, buf: 'brown', attack: 0.004 });
  }
}
