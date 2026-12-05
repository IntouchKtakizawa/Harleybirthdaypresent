// The game director: renderer, scenes (garage / worlds), riding, story,
// finale, photo mode, achievements and the main loop.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { input } from './input';
import { save, persist } from './save';
import { store, pushToast } from '../ui/store';
import { audio, TRACKS } from './audio/AudioManager';
import { BIKES, BIKE_BY_ID, type BikeSpec } from './bikes/catalog';
import { buildBike, getCustom, type BikeRig } from './bikes/BikeModel';
import { BikeController } from './physics/BikeController';
import { CameraRig, RIDE_CAMS, CAM_LABEL } from './CameraRig';
import { Garage } from './world/Garage';
import { Environment, TIMES, WEATHERS, type TimeOfDay, type Weather } from './world/Environment';
import type { BuiltWorld, WorldDef } from './world/worlds/common';
import { KYOTO } from './world/worlds/kyoto';
import { TOKYO } from './world/worlds/tokyo';
import { COAST } from './world/worlds/coast';
import { HIGHWAY } from './world/worlds/highway';
import { token49, checkpointArch } from './world/props';
import { CHAPTERS, ACH_BY_ID, type Chapter } from './story';

export const WORLDS: WorldDef[] = [KYOTO, TOKYO, COAST, HIGHWAY];
export const WORLD_BY_ID: Record<string, WorldDef> = Object.fromEntries(WORLDS.map((w) => [w.id, w]));
export const TOTAL_TOKENS = 28;

type Mode = 'idle' | 'menu' | 'garage' | 'garageRide' | 'ride' | 'finale';

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));

