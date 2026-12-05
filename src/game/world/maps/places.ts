// The place kit: reusable, enterable roadside locations (petrol stations,
// cafés, workshops, viewpoints, rest areas, shrines, shops, cabins) that every
// map stamps beside its roads. Each place adds geometry to the shared chunked
// batches (one draw call per chunk), a flat pad that meets the road, solid
// colliders, interactables, NPC spots and a named location.
//
// Coordinates: a Site is a frame beside the road. Local +Z points TOWARDS the
// road, +X along it; local (0,0,0) is the site centre at road height.
import * as THREE from 'three';
import type { Track } from '../Track';
import { ChunkBatch, M, part, tpl, type Tpl } from '../lowpoly/batch';
import type { SignAtlas } from '../lowpoly/signs';
import { box, cyl, cone, gableRoof, vendingTpls, benchTpl, carTpls, stoneLanternTpl, toriiTpl, shrineTpl, ico } from '../lowpoly/kit';
import { VC_MAT, GLOW_MAT, blob, type PaletteKey } from '../../style/lowpoly';
import type { Collider, ColliderTag, Interactable, LocationInfo, LocationKind, NpcDef, Pad, Surface } from './types';

type C = THREE.ColorRepresentation | PaletteKey;

export interface Site {
  x: number;
  y: number;
  z: number;
  yaw: number; // local +Z → (sin yaw, cos yaw) = towards the road
  m: THREE.Matrix4;
  track: number;
  frac: number;
  side: -1 | 1;
}

/** Front edge (local +Z) of each place's pad: use with `siteFor`. */
export const FRONT = { fuelStation: 3.5, cafe: 4.8, workshop: 3.5, viewpoint: 3, restArea: 3.5, shrine: 3, store: 3, cabin: 2.5 } as const;

/** Accumulates everything a map declares. */
export class MapKit {
  lit: ChunkBatch;
  glow: ChunkBatch;
  pads: Pad[] = [];
  colliders: Collider[] = [];
  locations: LocationInfo[] = [];
  interactables: Interactable[] = [];
  npcs: NpcDef[] = [];
  interiors: { box: { x: number; z: number; hw: number; hd: number; yaw: number }; roof: THREE.Object3D }[] = [];
  /** Circles for terrain flattening (buildTerrain `pads`). */
  terrainPads: { x: number; z: number; r: number; y: number; blend?: number }[] = [];
  private npcSeq = 0;
  private idSeq = 0;

  constructor(
    public group: THREE.Group,
    public atlas: SignAtlas,
    public tracks: Track[],
    chunk = 400,
  ) {
    this.lit = new ChunkBatch(chunk, VC_MAT, { name: 'places' });
    this.glow = new ChunkBatch(chunk, GLOW_MAT, { castShadow: false, receiveShadow: false, name: 'places-glow' });
  }

  uid(p: string) {
    return `${p}${this.idSeq++}`;
  }

