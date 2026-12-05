// Physical sky, sun/moon lighting, image-based reflections, fog, rain and
// stars, with time-of-day and weather presets.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

export type TimeOfDay = 'sunrise' | 'day' | 'sunset' | 'night';
export type Weather = 'clear' | 'mist' | 'rain';

export const TIMES: TimeOfDay[] = ['sunrise', 'day', 'sunset', 'night'];
export const WEATHERS: Weather[] = ['clear', 'mist', 'rain'];

interface Preset {
  elevation: number; // degrees
  azimuth: number;
  turbidity: number;
  rayleigh: number;
  mie: number;
  mieG: number;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  fogColor: string;
  exposure: number;
}

const PRESETS: Record<TimeOfDay, Preset> = {
  sunrise: { elevation: 6, azimuth: 95, turbidity: 6, rayleigh: 2.2, mie: 0.006, mieG: 0.85, sunColor: '#ffc48a', sunIntensity: 2.6, hemiSky: '#c7d6f0', hemiGround: '#5a4a3a', hemiIntensity: 0.65, fogColor: '#d9c3b0', exposure: 0.62 },
  day: { elevation: 48, azimuth: 140, turbidity: 2.5, rayleigh: 1.0, mie: 0.003, mieG: 0.8, sunColor: '#fff3e2', sunIntensity: 3.0, hemiSky: '#a9c4ea', hemiGround: '#5b5040', hemiIntensity: 0.55, fogColor: '#a9bfd6', exposure: 0.42 },
  sunset: { elevation: 3.5, azimuth: 255, turbidity: 8, rayleigh: 2.8, mie: 0.008, mieG: 0.9, sunColor: '#ff9a4d', sunIntensity: 2.8, hemiSky: '#d0a7a0', hemiGround: '#4a3528', hemiIntensity: 0.6, fogColor: '#e0a57d', exposure: 0.6 },
  night: { elevation: -12, azimuth: 200, turbidity: 2, rayleigh: 0.4, mie: 0.002, mieG: 0.8, sunColor: '#9fb4ff', sunIntensity: 0.35, hemiSky: '#2a3b66', hemiGround: '#0d0f16', hemiIntensity: 0.4, fogColor: '#0c1222', exposure: 0.85 },
};

