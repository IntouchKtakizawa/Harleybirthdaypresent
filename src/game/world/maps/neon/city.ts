// Shared street toolkit for the two city maps (Neon City + Rainy City):
// rounded street loops, kerbed pavements that are walkable pads, a continuous
// frontage wall (drawn + colliders) with gaps where places open onto the
// street, footprint checks for building rows, and small height-field patches
// for hills. Everything goes into the map's shared chunked batches.
import * as THREE from 'three';
import type { Track } from '../../Track';
import { ChunkBatch, M, part, tpl, type Tpl } from '../../lowpoly/batch';
import { box } from '../../lowpoly/kit';
import { sweepPieces } from '../../props';
import type { MapKit, Site } from '../places';
import type { Surface } from '../types';

export type Side = -1 | 1;
const sstep = THREE.MathUtils.smoothstep;

/** Closed loop through `corners` with circular fillets. Returns points with arc length. */
export function filletLoop(corners: [number, number][], radius: number | number[], step = 3) {
  const n = corners.length;
  const R = (i: number) => (Array.isArray(radius) ? radius[i] : radius);
  const arcs: { t1: [number, number]; t2: [number, number]; pts: [number, number][] }[] = [];
  for (let i = 0; i < n; i++) {
    const p = corners[(i - 1 + n) % n];
    const c = corners[i];
    const q = corners[(i + 1) % n];
    let d1x = c[0] - p[0];
    let d1z = c[1] - p[1];
    const l1 = Math.hypot(d1x, d1z);
    d1x /= l1;
    d1z /= l1;
    let d2x = q[0] - c[0];
    let d2z = q[1] - c[1];
    const l2 = Math.hypot(d2x, d2z);
    d2x /= l2;
    d2z /= l2;
    const th = Math.acos(THREE.MathUtils.clamp(d1x * d2x + d1z * d2z, -1, 1));
    if (th < 1e-3) {
      arcs.push({ t1: [c[0], c[1]], t2: [c[0], c[1]], pts: [[c[0], c[1]]] });
      continue;
    }
    const lt = Math.min(R(i) * Math.tan(th / 2), l1 * 0.45, l2 * 0.45);
    const rr = lt / Math.tan(th / 2);
    const t1: [number, number] = [c[0] - d1x * lt, c[1] - d1z * lt];
    const t2: [number, number] = [c[0] + d2x * lt, c[1] + d2z * lt];
    const sg = Math.sign(d1x * d2z - d1z * d2x) || 1;
    const ox = t1[0] + sg * -d1z * rr;
    const oz = t1[1] + sg * d1x * rr;
    const v1x = t1[0] - ox;
    const v1z = t1[1] - oz;
    const v2x = t2[0] - ox;
    const v2z = t2[1] - oz;
    const phi = Math.atan2(v1x * v2z - v1z * v2x, v1x * v2x + v1z * v2z);
    const k = Math.max(2, Math.ceil((Math.abs(phi) * rr) / step));
    const pts: [number, number][] = [];
    for (let j = 0; j <= k; j++) {
      const a = (phi * j) / k;
      pts.push([ox + v1x * Math.cos(a) - v1z * Math.sin(a), oz + v1x * Math.sin(a) + v1z * Math.cos(a)]);
    }
    arcs.push({ t1, t2, pts });
  }
  const out: { x: number; z: number; s: number }[] = [];
  const push = (x: number, z: number) => {
    const l = out[out.length - 1];
    if (l && Math.hypot(x - l.x, z - l.z) < 0.5) return;
    out.push({ x, z, s: l ? l.s + Math.hypot(x - l.x, z - l.z) : 0 });
  };
  for (let i = 0; i < n; i++) {
    for (const p of arcs[i].pts) push(p[0], p[1]);
    const a = arcs[i].t2;
    const b = arcs[(i + 1) % n].t1;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const k = Math.max(1, Math.round(len / step));
    for (let j = 1; j < k; j++) push(a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k);
  }
  return out;
}

/** Wrap-aware "is f inside [a, b]" on the unit loop. */
export function inRange(f: number, a: number, b: number) {
  const w = (x: number) => ((x % 1) + 1) % 1;
  const ff = w(f);
  const aa = w(a);
  const bb = w(b);
  return aa <= bb ? ff >= aa && ff <= bb : ff >= aa || ff <= bb;
}

