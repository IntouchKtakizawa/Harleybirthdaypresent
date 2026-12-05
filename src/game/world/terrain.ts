// Faceted low-poly terrain that blends into the road.
//
// The terrain is a regular height grid split into tiles (one draw call each,
// distance-cullable). Every triangle gets one flat colour, so hills read as
// crisp facets under the warm sun. A "corridor" pass guarantees no triangle
// ever pokes through the road ribbon or its verges, and `heightAt` samples the
// exact triangle planes so props sit on the facets they appear to sit on.
import * as THREE from 'three';
import type { Track, NearestInfo } from './Track';
import { VC_MAT, markChunk } from '../style/lowpoly';

// ── Value noise / fbm ────────────────────────────────────────────────────────
function hash(x: number, y: number, seed: number) {
  let h = x * 374761393 + y * 668265263 + seed * 1442695041;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}
function smooth(t: number) {
  return t * t * (3 - 2 * t);
}
export function noise2(x: number, y: number, seed = 1) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed);
  const d = hash(xi + 1, yi + 1, seed);
  const u = smooth(xf);
  const v = smooth(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x: number, y: number, oct = 5, seed = 1) {
  let amp = 0.5;
  let f = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += noise2(x * f, y * f, seed + i * 17) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}
export function ridged(x: number, y: number, oct = 5, seed = 1) {
  let amp = 0.5;
  let f = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    const n = 1 - Math.abs(noise2(x * f, y * f, seed + i * 7) * 2 - 1);
    sum += n * n * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.1;
  }
  return sum / norm;
}
/** Cell hash in 0..1 (for patchwork fields etc.). */
export function cellHash(x: number, y: number, seed = 1) {
  return hash(Math.floor(x), Math.floor(y), seed);
}

export interface TerrainOptions {
  size: number;
  segments: number;
  center?: THREE.Vector2;
  /** Natural height away from the road. */
  natural: (x: number, z: number, near: NearestInfo | null) => number;
  /** Flat face colour from centroid height / slope / position. */
  color: (x: number, z: number, h: number, slope: number, near: NearestInfo | null, out: THREE.Color) => void;
  flatInner: number; // metres from centre line fully flattened
  blend: number; // metres over which terrain returns to natural
  roadDrop?: number; // how far below the road the flattened terrain sits
  /** 0..1: how strongly the terrain is pulled to the road here (0 under bridges). */
  roadPull?: (near: NearestInfo) => number;
  /** Lateral metres from the centre line that must stay below the road (default hw + 2.5). */
  corridor?: number;
  /** Track fractions where the corridor guarantee is skipped (bridges, tunnels). */
  corridorSkip?: (frac: number) => boolean;
  tiles?: number; // tiles per side
  /** Per-face brightness jitter (0..1). */
  facet?: number;
  /** Level building plots: terrain within `r` sits just below `y`, blending out over `blend`. */
  pads?: { x: number; z: number; r: number; y: number; blend?: number }[];
}

