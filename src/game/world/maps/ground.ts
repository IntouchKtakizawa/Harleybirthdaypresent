// One ground for everything: roads (any number of loops), flat pads, the
// faceted terrain, map edge, water, and solid colliders. The bike uses
// `resolve` (the Ground interface); the walker uses heightAt / collide / blocked.
import * as THREE from 'three';
import type { Ground, GroundResult, Track } from '../Track';
import type { BuiltMap, Collider, Pad, Surface } from './types';

export interface BikeGroundResult extends GroundResult {
  surface: Surface;
  /** Unit normal (x,z) of the wall/edge that was hit this step (0,0 if none). */
  nx: number;
  nz: number;
  /** What was hit: road barrier, map edge, pad edge, or a collider tag. */
  hitKind: 'none' | 'barrier' | 'edge' | Collider['tag'];
  track: number;
  lateral: number; // signed metres from the nearest road centre line
}

const CELL = 16;

function inPad(p: Pad, x: number, z: number, grow = 0) {
  if (p.r !== undefined) return (x - p.x) ** 2 + (z - p.z) ** 2 <= (p.r + grow) ** 2;
  const c = Math.cos(p.yaw ?? 0);
  const s = Math.sin(p.yaw ?? 0);
  const dx = x - p.x;
  const dz = z - p.z;
  // local axes: yaw rotates local +Z to (sin, cos)
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return Math.abs(lx) <= (p.hw ?? 1) + grow && Math.abs(lz) <= (p.hd ?? 1) + grow;
}

/** Push (x,z) out of a collider; returns the push (0 if none) via out. */
function pushOut(c: Collider, p: THREE.Vector3, r: number, out: { nx: number; nz: number; d: number }) {
  if (c.kind === 'circle') {
    const dx = p.x - c.x;
    const dz = p.z - c.z;
    const rr = c.r + r;
    const d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr) return false;
    const d = Math.sqrt(d2) || 1e-4;
    const pen = rr - d;
    out.nx = dx / d;
    out.nz = dz / d;
    out.d = pen;
    p.x += out.nx * pen;
    p.z += out.nz * pen;
    return true;
  }
  const cs = Math.cos(c.yaw);
  const sn = Math.sin(c.yaw);
  const dx = p.x - c.x;
  const dz = p.z - c.z;
  const lx = dx * cs - dz * sn;
  const lz = dx * sn + dz * cs;
  const hx = c.hw + r;
  const hz = c.hd + r;
  if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) return false;
  // push along the axis of least penetration
  const px = hx - Math.abs(lx);
  const pz = hz - Math.abs(lz);
  let nlx = 0;
  let nlz = 0;
  if (px < pz) nlx = Math.sign(lx) || 1;
  else nlz = Math.sign(lz) || 1;
  const pen = Math.min(px, pz);
  // back to world: inverse rotation
  const wx = nlx * cs + nlz * sn;
  const wz = -nlx * sn + nlz * cs;
  out.nx = wx;
  out.nz = wz;
  out.d = pen;
  p.x += wx * pen;
  p.z += wz * pen;
  return true;
}

export class MapGround implements Ground {
  tracks: Track[];
  pads: Pad[];
  private grid = new Map<number, Collider[]>();
  private padGrid = new Map<number, Pad[]>();
  /** Extra moving solids (NPCs), replaced every frame by the game. */
  dynamic: { x: number; z: number; r: number }[] = [];
  private hit = { nx: 0, nz: 0, d: 0 };

  constructor(public map: BuiltMap) {
    this.tracks = map.tracks;
    this.pads = map.pads;
    for (const c of map.colliders) {
      // safety: small round props (posts, trees, signs) never poke onto the asphalt
      if (c.kind === 'circle' && c.tag !== 'building' && c.tag !== 'car') {
        const n = this.nearestRoad(c.x, c.z);
        if (n) {
          const edge = this.tracks[n.t].halfWidth + 0.35;
          if (n.dist < edge) continue; // centre on the road: drop it
          if (n.dist - c.r < edge) c.r = Math.max(0.12, n.dist - edge);
        }
      }
      this.addCollider(c);
    }
    for (const p of map.pads) {
      const ext = p.r ?? Math.hypot(p.hw ?? 1, p.hd ?? 1);
      this.cells(p.x, p.z, ext, (k) => {
        let l = this.padGrid.get(k);
        if (!l) this.padGrid.set(k, (l = []));
        l.push(p);
      });
    }
  }

