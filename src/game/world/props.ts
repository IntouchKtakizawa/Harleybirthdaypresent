// Shared low-poly props used by several worlds and by the game itself:
// forests, guardrails, street lamps, the wrapped-present collectible and the
// checkpoint arch. Static things are stamped into `ChunkBatch`es (see
// lowpoly/batch.ts) so they cost one draw call per chunk.
import * as THREE from 'three';
import type { Track } from './Track';
import { signTexture } from './textures';
import { VC_MAT } from '../style/lowpoly';
import { ChunkBatch, M, part, tpl, tplGeometry, type Tpl } from './lowpoly/batch';
import { addTrees, box, cyl, ico, lampHeadTpl, lampPoleTpl, presentTpl, type TreeKind } from './lowpoly/kit';

export type { TreeKind };

/** Forest from scattered points as one merged batch (kept for the garage). */
export function forest(kind: TreeKind, pts: { x: number; y: number; z: number }[], rnd: () => number) {
  const b = new ChunkBatch(400);
  addTrees(b, kind, pts, rnd);
  return b.build();
}

/** Split [from,to] into ranges not covered by `skip`. */
export function ranges(from: number, to: number, skip?: (frac: number) => boolean, step = 0.002) {
  const out: [number, number][] = [];
  if (!skip) return [[from, to]] as [number, number][];
  let start: number | null = null;
  for (let f = from; f <= to + 1e-6; f += step) {
    const s = skip(f);
    if (!s && start === null) start = f;
    if ((s || f + step > to) && start !== null) {
      if (Math.min(to, f) - start > step) out.push([start, Math.min(to, f)]);
      start = null;
    }
  }
  return out;
}

