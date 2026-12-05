// A closed road loop: arc-length samples, a spatial hash for nearest-point
// queries, road / ribbon / sweep mesh builders and the bike ground constraint.
import * as THREE from 'three';

export interface Sample {
  p: THREE.Vector3; // centre line
  t: THREE.Vector3; // horizontal unit tangent
  r: THREE.Vector3; // horizontal unit right (t × up)
  s: number; // arc length from start
}

export interface NearestInfo {
  i: number; // segment start index
  f: number; // 0..1 along segment
  lateral: number; // signed metres (+ = right of travel direction)
  dist: number; // |lateral| (approximately)
  y: number; // road height at projection
}

export interface GroundResult {
  y: number;
  hit: boolean;
  slopeAhead: number; // road height gradient along bike heading
  roadHeading: number;
  onRoad: boolean;
}

export interface Ground {
  resolve(pos: THREE.Vector3, heading: number, hint: { i: number }): GroundResult;
}

const UP = new THREE.Vector3(0, 1, 0);

export class Track implements Ground {
  samples: Sample[] = [];
  length = 0;
  halfWidth: number;
  limit: number; // max lateral distance the bike may reach
  private cell = 24;
  private grid = new Map<string, number[]>();

  constructor(points: THREE.Vector3[], halfWidth: number, shoulder: number, spacing = 2) {
    this.halfWidth = halfWidth;
    this.limit = halfWidth + shoulder;
    const curve = new THREE.CatmullRomCurve3(points, true, 'centripetal');
    const approxLen = curve.getLength();
    const n = Math.max(64, Math.round(approxLen / spacing));
    const pts = curve.getSpacedPoints(n).slice(0, n);
    let s = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const next = pts[(i + 1) % n];
      const prev = pts[(i - 1 + n) % n];
      const t = next.clone().sub(prev).setY(0).normalize();
      const r = new THREE.Vector3().crossVectors(t, UP).normalize();
      if (i > 0) s += p.distanceTo(pts[i - 1]);
      this.samples.push({ p, t, r, s });
    }
    this.length = s + pts[n - 1].distanceTo(pts[0]);
    this.samples.forEach((smp, i) => {
      const key = this.key(smp.p.x, smp.p.z);
      if (!this.grid.has(key)) this.grid.set(key, []);
      this.grid.get(key)!.push(i);
    });
  }

  get count() {
    return this.samples.length;
  }

  private key(x: number, z: number) {
    return `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`;
  }

  wrap(i: number) {
    const n = this.samples.length;
    return ((i % n) + n) % n;
  }

  /** Project (x,z) onto segment i → i+1. */
  private project(i: number, x: number, z: number) {
    const a = this.samples[i].p;
    const b = this.samples[this.wrap(i + 1)].p;
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz || 1;
    let f = ((x - a.x) * abx + (z - a.z) * abz) / len2;
    f = Math.max(0, Math.min(1, f));
    const px = a.x + abx * f;
    const pz = a.z + abz * f;
    const dx = x - px;
    const dz = z - pz;
    return { f, d2: dx * dx + dz * dz, px, pz };
  }

  private info(i: number, x: number, z: number, f: number): NearestInfo {
    const a = this.samples[i];
    const b = this.samples[this.wrap(i + 1)];
    const px = a.p.x + (b.p.x - a.p.x) * f;
    const pz = a.p.z + (b.p.z - a.p.z) * f;
    const rx = a.r.x + (b.r.x - a.r.x) * f;
    const rz = a.r.z + (b.r.z - a.r.z) * f;
    const rl = Math.hypot(rx, rz) || 1;
    const lateral = ((x - px) * rx + (z - pz) * rz) / rl;
    return { i, f, lateral, dist: Math.abs(lateral), y: a.p.y + (b.p.y - a.p.y) * f };
  }

  /** Global nearest using the spatial hash (for terrain and spawning). */
  nearest(x: number, z: number, radiusCells = 1): NearestInfo | null {
    const cx = Math.floor(x / this.cell);
    const cz = Math.floor(z / this.cell);
    let best = -1;
    let bestD = Infinity;
    let bestF = 0;
    for (let dx = -radiusCells; dx <= radiusCells; dx++) {
      for (let dz = -radiusCells; dz <= radiusCells; dz++) {
        const list = this.grid.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const i of list) {
          for (const j of [this.wrap(i - 1), i]) {
            const pr = this.project(j, x, z);
            if (pr.d2 < bestD) {
              bestD = pr.d2;
              best = j;
              bestF = pr.f;
            }
          }
        }
      }
    }
    if (best < 0) return null;
    return this.info(best, x, z, bestF);
  }

  nearestBrute(x: number, z: number): NearestInfo {
    let best = 0;
    let bestD = Infinity;
    let bestF = 0;
    for (let i = 0; i < this.samples.length; i++) {
      const pr = this.project(i, x, z);
      if (pr.d2 < bestD) {
        bestD = pr.d2;
        best = i;
        bestF = pr.f;
      }
    }
    return this.info(best, x, z, bestF);
  }

  /** Local nearest search around a hint index (fast, for the bike). */
  nearestLocal(x: number, z: number, hint: number, span = 14): NearestInfo {
    let best = hint;
    let bestD = Infinity;
    let bestF = 0;
    for (let k = -span; k <= span; k++) {
      const i = this.wrap(hint + k);
      const pr = this.project(i, x, z);
      if (pr.d2 < bestD) {
        bestD = pr.d2;
        best = i;
        bestF = pr.f;
      }
    }
    return this.info(best, x, z, bestF);
  }

  heightAt(x: number, z: number, hint: number) {
    return this.nearestLocal(x, z, hint, 6).y;
  }

  /** Point + frame at a fraction 0..1 of the loop. */
  frameAt(frac: number) {
    const n = this.samples.length;
    const fi = (((frac % 1) + 1) % 1) * n;
    const i = Math.floor(fi);
    const f = fi - i;
    const a = this.samples[i];
    const b = this.samples[this.wrap(i + 1)];
    return {
      i,
      p: a.p.clone().lerp(b.p, f),
      t: a.t.clone().lerp(b.t, f).normalize(),
      r: a.r.clone().lerp(b.r, f).normalize(),
    };
  }

  headingAt(i: number) {
    const t = this.samples[this.wrap(i)].t;
    return Math.atan2(t.x, t.z);
  }

  /** Signed index distance a → b along the loop (shortest way). */
  indexDelta(a: number, b: number) {
    const n = this.samples.length;
    let d = (b - a) % n;
    if (d > n / 2) d -= n;
    if (d < -n / 2) d += n;
    return d;
  }

  // ── Ground constraint for the bike ──────────────────────────────────────────
  resolve(pos: THREE.Vector3, heading: number, hint: { i: number }): GroundResult {
    const info = this.nearestLocal(pos.x, pos.z, hint.i);
    hint.i = info.i;
    let hit = false;
    const a = this.samples[info.i];
    if (info.dist > this.limit) {
      const excess = info.dist - this.limit;
      const sign = Math.sign(info.lateral);
      pos.x -= a.r.x * excess * sign;
      pos.z -= a.r.z * excess * sign;
      hit = true;
    }
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const yF = this.nearestLocal(pos.x + fx * 0.8, pos.z + fz * 0.8, info.i, 4).y;
    const yR = this.nearestLocal(pos.x - fx * 0.8, pos.z - fz * 0.8, info.i, 4).y;
    return {
      y: info.y,
      hit,
      slopeAhead: (yF - yR) / 1.6,
      roadHeading: Math.atan2(a.t.x, a.t.z),
      onRoad: info.dist <= this.halfWidth,
    };
  }

  // ── Mesh builders ───────────────────────────────────────────────────────────
  /** Ribbon between lateral offsets l0..l1 (metres, + = right), lifted by y. */
  ribbon(l0: number, l1: number, yOff: number, vScale = 0.1, from = 0, to = 1) {
    const n = this.samples.length;
    const i0 = Math.floor(from * n);
    const i1 = Math.ceil(to * n);
    const full = from === 0 && to === 1;
    const count = full ? n + 1 : i1 - i0 + 1;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let k = 0; k < count; k++) {
      const i = this.wrap(i0 + k);
      const smp = this.samples[i];
      const s = full && k === n ? this.length : smp.s - (full ? 0 : this.samples[this.wrap(i0)].s);
      for (const [l, u] of [
        [l0, 0],
        [l1, 1],
      ] as const) {
        pos.push(smp.p.x + smp.r.x * l, smp.p.y + yOff, smp.p.z + smp.r.z * l);
        uv.push(u, s * vScale);
      }
      if (k < count - 1) {
        const b = k * 2;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  /** Sweep a 2D profile (x = lateral, y = up) along a range of the track. */
  sweep(profile: THREE.Vector2[], from: number, to: number, closed = false) {
    const n = this.samples.length;
    const i0 = Math.floor(from * n);
    const i1 = Math.ceil(to * n);
    const count = i1 - i0 + 1;
    const m = profile.length;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let k = 0; k < count; k++) {
      const smp = this.samples[this.wrap(i0 + k)];
      for (let j = 0; j < m; j++) {
        const pr = profile[j];
        pos.push(smp.p.x + smp.r.x * pr.x, smp.p.y + pr.y, smp.p.z + smp.r.z * pr.x);
        uv.push(j / (m - 1), k * 0.2);
      }
      if (k < count - 1) {
        for (let j = 0; j < m - 1 + (closed ? 1 : 0); j++) {
          const a = k * m + j;
          const b = k * m + ((j + 1) % m);
          const c = (k + 1) * m + j;
          const d = (k + 1) * m + ((j + 1) % m);
          idx.push(a, c, b, b, c, d);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  /** Evenly spaced placements along the track at a lateral offset. */
  placements(every: number, lateral: number, jitter = 0, rnd: () => number = Math.random) {
    const out: { p: THREE.Vector3; heading: number; i: number }[] = [];
    const step = Math.max(1, Math.round(every / (this.length / this.samples.length)));
    for (let i = 0; i < this.samples.length; i += step) {
      const smp = this.samples[i];
      const l = lateral + (rnd() - 0.5) * jitter;
      out.push({
        p: new THREE.Vector3(smp.p.x + smp.r.x * l, smp.p.y, smp.p.z + smp.r.z * l),
        heading: Math.atan2(smp.t.x, smp.t.z),
        i,
      });
    }
    return out;
  }

  minimapPath(size: number, pad = 8) {
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    for (const s of this.samples) {
      minX = Math.min(minX, s.p.x);
      maxX = Math.max(maxX, s.p.x);
      minZ = Math.min(minZ, s.p.z);
      maxZ = Math.max(maxZ, s.p.z);
    }
    const span = Math.max(maxX - minX, maxZ - minZ);
    const scale = (size - pad * 2) / span;
    const ox = pad + ((size - pad * 2) - (maxX - minX) * scale) / 2;
    const oz = pad + ((size - pad * 2) - (maxZ - minZ) * scale) / 2;
    const map = (x: number, z: number): [number, number] => [ox + (x - minX) * scale, oz + (z - minZ) * scale];
    return { map, pts: this.samples.filter((_, i) => i % 3 === 0).map((s) => map(s.p.x, s.p.z)) };
  }
}

/** Star-shaped closed loop: never self-intersects because radius stays > 0
 *  and the angle increases monotonically. */
export function starLoop(
  n: number,
  baseR: number,
  harmonics: [amp: number, freq: number, phase: number][],
  height: (theta: number) => number,
  center = new THREE.Vector3(),
) {
  const pts: THREE.Vector3[] = [];
  for (let k = 0; k < n; k++) {
    const th = (k / n) * Math.PI * 2;
    let r = baseR;
    for (const [a, f, ph] of harmonics) r += a * Math.sin(f * th + ph);
    pts.push(new THREE.Vector3(center.x + Math.cos(th) * r, height(th), center.z + Math.sin(th) * r));
  }
  return pts;
}

// ── Flat bounded ground (garage + driveway) ──────────────────────────────────
export class FlatGround implements Ground {
  constructor(
    public rects: { minX: number; maxX: number; minZ: number; maxZ: number }[],
    public obstacles: { x: number; z: number; r: number }[] = [],
    public y = 0,
  ) {}
  resolve(pos: THREE.Vector3): GroundResult {
    let hit = false;
    // Inside any rect? If not, clamp to the closest one.
    let inside = this.rects.some((r) => pos.x >= r.minX && pos.x <= r.maxX && pos.z >= r.minZ && pos.z <= r.maxZ);
    if (!inside) {
      let best: THREE.Vector3 | null = null;
      let bd = Infinity;
      for (const r of this.rects) {
        const cx = Math.max(r.minX, Math.min(r.maxX, pos.x));
        const cz = Math.max(r.minZ, Math.min(r.maxZ, pos.z));
        const d = (cx - pos.x) ** 2 + (cz - pos.z) ** 2;
        if (d < bd) {
          bd = d;
          best = new THREE.Vector3(cx, 0, cz);
        }
      }
      if (best) {
        pos.x = best.x;
        pos.z = best.z;
        hit = true;
      }
    }
    for (const o of this.obstacles) {
      const dx = pos.x - o.x;
      const dz = pos.z - o.z;
      const d = Math.hypot(dx, dz);
      if (d < o.r && d > 1e-4) {
        pos.x = o.x + (dx / d) * o.r;
        pos.z = o.z + (dz / d) * o.r;
        hit = true;
      }
    }
    return { y: this.y, hit, slopeAhead: 0, roadHeading: 0, onRoad: true };
  }
}