interface Rect {
  x: number;
  z: number;
  hw: number;
  hd: number;
  yaw: number;
}
function inRect(r: Rect, x: number, z: number, grow = 0) {
  const c = Math.cos(r.yaw);
  const s = Math.sin(r.yaw);
  const dx = x - r.x;
  const dz = z - r.z;
  return Math.abs(dx * c - dz * s) <= r.hw + grow && Math.abs(dx * s + dz * c) <= r.hd + grow;
}
function rectCorners(r: Rect) {
  const c = Math.cos(r.yaw);
  const s = Math.sin(r.yaw);
  const out: [number, number][] = [[r.x, r.z]];
  for (const [lx, lz] of [
    [-r.hw, -r.hd],
    [r.hw, -r.hd],
    [r.hw, r.hd],
    [-r.hw, r.hd],
  ])
    out.push([r.x + lx * c + lz * s, r.z - lx * s + lz * c]);
  return out;
}

export interface StreetOpts {
  pave: number; // pavement width (m) from the road edge
  paveAt?: (frac: number, side: Side) => number;
  kerb: number; // kerb height
  paveColor: string;
  kerbColor: string;
  wallColor: string;
  /** Frontage wall height above the pavement (drawn + collider). 0 = collider only. */
  wallH?: (frac: number, side: Side) => number;
  /** Where the street has no frontage at all (open sides). */
  open?: (frac: number, side: Side) => boolean;
  surface: Surface;
  padStep?: number; // metres between pavement pads
}

/** Pavements, kerbs, frontage walls and the free-footprint test for building rows. */
export class Streets {
  gaps: { side: Side; a: number; b: number }[] = [];
  occupied: Rect[] = [];
  readonly hw: number;
  constructor(
    public track: Track,
    public kit: MapKit,
    public o: StreetOpts,
  ) {
    this.hw = track.halfWidth;
  }

  pw(frac: number, side: Side) {
    return this.o.paveAt?.(frac, side) ?? this.o.pave;
  }

  /** Open the frontage on `side` for ±halfAlong metres around `frac`. */
  gap(frac: number, side: Side, halfAlong: number) {
    const d = halfAlong / this.track.length;
    this.gaps.push({ side, a: frac - d, b: frac + d });
  }
  /** Gap sized to a place on a site (its local x extent) plus a margin. */
  gapSite(s: Site, x0: number, x1: number, margin = 0.3) {
    this.gap(s.frac, s.side, Math.max(Math.abs(x0), Math.abs(x1)) + margin);
  }
  inGap(frac: number, side: Side) {
    return this.gaps.some((g) => g.side === side && inRange(frac, g.a, g.b));
  }

  /** Reserve a site-local rectangle (x0..x1, z0..z1) so rows skip it. */
  occupy(s: Site, x0: number, x1: number, z0: number, z1: number) {
    const p = this.kit.w(s, (x0 + x1) / 2, (z0 + z1) / 2);
    this.occupied.push({ x: p.x, z: p.z, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2, yaw: s.yaw });
  }
  occupyWorld(x: number, z: number, hw: number, hd: number, yaw: number) {
    this.occupied.push({ x, z, hw, hd, yaw });
  }

  /** Nearest road info as frac / side / distance. */
  near(x: number, z: number) {
    const n = this.track.nearest(x, z, 4) ?? this.track.nearestBrute(x, z);
    const side = (Math.sign(n.lateral) || 1) as Side;
    return { frac: (n.i + n.f) / this.track.count, side, dist: n.dist, y: n.y };
  }

  /** Can a box (centre, half sizes across/along, yaw) stand here without touching street or places? */
  free(x: number, z: number, hw: number, hd: number, yaw: number, clearance = 0.3) {
    const r: Rect = { x, z, hw, hd, yaw };
    for (const [cx, cz] of rectCorners(r)) {
      const n = this.near(cx, cz);
      if (n.dist < this.hw + this.pw(n.frac, n.side) + clearance) return false;
      if (n.dist < this.hw + this.pw(n.frac, n.side) + 4 && this.inGap(n.frac, n.side)) return false;
      if (this.occupied.some((o) => inRect(o, cx, cz))) return false;
    }
    for (const o of this.occupied) for (const [cx, cz] of rectCorners(o)) if (inRect(r, cx, cz)) return false;
    return true;
  }

