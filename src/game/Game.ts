// The game director: renderer, garage + menu scene, map loading, riding,
// walking, mounting, crashes, interactions, discovery, activities, the
// economy, achievements and the main loop.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { input, type Controls } from './input';
import { save, persist, mapProgress, upgradesOf, resetProgress, type UpgradeKey } from './save';
import { store, pushToast, showBanner } from '../ui/store';
import { audio, TRACKS } from './audio/AudioManager';
import { BIKES, BIKE_BY_ID, BIKE_PRICE, type BikeSpec } from './bikes/catalog';
import { buildBike, getCustom, buildRider, disposeRider, type BikeRig } from './bikes/BikeModel';
import { BikeController, IDLE, REDLINE, type ImpactEvent } from './physics/BikeController';
import { CameraRig, RIDE_CAMS, CAM_LABEL } from './CameraRig';
import { Garage } from './world/Garage';
import { Environment, TIMES, WEATHERS, type TimeOfDay, type Weather } from './world/Environment';
import { MAPS, MAP_BY_ID } from './world/maps';
import type { BuiltMap, Interactable, MapMeta } from './world/maps/types';
import { MapGround } from './world/maps/ground';
import { ACH_BY_ID } from './achievements';
import { CrashSim, type CrashKind } from './systems/Crash';
import { Traffic } from './systems/Traffic';
import { Activities, type ActivityResult } from './systems/Activities';
import { WorldFx } from './systems/WorldFx';
import { breakdown, countsFor, rememberCounts, earn, spend, isUnlocked, MAP_REWARD, SEGMENT_LEN } from './systems/Progress';
import { UPGRADES, repairPrice, fuelPrice } from './systems/Upgrades';
import { PlayerCharacter } from './player/Character';
import { Walker } from './player/Walker';
import { FootCamera } from './player/FootCamera';
import { NpcCrowd } from './player/NpcCrowd';

type Mode = 'idle' | 'menu' | 'garage' | 'ride' | 'walk' | 'crash' | 'transition';

/** Graphics presets. Resolution scale is further adjusted at runtime by the
 *  automatic performance mode (measured frame times). */
export const QUALITY = {
  low: { maxDpr: 1, scale: 0.75, shadow: 512, draw: 650, bloom: false, antialias: false },
  medium: { maxDpr: 1.25, scale: 1, shadow: 1024, draw: 1000, bloom: false, antialias: true },
  high: { maxDpr: 1.75, scale: 1, shadow: 2048, draw: 1700, bloom: true, antialias: true },
} as const;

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

const ACTION_VERB: Record<Interactable['action'], string> = {
  refuel: 'Refuel',
  service: 'Open workshop',
  shop: 'Browse',
  vending: 'Buy a drink',
  rest: 'Rest & save',
  talk: 'Talk to',
  read: 'Read',
  garage: 'Go to the garage',
  pray: 'Ring the bell',
  photo: 'Look through',
};

const DRINKS = ['Ramune soda', 'Canned coffee (black)', 'Royal milk tea', 'Calpis water', 'Green tea', 'Yuzu lemonade', 'Melon soda', 'Sports drink'];

export const SNACKS = [
  { id: 'coffee', name: 'Hand-drip coffee', price: 180, desc: 'Steady hands: +10% steering response for 3 min.' },
  { id: 'onigiri', name: 'Onigiri', price: 150, desc: 'Fuel for the rider: +5% power for 3 min.' },
  { id: 'dango', name: 'Mitarashi dango', price: 220, desc: 'Sweet: +10% grip for 3 min.' },
] as const;

