// Waterside helpers shared by the Coastal Town and Lakeside Village maps:
// angle maths for star-shaped loops, per-sample "water within reach" flags
// (which drive both the physics barrier and the drawn rails, so they can never
// disagree), one-sided rails / sea walls, boats, piers, parasols, a white arch
// bridge and a timber bridge. Nothing here is specific to one map.
import * as THREE from 'three';
import type { Track } from '../../Track';
import { sweepPieces } from '../../props';
import { ChunkBatch, M, part, tpl, type Tpl } from '../../lowpoly/batch';
import { box, cone, cyl, ico } from '../../lowpoly/kit';
import type { MapKit } from '../places';
import type { Collider } from '../types';

export const sstep = (x: number, a: number, b: number) => THREE.MathUtils.smoothstep(x, a, b);
export const lerp = THREE.MathUtils.lerp;
/** Absolute angular distance in [0, π]. */
export function angDist(a: number, b: number) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}
export const gauss = (d: number, w: number) => Math.exp(-(d / w) * (d / w));

/** Track fraction closest to the polar direction `th` (loop star-shaped around the origin). */
export function fracAtAngle(track: Track, th: number) {
  let best = 0;
  let bd = Infinity;
  const n = track.count;
  for (let i = 0; i < n; i++) {
    const p = track.samples[i].p;
    const d = angDist(Math.atan2(p.z, p.x), th);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best / n;
}

/** Lateral sign (+1 right of travel / −1 left) that points towards the loop centre at sample i. */
export function innerSign(track: Track, i: number): -1 | 1 {
  const s = track.samples[i];
  return s.r.x * s.p.x + s.r.z * s.p.z < 0 ? 1 : -1;
}

/**
 * Per-sample, per-side flags: is there water anywhere between `from` and `to`
 * metres from the centre line? Dilated by `grow` samples along the road so a
 * barrier runs past both ends of every water edge.
 */
export function waterReach(track: Track, isWater: (x: number, z: number) => boolean, from: number, to: number, grow = 4) {
  const n = track.count;
  const raw = { [-1]: new Uint8Array(n), [1]: new Uint8Array(n) } as Record<-1 | 1, Uint8Array>;
  for (let i = 0; i < n; i++) {
    const s = track.samples[i];
    for (const side of [-1, 1] as const) {
      for (let l = from; l <= to + 1e-6; l += 1.5) {
        if (isWater(s.p.x + s.r.x * side * l, s.p.z + s.r.z * side * l)) {
          raw[side][i] = 1;
          break;
        }
      }
    }
  }
  const out = { [-1]: new Uint8Array(n), [1]: new Uint8Array(n) } as Record<-1 | 1, Uint8Array>;
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < n; i++) {
      if (!raw[side][i]) continue;
      for (let k = -grow; k <= grow; k++) out[side][(i + k + n) % n] = 1;
    }
  }
  return out;
}

/** Contiguous index runs where `on(i)` (no wrap merging: a run touching both ends is drawn as two). */
export function runs(n: number, on: (i: number) => boolean) {
  const out: [number, number][] = [];
  let a = -1;
  for (let i = 0; i <= n; i++) {
    const v = i < n && on(i);
    if (v && a < 0) a = i;
    if (!v && a >= 0) {
      out.push([a, i]);
      a = -1;
    }
  }
  return out;
}

/** Guardrail on ONE side where `on(i)` (same look as props.guardrails). */
export function railSide(b: ChunkBatch, track: Track, lateral: number, side: -1 | 1, on: (i: number) => boolean, color = '#f3efe6', postColor = '#9aa0a8', every = 7) {
  const n = track.count;
  const post = tpl([part(cyl(0.08, 0.08, 0.9, 4), postColor, M(0, 0.45, 0, Math.PI / 4))]);
  const step = Math.max(1, Math.round(every / (track.length / n)));
  for (const [a, z] of runs(n, on)) {
    const prof = [new THREE.Vector2(side * lateral, 0.56), new THREE.Vector2(side * lateral, 0.86), new THREE.Vector2(side * (lateral + 0.14), 0.9)];
    if (side > 0) prof.reverse();
    sweepPieces(b, track, prof, a / n, Math.min(z, n) / n, color, false, 120, 3);
    for (let i = a; i < z; i += step) {
      const s = track.samples[i];
      const l = side * (lateral + 0.14);
      b.add(post, M(s.p.x + s.r.x * l, s.p.y, s.p.z + s.r.z * l, Math.atan2(s.t.x, s.t.z)));
    }
  }
}

