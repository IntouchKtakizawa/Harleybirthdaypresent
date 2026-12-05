// Low-poly design system shared by bikes, garage and worlds.
//
// Rules (keep the game fast on a MacBook Air):
// - Static scenery: bake colour into vertex colours and merge with `Batcher`
//   so a whole chunk is ONE draw call using the shared `VC_MAT`.
// - Repeated objects (trees, posts, lanterns): `instancedColored`, chunked.
// - Flat shading everywhere (faceted look). Lambert for scenery; Standard only
//   for things that must shine (chrome, paint) and only on bikes.
// - No transparency unless essential; no extra lights in worlds (sun +
//   hemisphere only). Glowing things use `GLOW_MAT` (unlit vertex colours).
// - Mark big groups with `markChunk()` so the game can distance-cull them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ── Palette ──────────────────────────────────────────────────────────────────
// Soft pastels that read well under warm sunlight with Neutral tone mapping.
export const PALETTE = {
  // ground
  grass: '#9cc77a',
  grassDark: '#7fb069',
  meadow: '#b5d98a',
  forest: '#6fa36a',
  moss: '#88b27a',
  sand: '#f2deb0',
  sandWet: '#e3c896',
  dirt: '#c9a27e',
  rock: '#b8b2a7',
  rockDark: '#8f8a82',
  snow: '#f4f1ec',
  // water
  sea: '#5cc8c8',
  seaDeep: '#3a9fb5',
  foam: '#e8fbf8',
  // road
  asphalt: '#6b6b74',
  asphaltDark: '#55555e',
  lineWhite: '#f6f3ea',
  lineYellow: '#f2c14e',
  curb: '#e7e1d6',
  // trees
  leafGreen: '#7fbf6a',
  leafDeep: '#5e9e5c',
  pine: '#4f8f6b',
  sakura: '#f7b8c9',
  sakuraDeep: '#ee98b0',
  maple: '#f08a5d',
  mapleDeep: '#e0644b',
  trunk: '#8a6249',
  palmLeaf: '#6cc07a',
  // buildings
  plaster: '#f6efe3',
  woodLight: '#d7a676',
  wood: '#a8724f',
  woodDark: '#6e4a36',
  roofGrey: '#6f7a8a',
  roofBlue: '#5b7fa6',
  roofRed: '#d9634f',
  roofTeal: '#5aa6a0',
  vermilion: '#e2553e',
  lacquer: '#3a2f2c',
  stone: '#c9c3b8',
  // city
  cityA: '#8fa7c9',
  cityB: '#c7b8e0',
  cityC: '#f0c9a8',
  cityD: '#a9d3cf',
  cityE: '#e8a7b8',
  windowWarm: '#ffd98a',
  windowCool: '#9fe3ff',
  neonPink: '#ff5fa2',
  neonCyan: '#45e3ff',
  neonYellow: '#ffe066',
  neonGreen: '#7dff8a',
  neonPurple: '#c58bff',
  // accents
  amber: '#f2a541',
  gold: '#e8b84a',
  cream: '#fff6e3',
  white: '#ffffff',
  black: '#2b2a2e',
  red: '#e05a4f',
  blue: '#5b8fd9',
  balloonPink: '#ff8fb1',
  balloonBlue: '#7ec8ff',
  balloonYellow: '#ffd866',
  balloonMint: '#8ee6c4',
} as const;

export type PaletteKey = keyof typeof PALETTE;

export function col(c: THREE.ColorRepresentation | PaletteKey) {
  return new THREE.Color(typeof c === 'string' && c in PALETTE ? PALETTE[c as PaletteKey] : (c as THREE.ColorRepresentation));
}

// ── Shared materials ─────────────────────────────────────────────────────────
/** Shared vertex-colour, flat-shaded Lambert material for all static scenery. */
export const VC_MAT = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
/** Same, double-sided (thin things like flags, leaves cards, banners). */
export const VC_MAT_DS = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
/** Unlit vertex colours for things that glow (windows at night, neon, lanterns).
 *  Scale brightness with `GLOW_MAT.color.setScalar(k)` (the game does this
 *  through `nightGlow`). Not tone mapped so bloom can catch it on High. */
