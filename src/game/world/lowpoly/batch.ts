// Fast static batching for the riding worlds.
//
// `Tpl` is a pre-painted, non-indexed template (position / normal / colour).
// `ChunkBatch` stamps templates with a matrix (and an optional tint) straight
// into growable typed arrays, one bucket per spatial chunk, then builds ONE
// mesh per chunk with a shared material. This is much faster than cloning and
// flattening geometry per object, so thousands of trees, houses and posts
// cost a single draw call per chunk.
import * as THREE from 'three';
import { painted, markChunk, VC_MAT, col, type PaletteKey } from '../../style/lowpoly';

export interface Tpl {
  pos: Float32Array;
  nor: Float32Array;
  col: Float32Array;
  count: number; // vertices
}

/** Paint a geometry part with a colour (optionally transformed). */
export function part(geom: THREE.BufferGeometry, color: THREE.ColorRepresentation | PaletteKey, m?: THREE.Matrix4) {
  return painted(geom, color, m);
}

/** Merge painted parts into a template. */
export function tpl(parts: THREE.BufferGeometry[]): Tpl {
  let n = 0;
  for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const c = new Float32Array(n * 3);
  let o = 0;
  for (const p of parts) {
    const k = p.attributes.position.count * 3;
    pos.set((p.attributes.position as THREE.BufferAttribute).array as Float32Array, o);
    nor.set((p.attributes.normal as THREE.BufferAttribute).array as Float32Array, o);
    c.set((p.attributes.color as THREE.BufferAttribute).array as Float32Array, o);
    o += k;
    p.dispose();
  }
  return { pos, nor, col: c, count: n };
}

/** Template → standalone BufferGeometry (for InstancedMesh templates). */
export function tplGeometry(t: Tpl) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(t.pos.slice(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(t.nor.slice(), 3));
  g.setAttribute('color', new THREE.BufferAttribute(t.col.slice(), 3));
  g.computeBoundingSphere();
  return g;
}

class Grow {
  a: Float32Array;
  n = 0;
  constructor(cap = 3 * 4096) {
    this.a = new Float32Array(cap);
  }
  reserve(k: number) {
    if (this.n + k <= this.a.length) return;
    let cap = this.a.length * 2;
    while (cap < this.n + k) cap *= 2;
    const b = new Float32Array(cap);
    b.set(this.a.subarray(0, this.n));
    this.a = b;
  }
}

interface Bucket {
  pos: Grow;
  nor: Grow;
  col: Grow;
}

const _nm = new THREE.Matrix3();
const _c = new THREE.Color();

export class ChunkBatch {
  private cells = new Map<string, Bucket>();
  tris = 0;
  constructor(
    public chunk = 400,
    public material: THREE.Material = VC_MAT,
    public opts: { castShadow?: boolean; receiveShadow?: boolean; name?: string } = {},
  ) {}

  private bucket(x: number, z: number) {
    const k = `${Math.floor(x / this.chunk)},${Math.floor(z / this.chunk)}`;
    let b = this.cells.get(k);
    if (!b) {
      b = { pos: new Grow(), nor: new Grow(), col: new Grow() };
      this.cells.set(k, b);
    }
    return b;
  }

  /** Stamp a template with a transform. `tint` multiplies its colours. */
  add(t: Tpl, m: THREE.Matrix4, tint?: THREE.ColorRepresentation | PaletteKey | number) {
    const e = m.elements;
    const b = this.bucket(e[12], e[14]);
    const k = t.count * 3;
    b.pos.reserve(k);
    b.nor.reserve(k);
    b.col.reserve(k);
    _nm.getNormalMatrix(m);
    const ne = _nm.elements;
    let tr = 1;
    let tg = 1;
    let tb = 1;
    if (typeof tint === 'number') tr = tg = tb = tint;
    else if (tint !== undefined) {
      _c.copy(col(tint));
      tr = _c.r;
      tg = _c.g;
      tb = _c.b;
    }
    const P = b.pos.a;
    const N = b.nor.a;
    const C = b.col.a;
    let o = b.pos.n;
    for (let i = 0; i < k; i += 3) {
      const x = t.pos[i];
      const y = t.pos[i + 1];
      const z = t.pos[i + 2];
      P[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
      P[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      P[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const nx = t.nor[i];
      const ny = t.nor[i + 1];
      const nz = t.nor[i + 2];
      let ax = ne[0] * nx + ne[3] * ny + ne[6] * nz;
      let ay = ne[1] * nx + ne[4] * ny + ne[7] * nz;
      let az = ne[2] * nx + ne[5] * ny + ne[8] * nz;
      const l = Math.hypot(ax, ay, az) || 1;
      ax /= l;
      ay /= l;
      az /= l;
      N[o] = ax;
      N[o + 1] = ay;
      N[o + 2] = az;
      C[o] = t.col[i] * tr;
      C[o + 1] = t.col[i + 1] * tg;
      C[o + 2] = t.col[i + 2] * tb;
      o += 3;
    }
    b.pos.n = b.nor.n = b.col.n = o;
    this.tris += t.count / 3;
    return this;
  }

  /** Add a one-off geometry painted in one colour (already in world space). */
  addGeom(geom: THREE.BufferGeometry, color: THREE.ColorRepresentation | PaletteKey, m?: THREE.Matrix4) {
    const t = tpl([part(geom, color, m)]);
    // bucket by the geometry's centre
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < t.pos.length; i += 3) {
      cx += t.pos[i];
      cz += t.pos[i + 2];
    }
    cx /= Math.max(1, t.count);
    cz /= Math.max(1, t.count);
    const mm = new THREE.Matrix4().makeTranslation(cx, 0, cz);
    for (let i = 0; i < t.pos.length; i += 3) {
      t.pos[i] -= cx;
      t.pos[i + 2] -= cz;
    }
    return this.add(t, mm);
  }

  get empty() {
    return this.cells.size === 0;
  }

  build() {
    const group = new THREE.Group();
    group.name = this.opts.name ?? 'batch';
    for (const b of this.cells.values()) {
      if (!b.pos.n) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(b.pos.a.slice(0, b.pos.n), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(b.nor.a.slice(0, b.nor.n), 3));
      g.setAttribute('color', new THREE.BufferAttribute(b.col.a.slice(0, b.col.n), 3));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, this.material);
      mesh.castShadow = this.opts.castShadow ?? true;
      mesh.receiveShadow = this.opts.receiveShadow ?? true;
      mesh.matrixAutoUpdate = false;
      markChunk(mesh);
      group.add(mesh);
    }
    this.cells.clear();
    return group;
  }
}

// ── Small matrix helpers ─────────────────────────────────────────────────────
const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
/** Matrix from position, yaw and (non-uniform) scale, plus optional pitch/roll. */
export function M(x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz));
}

/** Group-local matrix composed with a parent placement. */
export function under(parent: THREE.Matrix4, local: THREE.Matrix4) {
  return parent.clone().multiply(local);
}