/** Low concrete sea wall on ONE side where `on(i)`: a 0.8 m parapet with a cap. */
export function wallSide(b: ChunkBatch, track: Track, lateral: number, side: -1 | 1, on: (i: number) => boolean, color = '#d9d3c8', cap = '#efe9de', h = 0.8) {
  const n = track.count;
  for (const [a, z] of runs(n, on)) {
    const l0 = side * lateral;
    const l1 = side * (lateral + 0.45);
    // outward-facing closed-ish profile (road face, top, back face down to the verge)
    const prof = [new THREE.Vector2(l0, -0.3), new THREE.Vector2(l0, h), new THREE.Vector2(l1, h), new THREE.Vector2(l1, -1.5)];
    if (side > 0) prof.reverse();
    sweepPieces(b, track, prof, a / n, z / n, color, false, 120, 2);
    const cp = [new THREE.Vector2(l0 - side * 0.06, h), new THREE.Vector2(l0 - side * 0.06, h + 0.12), new THREE.Vector2(l1 + side * 0.06, h + 0.12)];
    if (side > 0) cp.reverse();
    sweepPieces(b, track, cp, a / n, z / n, cap, false, 120, 2);
  }
}

// ── Boats, parasols, small props ─────────────────────────────────────────────
/** Fishing boat (≈ 6 m), bow towards +Z. Origin at the waterline. */
export function fishingBoatTpl(hull: string, cabin = '#ffffff', trim = '#5b7fa6'): Tpl {
  return tpl([
    part(cyl(1.2, 0.75, 5.6, 6), hull, M(0, 0.15, 0, 0, 1, 1, 1, Math.PI / 2, 0)),
    part(cone(1.2, 1.4, 6), hull, M(0, 0.15, 3.45, 0, 1, 1, 1, Math.PI / 2, 0)),
    part(box(2.0, 0.12, 5.0), 'woodLight', M(0, 0.95, 0.2)),
    part(box(1.4, 1.2, 1.6), cabin, M(0, 1.6, -1.0)),
    part(box(1.5, 0.14, 1.8), trim, M(0, 2.25, -1.0)),
    part(box(1.3, 0.4, 0.05), '#9fd3e8', M(0, 1.8, -0.18)),
    part(cyl(0.05, 0.06, 3.2, 4), 'white', M(0, 2.4, 1.2)),
    part(box(1.6, 0.05, 0.05), 'white', M(0, 3.4, 1.2)),
    part(box(2.04, 0.18, 5.6), trim, M(0, 0.82, 0)),
  ]);
}
/** Small rowing boat (≈ 3.6 m), bow +Z. */
export function rowBoatTpl(hull: string, inner = 'woodLight'): Tpl {
  return tpl([
    part(cyl(0.7, 0.45, 3.2, 6), hull, M(0, 0.1, 0, 0, 1, 0.55, 1, Math.PI / 2, 0)),
    part(cone(0.7, 0.8, 6), hull, M(0, 0.1, 2.0, 0, 1, 0.55, 1, Math.PI / 2, 0)),
    part(box(1.1, 0.06, 2.8), inner, M(0, 0.42, 0.1)),
    part(box(1.15, 0.08, 0.3), 'wood', M(0, 0.55, 0.3)),
    part(box(0.08, 0.06, 2.0), 'woodDark', M(0.7, 0.62, 0.3, 0.4)),
  ]);
}
/** Beach parasol + towel. */
export function parasolTpl(a: string, b: string, towel: string): Tpl {
  const p: THREE.BufferGeometry[] = [part(cyl(0.04, 0.05, 2.4, 4), 'white', M(0, 1.2, 0, 0, 1, 1, 1, 0.08))];
  for (let k = 0; k < 8; k++) p.push(part(cone(0.9, 0.5, 3), k % 2 ? a : b, M(Math.cos((k / 8) * Math.PI * 2) * 0.55, 2.35, Math.sin((k / 8) * Math.PI * 2) * 0.55, -(k / 8) * Math.PI * 2 + Math.PI / 2, 1, 1, 1, 0, 0)));
  p.push(part(cone(1.6, 0.55, 8), a, M(0, 2.45, 0)));
  p.push(part(box(0.9, 0.03, 1.9), towel, M(0.9, 0.03, 0.2, 0.2)));
  return tpl(p);
}
/** Stack of fish crates / buoys for quays. */
export function quayClutterTpl(): Tpl {
  const p: THREE.BufferGeometry[] = [];
  const cs = ['#5b8fd9', '#e05a4f', '#f2a541', '#5aa6a0'];
  for (let k = 0; k < 5; k++) p.push(part(box(0.7, 0.32, 0.5), cs[k % 4], M((k % 3) * 0.75 - 0.75, 0.16 + Math.floor(k / 3) * 0.33, (k % 2) * 0.1)));
  p.push(part(ico(0.3, 0), '#ff7a3d', M(1.4, 0.3, 0.6)));
  p.push(part(ico(0.25, 0), '#ffd866', M(1.6, 0.25, -0.2)));
  p.push(part(cyl(0.35, 0.35, 0.5, 8), '#3d4b5f', M(-1.6, 0.25, 0.2)));
  return tpl(p);
}
/** Bollard. */
export function bollardTpl(): Tpl {
  return tpl([part(cyl(0.16, 0.2, 0.55, 6), '#3d4b5f', M(0, 0.28, 0)), part(cyl(0.24, 0.24, 0.1, 6), '#3d4b5f', M(0, 0.58, 0))]);
}

