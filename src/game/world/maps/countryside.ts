// Japanese Countryside — a calm ~2.6 km farm-road loop through green-and-gold
// paddies: a michi-no-eki with a farmers' market, a fuel stand, a farm village
// of thatched and tiled houses with a farm-machinery workshop, the village
// school and its sports ground, a persimmon orchard, a little river under a
// humped stone bridge with a water-wheel mill, a shrine in a cedar grove, rice
// terraces climbing to a hilltop lookout, a kissaten and a bamboo-shaded bus
// stop. The river runs radially from an irrigation pond inside the loop out to
// the map edge, so it crosses the (star-shaped) road exactly once.
import * as THREE from 'three';
import { Track, starLoop } from '../Track';
import { buildTerrain, cellHash, fbm } from '../terrain';
import { col, GLOW_MAT, VC_MAT, blob } from '../../style/lowpoly';
import { ChunkBatch, M, part, tpl, tplGeometry, type Tpl } from '../lowpoly/batch';
import { SignAtlas } from '../lowpoly/signs';
import { addRocks, addTrees, box, cloudLayer, CLOUD_MAT, cone, cyl, glowMaterial, gableRoof, hipRoof, hokoraTpl, ico, japaneseHouse, mountainRing, stoneLanternTpl, stoneLanternGlow, toriiTpl } from '../lowpoly/kit';
import { dressRoad, frameOn, qualityScale, seeded, cloudRing } from '../worlds/common';
import type { Quality } from '../../save';
import type { BuiltMap, ActivityDef, SecretDef } from './types';
import { MapKit, type Site } from './places';
import { roadTrial, slalom, offRoad } from './util';

let glowMat: THREE.MeshBasicMaterial | null = null;

const TAU = Math.PI * 2;
const BASE_R = 400;
const HARM: [number, number, number][] = [
  [55, 2, 1.1],
  [30, 3, 0.2],
  [12, 5, 2.4],
];
const rRoad = (th: number) => HARM.reduce((r, [a, f, ph]) => r + a * Math.sin(f * th + ph), BASE_R);
const uOf = (x: number, z: number) => (Math.atan2(z, x) / TAU + 1) % 1;
const du = (a: number, b: number) => ((a - b + 1.5) % 1) - 0.5;
const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const gauss = (x: number) => Math.exp(-x * x);
const ss = THREE.MathUtils.smoothstep;

const U = {
  spawn: 0.004,
  rest: 0.035,
  market: 0.06,
  fuel: 0.13,
  village: [0.165, 0.262] as const,
  workshop: 0.236,
  school: 0.315,
  orchard: 0.385,
  river: 0.45,
  shrine: 0.535,
  crest: 0.68,
  cafe: 0.8,
  busStop: 0.885,
};
const VALLEY = 6;
const WATER_Y = 3.9;
const RIVER_W = 10;
/** Road height: valley floor, a humped stone bridge, one climb to the terrace crest. */
const roadY = (u: number) => VALLEY + 1.5 * gauss(du(u, U.river) / 0.0065) + 22 * gauss(du(u, U.crest) / 0.07);

// river geometry (polar): straight across the road, meandering away from it
const TH_R = U.river * TAU;
const RHO_ROAD = rRoad(TH_R);
const POND = { rho: RHO_ROAD - 175, r: 30 };
const riverTh = (rho: number) => TH_R + 0.05 * Math.sin((rho - RHO_ROAD) / 48) * ss(Math.abs(rho - RHO_ROAD), 25, 90);
const pondXZ = { x: Math.cos(TH_R) * POND.rho, z: Math.sin(TH_R) * POND.rho };
/** Distance to the river centre line (Infinity inside the pond end). */
const dRiver = (x: number, z: number) => {
  const rho = Math.hypot(x, z);
  if (rho < POND.rho + 12) return Infinity;
  return Math.abs(wrapA(Math.atan2(z, x) - riverTh(rho))) * rho;
};
const dPond = (x: number, z: number) => Math.hypot(x - pondXZ.x, z - pondXZ.z) - POND.r;

