import * as THREE from 'three';
import type { Track } from '../Track';
import type { TimeOfDay, Weather, Environment } from '../Environment';
import type { Quality } from '../../save';
import { roadTexture } from '../textures';
import { token49, checkpointArch } from '../props';

export interface Checkpoint {
  frac: number;
  id: string;
  en: string;
  ja: string;
  voice?: string;
}

export interface WorldDef {
  id: string;
  name: string;
  nameJa: string;
  blurb: string;
  music: string;
  defaultTime: TimeOfDay;
  defaultWeather: Weather;
  build(q: Quality): BuiltWorld;
}

export interface Obstacle {
  pos: THREE.Vector3;
  radius: number;
  heading: number;
  speed: number;
}

export interface BuiltWorld {
  id: string;
  group: THREE.Group;
  track: Track;
  spawnFrac: number;
  checkpoints: Checkpoint[]; // story route
  scenic: Checkpoint[]; // free-roam viewpoints
  collectibles: THREE.Vector3[];
  destinationFrac?: number;
  lampHeads: THREE.Vector3[];
  /** Materials that glow more at night. For materials with `emissiveIntensity`
   *  the game sets that; otherwise it scales `material.color` (e.g. GLOW_MAT). */
  nightGlow: { mat: THREE.Material; day: number; night: number }[];
  roadMat: THREE.MeshStandardMaterial;
  fogScale: number;
  obstacles?: () => Obstacle[];
  update(dt: number, t: number, bike: THREE.Vector3): void;
  onEnv?(env: Environment): void;
  decorations?: THREE.Group; // shown in the finale only
}

export const qualityScale = (q: Quality) => (q === 'high' ? 1 : q === 'medium' ? 0.6 : 0.3);

export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Road surface + verges + an earth skirt that hides terrain seams. */
export function dressRoad(track: Track, kind: 'country' | 'city' | 'highway' | 'coast', verge: { color: string; width: number }, skirtColor = '#3d3a2f') {
  const g = new THREE.Group();
  const hw = track.halfWidth;
  const tex = roadTexture(kind);
  const roadMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82, metalness: 0.0 });
  const road = new THREE.Mesh(track.ribbon(-hw, hw, 0.04, 1 / (hw * 4)), roadMat);
  road.receiveShadow = true;
  road.name = 'road';
  g.add(road);
  const vMat = new THREE.MeshStandardMaterial({ color: verge.color, roughness: 0.95 });
  for (const s of [-1, 1]) {
    const a = s * hw;
    const b = s * (hw + verge.width);
    const m = new THREE.Mesh(track.ribbon(Math.min(a, b), Math.max(a, b), 0.0, 0.2), vMat);
    m.receiveShadow = true;
    g.add(m);
  }
  const skirtMat = new THREE.MeshStandardMaterial({ color: skirtColor, roughness: 1, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const x0 = s * (hw + verge.width);
    const prof = [new THREE.Vector2(x0, -0.01), new THREE.Vector2(x0 + s * 5, -3.5)];
    if (s < 0) prof.reverse();
    const m = new THREE.Mesh(track.sweep(prof, 0, 1), skirtMat);
    m.receiveShadow = true;
    g.add(m);
  }
  return { group: g, roadMat };
}

/** Place golden tokens spread around the loop. */
export function placeTokens(track: Track, n: number, seed: number) {
  const rnd = seeded(seed);
  const out: THREE.Vector3[] = [];
  for (let k = 0; k < n; k++) {
    const frac = (k + 0.35 + rnd() * 0.3) / n;
    const f = track.frameAt(frac);
    const lat = (rnd() - 0.5) * track.halfWidth * 1.1;
    out.push(new THREE.Vector3(f.p.x + f.r.x * lat, f.p.y + 1.4, f.p.z + f.r.z * lat));
  }
  return out;
}

export function tokenMeshes(group: THREE.Group, positions: THREE.Vector3[]) {
  const meshes = positions.map((p) => {
    const t = token49();
    t.position.copy(p);
    group.add(t);
    return t;
  });
  return meshes;
}

export { checkpointArch };