// ── Piers (walkable wooden pads over water) ──────────────────────────────────
/**
 * A wooden pier starting at (x0,z0) on the shore and running `len` m along
 * `yaw` (local +Z) at deck height y. Pushes a non-drivable box pad straight
 * into kit.pads (NOT terrainPads, so the seabed stays water). Returns a frame
 * helper for things placed on it.
 */
export function pier(kit: MapKit, x0: number, z0: number, yaw: number, len: number, width: number, y: number, o: { deck?: string; pile?: string; floor?: number; rails?: boolean; tee?: number } = {}) {
  const deck = o.deck ?? '#c79a6b';
  const pile = o.pile ?? '#6e4a36';
  const floor = o.floor ?? -4;
  const s = kit.freeSite(x0, y, z0, yaw);
  const parts: THREE.BufferGeometry[] = [];
  parts.push(part(box(width, 0.25, len), deck, M(0, -0.12, len / 2)));
  for (let z = 0.8; z < len; z += 2.6) parts.push(part(box(width + 0.04, 0.03, 0.08), '#a87e55', M(0, 0.01, z)));
  for (let z = 2; z <= len + 0.01; z += 4) for (const sx of [-1, 1]) parts.push(part(cyl(0.16, 0.18, y - floor, 5), pile, M((sx * width) / 2 - sx * 0.15, (y + floor) / 2 - y, Math.min(z, len - 0.3))));
  if (o.rails !== false) {
    for (const sx of [-1, 1]) {
      for (let z = 1; z <= len; z += 3) parts.push(part(box(0.1, 0.9, 0.1), pile, M((sx * width) / 2 - sx * 0.08, 0.45, z)));
      parts.push(part(box(0.08, 0.08, len - 1), '#a87e55', M((sx * width) / 2 - sx * 0.08, 0.9, len / 2 + 0.5)));
    }
  }
  kit.lit.add(tpl(parts), s.m);
  const c = kit.w(s, 0, len / 2);
  kit.pads.push({ id: kit.uid('pier'), x: c.x, z: c.z, y, hw: width / 2, hd: len / 2, yaw, drivable: false, surface: 'wood' });
  if (o.rails !== false) {
    for (const sx of [-1, 1]) {
      const p = kit.w(s, (sx * width) / 2 - sx * 0.08, len / 2 + 0.6);
      kit.colliders.push({ kind: 'box', x: p.x, z: p.z, hw: 0.06, hd: len / 2 - 0.6, yaw, tag: 'fence' } as Collider);
    }
    const e = kit.w(s, 0, len - 0.05);
    if (!o.tee) kit.colliders.push({ kind: 'box', x: e.x, z: e.z, hw: width / 2, hd: 0.06, yaw, tag: 'fence' } as Collider);
  }
  if (o.tee) {
    // a T-head at the end
    const tw = o.tee;
    const tp: THREE.BufferGeometry[] = [part(box(tw, 0.25, 4), deck, M(0, -0.12, len + 2))];
    for (const sx of [-1, 1]) for (const z of [0.4, 3.6]) tp.push(part(cyl(0.16, 0.18, y - floor, 5), pile, M((sx * tw) / 2 - sx * 0.2, (y + floor) / 2 - y, len + z)));
    kit.lit.add(tpl(tp), s.m);
    const tc = kit.w(s, 0, len + 2);
    kit.pads.push({ id: kit.uid('pier'), x: tc.x, z: tc.z, y, hw: tw / 2, hd: 2, yaw, drivable: false, surface: 'wood' });
  }
  return s;
}