  /** Frac intervals on `side` that are not gaps (merged, exact edges). */
  freeIntervals(side: Side): [number, number][] {
    const w = (x: number) => ((x % 1) + 1) % 1;
    const iv: [number, number][] = [];
    for (const g of this.gaps) {
      if (g.side !== side) continue;
      const a = w(g.a);
      const b = a + (g.b - g.a);
      if (b > 1) iv.push([a, 1], [0, b - 1]);
      else iv.push([a, b]);
    }
    iv.sort((p, q) => p[0] - q[0]);
    const merged: [number, number][] = [];
    for (const v of iv) {
      const l = merged[merged.length - 1];
      if (l && v[0] <= l[1]) l[1] = Math.max(l[1], v[1]);
      else merged.push([v[0], v[1]]);
    }
    const out: [number, number][] = [];
    let c = 0;
    for (const [a, b] of merged) {
      if (a > c) out.push([c, a]);
      c = Math.max(c, b);
    }
    if (c < 1) out.push([c, 1]);
    return out;
  }

  /** Lay pavements (sweeps + walkable pads), kerbs and the frontage wall. Call after all gaps exist. */
  build(ds: ChunkBatch) {
    const tr = this.track;
    const L = tr.length;
    const hw = this.hw;
    const k = this.o.kerb;
    const ps = this.o.padStep ?? 4;
    const keyAt = (f: number, side: Side) => {
      const open = this.o.open?.(f, side) ?? false;
      return `${this.pw(f, side).toFixed(2)}|${open ? 0 : (this.o.wallH?.(f, side) ?? 4).toFixed(2)}`;
    };
    for (const side of [-1, 1] as Side[]) {
      const s = side;
      const flush = (a: number, b: number, kk: string) => {
        if (b - a < 1e-5) return;
        const [pw, wh] = kk.split('|').map(Number);
        sweepPieces(ds, tr, [new THREE.Vector2(s * (hw - 0.02), 0.02), new THREE.Vector2(s * (hw - 0.02), k), new THREE.Vector2(s * (hw + 0.3), k)], a, b, this.o.kerbColor, false, 120, 2);
        sweepPieces(ds, tr, [new THREE.Vector2(s * (hw + 0.3), k - 0.005), new THREE.Vector2(s * (hw + pw), k - 0.005)], a, b, this.o.paveColor, false, 120, 2);
        if (wh > 0) sweepPieces(ds, tr, [new THREE.Vector2(s * (hw + pw + 0.3), -2.5), new THREE.Vector2(s * (hw + pw + 0.3), wh)], a, b, this.o.wallColor, false, 120, 2);
        else sweepPieces(ds, tr, [new THREE.Vector2(s * (hw + pw), k), new THREE.Vector2(s * (hw + pw), -1.5)], a, b, this.o.kerbColor, false, 120, 3);
      };
      for (const [a, b] of this.freeIntervals(side)) {
        // sweeps, split where the pavement width / wall height changes
        const step = 0.0008;
        let start = a;
        let key = keyAt(a, side);
        for (let f = a + step; f < b; f += step) {
          const kk = keyAt(f, side);
          if (kk !== key) {
            flush(start, f, key);
            start = f;
            key = kk;
          }
        }
        flush(start, b, key);
        // walkable pads + frontage colliders in pieces that end exactly at the gap edges
        const n = Math.max(1, Math.round(((b - a) * L) / ps));
        for (let j = 0; j < n; j++) {
          const fa = a + ((b - a) * j) / n;
          const fb = a + ((b - a) * (j + 1)) / n;
          const fm = (fa + fb) / 2;
          const half = ((fb - fa) * L) / 2;
          const fr = tr.frameAt(fm);
          const pw = this.pw(fm, side);
          const head = Math.atan2(fr.t.x, fr.t.z);
          const lat = s * (hw + pw / 2);
          this.kit.pads.push({ id: `pave${s}-${Math.round(fm * 1e5)}`, x: fr.p.x + fr.r.x * lat, z: fr.p.z + fr.r.z * lat, y: fr.p.y + k, hw: pw / 2 + 0.05, hd: half + 0.5, yaw: head, drivable: false, surface: this.o.surface });
          if (this.o.open?.(fm, side)) continue;
          const wl = s * (hw + pw + 0.3);
          this.kit.colliders.push({ kind: 'box', x: fr.p.x + fr.r.x * wl, z: fr.p.z + fr.r.z * wl, hw: 0.3, hd: half + 0.15, yaw: head, tag: 'wall' });
        }
      }
    }
  }

