// Small Web Audio helpers shared by the engine, ambience and sfx synths.
// Everything here works on a BaseAudioContext so it can also run offline.

export function clamp(x: number, a: number, b: number) {
  return x < a ? a : x > b ? b : x;
}

export function v01(x: number) {
  return clamp(Number.isFinite(x) ? x : 0, 0, 1);
}

const lastTarget = new WeakMap<AudioParam, number>();

/**
 * Per-frame parameter setter: setTargetAtTime, but skipped when the target
 * has not meaningfully changed (keeps the automation timeline short).
 * Only per-frame code may use this on a param; one-shot envelopes use their
 * own dedicated nodes (see `hold`).
 */
export function T(p: AudioParam, value: number, t: number, tau: number) {
  const prev = lastTarget.get(p);
  if (prev !== undefined && Math.abs(prev - value) <= 1e-4 + Math.abs(value) * 0.004) return;
  lastTarget.set(p, value);
  p.setTargetAtTime(value, t, tau);
}

/** Freeze a param at its current value so new one-shot automation starts cleanly. */
export function hold(p: AudioParam, t: number) {
  const anyP = p as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
  if (typeof anyP.cancelAndHoldAtTime === 'function') {
    anyP.cancelAndHoldAtTime(t);
  } else {
    const v = p.value;
    p.cancelScheduledValues(t);
    p.setValueAtTime(v, t);
  }
}

export function gainNode(ctx: BaseAudioContext, v: number) {
  const g = ctx.createGain();
  g.gain.value = v;
  return g;
}

export function filter(ctx: BaseAudioContext, type: BiquadFilterType, f: number, q = 0.707, gainDb = 0) {
  const b = ctx.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  b.gain.value = gainDb;
  return b;
}

export function osc(ctx: BaseAudioContext, type: OscillatorType, f: number) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = f;
  return o;
}

/** A looping buffer source, started immediately at a random offset. */
export function loop(ctx: BaseAudioContext, buf: AudioBuffer, rate = 1) {
  const s = ctx.createBufferSource();
  s.buffer = buf;
  s.loop = true;
  s.playbackRate.value = rate;
  s.start(0, Math.random() * buf.duration * 0.9);
  return s;
}

/** LFO: an oscillator scaled by `depth`, connected into `param`. */
export function lfo(ctx: BaseAudioContext, f: number, depth: number, param: AudioParam, type: OscillatorType = 'sine') {
  const o = osc(ctx, type, f);
  const d = gainNode(ctx, depth);
  o.connect(d).connect(param);
  o.start();
  return { osc: o, depth: d };
}

export interface Buffers {
  white: AudioBuffer;
  brown: AudioBuffer;
  /** sparse random clicks: gravel crunch, rain patter, sparks */
  crackle: AudioBuffer;
}

export function makeBuffers(ctx: BaseAudioContext): Buffers {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 2.5);
  const white = ctx.createBuffer(1, len, sr);
  const w = white.getChannelData(0);
  for (let i = 0; i < len; i++) w[i] = Math.random() * 2 - 1;

  const brown = ctx.createBuffer(1, len, sr);
  const b = brown.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    b[i] = last * 3.5;
  }
  // remove the seam click on loop
  for (let i = 0; i < 400; i++) {
    const k = i / 400;
    b[i] *= k;
    b[len - 1 - i] *= k;
  }

  const crackle = ctx.createBuffer(1, Math.floor(sr * 1.5), sr);
  const c = crackle.getChannelData(0);
  const hits = 520;
  for (let h = 0; h < hits; h++) {
    const start = Math.floor(Math.random() * (c.length - 400));
    const amp = (0.25 + Math.random() * 0.75) * (Math.random() < 0.5 ? -1 : 1);
    const dec = 30 + Math.random() * 220;
    for (let j = 0; j < 400; j++) c[start + j] += amp * Math.exp(-j / dec) * (Math.random() * 2 - 1);
  }
  for (let i = 0; i < c.length; i++) c[i] = Math.max(-1, Math.min(1, c[i]));
  return { white, brown, crackle };
}

/** Odd-ish soft clip with a little asymmetry (adds warm even harmonics). */
export function satCurve(n = 4096) {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1; // input range [-1, 1] (pre-gain feeds it)
    const y = x >= 0 ? Math.tanh(x * 3.2) : Math.tanh(x * 2.4) * 0.92;
    c[i] = y;
  }
  return c;
}

