// Shared low-poly props used by several maps: forests, guardrails and street
// lamps. Static things are stamped into `ChunkBatch`es (see
// lowpoly/batch.ts) so they cost one draw call per chunk.
import * as THREE from 'three';
import type { Track } from './Track';
import { ChunkBatch, M, part, tpl } from './lowpoly/batch';
import { addTrees, cyl, lampHeadTpl, lampPoleTpl, type TreeKind } from './lowpoly/kit';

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