export class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, 1, 0.1, 30000);
  rig: CameraRig;
  foot: FootCamera;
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
  // map
  map: BuiltMap | null = null;
  meta: MapMeta | null = null;
  ground: MapGround | null = null;
  env: Environment | null = null;
  traffic: Traffic | null = null;
  crowd: NpcCrowd | null = null;
  fx: WorldFx | null = null;
  acts: Activities | null = null;
  // player
  bike: BikeController | null = null;
  bikeRig: BikeRig | null = null;
  spec: BikeSpec = BIKES[0];
  character: PlayerCharacter | null = null;
  walker: Walker | null = null;
  private riderModel: THREE.Group | null = null;
  crash: CrashSim | null = null;
  private crashWait = 0;
  private transition: { kind: 'mount' | 'dismount'; t: number; dur: number; from: THREE.Vector3; to: THREE.Vector3; heading: number } | null = null;
  headlight: THREE.SpotLight;
  headlightsOn = true;
  indicator: -1 | 0 | 1 = 0;
  private indTimer = 0;
  private indOn = false;
  private indAuto = 0;
  // interaction
  focus = new THREE.Vector3();
  interactTarget: Interactable | { id: 'bike'; action: 'mount' } | null = null;
  private interactTimer = 0;
  private discoverTimer = 0;
  private spotTimer = 0;
  private occTimer = 0;
  private jumpQueued = false;
  private shake = 0;
  private luck = false;
  private buff: { kind: string; t: number } | null = null;
  private talked = new Set<string>();
  private manualKm = 0;
  private lastSurface = 'asphalt';
  private fuelWarned = false;
  private parkedTimer = 0;
  // perf
  private cullList: THREE.Object3D[] = [];
  private cullTimer = 0;
  resScale = 1;
  private frameAvg = 1 / 60;
  private adaptTimer = 0;
  private fpsFrames = 0;
  private fpsTime = 0;
  private filterActive = false;
  private tmpA = new THREE.Vector3();
  private loadSeq = 0;
  private hudTimer = 0;
  private hornPrev = false;
  private t = 0;
  private minimapCache: { paths: [number, number][][]; map: (x: number, z: number) => [number, number]; size: number; scale: number } | null = null;

  constructor(container: HTMLElement) {
    const q = save.settings.quality;
    this.renderer = new THREE.WebGLRenderer({ antialias: QUALITY[q].antialias, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = q === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.camera.far = QUALITY[q].draw * 1.2;
    container.appendChild(this.renderer.domElement);
    this.rig = new CameraRig(this.camera, this.renderer.domElement);
    this.foot = new FootCamera(this.camera, this.renderer.domElement);
    this.foot.enabled = false;
    this.scene.add(this.camera);

    this.headlight = new THREE.SpotLight('#fff4dc', 0, 90, 0.42, 0.45, 1.3);
    this.headlight.castShadow = false;
    this.scene.add(this.headlight, this.headlight.target);

    this.setupComposer();
    this.bindGarageClicks();
    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.bindInput();
    input.onGesture = () => audio.resume();
    this.renderer.setAnimationLoop(() => this.loop());
  }

  private pixelRatio() {
    const Q = QUALITY[save.settings.quality];
    const dpr = window.devicePixelRatio || 1;
    return Math.max(0.5, Math.min(dpr, Q.maxDpr) * Q.scale * this.resScale);
  }

  private setupComposer() {
    const q = save.settings.quality;
    this.composer?.dispose();
    this.composer = null;
    this.bloom = null;
    const c = new EffectComposer(this.renderer);
    c.addPass(new RenderPass(this.scene, this.camera));
    if (QUALITY[q].bloom) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2), 0.35, 0.4, 0.95);
      c.addPass(this.bloom);
    }
    this.vignette = new ShaderPass(VignetteShader);
    c.addPass(this.vignette);
    c.addPass(new OutputPass());
    this.composer = c;
  }

  applyQuality() {
    const Q = QUALITY[save.settings.quality];
    this.resScale = 1;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.shadowMap.type = save.settings.quality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.camera.far = Q.draw * 1.2;
    this.camera.updateProjectionMatrix();
    this.env?.setDrawDistance(Q.draw);
    if (this.env) {
      const sz = Q.shadow;
      this.env.shadowSize = sz;
      this.env.sun.shadow.mapSize.set(sz, sz);
      this.env.sun.shadow.map?.dispose();
      this.env.sun.shadow.map = null as unknown as THREE.WebGLRenderTarget;
    }
    this.setupComposer();
    this.resize();
  }

  /** Re-apply handling settings (preset, gearbox, sensitivity) to the bike. */
  applyHandling() {
    if (!this.bike) return;
    const st = save.settings;
    this.bike.setTuning({ preset: st.handling, gearbox: st.gearbox, clutchAssist: st.clutchAssist, steering: st.steering, upgrades: upgradesOf(this.spec.id), damage: save.damage[this.spec.id] ?? 0 });
    if (st.gearbox === 'auto') this.bike.gear = 1;
    this.rig.cornerAssist = st.handling === 'arcade' ? 0.3 : 0.12;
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

  // ── Garage clicks (radio, sign) ─────────────────────────────────────────
  private bindGarageClicks() {
    const dom = this.renderer.domElement;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    dom.addEventListener('pointerdown', (e) => {
      downX = e.clientX;
      downY = e.clientY;
    });
    dom.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
      if (!this.garage || (this.mode !== 'menu' && this.mode !== 'garage')) return;
      const r = dom.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      const hit = this.garage.pick(ray);
      if (!hit) return;
      if (hit.id === 'radio') audio.next(true);
      else audio.chime();
      pushToast({ kind: 'info', title: hit.label, body: '' }, 2200);
    });
  }

  // ── Input ────────────────────────────────────────────────────────────────
  private get screen() {
    return store.get().screen;
  }
  private get playing() {
    return this.screen === 'play' && !this.paused;
  }

  private bindInput() {
    input.on('engine', () => {
      if (this.mode === 'ride' && this.playing) this.toggleEngine();
    });
    input.on('camera', () => {
      if (this.mode === 'ride' && this.playing) this.cycleCamera();
    });
    input.on('headlights', () => {
      if (!this.bikeRig || !this.playing) return;
      this.headlightsOn = !this.headlightsOn;
      audio.click();
      store.setHud({ headlights: this.headlightsOn });
    });
    input.on('music', () => audio.toggleMusic());
    input.on('nextTrack', () => audio.next(true));
    input.on('pause', () => this.onEscape());
    input.on('indLeft', () => this.setIndicator(this.indicator === -1 ? 0 : -1));
    input.on('indRight', () => this.setIndicator(this.indicator === 1 ? 0 : 1));
    input.on('photo', () => {
      if (this.photo) this.exitPhoto();
      else if (this.playing && (this.mode === 'ride' || this.mode === 'walk')) this.enterPhoto();
    });
    input.on('time', () => this.playing && this.cycleTime());
    input.on('weather', () => this.playing && this.cycleWeather());
    input.on('interact', () => this.onInteract());
    input.on('shiftUp', () => {
      if (!this.playing) return;
      if (this.mode === 'walk') return this.onInteract();
      if (this.mode === 'ride' && this.bike) {
        if (save.settings.gearbox === 'manual') {
          if (!this.bike.shiftUp()) {
            if (!this.bike.canShift()) this.hintOnce('clutch', 'Hold Shift (clutch) to change gear — or turn on clutch assist in Settings');
          }
        }
      }
    });
    input.on('shiftDown', () => {
      if (this.mode === 'ride' && this.playing && this.bike && save.settings.gearbox === 'manual') {
        if (!this.bike.shiftDown() && !this.bike.canShift()) this.hintOnce('clutch', 'Hold Shift (clutch) to change gear — or turn on clutch assist in Settings');
      }
    });
    input.on('reset', () => {
      if (!this.playing) return;
      if (this.mode === 'ride' || (this.mode === 'crash' && this.crash?.done)) this.respawnBike('Bike reset to the road');
    });
    input.on('map', () => {
      if (this.screen === 'mapView') this.closeOverlay();
      else if (this.playing) this.openMapView();
    });
    input.on('jump', () => {
      if (this.mode === 'walk' && this.playing) this.jumpQueued = true;
    });
    input.on('tracker', () => {
      save.settings.tracker = !save.settings.tracker;
      persist();
      store.bump();
    });
  }

  private onEscape() {
    const s = this.screen;
    if (this.photo) return this.exitPhoto();
    if (s === 'play') this.pause();
    else if (s === 'paused') this.resume();
    else if (s === 'mapView' || s === 'shop' || s === 'dialog') this.closeOverlay();
  }

  private hinted = new Set<string>();
  private hintOnce(key: string, text: string, ms = 5000) {
    if (this.hinted.has(key)) return;
    this.hinted.add(key);
    this.hint(text, ms);
  }
  private hintTimer: number | undefined;
  hint(text: string | null, ms = 4500) {
    store.set({ hint: text });
    if (this.hintTimer) clearTimeout(this.hintTimer);
    if (text) this.hintTimer = window.setTimeout(() => store.set({ hint: null }), ms);
  }

  private setIndicator(v: -1 | 0 | 1) {
    if (!this.bike || this.mode !== 'ride') return;
    this.indicator = v;
    this.indAuto = 14;
    audio.click();
    store.setHud({ indicator: v });
  }

  toggleEngine() {
    const b = this.bike;
    if (!b) return;
    if (b.engineOn || b.starting > 0) {
      b.stopEngine();
      audio.engineStop();
      store.setHud({ engineOn: false });
      return;
    }
    if (b.fuel <= 0) {
      this.hint('The tank is empty — push on to a petrol station (reserve: slow) ');
    }
    if (b.startEngine()) {
      audio.engineStart();
      this.hint(null);
    }
  }

  cycleCamera() {
    if (!this.bike) return;
    const i = RIDE_CAMS.indexOf(this.rig.mode);
    const m = RIDE_CAMS[(i + 1) % RIDE_CAMS.length];
    this.rig.setMode(m);
    if (m !== 'orbit' && m !== 'walk' && m !== 'photo') {
      save.settings.camera = m;
      persist();
    }
    if (m === 'standard' || m === 'close') this.rig.snapBehind(this.bike);
    store.setHud({ camera: CAM_LABEL[m] });
  }

  cycleTime() {
    if (!this.env) return;
    const t = TIMES[(TIMES.indexOf(this.env.time) + 1) % TIMES.length];
    this.setTimeWeather(t, this.env.weather);
  }

  cycleWeather() {
    if (!this.env) return;
    const w = WEATHERS[(WEATHERS.indexOf(this.env.weather) + 1) % WEATHERS.length];
    this.setTimeWeather(this.env.time, w);
  }

  setTimeWeather(t: TimeOfDay, w: Weather) {
    if (!this.env || !this.map) return;
    this.env.set(t, w);
    this.applyNightGlow();
    const wet = w === 'rain';
    for (const m of this.map.roadMats) {
      m.roughness = wet ? 0.28 : 0.8;
      m.metalness = wet ? 0.25 : 0.0;
      m.color.set(wet ? '#8d8f94' : '#ffffff');
    }
    this.bike?.setTuning({ wet });
    // dynamic traffic: quieter roads at night and in the rain (the city never sleeps)
    const city = this.meta?.id === 'neon';
    const density = (t === 'night' ? (city ? 1 : 0.45) : t === 'day' ? 1 : 0.75) * (w === 'rain' ? 0.75 : 1);
    this.traffic?.setDensity(density);
    store.setHud({ timeOfDay: t, weather: w });
    this.updateAmbience();
  }

  private updateAmbience() {
    if (!this.env || !this.meta) {
      audio.setAmbience(this.mode === 'menu' || this.mode === 'garage' ? 'garage' : 'none', { night: false, rain: false });
      return;
    }
    const kind: Record<string, Parameters<typeof audio.setAmbience>[0]> = {
      mountain: 'mountain',
      countryside: 'country',
      coast: 'coast',
      neon: 'city',
      lake: 'lake',
      forest: 'forest',
      desert: 'desert',
      rain: 'city',
    };
    audio.setAmbience(kind[this.meta.id] ?? 'country', { night: this.env.isNight, rain: this.env.weather === 'rain' });
  }

  private applyNightGlow() {
    if (!this.map || !this.env) return;
    const night = this.env.isNight || this.env.time === 'sunset' ? (this.env.isNight ? 1 : 0.45) : 0;
    for (const g of this.map.nightGlow) {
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
    if (a.cash) earn(a.cash);
    persist();
    pushToast({ kind: 'achievement', title: `Achievement · ${a.title}`, body: a.desc + (a.cash ? ` +¥${a.cash.toLocaleString()}` : '') }, 5200);
    audio.chime();
    store.bump();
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

  /** Bikes shown in the garage (owned + buyable; the golden bike once earned). */
  availableBikes(): BikeSpec[] {
    return BIKES.filter((b) => !b.secret || save.owned.includes(b.id));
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
      this.applyDamageLook(rig, save.damage[spec.id] ?? 0);
      if (rig.root.parent !== g.group) g.group.add(rig.root);
    });
    g.setDecorations(new Set(['lights', 'lantern', 'kyoto']));
  }

  private showGarageScene() {
    this.clearMap();
    const g = this.ensureGarage();
    this.populateGarage();
    if (g.group.parent !== this.scene) this.scene.add(g.group);
    this.scene.environment = this.roomEnv;
    this.scene.environmentIntensity = 0.55;
    this.scene.background = new THREE.Color('#050506');
    this.scene.fog = null;
    this.renderer.toneMappingExposure = 0.95;
    this.rig.floorAt = () => 0;
    this.rig.bounds = { minX: -20.5, maxX: 20.5, minZ: -13.5, maxZ: 13.5 };
    this.foot.enabled = false;
  }

  enterMenu() {
    this.loadSeq++;
    this.endPlay();
    this.showGarageScene();
    this.mode = 'menu';
    this.garage!.doorTarget = 0.35;
    const idx = Math.max(0, this.availableBikes().findIndex((b) => b.id === save.selectedBike));
    this.focusBay(idx, true, false);
    this.rig.setMode('orbit');
    this.rig.orbitAuto = 0.08;
    this.rig.orbitDist = 6.5;
    this.rig.orbitPitch = 0.12;
    audio.playById('menu_anthem');
    audio.setAmbience('garage', { night: false, rain: false });
    store.set({ screen: 'menu', objective: null, hint: null, prompt: null });
  }

  enterGarage() {
    this.loadSeq++;
    this.endPlay();
    this.showGarageScene();
    this.mode = 'garage';
    this.garage!.doorTarget = 0;
    const bikes = this.availableBikes();
    const idx = Math.max(0, bikes.findIndex((b) => b.id === save.selectedBike));
    store.set({ screen: 'garage', garageMode: 'showroom', garageIndex: idx, objective: null, hint: null, prompt: null });
    this.rig.setMode('orbit');
    this.focusBay(idx, true, false); // snap: the camera may be hundreds of metres away on a map
    audio.setAmbience('garage', { night: false, rain: false });
  }

  /** Focus a bay. `select` makes it the ridden bike (only if owned). */
  focusBay(i: number, snap = false, select = true) {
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
    if (select && save.owned.includes(bikes[i].id)) {
      save.selectedBike = bikes[i].id;
      persist();
    }
    store.set({ garageIndex: i });
  }

  setGarageMode(m: 'showroom' | 'customize' | 'upgrade') {
    store.set({ garageMode: m });
    this.rig.setMode('orbit');
    this.focusBay(store.get().garageIndex, false, false);
    if (m !== 'showroom') {
      this.rig.orbitDist = 4.2;
      this.rig.orbitAuto = 0.1;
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
    store.bump();
  }

  buyBike(id: string) {
    if (save.owned.includes(id)) return true;
    const price = BIKE_PRICE[id] ?? 0;
    if (!spend(price)) {
      audio.error();
      pushToast({ kind: 'warning', title: 'Not enough cash', body: `You need ¥${price.toLocaleString()}.` });
      return false;
    }
    save.owned.push(id);
    save.selectedBike = id;
    persist();
    audio.cash();
    this.achieve('new_bike');
    pushToast({ kind: 'reward', title: `${BIKE_BY_ID[id].name} is yours`, body: 'It’s waiting in your garage.' });
    store.bump();
    return true;
  }

  buyUpgrade(bikeId: string, key: UpgradeKey) {
    const ups = upgradesOf(bikeId);
    const lvl = ups[key];
    const def = UPGRADES.find((u) => u.key === key)!;
    if (lvl >= 3) return false;
    const price = def.prices[lvl];
    if (!spend(price)) {
      audio.error();
      pushToast({ kind: 'warning', title: 'Not enough cash', body: `${def.levels[lvl]} costs ¥${price.toLocaleString()}.` });
      return false;
    }
    ups[key] = lvl + 1;
    save.upgrades[bikeId] = ups;
    persist();
    audio.cash();
    this.achieve('upgrade');
    pushToast({ kind: 'reward', title: `${def.name}: ${def.levels[lvl]}`, body: def.desc });
    if (this.bike && this.spec.id === bikeId) this.applyHandling();
    store.bump();
    return true;
  }

  repairBike(bikeId: string) {
    const d = save.damage[bikeId] ?? 0;
    const price = repairPrice(d);
    if (d <= 0.001) return false;
    if (!spend(price)) {
      audio.error();
      pushToast({ kind: 'warning', title: 'Not enough cash', body: `Repairs cost ¥${price.toLocaleString()}.` });
      return false;
    }
    save.damage[bikeId] = 0;
    persist();
    audio.cash();
    pushToast({ kind: 'info', title: 'Repaired', body: 'Straight bars, shiny paint, smooth engine.' });
    if (this.bikeRig && this.spec.id === bikeId) {
      this.applyDamageLook(this.bikeRig, 0);
      this.applyHandling();
    }
    const gr = this.garageRigs.get(bikeId);
    if (gr) this.applyDamageLook(gr, 0);
    store.bump();
    return true;
  }

  // ── Maps ─────────────────────────────────────────────────────────────────
  private clearMap() {
    if (this.map) {
      this.scene.remove(this.map.group);
      const textures = new Set<THREE.Texture>();
      this.map.group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh || (o as THREE.Points).isPoints || (o as THREE.LineSegments).isLineSegments) {
          m.geometry?.dispose();
          // free textures (sign atlas, road, water); they re-upload if a cached one is reused
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            const mm = mat as THREE.MeshStandardMaterial | undefined;
            if (!mm) continue;
            for (const t of [mm.map, mm.emissiveMap, mm.roughnessMap, mm.normalMap, mm.alphaMap]) if (t) textures.add(t);
          }
        }
      });
      textures.forEach((t) => t.dispose());
      this.map = null;
    }
    this.ground = null;
    if (this.env) {
      this.env.dispose();
      this.env = null;
    }
    if (this.traffic) {
      this.scene.remove(this.traffic.group);
      this.traffic.dispose();
      this.traffic = null;
    }
    if (this.crowd) {
      this.scene.remove(this.crowd.group);
      this.crowd.dispose();
      this.crowd = null;
    }
    if (this.fx) {
      this.scene.remove(this.fx.group);
      this.fx.dispose();
      this.fx = null;
    }
    this.acts = null;
    this.minimapCache = null;
    this.meta = null;
  }

  /** Leave the world: bike, rider, walker, crash. */
  private endPlay() {
    this.detachRider();
    if (this.character) {
      this.scene.remove(this.character.root);
      this.character.dispose();
      this.character = null;
    }
    this.walker = null;
    this.crash = null;
    this.transition = null;
    if (this.bikeRig && ![...this.garageRigs.values()].includes(this.bikeRig)) {
      this.scene.remove(this.bikeRig.root);
      this.bikeRig.dispose();
    }
    if (this.bike) this.saveBikeState();
    this.bike = null;
    this.bikeRig = null;
    this.headlight.intensity = 0;
    audio.silenceEngine();
    audio.hornStop();
    audio.scrape(0);
    this.photo = false;
    this.paused = false;
    this.foot.enabled = false;
    input.enabled = true;
  }

  private saveBikeState() {
    if (!this.bike) return;
    save.fuel[this.spec.id] = this.bike.fuel;
    persist();
  }

  /** Continue from the last saved spot. */
  continueGame() {
    const id = save.lastMap && MAP_BY_ID[save.lastMap] && isUnlocked(save.lastMap) ? save.lastMap : 'mountain';
    void this.loadMap(id, { spot: save.lastSpot?.map === id ? save.lastSpot : null });
  }

  newGame() {
    resetProgress();
    save.started = true;
    persist(true);
    store.bump();
    void this.loadMap('mountain', { tutorial: true });
  }

  async loadMap(id: string, opts: { spot?: { x: number; z: number; heading: number } | null; tutorial?: boolean } = {}) {
    const meta = MAP_BY_ID[id];
    if (!meta) return;
    const seq = ++this.loadSeq;
    store.set({ screen: 'loading', loadingText: `${meta.name} · ${meta.nameJa}`, loadingProgress: 0.08, hint: null, prompt: null, objective: null });
    this.endPlay();
    this.mode = 'idle';
    if (this.garage?.group.parent) this.scene.remove(this.garage.group);
    this.clearMap();
    await nextFrame();
    if (seq !== this.loadSeq) return;
    let mod: { build(q: import('./save').Quality): BuiltMap };
    try {
      mod = await meta.load();
    } catch (e) {
      console.error(e);
      pushToast({ kind: 'warning', title: 'Could not load the map', body: String(e) });
      this.enterMenu();
      return;
    }
    if (seq !== this.loadSeq) return;
    store.set({ loadingProgress: 0.35 });
    await nextFrame();
    if (seq !== this.loadSeq) return;
    const q = save.settings.quality;
    const map = mod.build(q);
    store.set({ loadingProgress: 0.75 });
    await nextFrame();
    if (seq !== this.loadSeq) {
      map.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      return;
    }
    this.map = map;
    this.meta = meta;
    this.scene.add(map.group);
    this.ground = new MapGround(map);
    rememberCounts(id, countsFor(map));
    this.env = new Environment(this.renderer, this.scene, QUALITY[q].shadow);
    this.env.setDrawDistance(QUALITY[q].draw);
    this.env.fogScale = map.fogScale;
    this.buildCullList();
    const prog = mapProgress(id);
    prog.visited = true;
    // systems
    this.traffic = new Traffic(map.tracks, map.traffic);
    this.scene.add(this.traffic.group);
    const ground = this.ground;
    this.crowd = new NpcCrowd(map.npcs, (x, z) => ground.heightAt(x, z));
    this.scene.add(this.crowd.group);
    // safety: nudge any charm out of solid colliders so it is always reachable
    for (const sc of map.secrets) {
      const p = new THREE.Vector3(sc.x, sc.y, sc.z);
      for (let k = 0; k < 4; k++) if (!ground.collide(p, 0.6, p.y)) break;
      sc.x = p.x;
      sc.z = p.z;
      sc.y = ground.heightAt(p.x, p.z);
    }
    this.fx = new WorldFx(map.secrets, prog.secrets, map.activities, (x, z) => ground.heightAt(x, z));
    this.scene.add(this.fx.group);
    this.acts = new Activities(map.activities, prog.activities);
    this.bindActivities();
    this.rig.floorAt = (x, z) => ground.heightAt(x, z);
    this.rig.bounds = null;
    this.foot.heightAt = (x, z) => ground.heightAt(x, z);

    // bike
    if (!save.owned.includes(save.selectedBike)) save.selectedBike = save.owned[0];
    const spec = BIKE_BY_ID[save.selectedBike] ?? BIKES[0];
    this.spec = spec;
    const rig = buildBike(spec, getCustom(spec, save.custom[spec.id]));
    this.scene.add(rig.root);
    this.bikeRig = rig;
    this.bike = new BikeController(spec.handling, rig, ground);
    this.bike.fuel = save.fuel[spec.id] ?? 1;
    this.applyHandling();
    this.hookBike();
    this.attachRider();
    // player character (on foot / crashes)
    this.character = new PlayerCharacter();
    this.character.root.visible = false;
    this.scene.add(this.character.root);
    this.walker = new Walker({ heightAt: (x, z) => ground.heightAt(x, z), collide: (p, r) => ground.collide(p, r), blocked: (x, z) => ground.blocked(x, z) }, this.character);
    this.walker.footstep = (run) => audio.footstep(ground.surfaceAt(this.walker!.pos.x, this.walker!.pos.z), run);

    // spawn
    const tr = map.tracks[map.spawn.track];
    let placed = false;
    if (opts.spot) {
      const near = ground.nearestRoad(opts.spot.x, opts.spot.z);
      if (near && near.dist < 20) {
        this.placeOnRoad(near.t, near.i, opts.spot.heading);
        placed = true;
      }
    }
    if (!placed) {
      const f = tr.frameAt(map.spawn.frac);
      this.placeOnRoad(map.spawn.track, f.i, Math.atan2(f.t.x, f.t.z));
    }
    this.bike.engineOn = !opts.tutorial;
    this.traffic.clearAround(this.bike.pos);
    this.rig.setMode(save.settings.camera);
    this.rig.snapBehind(this.bike);
    this.headlightsOn = true;
    this.indicator = 0;
    this.setTimeWeather(meta.defaultTime, meta.defaultWeather);
    save.lastMap = id;
    save.started = true;
    persist();
    store.set({ loadingProgress: 1 });
    await nextFrame();
    if (seq !== this.loadSeq) return;
    this.mode = 'ride';
    this.paused = false;
    store.set({ screen: 'play' });
    store.setHud({ mode: 'ride', mapName: meta.name, engineOn: this.bike.engineOn, camera: CAM_LABEL[save.settings.camera], headlights: true, indicator: 0, gearbox: save.settings.gearbox === 'manual' ? 'M' : 'A', redline: REDLINE, cash: save.cash });
    this.refreshCompletion(false);
    audio.playById(meta.music);
    this.achieve('first_ride');
    if (opts.tutorial) this.startTutorial();
    else showBanner(meta.name, meta.nameJa);
    if (id === 'mountain' && !mapProgress(id).locations.length) setTimeout(() => audio.voice('oyassan_intro'), 2500);
  }

  private tutorialSteps: { text: string; done: () => boolean }[] = [];
  private startTutorial() {
    showBanner('Roadbound', 'Mountain Pass · 山の峠', 4200);
    this.tutorialSteps = [
      { text: 'Press R to start the engine', done: () => !!this.bike?.engineOn },
      { text: 'W to accelerate, S to brake, A / D to lean and steer', done: () => (this.bike?.kmh ?? 0) > 30 },
      { text: 'Riding near a named place discovers it — watch MAP EXPLORED in the corner', done: () => (save.maps[this.meta?.id ?? '']?.locations.length ?? 0) > 0 },
      { text: 'Stop and press F to get off the bike. Walk with WASD, F to interact', done: () => this.mode === 'walk' },
      { text: 'Press Tab for the map: locations, activities and progress', done: () => this.screen === 'mapView' },
    ];
  }
  private updateTutorial() {
    if (!this.tutorialSteps.length) return;
    const s = this.tutorialSteps[0];
    if (s.done()) {
      this.tutorialSteps.shift();
      audio.chime();
      const n = this.tutorialSteps[0];
      store.set({ hint: n ? n.text : null });
      if (!n) {
        save.seenTutorial = true;
        persist();
      }
    } else if (store.get().hint !== s.text && this.screen === 'play') store.set({ hint: s.text });
  }

  private placeOnRoad(track: number, i: number, prefHeading: number) {
    if (!this.map || !this.bike) return;
    const tr = this.map.tracks[track];
    const smp = tr.samples[tr.wrap(i)];
    let heading = Math.atan2(smp.t.x, smp.t.z);
    let dir = 1;
    if (Math.cos(heading - prefHeading) < 0) {
      heading += Math.PI;
      dir = -1;
    }
    const lane = -dir * tr.halfWidth * 0.45; // keep left, as in Japan
    const p = smp.p.clone().addScaledVector(smp.r, lane);
    this.bike.place(p, heading, tr.wrap(i), track);
  }

  private hookBike() {
    const b = this.bike!;
    b.onShift = (g, up) => {
      audio.shift(up);
      void g;
    };
    b.onImpact = (e) => this.onImpact(e);
    b.onStall = () => {
      audio.engineStop();
      this.hint('Stalled! Pull the clutch (Shift), press R to restart, and give it some throttle as you let go');
      store.setHud({ engineOn: false });
    };
    b.onLowside = () => this.startCrash('lowside', { speed: Math.abs(b.speed), along: b.speed, kind: 'lowside', nx: 0, nz: 0 });
    b.collide = (pos, heading) => {
      const g = this.ground;
      if (!g) return null;
      // two circles: front and rear of the bike
      const fx = Math.sin(heading);
      const fz = Math.cos(heading);
      let hit: { nx: number; nz: number; kind: string } | null = null;
      for (const off of [0.6, -0.55]) {
        const p = this.tmpA.set(pos.x + fx * off, pos.y, pos.z + fz * off);
        const ox = p.x;
        const oz = p.z;
        if (g.collide(p, 0.42, pos.y)) {
          pos.x += p.x - ox;
          pos.z += p.z - oz;
          hit = { nx: g.lastHit.nx, nz: g.lastHit.nz, kind: g.lastHit.tag ?? 'wall' };
        }
      }
      return hit;
    };
  }

  private attachRider() {
    this.detachRider();
    if (!this.bikeRig) return;
    const r = buildRider();
    this.bikeRig.riderSeat.add(r);
    this.riderModel = r;
  }

  private detachRider() {
    if (!this.riderModel) return;
    this.riderModel.parent?.remove(this.riderModel);
    disposeRider(this.riderModel);
    this.riderModel = null;
  }

  // ── Activities wiring ────────────────────────────────────────────────────
  private bindActivities() {
    const a = this.acts!;
    a.onStart = (d) => {
      audio.mission();
      if (d.kind === 'course') {
        this.fx?.resetCones(d.id);
        showBanner(d.name, d.style === 'handling' ? 'Handling course — go!' : 'Time trial — go!', 2200);
      } else if (d.kind === 'delivery') {
        showBanner(d.name, `Parcel collected — deliver it in ${Math.round(d.limit / 60)} min`, 2600);
      }
    };
    a.onGate = (i) => {
      audio.tick(true);
      if (i % 3 === 0) audio.voice(i % 2 ? 'navi_checkpoint2' : 'navi_checkpoint');
    };
    a.onConeHit = (i) => {
      audio.impact(0.15, 'soft');
      if (a.running) this.fx?.knockCone(a.running.def.id, i);
    };
    a.onResult = (r) => this.onActivityResult(r);
  }

  private onActivityResult(r: ActivityResult) {
    if (r.success) {
      if (r.reward) earn(r.reward);
      audio.mission();
      const medal = r.medal ? `${r.medal[0].toUpperCase()}${r.medal.slice(1)} · ` : '';
      showBanner(`${r.name} complete`, `${medal}${r.message}${r.reward ? ` · +¥${r.reward.toLocaleString()}` : ''}`, 4200);
      this.achieve('first_activity');
      if (r.medal === 'gold') this.achieve('gold');
      const d = this.acts?.get(r.id);
      if (d?.kind === 'delivery') {
        save.stats.deliveries++;
        this.achieve('delivery');
      }
      if (d?.kind === 'photo') this.achieve('photo');
      persist();
      this.refreshCompletion(true);
    } else {
      audio.error();
      pushToast({ kind: 'warning', title: r.name, body: r.message });
    }
    this.fx?.setRunning(null, null);
  }

  /** Track an activity (from the map view). */
  trackActivity(id: string | null) {
    if (this.acts) this.acts.tracked = id;
  }

  // ── Completion ───────────────────────────────────────────────────────────
  private refreshCompletion(announce: boolean) {
    if (!this.meta) return;
    const id = this.meta.id;
    const unlockedBefore = MAPS.filter((m) => isUnlocked(m.id)).map((m) => m.id);
    const b = breakdown(id);
    store.setHud({ completion: b.percent, cash: save.cash });
    store.bump();
    const prog = mapProgress(id);
    if (b.percent >= 100 && !prog.rewarded) {
      prog.rewarded = true;
      const rw = MAP_REWARD[id];
      if (rw) earn(rw.cash);
      persist();
      showBanner(`${this.meta.name} · 100%`, `Every corner explored! +¥${rw?.cash.toLocaleString()} and the ${rw?.paintName} paint`, 6000);
      this.achieve('map100');
      if (MAPS.every((m) => breakdown(m.id).percent >= 100)) {
        if (!save.owned.includes('the-49-special')) save.owned.push('the-49-special');
        this.achieve('all100');
        pushToast({ kind: 'reward', title: 'Golden Road Special unlocked', body: 'Find it in your garage.' }, 8000);
      }
    }
    if (announce) {
      for (const m of MAPS) {
        if (!unlockedBefore.includes(m.id) && isUnlocked(m.id)) {
          pushToast({ kind: 'reward', title: `New map unlocked: ${m.name}`, body: m.blurb }, 7000);
          audio.mission();
        }
      }
    }
  }

  private discover(locId: string) {
    if (!this.map || !this.meta) return;
    const prog = mapProgress(this.meta.id);
    if (prog.locations.includes(locId)) return;
    const loc = this.map.locations.find((l) => l.id === locId);
    if (!loc) return;
    prog.locations.push(locId);
    earn(100);
    persist();
    audio.discover();
    showBanner(loc.name, `${loc.nameJa ? loc.nameJa + ' · ' : ''}Location discovered · +¥100`, 3400);
    this.achieve('first_discovery');
    if (locId === 'sakura-shrine') audio.voice('oyassan_shrine');
    if (locId === 'valley-overlook') audio.voice('oyassan_overlook');
    if (locId === 'miyako-rentacar') audio.voice('dj_sponsor');
    this.refreshCompletion(true);
  }

  // ── Interaction ──────────────────────────────────────────────────────────
  private findInteract() {
    const p = this.focus;
    let best: Game['interactTarget'] = null;
    let bd = Infinity;
    const walking = this.mode === 'walk';
    const stoppedOnBike = this.mode === 'ride' && !!this.bike && this.bike.kmh < 3;
    if (!walking && !stoppedOnBike) return null;
    if (this.map) {
      for (const it of this.map.interactables) {
        if (!walking && !it.fromBike) continue;
        const d = (it.x - p.x) ** 2 + (it.z - p.z) ** 2;
        if (d < it.r * it.r && d < bd && Math.abs(it.y - 1 - p.y) < 3) {
          bd = d;
          best = it;
        }
      }
    }
    if (walking && this.bike) {
      const d = this.bike.pos.distanceToSquared(p);
      if (d < 2.5 * 2.5 && d < bd + 1) best = { id: 'bike', action: 'mount' };
    }
    return best;
  }

  private promptFor(t: NonNullable<Game['interactTarget']>) {
    const key = this.mode === 'walk' ? 'F' : 'F';
    if (t.action === 'mount') return { key, text: `Get on the ${this.spec.name}` };
    const it = t as Interactable;
    const dp = this.acts?.deliveryPrompt(it.id);
    if (dp) return { key, text: dp };
    if (it.action === 'refuel') return { key, text: this.bike && this.bike.fuel > 0.98 ? 'Tank is full' : `Refuel — ¥${fuelPrice(this.bike?.fuel ?? 1)}` };
    if (it.action === 'vending') return { key, text: 'Buy a drink — ¥120' };
    return { key, text: `${ACTION_VERB[it.action]} ${it.action === 'talk' || it.action === 'read' || it.action === 'shop' || it.action === 'photo' ? it.label : ''}`.trim() };
  }

  private onInteract() {
    if (!this.playing) {
      // dialogs advance with F too
      if (this.screen === 'dialog') this.advanceDialog();
      return;
    }
    if (this.mode === 'ride' && this.bike) {
      const t = this.interactTarget;
      if (t && t.action !== 'mount' && this.bike.kmh < 3) return this.use(t as Interactable);
      if (this.bike.kmh > 3) return this.hint('Slow down and stop to get off', 2500);
      return this.dismount();
    }
    if (this.mode === 'walk') {
      const t = this.interactTarget;
      if (!t) return;
      if (t.action === 'mount') return this.mount();
      this.use(t as Interactable);
    }
  }

  private use(it: Interactable) {
    if (this.acts?.deliveryInteract(it.id)) return;
    switch (it.action) {
      case 'refuel': {
        if (!this.bike) return;
        if (this.mode === 'walk' && this.bike.pos.distanceTo(this.focus) > 7) return this.hint('Bring the bike to the pump first', 3000);
        if (this.bike.fuel > 0.98) return this.hint('The tank is already full', 2000);
        const price = fuelPrice(this.bike.fuel);
        if (!spend(price)) {
          audio.error();
          return pushToast({ kind: 'warning', title: 'Not enough cash', body: `A fill-up costs ¥${price}.` });
        }
        audio.pump(true);
        setTimeout(() => audio.pump(false), 1400);
        this.bike.fuel = 1;
        this.fuelWarned = false;
        save.stats.refuels++;
        this.saveBikeState();
        this.achieve('refuel');
        pushToast({ kind: 'info', title: 'Tank full', body: `¥${price} · ready for the road` });
        store.setHud({ fuel: 1, cash: save.cash });
        return;
      }
      case 'service':
        return this.openOverlay('shop', { shop: { kind: 'workshop', title: it.label, locationId: it.locationId } });
      case 'shop':
        return this.openOverlay('shop', { shop: { kind: 'cafe', title: it.label, locationId: it.locationId } });
      case 'vending': {
        if (!spend(120)) {
          audio.error();
          return pushToast({ kind: 'warning', title: 'Not enough cash', body: 'A drink costs ¥120.' });
        }
        audio.click();
        const drink = DRINKS[Math.floor(Math.random() * DRINKS.length)];
        if (Math.random() < 0.12) {
          earn(500);
          audio.cash();
          pushToast({ kind: 'reward', title: `${drink} — and a lucky coin!`, body: 'A ¥500 coin rattled out of the change slot.' });
        } else pushToast({ kind: 'info', title: drink, body: 'Refreshing.' }, 2400);
        store.setHud({ cash: save.cash });
        return;
      }
      case 'rest': {
        persist(true);
        if (this.env) this.cycleTime();
        audio.chime();
        pushToast({ kind: 'info', title: 'Rested · game saved', body: `It is now ${this.env?.time ?? ''}.` });
        return;
      }
      case 'talk':
      case 'read': {
        if (it.action === 'talk') {
          const npcId = it.id.replace(/-talk$/, '');
          this.crowd?.faceTowards(npcId, this.focus.x, this.focus.z);
          this.talked.add(it.id);
          if (this.talked.size >= 10) this.achieve('talk');
        }
        return this.openOverlay('dialog', { dialog: { name: it.label, lines: it.lines ?? ['…'], index: 0 } });
      }
      case 'pray':
        audio.chime();
        this.luck = true;
        return pushToast({ kind: 'info', title: 'The bell rings', body: 'Good luck: your next crash costs no damage.' });
      case 'photo':
        return this.enterPhoto();
      case 'garage':
        return this.enterGarage();
    }
  }

  buySnack(id: string) {
    const s = SNACKS.find((x) => x.id === id);
    if (!s) return;
    if (!spend(s.price)) {
      audio.error();
      return pushToast({ kind: 'warning', title: 'Not enough cash', body: `${s.name} costs ¥${s.price}.` });
    }
    audio.cash();
    this.buff = { kind: id, t: 180 };
    this.applyBuff();
    pushToast({ kind: 'info', title: s.name, body: s.desc });
    store.setHud({ cash: save.cash });
  }

  private applyBuff() {
    if (!this.bike) return;
    const u = upgradesOf(this.spec.id);
    const b = this.buff?.kind;
    // buffs ride on the upgrade scale: half a level
    if (b === 'coffee') u.steering = u.steering + 0.6;
    if (b === 'onigiri') u.engine = u.engine + 0.7;
    if (b === 'dango') u.tyres = u.tyres + 1;
    this.bike.setTuning({ upgrades: u });
  }

  private overlayReturn: 'play' | 'paused' = 'play';
  openOverlay(screen: 'shop' | 'dialog' | 'mapView', patch: Partial<ReturnType<typeof store.get>>) {
    this.overlayReturn = this.screen === 'paused' ? 'paused' : 'play';
    this.paused = true;
    audio.hornStop();
    store.set({ ...patch, screen, prompt: null });
  }

  closeOverlay() {
    const back = this.overlayReturn;
    this.overlayReturn = 'play';
    this.paused = back === 'paused';
    store.set({ screen: back, shop: null, dialog: null });
  }

  advanceDialog() {
    const d = store.get().dialog;
    if (!d) return this.closeOverlay();
    if (d.index + 1 >= d.lines.length) this.closeOverlay();
    else store.set({ dialog: { ...d, index: d.index + 1 } });
  }

  openMapView() {
    this.openOverlay('mapView', {});
  }

  // ── Mount / dismount ─────────────────────────────────────────────────────
  private dismount() {
    const b = this.bike;
    const ch = this.character;
    if (!b || !ch || !this.bikeRig) return;
    b.speed = 0;
    b.frozen = true;
    b.lean = -0.16;
    const spot = this.mountSpot();
    this.detachRider();
    ch.root.visible = true;
    ch.root.position.copy(spot);
    ch.root.rotation.set(0, b.heading, 0);
    this.transition = { kind: 'dismount', t: 0, dur: 0.85, from: spot.clone(), to: spot, heading: b.heading };
    this.mode = 'transition';
    this.acts?.cancel();
    audio.click();
  }

  private mount() {
    const b = this.bike;
    const ch = this.character;
    if (!b || !ch || !this.walker) return;
    const spot = this.mountSpot();
    const dist = this.walker.pos.distanceTo(spot);
    this.transition = { kind: 'mount', t: 0, dur: 0.75 + Math.min(0.6, dist / 1.4), from: this.walker.drawPos.clone(), to: spot, heading: b.heading };
    this.mode = 'transition';
    this.foot.enabled = false;
    audio.click();
  }

  /** Where the character's feet stand to mount: the seat projected to the
   *  ground, half a metre towards the bike's left (+X local). */
  private mountSpot() {
    const b = this.bike!;
    const seat = new THREE.Vector3();
    this.bikeRig!.riderSeat.getWorldPosition(seat);
    const gy = this.ground?.heightAt(seat.x, seat.z) ?? b.pos.y;
    const ch = this.character!;
    ch.seatHeight = Math.max(0.5, seat.y - gy);
    const left = new THREE.Vector3(Math.cos(b.heading), 0, -Math.sin(b.heading)).multiplyScalar(ch.mountOffset);
    const p = new THREE.Vector3(seat.x, gy, seat.z).add(left);
    p.y = Math.max(gy, this.ground?.heightAt(p.x, p.z) ?? gy);
    return p;
  }

  private updateTransition(dt: number) {
    const tr = this.transition!;
    const ch = this.character!;
    const b = this.bike!;
    tr.t += dt;
    const k = Math.min(1, tr.t / tr.dur);
    const ease = k * k * (3 - 2 * k);
    this.focus.copy(ch.root.position);
    // keep the parked bike on its side stand
    this.bikeRig!.body.rotation.set(0, 0, -0.16 * (tr.kind === 'dismount' ? Math.min(1, k * 2) : 1 - ease), 'YXZ');
    if (tr.kind === 'dismount') {
      ch.root.position.copy(tr.to);
      ch.root.rotation.set(0, tr.heading, 0);
      ch.update(dt, { mode: 'dismount', speed: 0, t: k, side: 1 });
      if (k >= 1) {
        // step clear of the bike before handing over to the walker
        const out = new THREE.Vector3(Math.cos(tr.heading), 0, -Math.sin(tr.heading)).multiplyScalar(0.35);
        const p = tr.to.clone().add(out);
        this.walker!.place(p, tr.heading + Math.PI / 2);
        ch.root.visible = true;
        this.foot.enabled = true;
        this.foot.snapBehind(p, tr.heading + Math.PI / 2);
        this.transition = null;
        this.mode = 'walk';
        store.setHud({ mode: 'walk' });
        this.achieve('on_foot');
        this.parkedTimer = 0;
      }
    } else {
      // first ~30 %: step to the side of the bike, then swing a leg over
      // walk to the mount spot, then swing a leg over (~0.75 s)
      const walkDur = tr.dur - 0.75;
      if (tr.t < walkDur) {
        const wk = tr.t / walkDur;
        ch.root.position.lerpVectors(tr.from, tr.to, wk);
        const dx = tr.to.x - tr.from.x;
        const dz = tr.to.z - tr.from.z;
        if (dx * dx + dz * dz > 0.01) ch.root.rotation.set(0, Math.atan2(dx, dz), 0);
        ch.update(dt, { mode: 'walk', speed: 1.4 });
      } else {
        const mk = Math.min(1, (tr.t - walkDur) / 0.75);
        ch.root.position.copy(tr.to);
        const cur = ch.root.rotation.y;
        const dh = Math.atan2(Math.sin(tr.heading - cur), Math.cos(tr.heading - cur));
        ch.root.rotation.set(0, cur + dh * Math.min(1, dt * 14), 0);
        ch.update(dt, { mode: 'mount', speed: 0, t: mk, side: 1 });
      }
      if (k >= 1) {
        ch.root.visible = false;
        this.attachRider();
        b.frozen = false;
        b.lean = -0.12;
        this.transition = null;
        this.mode = 'ride';
        this.rig.setMode(save.settings.camera);
        this.rig.snapBehind(b);
        store.setHud({ mode: 'ride' });
      }
    }
    this.camFollowCharacter(dt);
  }

  private camFollowCharacter(dt: number) {
    if (!this.character) return;
    const p = this.character.root.position;
    this.foot.enabled = false;
    this.foot.update(dt, p, { dx: 0, dy: 0 });
  }

  // ── Crashes ──────────────────────────────────────────────────────────────
  private onImpact(e: ImpactEvent) {
    const b = this.bike;
    if (!b || this.mode !== 'ride') return;
    if (e.kind.startsWith('knock:')) {
      audio.impact(Math.min(1, e.speed / 10), e.kind.includes('car') ? 'metal' : 'body');
      this.shake = Math.max(this.shake, Math.min(0.5, e.speed / 18));
      this.addDamage(Math.min(0.04, e.speed * 0.004));
      return;
    }
    this.startCrash(e.speed > 14 || e.kind === 'car' ? 'highside' : 'lowside', e);
  }

  private startCrash(kind: CrashKind, e: ImpactEvent) {
    const b = this.bike;
    if (!b || !this.bikeRig || !this.ground || !this.character || this.mode !== 'ride') return;
    const ground = this.ground;
    this.crash = new CrashSim(ground, (x, z) => ground.heightAt(x, z), this.bikeRig, { pos: b.pos.clone(), heading: b.heading, speed: b.speed, lean: b.lean, nx: e.nx || undefined, nz: e.nz || undefined, hint: b.hint }, kind);
    this.mode = 'crash';
    this.crashWait = 0;
    b.frozen = true;
    b.stopEngine();
    audio.engineStop();
    audio.impact(Math.min(1, 0.5 + e.speed / 25), e.kind === 'car' ? 'metal' : 'body');
    this.shake = 1;
    this.detachRider();
    this.character.root.visible = true;
    this.fx?.puff(b.pos.x, b.pos.y + 0.3, b.pos.z, 10, '#d8cfc0', 3);
    save.stats.crashes++;
    if (this.luck) {
      this.luck = false;
      pushToast({ kind: 'info', title: 'Lucky!', body: 'The shrine’s luck kept your bike unscratched.' });
    } else this.addDamage(kind === 'highside' ? 0.2 : 0.12);
    store.setHud({ mode: 'crash', engineOn: false });
    this.rig.setMode('orbit');
    this.rig.orbitDist = 7;
    this.rig.orbitPitch = 0.32;
    this.rig.orbitYaw = b.heading + Math.PI * 0.8;
    this.rig.orbitAuto = 0.15;
    this.rig.target.copy(b.pos).add(new THREE.Vector3(0, 0.8, 0));
    this.rig.snapOrbit();
  }

  private updateCrash(dt: number) {
    const c = this.crash!;
    c.update(dt);
    this.acts?.tick(dt);
    this.focus.copy(c.rPos);
    const ch = this.character!;
    ch.root.position.copy(c.rPos).setY(c.rPos.y - 0.28);
    ch.root.rotation.copy(c.rRot);
    ch.update(dt, { mode: 'tumble', speed: c.rVel.length() });
    audio.scrape(c.scrape);
    if (c.impact > 0.2) {
      audio.impact(c.impact * 0.6, 'soft');
      this.shake = Math.max(this.shake, c.impact * 0.5);
      this.fx?.puff(c.rPos.x, c.rPos.y - 0.2, c.rPos.z, 4);
    }
    if (c.scrape > 0.3 && Math.random() < dt * 20) this.fx?.puff(c.bPos.x, c.bPos.y + 0.2, c.bPos.z, 1, '#cfc6b6', 1);
    this.rig.target.lerp(this.tmpA.copy(c.rPos).add(c.bPos).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.6, 0)), Math.min(1, dt * 4));
    this.rig.updateOrbit(dt);
    if (c.done) {
      this.crashWait += dt;
      audio.scrape(0);
      if (this.crashWait < 0.05) this.hint('Press Backspace (or wait) to pick the bike up', 2500);
      if (this.crashWait > 2.2) this.respawnBike(null);
    }
  }

  /** Put the bike (and rider) back on the nearest road lane. */
  respawnBike(message: string | null) {
    const b = this.bike;
    if (!b || !this.ground || !this.map) return;
    const from = this.crash ? this.crash.bPos : b.pos;
    const near = this.ground.nearestRoad(from.x, from.z) ?? { t: 0, i: b.hint.i };
    const heading = this.crash ? this.crash.bYaw : b.heading;
    if (this.crash) {
      this.achieve('crash');
      this.crash = null;
    }
    this.placeOnRoad(near.t, near.i, heading);
    this.traffic?.clearAround(b.pos, 30);
    b.frozen = false;
    b.engineOn = b.fuel > 0;
    if (this.character) this.character.root.visible = false;
    this.attachRider();
    audio.scrape(0);
    if (b.engineOn) audio.engineStart();
    this.mode = 'ride';
    this.rig.setMode(save.settings.camera);
    this.rig.snapBehind(b);
    store.setHud({ mode: 'ride', engineOn: b.engineOn });
    if (message) this.hint(message, 2200);
  }

  /** Bring the bike next to the player (fallback when it's far or stuck). */
  recoverBike() {
    if (!this.bike || !this.ground || !this.walker || this.mode !== 'walk') return;
    const near = this.ground.nearestRoad(this.walker.pos.x, this.walker.pos.z);
    if (!near) return;
    this.placeOnRoad(near.t, near.i, this.bike.heading);
    this.bike.frozen = true;
    this.closeOverlay();
    pushToast({ kind: 'info', title: 'Bike recovered', body: 'Parked on the nearest road.' });
  }

  private addDamage(d: number) {
    const id = this.spec.id;
    const v = Math.min(1, (save.damage[id] ?? 0) + d * (1 - upgradesOf(id).suspension * 0.1));
    save.damage[id] = v;
    persist();
    if (this.bikeRig) this.applyDamageLook(this.bikeRig, v);
    this.bike?.setTuning({ damage: v });
    store.setHud({ damage: v });
    if (v > 0.5) this.hintOnce('damage', 'Your bike is badly damaged — visit a workshop (wrench icon on the map)');
  }

  /** Visible, non-graphic damage: dust + scuffed paint, crooked bars, flickery lamp. */
  private applyDamageLook(rig: BikeRig, d: number) {
    rig.atlasMat.color.setRGB(1 - d * 0.32, 1 - d * 0.36, 1 - d * 0.4);
    rig.steerPivot.userData.damageOffset = d > 0.25 ? (d - 0.25) * 0.16 : 0;
  }

  // ── Pause / photo ────────────────────────────────────────────────────────
  pause() {
    this.paused = true;
    audio.hornStop();
    store.set({ screen: 'paused', prompt: null });
  }
  resume() {
    this.paused = false;
    store.set({ screen: 'play' });
  }

  enterPhoto() {
    const p = this.focus.clone();
    this.photo = true;
    this.paused = true;
    this.rig.setMode('photo');
    this.rig.target.copy(p).add(new THREE.Vector3(0, 0.9, 0));
    this.rig.orbitDist = 5;
    this.rig.orbitPitch = 0.15;
    this.rig.orbitYaw = (this.bike?.heading ?? 0) + 2.2;
    this.rig.orbitAuto = 0;
    this.foot.enabled = false;
    store.set({ screen: 'photo', prompt: null });
    audio.voice('navi_photo');
  }

  exitPhoto() {
    this.photo = false;
    this.paused = false;
    if (this.mode === 'walk') this.foot.enabled = true;
    else this.rig.setMode(save.settings.camera);
    this.setFilter('none');
    store.set({ screen: 'play' });
  }

  setFilter(name: string) {
    if (!this.vignette) return;
    const u = this.vignette.uniforms;
    u.sat.value = name === 'bw' ? 0 : name === 'cinematic' ? 0.8 : name === 'warm' ? 1.15 : 1;
    u.sepia.value = name === 'warm' ? 0.25 : name === 'vintage' ? 0.65 : 0;
    u.strength.value = name === 'cinematic' ? 0.75 : name === 'none' ? 0.35 : 0.55;
    this.filterActive = name !== 'none';
    store.set({ photoFilter: name });
  }

  setPhotoFov(fov: number) {
    this.rig.fovBase = fov;
  }

  capturePhoto() {
    this.render();
    const url = this.renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `roadbound-${Date.now()}.png`;
    a.click();
    audio.shutter();
    save.stats.photos++;
    persist();
    if (this.acts && this.env) {
      const res = this.acts.photoTaken(this.focus.x, this.focus.z, this.env.time);
      for (const r of res) if (!r.success) pushToast({ kind: 'info', title: r.name, body: r.message });
    }
  }

  // ── Loop ─────────────────────────────────────────────────────────────────
  loop() {
    const rawDt = this.clock.getDelta();
    const dt = Math.min(0.05, rawDt);
    this.t += dt;
    this.measure(rawDt);
    const scr = this.screen;
    input.poll(scr === 'play' ? (this.mode === 'walk' ? 'walk' : 'ride') : 'menu');

    if (this.paused && !this.photo) {
      if (this.bike) this.engineAudio(0);
      if ((this.fpsFrames & 3) === 0) this.render();
      return;
    }

    if (this.garage && (this.mode === 'menu' || this.mode === 'garage')) {
      this.garage.update(dt);
      this.rig.updateOrbit(dt);
      const hero = this.garageRigs.get(this.availableBikes()[store.get().garageIndex]?.id ?? save.selectedBike);
      if (hero) hero.headlightMat.emissiveIntensity = 1.1 + Math.sin(this.t * 1.6) * 0.45;
    }

    if (this.map && this.bike && !this.photo) {
      switch (this.mode) {
        case 'ride':
          this.updateRide(dt);
          break;
        case 'walk':
          this.updateWalk(dt);
          break;
        case 'crash':
          this.updateCrash(dt);
          break;
        case 'transition':
          this.updateTransition(dt);
          break;
      }
      this.engineAudio(dt);
      this.applyShake(dt);
    } else if (this.photo) {
      this.rig.updateOrbit(dt);
    }

    if (this.map && this.env && !this.photo) {
      this.map.update(dt, this.t, this.focus);
      this.env.update(dt, this.focus, this.camera);
      this.traffic?.update(dt, this.mode === 'ride' || this.mode === 'walk' ? this.focus : null);
      if (this.crowd) {
        this.crowd.update(dt, this.t, this.focus);
        if (this.ground) this.ground.dynamic = this.crowd.colliders();
      }
      this.fx?.update(dt, this.t, this.focus);
      this.worldChecks(dt);
    }
    if (this.map) {
      this.cullTimer -= dt;
      if (this.cullTimer <= 0) {
        this.cullTimer = 0.25;
        this.distanceCull();
      }
    }
    this.hudTimer -= dt;
    if (this.hudTimer <= 0 && this.map) {
      this.hudTimer = 1 / 10;
      this.updateHud();
    }
    this.render();
  }

  private updateRide(dt: number) {
    const b = this.bike!;
    const ctrl: Controls = input.read();
    b.update(dt, ctrl);
    // crooked bars from damage
    const off = (this.bikeRig!.steerPivot.userData.damageOffset as number) || 0;
    if (off) this.bikeRig!.steerPivot.rotation.y += off;
    this.focus.copy(b.drawPos);
    // traffic collisions
    const obs = this.traffic?.obstacles();
    if (obs) {
      const fx = Math.sin(b.heading);
      const fz = Math.cos(b.heading);
      for (const o of obs) {
        const dx = b.pos.x - o.pos.x;
        const dz = b.pos.z - o.pos.z;
        const d = Math.hypot(dx, dz);
        const lim = o.radius + 0.4;
        if (d < lim && d > 0.001) {
          const nx = dx / d;
          const nz = dz / d;
          b.pos.x = o.pos.x + nx * lim;
          b.pos.z = o.pos.z + nz * lim;
          const rvx = fx * b.speed - Math.sin(o.heading) * o.speed;
          const rvz = fz * b.speed - Math.cos(o.heading) * o.speed;
          const closing = Math.max(0, -(rvx * nx + rvz * nz));
          if (closing > (save.settings.handling === 'sim' ? 6 : 8.5)) this.startCrash(closing > 13 ? 'highside' : 'lowside', { speed: closing, along: b.speed, kind: 'car', nx, nz });
          else if (closing > 1) this.onImpact({ speed: closing, along: b.speed, kind: 'knock:car', nx, nz });
          b.speed *= 0.85;
        }
      }
    }
    if (this.mode !== 'ride') return;
    this.rig.updateRide(dt, b, this.map!.tracks[b.hint.t ?? 0]);
    this.updateBikeLights(dt);
    if (this.riderModel) this.riderModel.visible = this.rig.mode !== 'first';
    // horn
    const horn = input.hornHeld;
    if (horn && !this.hornPrev) {
      audio.hornStart();
      // locals within earshot turn to look
      if (this.crowd) {
        for (const id of this.crowd.ids) {
          const p = this.crowd.positionOf(id);
          if (p && (p.x - b.pos.x) ** 2 + (p.z - b.pos.z) ** 2 < 18 * 18) this.crowd.faceTowards(id, b.pos.x, b.pos.z);
        }
      }
      save.stats.horn++;
      if (save.stats.horn >= 50) this.achieve('horn');
    }
    if (!horn && this.hornPrev) audio.hornStop();
    this.hornPrev = horn;
    // activities
    this.acts?.updateRide(dt, b.pos.x, b.pos.z);
    // odometer + stats
    const dist = Math.abs(b.speed) * dt;
    save.odometerKm += dist / 1000;
    if (save.settings.gearbox === 'manual') {
      this.manualKm += dist / 1000;
      if (this.manualKm > 2) this.achieve('manual');
    }
    if (save.odometerKm >= 100) this.achieve('km100');
    if (b.kmh > save.stats.topKmh) save.stats.topKmh = Math.round(b.kmh);
    if (b.kmh >= 100) this.achieve('ton');
    if (b.kmh >= 160) this.achieve('fast');
    if (this.env?.isNight && b.kmh > 20) this.achieve('night');
    if (this.env?.weather === 'rain' && b.kmh > 20) this.achieve('rain');
    // fuel
    if (b.fuel < 0.15 && !this.fuelWarned) {
      this.fuelWarned = true;
      pushToast({ kind: 'warning', title: 'Fuel low', body: 'Find a petrol station (fuel pump icon on the map).' });
    }
    // smoke from a badly damaged engine
    const dmg = save.damage[this.spec.id] ?? 0;
    if (dmg > 0.6 && b.engineOn && Math.random() < dt * (dmg * 6)) this.fx?.puff(b.pos.x, b.pos.y + 0.7, b.pos.z, 1, '#8b8680', 0.4);
    // surface dust
    if ((b.surface === 'dirt' || b.surface === 'gravel' || b.surface === 'sand') && b.kmh > 20 && Math.random() < dt * 12) this.fx?.puff(b.pos.x, b.pos.y + 0.1, b.pos.z, 1, '#d8c7a6', 0.8);
    this.lastSurface = b.surface;
    // buff timer
    if (this.buff) {
      this.buff.t -= dt;
      if (this.buff.t <= 0) {
        this.buff = null;
        this.applyHandling();
      }
    }
    // road exploration
    const tIdx = b.hint.t ?? 0;
    const tr = this.map!.tracks[tIdx];
    if (b.surface === 'asphalt' && this.meta) {
      const n = Math.max(4, Math.round(tr.length / SEGMENT_LEN));
      const seg = Math.floor((tr.samples[b.hint.i].s / tr.length) * n);
      const key = tIdx * 10000 + seg;
      const prog = mapProgress(this.meta.id);
      if (!prog.segments.includes(key)) {
        prog.segments.push(key);
        persist();
        this.refreshCompletion(true);
      }
    }
    this.updateTutorial();
  }

  private updateWalk(dt: number) {
    const w = this.walker!;
    const f = input.readFoot();
    w.update(dt, { moveX: f.moveX, moveZ: f.moveZ, sprint: f.sprint, jump: this.jumpQueued, camYaw: this.foot.yaw });
    this.jumpQueued = false;
    this.focus.copy(w.drawPos);
    this.foot.update(dt, w.drawPos, { dx: f.lookX, dy: f.lookY });
    this.acts?.updateFoot(dt);
    // parked bike: side stand, idling
    const b = this.bike!;
    b.update(dt, { throttle: 0, brake: 0, steer: 0, rearBrake: 1, clutch: 0 });
    this.bikeRig!.body.rotation.set(0, 0, -0.16, 'YXZ');
    this.updateBikeLights(dt);
    // the engine shuts itself off after a minute parked
    if (b.engineOn) {
      this.parkedTimer += dt;
      if (this.parkedTimer > 60) {
        b.stopEngine();
        audio.engineStop();
        store.setHud({ engineOn: false });
      }
    }
    // horn on foot does nothing; walker sprint flag for HUD
    store.setHud({ sprint: w.sprinting });
    // roofs: hide while inside
    this.occTimer -= dt;
    if (this.occTimer <= 0 && this.map) {
      this.occTimer = 0.2;
      for (const it of this.map.interiors) {
        const bx = it.box;
        const c = Math.cos(bx.yaw);
        const s = Math.sin(bx.yaw);
        const dx = w.pos.x - bx.x;
        const dz = w.pos.z - bx.z;
        const inside = Math.abs(dx * c - dz * s) < bx.hw && Math.abs(dx * s + dz * c) < bx.hd;
        it.roof.visible = !inside;
      }
      // walls near the player occlude the camera
      const occ: FootCamera['occluders'] = [];
      for (const cl of this.map.colliders) {
        if (cl.kind !== 'box' || cl.tag !== 'building') continue;
        if ((cl.x - w.pos.x) ** 2 + (cl.z - w.pos.z) ** 2 > 30 * 30) continue;
        occ.push({ x: cl.x, z: cl.z, hw: cl.hw, hd: cl.hd, yaw: cl.yaw, y1: w.pos.y + 4 });
      }
      this.foot.occluders = occ;
    }
    if (this.bike && this.walker && this.bike.pos.distanceTo(this.walker.pos) > 350) this.hintOnce('farbike', 'Far from your bike? Pause → Recover bike brings it to the nearest road.', 6000);
    this.updateTutorial();
  }

  private worldChecks(dt: number) {
    if (!this.map || !this.meta || !this.fx) return;
    // interaction prompt
    this.interactTimer -= dt;
    if (this.interactTimer <= 0) {
      this.interactTimer = 0.1;
      const t = this.mode === 'walk' || this.mode === 'ride' ? this.findInteract() : null;
      this.interactTarget = t;
      const pr = t ? this.promptFor(t) : null;
      const cur = store.get().prompt;
      if (pr?.text !== cur?.text) store.set({ prompt: pr });
    }
    // discovery + charms
    this.discoverTimer -= dt;
    if (this.discoverTimer <= 0) {
      this.discoverTimer = 0.25;
      const prog = mapProgress(this.meta.id);
      const p = this.focus;
      if (this.mode === 'ride' || this.mode === 'walk') {
        for (const l of this.map.locations) {
          if (prog.locations.includes(l.id)) continue;
          if (l.onFootOnly && this.mode !== 'walk') continue;
          if ((l.x - p.x) ** 2 + (l.z - p.z) ** 2 < l.r * l.r) this.discover(l.id);
        }
        const charm = this.fx.pickCharm(p, this.mode === 'walk' ? 1.5 : 2.4);
        if (charm) {
          prog.secrets.push(charm);
          earn(250);
          persist();
          audio.sparkle();
          audio.voice('navi_collectible');
          const s = this.map.secrets.find((x) => x.id === charm);
          showBanner('Road charm found', `${s?.hint ?? ''} · +¥250 · ${prog.secrets.length}/${this.map.secrets.length}`, 3000);
          this.achieve('charm');
          this.refreshCompletion(true);
        }
      }
      // objective marker
      const tgt = this.acts?.target((id) => {
        const it = this.map!.interactables.find((i) => i.id === id);
        return it ? { x: it.x, y: it.y - 1, z: it.z } : null;
      });
      const run = this.acts?.running;
      this.fx.setRunning(run ? run.def.id : null, run ? run.def.gates[run.gate] : null);
      this.fx.setBeacon(save.settings.markers && tgt && !run ? tgt : null);
      if (tgt) {
        const d = Math.hypot(tgt.x - p.x, tgt.z - p.z);
        const a = this.acts!;
        const def = run?.def ?? (a.delivery?.def ?? (a.tracked ? a.get(a.tracked) : null));
        const timer = run ? run.t + run.penalty : a.delivery ? a.delivery.def.limit - a.delivery.t : undefined;
        store.set({ objective: { title: def ? def.name : 'Objective', detail: tgt.label, distance: Math.round(d), timer } });
      } else if (store.get().objective) store.set({ objective: null });
      // remember where we are
      this.spotTimer -= 0.25;
      if (this.spotTimer <= 0 && this.mode === 'ride' && this.bike) {
        this.spotTimer = 5;
        save.lastSpot = { map: this.meta.id, x: this.bike.pos.x, z: this.bike.pos.z, heading: this.bike.heading };
        save.fuel[this.spec.id] = this.bike.fuel;
        persist();
      }
    }
  }

  private updateHud() {
    const b = this.bike;
    if (!b) return;
    store.setHud({
      speed: Math.round(b.kmh),
      rpm: Math.round(b.rpm / 50) * 50,
      gear: b.gearLabel,
      gearbox: save.settings.gearbox === 'manual' ? 'M' : 'A',
      limiter: b.limiter,
      clutch: b.clutchIn > 0.5,
      fuel: Math.round(b.fuel * 100) / 100,
      damage: Math.round((save.damage[this.spec.id] ?? 0) * 100) / 100,
      odometer: Math.round(save.odometerKm * 10) / 10,
      braking: b.braking,
      engineOn: b.engineOn,
      indicatorBlink: this.indOn,
      cash: save.cash,
    });
  }

  private applyShake(dt: number) {
    if (this.shake <= 0.001) return;
    if (save.settings.cameraShake) {
      const s = this.shake * 0.12;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.camera.position.z += (Math.random() - 0.5) * s;
    }
    this.shake = Math.max(0, this.shake - dt * 2.2);
  }

  /** Feed the engine synth. */
  private engineAudio(_dt: number) {
    const b = this.bike;
    if (!b) return;
    const listenerDist = this.mode === 'ride' ? 0 : this.camera.position.distanceTo(b.drawPos);
    const ups = upgradesOf(this.spec.id);
    audio.updateEngine({
      rpm: b.engineOn || b.starting > 0 ? b.rpm : 0,
      idle: IDLE,
      redline: REDLINE,
      throttle: b.throttle,
      load: b.load,
      gear: b.gearNum,
      limiter: b.limiter,
      running: b.engineOn,
      cranking: b.starting > 0,
      speed: this.mode === 'ride' ? Math.abs(b.speed) : 0,
      surface: this.mode === 'ride' ? b.surface : 'air',
      skid: this.mode === 'ride' ? b.skid : 0,
      wet: this.env?.weather === 'rain',
      exhaust: ups.exhaust,
      character: 0.92 + (this.spec.handling.weight / 400) * 0.12,
      listenerDist,
    });
  }

  /** Frame timing: FPS counter + automatic resolution scaling. */
  private measure(rawDt: number) {
    if (rawDt <= 0 || rawDt > 0.5) return;
    this.frameAvg += (rawDt - this.frameAvg) * 0.05;
    this.fpsFrames++;
    this.fpsTime += rawDt;
    if (this.fpsTime >= 0.5) {
      if (save.settings.showFps) store.set({ fps: Math.round(this.fpsFrames / this.fpsTime), resScale: Math.round(this.resScale * 100) / 100 });
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }
    if (!save.settings.autoQuality || this.paused || document.hidden) return;
    this.adaptTimer -= rawDt;
    if (this.adaptTimer > 0) return;
    this.adaptTimer = 1.5;
    const target = save.settings.quality === 'low' ? 1 / 40 : 1 / 58;
    let next = this.resScale;
    if (this.frameAvg > target * 1.12) next = Math.max(0.55, this.resScale - 0.1);
    else if (this.frameAvg < target * 0.8) next = Math.min(1, this.resScale + 0.05);
    if (Math.abs(next - this.resScale) > 0.001) {
      this.resScale = next;
      this.renderer.setPixelRatio(this.pixelRatio());
      this.resize();
    }
  }

  /** Hide world chunks beyond the draw distance (cheap: every 0.25 s). */
  private distanceCull() {
    const cam = this.camera.position;
    const d = this.env?.drawDistance ?? 1000;
    for (const o of this.cullList) {
      const c = o.userData.cull as { center: THREE.Vector3; radius: number };
      const dx = c.center.x - cam.x;
      const dz = c.center.z - cam.z;
      const lim = d + c.radius;
      o.visible = dx * dx + dz * dz < lim * lim;
    }
  }

  private buildCullList() {
    this.cullList = [];
    this.map?.group.traverse((o) => {
      if (o.userData.cull) this.cullList.push(o);
    });
  }

  render() {
    const usePost = !!this.bloom || this.filterActive;
    if (usePost && this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  private updateBikeLights(dt: number) {
    const rig = this.bikeRig;
    const b = this.bike;
    if (!rig || !b) return;
    const night = this.env ? (this.env.isNight ? 1 : this.env.time === 'sunset' || this.env.weather !== 'clear' ? 0.5 : 0.1) : 0.6;
    const on = this.headlightsOn && (b.engineOn || b.starting > 0);
    const dmg = save.damage[this.spec.id] ?? 0;
    const flicker = dmg > 0.5 && Math.random() < 0.08 ? 0.3 : 1;
    rig.headlightMat.emissiveIntensity = on ? (2 + night * 2) * flicker : 0.05;
    rig.drlMat.emissiveIntensity = b.engineOn ? 2.5 : 0.1;
    rig.brakeMat.emissiveIntensity = b.engineOn || b.starting > 0 ? (b.braking ? 4.5 : 1) : 0.15;
    const anchor = this.tmpA;
    rig.headlightAnchor.getWorldPosition(anchor);
    this.headlight.position.copy(anchor);
    const h = b.drawHeading;
    this.headlight.target.position.set(anchor.x + Math.sin(h) * 20, anchor.y - 2.4, anchor.z + Math.cos(h) * 20);
    this.headlight.intensity = on && this.mode === 'ride' ? (4 + night * 70) * flicker : 0;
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

  // ── Data for the UI ──────────────────────────────────────────────────────
  private ensureMinimap() {
    if (this.minimapCache || !this.map) return this.minimapCache;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    const grow = (x: number, z: number) => {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    };
    for (const t of this.map.tracks) for (const s of t.samples) grow(s.p.x, s.p.z);
    for (const l of this.map.locations) grow(l.x, l.z);
    const size = 1000;
    const pad = 40;
    const span = Math.max(maxX - minX, maxZ - minZ) || 1;
    const scale = (size - pad * 2) / span;
    const ox = pad + (size - pad * 2 - (maxX - minX) * scale) / 2;
    const oz = pad + (size - pad * 2 - (maxZ - minZ) * scale) / 2;
    const map = (x: number, z: number): [number, number] => [ox + (x - minX) * scale, oz + (z - minZ) * scale];
    const paths = this.map.tracks.map((t) => t.samples.filter((_, i) => i % 3 === 0).map((s) => map(s.p.x, s.p.z)));
    this.minimapCache = { paths, map, size, scale };
    return this.minimapCache;
  }

  /** Minimap / map-view data in a 1000×1000 space. */
  mapData() {
    const mm = this.ensureMinimap();
    if (!mm || !this.map || !this.meta) return null;
    const prog = mapProgress(this.meta.id);
    const m = mm.map;
    const tgt = this.acts?.target((id) => {
      const it = this.map!.interactables.find((i) => i.id === id);
      return it ? { x: it.x, y: it.y, z: it.z } : null;
    });
    const heading = this.mode === 'walk' && this.walker ? this.walker.heading : this.bike?.heading ?? 0;
    return {
      size: mm.size,
      /** map units per metre */
      scale: mm.scale,
      paths: mm.paths,
      player: m(this.focus.x, this.focus.z),
      heading,
      bike: this.mode === 'walk' && this.bike ? m(this.bike.pos.x, this.bike.pos.z) : null,
      target: save.settings.markers && tgt ? m(tgt.x, tgt.z) : null,
      locations: this.map.locations.map((l) => ({ id: l.id, name: l.name, nameJa: l.nameJa, kind: l.kind, blurb: l.blurb, found: prog.locations.includes(l.id), pos: m(l.x, l.z), hidden: !!l.onFootOnly })),
      activities: this.map.activities.map((a) => {
        const p = prog.activities[a.id];
        const pos = a.kind === 'course' ? m(a.start.x, a.start.z) : a.kind === 'photo' ? m(a.x, a.z) : (() => {
          const it = this.map!.interactables.find((i) => i.id === a.from);
          return it ? m(it.x, it.z) : null;
        })();
        return { id: a.id, name: a.name, desc: a.desc, kind: a.kind === 'course' ? a.style : a.kind, done: !!p?.done, medal: p?.medal, best: p?.best, pos, tracked: this.acts?.tracked === a.id };
      }),
      secrets: { found: prog.secrets.length, total: this.map.secrets.length },
      breakdown: breakdown(this.meta.id),
      mapName: this.meta.name,
      mapId: this.meta.id,
    };
  }

  /** Bike & economy info for shop/garage UIs. */
  bikeInfo(id = this.spec.id) {
    return {
      spec: BIKE_BY_ID[id],
      upgrades: upgradesOf(id),
      damage: save.damage[id] ?? 0,
      fuel: this.bike && this.spec.id === id ? this.bike.fuel : save.fuel[id] ?? 1,
      owned: save.owned.includes(id),
      price: BIKE_PRICE[id] ?? 0,
    };
  }

  get trackNames() {
    return TRACKS;
  }
}