  /** Low walls + colliders closing a place's sides and back (site-local x0..x1, back at zBack). */
  enclose(s: Site, x0: number, x1: number, zBack: number, h = 3, color = '#8d8a96', lit?: ChunkBatch) {
    const b = lit ?? this.kit.lit;
    const zf = this.frontLocalZ(s);
    const len = zf - zBack;
    const wall = (lx: number, lz: number, w: number, d: number) => {
      b.add(tpl([part(box(w, h + 2, d), color, M(0, (h + 2) / 2 - 2, 0))]), this.kit.L(s, lx, 0, lz));
      this.kit.boxCol(s, lx, lz, w / 2 + 0.05, d / 2 + 0.05, 0, 'wall');
    };
    wall(x0 - 0.3, zBack + len / 2, 0.5, len);
    wall(x1 + 0.3, zBack + len / 2, 0.5, len);
    wall((x0 + x1) / 2, zBack - 0.25, x1 - x0 + 1.1, 0.5);
    this.occupy(s, x0 - 0.6, x1 + 0.6, zBack - 0.6, zf);
  }

  /** Site-local z of the frontage line for a road site. */
  frontLocalZ(s: Site) {
    const f = this.track.frameAt(s.frac);
    const lateral = (s.x - f.p.x) * f.r.x + (s.z - f.p.z) * f.r.z;
    return Math.abs(lateral) - (this.hw + this.pw(s.frac, s.side) + 0.3);
  }
}

/** Unit chamfered box (footprint -0.5..0.5, height 0..1) for "rounded" blocks. */
export function chamferBox(c = 0.09) {
  const s = new THREE.Shape();
  const a = 0.5;
  s.moveTo(-a + c, -a);
  s.lineTo(a - c, -a);
  s.lineTo(a, -a + c);
  s.lineTo(a, a - c);
  s.lineTo(a - c, a);
  s.lineTo(-a + c, a);
  s.lineTo(-a, a - c);
  s.lineTo(-a, -a + c);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  return g;
}

/** A faceted height-field patch (only cells that rise or sink) stamped as tiles into `b`. */
export function heightPatch(b: ChunkBatch, H: (x: number, z: number) => number, x0: number, z0: number, x1: number, z1: number, cell: number, color: (x: number, z: number, h: number, slope: number, out: THREE.Color) => void, eps = 0.03) {
  const tile = 160;
  const c = new THREE.Color();
  const bb = new THREE.Vector3();
  const nn = new THREE.Vector3();
  for (let tx = x0; tx < x1; tx += tile) {
    for (let tz = z0; tz < z1; tz += tile) {
      const pos: number[] = [];
      const nor: number[] = [];
      const colr: number[] = [];
      const tcx = tx + tile / 2;
      const tcz = tz + tile / 2;
      const tri = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3) => {
        nn.subVectors(r, p).cross(bb.subVectors(q, p)).normalize();
        if (nn.y < 0) nn.negate();
        const cx = (p.x + q.x + r.x) / 3;
        const cz = (p.z + q.z + r.z) / 3;
        const h = (p.y + q.y + r.y) / 3;
        color(cx, cz, h, Math.sqrt(1 - Math.min(1, nn.y * nn.y)) / Math.max(0.05, nn.y), c);
        for (const v of [p, q, r]) {
          pos.push(v.x - tcx, v.y, v.z - tcz);
          nor.push(nn.x, nn.y, nn.z);
          colr.push(c.r, c.g, c.b);
        }
      };
      for (let x = tx; x < Math.min(x1, tx + tile) - 1e-6; x += cell) {
        for (let z = tz; z < Math.min(z1, tz + tile) - 1e-6; z += cell) {
          const h00 = H(x, z);
          const h10 = H(x + cell, z);
          const h01 = H(x, z + cell);
          const h11 = H(x + cell, z + cell);
          if (Math.max(Math.abs(h00), Math.abs(h10), Math.abs(h01), Math.abs(h11)) < eps) continue;
          const p00 = new THREE.Vector3(x, h00, z);
          const p10 = new THREE.Vector3(x + cell, h10, z);
          const p01 = new THREE.Vector3(x, h01, z + cell);
          const p11 = new THREE.Vector3(x + cell, h11, z + cell);
          tri(p00, p01, p10);
          tri(p10, p01, p11);
        }
      }
      if (!pos.length) continue;
      const t: Tpl = { pos: new Float32Array(pos), nor: new Float32Array(nor), col: new Float32Array(colr), count: pos.length / 3 };
      b.add(t, M(tcx, 0, tcz));
    }
  }
}

/** Small smooth bump helper: 0 outside [a0,b1], 1 inside [a1,b0]. */
export function plateau(x: number, a0: number, a1: number, b0: number, b1: number) {
  return sstep(x, a0, a1) * (1 - sstep(x, b0, b1));
}