// ── Bridges ──────────────────────────────────────────────────────────────────
/** Distance in metres along the loop between two fractions (shortest way). */
export function alongDist(track: Track, a: number, b: number) {
  let d = a - b;
  d -= Math.round(d);
  return Math.abs(d) * track.length;
}

/** White concrete arch bridge centred at `frac`, `half` metres each way. Railings ride on the deck edge. */
export function archBridge(lit: ChunkBatch, glow: ChunkBatch, track: Track, frac: number, half: number, o: { water?: number; color?: string; lamp?: string; rail?: string } = {}) {
  const hw = track.halfWidth;
  const L = track.length;
  const water = o.water ?? 0;
  const white = o.color ?? '#f6efe3';
  const b0 = frac - half / L;
  const b1 = frac + half / L;
  sweepPieces(lit, track, [new THREE.Vector2(-(hw + 1.4), -0.02), new THREE.Vector2(-(hw + 1.4), -1.6), new THREE.Vector2(hw + 1.4, -1.6), new THREE.Vector2(hw + 1.4, -0.02)], b0, b1, white, true, 300, 1);
  // kerbs + railings
  for (const s of [-1, 1] as const) {
    const kerb = [new THREE.Vector2(s * (hw + 0.6), -0.02), new THREE.Vector2(s * (hw + 0.6), 0.22), new THREE.Vector2(s * (hw + 1.4), 0.22)];
    if (s > 0) kerb.reverse();
    sweepPieces(lit, track, kerb, b0, b1, '#e4ddd2', false, 300, 1);
    const rail = [new THREE.Vector2(s * (hw + 1.25), 1.05), new THREE.Vector2(s * (hw + 1.25), 1.22), new THREE.Vector2(s * (hw + 1.05), 1.22)];
    if (s > 0) rail.reverse();
    sweepPieces(lit, track, rail, b0, b1, o.rail ?? white, false, 300, 1);
    const post = tpl([part(box(0.12, 1.0, 0.12), o.rail ?? white, M(0, 0.7, 0))]);
    for (let a = -half; a <= half; a += 2.5) {
      const fr = track.frameAt(frac + a / L);
      lit.add(post, M(fr.p.x + fr.r.x * s * (hw + 1.15), fr.p.y, fr.p.z + fr.r.z * s * (hw + 1.15), Math.atan2(fr.t.x, fr.t.z)));
    }
    const lp = tpl([part(cyl(0.08, 0.1, 4.2, 6), o.lamp ?? '#5b8fd9', M(0, 2.1, 0)), part(cyl(0.2, 0.25, 0.18, 6), o.lamp ?? '#5b8fd9', M(0, 4.25, 0))]);
    const lh = tpl([part(ico(0.3, 0), '#fff1cf', M(0, 4.5, 0))]);
    for (let a = -half + 12; a <= half - 12 + 0.01; a += (half * 2 - 24) / 4) {
      const fr = track.frameAt(frac + a / L);
      const m = M(fr.p.x + fr.r.x * s * (hw + 1.0), fr.p.y + 0.2, fr.p.z + fr.r.z * s * (hw + 1.0));
      lit.add(lp, m);
      glow.add(lh, m);
    }
  }
  // twin arches with spandrel columns
  for (const s of [-1, 1]) {
    const pts3: THREE.Vector3[] = [];
    for (let k = 0; k <= 24; k++) {
      const a = -half + (k / 24) * half * 2;
      const fr = track.frameAt(frac + a / L);
      const yTop = fr.p.y - 2.2;
      const y = water - 1 + (yTop - water + 1) * Math.cos((a / half) * (Math.PI / 2));
      pts3.push(new THREE.Vector3(fr.p.x + fr.r.x * s * (hw - 0.6), y, fr.p.z + fr.r.z * s * (hw - 0.6)));
    }
    lit.addGeom(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts3), 32, 0.9, 6), white);
    const colT = tpl([part(box(0.5, 1, 0.5), white)]);
    for (let k = 2; k <= 22; k += 2) {
      const p = pts3[k];
      const a = -half + (k / 24) * half * 2;
      const fr = track.frameAt(frac + a / L);
      const top = fr.p.y - 1.6;
      if (top - p.y < 0.4) continue;
      lit.add(colT, M(p.x, (p.y + top) / 2, p.z, Math.atan2(fr.t.x, fr.t.z), 1, top - p.y, 1));
    }
  }
  // abutments
  for (const a of [-half, half]) {
    const fr = track.frameAt(frac + a / L);
    const top = fr.p.y - 1.6;
    lit.add(tpl([part(box(hw * 2 + 3.2, 1, 4), '#d9d3c8')]), M(fr.p.x, (top + water - 6) / 2, fr.p.z, Math.atan2(fr.t.x, fr.t.z), 1, top - water + 6, 1));
  }
}

