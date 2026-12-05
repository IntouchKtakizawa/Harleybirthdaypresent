// Noise + terrain mesh generation that blends smoothly into the road.
import * as THREE from 'three';
import type { Track, NearestInfo } from './Track';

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

export interface TerrainOptions {
  size: number;
  segments: number;
  center?: THREE.Vector2;
  /** Natural height away from the road. */
  natural: (x: number, z: number, near: NearestInfo | null) => number;
  /** Vertex colour from height/slope/position. */
  color: (x: number, z: number, h: number, slope: number, near: NearestInfo | null, out: THREE.Color) => void;
  flatInner: number; // metres from centre line fully flattened
  blend: number; // metres over which terrain returns to natural
  roadDrop?: number; // how far below the road the flattened terrain sits
  map?: THREE.Texture;
  repeat?: number;
}

export function buildTerrain(track: Track, o: TerrainOptions) {
  const seg = o.segments;
  const g = new THREE.PlaneGeometry(o.size, o.size, seg, seg);
  g.rotateX(-Math.PI / 2);
  const cx = o.center?.x ?? 0;
  const cz = o.center?.y ?? 0;
  g.translate(cx, 0, cz);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const n = pos.count;
  const near: (NearestInfo | null)[] = new Array(n);
  const radius = Math.ceil((o.flatInner + o.blend) / 24) + 1;
  const drop = o.roadDrop ?? 0.35;
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const nr = track.nearest(x, z, radius);
    near[i] = nr;
    const nat = o.natural(x, z, nr);
    let h = nat;
    if (nr) {
      const t = THREE.MathUtils.smoothstep(nr.dist, o.flatInner, o.flatInner + o.blend);
      h = THREE.MathUtils.lerp(nr.y - drop, nat, t);
      // never poke through the road surface near it
      if (nr.dist < o.flatInner + o.blend * 0.5) h = Math.min(h, nr.y - drop * 0.6 + (nr.dist - o.flatInner) * 0.6);
    }
    pos.setY(i, h);
  }
  g.computeVertexNormals();
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(n * 3);
  const col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const slope = 1 - nor.getY(i);
    o.color(pos.getX(i), pos.getZ(i), pos.getY(i), slope, near[i], col);
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const rep = o.repeat ?? o.size / 12;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rep, uv.getY(i) * rep);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: o.map ?? null, roughness: 0.95, metalness: 0 });
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return { mesh, heightAt: makeSampler(g, o.size, seg, cx, cz) };
}

/** Bilinear height lookup on the generated grid. */
function makeSampler(g: THREE.BufferGeometry, size: number, seg: number, cx: number, cz: number) {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const step = size / seg;
  const x0 = cx - size / 2;
  const z0 = cz - size / 2;
  return (x: number, z: number) => {
    const fx = THREE.MathUtils.clamp((x - x0) / step, 0, seg - 0.001);
    const fz = THREE.MathUtils.clamp((z - z0) / step, 0, seg - 0.001);
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const idx = (r: number, c: number) => r * (seg + 1) + c;
    const h00 = pos.getY(idx(iz, ix));
    const h10 = pos.getY(idx(iz, ix + 1));
    const h01 = pos.getY(idx(iz + 1, ix));
    const h11 = pos.getY(idx(iz + 1, ix + 1));
    return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
  };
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