export function buildTerrain(track: Track, o: TerrainOptions) {
  const seg = o.segments;
  const N = seg + 1;
  const size = o.size;
  const step = size / seg;
  const cx = o.center?.x ?? 0;
  const cz = o.center?.y ?? 0;
  const x0 = cx - size / 2;
  const z0 = cz - size / 2;
  const H = new Float32Array(N * N);
  const near: (NearestInfo | null)[] = new Array(N * N);
  const radius = Math.ceil((o.flatInner + o.blend) / 24) + 1;
  const drop = o.roadDrop ?? 0.35;

  for (let iz = 0; iz < N; iz++) {
    for (let ix = 0; ix < N; ix++) {
      const x = x0 + ix * step;
      const z = z0 + iz * step;
      const nr = track.nearest(x, z, radius);
      const k = iz * N + ix;
      near[k] = nr;
      const nat = o.natural(x, z, nr);
      let h = nat;
      if (nr) {
        const t = THREE.MathUtils.smoothstep(nr.dist, o.flatInner, o.flatInner + o.blend);
        let road = THREE.MathUtils.lerp(nr.y - drop, nat, t);
        if (nr.dist < o.flatInner + o.blend * 0.5) road = Math.min(road, nr.y - drop * 0.6 + (nr.dist - o.flatInner) * 0.6);
        const pull = o.roadPull ? THREE.MathUtils.clamp(o.roadPull(nr), 0, 1) : 1;
        h = THREE.MathUtils.lerp(nat, road, pull);
      }
      if (o.pads) {
        for (const pd of o.pads) {
          const d = Math.hypot(x - pd.x, z - pd.z);
          const bl = pd.blend ?? 16;
          if (d < pd.r + bl) h = THREE.MathUtils.lerp(pd.y - 0.3, h, THREE.MathUtils.smoothstep(d, pd.r, pd.r + bl));
        }
      }
      H[k] = h;
    }
  }

  // ── Corridor guarantee: no facet above the road surface or verges ─────────
  {
    const cor = o.corridor ?? track.halfWidth + 2.5;
    const gap = 0.12;
    const n = track.count;
    const latStep = Math.min(1, step / 3);
    for (let i = 0; i < n; i++) {
      if (o.corridorSkip && o.corridorSkip(i / n)) continue;
      const a = track.samples[i];
      const b = track.samples[(i + 1) % n];
      for (const f of [0, 0.5]) {
        const px = a.p.x + (b.p.x - a.p.x) * f;
        const pz = a.p.z + (b.p.z - a.p.z) * f;
        const py = a.p.y + (b.p.y - a.p.y) * f - gap;
        for (let l = -cor; l <= cor + 1e-6; l += latStep) {
          const x = px + a.r.x * l;
          const z = pz + a.r.z * l;
          const ix = Math.floor((x - x0) / step);
          const iz = Math.floor((z - z0) / step);
          if (ix < 0 || iz < 0 || ix >= seg || iz >= seg) continue;
          const k = iz * N + ix;
          if (H[k] > py) H[k] = py;
          if (H[k + 1] > py) H[k + 1] = py;
          if (H[k + N] > py) H[k + N] = py;
          if (H[k + N + 1] > py) H[k + N + 1] = py;
        }
      }
    }
  }

  // ── Build tiles of flat-coloured triangles ───────────────────────────────
  const tiles = o.tiles ?? Math.max(2, Math.round(size / 450));
  const per = Math.ceil(seg / tiles);
  const group = new THREE.Group();
  group.name = 'terrain';
  const c = new THREE.Color();
  const facet = o.facet ?? 0.05;
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  let tris = 0;
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const ix0 = tx * per;
      const iz0 = ty * per;
      const ix1 = Math.min(seg, ix0 + per);
      const iz1 = Math.min(seg, iz0 + per);
      if (ix1 <= ix0 || iz1 <= iz0) continue;
      const cells = (ix1 - ix0) * (iz1 - iz0);
      const pos = new Float32Array(cells * 18);
      const nor = new Float32Array(cells * 18);
      const colA = new Float32Array(cells * 18);
      let o3 = 0;
      const tri = (ka: number, kb: number, kc: number) => {
        for (const [v, k] of [
          [va, ka],
          [vb, kb],
          [vc, kc],
        ] as const) v.set(x0 + (k % N) * step, H[k], z0 + Math.floor(k / N) * step);
        e1.subVectors(vb, va);
        e2.subVectors(vc, va);
        e1.cross(e2).normalize();
        const slope = 1 - e1.y;
        const mx = (va.x + vb.x + vc.x) / 3;
        const my = (va.y + vb.y + vc.y) / 3;
        const mz = (va.z + vb.z + vc.z) / 3;
        o.color(mx, mz, my, slope, near[ka], c);
        const j = 1 + (hash(Math.round(mx * 3), Math.round(mz * 3), 99) - 0.5) * 2 * facet;
        for (const v of [va, vb, vc]) {
          pos[o3] = v.x;
          pos[o3 + 1] = v.y;
          pos[o3 + 2] = v.z;
          nor[o3] = e1.x;
          nor[o3 + 1] = e1.y;
          nor[o3 + 2] = e1.z;
          colA[o3] = c.r * j;
          colA[o3 + 1] = c.g * j;
          colA[o3 + 2] = c.b * j;
          o3 += 3;
        }
        tris++;
      };
      for (let iz = iz0; iz < iz1; iz++) {
        for (let ix = ix0; ix < ix1; ix++) {
          const a = iz * N + ix;
          const b = a + 1;
          const cc = a + N;
          const d = cc + 1;
          if (((ix + iz) & 1) === 0) {
            tri(a, cc, d);
            tri(a, d, b);
          } else {
            tri(a, cc, b);
            tri(b, cc, d);
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(colA, 3));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, VC_MAT);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.matrixAutoUpdate = false;
      mesh.name = 'terrain-tile';
      markChunk(mesh);
      group.add(mesh);
    }
  }
  group.userData.tris = tris;

  const heightAt = (x: number, z: number) => {
    const fx = THREE.MathUtils.clamp((x - x0) / step, 0, seg - 1e-4);
    const fz = THREE.MathUtils.clamp((z - z0) / step, 0, seg - 1e-4);
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const a = H[iz * N + ix];
    const b = H[iz * N + ix + 1];
    const cc = H[(iz + 1) * N + ix];
    const d = H[(iz + 1) * N + ix + 1];
    if (((ix + iz) & 1) === 0) {
      return tz >= tx ? a + (d - cc) * tx + (cc - a) * tz : a + (b - a) * tx + (d - b) * tz;
    }
    return tx + tz <= 1 ? a + (b - a) * tx + (cc - a) * tz : d + (cc - d) * (1 - tx) + (b - d) * (1 - tz);
  };

  return { mesh: group, heightAt, tris };
}