const VignetteShader = {
  uniforms: { tDiffuse: { value: null }, strength: { value: 0.35 }, sat: { value: 1.0 }, sepia: { value: 0.0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float strength; uniform float sat; uniform float sepia; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); float l = dot(c.rgb, vec3(0.299,0.587,0.114));
      c.rgb = mix(vec3(l), c.rgb, sat);
      vec3 sp = vec3(l*1.07, l*0.88, l*0.66); c.rgb = mix(c.rgb, sp, sepia);
      float d = distance(vUv, vec2(0.5)); c.rgb *= 1.0 - smoothstep(0.45, 0.95, d) * strength; gl_FragColor = c; }`,
};

export class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, 1, 0.1, 30000);
  rig: CameraRig;
  composer: EffectComposer | null = null;
  bloom: UnrealBloomPass | null = null;
  vignette: ShaderPass | null = null;
  clock = new THREE.Clock();
  mode: Mode = 'idle';
  paused = false;
  photo = false;
  garage: Garage | null = null;
  garageRigs = new Map<string, BikeRig>();
  roomEnv: THREE.Texture | null = null;
  world: BuiltWorld | null = null;
  worldDef: WorldDef | null = null;
  env: Environment | null = null;
  bike: BikeController | null = null;
  bikeRig: BikeRig | null = null;
  headlight: THREE.SpotLight;
  tailGlow: THREE.PointLight;
  headlightsOn = true;
  indicator: -1 | 0 | 1 = 0;
  private indTimer = 0;
  private indOn = false;
  private indAuto = 0;
  chapter: Chapter | null = null;
  cpIndex = 0;
  private cpArch: THREE.Object3D | null = null;
  private tokens: { mesh: THREE.Object3D; key: string }[] = [];
  private scenicSeen = new Set<string>();
  private lampLights: THREE.PointLight[] = [];
  private lampTimer = 0;
  private hudTimer = 0;
  private hornPrev = false;
  private t = 0;
  private finaleT = 0;
  private fireworks: { pts: THREE.Points; vel: Float32Array; life: number }[] = [];
  private fwTimer = 0;
  private destinationIdx = -1;
  private arrivedPrompt = false;
  private menuOrbit = 0;
  private reachedTon = false;
  private lastBump = -10;
  private rideStartOdo = 0;
  minimapCache: { pts: [number, number][]; map: (x: number, z: number) => [number, number] } | null = null;
  garageRideTarget: 'world' | 'chapter1' = 'world';
  rideWorldId = 'kyoto';
  pendingChapterAfterGarage = false;

  constructor(container: HTMLElement) {
    const q = save.settings.quality;
    this.renderer = new THREE.WebGLRenderer({ antialias: q !== 'low', powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = q === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);
    this.rig = new CameraRig(this.camera, this.renderer.domElement);
    this.scene.add(this.camera);

    this.headlight = new THREE.SpotLight('#fff4dc', 0, 90, 0.42, 0.45, 1.3);
    this.headlight.castShadow = false;
    this.headlight.shadow.mapSize.set(1024, 1024);
    this.headlight.shadow.bias = -0.0008;
    this.scene.add(this.headlight, this.headlight.target);
    this.tailGlow = new THREE.PointLight('#ff2010', 0, 6, 2);
    this.scene.add(this.tailGlow);
    for (let i = 0; i < 6; i++) {
      const l = new THREE.PointLight('#ffcf8f', 0, 38, 1.4);
      this.lampLights.push(l);
      this.scene.add(l);
    }

    this.setupComposer();
    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.bindInput();
    this.renderer.setAnimationLoop(() => this.loop());
  }

  private pixelRatio() {
    const q = save.settings.quality;
    const dpr = window.devicePixelRatio || 1;
    return q === 'high' ? Math.min(dpr, 1.6) : q === 'medium' ? Math.min(dpr, 1.2) : 1;
  }

  private setupComposer() {
    const q = save.settings.quality;
    this.composer?.dispose();
    this.composer = null;
    this.bloom = null;
    const c = new EffectComposer(this.renderer);
    c.addPass(new RenderPass(this.scene, this.camera));
    if (q !== 'low') {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.32, 0.32, 0.92);
      c.addPass(this.bloom);
    }
    this.vignette = new ShaderPass(VignetteShader);
    c.addPass(this.vignette);
    c.addPass(new OutputPass());
    this.composer = c;
  }

  applyQuality() {
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.shadowMap.type = save.settings.quality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.headlight.castShadow = false;
    this.setupComposer();
    this.resize();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.bloom?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ── Input ────────────────────────────────────────────────────────────────
  private bindInput() {
    input.on('engine', () => this.toggleEngine());
    input.on('camera', () => this.cycleCamera());
    input.on('headlights', () => {
      if (!this.bikeRig) return;
      this.headlightsOn = !this.headlightsOn;
      audio.click();
      store.setHud({ headlights: this.headlightsOn });
    });
    input.on('music', () => audio.toggleMusic());
    input.on('nextTrack', () => audio.next(true));
    input.on('pause', () => {
      const s = store.get().screen;
      if (this.photo) return this.exitPhoto();
      if (s === 'ride') this.pause();
      else if (s === 'paused') this.resume();
    });
    input.on('indLeft', () => this.setIndicator(this.indicator === -1 ? 0 : -1));
    input.on('indRight', () => this.setIndicator(this.indicator === 1 ? 0 : 1));
    input.on('photo', () => {
      if (this.photo) this.exitPhoto();
      else if (store.get().screen === 'ride') this.enterPhoto();
    });
    input.on('time', () => this.cycleTime());
    input.on('weather', () => this.cycleWeather());
    input.on('catchphrase', () => {
      if (!audio.ready) return;
      audio.voice('dj_catchphrase');
      this.achieve('sabai');
    });
    input.on('interact', () => {
      if (this.mode === 'garage' && store.get().screen === 'garage' && store.get().garageMode !== 'customize') this.rideFromGarage();
      if (this.mode === 'ride' && this.arrivedPrompt && this.bike && this.world && this.bike.kmh < 8 && Math.abs(this.world.track.indexDelta(this.bike.hint.i, this.destinationIdx)) < 150) this.beginFinale();
    });
  }

  private setIndicator(v: -1 | 0 | 1) {
    if (!this.bike) return;
    this.indicator = v;
    this.indAuto = 14;
    audio.click();
    store.setHud({ indicator: v });
  }

  toggleEngine() {
    const b = this.bike;
    if (!b || this.paused || this.photo || this.mode === 'finale') return;
    if (b.engineOn || b.starting > 0) {
      b.stopEngine();
      audio.thud();
      store.setHud({ engineOn: false });
      return;
    }
    if (b.startEngine()) {
      store.set({ hint: null });
      setTimeout(() => {
        if (!this.bike?.engineOn) return;
        store.setHud({ engineOn: true });
        this.achieve('first_ride');
        if (this.mode === 'garageRide' && this.garage) {
          this.garage.doorTarget = 1;
          if (this.garageRideTarget === 'chapter1') audio.voice('navi_controls');
          else store.set({ hint: 'The door is open — ride out to the road' });
        }
      }, 1150);
    }
  }

  cycleCamera() {
    if (!this.bike || this.photo || this.mode === 'finale') return;
    const i = RIDE_CAMS.indexOf(this.rig.mode);
    const m = RIDE_CAMS[(i + 1) % RIDE_CAMS.length];
    this.rig.setMode(m);
    store.setHud({ camera: CAM_LABEL[m] });
  }

  cycleTime() {
    if (!this.env || this.mode !== 'ride' || this.chapter) return;
    const t = TIMES[(TIMES.indexOf(this.env.time) + 1) % TIMES.length];
    this.setTimeWeather(t, this.env.weather);
  }

  cycleWeather() {
    if (!this.env || this.mode !== 'ride' || this.chapter) return;
    const w = WEATHERS[(WEATHERS.indexOf(this.env.weather) + 1) % WEATHERS.length];
    this.setTimeWeather(this.env.time, w);
  }

  setTimeWeather(t: TimeOfDay, w: Weather) {
    if (!this.env || !this.world) return;
    this.env.set(t, w);
    this.applyNightGlow();
    const wet = w === 'rain';
    this.world.roadMat.roughness = wet ? 0.28 : 0.8;
    this.world.roadMat.metalness = wet ? 0.25 : 0.0;
    this.world.roadMat.color.set(wet ? '#8d8f94' : '#ffffff');
    store.setHud({ timeOfDay: t, weather: w });
    if (t === 'night') this.achieve('night');
    if (w === 'rain') this.achieve('rain');
  }

  private applyNightGlow() {
    if (!this.world || !this.env) return;
    const night = this.env.isNight || this.env.time === 'sunset' ? (this.env.isNight ? 1 : 0.45) : 0;
    for (const g of this.world.nightGlow) {
      const v = THREE.MathUtils.lerp(g.day, g.night, night);
      const m = g.mat as THREE.Material & { emissiveIntensity?: number; color?: THREE.Color };
      if (m.emissiveIntensity !== undefined && !(m as THREE.MeshBasicMaterial).isMeshBasicMaterial) m.emissiveIntensity = v;
      else m.color?.setScalar(v);
    }
  }

  // ── Achievements ────────────────────────────────────────────────────────
  achieve(id: string) {
    if (save.achievements.includes(id)) return;
    const a = ACH_BY_ID[id];
    if (!a) return;
    save.achievements.push(id);
    persist();
    pushToast({ kind: 'achievement', title: `Achievement · ${a.title}`, body: a.desc + (a.unlocks ? ' New garage decoration unlocked.' : '') }, 5200);
    audio.chime();
  }

  // ── Garage / menu ────────────────────────────────────────────────────────
  private ensureGarage() {
    if (!this.garage) {
      this.garage = new Garage();
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.roomEnv = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      pm.dispose();
    }
    return this.garage;
  }

  availableBikes(): BikeSpec[] {
    return BIKES.filter((b) => !b.secret || save.unlocked49);
  }

  private populateGarage() {
    const g = this.ensureGarage();
    const bikes = this.availableBikes();
    bikes.forEach((spec, i) => {
      let rig = this.garageRigs.get(spec.id);
      if (!rig) {
        rig = buildBike(spec, getCustom(spec, save.custom[spec.id]));
        this.garageRigs.set(spec.id, rig);
      }
      const bay = g.bays[i % g.bays.length];
      rig.root.position.copy(bay.pos).setY(0.12);
      rig.root.rotation.set(0, bay.heading, 0);
      rig.body.rotation.set(0, 0, 0);
      rig.body.position.y = 0;
      rig.steerPivot.rotation.y = -0.25;
      rig.headlightMat.emissiveIntensity = 0.5;
      rig.brakeMat.emissiveIntensity = 0.4;
      if (rig.root.parent !== g.group) g.group.add(rig.root);
    });
    const unlockedDecos = new Set<string>();
    for (const id of save.achievements) {
      const u = ACH_BY_ID[id]?.unlocks;
      if (u) unlockedDecos.add(u);
    }
    if (save.journeyComplete) unlockedDecos.add('lantern');
    g.setDecorations(unlockedDecos);
  }

  private showGarageScene() {
    this.clearWorld();
    const g = this.ensureGarage();
    this.populateGarage();
    if (g.group.parent !== this.scene) this.scene.add(g.group);
    this.scene.environment = this.roomEnv;
    this.scene.environmentIntensity = 0.55;
    this.scene.background = new THREE.Color('#050506');
    this.scene.fog = null;
    this.renderer.toneMappingExposure = 0.9;
    this.rig.floorAt = () => 0;
    this.rig.bounds = { minX: -20.5, maxX: 20.5, minZ: -13.5, maxZ: 13.5 };
  }

  enterMenu() {
    this.chapter = null;
    this.endRide();
    this.showGarageScene();
    this.mode = 'menu';
    this.garage!.doorTarget = 0.35;
    const idx = Math.max(0, this.availableBikes().findIndex((b) => b.id === save.selectedBike));
    this.focusBay(idx, true);
    this.rig.setMode('orbit');
    this.rig.orbitAuto = 0.08;
    this.rig.orbitDist = 6.5;
    this.rig.orbitPitch = 0.12;
    audio.playById('menu_anthem');
    store.set({ screen: 'menu', mission: null, hint: null });
  }

  enterGarage() {
    this.chapter = null;
    this.endRide();
    this.showGarageScene();
    this.mode = 'garage';
    this.garage!.doorTarget = 0;
    const idx = Math.max(0, this.availableBikes().findIndex((b) => b.id === save.selectedBike));
    store.set({ screen: 'garage', garageMode: 'showroom', garageIndex: idx, mission: null, hint: null });
    this.focusBay(idx, false);
    this.rig.setMode('orbit');
    if (!save.seenWelcome) {
      save.seenWelcome = true;
      persist();
      audio.voice('navi_welcome');
      audio.voice('navi_choose');
    }
  }

  focusBay(i: number, snap = false) {
    const g = this.ensureGarage();
    const bikes = this.availableBikes();
    const n = bikes.length;
    i = ((i % n) + n) % n;
    const bay = g.bays[i % g.bays.length];
    this.rig.target.copy(bay.pos).add(new THREE.Vector3(0, 0.75, 0));
    this.rig.orbitYaw = bay.heading + 0.9;
    this.rig.orbitPitch = 0.16;
    this.rig.orbitDist = 4.8;
    this.rig.orbitAuto = 0.06;
    if (snap) this.rig.snapOrbit();
    save.selectedBike = bikes[i].id;
    persist();
    store.set({ garageIndex: i });
  }

  setGarageMode(m: 'showroom' | 'walk' | 'customize') {
    store.set({ garageMode: m });
    if (m === 'walk') {
      this.rig.setMode('walk');
      this.rig.walkPos.set(0, 1.7, -9);
      this.rig.walkYaw = 0;
      this.rig.walkPitch = -0.08;
    } else {
      this.rig.setMode('orbit');
      this.focusBay(store.get().garageIndex);
      if (m === 'customize') {
        this.rig.orbitDist = 4.2;
        this.rig.orbitAuto = 0.1;
      }
    }
  }

  /** Rebuild a bike after customisation. */
  updateCustom(id: string, patch: Partial<import('./save').BikeCustom>) {
    const spec = BIKE_BY_ID[id];
    save.custom[id] = { ...getCustom(spec, save.custom[id]), ...patch };
    persist();
    const old = this.garageRigs.get(id);
    if (old) {
      old.root.parent?.remove(old.root);
      old.dispose();
      this.garageRigs.delete(id);
    }
    this.populateGarage();
    this.achieve('custom');
  }

  garageRadio() {
    if (!save.radioSponsorHeard) {
      save.radioSponsorHeard = true;
      persist();
      audio.voice('dj_intro');
      audio.voice('dj_sponsor');
      audio.voice('dj_birthday');
      setTimeout(() => this.achieve('radio'), 9000);
      audio.playById('ride_blues');
    } else {
      audio.next(true);
    }
  }

  /** Ride the selected bike out of the garage. */
  rideFromGarage(target: 'world' | 'chapter1' = this.chapter?.n === 1 ? 'chapter1' : 'world') {
    const g = this.ensureGarage();
    if (this.mode !== 'garage' && this.mode !== 'menu') this.showGarageScene();
    this.populateGarage();
    this.garageRideTarget = target;
    const spec = BIKE_BY_ID[save.selectedBike] ?? BIKES[0];
    const rig = this.garageRigs.get(spec.id)!;
    this.bikeRig = rig;
    rig.headlightMat.emissiveIntensity = 0.3;
    const others = this.availableBikes()
      .filter((b) => b.id !== spec.id)
      .map((b) => this.garageRigs.get(b.id)!.root.position.clone());
    g.setObstacles(others);
    this.bike = new BikeController(spec.handling, rig, g.ground);
    this.bike.place(new THREE.Vector3(0, 0, 3), Math.PI);
    this.hookBike();
    this.mode = 'garageRide';
    g.doorTarget = 0;
    this.rig.floorAt = () => 0;
    this.rig.setMode('chase');
    this.rig.snapBehind(this.bike);
    this.indicator = 0;
    this.headlightsOn = true;
    this.rideStartOdo = save.odometerKm;
    store.set({ screen: 'ride', hint: 'Press E to start the engine', mission: this.chapter ? { chapterTitle: `Chapter 1 · ${this.chapter.title}`, objective: this.chapter.objective, progress: '' } : { chapterTitle: 'Free Ride', objective: 'Start the engine and ride out to the road', progress: WORLD_BY_ID[this.rideWorldId].name } });
    store.setHud({ engineOn: false, camera: CAM_LABEL.chase, worldName: 'The Garage', headlights: true, indicator: 0 });
    if (target !== 'chapter1') audio.voice('navi_engine');
  }

  private hookBike() {
    if (!this.bike) return;
    this.bike.onWall = (s) => {
      if (s > 0.25 && Math.random() < 0.08) audio.thud();
    };
  }

  // ── Worlds ───────────────────────────────────────────────────────────────
  private clearWorld() {
    if (this.world) {
      this.scene.remove(this.world.group);
      this.world.group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh || (o as THREE.Points).isPoints || (o as THREE.LineSegments).isLineSegments) {
          m.geometry?.dispose();
        }
      });
      this.world = null;
    }
    if (this.env) {
      this.env.dispose();
      this.env = null;
    }
    this.tokens = [];
    this.cpArch = null;
    this.fireworks.forEach((f) => this.scene.remove(f.pts));
    this.fireworks = [];
    this.lampLights.forEach((l) => (l.intensity = 0));
  }

  private endRide() {
    if (this.bikeRig && ![...this.garageRigs.values()].includes(this.bikeRig)) {
      this.scene.remove(this.bikeRig.root);
      this.bikeRig.dispose();
    }
    this.bike = null;
    this.bikeRig = null;
    this.headlight.intensity = 0;
    this.tailGlow.intensity = 0;
    audio.silenceEngine();
    audio.hornStop();
    this.photo = false;
    this.paused = false;
    this.arrivedPrompt = false;
    input.enabled = true;
  }

  async loadWorld(id: string, opts: { chapter?: Chapter; time?: TimeOfDay; weather?: Weather } = {}) {
    const def = WORLD_BY_ID[id];
    store.set({ screen: 'loading', loadingText: `${def.name} · ${def.nameJa}`, loadingProgress: 0.1, hint: null });
    this.endRide();
    this.mode = 'idle';
    if (this.garage?.group.parent) this.scene.remove(this.garage.group);
    this.clearWorld();
    await nextFrame();
    await nextFrame();
    store.set({ loadingProgress: 0.35 });
    await nextFrame();
    const q = save.settings.quality;
    const world = def.build(q);
    store.set({ loadingProgress: 0.75 });
    await nextFrame();
    this.world = world;
    this.worldDef = def;
    this.scene.add(world.group);
    this.env = new Environment(this.renderer, this.scene, q === 'high' ? 2048 : 1024);
    this.env.fogScale = world.fogScale;
    this.setTimeWeather(opts.time ?? def.defaultTime, opts.weather ?? def.defaultWeather);
    this.minimapCache = world.track.minimapPath(180);

    // player bike
    const spec = BIKE_BY_ID[save.selectedBike] ?? BIKES[0];
    const rig = buildBike(spec, getCustom(spec, save.custom[spec.id]));
    this.scene.add(rig.root);
    this.bikeRig = rig;
    this.bike = new BikeController(spec.handling, rig, world.track);
    this.hookBike();
    const startFrac = opts.chapter?.startFrac ?? world.spawnFrac;
    const f = world.track.frameAt(startFrac);
    const lane = -world.track.halfWidth * 0.45; // keep left, as in Japan
    const p = f.p.clone().addScaledVector(f.r, lane);
    this.bike.place(p, Math.atan2(f.t.x, f.t.z), f.i);
    this.bike.engineOn = true;
    this.rig.floorAt = (x, z) => (this.world && this.bike ? this.world.track.heightAt(x, z, this.bike.hint.i) : 0);
    this.rig.setMode('chase');
    this.rig.snapBehind(this.bike);
    this.headlightsOn = true;
    this.indicator = 0;

    // tokens
    this.tokens = [];
    world.collectibles.forEach((pos, k) => {
      const key = `${id}:${k}`;
      if (save.collectibles.includes(key)) return;
      const mesh = token49();
      mesh.position.copy(pos);
      world.group.add(mesh);
      this.tokens.push({ mesh, key });
    });
    this.scenicSeen.clear();

    // chapter setup
    this.chapter = opts.chapter ?? null;
    this.cpIndex = 0;
    this.destinationIdx = -1;
    if (world.decorations) world.decorations.visible = !!this.chapter?.destination;
    if (this.chapter?.destination && world.destinationFrac !== undefined) {
      this.destinationIdx = Math.floor(world.destinationFrac * world.track.count);
    }
    this.placeCheckpointArch();

    if (!save.worldsVisited.includes(id)) {
      save.worldsVisited.push(id);
      if (save.worldsVisited.length >= 4) this.achieve('all_worlds');
    }
    save.lastWorld = id;
    persist();
    this.rideWorldId = id;
    this.rideStartOdo = save.odometerKm;
    this.reachedTon = false;
    store.set({ loadingProgress: 1 });
    await nextFrame();
    this.mode = 'ride';
    store.set({ screen: 'ride' });
    store.setHud({ worldName: def.name, engineOn: true, camera: CAM_LABEL.chase, headlights: true, indicator: 0, trip: 0 });
    this.updateMission();
    if (this.chapter) {
      store.set({ chapterCard: { ja: `チャプター${this.chapter.n}　${this.chapter.titleJa}`, en: `Chapter ${this.chapter.n} — ${this.chapter.title}` } });
      setTimeout(() => store.set({ chapterCard: null }), 4200);
      audio.voice(this.chapter.card, { interrupt: true });
      this.chapter.intro.forEach((v) => audio.voice(v));
      audio.playById(this.chapter.destination ? 'coast_freedom' : def.music);
    } else {
      audio.playById(def.music);
      if (id === 'kyoto') audio.voice('oyassan_intro');
      if (id === 'tokyo') audio.voice('dj_tokyo');
    }
  }

  private placeCheckpointArch() {
    if (!this.world) return;
    if (this.cpArch) {
      this.world.group.remove(this.cpArch);
      this.cpArch = null;
    }
    if (!this.chapter) return;
    const cps = this.world.checkpoints;
    if (this.chapter.destination) {
      if (this.cpIndex === 0 && this.world.destinationFrac !== undefined) {
        this.cpArch = checkpointArch(this.world.track, this.world.destinationFrac - 0.004, 'BIRTHDAY POINT', '#ffb347');
        this.world.group.add(this.cpArch);
      }
      return;
    }
    const cp = cps[this.cpIndex];
    if (!cp) return;
    this.cpArch = checkpointArch(this.world.track, cp.frac, `${cp.en.toUpperCase()} · ${cp.ja}`);
    this.world.group.add(this.cpArch);
  }

  private updateMission() {
    if (!this.world) return;
    if (!this.chapter) {
      const found = save.collectibles.filter((k) => k.startsWith(this.world!.id + ':')).length;
      store.set({ mission: { chapterTitle: 'Free Roam', objective: `Golden 49 tokens: ${found} / ${this.world.collectibles.length}`, progress: `Scenic stops: ${this.world.scenic.map((s) => s.en).join(' · ')}` } });
      return;
    }
    const cps = this.world.checkpoints;
    const progress = this.chapter.destination ? (this.arrivedPrompt ? 'Stop the bike and press Enter' : 'Follow the lanterns to the Birthday Point') : `Marker ${Math.min(this.cpIndex + 1, cps.length)} / ${cps.length}: ${cps[this.cpIndex]?.en ?? '—'}`;
    store.set({ mission: { chapterTitle: `Chapter ${this.chapter.n} · ${this.chapter.title}`, objective: this.chapter.objective, progress } });
  }

  // ── Story ────────────────────────────────────────────────────────────────
  startChapter(n: number) {
    const ch = CHAPTERS.find((c) => c.n === n);
    if (!ch) return;
    this.chapter = ch;
    if (ch.world === 'garage') {
      this.endRide();
      this.showGarageScene();
      this.mode = 'garage';
      this.chapter = ch;
      const idx = Math.max(0, this.availableBikes().findIndex((b) => b.id === save.selectedBike));
      store.set({ screen: 'garage', garageMode: 'showroom', garageIndex: idx, chapterCard: { ja: 'チャプター1　はじめての走り', en: 'Chapter 1 — The First Ride' } });
      setTimeout(() => store.set({ chapterCard: null }), 4200);
      this.focusBay(idx, true);
      this.rig.setMode('orbit');
      audio.voice('card_ch1', { interrupt: true });
      audio.voice('navi_welcome');
      audio.voice('navi_choose');
      audio.playById('ride_blues');
      store.set({ mission: { chapterTitle: 'Chapter 1 · The First Ride', objective: 'Choose your motorcycle, then press "Ride this bike"', progress: '' } });
      return;
    }
    void this.loadWorld(ch.world, { chapter: ch, time: ch.time, weather: ch.weather });
  }

  private completeChapter() {
    const ch = this.chapter;
    if (!ch) return;
    audio.voice(ch.n === 1 ? 'navi_ch1_done' : 'navi_chapter_clear');
    save.chapter = Math.max(save.chapter, ch.n + 1);
    if (ch.n === 2) this.achieve('kyoto');
    if (ch.n === 3) this.achieve('tokyo');
    if (ch.n === 4) this.achieve('coast');
    persist();
    pushToast({ kind: 'checkpoint', title: `Chapter ${ch.n} complete`, body: ch.title }, 4000);
    store.set({ screen: 'chapterClear', hint: null });
    this.paused = true;
  }

  continueJourney() {
    const next = (this.chapter?.n ?? 0) + 1;
    this.paused = false;
    if (next <= 5) this.startChapter(next);
    else this.enterMenu();
  }

  private beginFinale() {
    if (!this.world || !this.bike || this.mode === 'finale') return;
    this.mode = 'finale';
    this.arrivedPrompt = false;
    input.enabled = false;
    // Park the bike at the lookout, next to the lanterns.
    {
      const tr = this.world.track;
      const f = tr.frameAt(this.world.destinationFrac ?? 0.5);
      const seaSign = Math.sign(f.r.x * f.p.x + f.r.z * f.p.z) || 1;
      const p = f.p.clone().addScaledVector(f.r, seaSign * (tr.halfWidth + 0.6));
      this.bike.place(p, Math.atan2(f.t.x, f.t.z), f.i);
    }
    this.bike.frozen = true;
    this.bike.speed = 0;
    this.bike.stopEngine();
    store.setHud({ engineOn: false });
    store.set({ screen: 'finale', finaleStage: 0, hint: null, mission: null, subtitle: null, chapterCard: null });
    this.finaleT = 0;
    if (this.world.decorations) this.world.decorations.visible = true;
    this.env?.set('sunset', 'clear');
    this.applyNightGlow();
    audio.voice('navi_arrive', { interrupt: true });
    audio.playById('finale');
    this.rig.setMode('orbit');
    const f = this.world.track.frameAt(this.world.destinationFrac ?? 0.5);
    this.rig.target.copy(this.bike.pos).add(new THREE.Vector3(0, 1.2, 0)).addScaledVector(f.r, Math.sign(f.r.x * f.p.x + f.r.z * f.p.z) * 3);
    this.rig.orbitDist = 9;
    this.rig.orbitPitch = 0.22;
    this.rig.orbitYaw = this.bike.heading + Math.PI * 0.7;
    this.rig.orbitAuto = 0.09;
    save.journeyComplete = true;
    save.chapter = 6;
    const newly = !save.unlocked49;
    save.unlocked49 = true;
    if (newly) save.selectedBike = save.selectedBike; // keep current choice
    persist();
  }

  private updateFinale(dt: number) {
    this.finaleT += dt;
    const t = this.finaleT;
    const stages = [3, 6, 21, 27, 31];
    let stage = 0;
    for (const s of stages) if (t > s) stage++;
    if (stage !== store.get().finaleStage) {
      store.set({ finaleStage: stage });
      if (stage === 1) audio.voice('narr_finale');
      if (stage === 4) audio.voice('dj_catchphrase');
      if (stage === 5) {
        audio.voice('navi_reward');
        this.achieve('birthday');
      }
    }
    this.fwTimer -= dt;
    if (t > 5 && this.fwTimer <= 0 && this.world) {
      this.fwTimer = 0.6 + Math.random() * 0.9;
      this.spawnFirework();
    }
  }

  private spawnFirework() {
    if (!this.bike || !this.world) return;
    const f = this.world.track.frameAt(this.world.destinationFrac ?? 0.5);
    const seaSign = Math.sign(f.r.x * f.p.x + f.r.z * f.p.z) || 1;
    const c = this.bike.pos.clone().addScaledVector(f.r, seaSign * (60 + Math.random() * 80)).addScaledVector(f.t, (Math.random() - 0.5) * 120);
    c.y += 40 + Math.random() * 40;
    const N = 160;
    const pos = new Float32Array(N * 3);
    const vel = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = c.x;
      pos[i * 3 + 1] = c.y;
      pos[i * 3 + 2] = c.z;
      const v = new THREE.Vector3().randomDirection().multiplyScalar(14 + Math.random() * 6);
      vel.set([v.x, v.y, v.z], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const col = new THREE.Color().setHSL(Math.random() < 0.5 ? 0.09 + Math.random() * 0.05 : Math.random(), 0.9, 0.62);
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: col, size: 1.4, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.scene.add(pts);
    this.fireworks.push({ pts, vel, life: 2.4 });
    audio.thud();
  }

  private updateFireworks(dt: number) {
    this.fireworks = this.fireworks.filter((fw) => {
      fw.life -= dt;
      const p = fw.pts.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        fw.vel[i * 3 + 1] -= 9.8 * dt * 0.5;
        fw.vel[i * 3] *= 0.985;
        fw.vel[i * 3 + 2] *= 0.985;
        p.setXYZ(i, p.getX(i) + fw.vel[i * 3] * dt, p.getY(i) + fw.vel[i * 3 + 1] * dt, p.getZ(i) + fw.vel[i * 3 + 2] * dt);
      }
      p.needsUpdate = true;
      (fw.pts.material as THREE.PointsMaterial).opacity = Math.max(0, fw.life / 2.4);
      if (fw.life <= 0) {
        this.scene.remove(fw.pts);
        fw.pts.geometry.dispose();
        return false;
      }
      return true;
    });
  }

  finishFinale(action: 'garage' | 'ride') {
    input.enabled = true;
    if (action === 'garage') {
      save.selectedBike = 'the-49-special';
      persist();
      this.enterGarage();
    } else {
      this.chapter = null;
      this.mode = 'ride';
      if (this.bike) {
        this.bike.frozen = false;
        this.bike.engineOn = true;
      }
      this.rig.setMode('chase');
      store.set({ screen: 'ride' });
      store.setHud({ engineOn: true });
      this.updateMission();
      audio.playById('coast_freedom');
    }
  }

  // ── Pause / photo ────────────────────────────────────────────────────────
  pause() {
    this.paused = true;
    audio.hornStop();
    store.set({ screen: 'paused' });
  }
  resume() {
    this.paused = false;
    store.set({ screen: 'ride' });
  }

  enterPhoto() {
    if (!this.bike) return;
    this.photo = true;
    this.paused = true;
    this.rig.setMode('photo');
    this.rig.target.copy(this.bike.pos).add(new THREE.Vector3(0, 0.9, 0));
    this.rig.orbitDist = 5;
    this.rig.orbitPitch = 0.15;
    this.rig.orbitYaw = this.bike.heading + 2.2;
    this.rig.orbitAuto = 0;
    store.set({ screen: 'photo' });
    audio.voice('navi_photo');
  }

  exitPhoto() {
    this.photo = false;
    this.paused = false;
    this.rig.setMode('chase');
    this.setFilter('none');
    store.set({ screen: 'ride' });
  }

  setFilter(name: string) {
    if (!this.vignette) return;
    const u = this.vignette.uniforms;
    u.sat.value = name === 'bw' ? 0 : name === 'cinematic' ? 0.8 : name === 'warm' ? 1.15 : 1;
    u.sepia.value = name === 'warm' ? 0.25 : name === 'vintage' ? 0.65 : 0;
    u.strength.value = name === 'cinematic' ? 0.75 : name === 'none' ? 0.35 : 0.55;
    store.set({ photoFilter: name });
  }

  setPhotoFov(fov: number) {
    this.rig.fovBase = fov;
  }

  capturePhoto() {
    this.render(0);
    const url = this.renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `harley-birthday-${Date.now()}.png`;
    a.click();
    audio.shutter();
    save.photos++;
    persist();
    this.achieve('photo');
  }

  // ── Loop ─────────────────────────────────────────────────────────────────
  private loop() {
    const dt = Math.min(0.05, this.clock.getDelta());
    this.t += dt;
    const ctrl = input.read();

    if (this.garage && (this.mode === 'menu' || this.mode === 'garage' || this.mode === 'garageRide')) this.garage.update(dt);

    if (this.mode === 'menu' || this.mode === 'garage') {
      if (this.rig.mode === 'walk') this.rig.updateWalk(dt, input.keys);
      else this.rig.updateOrbit(dt);
      // gentle headlight breathing on the hero bike
      const hero = this.garageRigs.get(save.selectedBike);
      if (hero) hero.headlightMat.emissiveIntensity = 1.1 + Math.sin(this.t * 1.6) * 0.45;
    }

    if ((this.mode === 'garageRide' || this.mode === 'ride' || this.mode === 'finale') && this.bike) {
      const b = this.bike;
      if (!this.paused) {
        b.update(dt, ctrl);
        this.handleRideLogic(dt);
      } else if (this.photo) {
        b.apply(0);
      }
      if (this.photo) this.rig.updateOrbit(dt);
      else if (this.mode === 'finale') {
        this.rig.updateOrbit(dt);
        this.updateFinale(dt);
      } else this.rig.updateRide(dt, b, this.mode === 'ride' ? this.world?.track ?? null : null, input.keys);
      this.updateBikeLights(dt);
      audio.updateEngine(b.rpm, b.throttle, b.engineOn && !this.paused, b.starting > 0);
      // horn
      const horn = input.hornHeld && !this.paused;
      if (horn && !this.hornPrev) {
        audio.hornStart();
        save.hornCount++;
        if (save.hornCount >= 49) this.achieve('horn49');
      }
      if (!horn && this.hornPrev) audio.hornStop();
      this.hornPrev = horn;
    }

    if (this.world && this.env) {
      this.world.update(dt, this.t, this.bike?.pos ?? this.camera.position);
      this.env.update(dt, this.bike?.pos ?? this.camera.position, this.camera);
      this.updateLampLights(dt);
      this.tokens.forEach((tk, i) => {
        tk.mesh.rotation.y = this.t * 1.8 + i;
        tk.mesh.position.y += Math.sin(this.t * 2 + i) * 0.003;
      });
      if (this.cpArch) this.cpArch.children.forEach((c) => ((c as THREE.Mesh).position.y += 0));
    }
    this.updateFireworks(dt);

    this.hudTimer -= dt;
    if (this.hudTimer <= 0 && this.bike) {
      this.hudTimer = 1 / 15;
      const b = this.bike;
      store.setHud({
        speed: Math.round(b.kmh),
        rpm: Math.round(b.rpm),
        gear: !b.engineOn ? 'N' : b.speed < -0.1 ? 'R' : b.kmh < 1 && b.throttle < 0.05 ? 'N' : b.gear,
        odometer: save.odometerKm,
        trip: (b.distance / 1000),
        parking: b.parking,
        braking: b.braking,
        indicatorBlink: this.indOn,
      });
    }
    this.render(dt);
  }

  private render(_dt: number) {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  private updateBikeLights(dt: number) {
    const rig = this.bikeRig;
    const b = this.bike;
    if (!rig || !b) return;
    const night = this.env ? (this.env.isNight ? 1 : this.env.time === 'sunset' || this.env.weather !== 'clear' ? 0.55 : 0.15) : 0.7;
    const on = this.headlightsOn && (b.engineOn || b.starting > 0 || this.mode === 'finale');
    rig.headlightMat.emissiveIntensity = on ? 2.5 + night * 2 : 0.05;
    rig.drlMat.emissiveIntensity = b.engineOn ? 2.5 : 0.1;
    rig.brakeMat.emissiveIntensity = b.engineOn || b.starting > 0 ? (b.braking ? 4.5 : 0.9) : 0.15;
    const anchor = new THREE.Vector3();
    rig.headlightAnchor.getWorldPosition(anchor);
    this.headlight.position.copy(anchor);
    const fwd = new THREE.Vector3(Math.sin(b.heading), -0.12, Math.cos(b.heading));
    this.headlight.target.position.copy(anchor).addScaledVector(fwd, 20);
    this.headlight.intensity = on ? (this.mode === 'garageRide' ? 60 : 30 + night * 220) : 0;
    const tail = new THREE.Vector3();
    rig.tailAnchor.getWorldPosition(tail);
    this.tailGlow.position.copy(tail);
    this.tailGlow.intensity = b.engineOn ? (b.braking ? 3 : 0.6) * (0.4 + night) : 0;
    // indicators
    if (this.indicator !== 0) {
      this.indTimer -= dt;
      this.indAuto -= dt;
      if (this.indTimer <= 0) {
        this.indTimer = 0.36;
        this.indOn = !this.indOn;
        audio.tick(this.indOn);
      }
      if (this.indAuto <= 0) {
        this.indicator = 0;
        store.setHud({ indicator: 0 });
      }
    } else this.indOn = false;
    rig.indLeftMat.emissiveIntensity = this.indicator === -1 && this.indOn ? 4 : 0;
    rig.indRightMat.emissiveIntensity = this.indicator === 1 && this.indOn ? 4 : 0;
  }

  private updateLampLights(dt: number) {
    if (!this.world || !this.env || !this.bike) return;
    this.lampTimer -= dt;
    const night = this.env.isNight;
    if (this.lampTimer > 0) return;
    this.lampTimer = 0.3;
    if (!night || !this.world.lampHeads.length) {
      this.lampLights.forEach((l) => (l.intensity = 0));
      return;
    }
    const p = this.bike.pos;
    const sorted = this.world.lampHeads
      .map((h) => ({ h, d: h.distanceToSquared(p) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, this.lampLights.length);
    this.lampLights.forEach((l, i) => {
      const s = sorted[i];
      if (!s) {
        l.intensity = 0;
        return;
      }
      l.position.copy(s.h).add(new THREE.Vector3(0, -0.4, 0));
      l.intensity = 160;
    });
  }

  private handleRideLogic(dt: number) {
    const b = this.bike!;
    // odometer
    const prev = this.rideStartOdo;
    save.odometerKm = prev + b.distance / 1000;
    if (save.odometerKm >= 49) this.achieve('km49');
    if (b.kmh >= 100 && !this.reachedTon) {
      this.reachedTon = true;
      this.achieve('ton');
    }

    if (this.mode === 'garageRide' && this.garage) {
      if (b.pos.z < this.garage.exitZ + 6) {
        // left the garage: on to the road
        const target = this.garageRideTarget;
        this.mode = 'ride';
        this.garage.doorTarget = 0;
        if (target === 'chapter1' && this.chapter) {
          b.frozen = true;
          this.completeChapter();
        } else {
          void this.loadWorld(this.rideWorldId);
        }
      }
      return;
    }

    if (!this.world) return;
    const track = this.world.track;
    // traffic collisions
    const obs = this.world.obstacles?.();
    if (obs) {
      for (const o of obs) {
        const dx = b.pos.x - o.pos.x;
        const dz = b.pos.z - o.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < o.radius && d > 0.001) {
          b.pos.x = o.pos.x + (dx / d) * o.radius;
          b.pos.z = o.pos.z + (dz / d) * o.radius;
          if (this.t - this.lastBump > 1.2) {
            // one soft bump per contact, not a speed loss every frame
            this.lastBump = this.t;
            b.speed *= 0.7;
            b.wallHit = 0.4;
            audio.thud();
          }
        }
      }
    }
    // tokens
    const bp = b.pos.clone().add(new THREE.Vector3(0, 1.2, 0));
    this.tokens = this.tokens.filter((tk) => {
      if (tk.mesh.position.distanceTo(bp) < 2.8) {
        this.world!.group.remove(tk.mesh);
        save.collectibles.push(tk.key);
        persist();
        audio.sparkle();
        audio.voice('navi_collectible');
        const n = save.collectibles.length;
        pushToast({ kind: 'collectible', title: 'Golden 49 token', body: `${n} / ${TOTAL_TOKENS} found` });
        if (n >= 7) this.achieve('tokens7');
        if (n >= TOTAL_TOKENS) {
          this.achieve('tokens_all');
          if (!save.unlocked49) {
            save.unlocked49 = true;
            persist();
            audio.voice('navi_reward');
            pushToast({ kind: 'achievement', title: 'Secret unlocked', body: 'The 49 Special is waiting in your garage.' }, 6000);
          }
        }
        this.updateMission();
        return false;
      }
      return true;
    });

    // scenic viewpoints (free roam)
    if (!this.chapter) {
      for (const s of this.world.scenic) {
        if (this.scenicSeen.has(s.id)) continue;
        const idx = Math.floor(s.frac * track.count);
        if (Math.abs(track.indexDelta(b.hint.i, idx)) < 8) {
          this.scenicSeen.add(s.id);
          pushToast({ kind: 'info', title: `Scenic viewpoint · ${s.ja}`, body: s.en });
          if (this.world.id === 'kyoto' && s.id === 'overlook') audio.voice('oyassan_overlook');
          if (s.id === 'miyako') audio.voice('dj_sponsor');
        }
      }
      return;
    }

    // story checkpoints
    const ch = this.chapter;
    if (ch.destination) {
      // Samples are ~2 m apart: prompt within ~300 m, stop anywhere within ~120 m.
      const dist = Math.abs(track.indexDelta(b.hint.i, this.destinationIdx));
      if (dist < 150 && !this.arrivedPrompt) {
        this.arrivedPrompt = true;
        store.set({ hint: 'The Birthday Point is just ahead — slow down and stop by the lanterns' });
        this.updateMission();
      }
      if (this.arrivedPrompt && dist > 220) {
        this.arrivedPrompt = false;
        store.set({ hint: null });
        this.updateMission();
      }
      if (this.arrivedPrompt && b.kmh < 1.5 && dist < 150) {
        store.set({ hint: null });
        this.beginFinale();
      }
      return;
    }
    const cps = this.world.checkpoints;
    const cp = cps[this.cpIndex];
    if (!cp) return;
    const idx = Math.floor(cp.frac * track.count);
    if (Math.abs(track.indexDelta(b.hint.i, idx)) < 4) {
      this.cpIndex++;
      audio.chime();
      pushToast({ kind: 'checkpoint', title: `${cp.ja} · ${cp.en}`, body: this.cpIndex < cps.length ? `Next: ${cps[this.cpIndex].en}` : 'Chapter route complete' });
      if (cp.voice) audio.voice(cp.voice);
      else audio.voice(this.cpIndex % 2 ? 'navi_checkpoint' : 'navi_checkpoint2');
      this.placeCheckpointArch();
      this.updateMission();
      if (this.cpIndex >= cps.length) {
        setTimeout(() => this.completeChapter(), 1800);
      }
    }
  }

  // ── Minimap data for the HUD ─────────────────────────────────────────────
  minimap() {
    if (!this.world || !this.bike || !this.minimapCache) return null;
    const m = this.minimapCache.map;
    const track = this.world.track;
    let next: [number, number] | null = null;
    if (this.chapter?.destination && this.world.destinationFrac !== undefined) {
      const f = track.frameAt(this.world.destinationFrac);
      next = m(f.p.x, f.p.z);
    } else if (this.chapter) {
      const cp = this.world.checkpoints[this.cpIndex];
      if (cp) {
        const f = track.frameAt(cp.frac);
        next = m(f.p.x, f.p.z);
      }
    }
    return {
      pts: this.minimapCache.pts,
      bike: m(this.bike.pos.x, this.bike.pos.z),
      heading: this.bike.heading,
      next,
      tokens: this.tokens.map((t) => m(t.mesh.position.x, t.mesh.position.z)),
    };
  }

  get trackNames() {
    return TRACKS;
  }
}
