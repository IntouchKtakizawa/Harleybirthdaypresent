// Coastal Town (海辺の町) — a ~2.7 km loop around Minato Bay. The road rings a
// sheltered turquoise bay: the north shore is a little fishing town (quay
// promenade, fish market, harbour with a pier and moored boats, a seaside
// café), the hills east and west carry the overlook, the rest area and the
// workshop, and the south side crosses the bay mouth on the white Shirasagi
// Bridge between Shirahama beach and the lighthouse headland.
//
// Water is real terrain below y=0 (the low-poly ocean floats at 0); `water()`
// reads the terrain, and the barrier flags are computed from the same water
// test, so rails, sea walls and physics always agree.
import * as THREE from 'three';
import { Track, starLoop } from '../Track';
import { buildTerrain, fbm, groves, scatter } from '../terrain';
import { col, GLOW_MAT } from '../../style/lowpoly';
import { ChunkBatch, M, part, tpl, tplGeometry, type Tpl } from '../lowpoly/batch';
import { SignAtlas } from '../lowpoly/signs';
import { lowPolyOcean } from '../lowpoly/ocean';
import { addRocks, addTrees, box, cloudLayer, CLOUD_MAT, cone, cyl, gableRoof, glowMaterial, hokoraTpl, ico, mountainRing, paperLanternTpls } from '../lowpoly/kit';
import { dressRoad, qualityScale, seeded, cloudRing } from '../worlds/common';
import type { Quality } from '../../save';
import type { BuiltMap, ActivityDef, SecretDef, Pad } from './types';
import { MapKit, type Site } from './places';
import { roadTrial, slalom } from './util';
import { alongDist, angDist, archBridge, bollardTpl, fishingBoatTpl, fracAtAngle, gauss, innerSign, lerp, parasolTpl, pier, quayClutterTpl, railSide, rowBoatTpl, runs, sstep, steppingPath, wallSide, waterReach } from './coast/shore';

let glowMat: THREE.MeshBasicMaterial | null = null;

const DEG = Math.PI / 180;
const SOUTH = Math.PI / 2; // +z: the bay mouth and the bridge
const NORTH = -Math.PI / 2; // −z: the town
const HEAD = SOUTH - 0.78; // lighthouse headland (south-east)
const R0 = 390;
const HARM: [number, number, number][] = [
  [80, 2, Math.PI / 2],
  [16, 5, 0.7],
  [7, 9, 1.9],
];
const rRoad = (th: number) => {
  let r = R0;
  for (const [a, f, p] of HARM) r += a * Math.sin(f * th + p);
  return r;
};
const roadY = (th: number) => {
  const dS = angDist(th, SOUTH);
  const dN = angDist(th, NORTH);
  const m = Math.min(dS, dN);
  let y = 3 + 12 * sstep(m, 0.45, 1.25) + 1.4 * Math.sin(5 * th + 0.5) * sstep(m, 0.5, 1.0);
  if (dS < 0.3) y += 6.5 * (0.5 + 0.5 * Math.cos((Math.PI * dS) / 0.3));
  return y;
};
/** Land between the road and the bay (metres, radial). Negative = water reaches past the road. */
const mIn = (th: number) => {
  let m = 105;
  m = lerp(m, 12, 1 - sstep(angDist(th, NORTH), 0.55, 0.8));
  m = lerp(m, -45, 1 - sstep(angDist(th, SOUTH), 0.12, 0.24));
  return m;
};
/** Land between the road and the open sea. Huge in the north (no sea there). */
const mOut = (th: number) => {
  const dS = angDist(th, SOUTH);
  let m = 46 + 150 * gauss(angDist(th, HEAD), 0.16);
  m = lerp(m, -45, 1 - sstep(dS, 0.1, 0.22));
  return m + 1200 * sstep(dS, 0.95, 1.45);
};
function landH(x: number, z: number, th: number, rho: number, rr: number) {
  const out = rho - rr;
  const y0 = roadY(th) - 0.4;
  const inland = sstep(angDist(th, SOUTH), 0.95, 1.45);
  const n = fbm(x / 160, z / 160, 4, 5) - 0.5;
  if (out >= 0) {
    const head = gauss(angDist(th, HEAD), 0.16);
    // the town sits on a gentle terrace before the hill rises
    const town = 1 - sstep(angDist(th, NORTH), 0.65, 0.95);
    const rise = Math.min(out, 420) * 0.26 * inland * lerp(1, sstep(out, 25, 110), town);
    return y0 + rise + 1.4 * town * sstep(out, 6, 16) + n * 16 * sstep(out, 15, 100) * (1 - town * 0.7) + head * 8 * sstep(out, 10, 60);
  }
  return y0 + n * 10 * sstep(-out, 20, 70);
}
function natural(x: number, z: number) {
  const th = Math.atan2(z, x);
  const rho = Math.hypot(x, z);
  const rr = rRoad(th);
  const s = Math.max(rr - rho - mIn(th), rho - rr - mOut(th));
  if (s > 0) return -0.9 - Math.min(9, s * 0.2);
  const lh = landH(x, z, th, rho, rr);
  const cliff = gauss(angDist(th, HEAD), 0.16) * sstep(rho - rr, 30, 80);
  const bw = lerp(10 + Math.max(0, lh) * 1.4, 5, cliff);
  return lerp(0.35, lh, sstep(-s, 0, bw));
}

function seasideHouse(seed: number): Tpl {
  let s = seed * 7919 + 17;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const walls = ['#f6efe3', '#a9d3cf', '#f0c9a8', '#c7b8e0', '#fff6e3', '#8fa7c9'];
  const roofs = ['roofRed', 'roofBlue', 'roofTeal', '#e98a6b'] as const;
  const w = 5 + rnd() * 2.5;
  const d = 4.5 + rnd() * 2;
  const h = 3 + (rnd() < 0.4 ? 2.6 : 0);
  const wall = walls[Math.floor(rnd() * walls.length)];
  const roof = roofs[Math.floor(rnd() * roofs.length)];
  const p: THREE.BufferGeometry[] = [];
  p.push(part(box(w + 0.4, 2.8, d + 0.4), 'stone', M(0, -1.0, 0)));
  p.push(part(box(w, h, d), wall, M(0, 0.4 + h / 2, 0)));
  p.push(part(gableRoof(w + 0.8, d + 1.0, 1.6), roof, M(0, 0.4 + h, 0)));
  p.push(part(box(1.0, 1.9, 0.08), 'woodDark', M(-w * 0.2, 1.35, d / 2 + 0.04)));
  for (const x of [w * 0.15, w * 0.35]) p.push(part(box(0.8, 0.8, 0.06), '#bfe3f2', M(x, 2.0, d / 2 + 0.04)));
  if (h > 4) for (const x of [-w * 0.25, w * 0.25]) p.push(part(box(0.8, 0.8, 0.06), '#bfe3f2', M(x, 4.4, d / 2 + 0.04)));
  if (rnd() < 0.6) p.push(part(box(w * 0.5, 0.08, 1.0), roof, M(-w * 0.2, 2.6, d / 2 + 0.5, 0, 1, 1, 1, 0.3)));
  return tpl(p);
}