/** Half-wave rectifier (pulse train -> amplitude envelope for AM). */
export function rectCurve(n = 1024) {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = x > 0 ? x : 0;
  }
  return c;
}

/**
 * Final safety soft-clipper. The node is fed at half level, so the curve's
 * [-1, 1] input span covers real signal levels of [-2, 2]. Linear up to 0.75,
 * then a smooth knee that never exceeds 0.985.
 */
export function safetyCurve(n = 8192) {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = ((i / (n - 1)) * 2 - 1) * 2;
    const a = Math.abs(x);
    const y = a < 0.75 ? a : 0.75 + 0.235 * Math.tanh((a - 0.75) / 0.235);
    c[i] = Math.sign(x) * y;
  }
  return c;
}

/**
 * Uneven V-twin firing pattern for one 720° cycle: pulses at 0° and 315°
 * (the second cylinder slightly weaker). `roll` sets how sharp the pulses are
 * (lower = brighter / harder crack). The fundamental of this wave is the
 * CYCLE rate (rpm / 120); the average firing rate is rpm / 60.
 */
export function vtwinWave(ctx: BaseAudioContext, roll: number, n = 384) {
  const real = new Float32Array(n);
  const imag = new Float32Array(n);
  const pulses: [number, number][] = [
    [0, 1],
    [315 / 720, 0.82],
  ];
  for (let k = 1; k < n; k++) {
    let re = 0;
    let im = 0;
    for (const [p, a] of pulses) {
      const ph = 2 * Math.PI * k * p;
      re += a * Math.cos(ph);
      im += a * Math.sin(ph);
    }
    // power roll-off plus a gentle top taper (pulse has finite width)
    const r = Math.pow(k, -roll) * Math.exp(-k / (n * 0.55));
    real[k] = re * r;
    imag[k] = im * r;
  }
  return ctx.createPeriodicWave(real, imag);
}

/** Narrow pulse train (planks / cobbles clack, frog croaks). */
export function pulseWave(ctx: BaseAudioContext, duty = 0.08, n = 64) {
  const real = new Float32Array(n);
  const imag = new Float32Array(n);
  for (let k = 1; k < n; k++) {
    real[k] = (Math.sin(Math.PI * k * duty) / (Math.PI * k)) * 2;
  }
  return ctx.createPeriodicWave(real, imag);
}

/**
 * Cheap, self-cleaning one-shot sounds. Every node created here is
 * disconnected when its source ends. A cap keeps bursts from piling up.
 */
export class Shots {
  active = 0;
  max = 40;
  constructor(
    public ctx: BaseAudioContext,
    public bufs: Buffers,
  ) {}

  can(cost = 1) {
    return this.active + cost <= this.max;
  }

  private track(src: AudioScheduledSourceNode, nodes: AudioNode[]) {
    this.active++;
    src.onended = () => {
      this.active--;
      src.disconnect();
      for (const n of nodes) n.disconnect();
    };
  }

