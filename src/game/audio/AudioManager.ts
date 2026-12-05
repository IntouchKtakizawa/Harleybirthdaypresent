// Web Audio: music player, Japanese voice lines with subtitles (and music
// ducking), a synthesized V-twin engine, and small sound effects.
import { save, persist } from '../save';
import { store } from '../../ui/store';
import { VOICE_BY_ID, SPEAKER_LABEL } from '../../data/voiceScript';

const BASE = import.meta.env.BASE_URL;

export interface Track {
  id: string;
  title: string;
  mood: string;
  file: string;
}

export const TRACKS: Track[] = [
  { id: 'menu_anthem', title: 'Endless Roads (Main Theme)', mood: 'Hard rock', file: 'menu_anthem.mp3' },
  { id: 'ride_blues', title: 'Potato Potato Boogie', mood: 'Blues rock', file: 'ride_blues.mp3' },
  { id: 'kyoto_dusk', title: 'Obaku Dusk', mood: 'Japanese atmospheric rock', file: 'kyoto_dusk.mp3' },
  { id: 'tokyo_night', title: 'Neon Expressway', mood: 'Night-drive rock', file: 'tokyo_night.mp3' },
  { id: 'coast_freedom', title: 'Coastline 49', mood: 'Classic guitar rock', file: 'coast_freedom.mp3' },
  { id: 'highway_heavy', title: 'Redline Highway', mood: 'Heavy hard rock', file: 'highway_heavy.mp3' },
  { id: 'finale', title: 'Sabai Sunset', mood: 'Celebration', file: 'finale.mp3' },
];

function v(x: number) {
  return Math.max(0, Math.min(1, x));
}

/** PeriodicWave for an uneven V-twin firing pattern (pulses at 0° and 315° of a 720° cycle). */
function vtwinWave(ctx: AudioContext) {
  const N = 48;
  const real = new Float32Array(N);
  const imag = new Float32Array(N);
  const pulses = [0, 315 / 720];
  for (let k = 1; k < N; k++) {
    let re = 0;
    let im = 0;
    for (const p of pulses) {
      const ph = 2 * Math.PI * k * p;
      re += Math.cos(ph);
      im += Math.sin(ph);
    }
    const roll = 1 / Math.pow(k, 0.75);
    real[k] = re * roll;
    imag[k] = im * roll;
  }
  return ctx.createPeriodicWave(real, imag);
}

class EngineSynth {
  out: GainNode;
  private osc: OscillatorNode;
  private sub: OscillatorNode;
  private shaper: WaveShaperNode;
  private lp: BiquadFilterNode;
  private noise: AudioBufferSourceNode;
  private noiseGain: GainNode;
  private noiseBp: BiquadFilterNode;
  private starter: OscillatorNode;
  private starterGain: GainNode;
  private subGain: GainNode;
  private body: GainNode;

  constructor(private ctx: AudioContext, dest: AudioNode) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(dest);

    this.osc = ctx.createOscillator();
    this.osc.setPeriodicWave(vtwinWave(ctx));
    this.shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = Math.tanh(x * 2.6);
    }
    this.shaper.curve = curve;
    this.lp = ctx.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.Q.value = 1.4;
    this.body = ctx.createGain();
    this.body.gain.value = 0.55;
    this.osc.connect(this.shaper).connect(this.lp).connect(this.body).connect(this.out);

    this.sub = ctx.createOscillator();
    this.sub.type = 'sine';
    this.subGain = ctx.createGain();
    this.subGain.gain.value = 0.45;
    this.sub.connect(this.subGain).connect(this.out);

    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = ctx.createBufferSource();
    this.noise.buffer = buf;
    this.noise.loop = true;
    this.noiseBp = ctx.createBiquadFilter();
    this.noiseBp.type = 'bandpass';
    this.noiseBp.Q.value = 0.8;
    this.noiseGain = ctx.createGain();
    this.noiseGain.gain.value = 0;
    this.noise.connect(this.noiseBp).connect(this.noiseGain).connect(this.out);

    this.starter = ctx.createOscillator();
    this.starter.type = 'sawtooth';
    this.starter.frequency.value = 160;
    this.starterGain = ctx.createGain();
    this.starterGain.gain.value = 0;
    const starterLp = ctx.createBiquadFilter();
    starterLp.type = 'lowpass';
    starterLp.frequency.value = 900;
    this.starter.connect(starterLp).connect(this.starterGain).connect(this.out);

    this.osc.start();
    this.sub.start();
    this.noise.start();
    this.starter.start();
  }

  update(rpm: number, throttle: number, running: boolean, cranking: boolean, level: number) {
    const t = this.ctx.currentTime;
    const f = Math.max(4, rpm / 120); // half crank rate: uneven V-twin cycle
    this.osc.frequency.setTargetAtTime(f, t, 0.03);
    this.sub.frequency.setTargetAtTime(Math.max(20, rpm / 60), t, 0.03);
    this.lp.frequency.setTargetAtTime(240 + throttle * 1600 + rpm * 0.18, t, 0.05);
    this.noiseBp.frequency.setTargetAtTime(90 + rpm * 0.05, t, 0.05);
    this.noiseGain.gain.setTargetAtTime(running ? 0.05 + throttle * 0.16 : 0, t, 0.05);
    this.starterGain.gain.setTargetAtTime(cranking ? 0.12 : 0, t, 0.03);
    this.starter.frequency.setTargetAtTime(140 + Math.sin(t * 22) * 25, t, 0.02);
    const g = running ? 0.32 + throttle * 0.38 + Math.min(0.2, rpm / 25000) : cranking ? 0.12 : 0;
    this.out.gain.setTargetAtTime(g * level, t, 0.06);
  }
}