export function build(q: Quality): BuiltMap {
  const rnd = seeded(2604);
  const qs = qualityScale(q);
  const pts = starLoop(220, BASE_R, HARM, (th) => roadY(th / TAU));
  const track = new Track(pts, 4.0, 1.3);
  const hw = track.halfWidth;
  const L = track.length;

  const uS = track.samples.map((s) => uOf(s.p.x, s.p.z));
  if (uS[0] > 0.5) uS[0] = 0;
  const F = (u: number) => {
    u = ((u % 1) + 1) % 1;
    const n = uS.length;
    for (let i = 0; i < n; i++) {
      const a = uS[i];
      const b = i + 1 < n ? uS[i + 1] : 1;
      if (u >= a && u < b) return (i + (u - a) / Math.max(1e-6, b - a)) / n;
    }
    return 0;
  };
  const bridgeF = F(U.river);
  const BRIDGE_HALF = 13;
  const bridgeAt = (frac: number) => Math.abs((((frac - bridgeF + 1.5) % 1) - 0.5) * L) < BRIDGE_HALF;

  const group = new THREE.Group();
  const { group: roadG, roadMat } = dressRoad(track, 'country', { color: '#a9c77a', width: 1.4 }, '#8f7a58', { skirtSkip: bridgeAt });
  group.add(roadG);

  const atlas = SignAtlas.forWorld('countryside');
  const kit = new MapKit(group, atlas, [track]);
  const setJa = (id: string, ja: string) => {
    const l = kit.locations.find((x) => x.id === id);
    if (l) l.nameJa = ja;
  };

  // ── Places (declared first: their pads flatten the terrain) ─────────────
  const rest = kit.siteFor('restArea', 0, F(U.rest), -1);
  kit.restArea(rest, 'michinoeki-satoyama', 'Michi-no-Eki Satoyama', { nameJa: '道の駅 さとやま', lines: ['We stop at every michi-no-eki. The soft-serve here is sweet-potato flavour!', 'Every road you ride gets coloured in on the map. Go round the whole loop.'] });
  kit.pad(rest, 16, 32, -16, -2, 'concrete', true, '#d9d4ca');
  const market = kit.siteFor('store', 0, F(U.market), -1);
  kit.store(market, 'satoyama-market', 'Satoyama Market Hall', {
    color: '#7fbf6a',
    clerk: 'Mr. Ishida',
    nameJa: 'さとやま直売所',
    lines: ['Irasshai! Everything here was in a field this morning.', 'Mrs. Ueda at Kissa Inaka orders our vegetables. If you’re heading that way, take a box!'],
  });

  const fuel = kit.siteFor('fuelStation', 0, F(U.fuel), 1);
  kit.fuelStation(fuel, 'inaho-fuel', 'Inaho Fuel', { brand: 'INAHO', color: '#3f8f4f', clerk: 'Kenji', lines: ['Regular, full? Coming right up! Well — it’s self-service, but I’ll watch.', 'Mrs. Ueda at the kissaten sends me a bento some days. Best part of my shift.'] });
  setJa('inaho-fuel', '稲穂石油');

  const shop = kit.siteFor('workshop', 0, F(U.workshop), -1);
  kit.workshop(shop, 'tanaka-noki', 'Tanaka Farm Machinery', { mechanic: 'Mr. Tanaka', lines: ['Tractors, transplanters, motorbikes — if it has an engine, I fix it.', 'Harvest season is busy, but I always make time for a rider.'] });
  setJa('tanaka-noki', '田中農機');

  const school = kit.site(0, F(U.school), 1, 3.1);
  kit.pad(school, -8, 8, -8, 3.5, 'concrete', true, '#cfcac0');
  kit.pad(school, -33, 33, -58, -8, 'dirt', true, '#cdb48c');
  kit.pad(school, -28, 28, -78, -58, 'concrete', false, '#cfcac0');

  const orchard = kit.site(0, F(U.orchard), -1, 3.1);
  kit.pad(orchard, -9, 9, -9, 3.5, 'dirt', true, '#c9a27e');

  const shrine = kit.siteFor('shrine', 0, F(U.shrine), 1);
  kit.shrine(shrine, 'kodama-shrine', 'Kodama Shrine', { nameJa: '木霊神社', keeper: 'Miko Aoi', lines: ['The cedars here are older than the village. Listen — you can hear them talk.', 'Ring the bell for a safe ride. Some say a charm is hidden right behind the hall.'] });

  const view = kit.siteFor('viewpoint', 0, F(U.crest), 1);
  kit.viewpoint(view, 'tanada-lookout', 'Tanada Hill Lookout', {
    nameJa: '棚田の丘展望台',
    deckDepth: 6,
    board: ['Tanada Hill Lookout · 棚田の丘展望台', 'Two hundred terraced paddies, built by hand over four centuries.', 'At sunset the ripe rice turns the whole hillside gold.'],
  });

  const cafe = kit.siteFor('cafe', 0, F(U.cafe), 1);
  kit.cafe(cafe, 'kissa-inaka', 'Kissa Inaka', {
    nameJa: '喫茶いなか',
    wall: '#efe4cf',
    accent: '#3d5a8a',
    barista: 'Mrs. Ueda',
    lines: ['Welcome, welcome! Coffee and a little kabocha pudding?', 'The vegetables from the market make my curry. When the box is late, I worry!'],
    regular: 'Grandpa Oda',
    regularLines: ['I used to ride a Super Cub to school down this road. Seventy years ago!', 'Climb to the terrace lookout at sunset. Gold everywhere.', 'There’s a little jizō hidden in the bamboo behind the bus stop. Walk in — the path is narrow.'],
  });

  const bus = kit.site(0, F(U.busStop), -1, 1.5);
  kit.pad(bus, -13, 5, -3.2, 1.9, 'concrete', true, '#cfcac0');
  // village house plots (level pads)
  const houses: { frac: number; lat: number; seed: number; thatch: boolean }[] = [];
  {
    const n = Math.round(14 * Math.max(0.65, qs));
    const shopF = F(U.workshop);
    for (let k = 0; k < n; k++) {
      const u = U.village[0] + (k / n) * (U.village[1] - U.village[0]);
      const frac = F(u);
      const side = k % 2 === 0 ? 1 : -1;
      if (side < 0 && Math.abs(frac - shopF) * L < 22) continue;
      houses.push({ frac, lat: side * (hw + 10.5 + (k % 3) * 1.6), seed: k * 11 + 5, thatch: k % 3 !== 1 });
      // a second, looser row behind
      if (k % 2 === 1 && !(side > 0 && Math.abs(frac - shopF) * L < 30)) houses.push({ frac: F(u + 0.004), lat: -side * (hw + 29 + (k % 4) * 2.5), seed: k * 13 + 2, thatch: k % 4 !== 0 });
    }
    for (const h of houses) {
      const p = frameOn(track, h.frac, h.lat);
      kit.terrainPads.push({ x: p.x, z: p.z, r: 7.5, y: p.y });
    }
  }
  // bamboo jizō clearing (hidden)
  const jizoAt = kit.w(bus, -4, -78);

  // ground cover zones (no paddies under groves and orchards)
  const zones = [
    { c: kit.w(bus, -4, -48), r: 50, col: col('#8fae62') },
    { c: kit.w(orchard, 0, -40), r: 48, col: col('#a9c77a') },
    { c: kit.w(shrine, 0, -52), r: 52, col: col('#7f9f5a') },
  ];
  // ── Terrain ─────────────────────────────────────────────────────────────
  const size = 1300;
  const shrineHill = kit.w(shrine, 0, -70);
  const natural = (x: number, z: number) => {
    const th = Math.atan2(z, x);
    const u = (th / TAU + 1) % 1;
    const rr = Math.hypot(x, z);
    const dr = Math.abs(rr - rRoad(th));
    let h = VALLEY - 0.4 + (fbm(x / 200, z / 200, 3, 7) - 0.5) * 5 * ss(dr, 60, 220) + (fbm(x / 60, z / 60, 2, 3) - 0.5) * 0.8;
    // wooded hills around the rim
    h += ss(rr, 500, 630) * (34 + fbm(x / 110, z / 110, 2, 13) * 46);
    // the terrace hill, crowned by the road's crest
    h += 21.6 * gauss(du(u, U.crest) / 0.085) * gauss(dr / 220);
    // the cedar knoll behind the shrine
    h += 9 * gauss(Math.hypot(x - shrineHill.x, z - shrineHill.z) / 55);
    // rice terraces: quantise the slope into benches
    const tm = gauss(du(u, U.crest) / 0.11) * ss(dr, 14, 30) * (1 - ss(dr, 250, 320));
    if (tm > 0.02 && h > VALLEY + 1.5) {
      const s = 2.3;
      const k = Math.floor(h / s);
      const fr = h / s - k;
      const ht = s * k + s * ss(fr, 0.78, 1);
      h = THREE.MathUtils.lerp(h, ht, Math.min(1, tm * 1.6));
    }
    // river channel and the irrigation pond
    const d = Math.min(dRiver(x, z) - RIVER_W / 2, dPond(x, z));
    if (d < 9) h = THREE.MathUtils.lerp(WATER_Y - 1.3, h, ss(d, -0.5, 7.5));
    return h;
  };
  const isTerrace = (x: number, z: number) => {
    const th = Math.atan2(z, x);
    const dr = Math.abs(Math.hypot(x, z) - rRoad(th));
    return gauss(du((th / TAU + 1) % 1, U.crest) / 0.11) * ss(dr, 14, 30) * (1 - ss(dr, 250, 320)) > 0.3;
  };

  const PADDY = ['#9cc86a', '#8dbd5c', '#a7cf72', '#e0c45a', '#d6b54e', '#e6cf6e', '#a2cbbf'].map((c) => col(c));
  const bund = col('#7f9f52');
  const TER_GREEN = ['#9cc86a', '#8dbd5c', '#a7cf72'].map((c) => col(c));
  const TER_GOLD = ['#e0c45a', '#d6b54e', '#e6cf6e'].map((c) => col(c));
  const riser = col('#8a9a55');
  const forest = [col('#6f9f5a'), col('#5e8f50'), col('#7aa862')];
  const earth = col('#b9a77a');
  const shoulder = col('#c9bb8a');
  const meadow = col('#b5d98a');
  const terrain = buildTerrain(track, {
    size,
    segments: q === 'low' ? 170 : 216,
    flatInner: hw + 2.2,
    blend: 22,
    roadDrop: 0.4,
    pads: kit.terrainPads,
    roadPull: (near) => {
      const s = track.samples[near.i];
      const x = s.p.x + s.r.x * near.lateral;
      const z = s.p.z + s.r.z * near.lateral;
      return ss(dRiver(x, z), RIVER_W / 2 + 1.5, RIVER_W / 2 + 9);
    },
    corridorSkip: bridgeAt,
    natural: (x, z) => natural(x, z),
    color: (x, z, h, slope, near, out) => {
      const rr = Math.hypot(x, z);
      const dRv = Math.min(dRiver(x, z) - RIVER_W / 2, dPond(x, z));
      if (dRv < 3) {
        out.copy(earth);
        return;
      }
      const zn = zones.find((zz) => Math.hypot(x - zz.c.x, z - zz.c.z) < zz.r);
      if (zn) {
        out.copy(zn.col).multiplyScalar(0.94 + cellHash(x / 9, z / 9, 2) * 0.12);
      } else if (h > 22 && rr > 470) {
        out.copy(forest[Math.floor(cellHash(x / 40, z / 40, 3) * 3)]);
      } else if (isTerrace(x, z)) {
        if (slope < 0.06) {
          // one colour per bench and ~30 m sector: alternate green and gold benches
          const k = Math.round(h / 2.3);
          const v = cellHash(k, Math.floor(Math.atan2(z, x) * 11), 11);
          out.copy(k % 2 ? (v < 0.8 ? TER_GREEN[Math.floor(v * 3.75)] : PADDY[6]) : TER_GOLD[Math.floor(v * 3) % 3]);
        } else out.copy(riser);
      } else if (slope < 0.08 && h < VALLEY + 3 && (!near || near.dist > hw + 5)) {
        const c = Math.cos(0.35);
        const sn = Math.sin(0.35);
        const px = (x * c + z * sn) / 28;
        const pz = (-x * sn + z * c) / 20;
        const fx = px - Math.floor(px);
        const fz = pz - Math.floor(pz);
        if (Math.min(fx, 1 - fx) * 28 < 1.4 || Math.min(fz, 1 - fz) * 20 < 1.4) out.copy(bund);
        else {
          const v = cellHash(px, pz, 5);
          out.copy(v < 0.08 ? PADDY[6] : PADDY[Math.floor(((v - 0.08) / 0.92) * 6)]);
        }
      } else {
        out.copy(meadow).lerp(forest[0], ss(fbm(x / 70, z / 70, 2, 4), 0.4, 0.7));
        if (slope > 0.3) out.lerp(forest[1], Math.min(1, (slope - 0.3) * 2));
      }
      if (near && near.dist < hw + 4) out.lerp(shoulder, 0.3);
    },
  });
  group.add(terrain.mesh);
  const H = terrain.heightAt;
  const water = (x: number, z: number) => {
    if (!((dRiver(x, z) < RIVER_W / 2 + 0.8 || dPond(x, z) < 0.8) && H(x, z) < WATER_Y + 0.05)) return false;
    const n = track.nearest(x, z, 1);
    return !(n && n.dist < hw + 1.5); // the bridge deck is dry
  };

  // ── Batches ─────────────────────────────────────────────────────────────
  const lit = kit.lit;
  if (!glowMat) glowMat = glowMaterial();
  const glow = new ChunkBatch(400, glowMat, { castShadow: false, receiveShadow: false, name: 'lanterns' });
  const far = new ChunkBatch(1200, undefined, { castShadow: false, receiveShadow: false, name: 'mountains' });
  const at = (frac: number, lateral: number, opts: { ground?: boolean; yOff?: number; along?: boolean; yaw?: number } = {}) => {
    const p = frameOn(track, frac, lateral);
    const y = (opts.ground ?? Math.abs(lateral) > 8 ? H(p.x, p.z) : p.y) + (opts.yOff ?? 0);
    return { m: M(p.x, y, p.z, (opts.along ? p.head : p.face) + (opts.yaw ?? 0)), p, y };
  };
  mountainRing(far, rnd, 720, 980, 34, 60, 180, ['#8fbf8a', '#9fb9b0', '#b4c2d4'], 160, 20);
  const clouds = cloudLayer(12, rnd, cloudRing(q).radius * 0.8, cloudRing(q).height * 0.8);
  group.add(clouds.group);

  // ── Water: river ribbon + pond, flat vertex-coloured slabs ──────────────
  {
    const waterC = '#7cc4cf';
    const rho0 = POND.rho + 8;
    const rho1 = (size / 2 - 3) / Math.max(Math.abs(Math.cos(TH_R)), Math.abs(Math.sin(TH_R)));
    const piece = 90;
    for (let a = rho0; a < rho1; a += piece) {
      const b = Math.min(rho1, a + piece);
      const n = Math.max(2, Math.ceil((b - a) / 6));
      const pos: number[] = [];
      const idx: number[] = [];
      for (let k = 0; k <= n; k++) {
        const rho = a + ((b - a) * k) / n;
        const th = riverTh(rho);
        const half = (RIVER_W / 2 + 1.2) / rho;
        for (const s of [-1, 1]) pos.push(Math.cos(th + s * half) * rho, WATER_Y, Math.sin(th + s * half) * rho);
        if (k < n) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      const ng = g.toNonIndexed();
      ng.computeVertexNormals();
      // make sure the faces point up
      const nn = ng.attributes.normal as THREE.BufferAttribute;
      if (nn.getY(0) < 0) {
        const pa = ng.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pa.count; i += 3) {
          const x = pa.getX(i + 1);
          const y = pa.getY(i + 1);
          const z = pa.getZ(i + 1);
          pa.setXYZ(i + 1, pa.getX(i + 2), pa.getY(i + 2), pa.getZ(i + 2));
          pa.setXYZ(i + 2, x, y, z);
        }
        ng.computeVertexNormals();
      }
      lit.addGeom(ng, waterC);
    }
    const pond = new THREE.CircleGeometry(POND.r + 1.5, 18);
    pond.rotateX(-Math.PI / 2);
    lit.add(tpl([part(pond, waterC)]), M(pondXZ.x, WATER_Y, pondXZ.z));
    // reeds and stepping stones around the pond
    for (let k = 0; k < 26; k++) {
      const a = rnd() * TAU;
      const r = POND.r + 1 + rnd() * 3;
      const x = pondXZ.x + Math.cos(a) * r;
      const z = pondXZ.z + Math.sin(a) * r;
      lit.add(tpl([part(cone(0.35, 1.6, 4), '#7f9f52', M(0, 0.8, 0)), part(cone(0.25, 1.3, 4), '#94b05e', M(0.3, 0.65, 0.2))]), M(x, Math.max(WATER_Y, H(x, z)), z, rnd() * 6));
    }
  }

  // ── Stone bridge: deck, barrel arch, spandrels and parapets ─────────────
  {
    const stone = '#b8b2a7';
    const stoneD = '#a39d92';
    const f0 = bridgeF;
    const PL = track.limit + 0.3; // parapet centre line
    for (let t = -BRIDGE_HALF; t <= BRIDGE_HALF; t += 1) {
      const fr = f0 + t / L;
      const f = track.frameAt(fr);
      const head = Math.atan2(f.t.x, f.t.z);
      const m = M(f.p.x, f.p.y, f.p.z, head);
      const p: THREE.BufferGeometry[] = [];
      // deck slab under the road
      p.push(part(box(PL * 2 + 0.6, 0.7, 1.08), stoneD, M(0, -0.38, 0)));
      // parapets (inner face at the bike's barrier limit)
      for (const s of [-1, 1]) {
        p.push(part(box(0.55, 0.85, 1.08), stone, M(s * PL, 0.42, 0)));
        p.push(part(box(0.7, 0.14, 1.1), stoneD, M(s * PL, 0.9, 0)));
      }
      // arch: the vault ceiling and spandrel walls down to the arch line
      const aw = 8.5;
      const archTop = WATER_Y + 1.9;
      const bottom = Math.abs(t) < aw ? WATER_Y - 1.2 + (archTop - WATER_Y + 1.2) * Math.sqrt(1 - (t / aw) ** 2) : WATER_Y - 1.4;
      const top = f.p.y - 0.7;
      if (top > bottom + 0.05) {
        for (const s of [-1, 1]) p.push(part(box(0.6, top - bottom, 1.08), stone, M(s * PL, bottom - f.p.y + (top - bottom) / 2, 0)));
        if (Math.abs(t) < aw) p.push(part(box(PL * 2, 0.45, 1.08), stoneD, M(0, bottom - f.p.y + 0.22, 0)));
        else p.push(part(box(PL * 2, top - bottom, 1.08), stoneD, M(0, bottom - f.p.y + (top - bottom) / 2, 0)));
      }
      lit.add(tpl(p), m);
    }
    // end posts with name plates
    for (const t of [-BRIDGE_HALF - 0.6, BRIDGE_HALF + 0.6]) {
      for (const s of [-1, 1]) {
        const a = at(f0 + t / L, s * PL, { ground: false, along: true });
        lit.add(tpl([part(box(0.8, 1.5, 0.8), '#a39d92', M(0, 0.75, 0)), part(cone(0.62, 0.4, 4), '#a39d92', M(0, 1.7, 0, Math.PI / 4))]), a.m);
        kit.colliders.push({ kind: 'circle', x: a.p.x, z: a.p.z, r: 0.5, tag: 'wall' });
      }
    }
    const a = at(f0 - (BRIDGE_HALF + 0.6) / L, PL, { ground: false, along: true });
    atlas.quad(atlas.text('石橋 · ISHIBASHI', '#3a2f2c', '#d8d2c4'), a.m.clone().multiply(M(0, 1.0, -0.42, Math.PI)), 1.5, 0.33);
    const c = track.frameAt(f0);
    kit.location(kit.freeSite(c.p.x, c.p.y, c.p.z, 0), 'ishibashi-bridge', 'Ishibashi Stone Bridge', 'bridge', 'A humped stone bridge over the little Kayano river.', 24, '石橋');
  }

  // ── Water-wheel mill on the downstream bank ─────────────────────────────
  let wheel: THREE.Mesh | null = null;
  let wheelYaw = 0;
  const millSite = (() => {
    const rho = RHO_ROAD + 34;
    const th = riverTh(rho);
    const lat = RIVER_W / 2 + 5.2; // hut centre from the river centre line
    const off = lat / rho;
    const x = Math.cos(th + off) * rho;
    const z = Math.sin(th + off) * rho;
    // site +Z faces the river
    const tx = Math.cos(th) * rho - x;
    const tz = Math.sin(th) * rho - z;
    return kit.freeSite(x, VALLEY - 0.2, z, Math.atan2(tx, tz));
  })();
  {
    const s = millSite;
    const p: THREE.BufferGeometry[] = [];
    p.push(part(box(6.2, 4.2, 5.4), '#a39d92', M(0, -2.0, 0)));
    p.push(part(box(5.4, 3.0, 4.4), '#a8724f', M(0, 1.5, -0.3)));
    p.push(part(box(5.5, 0.9, 4.5), '#6e4a36', M(0, 0.45, -0.3)));
    p.push(part(gableRoof(6.4, 5.6, 2.4), '#c2a46a', M(0, 3.0, -0.3)));
    p.push(part(box(6.6, 0.28, 0.5), '#8a7a5a', M(0, 5.35, -0.3)));
    p.push(part(box(1.2, 2.0, 0.08), '#3a2f2c', M(-1.4, 1.0, -2.55)));
    // axle housing towards the river
    p.push(part(cyl(0.22, 0.22, 4.2, 6), '#6e4a36', M(0, WATER_Y + 1.35 - s.y, 4.2, 0, 1, 1, 1, Math.PI / 2)));
    kit.add(tpl(p), s);
    kit.boxCol(s, 0, -0.3, 2.8, 2.3);
    // the wheel (own mesh, spun in update)
    const wp: THREE.BufferGeometry[] = [];
    const R = 2.5;
    for (const x of [-0.55, 0.55]) wp.push(part(new THREE.TorusGeometry(R, 0.12, 4, 16), '#7a5a42', M(x, 0, 0, Math.PI / 2)));
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU;
      wp.push(part(box(1.3, 0.1, 0.75), '#a8724f', M(0, Math.cos(a) * R, Math.sin(a) * R, 0, 1, 1, 1, a)));
      if (k % 2 === 0) wp.push(part(box(0.12, R * 2, 0.12), '#6e4a36', M(0, 0, 0, 0, 1, 1, 1, a)));
    }
    wp.push(part(cyl(0.3, 0.3, 1.4, 8), '#5e4433', M(0, 0, 0, 0, 1, 1, 1, 0, Math.PI / 2)));
    const geo = tplGeometry(tpl(wp));
    wheel = new THREE.Mesh(geo, VC_MAT);
    wheel.castShadow = true;
    wheel.receiveShadow = true;
    const wc = kit.w(s, 0, 6.4);
    wheel.position.set(wc.x, WATER_Y + 1.35, wc.z);
    // axle along the site's Z (towards the river): wheel plane follows the flow
    wheelYaw = s.yaw + Math.PI / 2;
    wheel.rotation.set(0, wheelYaw, 0, 'YXZ');
    wheel.name = 'water-wheel';
    group.add(wheel);
    // a wooden flume feeding the wheel from upstream
    const fl: THREE.BufferGeometry[] = [];
    fl.push(part(box(0.8, 0.35, 7), '#8a6249', M(0, WATER_Y + 4.1 - s.y, -3.4)));
    for (const z of [-6.2, -3.4]) fl.push(part(box(0.18, 4.8, 0.18), '#6e4a36', M(0, WATER_Y + 1.7 - s.y, z)));
    kit.add(tpl(fl), s, 0, 0, 6.4, Math.PI / 2);
    kit.location(s, 'mizuguruma-mill', 'Water Wheel Mill', 'landmark', 'An old rice-polishing mill, its wheel still turning in the river.', 20, '水車小屋');
    kit.npc(kit.freeSite(kit.w(s, -4.2, -1).x, VALLEY, kit.w(s, -4.2, -1).z, s.yaw), 0, 0, 0, 'work', 'Old Mizuno', ['My grandfather built this wheel. I just keep it turning.', 'Best photo is from the bridge — wheel, river and the hills behind.', 'Kids say a kappa lives in the pond up the river. I say it’s just turtles.']);
  }

  // ── Michi-no-eki: market stalls and nobori flags ────────────────────────
  {
    const s = rest;
    const stall = (cx: number, cz: number, awning: string) => {
      const p: THREE.BufferGeometry[] = [];
      for (const x of [-2.6, 2.6]) for (const z of [-1.6, 1.6]) p.push(part(box(0.14, 2.6, 0.14), 'woodDark', M(x, 1.3, z)));
      for (let i = 0; i < 6; i++) p.push(part(box(5.8 / 6, 0.08, 4), i % 2 ? awning : 'cream', M(-2.9 + (i + 0.5) * (5.8 / 6), 2.75, 0, 0, 1, 1, 1, 0.18)));
      p.push(part(box(5, 0.9, 1.4), 'woodLight', M(0, 0.45, 0.6)));
      const goods = ['#e05a4f', '#f6f3ea', '#f08a3a', '#7fbf6a', '#c58bff', '#e8b84a'];
      for (let k = 0; k < 8; k++) {
        p.push(part(box(0.55, 0.22, 0.45), '#a8724f', M(-2.1 + k * 0.6, 1.0, 0.6)));
        p.push(part(blob(0.18, 0, k, 0.2), goods[k % goods.length], M(-2.1 + k * 0.6, 1.22, 0.6, 0, 1.2, 0.6, 1)));
      }
      kit.add(tpl(p), s, cx, 0, cz);
      kit.boxCol(s, cx, cz + 0.6, 2.5, 0.7, 0, 'small');
      for (const x of [-2.6, 2.6]) kit.circleCol(s, cx + x, cz - 1.6, 0.15, 'small');
    };
    stall(21, -8, '#e2553e');
    stall(28, -8, '#3f8f4f');
    kit.npc(s, 21, -10.2, 0, 'work', 'Grandma Fumi', ['Daikon, kabocha, sweet persimmons — all from my own field!', 'Take a persimmon for the road. No, no, no money. Take two.', 'The school field is perfect for practising tight turns. Sundays only!']);
    const nob = ['新鮮野菜', '直売所', '柿', '新米'];
    nob.forEach((t, k) => {
      const lx = 17.5 + k * 3.8;
      kit.add(tpl([part(cyl(0.05, 0.05, 4.6, 4), 'woodDark', M(0, 2.3, 0)), part(box(0.7, 0.05, 0.05), 'woodDark', M(0.35, 4.4, 0))]), s, lx, 0, -2.8);
      kit.circleCol(s, lx, -2.8, 0.1, 'small');
      const r = atlas.text(t, '#ffffff', k % 2 ? '#3f8f4f' : '#e2553e', { vertical: true });
      atlas.quad(r, kit.L(s, lx + 0.37, 3.0, -2.8), 0.68, 2.7, false, true);
    });
  }

  // ── Village: thatched and tiled farmhouses ──────────────────────────────
  const thatchTpls: Tpl[] = [0, 1].map((v) => {
    const w = 9 + v;
    const d = 6.5 + v * 0.5;
    const p: THREE.BufferGeometry[] = [];
    p.push(part(box(w + 0.4, 2.4, d + 0.4), 'stone', M(0, -0.9, 0)));
    p.push(part(box(w, 2.8, d), 'plaster', M(0, 0.3 + 1.4, 0)));
    p.push(part(box(w + 0.05, 1.0, d + 0.05), 'woodDark', M(0, 0.8, 0)));
    for (const x of [-w / 2, -w / 6, w / 6, w / 2]) p.push(part(box(0.24, 2.8, 0.24), 'wood', M(x, 1.7, d / 2)));
    p.push(part(box(2.2, 2.0, 0.08), '#5e4433', M(w * 0.15, 1.3, d / 2 + 0.05)));
    p.push(part(box(1.8, 1.0, 0.06), 'cream', M(-w * 0.25, 1.9, d / 2 + 0.05)));
    p.push(part(hipRoof(w + 2.6, d + 2.6, 4.8), '#c2a46a', M(0, 3.0, 0)));
    p.push(part(box(w * 0.55, 0.5, 0.9), '#8a7a5a', M(0, 7.7, 0)));
    p.push(part(hipRoof(w + 2.7, d + 2.7, 0.5), '#a88a56', M(0, 2.95, 0)));
    return tpl(p);
  });
  const persimmon: Tpl[] = [0, 1].map((v) => {
    const p: THREE.BufferGeometry[] = [part(cyl(0.18, 0.26, 2.0, 5), 'woodDark', M(0, 1.0, 0, 0, 1, 1, 1, 0.05))];
    p.push(part(blob(1.7, 0, 21 + v, 0.2), v ? '#7a9a48' : '#5e8f4a', M(0, 2.8, 0, 0, 1.15, 0.8, 1.15)));
    p.push(part(blob(1.1, 0, 25 + v, 0.2), v ? '#8aa650' : '#6a9a50', M(0.8, 3.3, 0.4, 0, 1, 0.8, 1)));
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4 + v;
      p.push(part(ico(0.17, 0), '#f08a3a', M(Math.cos(a) * 1.7, 2.3 + (k % 3) * 0.5, Math.sin(a) * 1.7)));
    }
    return tpl(p);
  });
  for (const h of houses) {
    const a = at(h.frac, h.lat, { ground: false });
    if (h.thatch) lit.add(thatchTpls[h.seed % 2], a.m);
    else lit.add(japaneseHouse(h.seed), a.m);
    const hs = kit.freeSite(a.p.x, a.y, a.p.z, a.p.face);
    kit.boxCol(hs, 0, 0, 5, 3.6);
    // a persimmon tree and a little vegetable plot in the yard
    if (h.seed % 2) {
      lit.add(persimmon[h.seed % 2], kit.L(hs, 6.8, 0, -1.5, h.seed));
      kit.circleCol(hs, 6.8, -1.5, 0.35, 'tree');
    }
    const g: THREE.BufferGeometry[] = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) g.push(part(blob(0.32, 0, r * 4 + c, 0.25), r % 2 ? '#7fbf6a' : '#5e9e5c', M(-6.8 + c * 0.9, 0.2, -2 + r * 1.1, 0, 1, 0.6, 1)));
    g.push(part(box(4, 0.15, 3.6), '#a8865e', M(-5.45, 0.02, -0.9)));
    kit.add(tpl(g), hs);
  }
  {
    const c = frameOn(track, F((U.village[0] + U.village[1]) / 2), 0);
    kit.location(kit.freeSite(c.x, c.y, c.z, 0), 'kayano-village', 'Kayano Village', 'village', 'A quiet farm village of thatched kayabuki and tiled roofs.', 45, '茅野村');
  }

  // ── Tanaka Farm Machinery: tractor and transplanter on the forecourt ────
  {
    const s = shop;
    const tr: THREE.BufferGeometry[] = [];
    tr.push(part(box(1.4, 1.0, 2.6), '#e2553e', M(0, 1.1, 0.3)));
    tr.push(part(box(1.3, 1.2, 1.2), '#e2553e', M(0, 1.7, -0.8)));
    tr.push(part(box(1.35, 0.8, 1.1), '#3d4b5f', M(0, 2.2, -0.8)));
    tr.push(part(box(1.6, 0.08, 1.5), '#e2553e', M(0, 2.65, -0.8)));
    for (const x of [-0.85, 0.85]) {
      tr.push(part(cyl(0.85, 0.85, 0.5, 10), '#2b2a2e', M(x, 0.85, -0.9, 0, 1, 1, 1, 0, Math.PI / 2)));
      tr.push(part(cyl(0.48, 0.48, 0.35, 8), '#2b2a2e', M(x * 0.9, 0.48, 1.2, 0, 1, 1, 1, 0, Math.PI / 2)));
    }
    tr.push(part(cyl(0.06, 0.06, 0.8, 4), '#5d6470', M(0.4, 2.0, 1.0)));
    kit.add(tpl(tr), s, -7.5, 0, -3, 0.4);
    kit.boxCol(s, -7.5, -3, 1.0, 1.6, 0.4, 'car');
    const tp: THREE.BufferGeometry[] = [];
    tp.push(part(box(1.6, 0.6, 1.4), '#f2f2ee', M(0, 0.9, -0.6)));
    tp.push(part(box(2.4, 0.2, 1.4), '#3f8f4f', M(0, 0.9, 0.6, 0, 1, 1, 1, -0.4)));
    for (const x of [-0.7, 0.7]) tp.push(part(cyl(0.45, 0.45, 0.12, 8), '#2b2a2e', M(x, 0.45, -0.6, 0, 1, 1, 1, 0, Math.PI / 2)));
    tp.push(part(box(0.06, 0.06, 1.4), '#5d6470', M(0, 1.3, -1.6, 0, 1, 1, 1, 0.4)));
    kit.add(tpl(tp), s, 7.5, 0, -1.5, -0.3);
    kit.boxCol(s, 7.5, -1.5, 1.3, 1.1, -0.3, 'small');
  }

  // ── Kayano Elementary School + sports ground ────────────────────────────
  {
    const s = school;
    const p: THREE.BufferGeometry[] = [];
    const bw = 44;
    const bz = -67;
    p.push(part(box(bw, 7.6, 9), '#f2efe6', M(0, 3.8, bz)));
    p.push(part(box(bw + 0.6, 0.5, 9.6), '#9aa3ad', M(0, 7.85, bz)));
    p.push(part(box(bw + 0.2, 0.35, 9.2), '#cfcac0', M(0, 3.8, bz)));
    // clock tower over the entrance
    p.push(part(box(6, 10.5, 7), '#f2efe6', M(0, 5.25, bz + 1)));
    p.push(part(box(6.6, 0.5, 7.6), '#9aa3ad', M(0, 10.7, bz + 1)));
    p.push(part(cyl(1.1, 1.1, 0.2, 14), 'white', M(0, 8.8, bz + 4.55, 0, 1, 1, 1, Math.PI / 2)));
    p.push(part(box(0.1, 0.8, 0.06), '#2b2a2e', M(0, 9.1, bz + 4.68)));
    p.push(part(box(0.6, 0.1, 0.06), '#2b2a2e', M(0.25, 8.8, bz + 4.68)));
    p.push(part(box(3.6, 2.6, 0.1), '#3d4b5f', M(0, 1.3, bz + 4.55)));
    kit.add(tpl(p), s);
    const win: THREE.BufferGeometry[] = [];
    for (const y of [2.2, 5.6]) for (let k = 0; k < 12; k++) {
      const x = -bw / 2 + 2.2 + k * 3.65;
      if (Math.abs(x) < 3.6) continue;
      win.push(part(box(2.4, 1.5, 0.06), '#bfe3ff', M(x, y, bz + 4.53)));
    }
    kit.glow.add(tpl(win), s.m);
    kit.boxCol(s, 0, bz, bw / 2, 4.5);
    kit.boxCol(s, 0, bz + 1, 3, 3.6);
    kit.sign(s, '茅野小学校 · KAYANO ELEMENTARY', 0, 7.0, bz + 4.6, 9, '#2b2a2e', '#f2efe6');
    // gate posts at the entrance
    for (const x of [-7.6, 7.6]) {
      kit.add(tpl([part(box(0.9, 2.2, 0.9), '#c9c3b8', M(0, 1.1, 0)), part(box(1.1, 0.2, 1.1), '#a39d92', M(0, 2.3, 0))]), s, x, 0, -1.5);
      kit.boxCol(s, x, -1.5, 0.45, 0.45, 0, 'wall');
    }
    const plate = atlas.text('茅野小学校', '#2b2a2e', '#f6f3ea', { vertical: true });
    atlas.quad(plate, kit.L(s, -7.6, 1.2, -1.04), 0.36, 1.45);
    // running track oval + goals + climbing frame + iron bars
    const tk: THREE.BufferGeometry[] = [];
    const n = 48;
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * TAU;
      const a1 = ((k + 1) / n) * TAU;
      const x0 = Math.cos(a0) * 27;
      const z0 = -33 + Math.sin(a0) * 19;
      const x1 = Math.cos(a1) * 27;
      const z1 = -33 + Math.sin(a1) * 19;
      const len = Math.hypot(x1 - x0, z1 - z0);
      tk.push(part(box(0.22, 0.03, len), 'white', M((x0 + x1) / 2, 0.11, (z0 + z1) / 2, Math.atan2(x1 - x0, z1 - z0))));
    }
    kit.add(tpl(tk), s);
    for (const z of [-11, -55]) {
      const gp: THREE.BufferGeometry[] = [];
      for (const x of [-3.6, 3.6]) gp.push(part(cyl(0.07, 0.07, 2.4, 6), 'white', M(x, 1.2, 0)));
      gp.push(part(box(7.3, 0.12, 0.12), 'white', M(0, 2.4, 0)));
      gp.push(part(box(7.2, 2.3, 1.6), '#e9eef2', M(0, 1.2, z < -30 ? -0.85 : 0.85, 0, 1, 1, 0.02)));
      kit.add(tpl(gp), s, 0, 0, z);
      for (const x of [-3.6, 3.6]) kit.circleCol(s, x, z, 0.15, 'small');
    }
    const jg: THREE.BufferGeometry[] = [];
    for (let i = 0; i <= 3; i++) for (let j = 0; j <= 2; j++) jg.push(part(cyl(0.05, 0.05, 2.6, 4), i % 2 ? '#e2553e' : '#5b8fd9', M(i * 1.2, 1.3, j * 1.2)));
    for (let lv = 1; lv <= 2; lv++) for (let i = 0; i <= 3; i++) jg.push(part(cyl(0.04, 0.04, 2.4, 4), '#f2c14e', M(i * 1.2, lv * 1.2, 1.2, 0, 1, 1, 1, Math.PI / 2)));
    kit.add(tpl(jg), s, -31, 0, -48);
    kit.boxCol(s, -29.2, -46.8, 1.9, 1.3, 0, 'small');
    kit.add(tpl([part(box(0.1, 1.4, 0.1), '#9aa3ad', M(-1, 0.7, 0)), part(box(0.1, 1.4, 0.1), '#9aa3ad', M(1, 0.7, 0)), part(cyl(0.04, 0.04, 2, 4), '#9aa3ad', M(0, 1.35, 0, 0, 1, 1, 1, 0, Math.PI / 2))]), s, 29, 0, -20);
    kit.boxCol(s, 29, -20, 1.05, 0.1, 0, 'small');
    // cherry trees around the sports ground
    const sak: { x: number; y: number; z: number }[] = [];
    for (let k = 0; k < 7; k++) {
      for (const side of [-1, 1]) {
        const w = kit.w(s, side * 36.5, -14 - k * 6.5);
        sak.push({ x: w.x, y: s.y, z: w.z });
        kit.treeCol(w.x, w.z, 0.35);
      }
    }
    addTrees(lit, 'sakura', sak, rnd, 1.05);
    kit.location(s, 'kayano-school', 'Kayano Elementary School', 'landmark', 'The village school and its dusty sports ground.', 34, '茅野小学校');
    kit.npc(s, 5.5, -4, -0.3, 'idle', 'Mr. Yamada', ['School’s out! The sports ground is yours — mind the goalposts.', 'Our sports day slalom record is held by a teacher. Me. Beat it if you can.', 'The children swear there’s a charm hidden by the climbing frame. Children say many things.']);
  }

  // ── Persimmon orchard ───────────────────────────────────────────────────
  const orchardTrees: THREE.Vector2[] = [];
  {
    const s = orchard;
    const rows = Math.round(7 * Math.max(0.7, qs));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 9; c++) {
        const lx = -34 + c * 8.5 + (r % 2) * 2;
        const lz = -16 - r * 8;
        if (Math.abs(lx) < 4 && r < 2) continue;
        const w = kit.w(s, lx, lz);
        if (water(w.x, w.z) || Math.min(dRiver(w.x, w.z) - RIVER_W / 2, 99) < 6) continue;
        orchardTrees.push(new THREE.Vector2(w.x, w.z));
        lit.add(persimmon[(r + c) % 2], M(w.x, H(w.x, w.z) - 0.1, w.z, r * 1.7 + c, 0.95 + ((r * 7 + c) % 5) * 0.06));
        kit.treeCol(w.x, w.z, 0.35);
      }
    }
    // farm shed + honour-system stand
    const p: THREE.BufferGeometry[] = [part(box(5, 2.8, 3.6), '#a8724f', M(0, 1.4, 0)), part(gableRoof(5.6, 4.4, 1.4), '#6f7a8a', M(0, 2.8, 0)), part(box(1.8, 2, 0.08), '#5e4433', M(0, 1, 1.82))];
    kit.add(tpl(p), s, -6, 0, -5.5);
    kit.boxCol(s, -6, -5.5, 2.5, 1.8);
    const st: THREE.BufferGeometry[] = [part(box(1.8, 0.9, 0.8), 'woodLight', M(0, 0.45, 0)), part(box(2, 0.1, 1), '#6f7a8a', M(0, 1.9, 0)), part(box(0.08, 1.9, 0.08), 'woodDark', M(-0.9, 0.95, -0.4)), part(box(0.08, 1.9, 0.08), 'woodDark', M(0.9, 0.95, -0.4))];
    for (let k = 0; k < 6; k++) st.push(part(ico(0.13, 0), '#f08a3a', M(-0.6 + (k % 3) * 0.6, 0.98, (k < 3 ? -0.15 : 0.15))));
    kit.add(tpl(st), s, 4.5, 0, -3);
    kit.boxCol(s, 4.5, -3, 0.95, 0.45, 0, 'small');
    kit.interact(s, 4.5, -2.0, { id: 'mujin-stand', r: 1.6, action: 'read', label: 'Honour stand', lines: ['無人販売 · Honour stand', 'Sweet persimmons, three for ¥100. Coins in the tin, please!'] });
    kit.npc(s, 1.5, -7, 0.4, 'work', 'Farmer Goto', ['Kaki season! The orange ones are sweet, the hard ones you dry.', 'I lost my lucky charm somewhere deep between the rows. Keep an eye out.']);
    kit.location(s, 'kaki-orchard', 'Persimmon Orchard', 'landmark', 'Rows of persimmon trees heavy with orange fruit.', 30, '柿の果樹園');
  }

  // ── Kodama Shrine: cedar grove and sacred tree ──────────────────────────
  {
    const s = shrine;
    const gp: THREE.Vector2[] = [];
    const want = Math.round(130 * Math.max(0.6, qs));
    for (let k = 0; k < want * 4 && gp.length < want; k++) {
      const lx = (rnd() - 0.5) * 90;
      const lz = -18 - rnd() * 75;
      if (Math.abs(lx) < 8.5 && lz > -21) continue;
      const w = kit.w(s, lx, lz);
      const n = track.nearest(w.x, w.z, 2);
      if (n && n.dist < hw + 7) continue;
      if (gp.some((v) => Math.hypot(v.x - w.x, v.y - w.z) < 3.2)) continue;
      gp.push(new THREE.Vector2(w.x, w.z));
    }
    for (const v of gp) kit.treeCol(v.x, v.y, 0.5);
    addTrees(lit, 'cedar', gp.map((v) => ({ x: v.x, y: H(v.x, v.y), z: v.y })), rnd, 1.35);
    // sacred cedar with shimenawa
    const sc = kit.w(s, -7.5, -9);
    const sy = s.y;
    lit.add(tpl([part(cyl(0.9, 1.2, 9, 8), '#6e4a36', M(0, 4.5, 0)), ...[0, 1, 2, 3].map((i) => part(cone(3.6 - i * 0.6, 4, 7), i % 2 ? '#3f7a58' : '#4a8a64', M(0, 8 + i * 2.6, 0, i))), part(new THREE.TorusGeometry(1.15, 0.16, 5, 12), '#e8d49a', M(0, 2.6, 0, 0, 1, 1, 1, Math.PI / 2))]), M(sc.x, sy, sc.z));
    for (let k = 0; k < 5; k++) lit.add(tpl([part(box(0.18, 0.5, 0.04), 'white', M(0, 0, 0))]), M(sc.x + Math.cos(k * 1.25) * 1.3, sy + 2.25, sc.z + Math.sin(k * 1.25) * 1.3, -k * 1.25 + Math.PI / 2));
    kit.treeCol(sc.x, sc.z, 1.3);
    const ln = stoneLanternTpl();
    const lg = stoneLanternGlow();
    for (const x of [-4, 4]) {
      kit.add(ln, s, x, 0, 0.8);
      glow.add(lg, kit.L(s, x, 0, 0.8));
      kit.circleCol(s, x, 0.8, 0.4, 'small');
    }
  }

  // ── Bus stop, jizō row and the bamboo path ──────────────────────────────
  {
    const s = bus;
    const p: THREE.BufferGeometry[] = [];
    p.push(part(box(4.2, 2.5, 0.12), '#a8724f', M(0, 1.25, -1.4)));
    for (const x of [-2.1, 2.1]) p.push(part(box(0.12, 2.5, 1.6), '#a8724f', M(x, 1.25, -0.6)));
    p.push(part(box(4.8, 0.12, 2.4), '#8f9aa6', M(0, 2.6, -0.5, 0, 1, 1, 1, -0.12)));
    p.push(part(box(3.4, 0.1, 0.5), 'woodLight', M(0, 0.5, -1.0)));
    for (const x of [-1.5, 1.5]) p.push(part(box(0.1, 0.5, 0.4), 'woodDark', M(x, 0.25, -1.0)));
    kit.add(tpl(p), s, 0, 0, 0);
    kit.boxCol(s, 0, -1.4, 2.15, 0.12);
    kit.boxCol(s, -2.1, -0.6, 0.1, 0.8);
    kit.boxCol(s, 2.1, -0.6, 0.1, 0.8);
    kit.interact(s, 0, -0.4, { id: 'bus-bench', r: 1.4, action: 'rest', label: 'Bus stop bench' }, 0.6);
    kit.add(tpl([part(cyl(0.05, 0.05, 2.6, 5), '#9aa3ad', M(0, 1.3, 0)), part(cyl(0.45, 0.45, 0.06, 12), '#e2553e', M(0, 2.6, 0, 0, 1, 1, 1, Math.PI / 2))]), s, 3.4, 0, 0.6);
    kit.circleCol(s, 3.4, 0.6, 0.12, 'small');
    atlas.quad(atlas.text('茅野口 · KAYANO-GUCHI', '#ffffff', '#e2553e'), kit.L(s, 3.4, 2.0, 0.66), 1.2, 0.26, false, true);
    kit.vending(s, -3.4, -0.6, 0, '#eef2f6', 'Drinks machine');
    kit.npc(s, 1.2, -0.7, 0, 'sit', 'Hana', ['The bus comes twice a day. I always miss the first one.', 'My grandpa says the jizō in the bamboo watch over travellers. Follow the little path behind me.']);
    // jizō row by the road
    const jz = tpl([part(cyl(0.22, 0.3, 0.7, 6), 'stone', M(0, 0.35, 0)), part(ico(0.24, 0), 'stone', M(0, 0.9, 0)), part(cone(0.34, 0.32, 6), 'red', M(0, 0.62, 0.02, 0, 1, 1, 1, Math.PI))]);
    for (let k = 0; k < 6; k++) kit.add(jz, s, -6.5 - k * 0.8, 0, -1.2, 0, 0.9 + (k % 2) * 0.12);
    kit.boxCol(s, -8.5, -1.2, 2.5, 0.35, 0, 'small');
    kit.add(hokoraTpl(), s, -11.5, 0, -1.6);
    kit.boxCol(s, -11.5, -1.6, 0.8, 0.7, 0, 'small');
  }
  // bamboo grove around a winding path to the hidden jizō
  {
    const bambooTpls = [0, 1, 2].map((v) => {
      const p: THREE.BufferGeometry[] = [];
      const n = 5 + v;
      for (let k = 0; k < n; k++) {
        const a = k * 2.3 + v;
        const r = 0.3 + (k % 3) * 0.25;
        const h = 8 + ((k * 7 + v) % 4);
        const lean = ((k % 3) - 1) * 0.05;
        p.push(part(cyl(0.07, 0.1, h, 5), k % 2 ? '#8fbf5a' : '#7aa84e', M(Math.cos(a) * r, h / 2, Math.sin(a) * r, 0, 1, 1, 1, lean, -lean)));
        for (const [yy, sc] of [
          [h - 0.6, 0.75],
          [h - 2.2, 0.6],
        ] as const)
          p.push(part(blob(sc, 0, k + v * 5 + yy, 0.35), k % 2 ? '#9fcf6a' : '#86b85a', M(Math.cos(a) * r - lean * yy, yy, Math.sin(a) * r + lean * yy * 0.5, a, 0.8, 1.7, 0.8)));
      }
      return tpl(p);
    });
    const pathPts: THREE.Vector2[] = [];
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;
      const w = kit.w(bus, -4 + Math.sin(t * 5) * 4 * t, -2 - t * 76);
      pathPts.push(new THREE.Vector2(w.x, w.z));
    }
    const nearPath = (x: number, z: number) => pathPts.some((v) => Math.hypot(v.x - x, v.y - z) < 3.4);
    const clusters: THREE.Vector2[] = [];
    const want = Math.round(70 * Math.max(0.6, qs));
    for (let k = 0; k < want * 5 && clusters.length < want; k++) {
      const lx = -4 + (rnd() - 0.5) * 46;
      const lz = -6 - rnd() * 86;
      const w = kit.w(bus, lx, lz);
      if (nearPath(w.x, w.z) || Math.hypot(w.x - jizoAt.x, w.z - jizoAt.z) < 7) continue;
      const n = track.nearest(w.x, w.z, 2);
      if (n && n.dist < hw + 6) continue;
      if (clusters.some((c) => Math.hypot(c.x - w.x, c.y - w.z) < 3)) continue;
      clusters.push(new THREE.Vector2(w.x, w.z));
    }
    for (const c of clusters) {
      lit.add(bambooTpls[Math.floor(rnd() * 3)], M(c.x, H(c.x, c.y) - 0.1, c.y, rnd() * TAU, 0.9 + rnd() * 0.3));
      kit.treeCol(c.x, c.y, 0.7);
    }
    // stepping stones along the path
    const stp = tpl([part(cyl(0.45, 0.5, 0.18, 7), '#c9c3b8', M(0, 0.06, 0))]);
    for (let k = 0; k < pathPts.length - 1; k++) {
      for (const t of [0, 0.5]) {
        const x = pathPts[k].x + (pathPts[k + 1].x - pathPts[k].x) * t;
        const z = pathPts[k].y + (pathPts[k + 1].y - pathPts[k].y) * t;
        lit.add(stp, M(x, H(x, z), z, k));
      }
    }
    // the hidden jizō clearing
    const jy = H(jizoAt.x, jizoAt.z);
    const js = kit.freeSite(jizoAt.x, jy, jizoAt.z, bus.yaw);
    const jz = tpl([part(cyl(0.3, 0.42, 1.0, 6), 'stone', M(0, 0.5, 0)), part(ico(0.34, 0), 'stone', M(0, 1.25, 0)), part(cone(0.48, 0.45, 6), 'red', M(0, 0.9, 0.03, 0, 1, 1, 1, Math.PI)), part(box(1.2, 0.3, 0.9), '#a39d92', M(0, 0.0, 0))]);
    kit.add(jz, js, 0, 0, -1.5);
    kit.add(jz, js, -1.4, 0, -1.2, 0.3, 0.8);
    kit.add(jz, js, 1.4, 0, -1.2, -0.3, 0.8);
    kit.boxCol(js, 0, -1.4, 2, 0.6, 0, 'small');
    kit.add(stoneLanternTpl(), js, 2.8, 0, 0.2);
    glow.add(stoneLanternGlow(), kit.L(js, 2.8, 0, 0.2));
    kit.circleCol(js, 2.8, 0.2, 0.4, 'small');
    kit.interact(js, 0, 0, { id: 'jizo-pray', r: 1.8, action: 'pray', label: 'Bamboo jizō' });
    kit.locations.push({ id: 'bamboo-jizo', name: 'Bamboo Grove Jizō', nameJa: '竹林の地蔵', kind: 'secret', x: js.x, y: jy, z: js.z, r: 9, blurb: 'Three little jizō hidden in the bamboo, watching over travellers.', onFootOnly: true });
  }

  // ── Kappa Pond (irrigation pond inside the loop) ────────────────────────
  {
    // on the road-facing shore, off to one side of where the river leaves
    const dirA = TH_R + 1.0;
    const x = pondXZ.x + Math.cos(dirA) * (POND.r + 7);
    const z = pondXZ.z + Math.sin(dirA) * (POND.r + 7);
    const y = H(x, z);
    const ps = kit.freeSite(x, y, z, Math.atan2(pondXZ.x - x, pondXZ.z - z));
    kit.add(tpl([part(box(0.12, 1.1, 0.12), 'woodDark', M(-0.45, 0.55, 0)), part(box(0.12, 1.1, 0.12), 'woodDark', M(0.45, 0.55, 0)), part(box(1.3, 0.8, 0.1), '#f2efe6', M(0, 1.2, 0))]), ps, 0, 0, -1.5, Math.PI);
    kit.circleCol(ps, 0, -1.5, 0.4, 'small');
    kit.interact(ps, 0, -2.7, { id: 'kappa-sign', r: 1.8, action: 'read', label: 'Pond sign', lines: ['かっぱ池 · Kappa Pond', 'Irrigation pond, dug 1712. Feeds every paddy in the valley.', '“Beware of kappa. Bow politely if you meet one.”'] });
    kit.locations.push({ id: 'kappa-pond', name: 'Kappa Pond', nameJa: 'かっぱ池', kind: 'landmark', x, y, z, r: 30, blurb: 'The old irrigation pond that waters the whole valley. Reach it on foot through the paddies.', onFootOnly: true });
  }

  // ── Rice drying racks, scarecrows, utility poles, road signs ───────────
  const hasa = tpl([
    ...[-3, -1, 1, 3].map((x) => part(box(0.12, 2.1, 0.12), 'woodDark', M(x, 1.05, 0))),
    part(box(6.4, 0.1, 0.1), 'woodDark', M(0, 1.8, 0)),
    part(box(6.2, 0.9, 0.5), '#e0c45a', M(0, 1.45, 0)),
    part(box(6.2, 0.15, 0.55), '#c9a84a', M(0, 1.05, 0)),
  ]);
  const scarecrow = tpl([part(box(0.1, 2, 0.1), 'woodDark', M(0, 1, 0)), part(box(1.6, 0.1, 0.1), 'woodDark', M(0, 1.5, 0)), part(box(0.8, 0.8, 0.3), '#5b7fa6', M(0, 1.3, 0)), part(ico(0.25, 0), 'cream', M(0, 2.0, 0)), part(cone(0.55, 0.3, 8), '#e0c45a', M(0, 2.2, 0))]);
  const padsAll = kit.terrainPads;
  const offPads = (x: number, z: number, m = 3) => !padsAll.some((pd) => Math.hypot(x - pd.x, z - pd.z) < pd.r + m);
  const placeOk = (x: number, z: number) => offPads(x, z) && !water(x, z) && dRiver(x, z) > RIVER_W / 2 + 3 && dPond(x, z) > 3;
  {
    let placed = 0;
    for (let k = 0; k < 200 && placed < Math.round(18 * Math.max(0.6, qs)); k++) {
      const fr = rnd();
      const fp = track.frameAt(fr).p;
      const u = uOf(fp.x, fp.z);
      if (Math.abs(du(u, U.crest)) < 0.12) continue;
      const lat = (rnd() < 0.5 ? -1 : 1) * (hw + 14 + rnd() * 30);
      const p = frameOn(track, fr, lat);
      if (!placeOk(p.x, p.z) || Math.abs(H(p.x, p.z) - VALLEY) > 1.2) continue;
      const kind = placed % 3 === 0 ? scarecrow : hasa;
      lit.add(kind, M(p.x, H(p.x, p.z), p.z, p.head + (kind === hasa ? 0 : rnd() * 6)));
      if (kind === hasa) {
        const s = kit.freeSite(p.x, H(p.x, p.z), p.z, p.head);
        kit.boxCol(s, 0, 0, 3.1, 0.3, 0, 'fence');
      } else kit.colliders.push({ kind: 'circle', x: p.x, z: p.z, r: 0.25, tag: 'small' });
      placed++;
    }
  }
  {
    // utility poles with wires along the inside of the loop
    const poleT = tpl([part(cyl(0.13, 0.16, 8.2, 6), '#9a9488', M(0, 4.1, 0)), part(box(1.8, 0.12, 0.12), '#5d6470', M(0, 7.5, 0)), part(cyl(0.22, 0.22, 0.6, 6), '#8f9aa6', M(0.5, 6.7, 0.25))]);
    const tops: { x: number; y: number; z: number; ok: boolean }[] = [];
    for (const pl of track.placements(34, hw + 3.1)) {
      const fr = pl.i / track.count;
      const ok = offPads(pl.p.x, pl.p.z, 1) && !bridgeAt(fr) && Math.abs(((fr - bridgeF + 1.5) % 1) - 0.5) * L > 22 && dRiver(pl.p.x, pl.p.z) > RIVER_W;
      if (ok) {
        const y = H(pl.p.x, pl.p.z);
        lit.add(poleT, M(pl.p.x, Math.min(y, pl.p.y), pl.p.z, pl.heading));
        kit.colliders.push({ kind: 'circle', x: pl.p.x, z: pl.p.z, r: 0.2, tag: 'small' });
      }
      tops.push({ x: pl.p.x, y: pl.p.y + 7.45, z: pl.p.z, ok });
    }
    const wire = tpl([part(box(0.04, 0.04, 1), '#3a3a42', M(0, 0, 0.5))]);
    for (let k = 0; k < tops.length; k++) {
      const a = tops[k];
      const b = tops[(k + 1) % tops.length];
      if (!a.ok || !b.ok) continue;
      const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      const pitch = -Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z));
      for (const off of [-0.7, 0.7]) {
        const ox = Math.cos(yaw) * off;
        const oz = -Math.sin(yaw) * off;
        lit.add(wire, M(a.x + ox, a.y, a.z + oz, yaw, 1, 1, len, pitch));
      }
    }
  }
  {
    const roadSign = (u: number, side: -1 | 1, text: string) => {
      const a = at(F(u), side * (hw + 2.6), { ground: true });
      lit.add(tpl([part(box(0.12, 3.4, 0.12), '#9aa3ad', M(-1.1, 1.7, 0)), part(box(0.12, 3.4, 0.12), '#9aa3ad', M(1.1, 1.7, 0)), part(box(2.9, 1.1, 0.08), '#2f5fa8', M(0, 3.0, -0.06))]), a.m);
      atlas.quad(atlas.text(text, '#ffffff', '#2f5fa8', { border: '#ffffff' }), a.m.clone().multiply(M(0, 3.0, -0.12, Math.PI)), 2.8, 0.61);
      const s = kit.freeSite(a.p.x, a.y, a.p.z, a.p.face);
      kit.circleCol(s, -1.1, 0, 0.12, 'small');
      kit.circleCol(s, 1.1, 0, 0.12, 'small');
    };
    roadSign(0.112, 1, '茅野村 Kayano ↑  稲穂石油 →');
    roadSign(0.43, 1, '石橋 · 水車小屋 Mill ↑');
    roadSign(0.62, 1, '棚田展望台 Lookout ↑');
    roadSign(0.975, 1, '道の駅 さとやま ←');
  }

  // ── Vegetation ──────────────────────────────────────────────────────────
  const area = { size: size * 0.94 };
  const onH = (v: THREE.Vector2) => ({ x: v.x, y: H(v.x, v.y), z: v.y });
  const solid = (list: THREE.Vector2[], r = 0.5) => {
    for (const v of list) {
      const n = track.nearest(v.x, v.y, 2);
      if (n && n.dist < hw + 40) kit.treeCol(v.x, v.y, r);
    }
    return list;
  };
  const scatterOk = (count: number, minRoad: number, accept: (x: number, z: number, h: number) => boolean) => {
    const out: THREE.Vector2[] = [];
    for (let k = 0; k < count * 8 && out.length < count; k++) {
      const x = (rnd() - 0.5) * area.size;
      const z = (rnd() - 0.5) * area.size;
      const nr = track.nearest(x, z, Math.ceil(minRoad / 24) + 1);
      if (nr && nr.dist < minRoad) continue;
      if (!placeOk(x, z) || isTerrace(x, z)) continue;
      if (orchardTrees.some((v) => Math.hypot(v.x - x, v.y - z) < 4)) continue;
      const h = H(x, z);
      if (!accept(x, z, h)) continue;
      out.push(new THREE.Vector2(x, z));
    }
    return out;
  };
  const rim = (_x: number, _z: number, h: number) => h > VALLEY + 6;
  addTrees(lit, 'cedar', solid(scatterOk(Math.round(260 * qs), 20, (x, z, h) => rim(x, z, h) && Math.hypot(x, z) > 470)).map(onH), rnd, 1.25);
  addTrees(lit, 'broadleaf', solid(scatterOk(Math.round(140 * qs), 16, (x, z, h) => h > VALLEY + 4)).map(onH), rnd, 1.1);
  addTrees(lit, 'maple', solid(scatterOk(Math.round(40 * qs), 12, (x, z, h) => h > VALLEY + 2)).map(onH), rnd, 1.0);
  addTrees(lit, 'bush', scatterOk(Math.round(240 * qs), 6.5, (x, z, h) => h > VALLEY + 1 || rnd() < 0.15).map(onH), rnd);
  // a few lone trees on paddy corners near the road
  addTrees(lit, 'broadleaf', solid(scatterOk(Math.round(26 * Math.max(0.6, qs)), 12, () => true)).map(onH), rnd, 1.2);
  const rocks = scatterOk(Math.round(40 * qs), 9, (x, z, h) => h > VALLEY + 3);
  for (const v of rocks) {
    const n = track.nearest(v.x, v.y, 2);
    if (n && n.dist < hw + 40) kit.colliders.push({ kind: 'circle', x: v.x, z: v.y, r: 0.9, tag: 'rock' });
  }
  addRocks(lit, rocks.map(onH), rnd, 'rock', 0.8);

  // ── Activities ─────────────────────────────────────────────────────────
  const activities: ActivityDef[] = [
    roadTrial(track, 'paddy-sprint', 'Paddy Sprint', 'From Inaho Fuel through Kayano Village, past the school and orchard to the stone bridge.', F(0.095), F(0.43), 6, { reward: 650 }),
    roadTrial(track, 'terrace-climb', 'Terrace Climb', 'From Kodama Shrine up the terrace road, over the crest and down to Kissa Inaka.', F(0.56), F(0.83), 5, { reward: 700, avg: 19 }),
    slalom(kit, school, 'sports-day-slalom', 'Sports Day Slalom', 'Weave through the cones on the school sports ground without touching one.', -33, -25, 25, 7, { par: 12, reward: 450 }),
    { kind: 'photo', id: 'golden-terraces', name: 'Golden Terraces', desc: 'Photograph the rice terraces from Tanada Hill Lookout at sunset.', x: kit.w(view, 0, -6).x, y: view.y, z: kit.w(view, 0, -6).z, r: 14, time: 'sunset', reward: 550 },
    { kind: 'photo', id: 'water-wheel', name: 'The Turning Wheel', desc: 'Take a photo of the water wheel at the old mill.', x: millSite.x, y: millSite.y, z: millSite.z, r: 30, reward: 350 },
    { kind: 'photo', id: 'shrine-dawn', name: 'Morning Cedars', desc: 'Photograph Kodama Shrine at sunrise.', x: shrine.x, y: shrine.y, z: shrine.z, r: 20, time: 'sunrise', reward: 450 },
    { kind: 'delivery', id: 'veggie-box', name: 'Vegetable Box', desc: 'Mrs. Ueda at Kissa Inaka is waiting for her vegetables from the Satoyama market hall. Collect the box on foot and deliver it.', from: 'satoyama-market-counter', to: 'kissa-inaka-counter', limit: 260, reward: 600 },
    { kind: 'delivery', id: 'bento-run', name: 'Bento for Kenji', desc: 'Carry Mrs. Ueda’s bento from Kissa Inaka to Kenji at Inaho Fuel before it goes cold.', from: 'kissa-inaka-counter', to: 'inaho-fuel-counter', limit: 260, reward: 550 },
  ];

  // ── Secrets: road charms off the road, all on foot ─────────────────────
  const secrets: SecretDef[] = [];
  const padY = (x: number, z: number) => {
    for (const p of kit.pads) {
      if (p.r !== undefined) {
        if (Math.hypot(x - p.x, z - p.z) <= p.r) return p.y;
        continue;
      }
      const c = Math.cos(p.yaw ?? 0);
      const sn = Math.sin(p.yaw ?? 0);
      const dx = x - p.x;
      const dz = z - p.z;
      if (Math.abs(dx * c - dz * sn) <= (p.hw ?? 1) && Math.abs(dx * sn + dz * c) <= (p.hd ?? 1)) return p.y;
    }
    return H(x, z);
  };
  const secret = (id: string, x: number, z: number, hint: string) => secrets.push({ id, x, y: padY(x, z), z, hint });
  {
    const a = kit.w(view, -5, -42);
    secret('charm-terrace', a.x, a.z, 'On a terrace below the hilltop lookout');
    const b = kit.w(millSite, -2, -5.5);
    secret('charm-mill', b.x, b.z, 'Behind the water-wheel mill');
    const c = kit.w(shrine, 0, -16.8);
    secret('charm-shrine', c.x, c.z, 'Behind the shrine hall');
    const d = kit.w(orchard, 14, -48);
    secret('charm-orchard', d.x, d.z, 'Deep between the persimmon rows');
    const e = kit.w(school, -31, -51.5);
    secret('charm-school', e.x, e.z, 'By the school climbing frame');
    const f = kit.w(js0(), 3.2, -2.5);
    secret('charm-bamboo', f.x, f.z, 'Beside the jizō in the bamboo');
  }
  function js0() {
    return kit.freeSite(jizoAt.x, H(jizoAt.x, jizoAt.z), jizoAt.z, bus.yaw);
  }

  /** Spawn on the straightest stretch 45–250 m before the rest area. */
  function spawnFrac() {
    const head = (f: number) => {
      const t = track.frameAt(f).t;
      return Math.atan2(t.x, t.z);
    };
    let best = F(U.spawn);
    let bd = Infinity;
    for (let k = 0; k <= 26; k++) {
      const f = (F(U.rest) - (45 + k * 8) / L + 1) % 1;
      const d = Math.abs(Math.atan2(Math.sin(head(f + 40 / L) - head(f - 40 / L)), Math.cos(head(f + 40 / L) - head(f - 40 / L))));
      if (d < bd - 0.01) {
        bd = d;
        best = f;
      }
    }
    return best;
  }

  kit.build();
  group.add(far.build(), glow.build(), atlas.build());

  return {
    id: 'countryside',
    group,
    tracks: [track],
    roads: [{ track: 0, name: 'Kayano Farm Road' }],
    terrainHeight: H,
    pads: kit.pads,
    colliders: kit.colliders,
    offroad: 15,
    barrier: (_t, frac) => bridgeAt(frac),
    water,
    bounds: { x: 0, z: 0, r: size / 2 - 40 },
    spawn: { track: 0, frac: spawnFrac() },
    locations: kit.locations,
    interactables: kit.interactables,
    activities,
    secrets,
    npcs: kit.npcs,
    traffic: [{ track: 0, count: Math.round(4 * Math.max(0.6, qs)), speed: 12 }],
    interiors: kit.interiors,
    nightGlow: [
      { mat: CLOUD_MAT, day: 0.35, night: 0.03 },
      { mat: GLOW_MAT, day: 0.8, night: 1.35 },
      { mat: glowMat, day: 0.85, night: 1.5 },
      { mat: atlas.glowMat, day: 1, night: 1.1 },
      { mat: atlas.litMat, day: 0.08, night: 0.55 },
    ],
    roadMats: [roadMat],
    fogScale: 1,
    update(_dt, t, focus) {
      clouds.update(t, focus);
      if (wheel && Math.hypot(focus.x - wheel.position.x, focus.z - wheel.position.z) < 260) wheel.rotation.set(-t * 0.7, wheelYaw, 0, 'YXZ');
    },
  };
}