/** Scatter points away from the road. */
export function scatter(
  track: Track,
  count: number,
  area: { size: number; center?: THREE.Vector2 },
  minRoadDist: number,
  rnd: () => number,
  accept?: (x: number, z: number, near: NearestInfo | null) => boolean,
  maxTries = 8,
) {
  const out: THREE.Vector2[] = [];
  const cx = area.center?.x ?? 0;
  const cz = area.center?.y ?? 0;
  for (let k = 0; k < count * maxTries && out.length < count; k++) {
    const x = cx + (rnd() - 0.5) * area.size;
    const z = cz + (rnd() - 0.5) * area.size;
    const nr = track.nearest(x, z, Math.ceil(minRoadDist / 24) + 1);
    if (nr && nr.dist < minRoadDist) continue;
    if (accept && !accept(x, z, nr)) continue;
    out.push(new THREE.Vector2(x, z));
  }
  return out;
}

/** Natural-looking groves: cluster centres from `scatter`, then trees around each. */
export function groves(
  track: Track,
  clusters: number,
  per: number,
  area: { size: number; center?: THREE.Vector2 },
  minRoadDist: number,
  rnd: () => number,
  accept?: (x: number, z: number, near: NearestInfo | null) => boolean,
  spread = 16,
) {
  const centres = scatter(track, clusters, area, minRoadDist + spread * 0.4, rnd, accept);
  const out: THREE.Vector2[] = [];
  const rc = Math.ceil(minRoadDist / 24) + 1;
  for (const c of centres) {
    const n = Math.max(1, Math.round(per * (0.5 + rnd())));
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const r = spread * Math.sqrt(rnd());
      const x = c.x + Math.cos(a) * r;
      const z = c.y + Math.sin(a) * r;
      const nr = track.nearest(x, z, rc);
      if (nr && nr.dist < minRoadDist) continue;
      out.push(new THREE.Vector2(x, z));
    }
  }
  return out;
}
