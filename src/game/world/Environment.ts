// Stylised sky and lighting: a cheap gradient sky dome with a soft sun disc,
// warm sun + hemisphere light only, linear fog matched to the draw distance,
// stars at night and rain. Presets per time of day and weather.
import * as THREE from 'three';

export type TimeOfDay = 'sunrise' | 'day' | 'sunset' | 'night';
export type Weather = 'clear' | 'mist' | 'rain';
export const TIMES: TimeOfDay[] = ['sunrise', 'day', 'sunset', 'night'];
export const WEATHERS: Weather[] = ['clear', 'mist', 'rain'];

interface Preset {
  top: string;
  horizon: string;
  bottom: string;
  sunColor: string;
  sunIntensity: number;
  elevation: number;
  azimuth: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  fog: string;
  exposure: number;
  sunDisc: string;
}

const PRESETS: Record<TimeOfDay, Preset> = {
  sunrise: { top: '#8fb4e8', horizon: '#ffd2b0', bottom: '#f7c9a8', sunColor: '#ffd6a8', sunIntensity: 2.3, elevation: 12, azimuth: 100, hemiSky: '#c9dcf5', hemiGround: '#d9b9a0', hemiIntensity: 1.05, fog: '#f5d5c0', exposure: 1.0, sunDisc: '#fff1d6' },
  day: { top: '#6fb2f0', horizon: '#cfe9fb', bottom: '#dff1fb', sunColor: '#fff4e0', sunIntensity: 2.6, elevation: 52, azimuth: 140, hemiSky: '#cfe6ff', hemiGround: '#b8c9a0', hemiIntensity: 1.15, fog: '#d6ecf8', exposure: 1.0, sunDisc: '#ffffff' },
  sunset: { top: '#6c7fc9', horizon: '#ffb08a', bottom: '#ff9e86', sunColor: '#ffc08a', sunIntensity: 2.4, elevation: 9, azimuth: 250, hemiSky: '#c7b8e6', hemiGround: '#e0a988', hemiIntensity: 1.05, fog: '#f3b79c', exposure: 1.0, sunDisc: '#ffe2b5' },
  night: { top: '#141a3a', horizon: '#3b3f78', bottom: '#2a2c55', sunColor: '#a9b8ff', sunIntensity: 0.55, elevation: 40, azimuth: 210, hemiSky: '#5868b8', hemiGround: '#2a2440', hemiIntensity: 0.75, fog: '#2d3263', exposure: 1.05, sunDisc: '#f3f1ff' },
};

const skyVert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
const skyFrag = /* glsl */ `
uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom;
uniform vec3 sunDir; uniform vec3 sunColor; uniform float sunSize; uniform float haze;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 c = mix(horizon, top, smoothstep(0.0, 0.55, h));
  c = mix(c, bottom, smoothstep(0.0, -0.25, h));
  float s = max(dot(d, normalize(sunDir)), 0.0);
  c += sunColor * smoothstep(1.0 - sunSize, 1.0 - sunSize * 0.6, s);      // disc
  c += sunColor * pow(s, 18.0) * 0.35 * haze;                                // glow
  gl_FragColor = vec4(c, 1.0);
}`;