  /** Filtered noise burst. */
  noise(
    dest: AudioNode,
    o: {
      t?: number;
      dur: number;
      f: number;
      f1?: number;
      q?: number;
      type?: BiquadFilterType;
      gain: number;
      attack?: number;
      buf?: 'white' | 'brown' | 'crackle';
      rate?: number;
      pan?: number;
    },
  ) {
    if (!this.can()) return;
    const ctx = this.ctx;
    const t = o.t ?? ctx.currentTime;
    const buf = this.bufs[o.buf ?? 'white'];
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = o.rate ?? 1;
    const f = filter(ctx, o.type ?? 'bandpass', o.f, o.q ?? 1);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + o.dur);
    const g = ctx.createGain();
    const a = o.attack ?? 0.002;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(o.gain, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + o.dur);
    const nodes: AudioNode[] = [f, g];
    src.connect(f).connect(g);
    if (o.pan !== undefined) {
      const p = ctx.createStereoPanner();
      p.pan.value = o.pan;
      g.connect(p).connect(dest);
      nodes.push(p);
    } else g.connect(dest);
    const maxOff = Math.max(0, buf.duration - (a + o.dur) * (o.rate ?? 1) - 0.05);
    src.start(t, Math.random() * maxOff);
    src.stop(t + a + o.dur + 0.03);
    this.track(src, nodes);
  }

  /** Oscillator blip with optional pitch glide and low-pass. */
  tone(
    dest: AudioNode,
    o: {
      t?: number;
      f: number;
      f1?: number;
      dur: number;
      gain: number;
      type?: OscillatorType;
      attack?: number;
      lp?: number;
      pan?: number;
      wave?: PeriodicWave;
    },
  ) {
    if (!this.can()) return;
    const ctx = this.ctx;
    const t = o.t ?? ctx.currentTime;
    const s = ctx.createOscillator();
    if (o.wave) s.setPeriodicWave(o.wave);
    else s.type = o.type ?? 'sine';
    s.frequency.setValueAtTime(o.f, t);
    if (o.f1) s.frequency.exponentialRampToValueAtTime(Math.max(10, o.f1), t + o.dur);
    const g = ctx.createGain();
    const a = o.attack ?? 0.005;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(o.gain, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + o.dur);
    const nodes: AudioNode[] = [g];
    let head: AudioNode = s;
    if (o.lp) {
      const f = filter(ctx, 'lowpass', o.lp, 0.8);
      head.connect(f);
      head = f;
      nodes.push(f);
    }
    head.connect(g);
    if (o.pan !== undefined) {
      const p = ctx.createStereoPanner();
      p.pan.value = o.pan;
      g.connect(p).connect(dest);
      nodes.push(p);
    } else g.connect(dest);
    s.start(t);
    s.stop(t + a + o.dur + 0.03);
    this.track(s, nodes);
  }

  /** A scripted pitch/gain sequence on one oscillator (bird calls etc.). */
  seq(
    dest: AudioNode,
    o: {
      t?: number;
      type?: OscillatorType;
      notes: { at: number; f: number; f1: number; dur: number; g: number }[];
      lp?: number;
      bp?: number;
      bpQ?: number;
      pan?: number;
    },
  ) {
    if (!this.can() || o.notes.length === 0) return;
    const ctx = this.ctx;
    const t = o.t ?? ctx.currentTime;
    const s = ctx.createOscillator();
    s.type = o.type ?? 'sine';
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    let end = t;
    for (const n of o.notes) {
      const a = t + n.at;
      s.frequency.setValueAtTime(n.f, a);
      s.frequency.exponentialRampToValueAtTime(Math.max(10, n.f1), a + n.dur);
      g.gain.setValueAtTime(0, a);
      g.gain.linearRampToValueAtTime(n.g, a + Math.min(0.012, n.dur * 0.3));
      g.gain.linearRampToValueAtTime(0, a + n.dur);
      end = Math.max(end, a + n.dur);
    }
    const nodes: AudioNode[] = [g];
    let head: AudioNode = s;
    if (o.bp) {
      const f = filter(ctx, 'bandpass', o.bp, o.bpQ ?? 2);
      head.connect(f);
      head = f;
      nodes.push(f);
    }
    if (o.lp) {
      const f = filter(ctx, 'lowpass', o.lp, 0.7);
      head.connect(f);
      head = f;
      nodes.push(f);
    }
    head.connect(g);
    const p = ctx.createStereoPanner();
    p.pan.value = o.pan ?? 0;
    g.connect(p).connect(dest);
    nodes.push(p);
    s.start(t);
    s.stop(end + 0.05);
    this.track(s, nodes);
  }

  /** Inharmonic ringing partials (struck metal). */
  ring(dest: AudioNode, o: { t?: number; freqs: number[]; dur: number; gain: number }) {
    if (!this.can()) return;
    const ctx = this.ctx;
    const t = o.t ?? ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(o.gain, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    g.connect(dest);
    const oscs = o.freqs.map((f, i) => {
      const s = osc(ctx, 'sine', f);
      const pg = gainNode(ctx, 1 / (1 + i * 0.6));
      s.connect(pg).connect(g);
      s.start(t);
      s.stop(t + o.dur + 0.03);
      return { s, pg };
    });
    // track only the first; the others end at the same moment
    this.track(oscs[0].s, [g, oscs[0].pg]);
    for (let i = 1; i < oscs.length; i++) {
      const { s, pg } = oscs[i];
      s.onended = () => {
        s.disconnect();
        pg.disconnect();
      };
    }
  }
}
