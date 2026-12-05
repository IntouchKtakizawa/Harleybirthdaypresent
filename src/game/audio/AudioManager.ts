// Web Audio for Roadbound: music player, Japanese voice lines with subtitles
// (and music ducking), a synthesized V-twin engine with tyres and wind,
// environmental ambience, and world/interface sound effects.
//
// Mix:  music ─┐
//       voice ─┤
//       engine (EngineSynth → glue compressor → engine volume) ─┤
//       sfx (Sfx + Ambience) ─┴─ master ─ limiter (DynamicsCompressor) ─ safety soft-clip ─ out
import { save, persist } from '../save';
import { store } from '../../ui/store';
import { VOICE_BY_ID, SPEAKER_LABEL } from '../../data/voiceScript';
import type { Surface } from '../world/maps/types';
import { EngineSynth, type EngineState } from './EngineSynth';
import { Sfx } from './Sfx';
import { Ambience, type AmbienceKind } from './Ambience';
import { gainNode, makeBuffers, safetyCurve, v01 } from './dsp';

export type { Surface, EngineState, AmbienceKind };

const BASE = import.meta.env.BASE_URL;

/** The engine is the star: its bus runs hot and the glue compressor + master limiter keep it clean. */
const ENGINE_BUS_BOOST = 1.7;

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
  { id: 'coast_freedom', title: 'Coastline', mood: 'Classic guitar rock', file: 'coast_freedom.mp3' },
  { id: 'highway_heavy', title: 'Redline Highway', mood: 'Heavy hard rock', file: 'highway_heavy.mp3' },
  { id: 'finale', title: 'Golden Hour', mood: 'Sunset rock', file: 'finale.mp3' },
];

class AudioManager {
  ctx: AudioContext | null = null;
  master!: GainNode;
  musicGain!: GainNode;
  voiceGain!: GainNode;
  engineGain!: GainNode;
  sfxGain!: GainNode;
  private musicEl: HTMLAudioElement | null = null;
  private duck = 1; // voice ducking
  private engineDuck = 1; // music dips a little under a roaring engine
  trackIndex = 0;
  private voiceCache = new Map<string, Promise<AudioBuffer>>();
  private voiceQueue: string[] = [];
  private voicePlaying = false;
  private subKey = 1;
  engine: EngineSynth | null = null;
  private sfx: Sfx | null = null;
  private amb: Ambience | null = null;
  private pendingAmb: { kind: AmbienceKind; opts: { night: boolean; rain: boolean } } | null = null;
  ready = false;