export const GLOW_MAT = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

const lambertCache = new Map<string, THREE.MeshLambertMaterial>();
/** Cached flat-shaded Lambert material for a single colour. */
export function lambert(c: THREE.ColorRepresentation | PaletteKey, opts: { emissive?: string; emissiveIntensity?: number; side?: THREE.Side } = {}) {
  const key = `${col(c).getHexString()}|${opts.emissive ?? ''}|${opts.emissiveIntensity ?? 0}|${opts.side ?? 0}`;
  let m = lambertCache.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({
      color: col(c),
      flatShading: true,
      emissive: opts.emissive ? col(opts.emissive) : new THREE.Color(0),
      emissiveIntensity: opts.emissiveIntensity ?? 0,
      side: opts.side ?? THREE.FrontSide,
    });
    lambertCache.set(key, m);
  }
  return m;
}

// ── Geometry helpers ─────────────────────────────────────────────────────────
/** Strip to position/normal/uv, non-indexed, flat normals. */
export function flatten(g: THREE.BufferGeometry) {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
  if (!n.attributes.uv) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2));
  n.computeVertexNormals();
  return n;
}

/** Deterministic per-vertex jitter for an organic low-poly look. */
export function jitter(g: THREE.BufferGeometry, amount: number, seed = 1) {
  const p = g.attributes.position as THREE.BufferAttribute;
  // jitter shared positions consistently so faces stay closed
  const key = (x: number, y: number, z: number) => `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
  const offs = new Map<string, [number, number, number]>();
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296 - 0.5) * 2 * amount;
  for (let i = 0; i < p.count; i++) {
    const k = key(p.getX(i), p.getY(i), p.getZ(i));
    if (!offs.has(k)) offs.set(k, [rnd(), rnd(), rnd()]);
    const o = offs.get(k)!;
    p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/** Low-detail rounded blob (icosahedron detail 0/1). */
export function blob(r: number, detail = 0, seed = 1, rough = 0.12) {
  return jitter(new THREE.IcosahedronGeometry(r, detail), r * rough, seed);
}

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
export function mtx(x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(sx, sy, sz));
}

function paint(g: THREE.BufferGeometry, c: THREE.Color) {
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

// ── Batcher: merge coloured static geometry into few draw calls ─────────────
/**
 * Collect geometry with a colour and a transform, then build merged meshes,
 * one per spatial chunk. Every result uses a shared vertex-colour material,
 * so a chunk costs a single draw call.
 */
export class Batcher {
  private items: { g: THREE.BufferGeometry; cx: number; cz: number }[] = [];
  constructor(public chunk = 260) {}

  add(geom: THREE.BufferGeometry, color: THREE.ColorRepresentation | PaletteKey, m?: THREE.Matrix4, shade = 1) {
    const g = flatten(geom.clone());
    if (m) g.applyMatrix4(m);
    g.computeVertexNormals();
    const c = col(color).multiplyScalar(shade);
    paint(g, c);
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    this.items.push({ g, cx: (bb.min.x + bb.max.x) / 2, cz: (bb.min.z + bb.max.z) / 2 });
    geom.dispose();
    return this;
  }

  get size() {
    return this.items.length;
  }

  /** Build merged meshes. `glow` uses the unlit GLOW_MAT instead. */
  build(opts: { castShadow?: boolean; receiveShadow?: boolean; material?: THREE.Material; name?: string } = {}) {
    const group = new THREE.Group();
    group.name = opts.name ?? 'batch';
    const cells = new Map<string, THREE.BufferGeometry[]>();
    for (const it of this.items) {
      const k = `${Math.floor(it.cx / this.chunk)},${Math.floor(it.cz / this.chunk)}`;
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k)!.push(it.g);
    }
    for (const list of cells.values()) {
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, opts.material ?? VC_MAT);
      mesh.castShadow = opts.castShadow ?? true;
      mesh.receiveShadow = opts.receiveShadow ?? true;
      markChunk(mesh);
      group.add(mesh);
    }
    this.items = [];
    return group;
  }
}

// ── Instancing with per-instance colour, chunked ────────────────────────────
export interface ColoredPlacement {
  x: number;
  y: number;
  z: number;
  ry?: number;
  s?: number;
  sy?: number;
  color?: THREE.ColorRepresentation | PaletteKey;
}

/**
 * InstancedMesh per spatial chunk with per-instance colours (one material).
 * The geometry should already be flattened (`flatten`) and may carry vertex
 * colours from `paint` to tint parts (instance colour multiplies them).
 */
export function instancedColored(geom: THREE.BufferGeometry, list: ColoredPlacement[], opts: { chunk?: number; castShadow?: boolean; material?: THREE.Material } = {}) {
  const group = new THREE.Group();
  const chunk = opts.chunk ?? 260;
  const cells = new Map<string, ColoredPlacement[]>();
  for (const p of list) {
    const k = `${Math.floor(p.x / chunk)},${Math.floor(p.z / chunk)}`;
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k)!.push(p);
  }
  const hasVC = !!geom.attributes.color;
  const mat = opts.material ?? (hasVC ? VC_MAT : new THREE.MeshLambertMaterial({ flatShading: true }));
  const m4 = new THREE.Matrix4();
  const c = new THREE.Color();
  for (const pts of cells.values()) {
    const mesh = new THREE.InstancedMesh(geom, mat, pts.length);
    pts.forEach((p, i) => {
      _e.set(0, p.ry ?? 0, 0);
      _q.setFromEuler(_e);
      m4.compose(new THREE.Vector3(p.x, p.y, p.z), _q, new THREE.Vector3(p.s ?? 1, p.sy ?? p.s ?? 1, p.s ?? 1));
      mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, p.color !== undefined ? c.copy(col(p.color)) : c.setRGB(1, 1, 1));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = opts.castShadow ?? true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    markChunk(mesh);
    group.add(mesh);
  }
  return group;
}

/** Bake a flat colour into a geometry (for multi-part instanced templates). */
export function painted(geom: THREE.BufferGeometry, color: THREE.ColorRepresentation | PaletteKey, m?: THREE.Matrix4) {
  const g = flatten(geom.clone());
  if (m) g.applyMatrix4(m);
  g.computeVertexNormals();
  geom.dispose();
  return paint(g, col(color));
}

/** Merge already-painted geometries into one template. */
export function mergePainted(list: THREE.BufferGeometry[]) {
  const g = mergeGeometries(list, false)!;
  list.forEach((x) => x.dispose());
  return g;
}

/**
 * Tag an object for distance culling. The game hides it when the camera is
 * farther than the current draw distance plus the object's radius.
 */
export function markChunk(obj: THREE.Object3D, radius?: number) {
  const mesh = obj as THREE.Mesh;
  let center = new THREE.Vector3();
  let r = radius ?? 0;
  if (mesh.geometry) {
    mesh.geometry.computeBoundingSphere();
    const bs = mesh.geometry.boundingSphere!;
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
      (mesh as THREE.InstancedMesh).computeBoundingSphere();
      const ibs = (mesh as THREE.InstancedMesh).boundingSphere!;
      center = ibs.center.clone();
      r = radius ?? ibs.radius;
    } else {
      center = bs.center.clone();
      r = radius ?? bs.radius;
    }
  } else {
    const box = new THREE.Box3().setFromObject(obj);
    box.getCenter(center);
    r = radius ?? box.getSize(new THREE.Vector3()).length() / 2;
  }
  obj.userData.cull = { center, radius: r };
  return obj;
}

/** Simple vertical gradient + facets for low-poly mountains far away. */
export function mountain(r: number, h: number, seed = 1, segments = 7) {
  const g = new THREE.ConeGeometry(r, h, segments, 3);
  g.translate(0, h / 2, 0);
  return jitter(g, r * 0.08, seed);
}