  private cells(x: number, z: number, ext: number, fn: (k: number) => void) {
    const x0 = Math.floor((x - ext) / CELL);
    const x1 = Math.floor((x + ext) / CELL);
    const z0 = Math.floor((z - ext) / CELL);
    const z1 = Math.floor((z + ext) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) fn(i * 100003 + j);
  }

  addCollider(c: Collider) {
    const ext = c.kind === 'circle' ? c.r : Math.hypot(c.hw, c.hd);
    this.cells(c.x, c.z, ext, (k) => {
      let l = this.grid.get(k);
      if (!l) this.grid.set(k, (l = []));
      l.push(c);
    });
  }

  removeColliders(pred: (c: Collider) => boolean) {
    for (const [k, l] of this.grid) this.grid.set(k, l.filter((c) => !pred(c)));
  }

  padAt(x: number, z: number): Pad | null {
    const l = this.padGrid.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL));
    if (!l) return null;
    for (const p of l) if (inPad(p, x, z)) return p;
    return null;
  }

  /** Nearest road over all tracks (spatial hash). */
  nearestRoad(x: number, z: number) {
    let best: { t: number; i: number; lateral: number; dist: number; y: number } | null = null;
    for (let t = 0; t < this.tracks.length; t++) {
      const n = this.tracks[t].nearest(x, z, 2);
      if (n && (!best || n.dist < best.dist)) best = { t, i: n.i, lateral: n.lateral, dist: n.dist, y: n.y };
    }
    return best;
  }

  /** Ground surface height for walkers, props, cameras. */
  heightAt(x: number, z: number) {
    const pad = this.padAt(x, z);
    if (pad) return pad.y;
    const r = this.nearestRoad(x, z);
    if (r) {
      const tr = this.tracks[r.t];
      const roadW = tr.halfWidth + 0.6;
      if (r.dist <= roadW) return r.y;
      const terr = this.map.terrainHeight(x, z);
      // verge: blend from road height down/up to the terrain over 2.5 m
      if (r.dist <= roadW + 2.5) return THREE.MathUtils.lerp(r.y, Math.max(terr, r.y - 3), (r.dist - roadW) / 2.5);
      return terr;
    }
    return this.map.terrainHeight(x, z);
  }

  blocked(x: number, z: number) {
    const b = this.map.bounds;
    if ((x - b.x) ** 2 + (z - b.z) ** 2 > b.r * b.r) return true;
    if (this.map.water?.(x, z) && !this.padAt(x, z)) {
      const r = this.nearestRoad(x, z);
      return !(r && r.dist <= this.tracks[r.t].halfWidth + 0.6);
    }
    return false;
  }

  /** Push p out of colliders (and dynamic solids). Returns true on contact;
   *  the last contact normal is in `lastHit`. */
  collide(p: THREE.Vector3, r: number, y = p.y) {
    let any = false;
    let tag: Collider['tag'] | undefined;
    const l = this.grid.get(Math.floor(p.x / CELL) * 100003 + Math.floor(p.z / CELL));
    if (l) {
      for (const c of l) {
        if (c.y0 !== undefined && y + 1.6 < c.y0) continue;
        if (c.y1 !== undefined && y > c.y1 - 0.05) continue;
        if (pushOut(c, p, r, this.hit)) {
          any = true;
          tag = c.tag;
          this.lastHit.nx = this.hit.nx;
          this.lastHit.nz = this.hit.nz;
          this.lastHit.depth = this.hit.d;
        }
      }
    }
    for (const d of this.dynamic) {
      const dx = p.x - d.x;
      const dz = p.z - d.z;
      const rr = d.r + r;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-8) {
        const dd = Math.sqrt(d2);
        p.x = d.x + (dx / dd) * rr;
        p.z = d.z + (dz / dd) * rr;
        any = true;
        tag = 'small';
      }
    }
    this.lastHit.tag = any ? tag ?? 'wall' : undefined;
    return any;
  }
  lastHit: { nx: number; nz: number; depth: number; tag: Collider['tag'] | undefined } = { nx: 0, nz: 0, depth: 0, tag: undefined };

  /** Surface the bike/walker is on (tyre & footstep sounds, grip). */
  surfaceAt(x: number, z: number): Surface {
    const pad = this.padAt(x, z);
    if (pad) return pad.surface;
    const r = this.nearestRoad(x, z);
    if (r && r.dist <= this.tracks[r.t].halfWidth + 0.3) return 'asphalt';
    return this.map.offroadSurface?.(x, z) ?? 'grass';
  }

  // ── Bike ground constraint ───────────────────────────────────────────────
  /** hint: { i: sample index on track t, t: track index } */
  resolve(pos: THREE.Vector3, heading: number, hint: { i: number; t?: number; out?: boolean }): BikeGroundResult {
    const res: BikeGroundResult = { y: 0, hit: false, slopeAhead: 0, roadHeading: heading, onRoad: false, surface: 'asphalt', nx: 0, nz: 0, hitKind: 'none', track: hint.t ?? 0, lateral: 0 };
    // nearest road: local search on the hinted track, global search over all
    let t = hint.t ?? 0;
    let tr = this.tracks[t];
    let info = tr.nearestLocal(pos.x, pos.z, hint.i, 14);
    if (info.dist > tr.halfWidth + 2 || this.tracks.length > 1) {
      const g = this.nearestRoad(pos.x, pos.z);
      if (g && g.dist < info.dist - 0.01) {
        t = g.t;
        tr = this.tracks[t];
        info = tr.nearestLocal(pos.x, pos.z, g.i, 3);
      }
    }
    hint.i = info.i;
    hint.t = t;
    res.track = t;
    res.lateral = info.lateral;
    const smp = tr.samples[info.i];
    res.roadHeading = Math.atan2(smp.t.x, smp.t.z);
    const limit = tr.limit;

    const onRoadBand = info.dist <= limit;
    let pad = this.padAt(pos.x, pos.z);
    if (pad && !pad.drivable) {
      // walk-only areas (decks, interiors, shrine yards) are solid for the bike
      if (!onRoadBand) {
        const c: Collider =
          pad.r !== undefined
            ? { kind: 'circle', x: pad.x, z: pad.z, r: pad.r }
            : { kind: 'box', x: pad.x, z: pad.z, hw: pad.hw ?? 1, hd: pad.hd ?? 1, yaw: pad.yaw ?? 0 };
        if (pushOut(c, pos, 0.45, this.hit)) {
          res.hit = true;
          res.hitKind = 'fence';
          res.nx = this.hit.nx;
          res.nz = this.hit.nz;
        }
      }
      pad = this.padAt(pos.x, pos.z);
      if (pad && !pad.drivable) pad = null;
    }
    const side = (Math.sign(info.lateral) || 1) as -1 | 1;
    const frac = info.i / tr.count;
    const barrier = this.map.barrier ? this.map.barrier(t, frac, side) : this.map.offroad <= 0;
    // a rail can't be crossed from either side: outside it you stay outside
    const wasOut = !!hint.out && this.map.offroad > 0;
    if (barrier && wasOut && info.dist < limit + 0.4 && !pad) {
      const push = limit + 0.4 - info.dist;
      const sg = Math.sign(info.lateral) || 1;
      pos.x += smp.r.x * push * sg;
      pos.z += smp.r.z * push * sg;
      res.hit = true;
      res.hitKind = 'barrier';
      res.nx = smp.r.x * sg;
      res.nz = smp.r.z * sg;
      info.dist = limit + 0.4;
    }
    const offroadOk = (!barrier || wasOut) && info.dist <= limit + this.map.offroad && !this.blocked(pos.x, pos.z);

    if (onRoadBand && !(barrier && wasOut)) {
      res.y = info.y;
      res.onRoad = info.dist <= tr.halfWidth;
      res.surface = res.onRoad ? 'asphalt' : 'gravel';
    } else if (pad) {
      res.y = pad.y;
      res.surface = pad.surface;
    } else if (offroadOk) {
      // blend from the road edge onto the terrain so there is no step
      const terr = this.map.terrainHeight(pos.x, pos.z);
      const k = THREE.MathUtils.smoothstep(info.dist - limit, 0, 4);
      res.y = THREE.MathUtils.lerp(info.y, terr, k);
      res.surface = this.map.water?.(pos.x, pos.z) ? 'sand' : this.map.offroadSurface?.(pos.x, pos.z) ?? 'grass';
    } else {
      // Not allowed here: clamp back to the road band (barrier / edge).
      const excess = info.dist - limit;
      // If we were on a pad last step, prefer staying on it
      const near = this.nearPad(pos.x, pos.z);
      if (near) {
        this.clampToPad(near, pos);
        res.y = near.y;
        res.surface = near.surface;
        res.hit = true;
        res.hitKind = 'edge';
        const c = this.padClampNormal;
        res.nx = c.x;
        res.nz = c.z;
      } else {
        const sign = Math.sign(info.lateral);
        const lim = barrier ? limit : limit + this.map.offroad;
        const ex = barrier ? excess : info.dist - lim;
        if (ex > 0) {
          pos.x -= smp.r.x * ex * sign;
          pos.z -= smp.r.z * ex * sign;
        }
        res.y = barrier ? info.y : THREE.MathUtils.lerp(info.y, this.map.terrainHeight(pos.x, pos.z), THREE.MathUtils.smoothstep(info.dist - limit, 0, 4));
        res.hit = true;
        res.hitKind = barrier ? 'barrier' : 'edge';
        res.nx = -smp.r.x * sign;
        res.nz = -smp.r.z * sign;
        res.surface = 'gravel';
      }
    }

    // map edge
    const b = this.map.bounds;
    const dxb = pos.x - b.x;
    const dzb = pos.z - b.z;
    const db = Math.hypot(dxb, dzb);
    if (db > b.r - 2) {
      pos.x = b.x + (dxb / db) * (b.r - 2);
      pos.z = b.z + (dzb / db) * (b.r - 2);
      res.hit = true;
      res.hitKind = 'edge';
      res.nx = -dxb / db;
      res.nz = -dzb / db;
    }

    hint.out = !pad && tr.nearestLocal(pos.x, pos.z, info.i, 3).dist > limit + 0.05;
    // slope along heading (pitch)
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    if (onRoadBand) {
      const yF = tr.nearestLocal(pos.x + fx * 0.8, pos.z + fz * 0.8, info.i, 4).y;
      const yR = tr.nearestLocal(pos.x - fx * 0.8, pos.z - fz * 0.8, info.i, 4).y;
      res.slopeAhead = (yF - yR) / 1.6;
    } else if (!pad) {
      const yF = this.heightAt(pos.x + fx * 0.8, pos.z + fz * 0.8);
      const yR = this.heightAt(pos.x - fx * 0.8, pos.z - fz * 0.8);
      res.slopeAhead = THREE.MathUtils.clamp((yF - yR) / 1.6, -0.6, 0.6);
    }
    return res;
  }

  private padClampNormal = new THREE.Vector3();

  private nearPad(x: number, z: number): Pad | null {
    const l = this.padGrid.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL));
    if (!l) return null;
    for (const p of l) if (p.drivable && inPad(p, x, z, 2.5)) return p;
    return null;
  }

  private clampToPad(p: Pad, pos: THREE.Vector3) {
    const n = this.padClampNormal.set(0, 0, 0);
    if (p.r !== undefined) {
      const dx = pos.x - p.x;
      const dz = pos.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > p.r) {
        pos.x = p.x + (dx / d) * p.r;
        pos.z = p.z + (dz / d) * p.r;
        n.set(-dx / d, 0, -dz / d);
      }
      return;
    }
    const c = Math.cos(p.yaw ?? 0);
    const s = Math.sin(p.yaw ?? 0);
    const dx = pos.x - p.x;
    const dz = pos.z - p.z;
    let lx = dx * c - dz * s;
    let lz = dx * s + dz * c;
    const hw = p.hw ?? 1;
    const hd = p.hd ?? 1;
    let nlx = 0;
    let nlz = 0;
    if (lx > hw) (lx = hw), (nlx = -1);
    if (lx < -hw) (lx = -hw), (nlx = 1);
    if (lz > hd) (lz = hd), (nlz = -1);
    if (lz < -hd) (lz = -hd), (nlz = 1);
    pos.x = p.x + lx * c + lz * s;
    pos.z = p.z - lx * s + lz * c;
    n.set(nlx * c + nlz * s, 0, -nlx * s + nlz * c).normalize();
  }
}