/** Timber road bridge: plank deck, trestle piles, chunky handrails. */
export function timberBridge(lit: ChunkBatch, track: Track, frac: number, half: number, o: { water?: number; floor?: number } = {}) {
  const hw = track.halfWidth;
  const L = track.length;
  const water = o.water ?? 0;
  const floor = o.floor ?? water - 4;
  const b0 = frac - half / L;
  const b1 = frac + half / L;
  sweepPieces(lit, track, [new THREE.Vector2(-(hw + 1.4), -0.03), new THREE.Vector2(-(hw + 1.4), -0.7), new THREE.Vector2(hw + 1.4, -0.7), new THREE.Vector2(hw + 1.4, -0.03)], b0, b1, '#a8724f', true, 300, 1);
  for (const s of [-1, 1] as const) {
    const kerb = [new THREE.Vector2(s * (hw + 0.5), -0.03), new THREE.Vector2(s * (hw + 0.5), 0.28), new THREE.Vector2(s * (hw + 1.4), 0.28)];
    if (s > 0) kerb.reverse();
    sweepPieces(lit, track, kerb, b0, b1, '#8a6249', false, 300, 1);
    const rail = [new THREE.Vector2(s * (hw + 1.3), 1.0), new THREE.Vector2(s * (hw + 1.3), 1.25), new THREE.Vector2(s * (hw + 1.0), 1.25)];
    if (s > 0) rail.reverse();
    sweepPieces(lit, track, rail, b0, b1, '#6e4a36', false, 300, 1);
    const post = tpl([part(box(0.22, 1.25, 0.22), '#6e4a36', M(0, 0.62, 0))]);
    const pile = tpl([part(cyl(0.22, 0.26, 1, 6), '#5a3d2c', M(0, 0.5, 0))]);
    for (let a = -half; a <= half + 0.01; a += 3) {
      const fr = track.frameAt(frac + a / L);
      const px = fr.p.x + fr.r.x * s * (hw + 1.15);
      const pz = fr.p.z + fr.r.z * s * (hw + 1.15);
      lit.add(post, M(px, fr.p.y + 0.2, pz, Math.atan2(fr.t.x, fr.t.z)));
    }
    for (let a = -half + 3; a <= half - 2.9; a += 6) {
      const fr = track.frameAt(frac + a / L);
      const h = fr.p.y - 0.7 - floor;
      for (const l of [hw * 0.35, hw + 0.9]) lit.add(pile, M(fr.p.x + fr.r.x * s * l, floor, fr.p.z + fr.r.z * s * l, 0, 1, h, 1));
    }
  }
  // cross-braces under the deck
  const brace = tpl([part(box(hw * 2 + 2.4, 0.3, 0.3), '#5a3d2c')]);
  for (let a = -half + 3; a <= half - 2.9; a += 6) {
    const fr = track.frameAt(frac + a / L);
    lit.add(brace, M(fr.p.x, Math.max(floor + 1, water + 0.6), fr.p.z, Math.atan2(fr.t.x, fr.t.z) + Math.PI / 2));
  }
}

/** Dirt path dots (stepping stones) along a polyline on the terrain. */
export function steppingPath(lit: ChunkBatch, pts: { x: number; z: number }[], H: (x: number, z: number) => number, every = 1.6, color = '#d9c9a3') {
  const stone = tpl([part(cyl(0.45, 0.5, 0.18, 6), color, M(0, 0.05, 0))]);
  let seed = 7;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k];
    const b = pts[k + 1];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    for (let t = 0; t < d; t += every) {
      const x = a.x + ((b.x - a.x) * t) / d + (rnd() - 0.5) * 0.6;
      const z = a.z + ((b.z - a.z) * t) / d + (rnd() - 0.5) * 0.6;
      lit.add(stone, M(x, H(x, z), z, rnd() * 3, 0.8 + rnd() * 0.5, 1, 0.8 + rnd() * 0.5));
    }
  }
}