export class Environment {
  group = new THREE.Group();
  sun = new THREE.DirectionalLight('#ffffff', 2.5);
  hemi = new THREE.HemisphereLight('#ffffff', '#888888', 1);
  fog = new THREE.Fog('#d6ecf8', 200, 1400);
  time: TimeOfDay = 'sunset';
  weather: Weather = 'clear';
  isNight = false;
  fogScale = 1;
  drawDistance = 1400;
  wetness = 0;
  private sky: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private rain: THREE.LineSegments;
  private rainPos: Float32Array;
  private stars: THREE.Points;
  private sunDir = new THREE.Vector3(0, 1, 0);
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private tmp = new THREE.Vector3();

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    public shadowSize = 2048,
  ) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: skyVert,
      fragmentShader: skyFrag,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color() },
        horizon: { value: new THREE.Color() },
        bottom: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        sunColor: { value: new THREE.Color() },
        sunSize: { value: 0.0016 },
        haze: { value: 1 },
      },
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), this.skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1;
    this.sky.scale.setScalar(5000);
    this.group.add(this.sky);

    this.sun.castShadow = shadowSize > 0;
    if (shadowSize > 0) {
      this.sun.shadow.mapSize.set(shadowSize, shadowSize);
      const cam = this.sun.shadow.camera;
      cam.left = -34;
      cam.right = 34;
      cam.top = 34;
      cam.bottom = -34;
      cam.near = 1;
      cam.far = 300;
      this.sun.shadow.bias = -0.0006;
      this.sun.shadow.normalBias = 0.05;
      this.sun.shadow.radius = 4;
    }
    this.group.add(this.sun, this.sun.target, this.hemi);

    // rain (only drawn when raining)
    const N = 2500;
    this.rainPos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) this.resetDrop(i, true);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#cfe0f5', transparent: true, opacity: 0.45, fog: false }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.group.add(this.rain);

    const sp: number[] = [];
    for (let i = 0; i < 1400; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(Math.random() * 0.92);
      sp.push(Math.cos(th) * Math.sin(ph) * 4000, Math.cos(ph) * 4000, Math.sin(th) * Math.sin(ph) * 4000);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 2, sizeAttenuation: false, fog: false }));
    this.stars.frustumCulled = false;
    this.stars.visible = false;
    this.group.add(this.stars);

    scene.add(this.group);
    scene.fog = this.fog;
  }

  private resetDrop(i: number, anywhere = false) {
    const x = (Math.random() - 0.5) * 50;
    const z = (Math.random() - 0.5) * 50;
    const y = anywhere ? Math.random() * 26 : 22 + Math.random() * 4;
    const o = i * 6;
    this.rainPos.set([x, y, z, x + 0.04, y - 0.6, z], o);
  }

  setDrawDistance(d: number) {
    this.drawDistance = d;
    this.applyFog();
  }

  private applyFog() {
    const far = this.drawDistance * (this.weather === 'mist' ? 0.35 : this.weather === 'rain' ? 0.55 : 1) * Math.min(1.2, this.fogScale + 0.3);
    this.fog.far = far;
    this.fog.near = far * (this.weather === 'clear' ? 0.25 : 0.05);
  }

  set(time: TimeOfDay, weather: Weather) {
    this.time = time;
    this.weather = weather;
    this.isNight = time === 'night';
    const p = PRESETS[time];
    const grey = new THREE.Color(this.isNight ? '#2a2f4a' : '#b9c3cc');
    const wet = weather === 'rain' ? 0.6 : weather === 'mist' ? 0.4 : 0;
    const mix = (c: string) => new THREE.Color(c).lerp(grey, wet);
    const u = this.skyMat.uniforms;
    u.top.value.copy(mix(p.top));
    u.horizon.value.copy(mix(p.horizon));
    u.bottom.value.copy(mix(p.bottom));
    u.sunColor.value.set(p.sunDisc).multiplyScalar(weather === 'clear' ? 1 : 0.25);
    u.haze.value = weather === 'clear' ? 1 : 0.3;
    u.sunSize.value = this.isNight ? 0.0009 : 0.0016;
    const phi = THREE.MathUtils.degToRad(90 - p.elevation);
    const theta = THREE.MathUtils.degToRad(p.azimuth);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    u.sunDir.value.copy(this.sunDir);

    const dim = weather === 'rain' ? 0.5 : weather === 'mist' ? 0.72 : 1;
    this.sun.color.set(p.sunColor);
    this.sun.intensity = p.sunIntensity * dim;
    this.hemi.color.copy(mix(p.hemiSky));
    this.hemi.groundColor.set(p.hemiGround);
    this.hemi.intensity = p.hemiIntensity * (weather === 'clear' ? 1 : 1.15);
    this.fog.color.copy(mix(p.fog));
    this.applyFog();
    this.renderer.toneMappingExposure = p.exposure;
    this.rain.visible = weather === 'rain';
    this.stars.visible = this.isNight && weather === 'clear';
    this.wetness = weather === 'rain' ? 1 : 0;
    this.scene.background = null;

    // Tiny reflection map (for chrome on bikes) baked from the sky colours.
    const envScene = new THREE.Scene();
    const envSky = new THREE.Mesh(new THREE.SphereGeometry(10, 16, 8), this.skyMat);
    envScene.add(envSky);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(9, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(p.hemiGround).multiplyScalar(0.7) }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1;
    envScene.add(ground);
    this.envRT?.dispose();
    this.envRT = this.pmrem.fromScene(envScene, 0, 0.1, 50);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = this.isNight ? 0.5 : 0.8;
    envSky.geometry.dispose();
    ground.geometry.dispose();
    (ground.material as THREE.Material).dispose();
  }

  update(dt: number, focus: THREE.Vector3, cam: THREE.Camera) {
    // keep the (small) shadow frustum centred on the bike, snapped to texels
    const dir = this.isNight ? this.tmp.set(-0.4, 0.8, 0.45).normalize() : this.sunDir;
    const texel = 68 / this.shadowSize;
    const fx = Math.round(focus.x / texel) * texel;
    const fz = Math.round(focus.z / texel) * texel;
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.set(fx + dir.x * 120, focus.y + dir.y * 120, fz + dir.z * 120);
    this.sky.position.copy(cam.position);
    this.stars.position.copy(cam.position);
    if (this.rain.visible) {
      this.rain.position.set(cam.position.x, cam.position.y - 8, cam.position.z);
      const p = this.rainPos;
      const n = p.length / 6;
      const fall = 30 * dt;
      for (let i = 0; i < n; i++) {
        const o = i * 6;
        p[o + 1] -= fall;
        p[o + 4] -= fall;
        if (p[o + 4] < -4) this.resetDrop(i);
      }
      (this.rain.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  dispose() {
    this.sun.shadow.map?.dispose(); // the shadow render target is per light: free it with the map
    this.sun.shadow.dispose();
    this.envRT?.dispose();
    this.pmrem.dispose();
    this.scene.remove(this.group);
    this.sky.geometry.dispose();
    this.skyMat.dispose();
    this.rain.geometry.dispose();
    this.stars.geometry.dispose();
  }
}