  init() {
    if (this.ctx) {
      this.resume();
      return;
    }
    let ctx: AudioContext;
    try {
      ctx = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      return;
    }
    this.ctx = ctx;
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});

    // master → limiter → safety soft-clip → speakers
    this.master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 1;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.15;
    const half = gainNode(ctx, 0.5);
    const clip = ctx.createWaveShaper();
    clip.curve = safetyCurve();
    this.master.connect(limiter).connect(half).connect(clip).connect(ctx.destination);

    this.musicGain = ctx.createGain();
    this.voiceGain = ctx.createGain();
    this.engineGain = ctx.createGain();
    this.sfxGain = ctx.createGain();
    for (const g of [this.musicGain, this.voiceGain, this.engineGain, this.sfxGain]) g.connect(this.master);

    // engine bus: synth → glue compressor (even, dense loudness) → engine volume
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -16;
    glue.knee.value = 6;
    glue.ratio.value = 3.5;
    glue.attack.value = 0.004;
    glue.release.value = 0.12;
    glue.connect(this.engineGain);

    const bufs = makeBuffers(ctx);
    this.engine = new EngineSynth(ctx, bufs, glue);
    this.sfx = new Sfx(ctx, bufs, this.sfxGain);
    this.amb = new Ambience(ctx, bufs, this.sfxGain);
    if (this.pendingAmb) this.amb.set(this.pendingAmb.kind, this.pendingAmb.opts);

    this.musicEl = new Audio();
    this.musicEl.preload = 'auto';
    this.musicEl.addEventListener('ended', () => this.next(false));
    const src = ctx.createMediaElementSource(this.musicEl);
    src.connect(this.musicGain);
    this.applyVolumes();
    this.ready = true;
  }

  /**
   * Call from any keydown / pointerdown. Creates the AudioContext (via init)
   * or resumes it synchronously inside the user gesture.
   */
  resume() {
    if (!this.ctx) {
      this.init();
      return;
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }

  applyVolumes() {
    if (!this.ctx) return;
    const s = save.settings;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(v01(s.master), t, 0.05);
    this.musicGain.gain.setTargetAtTime(s.musicOn ? v01(s.music) * this.duck * this.engineDuck : 0, t, 0.15);
    this.voiceGain.gain.setTargetAtTime(v01(s.voice) * 1.25, t, 0.05);
    this.engineGain.gain.setTargetAtTime(v01(s.engine) * ENGINE_BUS_BOOST, t, 0.05);
    this.sfxGain.gain.setTargetAtTime(v01(s.sfx), t, 0.05);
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
    // 'finale' (Golden Hour) is kept out of the normal rotation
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
    if (!this.voicePlaying) void this.drainVoice();
  }

  private async drainVoice() {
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
        src.onended = () => src.disconnect();
        this.setDuck(0.32);
        src.start();
        dur = buf.duration + 0.35;
      } catch {
        /* subtitles still show if audio fails */
      }
    }
    setTimeout(() => void this.drainVoice(), dur * 1000);
  }

  private setDuck(d: number) {
    this.duck = d;
    this.applyVolumes();
  }

  // ── Engine / ride ─────────────────────────────────────────────────────────
  /** Call every frame while a bike exists (riding, or parked while walking). */
  updateEngine(s: EngineState) {
    if (!this.engine) return;
    this.engine.update(s);
    const d = 1 - 0.28 * this.engine.loudness;
    if (Math.abs(d - this.engineDuck) > 0.03) {
      this.engineDuck = d;
      this.applyVolumes();
    }
  }

  /** Starter whirr, then a strong catch / rev blip into idle. */
  engineStart() {
    this.engine?.start();
  }

  /** Ignition off: rpm sags with a few chugs and a final one. */
  engineStop() {
    this.engine?.stop();
  }

  /** Gear change: brief torque cut + clunk. The rpm change comes from the game. */
  shift(up: boolean) {
    this.engine?.shift(up);
  }

  /** Hard mute of engine, tyres, wind and crash scrape (leaving the ride). */
  silenceEngine() {
    this.engine?.silence();
    this.sfx?.scrape(0);
    if (this.engineDuck !== 1) {
      this.engineDuck = 1;
      this.applyVolumes();
    }
  }

  // ── World / crash ─────────────────────────────────────────────────────────
  hornStart() {
    this.resume(); // the first press may arrive before any other gesture handler
    this.sfx?.hornStart();
  }

  hornStop() {
    this.sfx?.hornStop();
  }

  impact(strength: number, kind: 'metal' | 'body' | 'soft') {
    this.sfx?.impact(strength, kind);
  }

  /** Continuous metal-on-road slide; call every frame, 0 to stop. */
  scrape(level: number) {
    this.sfx?.scrape(level);
  }

  footstep(surface: Surface, run: boolean) {
    this.sfx?.footstep(surface, run);
  }

  setAmbience(kind: AmbienceKind, opts: { night: boolean; rain: boolean }) {
    this.pendingAmb = { kind, opts: { night: !!opts?.night, rain: !!opts?.rain } };
    this.amb?.set(kind, this.pendingAmb.opts);
  }

  cash() {
    this.sfx?.cash();
  }

  discover() {
    this.sfx?.discover();
  }

  error() {
    this.sfx?.error();
  }

  mission() {
    this.sfx?.mission();
  }

  /** Fuel pump running (on) / stopped (off). */
  pump(on: boolean) {
    this.sfx?.pump(on);
  }

  jump() {
    this.sfx?.jump();
  }

  land() {
    this.sfx?.land();
  }

  // ── Interface ─────────────────────────────────────────────────────────────
  private tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.2, when = 0) {
    this.sfx?.tone(freq, dur, type, gain, when);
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