export function build(q: Quality): BuiltMap {
  const rnd = seeded(3131);
  const qs = qualityScale(q);
  const pts = starLoop(220, R0, HARM, roadY);
  const track = new Track(pts, 4.4, 1.4);
  const hw = track.halfWidth;
  const L = track.length;
  const n = track.count;
  const group = new THREE.Group();
  const F = (deg: number) => fracAtAngle(track, deg * DEG);
  const IN = (frac: number) => innerSign(track, Math.floor(frac * n) % n);
  const OUT = (frac: number) => -IN(frac) as -1 | 1;
  const thAt = (i: number) => Math.atan2(track.samples[i].p.z, track.samples[i].p.x);

  const BR = F(90);
  const HALF = 76;
  const alongBridge = (f: number) => alongDist(track, f, BR);

  const { group: roadG, roadMat } = dressRoad(track, 'coast', { color: '#c9cf94', width: 1.5 }, '#b49a74', { skirtSkip: (f) => alongBridge(f) < HALF - 2 });
  group.add(roadG);

  const atlas = SignAtlas.forWorld('coast');
  const kit = new MapKit(group, atlas, [track]);
  if (!glowMat) glowMat = glowMaterial();
  const glow = new ChunkBatch(400, glowMat, { castShadow: false, receiveShadow: false, name: 'glow' });
  const lit = kit.lit;

  // gaps in the barrier (place entrances) and helpers
  const gaps: { f0: number; f1: number; side: -1 | 1 }[] = [];
  const gap = (s: Site, halfAlong: number) => gaps.push({ f0: s.frac - halfAlong / L, f1: s.frac + halfAlong / L, side: s.side });
  const inGap = (i: number, side: -1 | 1) => {
    const f = i / n;
    return gaps.some((g) => g.side === side && alongDist(track, f, (g.f0 + g.f1) / 2) < ((g.f1 - g.f0) / 2) * L);
  };
  const jaOf = (id: string, ja: string) => {
    const l = kit.locations.find((x) => x.id === id);
    if (l) l.nameJa = ja;
  };
  /** Build a place over water: no terrain flattening, tall plinths under its pads. */
  const overWater = (fn: () => void, plinth = '#d9d3c8') => {
    const tp = kit.terrainPads.length;
    const pp = kit.pads.length;
    fn();
    kit.terrainPads.length = tp;
    for (const p of kit.pads.slice(pp)) {
      if (p.r !== undefined) continue;
      const h = p.y + 4.2;
      lit.add(tpl([part(box((p.hw ?? 1) * 2 + 0.2, h, (p.hd ?? 1) * 2 + 0.2), plinth)]), M(p.x, p.y - 0.25 - h / 2, p.z, p.yaw ?? 0));
    }
  };

  // ── Places (declared before the terrain: their pads flatten it) ──────────
  const fRest = F(12);
  const rest = kit.siteFor('restArea', 0, fRest, OUT(fRest));
  kit.restArea(rest, 'cape-rest', 'Cape Road Rest Area', { nameJa: '岬の休憩所', lines: ['We drove up from the city just for the grilled squid in town.', 'The lighthouse path starts at the little lay-by down the hill. Bikes stay on the road, though!'] });
  gap(rest, 15);

  const fView = F(-24);
  const view = kit.siteFor('viewpoint', 0, fView, IN(fView));
  kit.viewpoint(view, 'bay-overlook', 'Bay Overlook', { nameJa: '湾の展望台', deckDepth: 7, board: ['Bay Overlook · 湾の展望台', 'Below you: Minato harbour, the fish market and the white Shirasagi Bridge across the bay mouth.', 'At sunset the whole bay turns gold.'] });
  gap(view, 7);

  const fFuel = F(66);
  const fuel = kit.siteFor('fuelStation', 0, fFuel, IN(fFuel));
  kit.fuelStation(fuel, 'shiokaze-fuel', 'Shiokaze Fuel', { brand: 'SHIOKAZE', color: '#2f8fb0', clerk: 'Mr. Hamada', lines: ['Sea breeze and a full tank — best combination there is.', 'Cross the white bridge slowly once. The view of the bay from the top is worth it.'] });
  jaOf('shiokaze-fuel', '潮風スタンド');
  gap(fuel, 12);

  const fNami = F(122);
  const nami = kit.siteFor('cafe', 0, fNami, OUT(fNami));
  kit.cafe(nami, 'cafe-nami', 'Beach Café Nami', { nameJa: '浜カフェ なみ', wall: '#e8f6f2', accent: '#5aa6a0', barista: 'Nami', lines: ['Shaved ice, iced coffee, or both? Both. Always both.', 'Old Gen at the fish market sends me fresh catch when somebody fast brings it over.'], regular: 'Surfer Taku', regularLines: ['Waves are tiny in the bay, but out past the bridge they get fun.', 'Somebody hid a charm by the lifeguard tower. Kids look for it every summer.'] });
  gap(nami, 8);

  const fShop = F(172);
  const shop = kit.siteFor('workshop', 0, fShop, OUT(fShop));
  kit.workshop(shop, 'minato-motors', 'Minato Motors', { mechanic: 'Ken the mechanic', lines: ['Salt air eats chains for breakfast. Let me give yours a look.', 'Brakes, tyres, suspension — I keep the fishermen’s scooters alive, I can do yours.'] });
  jaOf('minato-motors', '港モータース');
  gap(shop, 10);

  const fShrine = F(-158);
  const shrine = kit.siteFor('shrine', 0, fShrine, IN(fShrine));
  kit.shrine(shrine, 'ebisu-shrine', 'Ebisu Shrine', { nameJa: '恵比寿神社', keeper: 'Priest Okada', lines: ['Ebisu watches over the fishermen. Ring the bell for a safe ride.', 'Behind the hall there is an old offering stone. People leave little things there.'] });
  gap(shrine, 5);

  const fMart = F(-92);
  const mart = kit.siteFor('store', 0, fMart, OUT(fMart));
  kit.store(mart, 'minato-mart', 'Minato Mart', { color: '#2f8fb0', clerk: 'Yui', nameJa: 'みなとマート', lines: ['Irasshaimase! Ice, bait, onigiri — the fishermen’s holy trinity.', 'The fish market always runs out of ice by noon. If you’re quick, take them a bag!'] });
  gap(mart, 8);

  // town places on the quay (over water: no terrain flattening)
  const fCafe = F(-82);
  const ucafe = kit.siteFor('cafe', 0, fCafe, IN(fCafe));
  overWater(() => kit.cafe(ucafe, 'umineko-cafe', 'Umineko Café', { nameJa: 'うみねこカフェ', wall: '#fff6e3', accent: '#2f8fb0', barista: 'Mio', lines: ['Welcome! Grab the terrace — the gulls only steal from tourists.', 'Mart’s rice balls with our coffee? Bring a box over and lunch is on me.'], regular: 'Grandpa Tatsuo', regularLines: ['Fifty years I fished this bay. Now I just watch it.', 'Walk to the end of the harbour pier. Old fishermen leave a charm there for luck.'] }));
  gap(ucafe, 8);

  const fHarb = F(-103);
  const harb = kit.site(0, fHarb, IN(fHarb), 3 - 0.4);
  const fFish = F(-117);
  const fish = kit.site(0, fFish, IN(fFish), 3 - 0.4);
  gap(harb, 13);
  gap(fish, 11);
  const apron = (s: Site, x0: number, x1: number, z0: number, color: string) => {
    overWater(() => kit.pad(s, x0, x1, z0, 3, 'concrete', true, color));
  };
  apron(harb, -14, 14, -18, '#cfcac0');
  apron(fish, -12, 12, -19, '#d9d4ca');

  // lighthouse lay-by + footpath to the headland
  const fLay = F(37);
  const lay = kit.site(0, fLay, OUT(fLay), 3.5 - 0.4);
  kit.pad(lay, -7, 7, -6, 3.5, 'gravel', true, '#cbbd9f');
  gap(lay, 6);
  const lhR = rRoad(HEAD) + 104;
  const lhx = Math.cos(HEAD) * lhR;
  const lhz = Math.sin(HEAD) * lhR;
  const lhy = natural(lhx, lhz) + 0.2;
  kit.terrainPads.push({ x: lhx, z: lhz, r: 12, y: lhy, blend: 10 });
  const trail: { x: number; z: number }[] = [];
  {
    const a = kit.w(lay, 0, -6.5);
    trail.push({ x: a.x, z: a.z });
    const mid = { x: lerp(a.x, lhx, 0.5) + 10, z: lerp(a.z, lhz, 0.5) - 6 };
    trail.push(mid, { x: lhx - (lhx - mid.x) * 0.12, z: lhz - (lhz - mid.z) * 0.12 });
  }
  const segDist = (x: number, z: number) => {
    let d = Infinity;
    for (let k = 0; k < trail.length - 1; k++) {
      const a = trail[k];
      const b = trail[k + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const t = THREE.MathUtils.clamp(((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz), 0, 1);
      d = Math.min(d, Math.hypot(x - a.x - abx * t, z - a.z - abz * t));
    }
    return d;
  };

  // town houses (outer side) and level plots
  const houses: { frac: number; lat: number; seed: number; yaw: number }[] = [];
  const nh = Math.round(16 * Math.max(0.8, qs));
  for (let row = 0; row < 3; row++) {
    for (let k = 0; k < nh; k++) {
      const th = (-131 + ((k + (row % 2) * 0.5) / nh) * 78) * DEG;
      const f = fracAtAngle(track, th);
      if (alongDist(track, f, fMart) < (row === 0 ? 17 : 14)) continue;
      if (row > 0 && rnd() < 0.25) continue;
      houses.push({ frac: f, lat: hw + 10.5 + row * 10 + rnd() * 1.5, seed: 40 + k + row * 31, yaw: (rnd() - 0.5) * 0.2 });
    }
  }
  for (let k = 0; k < Math.round(10 * Math.max(0.6, qs)); k++) {
    const f = fracAtAngle(track, (-126 + k * 7.5 + rnd() * 3) * DEG);
    houses.push({ frac: f, lat: hw + 44 + rnd() * 18, seed: 90 + k, yaw: (rnd() - 0.5) * 0.4 });
  }
  const housePos = houses.map((h) => {
    const fr = track.frameAt(h.frac);
    const side = OUT(h.frac);
    const x = fr.p.x + fr.r.x * side * h.lat;
    const z = fr.p.z + fr.r.z * side * h.lat;
    const yaw = Math.atan2(-fr.r.x * side, -fr.r.z * side) + h.yaw;
    const y = Math.max(fr.p.y, natural(x, z)) + (h.lat > hw + 30 ? 0 : 0.05);
    kit.terrainPads.push({ x, z, r: 6.5, y, blend: 10 });
    return { x, y, z, yaw, seed: h.seed };
  });

  // ── Terrain ──────────────────────────────────────────────────────────────
  const size = 1600;
  const sand = col('sand');
  const wet = col('sandWet');
  const meadow = col('meadow');
  const grass = col('grass');
  const forestC = col('forest');
  const rockC = col('rock');
  const cliff = col('#c9b8a0');
  const pathC = col('#d9c9a3');
  const seabed = col('#8cc9bd');
  const terrain = buildTerrain(track, {
    size,
    segments: q === 'low' ? 140 : q === 'medium' ? 170 : 200,
    flatInner: hw + 2.2,
    blend: 12,
    roadDrop: 0.4,
    pads: kit.terrainPads,
    natural: (x, z) => natural(x, z),
    roadPull: (nr) => sstep(alongBridge(nr.i / n), HALF - 4, HALF + 16),
    corridorSkip: (f) => alongBridge(f) < HALF - 4,
    color: (x, z, h, slope, near, out) => {
      if (h < -1.2) out.copy(seabed).lerp(wet, THREE.MathUtils.clamp((h + 6) / 5, 0, 1));
      else if (h < 0.5) out.copy(wet);
      else if (h < 2.3) out.copy(sand);
      else if (h < 4) out.copy(sand).lerp(meadow, (h - 2.3) / 1.7);
      else out.copy(meadow).lerp(grass, sstep(fbm(x / 80, z / 80, 2, 3), 0.35, 0.65));
      if (h > 40) out.lerp(forestC, Math.min(1, (h - 40) / 50));
      if (slope > 0.38 && h > 0.5) out.lerp(h < 30 ? cliff : rockC, Math.min(1, (slope - 0.38) * 3));
      if (near && near.dist < hw + 4 && h > 3) out.lerp(pathC, 0.3);
      if (h > 0.5 && segDist(x, z) < 1.6) out.lerp(pathC, 0.75);
    },
  });
  group.add(terrain.mesh);
  const H = terrain.heightAt;
  const isWater = (x: number, z: number) => H(x, z) < -0.2;

  // ── Sea ──────────────────────────────────────────────────────────────────
  const ocean = lowPolyOcean({ cells: q === 'low' ? 84 : q === 'medium' ? 112 : 136, cell: 8, color: '#5cc8c8', far: '#56c0c4', amp: 0.8 });
  group.add(ocean.group);

  // ── Barriers: wherever water is within reach of the bike, except entrances ─
  const OFFROAD = 8;
  const reach = waterReach(track, isWater, hw + 0.6, track.limit + OFFROAD + 3, 4);
  const bar = { [-1]: new Uint8Array(n), [1]: new Uint8Array(n) } as Record<-1 | 1, Uint8Array>;
  for (const side of [-1, 1] as const) for (let i = 0; i < n; i++) bar[side][i] = reach[side][i] && !inGap(i, side) ? 1 : 0;
  const inTown = (i: number) => angDist(thAt(i), NORTH) < 0.62;
  const offBridge = (i: number) => alongBridge(i / n) > HALF - 1;
  for (const side of [-1, 1] as const) {
    const inner = (i: number) => innerSign(track, i) === side;
    railSide(lit, track, hw + 1.7, side, (i) => !!bar[side][i] && offBridge(i) && inner(i) && inTown(i), '#eef4f6', '#5b7fa6', 5);
    railSide(lit, track, hw + 1.7, side, (i) => !!bar[side][i] && offBridge(i) && inner(i) && !inTown(i));
    wallSide(lit, track, hw + 1.55, side, (i) => !!bar[side][i] && offBridge(i) && !inner(i));
  }

  // ── Quay promenade along the town shore (walkable pads over the water) ────
  const quayOn = (i: number) => angDist(thAt(i), NORTH) < 0.52 && !inGap(i, innerSign(track, i));
  const QW = 11.5; // quay width beyond the verge
  const bollard = bollardTpl();
  const lampPole = tpl([part(cyl(0.07, 0.1, 4.4, 6), '#3d5a8a', M(0, 2.2, 0)), part(cyl(0.22, 0.28, 0.2, 6), '#3d5a8a', M(0, 4.45, 0))]);
  const lampHead = tpl([part(ico(0.3, 0), '#fff1cf', M(0, 4.75, 0))]);
  {
    const si0 = innerSign(track, Math.floor(fCafe * n));
    for (let i = 0; i < n; i += 3) {
      if (!quayOn(i)) continue;
      const s = track.samples[i];
      const si = innerSign(track, i);
      const lat = hw + 1.5 + QW / 2;
      kit.pads.push({ id: `quay${i}`, x: s.p.x + s.r.x * si * lat, z: s.p.z + s.r.z * si * lat, y: s.p.y, hw: QW / 2, hd: 3.6, yaw: Math.atan2(s.t.x, s.t.z), drivable: false, surface: 'concrete' });
    }
    // slab with a sea-facing wall
    for (const [a, z] of runs(n, quayOn)) {
      const A = hw + 1.5 + QW + 0.3;
      const B = hw + 1.5;
      let prof = [new THREE.Vector2(A, -4.5), new THREE.Vector2(A, 0.03), new THREE.Vector2(B, 0.03)];
      if (si0 < 0) prof = prof.map((v) => new THREE.Vector2(-v.x, v.y)).reverse();
      sweepRange(lit, track, prof, a, z, '#d9d3c8');
      let edge = [new THREE.Vector2(A + 0.05, 0.03), new THREE.Vector2(A + 0.05, 0.4), new THREE.Vector2(A - 0.45, 0.4)];
      if (si0 < 0) edge = edge.map((v) => new THREE.Vector2(-v.x, v.y)).reverse();
      sweepRange(lit, track, edge, a, z, '#efe9de');
      for (let i = a; i < z; i += 6) {
        const s = track.samples[i];
        const si = innerSign(track, i);
        const l = si * (A - 0.8);
        const x = s.p.x + s.r.x * l;
        const zz = s.p.z + s.r.z * l;
        if ((i / 6) % 2 < 1) {
          lit.add(lampPole, M(x, s.p.y, zz));
          glow.add(lampHead, M(x, s.p.y, zz));
          kit.colliders.push({ kind: 'circle', x, z: zz, r: 0.15, tag: 'small' });
        } else {
          lit.add(bollard, M(x, s.p.y, zz));
          kit.colliders.push({ kind: 'circle', x, z: zz, r: 0.22, tag: 'small' });
        }
      }
    }
    const pm = track.samples[Math.floor(F(-96) * n)];
    const pmSi = innerSign(track, Math.floor(F(-96) * n));
    const prom = kit.freeSite(pm.p.x + pm.r.x * pmSi * (hw + 8), pm.p.y, pm.p.z + pm.r.z * pmSi * (hw + 8), Math.atan2(-pm.r.x * pmSi, -pm.r.z * pmSi));
    kit.location(prom, 'seawall-promenade', 'Seawall Promenade', 'landmark', 'A breezy quay walk along the bay, lamps and bollards all the way.', 26, '防波堤の遊歩道');
    kit.interact(prom, 3, 0, { id: 'promenade-board', r: 1.8, action: 'read', label: 'Harbour notice board', lines: ['Minato Harbour · 港', 'Morning auction 5:00 at the fish market. Visitors welcome — don’t touch the tuna.', 'Please do not feed the gulls. They are already very confident.'] });
    kit.npc(prom, -2, 2, 0, 'walk', 'Mrs. Kubo and her shiba', ['Kuro walks this quay twice a day. He knows every gull by name.', 'If you like quiet, take the footpath to the lighthouse. Only on foot, mind.'], [
      { x: -2, z: 2 },
      { x: 20, z: 1.5 },
      { x: -2, z: 3 },
      { x: -20, z: 1.5 },
    ]);
  }

  // ── Harbour: apron, pier, pontoon, boats, breakwater ──────────────────────
  const pierSite = pier(kit, kit.w(harb, -6, -18).x, kit.w(harb, -6, -18).z, harb.yaw + Math.PI, 40, 3, harb.y - 0.3, { tee: 11 });
  const pontoon = pier(kit, kit.w(harb, 8, -18).x, kit.w(harb, 8, -18).z, harb.yaw + Math.PI, 16, 2.4, harb.y - 0.35, { rails: false, deck: '#b98d60' });
  {
    const clutter = quayClutterTpl();
    kit.add(clutter, harb, -10, 0, -12, 0.3);
    kit.boxCol(harb, -10, -12, 2.0, 0.7, 0.3, 'small');
    kit.add(clutter, harb, 11, 0, -6, -1.2);
    kit.boxCol(harb, 11, -6, 2.0, 0.7, -1.2, 'small');
    // harbour office
    kit.house(harb, -9, -4, 0, 5, 4, 3.2, '#e8f1f5', 'roofBlue');
    kit.sign(harb, '漁港 · FISHING HARBOUR', -9, 4.3, -1.9, 4.6, '#ffffff', '#3d5a8a');
    for (let k = 0; k < 6; k++) {
      kit.add(bollard, harb, -13 + k * 5.2, 0, -17.3);
      kit.circleCol(harb, -13 + k * 5.2, -17.3, 0.22);
    }
    kit.location(harb, 'fishing-harbour', 'Fishing Harbour', 'harbour', 'Minato’s working harbour: boats, nets and a long wooden pier.', 26, '漁港');
    kit.npc(harb, 4, -10, 0.6, 'work', 'Harbourmaster Ishida', ['Boats out at four, back by ten. Then everybody naps.', 'The pier’s fine to walk on. Fishermen sit at the end — say hello, they love a chat.']);
    const ps = pierSite;
    kit.npc(ps, -3.6, 41, Math.PI, 'sit', 'Old fisherman Gen', ['Nothing biting today. That’s fine, the sea is nice to look at.', 'There’s a charm tucked at the end of this pier. Fishermen leave it for luck.']);
    kit.npc(ps, 3.6, 41.5, Math.PI, 'sit', 'Young angler Riku', ['I caught a mackerel this big! …Okay, this big.', 'Ride over the bridge at sunset — the lighthouse beam crosses the bay.']);
    kit.npc(pontoon, 0, 9, 0.3, 'work', 'Boat-hand Emi');
    // breakwater with a red beacon
    const bw: THREE.BufferGeometry[] = [];
    const brs = kit.freeSite(kit.w(harb, 52, -84).x, 0, kit.w(harb, 52, -84).z, harb.yaw - 0.25);
    for (let k = 0; k < 22; k++) bw.push(part(ico(1.6, 0), k % 3 ? 'rock' : 'rockDark', M(-k * 2.6, 0.2 + (k % 2) * 0.3, Math.sin(k * 0.3) * 4, k)));
    bw.push(part(cyl(0.9, 1.1, 5, 8), 'red', M(0, 2.5, 0)), part(cyl(1.2, 1.2, 0.3, 8), 'white', M(0, 5.1, 0)));
    kit.add(tpl(bw), brs);
    glow.add(tpl([part(cyl(0.45, 0.45, 0.9, 8), '#ff6a4d', M(0, 5.7, 0))]), brs.m);
  }
  // moored boats (instanced, they bob)
  const boatGeo = tplGeometry(fishingBoatTpl('#ffffff', '#ffffff', '#5b7fa6'));
  const rowGeo = tplGeometry(rowBoatTpl('#ffffff'));
  const boats: { mesh: THREE.InstancedMesh; list: { x: number; z: number; yaw: number; ph: number }[] }[] = [];
  {
    const hulls = ['#e2553e', '#5b8fd9', '#f2c14e', '#ffffff', '#5aa6a0', '#e98a6b'];
    const big: { x: number; z: number; yaw: number; ph: number }[] = [];
    for (let k = 0; k < 6; k++) {
      const p = kit.w(pierSite, k % 2 ? 4.6 : -4.6, 8 + Math.floor(k / 2) * 11);
      big.push({ x: p.x, z: p.z, yaw: pierSite.yaw + (k % 2 ? 0.05 : -0.05), ph: k * 1.7 });
    }
    const small: { x: number; z: number; yaw: number; ph: number }[] = [];
    for (let k = 0; k < 4; k++) {
      const p = kit.w(pontoon, k % 2 ? 2.6 : -2.6, 4 + Math.floor(k / 2) * 6);
      small.push({ x: p.x, z: p.z, yaw: pontoon.yaw + 0.1 * k, ph: k * 2.3 });
    }
    const mk = (geo: THREE.BufferGeometry, list: typeof big, colors: string[]) => {
      const mesh = new THREE.InstancedMesh(geo, lit.material, list.length);
      const c = new THREE.Color();
      list.forEach((b, i) => {
        mesh.setMatrixAt(i, M(b.x, 0, b.z, b.yaw));
        mesh.setColorAt(i, c.copy(col(colors[i % colors.length])));
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      group.add(mesh);
      boats.push({ mesh, list });
    };
    mk(boatGeo, big, hulls);
    mk(rowGeo, small, ['#e2553e', '#5b8fd9', '#8ee6c4', '#f2c14e']);
  }
  const harbourC = kit.w(harb, 0, -30);

  // ── Fish market (open hall on the quay) ──────────────────────────────────
  {
    const s = fish;
    const p: THREE.BufferGeometry[] = [];
    for (const x of [-10, -3.3, 3.3, 10]) for (const z of [-16, -5]) p.push(part(box(0.35, 4.6, 0.35), '#e8f1f5', M(x, 2.3, z)));
    p.push(part(box(21, 0.3, 12.4), '#e8f1f5', M(0, 4.7, -10.5)));
    p.push(part(gableRoof(22, 13.4, 2.2), '#3d5a8a', M(0, 4.85, -10.5)));
    p.push(part(box(20.4, 2.4, 0.2), '#e8f1f5', M(0, 1.2, -16.2)));
    // long tables with fish on ice
    const fishC = ['#c9d3dc', '#e98a6b', '#9fb0c0', '#e05a4f', '#d7dde3'];
    for (const x of [-6.5, 0, 6.5]) {
      p.push(part(box(4.6, 0.9, 1.6), '#5d6470', M(x, 0.45, -10)));
      p.push(part(box(4.4, 0.1, 1.4), '#f4fbff', M(x, 0.95, -10)));
      for (let k = 0; k < 8; k++) p.push(part(ico(0.26, 0), fishC[(k + Math.round(x)) % fishC.length], M(x - 1.8 + (k % 4) * 1.2, 1.08, -10.35 + Math.floor(k / 4) * 0.7, k, 2.2, 0.6, 1)));
    }
    p.push(part(box(3, 1.05, 0.8), '#6e4a36', M(0, 0.53, -6.3)));
    kit.add(tpl(p), s);
    kit.add(quayClutterTpl(), s, -8, 0, -2, 0.4);
    kit.boxCol(s, -8, -2, 2.0, 0.7, 0.4, 'small');
    for (const x of [-10, -3.3, 3.3, 10]) for (const z of [-16, -5]) kit.circleCol(s, x, z, 0.3, 'small');
    for (const x of [-6.5, 0, 6.5]) kit.boxCol(s, x, -10, 2.3, 0.8, 0, 'small');
    kit.boxCol(s, 0, -16.2, 10.2, 0.15, 0, 'wall');
    kit.boxCol(s, 0, -6.3, 1.5, 0.4, 0, 'small');
    glow.add(tpl([part(box(19, 0.06, 0.4), '#f4fbff', M(0, 4.5, -10.5))]), s.m);
    kit.sign(s, '港の魚市場 · FISH MARKET', 0, 5.6, -3.7, 7.5, '#ffffff', '#3d5a8a');
    kit.interact(s, 0, -5.5, { id: 'fish-market-counter', r: 1.9, action: 'shop', label: 'Fish market counter', locationId: 'fish-market' });
    kit.npc(s, 0, -7.3, 0, 'work', 'Auntie Sachiko', ['Fresh this morning! Look at that sea bream — beautiful.', 'Nami at the beach café wants a cool box of fish. Can your bike outrun the sun?']);
    kit.npc(s, -6.5, -11.6, 0, 'work', 'Fishmonger Gen-san', ['Ice! We need ice! …Minato Mart sells it, if anyone’s heading that way.', 'The auction is at five in the morning. You’ll hear the bell from the bridge.']);
    kit.location(s, 'fish-market', 'Minato Fish Market', 'landmark', 'The morning auction hall, smelling of salt, ice and sea bream.', 22, '港の魚市場');
  }

  // ── Town: houses, lanterns, store side ─────────────────────────────────
  for (const h of housePos) {
    lit.add(seasideHouse(h.seed), M(h.x, h.y, h.z, h.yaw));
    kit.colliders.push({ kind: 'box', x: h.x, z: h.z, hw: 3.8, hd: 3.4, yaw: h.yaw, tag: 'building' });
  }
  {
    const pl = paperLanternTpls('#ff9a5a');
    for (let k = 0; k < 22; k++) {
      const f = fracAtAngle(track, (-126 + k * 3.3) * DEG);
      if (alongDist(track, f, fMart) < 11) continue;
      const fr = track.frameAt(f);
      const side = OUT(f);
      const x = fr.p.x + fr.r.x * side * (hw + 2.1);
      const z = fr.p.z + fr.r.z * side * (hw + 2.1);
      const m = M(x, fr.p.y, z, Math.atan2(fr.t.x, fr.t.z) + (side > 0 ? Math.PI : 0));
      lit.add(pl.post, m);
      glow.add(pl.lan, m);
      kit.colliders.push({ kind: 'circle', x, z, r: 0.15, tag: 'small' });
    }
    const tc = track.frameAt(F(-100));
    kit.location(kit.freeSite(tc.p.x, tc.p.y, tc.p.z, 0), 'minato-town', 'Minato Town', 'village', 'A little fishing town of bright houses climbing the hill above the quay.', 45, '港町');
    // town gate signs
    for (const d of [-131, -52]) {
      const f = F(d);
      const fr = track.frameAt(f);
      const side = OUT(f);
      const s = kit.freeSite(fr.p.x + fr.r.x * side * (hw + 3), fr.p.y, fr.p.z + fr.r.z * side * (hw + 3), Math.atan2(fr.t.x, fr.t.z) + (d < -100 ? Math.PI : 0));
      kit.add(tpl([part(box(0.14, 3.0, 0.14), '#5d6470', M(-1.6, 1.5, 0)), part(box(0.14, 3.0, 0.14), '#5d6470', M(1.6, 1.5, 0))]), s);
      kit.sign(s, '港町 MINATO', 0, 2.6, 0.1, 3.6, '#ffffff', '#2f8fb0', 0, false, true);
      kit.circleCol(s, -1.6, 0, 0.15);
      kit.circleCol(s, 1.6, 0, 0.15);
    }
  }

  // ── Shirasagi Bridge ──────────────────────────────────────────────────────
  archBridge(lit, glow, track, BR, HALF, { water: 0, lamp: '#2f8fb0' });
  {
    const fr = track.frameAt(BR + (HALF + 6) / L);
    const side = OUT(BR);
    const s = kit.freeSite(fr.p.x + fr.r.x * side * (hw + 3), fr.p.y, fr.p.z + fr.r.z * side * (hw + 3), Math.atan2(fr.t.x, fr.t.z));
    kit.add(tpl([part(box(1.4, 1.2, 0.5), 'stone', M(0, 0.6, 0))]), s);
    kit.sign(s, '白鷺橋 SHIRASAGI', 0, 0.75, 0.27, 1.3, '#3a2f2c', '#efe9de');
    kit.circleCol(s, 0, 0, 0.8, 'small');
    const c = track.frameAt(BR);
    kit.location(kit.freeSite(c.p.x, c.p.y, c.p.z, 0), 'shirasagi-bridge', 'Shirasagi Bridge', 'bridge', 'The white arch bridge over the mouth of Minato Bay.', 40, '白鷺橋');
  }

  // ── Shirahama beach: parasols, lifeguard tower, sunbathers ─────────────────
  const beachPts: { x: number; z: number; y: number }[] = [];
  {
    const cols: [string, string, string][] = [
      ['#e2553e', '#ffffff', '#5b8fd9'],
      ['#5b8fd9', '#ffffff', '#f2c14e'],
      ['#f2c14e', '#e2553e', '#8ee6c4'],
      ['#5aa6a0', '#ffffff', '#ff8fb1'],
    ];
    const tpls = cols.map(([a, b, c]) => parasolTpl(a, b, c));
    const np = Math.round(16 * Math.max(0.6, qs));
    for (let k = 0; k < np * 3 && beachPts.length < np; k++) {
      const th = (104 + rnd() * 42) * DEG;
      const rr = rRoad(th) + 22 + rnd() * 20;
      const x = Math.cos(th) * rr;
      const z = Math.sin(th) * rr;
      const h = H(x, z);
      if (h < 0.4 || h > 2.6) continue;
      if (Math.hypot(x - nami.x, z - nami.z) < 24) continue;
      if (beachPts.some((b) => Math.hypot(b.x - x, b.z - z) < 7)) continue;
      beachPts.push({ x, z, y: h });
      lit.add(tpls[k % tpls.length], M(x, h, z, rnd() * 6));
      kit.colliders.push({ kind: 'circle', x, z, r: 0.15, tag: 'small' });
    }
    // lifeguard tower
    const th = 128 * DEG;
    const rr = rRoad(th) + 30;
    let gx = Math.cos(th) * rr;
    let gz = Math.sin(th) * rr;
    for (let k = 0; k < 8 && H(gx, gz) < 0.5; k++) {
      gx *= 0.98;
      gz *= 0.98;
    }
    const gy = H(gx, gz);
    const p: THREE.BufferGeometry[] = [];
    for (const x of [-1, 1]) for (const z of [-1, 1]) p.push(part(box(0.18, 3.2, 0.18), 'white', M(x, 1.6, z)));
    p.push(part(box(2.6, 0.2, 2.6), 'woodLight', M(0, 3.2, 0)), part(box(1.0, 1.0, 0.1), '#e05a4f', M(0, 3.8, 1.3)), part(box(0.1, 2.2, 0.1), 'white', M(1.2, 4.3, -1.2)), part(cone(1.6, 0.8, 6), '#e05a4f', M(1.2, 5.4, -1.2)));
    for (let k = 0; k < 6; k++) p.push(part(box(1.4, 0.08, 0.2), 'woodLight', M(0, 0.4 + k * 0.5, 1.6 + k * 0.25, 0, 1, 1, 1, 0.4)));
    const ry = Math.atan2(-gx, -gz) + Math.PI;
    lit.add(tpl(p), M(gx, gy, gz, ry));
    kit.colliders.push({ kind: 'box', x: gx, z: gz, hw: 1.2, hd: 1.2, yaw: ry, tag: 'small' });
    const gs = kit.freeSite(gx, gy, gz, ry);
    kit.npc(gs, 2.4, 0.6, 0, 'idle', 'Lifeguard Aoi', ['Swim between the flags! …There are no flags. Just swim near me.', 'If you’re after the beach charm, check around the bottom of my tower.']);
    beachPts.push({ x: gx, z: gz, y: gy });
    const bc = { x: Math.cos(118 * DEG) * (rRoad(118 * DEG) + 30), z: Math.sin(118 * DEG) * (rRoad(118 * DEG) + 30) };
    const bs = kit.freeSite(bc.x, H(bc.x, bc.z), bc.z, 0);
    kit.location(bs, 'shirahama-beach', 'Shirahama Beach', 'landmark', 'White sand, striped parasols and the best view of the bridge.', 34, '白浜海岸');
    if (beachPts.length > 3) {
      const b = beachPts[2];
      kit.npc(kit.freeSite(b.x, b.y, b.z, 0.5), 1.4, 1.2, 0, 'sit', 'Sunbather Mika', ['Mmm. Five more minutes. Then I’ll get shaved ice at Nami’s.', 'From here the bridge looks like a white heron with its wings out. That’s where the name comes from.']);
    }
  }

  // ── Lighthouse on the headland (on foot only) ────────────────────────────
  const lens = new THREE.Group();
  {
    const p: THREE.BufferGeometry[] = [];
    p.push(part(cyl(4.2, 5, 3, 10), 'stone', M(0, -1.2, 0)));
    for (let i = 0; i < 6; i++) p.push(part(cyl(2.6 - i * 0.18, 2.8 - i * 0.18, 4, 10), i % 2 ? 'red' : 'white', M(0, 2 + i * 4, 0)));
    p.push(part(cyl(2.2, 2.2, 0.4, 10), '#2b2a2e', M(0, 24.2, 0)));
    p.push(part(cyl(2.9, 2.9, 0.3, 10), 'white', M(0, 24.0, 0)));
    for (let i = 0; i < 8; i++) p.push(part(box(0.1, 2.4, 0.1), 'white', M(Math.cos((i / 8) * Math.PI * 2) * 1.6, 25.6, Math.sin((i / 8) * Math.PI * 2) * 1.6)));
    p.push(part(cone(2.3, 2, 10), 'red', M(0, 27.8, 0)));
    p.push(part(ico(0.3, 0), 'gold', M(0, 29, 0)));
    p.push(part(box(0.9, 2, 0.1), 'woodDark', M(0, 1, 2.75)));
    lit.add(tpl(p), M(lhx, lhy, lhz));
    // keeper's cottage + fence around the cliff side
    const toRoad = Math.atan2(-lhx, -lhz);
    const ls = kit.freeSite(lhx, lhy, lhz, toRoad);
    kit.house(ls, 7, 2, 0, 5, 4, 3.0, 'white', 'roofRed');
    kit.pads.push({ id: 'lighthouse-yard', x: lhx, z: lhz, y: lhy, r: 10, drivable: false, surface: 'gravel' });
    kit.colliders.push({ kind: 'circle', x: lhx, z: lhz, r: 3.1, tag: 'building' });
    const fence: THREE.BufferGeometry[] = [];
    for (let k = -6; k <= 6; k++) {
      const a = Math.PI + (k / 6) * 1.3;
      fence.push(part(box(0.1, 1, 0.1), 'white', M(Math.sin(a) * 9.5, 0.5, Math.cos(a) * 9.5)));
    }
    kit.add(tpl(fence), ls);
    kit.bench(ls, -5, -6, Math.PI, 'Cliff bench');
    kit.interact(ls, 0, 3.6, { id: 'lighthouse-plaque', r: 2, action: 'read', label: 'Lighthouse plaque', lines: ['Minato Cape Lighthouse · 岬の灯台', 'Lit every night since 1912. On a clear evening the beam sweeps right across the bay.'] });
    kit.npc(ls, 4, 5, 0, 'idle', 'Keeper Hayashi', ['You walked all the way up? Good. Bikes miss the best bits.', 'Stay for sunset. The bridge goes pink, then gold, then the beam comes on.']);
    glow.add(tpl([part(cyl(1.4, 1.4, 2.0, 8), '#fff2b0', M(0, 25.5, 0))]), M(lhx, lhy, lhz));
    const lensMesh = new THREE.Mesh(tplGeometry(tpl([part(box(0.5, 1.6, 3.4), '#ffffff'), part(box(3.4, 1.6, 0.5), '#fff4c0')])), glowMat);
    lens.add(lensMesh);
    lens.position.set(lhx, lhy + 25.5, lhz);
    group.add(lens);
    kit.locations.push({ id: 'cape-lighthouse', name: 'Cape Lighthouse', nameJa: '岬の灯台', kind: 'landmark', x: lhx, y: lhy, z: lhz, r: 16, blurb: 'A red-and-white lighthouse on the headland, reached by a footpath.', onFootOnly: true });
    // lay-by: sign + bench
    kit.add(tpl([part(box(0.14, 2.4, 0.14), 'woodDark', M(0, 1.2, 0)), part(box(1.9, 0.6, 0.1), 'woodLight', M(0, 2.1, 0.08))]), lay, -4, 0, -5, Math.PI);
    kit.sign(lay, '灯台 → LIGHTHOUSE (徒歩)', -4, 2.1, -5.15, 1.8, '#3a2f2c', '#fff6e3', Math.PI);
    kit.circleCol(lay, -4, -5, 0.2);
    kit.bench(lay, 3.5, -4.5, Math.PI, 'Lay-by bench');
  }
  steppingPath(lit, trail, H);

  // ── Ebisu shrine dressing, hokora on the hills ───────────────────────────
  {
    const hk = hokoraTpl();
    for (const d of [20, 150, -40]) {
      const f = F(d);
      const fr = track.frameAt(f);
      const side = d === -40 ? OUT(f) : IN(f);
      const x = fr.p.x + fr.r.x * side * (hw + 3.4);
      const z = fr.p.z + fr.r.z * side * (hw + 3.4);
      lit.add(hk, M(x, fr.p.y, z, Math.atan2(-fr.r.x * side, -fr.r.z * side)));
      kit.colliders.push({ kind: 'circle', x, z, r: 0.8, tag: 'small' });
    }
  }

  // ── Vegetation and rocks ─────────────────────────────────────────────────
  const padsAll: Pad[] = kit.pads;
  const onPad = (x: number, z: number, grow = 2) =>
    padsAll.some((p) => {
      if (p.r !== undefined) return Math.hypot(x - p.x, z - p.z) < p.r + grow;
      return Math.hypot(x - p.x, z - p.z) < Math.hypot(p.hw ?? 1, p.hd ?? 1) + grow;
    }) || kit.terrainPads.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + grow);
  const ok = (v: THREE.Vector2) => !onPad(v.x, v.y) && segDist(v.x, v.y) > 3 && H(v.x, v.y) > 0.8;
  const onH = (v: THREE.Vector2) => ({ x: v.x, y: H(v.x, v.y), z: v.y });
  const solid = (list: THREE.Vector2[], r = 0.5) => {
    for (const v of list) {
      const nr = track.nearest(v.x, v.y, 2);
      if (nr && nr.dist < hw + 40) kit.treeCol(v.x, v.y, r);
    }
    return list;
  };
  const area = { size: size * 0.95 };
  addTrees(lit, 'pine', solid(groves(track, Math.round(120 * qs), 8, area, 12, rnd, (x, z) => H(x, z) > 7, 18).filter(ok)).map(onH), rnd, 1.05);
  addTrees(lit, 'pine', solid(scatter(track, Math.round(220 * qs), area, 11, rnd, (x, z, nr) => H(x, z) > 6 && !!nr && nr.dist < 70).filter(ok)).map(onH), rnd, 1.0);
  addTrees(lit, 'broadleaf', solid(groves(track, Math.round(50 * qs), 6, area, 12, rnd, (x, z) => H(x, z) > 5, 14).filter(ok)).map(onH), rnd);
  addTrees(lit, 'palm', solid(groves(track, Math.round(40 * qs), 4, area, 9, rnd, (x, z) => {
    const h = H(x, z);
    return h > 1.2 && h < 5;
  }, 10).filter((v) => ok(v) && H(v.x, v.y) < 6 && !beachPts.some((b) => Math.hypot(b.x - v.x, b.z - v.y) < 4))).map(onH), rnd);
  addTrees(lit, 'bush', scatter(track, Math.round(360 * qs), area, 6.5, rnd, (x, z, nr) => !!nr && nr.dist < 45 && H(x, z) > 2).filter(ok).map(onH), rnd);
  const shoreRocks = scatter(track, Math.round(260 * qs), area, 14, rnd, (x, z) => {
    const h = H(x, z);
    return h < 0.9 && h > -1.6;
  }).filter((v) => !onPad(v.x, v.y, 4));
  for (const v of shoreRocks) {
    const nr = track.nearest(v.x, v.y, 2);
    if (nr && nr.dist < hw + 40 && H(v.x, v.y) > -0.2) kit.colliders.push({ kind: 'circle', x: v.x, z: v.y, r: 0.9, tag: 'rock' });
  }
  addRocks(lit, shoreRocks.map(onH), rnd, '#b8b2a7', 1.1);

  // distant islands, clouds
  const far = new ChunkBatch(1200, undefined, { castShadow: false, receiveShadow: false, name: 'islands' });
  mountainRing(far, rnd, 880, 1100, 22, 40, 120, ['#7fbf9a', '#93b9b0', '#a9bfca'], undefined, -10);
  const clouds = cloudLayer(14, rnd, cloudRing(q).radius * 0.85, cloudRing(q).height * 0.85);
  group.add(clouds.group);

  // ── Activities ───────────────────────────────────────────────────────────
  const fishCounter = kit.interactables.find((i) => i.id === 'fish-market-counter')!;
  const activities: ActivityDef[] = [
    roadTrial(track, 'bridge-dash', 'Bay Bridge Dash', 'From the cape down over the Shirasagi Bridge to the beach café, flat out.', F(22), F(124), 6, { reward: 700 }),
    roadTrial(track, 'harbour-hill', 'Harbour Hill Run', 'From Ebisu Shrine through Minato Town and up to the Bay Overlook. Mind the lanterns.', F(-150), F(-28), 5, { reward: 650, avg: 18 }),
    slalom(kit, rest, 'cape-slalom', 'Cape Car Park Slalom', 'Weave through the cones in the rest area car park without touching one.', -9, -13, 11, 5, { par: 13, reward: 450 }),
    { kind: 'photo', id: 'lighthouse-dusk', name: 'Lighthouse at Dusk', desc: 'Walk the footpath to the Cape Lighthouse and take a photo at sunset.', x: lhx, y: lhy, z: lhz, r: 16, time: 'sunset', reward: 600 },
    { kind: 'photo', id: 'white-bridge', name: 'The White Bridge', desc: 'Photograph the Shirasagi Bridge from Shirahama Beach.', ...(() => {
      const th = 106 * DEG;
      const rr = rRoad(th) + 30;
      const x = Math.cos(th) * rr;
      const z = Math.sin(th) * rr;
      return { x, y: H(x, z), z };
    })(), r: 22, reward: 350 },
    { kind: 'photo', id: 'harbour-morning', name: 'Harbour Morning', desc: 'Catch the fishing boats from the end of the harbour pier at sunrise.', x: kit.w(pierSite, 0, 41).x, y: pierSite.y, z: kit.w(pierSite, 0, 41).z, r: 10, time: 'sunrise', reward: 450 },
    { kind: 'delivery', id: 'fresh-catch', name: 'Fresh Catch', desc: 'Auntie Sachiko’s cool box of fish has to reach Beach Café Nami across the bridge before it warms up.', from: fishCounter.id, to: 'cafe-nami-counter', limit: 210, reward: 650 },
    { kind: 'delivery', id: 'ice-run', name: 'Ice Run', desc: 'The fish market is out of ice. Grab a bag at Minato Mart and run it over on foot.', from: 'minato-mart-counter', to: fishCounter.id, limit: 120, reward: 400 },
    { kind: 'delivery', id: 'onigiri-lunch', name: 'Quay Lunch', desc: 'Mio at Umineko Café wants a box of onigiri from Minato Mart.', from: 'minato-mart-counter', to: 'umineko-cafe-counter', limit: 150, reward: 350 },
  ];

  // ── Secrets (road charms) ──────────────────────────────────────────────
  const groundY = (x: number, z: number) => {
    for (const p of kit.pads) {
      if (p.r !== undefined) {
        if (Math.hypot(x - p.x, z - p.z) <= p.r) return p.y;
        continue;
      }
      const c = Math.cos(p.yaw ?? 0);
      const s = Math.sin(p.yaw ?? 0);
      const dx = x - p.x;
      const dz = z - p.z;
      if (Math.abs(dx * c - dz * s) <= (p.hw ?? 1) && Math.abs(dx * s + dz * c) <= (p.hd ?? 1)) return p.y;
    }
    return H(x, z);
  };
  const secrets: SecretDef[] = [];
  const secret = (id: string, x: number, z: number, hint: string) => secrets.push({ id, x, y: groundY(x, z), z, hint });
  {
    const a = kit.w(pierSite, 3.5, 42.6);
    secret('charm-pier', a.x, a.z, 'At the very end of the harbour pier');
    const ls = kit.freeSite(lhx, lhy, lhz, Math.atan2(-lhx, -lhz));
    const b = kit.w(ls, -6, 3);
    secret('charm-lighthouse', b.x, b.z, 'At the foot of the lighthouse');
    const g = beachPts[beachPts.length - 1];
    secret('charm-beach', g.x + 2.2, g.z + 1.8, 'Under the lifeguard tower');
    const c = kit.w(shrine, 0, -16.5);
    secret('charm-shrine', c.x, c.z, 'Behind Ebisu Shrine, by the offering stone');
    const d = kit.w(rest, -14, -18.5);
    secret('charm-rest', d.x, d.z, 'Behind the rest-area toilets');
    const e = kit.w(view, -9, -9);
    secret('charm-overlook', e.x, e.z, 'Beside the overlook deck, in the grass');
  }

  kit.build();
  group.add(far.build(), glow.build(), atlas.build());

  const tmpM = new THREE.Matrix4();
  return {
    id: 'coast',
    group,
    tracks: [track],
    roads: [{ track: 0, name: 'Minato Bay Road' }],
    terrainHeight: H,
    pads: kit.pads,
    colliders: kit.colliders,
    offroad: OFFROAD,
    barrier: (_t, frac, side) => !!bar[side][Math.floor((((frac % 1) + 1) % 1) * n) % n],
    water: isWater,
    bounds: { x: 0, z: 0, r: size / 2 - 40 },
    spawn: { track: 0, frac: F(180) },
    locations: kit.locations,
    interactables: kit.interactables,
    activities,
    secrets,
    npcs: kit.npcs,
    traffic: [{ track: 0, count: Math.round(6 * Math.max(0.6, qs)), speed: 12 }],
    interiors: kit.interiors,
    nightGlow: [
      { mat: CLOUD_MAT, day: 0.35, night: 0.03 },
      { mat: GLOW_MAT, day: 0.8, night: 1.35 },
      { mat: glowMat, day: 0.9, night: 1.6 },
      { mat: atlas.glowMat, day: 1, night: 1.15 },
      { mat: atlas.litMat, day: 0.08, night: 0.55 },
    ],
    roadMats: [roadMat],
    fogScale: 0.8,
    update(_dt, t, focus) {
      ocean.update(t, focus);
      clouds.update(t, focus);
      lens.rotation.y = t * 0.6;
      if (Math.hypot(focus.x - harbourC.x, focus.z - harbourC.z) < 260) {
        for (const b of boats) {
          b.list.forEach((p, i) => {
            const bob = Math.sin(t * 1.3 + p.ph) * 0.12;
            tmpM.copy(M(p.x, bob, p.z, p.yaw + Math.sin(t * 0.5 + p.ph) * 0.03, 1, 1, 1, Math.sin(t * 1.1 + p.ph) * 0.03, Math.cos(t * 0.9 + p.ph) * 0.04));
            b.mesh.setMatrixAt(i, tmpM);
          });
          b.mesh.instanceMatrix.needsUpdate = true;
        }
      }
    },
  };
}

/** Sweep a profile over sample range [a, z) in ~80 m pieces (one chunk each). */
function sweepRange(b: ChunkBatch, track: Track, prof: THREE.Vector2[], a: number, z: number, color: string) {
  const n = track.count;
  for (let i = a; i < z; i += 40) {
    const e = Math.min(z, i + 40);
    b.addGeom(track.sweep(prof, i / n, e / n), color);
  }
}