/** Like `Track.sweep` but taking every `stride`-th sample (cheaper long sweeps). */
export function sweepStride(track: Track, profile: THREE.Vector2[], from: number, to: number, stride = 1, closed = false) {
  const n = track.count;
  const i0 = Math.floor(from * n);
  const i1 = Math.ceil(to * n);
  const idxs: number[] = [];
  for (let i = i0; i < i1; i += stride) idxs.push(i);
  idxs.push(i1);
  const m = profile.length;
  const pos: number[] = [];
  const idx: number[] = [];
  idxs.forEach((ii, k) => {
    const smp = track.samples[track.wrap(ii)];
    for (let j = 0; j < m; j++) {
      const pr = profile[j];
      pos.push(smp.p.x + smp.r.x * pr.x, smp.p.y + pr.y, smp.p.z + smp.r.z * pr.x);
    }
    if (k < idxs.length - 1) {
      for (let j = 0; j < m - 1 + (closed ? 1 : 0); j++) {
        const a = k * m + j;
        const b = k * m + ((j + 1) % m);
        const c = (k + 1) * m + j;
        const d = (k + 1) * m + ((j + 1) % m);
        idx.push(a, c, b, b, c, d);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Sweep a profile in pieces (≈ `pieceM` metres) so each piece lands in its own chunk. */
export function sweepPieces(b: ChunkBatch, track: Track, profile: THREE.Vector2[], from: number, to: number, color: THREE.ColorRepresentation, closed = false, pieceM = 120, stride = 2) {
  const pieceF = pieceM / track.length;
  for (let a = from; a < to - 1e-6; a += pieceF) {
    const z = Math.min(to, a + pieceF);
    b.addGeom(sweepStride(track, profile, a, z, stride, closed), color);
  }
}

/** Cream guardrails both sides of the road with chunky posts. */
export function guardrails(b: ChunkBatch, track: Track, lateral: number, skip?: (frac: number) => boolean, color = '#f3efe6', postColor = '#9aa0a8', every = 7) {
  const rs = ranges(0, 1, skip);
  for (const [a, z] of rs) {
    for (const side of [-1, 1]) {
      // sweep normals are t × (profile step): order the profile so faces look at the road
      const prof = [new THREE.Vector2(side * lateral, 0.56), new THREE.Vector2(side * lateral, 0.86), new THREE.Vector2(side * (lateral + 0.14), 0.9)];
      if (side > 0) prof.reverse();
      sweepPieces(b, track, prof, a, z, color, false, 120, 3);
    }
  }
  const post = tpl([part(cyl(0.08, 0.08, 0.9, 4), postColor, M(0, 0.45, 0, Math.PI / 4))]);
  for (const side of [-1, 1]) {
    for (const pl of track.placements(every, side * (lateral + 0.14))) {
      const frac = pl.i / track.count;
      if (skip && skip(frac)) continue;
      b.add(post, M(pl.p.x, pl.p.y, pl.p.z, pl.heading));
    }
  }
}

/** Street lamps: poles into `lit`, glowing heads into `glow`. Returns head positions. */
export function streetLamps(lit: ChunkBatch, glow: ChunkBatch, track: Track, every: number, lateral: number, bothSides = true, from = 0, to = 1, height = 7.5, skip?: (frac: number) => boolean, poleColor = '#5d6470') {
  const heads: THREE.Vector3[] = [];
  const pole = lampPoleTpl(height, poleColor);
  const head = lampHeadTpl(height);
  for (const side of bothSides ? [-1, 1] : [1]) {
    for (const pl of track.placements(every, side * lateral)) {
      const frac = pl.i / track.count;
      if (frac < from || frac > to || (skip && skip(frac))) continue;
      const smp = track.samples[pl.i];
      // local -X (the arm) must point back over the road: -side * right
      const ry = Math.atan2(-side * smp.r.z, side * smp.r.x);
      const m = M(pl.p.x, pl.p.y, pl.p.z, ry);
      lit.add(pole, m);
      glow.add(head, m);
      heads.push(new THREE.Vector3(pl.p.x - smp.r.x * side * 1.75, pl.p.y + height - 0.3, pl.p.z - smp.r.z * side * 1.75));
    }
  }
  return heads;
}

// ── Collectible: a cute wrapped present with a "49" tag ─────────────────────
const PRESENT_STYLES: [string, string][] = [
  ['#ff8fb1', '#ffd866'],
  ['#7ec8ff', '#ff5fa2'],
  ['#8ee6c4', '#e2553e'],
  ['#ffd866', '#5b8fd9'],
  ['#c58bff', '#fff6e3'],
  ['#f08a5d', '#8ee6c4'],
  ['#e05a4f', '#f6efe3'],
];
const presentGeo = new Map<number, THREE.BufferGeometry>();
const PRESENT_MAT = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.14 });
let tagMat: THREE.MeshLambertMaterial | null = null;
let presentN = 0;

export function token49() {
  const k = presentN++ % PRESENT_STYLES.length;
  let geo = presentGeo.get(k);
  if (!geo) {
    const [paper, ribbon] = PRESENT_STYLES[k];
    const t: Tpl = presentTpl(paper, ribbon, 1.1, 0.95, 1.1);
    geo = tplGeometry(t);
    // ~1.5 m tall overall, centred at the origin
    geo.scale(1.2, 1.2, 1.2);
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    geo.translate(0, -(bb.min.y + bb.max.y) / 2, 0);
    geo.computeBoundingSphere();
    presentGeo.set(k, geo);
  }
  const g = new THREE.Group();
  g.name = 'present';
  const body = new THREE.Mesh(geo, PRESENT_MAT);
  body.castShadow = true;
  g.add(body);
  if (!tagMat) tagMat = new THREE.MeshLambertMaterial({ map: signTexture('49', '#e2553e', '#fff6e3', false, '"Barlow Condensed", "Arial Black", sans-serif'), emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.2, side: THREE.DoubleSide });
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.16), tagMat);
  tag.position.set(0, -0.05, 0.69);
  tag.rotation.z = -0.12;
  g.add(tag);
  return g;
}

/** Cheerful checkpoint arch over the road with a readable banner. */
export function checkpointArch(track: Track, frac: number, label: string, color = '#e8a33d') {
  const f = track.frameAt(frac);
  const g = new THREE.Group();
  const w = track.halfWidth * 2 + 3;
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    parts.push(part(cyl(0.22, 0.26, 5.6, 8), '#fff6e3', M((s * w) / 2, 2.8, 0)));
    for (let k = 0; k < 4; k++) parts.push(part(cyl(0.24, 0.24, 0.3, 8), color, M((s * w) / 2, 0.8 + k * 1.3, 0)));
    parts.push(part(ico(0.38, 0), color, M((s * w) / 2, 5.75, 0)));
  }
  parts.push(part(box(w + 0.4, 1.25, 0.24), color, M(0, 5.25, 0)));
  // little pennants under the board
  const n = Math.round(w / 0.9);
  const pc = ['#ff8fb1', '#7ec8ff', '#ffd866', '#8ee6c4'];
  for (let i = 0; i < n; i++) parts.push(part(cyl(0.28, 0.28, 0.04, 3), pc[i % pc.length], M(-w / 2 + (i + 0.5) * (w / n), 4.38, 0, 0, 1, 1, 1, Math.PI / 2, Math.PI / 6)));
  const mesh = new THREE.Mesh(tplGeometry(tpl(parts)), VC_MAT);
  mesh.castShadow = true;
  g.add(mesh);
  const tex = signTexture(label, '#2b2a2e', '#fff6e3');
  const boardMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.4, 1.0), boardMat);
  board.position.set(0, 5.25, 0.13);
  g.add(board);
  const back = board.clone();
  back.position.z = -0.13;
  back.rotation.y = Math.PI;
  g.add(back);
  g.position.copy(f.p);
  g.rotation.y = Math.atan2(f.t.x, f.t.z);
  return g;
}