export class Environment {
  group = new THREE.Group();
  sky = new Sky();
  sun = new THREE.DirectionalLight('#ffffff', 3);
  hemi = new THREE.HemisphereLight('#ffffff', '#444444', 0.6);
  fog = new THREE.FogExp2('#c4d3e2', 0.0016);
  time: TimeOfDay = 'sunset';
  weather: Weather = 'clear';
  isNight = false;
  private rain: THREE.LineSegments;
  private rainPos: Float32Array;
  private stars: THREE.Points;
  private moon: THREE.Mesh;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private skyScene = new THREE.Scene();
  private sunDir = new THREE.Vector3();
  fogScale = 1;
  wetness = 0;
  onChange?: () => void;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    public shadowSize = 2048,
  ) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.sky.scale.setScalar(45000);
    this.group.add(this.sky);
    this.sun.castShadow = shadowSize > 0;
    if (shadowSize > 0) {
      this.sun.shadow.mapSize.set(shadowSize, shadowSize);
      const cam = this.sun.shadow.camera;
      cam.left = -45;
      cam.right = 45;
      cam.top = 45;
      cam.bottom = -45;
      cam.near = 1;
      cam.far = 400;
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.04;
      this.sun.shadow.radius = 3;
    }
    this.group.add(this.sun, this.sun.target, this.hemi);

    // rain
    const N = 4000;
    this.rainPos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) this.resetDrop(i, true);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#aab8cc', transparent: true, opacity: 0.35 }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.group.add(this.rain);

    // stars
    const sp: number[] = [];
    for (let i = 0; i < 2500; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(Math.random() * 0.95);
      const r = 20000;
      sp.push(Math.cos(th) * Math.sin(ph) * r, Math.cos(ph) * r, Math.sin(th) * Math.sin(ph) * r);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.9, fog: false }));
    this.stars.visible = false;
    this.group.add(this.stars);
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 16), new THREE.MeshBasicMaterial({ color: '#f4f1e6', fog: false }));
    this.moon.visible = false;
    this.group.add(this.moon);

    scene.add(this.group);
    scene.fog = this.fog;
  }

  private resetDrop(i: number, anywhere = false) {
    const x = (Math.random() - 0.5) * 60;
    const z = (Math.random() - 0.5) * 60;
    const y = anywhere ? Math.random() * 30 : 25 + Math.random() * 5;
    const o = i * 6;
    this.rainPos[o] = x;
    this.rainPos[o + 1] = y;
    this.rainPos[o + 2] = z;
    this.rainPos[o + 3] = x + 0.05;
    this.rainPos[o + 4] = y - 0.7;
    this.rainPos[o + 5] = z;
  }

  set(time: TimeOfDay, weather: Weather) {
    this.time = time;
    this.weather = weather;
    const p = PRESETS[time];
    this.isNight = time === 'night';
    const u = this.sky.material.uniforms;
    u.turbidity.value = weather === 'clear' ? p.turbidity : p.turbidity + 6;
    u.rayleigh.value = p.rayleigh;
    u.mieCoefficient.value = weather === 'clear' ? p.mie : p.mie * 3;
    u.mieDirectionalG.value = p.mieG;
    const phi = THREE.MathUtils.degToRad(90 - p.elevation);
    const theta = THREE.MathUtils.degToRad(p.azimuth);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    u.sunPosition.value.copy(this.sunDir);

    const dim = weather === 'rain' ? 0.45 : weather === 'mist' ? 0.7 : 1;
    this.sun.color.set(p.sunColor);
    this.sun.intensity = p.sunIntensity * dim * (this.isNight ? 1 : 1);
    this.hemi.color.set(p.hemiSky);
    this.hemi.groundColor.set(p.hemiGround);
    this.hemi.intensity = p.hemiIntensity * (weather === 'clear' ? 1 : 1.1);
    const fogCol = new THREE.Color(p.fogColor);
    if (weather === 'rain') fogCol.lerp(new THREE.Color(this.isNight ? '#0a0e16' : '#7d8794'), 0.6);
    if (weather === 'mist') fogCol.lerp(new THREE.Color(this.isNight ? '#1a2133' : '#d8dde2'), 0.5);
    this.fog.color.copy(fogCol);
    const baseDensity = this.isNight ? 0.0022 : 0.0012;
    this.fog.density = (weather === 'mist' ? 0.0085 : weather === 'rain' ? 0.0055 : baseDensity) * this.fogScale;
    this.renderer.toneMappingExposure = p.exposure * (weather === 'rain' ? 1.15 : 1);
    this.rain.visible = weather === 'rain';
    this.stars.visible = this.isNight && weather === 'clear';
    this.moon.visible = this.isNight && weather !== 'rain';
    this.moon.position.set(-8000, 9000, 12000);
    this.wetness = weather === 'rain' ? 1 : 0;
    this.sky.visible = true;

    // Bake reflections from the sky (and a fake ground) for PBR materials.
    this.skyScene.clear();
    const skyCopy = new Sky();
    skyCopy.scale.setScalar(1000);
    Object.assign(skyCopy.material.uniforms.turbidity, { value: u.turbidity.value });
    skyCopy.material.uniforms.rayleigh.value = u.rayleigh.value;
    skyCopy.material.uniforms.mieCoefficient.value = u.mieCoefficient.value;
    skyCopy.material.uniforms.mieDirectionalG.value = u.mieDirectionalG.value;
    skyCopy.material.uniforms.sunPosition.value.copy(this.sunDir);
    this.skyScene.add(skyCopy);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(p.hemiGround).multiplyScalar(this.isNight ? 0.4 : 0.8), side: THREE.DoubleSide }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -5;
    this.skyScene.add(ground);
    if (this.isNight) {
      this.skyScene.background = new THREE.Color('#05070d');
      skyCopy.visible = false;
      const glow = new THREE.Mesh(new THREE.SphereGeometry(200, 16, 8), new THREE.MeshBasicMaterial({ color: '#2b3a66', side: THREE.BackSide }));
      this.skyScene.add(glow);
    } else {
      this.skyScene.background = null;
    }
    this.envRT?.dispose();
    this.envRT = this.pmrem.fromScene(this.skyScene, 0.02);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = this.isNight ? 0.35 : (time === 'day' ? 0.4 : time === 'sunrise' ? 0.6 : 0.75) * (weather === 'clear' ? 1 : 0.8);
    if (this.isNight) {
      this.scene.background = new THREE.Color('#04060c');
      this.sky.visible = false;
    } else {
      this.scene.background = null;
    }
    this.onChange?.();
  }

  update(dt: number, focus: THREE.Vector3, cam: THREE.Camera) {
    // keep the shadow frustum around the bike
    const off = this.sunDir.clone().multiplyScalar(150);
    if (this.isNight) off.set(-60, 120, 80);
    this.sun.position.copy(focus).add(off);
    this.sun.target.position.copy(focus);
    // snap to texel grid to avoid shimmering
    if (this.rain.visible) {
      this.rain.position.set(cam.position.x, cam.position.y - 10, cam.position.z);
      const p = this.rainPos;
      const n = p.length / 6;
      const fall = 32 * dt;
      for (let i = 0; i < n; i++) {
        const o = i * 6;
        p[o + 1] -= fall;
        p[o + 4] -= fall;
        if (p[o + 4] < -5) this.resetDrop(i);
      }
      (this.rain.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
    this.stars.position.copy(cam.position);
  }

  dispose() {
    this.envRT?.dispose();
    this.pmrem.dispose();
    this.scene.remove(this.group);
  }
}
