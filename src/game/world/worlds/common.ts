import * as THREE from 'three';
import type { Track } from '../Track';
import type { TimeOfDay, Weather, Environment } from '../Environment';
import type { Quality } from '../../save';
import { roadTexture } from '../textures';
import { token49, checkpointArch, ranges, sweepPieces } from '../props';
import { ChunkBatch } from '../lowpoly/batch';
import { VC_MAT_DS } from '../../style/lowpoly';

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
/** Mirrors Game.ts QUALITY[q].draw (camera.far = draw × 1.2): keep sky dressing inside it. */
export const DRAW_DISTANCE: Record<Quality, number> = { low: 650, medium: 1000, high: 1700 };
/** Cloud ring radius / height that stays inside the camera far plane. */
export const cloudRing = (q: Quality) => ({ radius: DRAW_DISTANCE[q] * 0.8, height: Math.min(380, DRAW_DISTANCE[q] * 0.3) });

export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Road surface + verges + an earth skirt that hides terrain seams.
 *  Verges and skirts are vertex-coloured and chunked (one draw call per chunk);
 *  the road itself is one textured mesh whose material the game tweaks for rain. */
export function dressRoad(
  track: Track,
  kind: 'country' | 'city' | 'highway' | 'coast',
  verge: { color: string; width: number },
  skirtColor = '#8a7a5e',
  opts: { skirtSkip?: (frac: number) => boolean; curb?: string } = {},
) {
  const g = new THREE.Group();
  const hw = track.halfWidth;
  const tex = roadTexture(kind);
  const roadMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, metalness: 0.0 });
  const road = new THREE.Mesh(track.ribbon(-hw, hw, 0.04, 1 / (hw * 4)), roadMat);
  road.receiveShadow = true;
  road.name = 'road';
  g.add(road);
  const b = new ChunkBatch(400, VC_MAT_DS, { castShadow: false, name: 'verges' });
  const cw = opts.curb ? 0.35 : 0;
  for (const s of [-1, 1]) {
    if (opts.curb) {
      const prof = [new THREE.Vector2(s * hw, 0.02), new THREE.Vector2(s * hw, 0.12), new THREE.Vector2(s * (hw + cw), 0.12)];
      if (s < 0) prof.reverse();
      sweepPieces(b, track, prof, 0, 1, opts.curb);
    }
    const prof = [new THREE.Vector2(s * (hw + cw - 0.2), 0.0), new THREE.Vector2(s * (hw + verge.width), 0.0)];
    if (s < 0) prof.reverse();
    sweepPieces(b, track, prof, 0, 1, verge.color);
  }
  for (const [a, z] of ranges(0, 1, opts.skirtSkip)) {
    for (const s of [-1, 1]) {
      const x0 = s * (hw + verge.width);
      const prof = [new THREE.Vector2(x0, -0.01), new THREE.Vector2(x0 + s * 5, -3.5)];
      if (s < 0) prof.reverse();
      sweepPieces(b, track, prof, a, z, skirtColor);
    }
  }
  g.add(b.build());
  return { group: g, roadMat };
}

/** Frame + world position at a lateral offset, with a yaw that faces the road. */
export function frameOn(track: Track, frac: number, lateral: number) {
  const f = track.frameAt(frac);
  const x = f.p.x + f.r.x * lateral;
  const z = f.p.z + f.r.z * lateral;
  const head = Math.atan2(f.t.x, f.t.z);
  // yaw θ maps local +Z to (sin θ, 0, cos θ); right r = (-cos head, 0, sin head),
  // so head + π/2 points +Z along -r: towards the road for objects on the right.
  const face = head + (lateral > 0 ? Math.PI / 2 : -Math.PI / 2);
  return { f, x, y: f.p.y, z, head, face };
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