class AudioManager {
  ctx: AudioContext | null = null;
  master!: GainNode;
  musicGain!: GainNode;
  voiceGain!: GainNode;
  engineGain!: GainNode;
  sfxGain!: GainNode;
  private musicEl: HTMLAudioElement | null = null;
  private duck = 1;
  trackIndex = 0;
  private voiceCache = new Map<string, Promise<AudioBuffer>>();
  private voiceQueue: string[] = [];
  private voicePlaying = false;
  private subKey = 1;
  engine: EngineSynth | null = null;
  private horn: { stop: () => void } | null = null;
  ready = false;

  init() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 3;
    this.master.connect(comp).connect(ctx.destination);
    this.musicGain = ctx.createGain();
    this.voiceGain = ctx.createGain();
    this.engineGain = ctx.createGain();
    this.sfxGain = ctx.createGain();
    for (const g of [this.musicGain, this.voiceGain, this.engineGain, this.sfxGain]) g.connect(this.master);
    this.engine = new EngineSynth(ctx, this.engineGain);
    this.musicEl = new Audio();
    this.musicEl.preload = 'auto';
    this.musicEl.addEventListener('ended', () => this.next(false));
    const src = ctx.createMediaElementSource(this.musicEl);
    src.connect(this.musicGain);
    this.applyVolumes();
    this.ready = true;
  }

  applyVolumes() {
    if (!this.ctx) return;
    const s = save.settings;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(v(s.master), t, 0.05);
    this.musicGain.gain.setTargetAtTime(s.musicOn ? v(s.music) * this.duck : 0, t, 0.15);
    this.voiceGain.gain.setTargetAtTime(v(s.voice) * 1.25, t, 0.05);
    this.engineGain.gain.setTargetAtTime(v(s.engine), t, 0.05);
    this.sfxGain.gain.setTargetAtTime(v(s.engine) * 0.8 + 0.2, t, 0.05);
  }

  // ── Music ──────────────────────────────────────────────────────────────────
  playTrack(index: number, announce = false) {
    if (!this.musicEl) return;
    this.trackIndex = ((index % TRACKS.length) + TRACKS.length) % TRACKS.length;
    const tr = TRACKS[this.trackIndex];
    this.musicEl.src = `${BASE}audio/music/${tr.file}`;
    if (save.settings.musicOn) void this.musicEl.play().catch(() => {});
    store.set({ musicTrack: { title: tr.title, mood: tr.mood, playing: save.settings.musicOn, index: this.trackIndex } });
    if (announce) this.voice('dj_next');
  }

  playById(id: string) {
    const i = TRACKS.findIndex((t) => t.id === id);
    if (i >= 0 && (i !== this.trackIndex || this.musicEl?.paused || !this.musicEl?.src)) this.playTrack(i);
  }

  next(announce = true) {
    // Skip the finale track in normal rotation
    let i = this.trackIndex + 1;
    if (TRACKS[i % TRACKS.length]?.id === 'finale') i++;
    this.playTrack(i, announce && Math.random() < 0.5);
  }

  prev() {
    let i = this.trackIndex - 1;
    if (TRACKS[(i + TRACKS.length) % TRACKS.length]?.id === 'finale') i--;
    this.playTrack(i);
  }

  toggleMusic(on?: boolean) {
    save.settings.musicOn = on ?? !save.settings.musicOn;
    persist();
    if (this.musicEl) {
      if (save.settings.musicOn) void this.musicEl.play().catch(() => {});
      else this.musicEl.pause();
    }
    const tr = TRACKS[this.trackIndex];
    store.set({ musicTrack: { title: tr.title, mood: tr.mood, playing: save.settings.musicOn, index: this.trackIndex } });
    this.applyVolumes();
  }

  // ── Voice ──────────────────────────────────────────────────────────────────
  private load(id: string) {
    if (!this.voiceCache.has(id)) {
      const ext = id.startsWith('card_') ? 'm4a' : 'mp3';
      this.voiceCache.set(
        id,
        fetch(`${BASE}audio/voice/${id}.${ext}`)
          .then((r) => {
            if (!r.ok) throw new Error(`voice ${id}: ${r.status}`);
            return r.arrayBuffer();
          })
          .then((b) => this.ctx!.decodeAudioData(b)),
      );
    }
    return this.voiceCache.get(id)!;
  }

  preloadVoices(ids: string[]) {
    if (!this.ctx) return;
    ids.forEach((id) => void this.load(id).catch(() => {}));
  }

  /** Queue a voice line. Subtitles show while it plays. */
  voice(id: string, opts: { interrupt?: boolean } = {}) {
    if (!VOICE_BY_ID[id]) return;
    if (opts.interrupt) this.voiceQueue = [];
    if (this.voiceQueue.includes(id)) return;
    this.voiceQueue.push(id);
    if (!this.voicePlaying) void this.pump();
  }

  private async pump() {
    const id = this.voiceQueue.shift();
    if (!id) {
      this.voicePlaying = false;
      this.setDuck(1);
      store.set({ subtitle: null });
      return;
    }
    this.voicePlaying = true;
    const line = VOICE_BY_ID[id];
    const label = SPEAKER_LABEL[line.speaker];
    const key = this.subKey++;
    store.set({ subtitle: { key, speaker: label.ja ? `${label.ja} · ${label.en}` : '', ja: line.ja, en: line.en } });
    let dur = 2.5 + line.ja.length * 0.12;
    if (this.ctx) {
      try {
        const buf = await this.load(id);
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.voiceGain);
        this.setDuck(0.32);
        src.start();
        dur = buf.duration + 0.35;
      } catch {
        /* subtitles still show if audio fails */
      }
    }
    setTimeout(() => void this.pump(), dur * 1000);
  }

  private setDuck(d: number) {
    this.duck = d;
    this.applyVolumes();
  }

  // ── Engine ────────────────────────────────────────────────────────────────
  updateEngine(rpm: number, throttle: number, running: boolean, cranking: boolean) {
    this.engine?.update(rpm, throttle, running, cranking, 1);
  }

  silenceEngine() {
    this.engine?.update(0, 0, false, false, 0);
  }

  // ── SFX ────────────────────────────────────────────────────────────────────
  private tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.2, when = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfxGain);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  hornStart() {
    if (!this.ctx || this.horn) return;
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(0.16, ctx.currentTime, 0.01);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2200;
    const oscs = [415, 520].map((f) => {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f;
      o.connect(lp);
      o.start();
      return o;
    });
    lp.connect(g).connect(this.sfxGain);
    this.horn = {
      stop: () => {
        g.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
        oscs.forEach((o) => o.stop(ctx.currentTime + 0.15));
      },
    };
  }

  hornStop() {
    this.horn?.stop();
    this.horn = null;
  }

  tick(high: boolean) {
    this.tone(high ? 1900 : 1400, 0.04, 'square', 0.05);
  }

  chime() {
    this.tone(880, 0.5, 'sine', 0.14);
    this.tone(1320, 0.6, 'sine', 0.1, 0.08);
  }

  sparkle() {
    [1046, 1318, 1568, 2093].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.08, i * 0.06));
  }

  shutter() {
    this.tone(2400, 0.05, 'square', 0.08);
    this.tone(1200, 0.08, 'square', 0.06, 0.05);
  }

  click() {
    this.tone(1200, 0.03, 'triangle', 0.05);
  }

  thud() {
    this.tone(70, 0.25, 'sine', 0.35);
  }
}

export const audio = new AudioManager();