  /** A site beside road `track` at `frac`, `side` (+1 right of travel), `setback` metres past the road edge. */
  site(track: number, frac: number, side: -1 | 1, setback: number): Site {
    const tr = this.tracks[track];
    const f = tr.frameAt(frac);
    const lat = side * (tr.halfWidth + setback);
    const x = f.p.x + f.r.x * lat;
    const z = f.p.z + f.r.z * lat;
    const yaw = Math.atan2(-f.r.x * side, -f.r.z * side);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, f.p.y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1));
    return { x, y: f.p.y, z, yaw, m, track, frac, side };
  }

  /** A site for one of the kit places: its pad meets the road edge exactly. */
  siteFor(kind: keyof typeof FRONT, track: number, frac: number, side: -1 | 1) {
    return this.site(track, frac, side, FRONT[kind] - 0.4);
  }

  /** A free-standing site (not attached to a road). */
  freeSite(x: number, y: number, z: number, yaw: number): Site {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1));
    return { x, y, z, yaw, m, track: 0, frac: 0, side: 1 };
  }

  /** Site-local → world point. */
  w(s: Site, lx: number, lz: number, ly = 0) {
    const c = Math.cos(s.yaw);
    const sn = Math.sin(s.yaw);
    return { x: s.x + lx * c + lz * sn, y: s.y + ly, z: s.z - lx * sn + lz * c };
  }

  L(s: Site, x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = sx, sz = sx) {
    return s.m.clone().multiply(M(x, y, z, ry, sx, sy, sz));
  }

  add(t: Tpl, s: Site, x = 0, y = 0, z = 0, ry = 0, sc = 1, tint?: C) {
    this.lit.add(t, this.L(s, x, y, z, ry, sc), tint);
  }
  addGlow(t: Tpl, s: Site, x = 0, y = 0, z = 0, ry = 0, sc = 1) {
    this.glow.add(t, this.L(s, x, y, z, ry, sc));
  }

  boxCol(s: Site, lx: number, lz: number, hw: number, hd: number, ry = 0, tag: ColliderTag = 'building', y1?: number) {
    const p = this.w(s, lx, lz);
    this.colliders.push({ kind: 'box', x: p.x, z: p.z, hw, hd, yaw: s.yaw + ry, tag, y1: y1 !== undefined ? s.y + y1 : undefined });
  }
  circleCol(s: Site, lx: number, lz: number, r: number, tag: ColliderTag = 'small') {
    const p = this.w(s, lx, lz);
    this.colliders.push({ kind: 'circle', x: p.x, z: p.z, r, tag });
  }

  /** Flat pad from (lx0..lx1, lz0..lz1) in site space; drawn as a slab. */
  pad(s: Site, lx0: number, lx1: number, lz0: number, lz1: number, surface: Surface, drivable: boolean, color: C = 'stone', draw = true) {
    const cx = (lx0 + lx1) / 2;
    const cz = (lz0 + lz1) / 2;
    const p = this.w(s, cx, cz);
    const hw = (lx1 - lx0) / 2;
    const hd = (lz1 - lz0) / 2;
    const pad: Pad = { id: this.uid('pad'), x: p.x, z: p.z, y: s.y, hw, hd, yaw: s.yaw, drivable, surface };
    this.pads.push(pad);
    this.terrainPads.push({ x: p.x, z: p.z, r: Math.hypot(hw, hd) + 1, y: s.y, blend: 14 });
    if (draw) this.lit.add(tpl([part(box(hw * 2, 0.7, hd * 2), color)]), this.L(s, cx, -0.3 + 0.05, cz));
    return pad;
  }

  location(s: Site, id: string, name: string, kind: LocationKind, blurb: string, r = 22, nameJa?: string, onFootOnly = false) {
    this.locations.push({ id, name, nameJa, kind, x: s.x, y: s.y, z: s.z, r, blurb, onFootOnly });
  }

  interact(s: Site, lx: number, lz: number, i: Omit<Interactable, 'x' | 'y' | 'z'>, ly = 1) {
    const p = this.w(s, lx, lz, ly);
    const it: Interactable = { ...i, x: p.x, y: p.y, z: p.z };
    this.interactables.push(it);
    return it;
  }

  npc(s: Site, lx: number, lz: number, ry: number, mode: NpcDef['mode'], name?: string, lines?: string[], path?: { x: number; z: number }[]) {
    const p = this.w(s, lx, lz);
    const id = `npc${this.npcSeq++}`;
    this.npcs.push({ id, x: p.x, z: p.z, yaw: s.yaw + ry, mode, name, lines, seed: this.npcSeq * 7 + Math.floor(Math.abs(p.x)), path: path?.map((q) => this.w(s, q.x, q.z)) });
    if (lines && lines.length) this.interact(s, lx, lz, { id: `${id}-talk`, r: 2.2, action: 'talk', label: name ?? 'Local', lines });
    return id;
  }

  sign(s: Site, text: string, lx: number, ly: number, lz: number, width: number, fg = '#3a2f2c', bg = '#fff6e3', ry = 0, glow = false, double = false) {
    const rect = this.atlas.text(text, fg, bg, { glow });
    this.atlas.quad(rect, this.L(s, lx, ly, lz, ry), width, undefined, glow, double);
  }

  /** A parked car on a pad (solid). */
  parkedCar(s: Site, lx: number, lz: number, ry: number, color: C) {
    const c = carTpls(color);
    this.add(c.body, s, lx, 0.05, lz, ry);
    this.addGlow(c.glow, s, lx, 0.05, lz, ry);
    this.boxCol(s, lx, lz, 0.95, 2.05, ry, 'car');
  }

  // ── Enterable building shell ─────────────────────────────────────────────
  /** Walls with a door gap on the front (+Z), an interior floor, a separate
   *  roof mesh (hidden while the player is inside) and window glow. */
  shell(s: Site, o: { cx: number; cz: number; w: number; d: number; h: number; wall: C; trim: C; roof: C; door?: number; windows?: boolean; roofStyle?: 'gable' | 'flat' }) {
    const { cx, cz, w, d, h } = o;
    const t = 0.25; // wall thickness
    const door = o.door ?? 1.6;
    const parts: THREE.BufferGeometry[] = [];
    // floor
    parts.push(part(box(w, 0.12, d), 'woodLight', M(cx, 0.08, cz)));
    // back + sides
    parts.push(part(box(w, h, t), o.wall, M(cx, h / 2, cz - d / 2)));
    parts.push(part(box(t, h, d), o.wall, M(cx - w / 2, h / 2, cz)));
    parts.push(part(box(t, h, d), o.wall, M(cx + w / 2, h / 2, cz)));
    // front split around the door (door at front centre)
    const side = (w - door) / 2;
    parts.push(part(box(side, h, t), o.wall, M(cx - w / 2 + side / 2, h / 2, cz + d / 2)));
    parts.push(part(box(side, h, t), o.wall, M(cx + w / 2 - side / 2, h / 2, cz + d / 2)));
    parts.push(part(box(door, h - 2.3, t), o.wall, M(cx, 2.3 + (h - 2.3) / 2, cz + d / 2)));
    // trims + plinth
    parts.push(part(box(w + 0.3, 0.3, d + 0.3), o.trim, M(cx, 0.15, cz)));
    parts.push(part(box(w + 0.1, 0.2, d + 0.1), o.trim, M(cx, h - 0.1, cz)));
    // door frame
    parts.push(part(box(0.15, 2.35, 0.35), o.trim, M(cx - door / 2, 1.17, cz + d / 2)));
    parts.push(part(box(0.15, 2.35, 0.35), o.trim, M(cx + door / 2, 1.17, cz + d / 2)));
    this.lit.add(tpl(parts), s.m);
    if (o.windows !== false) {
      const g: THREE.BufferGeometry[] = [];
      for (const k of [-1, 1]) g.push(part(box(Math.min(2.2, side * 0.6), 1.1, 0.05), '#ffd98a', M(cx + k * (door / 2 + side / 2), 1.6, cz + d / 2 + 0.14)));
      g.push(part(box(1.6, 0.9, 0.05), '#ffd98a', M(cx - w / 2 - 0.14, 1.7, cz, Math.PI / 2)));
      this.glow.add(tpl(g), s.m);
    }
    // roof: own mesh (one draw call) so it can hide while you're inside
    const roofParts: THREE.BufferGeometry[] = [];
    if (o.roofStyle === 'flat') {
      roofParts.push(part(box(w + 0.8, 0.35, d + 0.8), o.roof, M(cx, h + 0.17, cz)));
    } else {
      roofParts.push(part(gableRoof(w + 1, d + 1.1, Math.min(2.2, d * 0.35)), o.roof, M(cx, h, cz)));
      roofParts.push(part(box(w + 1, 0.2, d + 1.1), o.trim, M(cx, h + 0.05, cz)));
    }
    roofParts.push(part(box(w, 0.1, d), 'plaster', M(cx, h - 0.06, cz))); // ceiling
    const rt = tpl(roofParts);
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(rt.count * 3);
    const nor = new Float32Array(rt.count * 3);
    const v = new THREE.Vector3();
    const nm = new THREE.Matrix3().getNormalMatrix(s.m);
    for (let i = 0; i < rt.count; i++) {
      v.set(rt.pos[i * 3], rt.pos[i * 3 + 1], rt.pos[i * 3 + 2]).applyMatrix4(s.m);
      pos.set([v.x, v.y, v.z], i * 3);
      v.set(rt.nor[i * 3], rt.nor[i * 3 + 1], rt.nor[i * 3 + 2]).applyMatrix3(nm).normalize();
      nor.set([v.x, v.y, v.z], i * 3);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(rt.col, 3));
    g.computeBoundingSphere();
    const roof = new THREE.Mesh(g, VC_MAT);
    roof.castShadow = true;
    roof.receiveShadow = true;
    roof.matrixAutoUpdate = false;
    roof.name = 'roof';
    this.group.add(roof);
    const c = this.w(s, cx, cz);
    this.interiors.push({ box: { x: c.x, z: c.z, hw: w / 2, hd: d / 2, yaw: s.yaw }, roof });
    // colliders: walls
    this.boxCol(s, cx, cz - d / 2, w / 2 + 0.1, t / 2 + 0.05);
    this.boxCol(s, cx - w / 2, cz, t / 2 + 0.05, d / 2 + 0.1);
    this.boxCol(s, cx + w / 2, cz, t / 2 + 0.05, d / 2 + 0.1);
    this.boxCol(s, cx - w / 2 + side / 2, cz + d / 2, side / 2 + 0.05, t / 2 + 0.05);
    this.boxCol(s, cx + w / 2 - side / 2, cz + d / 2, side / 2 + 0.05, t / 2 + 0.05);
  }

  /** Shop interior: counter (with interactable), shelves. */
  counter(s: Site, lx: number, lz: number, w: number, color: C = 'woodDark') {
    this.add(tpl([part(box(w, 1.05, 0.7), color, M(0, 0.55, 0)), part(box(w + 0.1, 0.08, 0.8), 'woodLight', M(0, 1.1, 0)), part(box(0.5, 0.35, 0.4), '#3d4b5f', M(w * 0.3, 1.32, 0))]), s, lx, 0, lz);
    this.boxCol(s, lx, lz, w / 2, 0.4, 0, 'small');
  }
  shelves(s: Site, lx: number, lz: number, ry: number, len = 2.4, rnd: () => number = Math.random) {
    const p: THREE.BufferGeometry[] = [part(box(len, 1.8, 0.5), 'woodLight', M(0, 0.9, 0))];
    const goods: C[] = ['red', 'blue', 'amber', 'leafGreen', 'cream', 'balloonPink', 'neonCyan'];
    for (let r = 0; r < 3; r++) for (let k = 0; k < Math.floor(len / 0.3); k++) p.push(part(box(0.22, 0.28, 0.3), goods[Math.floor(rnd() * goods.length)], M(-len / 2 + 0.2 + k * 0.3, 0.5 + r * 0.55, 0.12)));
    this.add(tpl(p), s, lx, 0, lz, ry);
    this.boxCol(s, lx, lz, (Math.abs(Math.cos(ry)) * len) / 2 + 0.25, (Math.abs(Math.sin(ry)) * len) / 2 + 0.25, 0, 'small');
  }
  table(s: Site, lx: number, lz: number, chairs = 2) {
    const p: THREE.BufferGeometry[] = [part(cyl(0.55, 0.55, 0.06, 8), 'woodLight', M(0, 0.78, 0)), part(cyl(0.06, 0.08, 0.76, 5), 'black', M(0, 0.38, 0))];
    for (let k = 0; k < chairs; k++) {
      const a = (k / chairs) * Math.PI * 2;
      p.push(part(box(0.42, 0.45, 0.42), 'wood', M(Math.sin(a) * 0.85, 0.23, Math.cos(a) * 0.85)));
    }
    this.add(tpl(p), s, lx, 0, lz);
    this.circleCol(s, lx, lz, 0.7, 'small');
  }
  vending(s: Site, lx: number, lz: number, ry: number, body: C = '#eef2f6', label = 'Vending machine') {
    const v = vendingTpls(body);
    this.add(v.body, s, lx, 0, lz, ry);
    this.addGlow(v.glow, s, lx, 0, lz, ry);
    const off = this.rot(0, 0.9, ry);
    this.boxCol(s, lx, lz, 0.55, 0.42, ry, 'small');
    this.interact(s, lx + off.x, lz + off.z, { id: this.uid('vend'), r: 1.5, action: 'vending', label });
  }
  bench(s: Site, lx: number, lz: number, ry: number, label = 'Bench') {
    this.add(benchTpl(), s, lx, 0, lz, ry);
    this.boxCol(s, lx, lz, Math.abs(Math.cos(ry)) * 1 + Math.abs(Math.sin(ry)) * 0.3, Math.abs(Math.sin(ry)) * 1 + Math.abs(Math.cos(ry)) * 0.3, 0, 'small');
    const off = this.rot(0, 0.8, ry);
    this.interact(s, lx + off.x, lz + off.z, { id: this.uid('bench'), r: 1.4, action: 'rest', label }, 0.6);
  }
  rot(x: number, z: number, ry: number) {
    const c = Math.cos(ry);
    const sn = Math.sin(ry);
    return { x: x * c + z * sn, z: -x * sn + z * c };
  }

  // ── Places ───────────────────────────────────────────────────────────────

  /** Petrol station: canopy + 2 pumps by the road, an enterable shop behind. */
  fuelStation(s: Site, id: string, name: string, o: { brand?: string; color?: C; clerk?: string; lines?: string[]; nameJa?: string } = {}) {
    const color = o.color ?? 'red';
    this.pad(s, -13, 13, -14, 3.5, 'concrete', true, '#d9d4ca');
    // canopy over pumps (pumps at lz ≈ -2)
    const cp: THREE.BufferGeometry[] = [];
    for (const x of [-5.5, 5.5]) for (const z of [-4.5, 0.5]) cp.push(part(box(0.35, 4.6, 0.35), 'white', M(x, 2.3, z)));
    cp.push(part(box(14, 0.6, 7.5), 'white', M(0, 4.85, -2)));
    cp.push(part(box(14.1, 0.35, 7.6), color, M(0, 4.45, -2)));
    this.add(tpl(cp), s);
    this.glow.add(tpl([part(box(13.6, 0.05, 7.2), '#fffbe8', M(0, 4.5, -2))]), s.m);
    for (const x of [-5.5, 5.5]) for (const z of [-4.5, 0.5]) this.circleCol(s, x, z, 0.3, 'small');
    for (const x of [-2.6, 2.6]) {
      const pt = tpl([part(box(0.9, 1.6, 0.6), 'white', M(0, 0.8, 0)), part(box(0.92, 0.35, 0.62), color, M(0, 1.45, 0)), part(box(0.5, 0.35, 0.05), '#3d4b5f', M(0, 1.05, 0.31)), part(cyl(0.05, 0.05, 0.7, 4), 'black', M(0.5, 0.8, 0, 0, 1, 1, 1, 0.3))]);
      this.add(tpl([part(box(1.3, 0.2, 2.6), 'stone', M(0, 0.1, 0))]), s, x, 0, -2);
      this.add(pt, s, x, 0.2, -2);
      this.boxCol(s, x, -2, 0.55, 1.2, 0, 'small');
    }
    this.interact(s, -1.4, -2, { id: `${id}-pump1`, r: 2.4, action: 'refuel', label: 'Pump 1', fromBike: true, locationId: id });
    this.interact(s, 1.4, -2, { id: `${id}-pump2`, r: 2.4, action: 'refuel', label: 'Pump 2', fromBike: true, locationId: id });
    // shop
    this.shell(s, { cx: 0, cz: -10.5, w: 10, d: 6, h: 3.4, wall: '#f3efe6', trim: color, roof: 'roofGrey', roofStyle: 'flat' });
    this.sign(s, (o.brand ?? name).toUpperCase(), 0, 3.95, -7.3, 7, '#ffffff', typeof color === 'string' && color.startsWith('#') ? color : '#d9634f', 0, false);
    this.counter(s, 2.2, -11, 2.6);
    this.shelves(s, -3.2, -12.6, 0, 3);
    this.shelves(s, -1.0, -10.2, 0, 2.4);
    this.interact(s, 2.2, -10.2, { id: `${id}-counter`, r: 1.8, action: 'shop', label: `${name} counter`, locationId: id });
    this.npc(s, 2.2, -12, 0, 'work', o.clerk ?? 'Station clerk', o.lines ?? ['Fill up and ride safe!', 'Pump 1 and 2 are both open. Pay at the counter afterwards — kidding, it’s automatic.'], undefined);
    this.vending(s, 6, -7.6, 0, '#eef2f6', 'Drinks machine');
    // tall price sign by the road
    this.add(tpl([part(box(0.3, 6, 0.3), 'black', M(0, 3, 0)), part(box(2.4, 3, 0.4), color, M(0, 6.5, 0))]), s, -11.5, 0, 2.2);
    this.sign(s, o.brand ?? name, -11.5, 7.2, 2.42, 2.1, '#ffffff', '#2b2a2e', 0, true, true);
    this.circleCol(s, -11.5, 2.2, 0.3, 'small');
    this.location(s, id, name, 'fuel', 'Refuel your bike at the pumps; snacks and drinks inside.', 24, o.nameJa);
  }

  /** Café: enterable, with terrace tables, barista and regulars. */
  cafe(s: Site, id: string, name: string, o: { wall?: C; accent?: C; nameJa?: string; barista?: string; lines?: string[]; regular?: string; regularLines?: string[] } = {}) {
    const wall = o.wall ?? '#f6d7c3';
    const accent = o.accent ?? 'vermilion';
    this.pad(s, -9, 9, -11, 2.5, 'wood', false, 'woodLight');
    this.pad(s, -9, 9, 2.5, 4.8, 'concrete', true, '#d9d4ca');
    this.shell(s, { cx: 0, cz: -6.5, w: 11, d: 7.5, h: 3.6, wall, trim: 'woodDark', roof: 'roofRed' });
    this.sign(s, name, 0, 4.2, -2.6, 6, '#fff6e3', '#6e4a36');
    // awning
    const aw: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) aw.push(part(box(11 / 9, 0.08, 1.5), i % 2 ? accent : 'cream', M(-5.5 + (i + 0.5) * (11 / 9), 2.75, -1.95, 0, 1, 1, 1, 0.35)));
    this.add(tpl(aw), s);
    this.counter(s, -2.5, -8.6, 3.2, 'wood');
    this.add(tpl([part(box(1.6, 0.6, 0.5), '#c9c3b8', M(0, 1.42, 0)), part(cyl(0.12, 0.12, 0.3, 6), 'black', M(0.4, 1.85, 0))]), s, -3.1, 0, -9.9);
    this.interact(s, -2.5, -7.8, { id: `${id}-counter`, r: 1.8, action: 'shop', label: `${name} counter`, locationId: id });
    this.npc(s, -2.5, -9.6, 0, 'work', o.barista ?? 'Barista', o.lines ?? ['Welcome! Riders get the window seat.', 'Try the hand-drip — it pairs nicely with a mountain view.']);
    this.table(s, 2.2, -7.5);
    this.table(s, 3.6, -5.0);
    this.npc(s, 3.2, -7.5, Math.PI / 2, 'sit', o.regular ?? 'Regular', o.regularLines ?? ['I come here every morning on my scooter.', 'There is a hidden lookout up the old path behind the shrine. Try it on foot.']);
    // terrace
    this.table(s, -5.5, 0.2, 3);
    this.table(s, 5.5, 0.2, 3);
    this.bench(s, 3.4, -1.2, Math.PI, 'Terrace bench');
    this.location(s, id, name, 'cafe', 'A cozy rider café. Snacks give a small boost.', 22, o.nameJa);
  }

  /** Workshop: roll-up door, lift, tool wall; service + upgrades. */
  workshop(s: Site, id: string, name: string, o: { mechanic?: string; lines?: string[]; nameJa?: string } = {}) {
    this.pad(s, -11, 11, -14, 3.5, 'concrete', true, '#cfcac0');
    const w = 12;
    const d = 9;
    const h = 5;
    const cz = -8.5;
    const p: THREE.BufferGeometry[] = [];
    p.push(part(box(w, h, 0.3), '#9aa3ad', M(0, h / 2, cz - d / 2)));
    p.push(part(box(0.3, h, d), '#9aa3ad', M(-w / 2, h / 2, cz)));
    p.push(part(box(0.3, h, d), '#9aa3ad', M(w / 2, h / 2, cz)));
    p.push(part(box(w, 1.0, 0.3), '#9aa3ad', M(0, h - 0.5, cz + d / 2)));
    p.push(part(box(w + 0.6, 0.5, d + 0.6), '#5d6470', M(0, h + 0.25, cz)));
    p.push(part(box(w - 1, 0.8, 0.2), '#d9d4ca', M(0, h - 0.4, cz + d / 2 + 0.05))); // rolled door
    // lift
    p.push(part(box(1.2, 0.5, 3), 'red', M(-2.5, 0.25, cz + 0.5)));
    // tool wall + bench
    p.push(part(box(4, 2, 0.1), '#3d4b5f', M(2.5, 2.2, cz - d / 2 + 0.2)));
    for (let k = 0; k < 8; k++) p.push(part(box(0.12, 0.5, 0.06), k % 2 ? 'amber' : 'white', M(1 + k * 0.4, 2.3, cz - d / 2 + 0.28)));
    p.push(part(box(4, 0.9, 0.8), 'woodDark', M(2.5, 0.45, cz - d / 2 + 0.6)));
    // tyre stack
    for (let k = 0; k < 4; k++) p.push(part(cyl(0.45, 0.45, 0.25, 8), 'black', M(w / 2 - 1, 0.13 + k * 0.26, cz + 2.8)));
    this.add(tpl(p), s);
    this.glow.add(tpl([part(box(w - 1, 0.06, 0.4), '#f4fbff', M(0, h - 0.1, cz))]), s.m);
    this.boxCol(s, 0, cz - d / 2, w / 2, 0.25);
    this.boxCol(s, -w / 2, cz, 0.25, d / 2);
    this.boxCol(s, w / 2, cz, 0.25, d / 2);
    this.boxCol(s, 2.5, cz - d / 2 + 0.6, 2, 0.45, 0, 'small');
    this.circleCol(s, w / 2 - 1, cz + 2.8, 0.5, 'small');
    this.sign(s, name.toUpperCase(), 0, h + 0.9, cz + d / 2 + 0.2, 7, '#ffffff', '#3a2f2c');
    this.interact(s, 0, cz + 1.5, { id: `${id}-service`, r: 4.5, action: 'service', label: `${name}`, fromBike: true, locationId: id });
    this.npc(s, 2.5, cz - 2.4, 0, 'work', o.mechanic ?? 'Mechanic', o.lines ?? ['Bring her in — I can fix scratches, dents and wobbly bars.', 'Upgrades make a real difference. Brakes first, I always say.']);
    this.location(s, id, name, 'workshop', 'Repair damage and buy upgrades.', 24, o.nameJa);
  }

  /** Viewpoint: gravel car park, wooden deck with railing, telescope and benches. */
  viewpoint(s: Site, id: string, name: string, o: { nameJa?: string; board?: string[]; deckDepth?: number } = {}) {
    // site faces the road; the view is behind (−Z)
    this.pad(s, -8, 8, -4, 3, 'gravel', true, '#cbbd9f');
    const dd = o.deckDepth ?? 6;
    this.pad(s, -6, 6, -4 - dd, -4, 'wood', false, 'woodLight');
    const rail: THREE.BufferGeometry[] = [];
    for (let x = -6; x <= 6.01; x += 1.5) rail.push(part(box(0.12, 1.0, 0.12), 'woodDark', M(x, 0.55, -4 - dd)));
    rail.push(part(box(12.2, 0.1, 0.12), 'woodDark', M(0, 1.05, -4 - dd)));
    for (const sx of [-6, 6]) {
      for (let z = -4; z >= -4 - dd; z -= 1.5) rail.push(part(box(0.12, 1.0, 0.12), 'woodDark', M(sx, 0.55, z)));
      rail.push(part(box(0.12, 0.1, dd), 'woodDark', M(sx, 1.05, -4 - dd / 2)));
    }
    this.add(tpl(rail), s);
    this.boxCol(s, 0, -4 - dd, 6.2, 0.15, 0, 'fence');
    this.boxCol(s, -6, -4 - dd / 2, 0.15, dd / 2, 0, 'fence');
    this.boxCol(s, 6, -4 - dd / 2, 0.15, dd / 2, 0, 'fence');
    // telescope
    this.add(tpl([part(cyl(0.08, 0.12, 1.1, 5), '#5d6470', M(0, 0.55, 0)), part(cyl(0.12, 0.16, 0.7, 6), 'blue', M(0, 1.25, 0.1, 0, 1, 1, 1, Math.PI / 2 - 0.2))]), s, 2.5, 0, -3 - dd);
    this.circleCol(s, 2.5, -3 - dd, 0.25, 'small');
    this.interact(s, 2.5, -2.2 - dd, { id: `${id}-scope`, r: 1.6, action: 'photo', label: 'Telescope', locationId: id });
    this.bench(s, -2.5, -2.8 - dd, Math.PI, 'Viewpoint bench');
    // info board
    this.add(tpl([part(box(0.12, 1.3, 0.12), 'woodDark', M(-0.6, 0.65, 0)), part(box(0.12, 1.3, 0.12), 'woodDark', M(0.6, 0.65, 0)), part(box(1.6, 1.0, 0.1), 'woodLight', M(0, 1.5, 0))]), s, -6.8, 0, -1.5, Math.PI / 2);
    this.boxCol(s, -6.8, -1.5, 0.15, 0.85, 0, 'small');
    this.interact(s, -5.9, -1.5, { id: `${id}-board`, r: 1.6, action: 'read', label: `${name} board`, lines: o.board ?? [`${name}.`, 'Riders stop here to watch the light change over the valley.'] });
    this.location(s, id, name, 'viewpoint', 'A scenic stop. Stand at the rail for the best photo.', 22, o.nameJa);
  }

  /** Rest area: car park, toilets, vending row, picnic tables, map board. */
  restArea(s: Site, id: string, name: string, o: { nameJa?: string; lines?: string[] } = {}) {
    this.pad(s, -16, 16, -16, 3.5, 'asphalt', true, '#8a8a92');
    // parking lines
    const ln: THREE.BufferGeometry[] = [];
    for (let k = -5; k <= 5; k++) ln.push(part(box(0.12, 0.02, 4.6), 'lineWhite', M(k * 2.6, 0.07, -1.6)));
    this.add(tpl(ln), s);
    this.parkedCar(s, -6.5, -1.6, 0, 'blue');
    this.parkedCar(s, 5.2, -1.6, Math.PI, 'cream');
    // toilet / rest building
    this.shell(s, { cx: -8, cz: -11.5, w: 8, d: 5, h: 3.2, wall: '#e9e3d6', trim: 'woodDark', roof: 'roofTeal' });
    this.sign(s, `${name}`, -8, 3.7, -8.85, 5, '#ffffff', '#5aa6a0');
    // inside: a waiting bench, a drinks machine and a road-map board
    this.bench(s, -9.5, -13.3, 0, 'Waiting room bench');
    this.vending(s, -5.2, -13.4, 0, '#f2c14e', 'Hot drinks machine');
    this.add(tpl([part(box(2.4, 1.4, 0.08), 'woodLight', M(0, 1.6, 0)), part(box(2.2, 1.2, 0.02), '#d8e8c8', M(0, 1.6, 0.05))]), s, -11.4, 0, -10.2, Math.PI / 2);
    this.interact(s, -10.9, -10.2, { id: this.uid('map'), r: 1.6, action: 'read', label: 'Road map', lines: [`${name} · road map`, 'Every named place on this map counts towards MAP EXPLORED. Press Tab to see what you have found.'] });
    for (let k = 0; k < 3; k++) this.vending(s, 2 + k * 1.3, -12.6, 0, k === 1 ? '#f2c14e' : '#eef2f6');
    this.table(s, 9, -11, 4);
    this.table(s, 12.5, -8, 4);
    this.bench(s, 9.5, -14.5, 0, 'Picnic bench');
    this.npc(s, 11, -11, -Math.PI / 2, 'sit', 'Touring couple', o.lines ?? ['We do this loop every autumn.', 'If you go round the whole loop, every road counts towards the map.']);
    this.location(s, id, name, 'rest', 'Park up, stretch your legs, grab a drink.', 26, o.nameJa);
  }

  /** Small shrine with torii, steps, bell and lanterns. */
  shrine(s: Site, id: string, name: string, o: { nameJa?: string; keeper?: string; lines?: string[] } = {}) {
    this.pad(s, -5, 5, -3, 3, 'gravel', true, '#cbbd9f');
    this.pad(s, -6, 6, -15, -3, 'gravel', false, '#d8ccb0');
    this.add(toriiTpl(6, 5.5), s, 0, 0, -3.5);
    this.circleCol(s, -2.6, -3.5, 0.35, 'small');
    this.circleCol(s, 2.6, -3.5, 0.35, 'small');
    this.add(shrineTpl(), s, 0, 0, -11, 0, 0.8);
    this.boxCol(s, 0, -11.5, 2.6, 2.3);
    for (const x of [-2.5, 2.5]) {
      this.add(stoneLanternTpl(), s, x, 0, -7);
      this.circleCol(s, x, -7, 0.4, 'small');
    }
    this.interact(s, 0, -8.6, { id: `${id}-bell`, r: 1.8, action: 'pray', label: 'Shrine bell', locationId: id });
    if (o.keeper !== undefined || o.lines) this.npc(s, 3.8, -9, -Math.PI / 2, 'work', o.keeper ?? 'Shrine keeper', o.lines ?? ['Ring the bell and the road will be kind to you.']);
    this.location(s, id, name, 'shrine', 'A quiet shrine. Ring the bell for luck.', 18, o.nameJa);
  }

  /** Roadside store (konbini / general store): enterable. */
  store(s: Site, id: string, name: string, o: { color?: C; clerk?: string; lines?: string[]; nameJa?: string } = {}) {
    const color = o.color ?? 'leafGreen';
    this.pad(s, -9, 9, -12, 3, 'asphalt', true, '#8a8a92');
    this.shell(s, { cx: 0, cz: -8, w: 12, d: 7, h: 3.5, wall: '#f6f3ea', trim: color, roof: 'roofGrey', roofStyle: 'flat' });
    this.glow.add(tpl([part(box(12.2, 0.6, 0.1), color, M(0, 3.25, -4.4))]), s.m);
    this.sign(s, name, 0, 3.25, -4.32, 5.5, '#ffffff', '#2b2a2e', 0, true);
    this.shelves(s, -3.5, -10.6, 0, 3.6);
    this.shelves(s, -3.5, -8.0, 0, 3.6);
    this.counter(s, 3.2, -7.6, 2.6);
    this.interact(s, 3.2, -6.8, { id: `${id}-counter`, r: 1.8, action: 'shop', label: `${name} till`, locationId: id });
    this.npc(s, 3.2, -8.6, 0, 'work', o.clerk ?? 'Shopkeeper', o.lines ?? ['Irasshaimase! Onigiri are fresh this morning.']);
    this.vending(s, 6.8, -4.1, 0);
    this.location(s, id, name, 'shop', 'Snacks, drinks and local gossip.', 22, o.nameJa);
  }

  /** Wooden cabin with porch and fire pit. */
  cabin(s: Site, id: string, name: string, o: { lines?: string[]; owner?: string } = {}) {
    this.pad(s, -7, 7, -12, 2.5, 'dirt', true, 'dirt');
    this.shell(s, { cx: 0, cz: -7.5, w: 8, d: 6, h: 3, wall: 'wood', trim: 'woodDark', roof: 'roofGrey' });
    const p: THREE.BufferGeometry[] = [part(box(8.4, 0.2, 2), 'woodLight', M(0, 0.12, -3.5))];
    for (const x of [-4, 4]) p.push(part(box(0.2, 3, 0.2), 'woodDark', M(x, 1.5, -2.6)));
    p.push(part(box(8.6, 0.2, 2.4), 'roofGrey', M(0, 3.05, -3.3, 0, 1, 1, 1, 0.25)));
    this.add(tpl(p), s);
    this.circleCol(s, -4, -2.6, 0.2, 'small');
    this.circleCol(s, 4, -2.6, 0.2, 'small');
    // fire pit + logs
    const fp: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 8; k++) fp.push(part(ico(0.25), 'rock', M(Math.cos(k) * 0.8, 0.15, Math.sin(k) * 0.8)));
    fp.push(part(cone(0.4, 0.7, 5), 'amber', M(0, 0.4, 0)));
    this.add(tpl(fp), s, 4.5, 0, 0.2);
    this.circleCol(s, 4.5, 0.2, 0.9, 'small');
    this.bench(s, 4.5, -1.6, 0, 'Log bench');
    this.table(s, -1.5, -8.5, 2);
    this.add(tpl([part(box(1.8, 0.5, 0.9), 'woodLight', M(0, 0.25, 0)), part(box(1.8, 0.15, 0.9), 'cream', M(0, 0.55, 0))]), s, 2.4, 0, -9.6);
    this.boxCol(s, 2.4, -9.6, 0.95, 0.5, 0, 'small');
    this.npc(s, 2.2, 0.8, Math.PI, 'idle', o.owner ?? 'Cabin owner', o.lines ?? ['Long way out here. Make yourself at home.']);
    this.location(s, id, name, 'cabin', 'A quiet cabin off the road.', 18);
  }

  /** Simple decorative house (solid, not enterable). */
  house(s: Site, lx: number, lz: number, ry: number, w: number, d: number, h: number, wall: C, roof: C) {
    const p: THREE.BufferGeometry[] = [part(box(w, h, d), wall, M(0, h / 2, 0)), part(gableRoof(w + 0.8, d + 0.9, Math.min(2.4, d * 0.4)), roof, M(0, h, 0)), part(box(1, 2, 0.1), 'woodDark', M(w * 0.2, 1, d / 2 + 0.05))];
    this.add(tpl(p), s, lx, 0, lz, ry);
    this.glow.add(tpl([part(box(1.1, 0.9, 0.05), '#ffd98a', M(-w * 0.2, 1.6, d / 2 + 0.04))]), this.L(s, lx, 0, lz, ry));
    const hw = Math.abs(Math.cos(ry)) * w * 0.5 + Math.abs(Math.sin(ry)) * d * 0.5;
    const hd = Math.abs(Math.sin(ry)) * w * 0.5 + Math.abs(Math.cos(ry)) * d * 0.5;
    this.boxCol(s, lx, lz, hw, hd);
  }

  /** A tree collider helper (for trees placed near roads / pads). */
  treeCol(x: number, z: number, r = 0.45) {
    this.colliders.push({ kind: 'circle', x, z, r, tag: 'tree' });
  }

  /** Low blob shrub (decorative, not solid). */
  shrub(s: Site, lx: number, lz: number, color: C = 'leafGreen', r = 0.8) {
    this.add(tpl([part(blob(r, 0, 9, 0.18), color, M(0, r * 0.6, 0))]), s, lx, 0, lz);
  }

  build() {
    this.group.add(this.lit.build());
    this.group.add(this.glow.build());
  }
}
