// Desert Highway — a compact ~3.1 km two-lane loop across a red-rock desert:
// a rest area with shade ramadas, a fuel stop and neon motel, a 50s diner,
// a natural sandstone arch over the road, a slot canyon cut through a mesa,
// a vast dry lake bed, the Dustwater ghost town (with an old silver mine up the
// hill), a garage, the wind-farm ridge with its lookout and a trading post.
//
// Layout is driven by u = θ / 2π around the star-shaped loop (any ray from the
// origin meets the road exactly once), so terrain features far from the road
// can be placed without nearest-road queries.
import * as THREE from 'three';
import { Track, starLoop } from '../Track';
import { buildTerrain, cellHash, fbm } from '../terrain';
import { guardrails } from '../props';
import { col, GLOW_MAT, VC_MAT, blob } from '../../style/lowpoly';
import { ChunkBatch, M, part, tpl, tplGeometry, type Tpl } from '../lowpoly/batch';
import { SignAtlas } from '../lowpoly/signs';
import { addRocks, addTrees, box, carTpls, cloudLayer, CLOUD_MAT, cone, cyl, glowMaterial, ico, mountainRing } from '../lowpoly/kit';
import { dressRoad, frameOn, qualityScale, seeded, cloudRing } from '../worlds/common';
import type { Quality } from '../../save';
import type { BuiltMap, ActivityDef, SecretDef } from './types';
import { MapKit, type Site } from './places';
import { roadTrial, slalom, offRoad } from './util';

let glowMat: THREE.MeshBasicMaterial | null = null;

const TAU = Math.PI * 2;
const BASE_R = 480;
const HARM: [number, number, number][] = [
  [70, 2, 0.3],
  [35, 3, 1.9],
  [14, 5, 0.7],
];
const rRoad = (th: number) => HARM.reduce((r, [a, f, ph]) => r + a * Math.sin(f * th + ph), BASE_R);
const uOf = (x: number, z: number) => (Math.atan2(z, x) / TAU + 1) % 1;
/** Shortest signed distance between two u values (wraps). */
const du = (a: number, b: number) => ((a - b + 1.5) % 1) - 0.5;
const gauss = (x: number) => Math.exp(-x * x);
const ss = THREE.MathUtils.smoothstep;

// Feature positions around the loop (u = θ / 2π).
const U = {
  spawn: 0.006,
  rest: 0.035,
  fuel: 0.1,
  motel: 0.123,
  gantryA: 0.16,
  diner: 0.2,
  billboards: 0.245,
  arch: 0.285,
  canyon: [0.297, 0.405] as const,
  lake: 0.47,
  ghost: 0.545,
  gantryB: 0.585,
  garage: 0.625,
  ridge: 0.76,
  view: 0.76,
  trading: 0.88,
  tower: 0.935,
  gantryC: 0.97,
};
/** Road height: flat desert floor, one long climb over the wind-farm ridge. */
const roadY = (u: number) => 10 + 16 * gauss(du(u, U.ridge) / 0.05);
/** 0..1 plateau strength of the mesa the canyon cuts through. */
const canyonMask = (u: number) => ss(u, 0.287, 0.312) * (1 - ss(u, 0.388, 0.415));

export function build(q: Quality): BuiltMap {
  const rnd = seeded(1955);
  const qs = qualityScale(q);
  const pts = starLoop(240, BASE_R, HARM, (th) => roadY(th / TAU));
  const track = new Track(pts, 4.6, 1.5);
  const hw = track.halfWidth;
  const L = track.length;
  const group = new THREE.Group();
  const { group: roadG, roadMat } = dressRoad(track, 'country', { color: '#d8c49a', width: 1.8 }, '#b8875e');
  group.add(roadG);

  // u → track fraction (samples are monotonic in θ)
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
  const uAtFrac = (frac: number) => {
    const p = track.frameAt(frac).p;
    return uOf(p.x, p.z);
  };
  // barrier table per sample (the bike queries it every physics step)
  const canyonTab = new Uint8Array(track.count);
  for (let i = 0; i < track.count; i++) {
    const u = uAtFrac(i / track.count);
    canyonTab[i] = u > U.canyon[0] && u < U.canyon[1] ? 1 : 0;
  }
  const canyonAt = (frac: number) => canyonTab[((Math.round(frac * track.count) % track.count) + track.count) % track.count] === 1;

  const atlas = SignAtlas.forWorld('desert');
  const kit = new MapKit(group, atlas, [track]);
  const setJa = (id: string, ja: string) => {
    const l = kit.locations.find((x) => x.id === id);
    if (l) l.nameJa = ja;
  };

  // ── Places (declared first: their pads flatten the terrain) ─────────────
  const rest = kit.siteFor('restArea', 0, F(U.rest), -1);
  kit.restArea(rest, 'mesa-rest', 'Mesa View Rest Area', { nameJa: 'メサビュー休憩所', lines: ['We drove eleven hours to see that arch. Worth it.', 'Every road you ride gets coloured in on the map. Try the whole loop!'] });
  kit.pad(rest, 16, 30, -16, -2, 'concrete', true, '#d9d4ca');

  const fuel = kit.siteFor('fuelStation', 0, F(U.fuel), -1);
  kit.fuelStation(fuel, 'sunburst-fuel', 'Sunburst Fuel', {
    brand: 'SUNBURST',
    color: '#e8833a',
    clerk: 'Dusty',
    lines: ['Fill her up — next pump’s a long way if you miss this one.', 'The diner up the road does a mean cherry pie. Peggy sometimes needs a rider to run one over here.'],
  });
  setJa('sunburst-fuel', 'サンバースト給油所');

  const motel = kit.site(0, F(U.motel), -1, 3.1);
  kit.pad(motel, -20, 20, -24, 3.5, 'asphalt', true, '#8a8a92');

  const diner = kit.siteFor('cafe', 0, F(U.diner), 1);
  kit.cafe(diner, 'starlite-diner', 'Starlite Diner', {
    nameJa: 'スターライト・ダイナー',
    wall: '#f4f1ea',
    accent: 'red',
    barista: 'Peggy',
    lines: ['Hiya, hon! Coffee’s bottomless and the pie is famous.', 'Sit anywhere. The jukebox only plays one song, but it’s a good one.'],
    regular: 'Trucker Joe',
    regularLines: ['Thirty years hauling through this desert. Still stop here every time.', 'Ride the canyon at sunset — the arch glows like a coal.', 'Out on the dry lake you can open her up. No cops, no corners.'],
  });
  kit.pad(diner, 9, 22, -10, 3.8, 'asphalt', true, '#8a8a92');

  const lake = kit.site(0, F(U.lake), 1, 3.1);
  kit.pad(lake, -14, 14, -10, 3.5, 'sand', true, '#e6d6b8');
  kit.pad(lake, -62, 62, -84, -10, 'sand', true, '#efe4cf');

  const ghost = kit.site(0, F(U.ghost), -1, 3.1);
  kit.pad(ghost, -22, 22, -80, 3.5, 'dirt', true, '#c9a27e');

  const garage = kit.siteFor('workshop', 0, F(U.garage), 1);
  kit.workshop(garage, 'coyote-garage', 'Coyote Garage', { mechanic: 'Rusty', lines: ['Sand eats bearings for breakfast. Let me take a look.', 'Want more top speed for the dry lake? I’ve got just the thing.'] });
  setJa('coyote-garage', 'コヨーテ・ガレージ');

  const view = kit.siteFor('viewpoint', 0, F(U.view), -1);
  kit.viewpoint(view, 'windmill-ridge', 'Windmill Ridge Lookout', {
    nameJa: '風車の丘展望台',
    deckDepth: 7,
    board: ['Windmill Ridge Lookout · 風車の丘展望台', 'On a clear day you can see three mesas, the dry lake and the canyon cut.', 'The turbines turn nearly every day of the year.'],
  });

  const trading = kit.siteFor('store', 0, F(U.trading), 1);
  kit.store(trading, 'cactus-trading-post', 'Cactus Flats Trading Post', {
    color: '#c96a45',
    clerk: 'Mrs. Nakamura',
    nameJa: 'サボテン平原の交易所',
    lines: ['Hot sauce, jerky, postcards — and the coldest soda for fifty miles.', 'If you’re heading to the diner, Peggy’s been waiting on a crate of my hot sauce.'],
  });

  // ghost town extras need the hill height before the terrain exists
  const mineHill = kit.w(ghost, 0, -140);
  const mineAt = kit.w(ghost, 0, -100);
  const archF = F(U.arch);

  // ── Terrain ─────────────────────────────────────────────────────────────
  const size = 1500;
  const lakeC = kit.w(lake, 0, -47);
  const noMesa = [
    { x: lakeC.x, z: lakeC.z, r: 140 },
    { x: mineHill.x, z: mineHill.z, r: 120 },
  ];
  const natural = (x: number, z: number, near: { dist: number; y: number } | null) => {
    const th = Math.atan2(z, x);
    const u = (th / TAU + 1) % 1;
    const rr = Math.hypot(x, z);
    const dr = Math.abs(rr - rRoad(th));
    let h = 9 + (fbm(x / 240, z / 240, 3, 5) - 0.5) * 10 * ss(dr, 40, 160) + (fbm(x / 70, z / 70, 2, 9) - 0.5) * 2.2;
    // flat-topped mesas, kept well clear of the road and the big places
    let excl = 1;
    for (const e of noMesa) excl = Math.min(excl, ss(Math.hypot(x - e.x, z - e.z), e.r, e.r + 60));
    const n = fbm(x / 260, z / 260, 3, 21);
    h += ss(n, 0.55, 0.61) * (30 + fbm(x / 120, z / 120, 2, 3) * 34) * ss(dr, 110, 170) * excl;
    // map rim rises into broken red hills
    h += ss(rr, 650, 745) * (30 + fbm(x / 90, z / 90, 2, 13) * 40);
    // wind-farm ridge
    h += 15 * gauss(du(u, U.ridge) / 0.065) * gauss(dr / 230);
    // the old silver mine hill behind Dustwater
    h += 26 * gauss(Math.hypot(x - mineHill.x, z - mineHill.z) / 42);
    // slot canyon: a mesa with the road cut straight through it
    const cm = canyonMask(u) * (1 - ss(dr, 170, 270));
    if (cm > 0.001) {
      const plat = 9 + cm * (36 + fbm(x / 80, z / 80, 2, 4) * 12);
      const d = near ? near.dist : dr;
      const floorY = (near ? near.y : 10) - 0.45 + ss(d, hw + 3.4, hw + 12) * 80;
      h = Math.max(h, Math.min(plat, floorY));
    }
    return h;
  };
  // flat ledge at the mine entrance
  kit.terrainPads.push({ x: mineAt.x, z: mineAt.z, r: 7, y: natural(mineAt.x, mineAt.z, null), blend: 10 });

  const SAND = ['#ecd0a2', '#e6c294', '#f0d8ae', '#e2b98c'].map((c) => col(c));
  const STRATA = ['#d9895a', '#c9704a', '#e2a272', '#bf6544'].map((c) => col(c));
  const cliff = col('#b45d3e');
  const shoulder = col('#d8c09a');
  const salt = col('#efe6d6');
  const terrain = buildTerrain(track, {
    size,
    segments: q === 'low' ? 140 : 190,
    flatInner: hw + 2.4,
    blend: 24,
    roadDrop: 0.4,
    pads: kit.terrainPads,
    roadPull: (near) => 1 - canyonMask(uS[near.i]),
    natural,
    color: (x, z, h, slope, near, out) => {
      out.copy(SAND[Math.floor(cellHash(x / 70 + 0.3 * Math.sin(z / 200), z / 55, 5) * SAND.length)]);
      if (h > 15) {
        const band = Math.floor((h + fbm(x / 50, z / 50, 2, 3) * 4) / 3.2);
        out.lerp(STRATA[((band % 4) + 4) % 4], Math.min(1, (h - 15) / 6));
      }
      if (slope > 0.28) out.lerp(cliff, Math.min(1, (slope - 0.28) * 2.2));
      const dl = Math.hypot(x - lakeC.x, z - lakeC.z);
      if (dl < 95) out.lerp(salt, 1 - ss(dl, 70, 95));
      if (near && near.dist < hw + 6) out.lerp(shoulder, 0.35);
    },
  });
  group.add(terrain.mesh);
  const H = terrain.heightAt;

  // ── Batches ─────────────────────────────────────────────────────────────
  const lit = kit.lit;
  const glowK = kit.glow;
  if (!glowMat) glowMat = glowMaterial();
  const refl = new ChunkBatch(400, glowMat, { castShadow: false, receiveShadow: false, name: 'reflectors' });
  const far = new ChunkBatch(1200, undefined, { castShadow: false, receiveShadow: false, name: 'mesas-far' });
  const at = (frac: number, lateral: number, opts: { ground?: boolean; yOff?: number; along?: boolean; yaw?: number } = {}) => {
    const p = frameOn(track, frac, lateral);
    const y = (opts.ground ?? Math.abs(lateral) > 8 ? H(p.x, p.z) : p.y) + (opts.yOff ?? 0);
    return { m: M(p.x, y, p.z, (opts.along ? p.head : p.face) + (opts.yaw ?? 0)), p, y };
  };

  mountainRing(far, rnd, 800, 1080, 30, 50, 150, ['#d99a6c', '#c98a7a', '#b9a0b8'], undefined, -10);
  const clouds = cloudLayer(7, rnd, cloudRing(q).radius * 0.8, cloudRing(q).height);
  group.add(clouds.group);

  // ── Pads helpers ────────────────────────────────────────────────────────
  const padsAll = kit.terrainPads;
  const offPads = (v: THREE.Vector2) => !padsAll.some((pd) => Math.hypot(v.x - pd.x, v.y - pd.z) < pd.r + 3);
  const onH = (v: THREE.Vector2) => ({ x: v.x, y: H(v.x, v.y), z: v.y });
  const solid = (list: THREE.Vector2[], r = 0.5, tag: 'tree' | 'rock' | 'small' = 'tree') => {
    for (const v of list) {
      const n = track.nearest(v.x, v.y, 2);
      if (n && n.dist < hw + 40) kit.colliders.push({ kind: 'circle', x: v.x, z: v.y, r, tag });
    }
    return list;
  };
  const flatEnough = (x: number, z: number) => {
    const e = 2;
    return Math.abs(H(x + e, z) - H(x - e, z)) + Math.abs(H(x, z + e) - H(x, z - e)) < 2.4;
  };
  const notCanyon = (x: number, z: number) => canyonMask(uOf(x, z)) < 0.05 || Math.abs(Math.hypot(x, z) - rRoad(Math.atan2(z, x))) > 300;

  // ── Desert vegetation & rocks ───────────────────────────────────────────
  const area = { size: size * 0.92 };
  const joshua: Tpl[] = [0, 1, 2].map((v) => {
    const p: THREE.BufferGeometry[] = [part(cyl(0.22, 0.32, 2.4, 5), '#8a7358', M(0, 1.2, 0))];
    const arms = 2 + v;
    for (let k = 0; k < arms; k++) {
      const a = (k / arms) * TAU + v;
      const lean = 0.5 + (k % 2) * 0.25;
      p.push(part(cyl(0.14, 0.18, 1.6, 5), '#8a7358', M(Math.cos(a) * 0.45, 2.8, Math.sin(a) * 0.45, -a, 1, 1, 1, 0, lean)));
      p.push(part(blob(0.55, 0, 7 + k, 0.3), '#7d8f4e', M(Math.cos(a) * 1.05, 3.6, Math.sin(a) * 1.05, 0, 1, 1.2, 1)));
    }
    p.push(part(blob(0.6, 0, 3 + v, 0.3), '#8a9a58', M(0, 3.1, 0, 0, 1, 1.2, 1)));
    return tpl(p);
  });
  const sage = tpl([part(blob(0.8, 0, 4, 0.25), '#a4ad8a', M(0, 0.4, 0, 0, 1.2, 0.6, 1)), part(blob(0.5, 0, 9, 0.25), '#b6b994', M(0.5, 0.45, 0.2, 0, 1, 0.7, 1))]);
  const tumble = tpl([part(blob(0.55, 1, 12, 0.35), '#b89a6a', M(0, 0.5, 0))]);
  const cacti = solid(scatter(Math.round(240 * qs), 9, (x, z) => notCanyon(x, z) && flatEnough(x, z)), 0.45);
  addTrees(lit, 'cactus', cacti.map(onH), rnd, 1.15);
  const jPts = solid(scatter(Math.round(110 * qs), 11, (x, z) => notCanyon(x, z) && flatEnough(x, z)), 0.5);
  for (const v of jPts) lit.add(joshua[Math.floor(rnd() * 3)], M(v.x, H(v.x, v.y) - 0.1, v.y, rnd() * TAU, 0.9 + rnd() * 0.5), 0.92 + rnd() * 0.16);
  for (const v of scatter(Math.round(520 * qs), 6.5, (x, z) => flatEnough(x, z))) lit.add(sage, M(v.x, H(v.x, v.y), v.y, rnd() * TAU, 0.6 + rnd() * 0.9), 0.9 + rnd() * 0.2);
  for (const v of scatter(Math.round(80 * qs), 7, () => true)) lit.add(tumble, M(v.x, H(v.x, v.y), v.y, rnd() * TAU, 0.6 + rnd() * 0.6));
  const rocks = solid(scatter(Math.round(150 * qs), 10, () => true), 1.0, 'rock');
  addRocks(lit, rocks.map(onH), rnd, '#c97a55', 1.2);
  // boulders tumbled at the canyon mouths
  const boulders: THREE.Vector2[] = [];
  for (const [u0, u1] of [
    [0.29, 0.31],
    [0.395, 0.42],
  ]) {
    for (let k = 0; k < Math.round(14 * Math.max(0.6, qs)); k++) {
      const fr = F(u0 + rnd() * (u1 - u0));
      const side = rnd() < 0.5 ? -1 : 1;
      const p = offRoad(track, fr, side * (hw + 7 + rnd() * 14));
      boulders.push(new THREE.Vector2(p.x, p.z));
    }
  }
  solid(boulders, 1.4, 'rock');
  addRocks(lit, boulders.map(onH), rnd, '#b8603f', 1.8);

  function scatter(count: number, minRoad: number, accept: (x: number, z: number) => boolean) {
    const out: THREE.Vector2[] = [];
    for (let k = 0; k < count * 8 && out.length < count; k++) {
      const x = (rnd() - 0.5) * area.size;
      const z = (rnd() - 0.5) * area.size;
      const nr = track.nearest(x, z, Math.ceil(minRoad / 24) + 1);
      if (nr && nr.dist < minRoad) continue;
      const v = new THREE.Vector2(x, z);
      if (!offPads(v)) continue;
      if (Math.hypot(x, z) > size / 2 - 50) continue;
      if (!accept(x, z)) continue;
      out.push(v);
    }
    return out;
  }

  // ── Canyon guardrails (cliff walls both sides) ──────────────────────────
  guardrails(lit, track, hw + 1.1, (f) => !canyonAt(f), '#d8d2c4', '#8f7a66', 6);

  // ── Reflector posts along the whole loop ────────────────────────────────
  {
    const post = tpl([part(cyl(0.07, 0.07, 1.1, 4), '#f6f3ea', M(0, 0.55, 0, Math.PI / 4))]);
    const cap = tpl([part(box(0.16, 0.18, 0.16), '#ffb24a', M(0, 1.0, 0))]);
    const nearPlace = (x: number, z: number) => kit.pads.some((p) => Math.hypot(x - p.x, z - p.z) < Math.max(p.r ?? 0, Math.hypot(p.hw ?? 0, p.hd ?? 0)) + 4);
    for (const side of [-1, 1])
      for (const pl of track.placements(45, side * (hw + 2.4))) {
        if (canyonAt(pl.i / track.count) || nearPlace(pl.p.x, pl.p.z)) continue;
        const m = M(pl.p.x, pl.p.y, pl.p.z, pl.heading);
        lit.add(post, m);
        refl.add(cap, m);
        kit.colliders.push({ kind: 'circle', x: pl.p.x, z: pl.p.z, r: 0.12, tag: 'small' });
      }
  }

  // ── Overhead gantry signs (boards face oncoming riders) ─────────────────
  const gantry = (u: number, txt: string) => {
    const fr = F(u);
    const f = track.frameAt(fr);
    const head = Math.atan2(f.t.x, f.t.z);
    const span = hw * 2 + 6;
    const m = M(f.p.x, f.p.y, f.p.z, head);
    const p: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      p.push(part(cyl(0.26, 0.32, 8, 8), '#9aa0a8', M((s * span) / 2, 4, 0)));
      p.push(part(cyl(0.6, 0.7, 0.4, 8), '#c9c3b8', M((s * span) / 2, 0.2, 0)));
      const w = offRoad(track, fr, (s * span) / 2);
      kit.colliders.push({ kind: 'circle', x: w.x, z: w.z, r: 0.45, tag: 'wall' });
    }
    p.push(part(box(span, 0.45, 0.45), '#9aa0a8', M(0, 7.6, 0)));
    p.push(part(box(span - 2, 0.3, 0.3), '#9aa0a8', M(0, 6.2, 0)));
    p.push(part(box(10.4, 2.6, 0.2), '#2f7a4a', M(-span / 4 + 0.5, 6.95, -0.3)));
    lit.add(tpl(p), m);
    atlas.quad(atlas.text(txt, '#ffffff', '#2f7a4a', { border: '#ffffff' }), m.clone().multiply(M(-span / 4 + 0.5, 6.95, -0.42, Math.PI)), 10, 2.27);
  };
  gantry(U.gantryA, 'STARLITE DINER · NEXT RIGHT');
  gantry(U.gantryB, 'WINDMILL RIDGE · 風車の丘 ↑');
  gantry(U.gantryC, 'SUNBURST FUEL · MOTEL ↑');

  // ── Rest area: shade ramadas over the picnic tables ─────────────────────
  const ramada = (s: Site, cx: number, cz: number, w: number, d: number) => {
    const p: THREE.BufferGeometry[] = [];
    const posts: [number, number][] = [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [-w / 2, d / 2],
      [w / 2, d / 2],
    ];
    for (const [x, z] of posts) p.push(part(cyl(0.13, 0.15, 3.1, 6), '#8f7a66', M(x, 1.55, z)));
    for (const z of [-d / 2, d / 2]) p.push(part(box(w + 0.6, 0.25, 0.3), '#7a604c', M(0, 3.1, z)));
    for (let k = 0; k <= 10; k++) p.push(part(box(0.32, 0.1, d + 0.8), '#c9a77a', M(-w / 2 - 0.2 + (k * (w + 0.4)) / 10, 3.28, 0)));
    kit.add(tpl(p), s, cx, 0, cz);
    for (const [x, z] of posts) kit.circleCol(s, cx + x, cz + z, 0.2, 'small');
  };
  ramada(rest, 10.8, -9.9, 7, 7.2);
  ramada(rest, 23, -9, 10, 8);
  kit.table(rest, 20.8, -9, 4);
  kit.table(rest, 25.4, -9, 4);
  kit.bench(rest, 23, -14.6, 0, 'Shade bench');
  addTrees(lit, 'cactus', [kit.w(rest, 28.5, -14.5), kit.w(rest, 17.5, -3.5)].map((p) => ({ x: p.x, y: rest.y, z: p.z })), rnd, 0.9);
  kit.circleCol(rest, 28.5, -14.5, 0.4, 'tree');
  kit.circleCol(rest, 17.5, -3.5, 0.4, 'tree');

  // ── Desert Rose Motel ───────────────────────────────────────────────────
  {
    const s = motel;
    const p: THREE.BufferGeometry[] = [];
    const rw = 28; // rooms block: lx -17..11
    const rcx = -3;
    const rcz = -19;
    p.push(part(box(rw, 3.3, 7), '#f2d6c0', M(rcx, 1.65, rcz)));
    p.push(part(box(rw + 0.8, 0.35, 8.2), '#5aa6a0', M(rcx, 3.45, rcz + 0.4)));
    p.push(part(box(rw + 0.3, 0.4, 7.3), '#d9a07e', M(rcx, 0.2, rcz)));
    // walkway canopy
    p.push(part(box(rw + 0.8, 0.18, 2.6), '#5aa6a0', M(rcx, 3.0, rcz + 4.8)));
    p.push(part(box(rw, 0.15, 2.4), '#d9d4ca', M(rcx, 0.08, rcz + 4.7)));
    const doorC = ['#e2553e', '#5b8fd9', '#f2c14e', '#8ee6c4'];
    const win: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 7; k++) {
      const x = rcx - rw / 2 + 2 + k * 4;
      p.push(part(box(1.0, 2.1, 0.1), doorC[k % 4], M(x, 1.05, rcz + 3.52)));
      p.push(part(box(0.4, 0.3, 0.06), 'gold', M(x, 2.35, rcz + 3.56)));
      win.push(part(box(1.4, 1.0, 0.06), '#ffd98a', M(x + 1.6, 1.6, rcz + 3.53)));
    }
    for (let k = 0; k <= 7; k++) {
      const x = rcx - rw / 2 + 0.3 + k * 3.9;
      p.push(part(cyl(0.1, 0.1, 2.9, 5), 'white', M(x, 1.45, rcz + 5.9)));
      kit.circleCol(s, x, rcz + 5.9, 0.15, 'small');
    }
    kit.add(tpl(p), s);
    kit.glow.add(tpl(win), s.m);
    kit.boxCol(s, rcx, rcz, rw / 2, 3.5);
    // office (enterable)
    kit.shell(s, { cx: 15, cz: -18, w: 7, d: 6, h: 3.4, wall: '#f2d6c0', trim: '#5aa6a0', roof: '#5aa6a0', roofStyle: 'flat' });
    kit.counter(s, 15, -19.4, 2.6, '#5aa6a0');
    kit.sign(s, 'OFFICE', 15, 3.0, -14.85, 2.6, '#ffffff', '#5aa6a0');
    kit.npc(s, 15, -20.4, 0, 'work', 'Rosa', ['Welcome to the Desert Rose! Ice machine works. Mostly.', 'Folks say there’s a little charm tucked behind the rooms. Guests find all sorts out there.', 'At night the ghost town is pure moonlight. Bring a camera.']);
    kit.vending(s, 11.6, -14.6, 0, '#eef2f6', 'Ice machine');
    // tall neon sign by the road
    const sp: THREE.BufferGeometry[] = [part(cyl(0.2, 0.26, 9, 6), '#5d6470', M(0, 4.5, 0)), part(box(5.2, 1.9, 0.4), '#2b2a2e', M(0, 9.2, 0)), part(box(4.2, 1.5, 0.35), '#2b2a2e', M(0.4, 7.2, 0))];
    kit.add(tpl(sp), s, -17, 0, -1.8, Math.PI / 2);
    kit.circleCol(s, -17, -1.8, 0.35, 'small');
    const mm = kit.L(s, -17, 0, -1.8, Math.PI / 2);
    for (const f of [1, -1]) {
      atlas.quad(atlas.text('DESERT ROSE', '#ffd1e3', '#2b2a2e', { glow: true, border: '#ff5fa2' }), mm.clone().multiply(M(0, 9.2, f * 0.21, f > 0 ? 0 : Math.PI)), 5.0, 1.7, true);
      atlas.quad(atlas.text('MOTEL · VACANCY', '#9fe3ff', '#2b2a2e', { glow: true }), mm.clone().multiply(M(0.4, 7.2, f * 0.19, f > 0 ? 0 : Math.PI)), 4.0, 1.3, true);
    }
    kit.parkedCar(s, -8, -10, 0.1, '#8ee6c4');
    kit.parkedCar(s, 4, -10.5, -0.05, '#f2c14e');
    kit.location(s, 'desert-rose-motel', 'Desert Rose Motel', 'landmark', 'A neon-lit roadside motel from the golden age of the highway.', 26, 'デザートローズ・モーテル');
  }

  // ── Starlite Diner dressing: chrome trim, checker band, pole sign ───────
  {
    const s = diner;
    const p: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 22; k++) p.push(part(box(0.5, 0.5, 0.06), k % 2 ? '#2b2a2e' : 'white', M(-5.25 + k * 0.5, 0.55, -2.68)));
    p.push(part(box(11.3, 0.14, 0.1), '#dfe6ee', M(0, 0.86, -2.66)));
    p.push(part(box(11.3, 0.14, 0.1), '#dfe6ee', M(0, 3.45, -2.66)));
    kit.add(tpl(p), s);
    const pole: THREE.BufferGeometry[] = [part(cyl(0.22, 0.28, 10, 6), '#dfe6ee', M(0, 5, 0)), part(box(4.6, 2.2, 0.45), '#e05a4f', M(0, 9.4, 0)), part(cone(0.9, 1.2, 5), 'gold', M(0, 11.2, 0))];
    kit.add(tpl(pole), s, 20.5, 0, -8.5, 0);
    kit.circleCol(s, 20.5, -8.5, 0.35, 'small');
    const mm = kit.L(s, 20.5, 0, -8.5, 0);
    for (const f of [1, -1]) atlas.quad(atlas.text('DINER ★ PIE', '#fff6e3', '#e05a4f', { glow: true, border: '#ffe066' }), mm.clone().multiply(M(0, 9.4, f * 0.24, f > 0 ? 0 : Math.PI)), 4.3, 2.0, true);
    const c = carTpls('#8ee6c4');
    kit.add(c.body, s, 13, 0.05, -2.5, 0.3);
    kit.addGlow(c.glow, s, 13, 0.05, -2.5, 0.3);
    kit.boxCol(s, 13, -2.5, 0.95, 2.05, 0.3, 'car');
  }

  // ── Roadside billboards ─────────────────────────────────────────────────
  const billboard = (u: number, side: -1 | 1, text: string, fg: string, bg: string) => {
    const a = at(F(u), side * (hw + 14), { ground: true });
    const p: THREE.BufferGeometry[] = [];
    for (const x of [-3, 3]) p.push(part(box(0.3, 6, 0.3), '#8a6249', M(x, 3, 0)));
    p.push(part(box(8.4, 3.4, 0.25), '#e9e3d6', M(0, 6.2, -0.1)));
    lit.add(tpl(p), a.m);
    atlas.quad(atlas.text(text, fg, bg, { w: 512, h: 200 }), a.m.clone().multiply(M(0, 6.2, 0.04)), 8, 3.1);
    const s = kit.freeSite(a.p.x, a.y, a.p.z, a.p.face);
    kit.circleCol(s, -3, 0, 0.3, 'small');
    kit.circleCol(s, 3, 0, 0.3, 'small');
  };
  billboard(U.billboards, -1, 'SANDSTONE ARCH · 1 MILE', '#fff6e3', '#c9704a');
  billboard(U.billboards + 0.012, 1, 'LAST PIE FOR 60 MILES', '#e05a4f', '#fff6e3');
  billboard(0.858, -1, 'CACTUS FLATS · COLD SODA', '#2b2a2e', '#f2c14e');
  billboard(0.43, 1, 'DRY LAKE FLATS · NEXT RIGHT', '#2b2a2e', '#efe6d6');

  // ── Sandstone Arch over the road ────────────────────────────────────────
  {
    const fr = archF;
    const f = track.frameAt(fr);
    const head = Math.atan2(f.t.x, f.t.z);
    const legX = hw + 6.5;
    const m = M(f.p.x, f.p.y, f.p.z, head);
    const p: THREE.BufferGeometry[] = [];
    const rockA = '#c96a45';
    const rockB = '#d9895a';
    for (const s of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        const r = 3.8 - k * 0.22;
        p.push(part(blob(r, 0, 31 + k * 3 + s, 0.22), k % 2 ? rockA : rockB, M(s * (legX + (k % 2) * 0.4), 1.2 + k * 2.6, (k % 3) * 0.4 - 0.4, k, 1, 0.85, 0.95)));
      }
    }
    // the span: a sagging chain of blobs between the legs
    const n = 13;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const x = -legX + t * legX * 2;
      const y = 14.2 + Math.sin(t * Math.PI) * 1.6;
      p.push(part(blob(2.9, 0, 51 + k, 0.2), k % 2 ? rockA : rockB, M(x, y, 0, k * 0.7, 1.15, 0.85, 1.15)));
    }
    lit.add(tpl(p), m);
    for (const s of [-1, 1]) {
      const w = offRoad(track, fr, s * legX);
      kit.colliders.push({ kind: 'circle', x: w.x, z: w.z, r: 3.4, tag: 'rock' });
    }
    const as = kit.freeSite(f.p.x, f.p.y, f.p.z, head);
    kit.location(as, 'sandstone-arch', 'Sandstone Arch', 'landmark', 'A natural arch of red sandstone spanning the highway.', 30, '砂岩のアーチ');
    const pl = frameOn(track, fr + 18 / L, hw + 5);
    const ps = kit.freeSite(pl.x, H(pl.x, pl.z), pl.z, pl.face);
    kit.add(tpl([part(box(0.12, 1.2, 0.12), 'woodDark', M(-0.5, 0.6, 0)), part(box(0.12, 1.2, 0.12), 'woodDark', M(0.5, 0.6, 0)), part(box(1.4, 0.9, 0.1), 'woodLight', M(0, 1.3, 0))]), ps);
    kit.interact(ps, 0, 1.3, { id: 'arch-plaque', r: 1.8, action: 'read', label: 'Arch plaque', lines: ['Sandstone Arch · 砂岩のアーチ', 'Wind and sand carved this span over forty thousand years.', 'At sunset the rock glows like an ember.'] });
    kit.circleCol(ps, 0, 0, 0.5, 'small');
  }

  // ── Red Canyon Cut (location on the road) ───────────────────────────────
  {
    const fr = F((U.canyon[0] + U.canyon[1]) / 2);
    const f = track.frameAt(fr);
    kit.location(kit.freeSite(f.p.x, f.p.y, f.p.z, 0), 'red-canyon', 'Red Canyon Cut', 'landmark', 'The highway slices straight through a red mesa — sheer walls both sides.', 40, '赤い峡谷');
  }

  // ── Dry lake bed ────────────────────────────────────────────────────────
  {
    const s = lake;
    const p: THREE.BufferGeometry[] = [];
    // cracks in the salt crust
    const cr = seeded(31);
    for (let k = 0; k < 70; k++) {
      const x = -58 + cr() * 116;
      const z = -82 + cr() * 70;
      p.push(part(box(2 + cr() * 5, 0.03, 0.12), '#d8ccb4', M(x, 0.11, z, cr() * Math.PI)));
    }
    // timing tower + flags at the start line
    const tw: THREE.BufferGeometry[] = [];
    for (const x of [-1.6, 1.6]) for (const z of [-1.6, 1.6]) tw.push(part(box(0.2, 5, 0.2), 'woodDark', M(x, 2.5, z)));
    tw.push(part(box(4, 0.25, 4), 'woodLight', M(0, 5, 0)));
    tw.push(part(box(3.4, 2, 3.4), '#e9e3d6', M(0, 6.1, 0)));
    tw.push(part(box(4.2, 0.2, 4.2), 'red', M(0, 7.2, 0)));
    kit.add(tpl(tw), s, -24, 0, -14);
    kit.boxCol(s, -24, -14, 1.8, 1.8);
    for (const x of [-56, -52, 52, 56]) {
      kit.add(tpl([part(cyl(0.06, 0.06, 4, 4), 'white', M(0, 2, 0)), part(box(1.2, 0.8, 0.04), x < 0 ? '#2b2a2e' : 'red', M(0.6, 3.5, 0))]), s, x, 0, -12);
      kit.circleCol(s, x, -12, 0.15, 'small');
    }
    kit.add(tpl(p), s);
    kit.location(kit.freeSite(kit.w(s, 0, -40).x, s.y, kit.w(s, 0, -40).z, s.yaw), 'dry-lake', 'Dry Lake Flats', 'landmark', 'A dead-flat salt pan where riders chase top speed.', 60, '干上がった湖');
    kit.interact(s, -21.5, -14, { id: 'lake-board', r: 1.8, action: 'read', label: 'Speed board', lines: ['Dry Lake Flats · 干上がった湖', 'Unofficial top speed: whatever you can hold.', 'Cones out on the flats are for the slalom — weave clean for gold.'] });
    kit.npc(s, -19, -11, -0.6, 'idle', 'Speedy Sato', ['They call me Speedy. My knees call me other things.', 'Weave the cones out there without a touch and you’ll make Rusty jealous.', 'I dropped my lucky charm out by the far edge of the flats. Finders keepers.']);
  }

  // ── Dustwater ghost town ────────────────────────────────────────────────
  const ghostSites: Site[] = [];
  {
    const s = ghost;
    const sub = (lx: number, lz: number, facing: 1 | -1) => {
      const w = kit.w(s, lx, lz);
      // facing +1: front faces local +X (left row); -1: faces -X (right row)
      return kit.freeSite(w.x, s.y, w.z, s.yaw + (facing > 0 ? Math.PI / 2 : -Math.PI / 2));
    };
    const WOOD = ['#a07a58', '#8c6a4c', '#b38d68', '#9a8470', '#a88a6a'];
    const falseFront = (bs: Site, w: number, d: number, h: number, wall: string, seed: number) => {
      const r = seeded(seed);
      const p: THREE.BufferGeometry[] = [];
      p.push(part(box(w + 0.4, 1.6, d + 0.4), '#8f7a66', M(0, -0.7, 0)));
      p.push(part(box(w, h, d), wall, M(0, h / 2, 0)));
      p.push(part(box(w + 0.3, 0.25, d + 0.3), '#6e5a48', M(0, h, 0, 0, 1, 1, 1, 0.04)));
      p.push(part(box(w + 0.2, h + 2.2, 0.25), wall, M(0, (h + 2.2) / 2, d / 2 + 0.1)));
      p.push(part(box(w + 0.4, 0.3, 0.35), '#6e5a48', M(0, h + 2.2, d / 2 + 0.1)));
      p.push(part(box(w, 0.2, 2.4), '#7a604c', M(0, 0.1, d / 2 + 1.3)));
      p.push(part(box(w + 0.2, 0.15, 2.6), '#6e5a48', M(0, 2.9, d / 2 + 1.35, 0, 1, 1, 1, 0.12)));
      for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) p.push(part(box(0.18, 2.9, 0.18), '#6e5a48', M(x, 1.45, d / 2 + 2.4)));
      p.push(part(box(1.2, 2.2, 0.08), '#3a2f2c', M(0, 1.1, d / 2 + 0.25)));
      for (const x of [-w / 4 - 0.4, w / 4 + 0.4]) {
        p.push(part(box(1.3, 1.1, 0.08), '#3a2f2c', M(x, 1.6, d / 2 + 0.25)));
        if (r() < 0.6) p.push(part(box(1.5, 0.2, 0.06), '#b38d68', M(x, 1.6 + (r() - 0.5) * 0.6, d / 2 + 0.3, 0, 1, 1, 1, 0, (r() - 0.5) * 0.8)));
      }
      kit.add(tpl(p), bs);
      kit.boxCol(bs, 0, 0, w / 2, d / 2);
      for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) kit.circleCol(bs, x, d / 2 + 2.4, 0.15, 'small');
    };
    const lots: { lz: number; side: 1 | -1; w: number; d: number; h: number; name?: string }[] = [
      { lz: -14, side: 1, w: 8, d: 8, h: 4.2, name: 'GENERAL STORE' },
      { lz: -28, side: 1, w: 9, d: 9, h: 4.4 },
      { lz: -56, side: 1, w: 8, d: 9, h: 3.8, name: 'ASSAY OFFICE' },
      { lz: -14, side: -1, w: 8, d: 8, h: 3.8, name: 'BARBER' },
      { lz: -42, side: -1, w: 9, d: 9, h: 4.6, name: 'HOTEL' },
      { lz: -56, side: -1, w: 8, d: 8, h: 3.6 },
    ];
    lots.forEach((lot, k) => {
      const c = 8.4 + lot.d / 2;
      const bs = sub(lot.side > 0 ? -c : c, lot.lz, lot.side);
      falseFront(bs, lot.w, lot.d, lot.h, WOOD[k % WOOD.length], 70 + k);
      if (lot.name) kit.sign(bs, lot.name, 0, lot.h + 1.2, lot.d / 2 + 0.25, lot.w * 0.8, '#3a2f2c', '#d8c3a0');
      ghostSites.push(bs);
    });
    // enterable: saloon (right row) and sheriff's office (left row)
    const enter = (lz: number, side: 1 | -1, w: number, d: number, h: number, name: string, wall: string) => {
      const c = 8.4 + d / 2;
      const bs = sub(side > 0 ? -c : c, lz, side);
      kit.shell(bs, { cx: 0, cz: 0, w, d, h, wall, trim: '#5e4433', roof: '#6e5a48', roofStyle: 'flat', door: 1.8 });
      const p: THREE.BufferGeometry[] = [part(box(w + 0.2, 2.4, 0.25), wall, M(0, h + 1.2, d / 2 + 0.05)), part(box(w + 0.4, 0.3, 0.35), '#5e4433', M(0, h + 2.4, d / 2 + 0.05))];
      p.push(part(box(w, 0.2, 2.4), '#7a604c', M(0, 0.1, d / 2 + 1.3)));
      p.push(part(box(w + 0.2, 0.15, 2.6), '#5e4433', M(0, 3.0, d / 2 + 1.35, 0, 1, 1, 1, 0.12)));
      for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) {
        p.push(part(box(0.18, 3.0, 0.18), '#5e4433', M(x, 1.5, d / 2 + 2.4)));
        kit.circleCol(bs, x, d / 2 + 2.4, 0.15, 'small');
      }
      kit.add(tpl(p), bs);
      kit.sign(bs, name, 0, h + 1.2, d / 2 + 0.22, w * 0.75, '#3a2f2c', '#e2c79a');
      ghostSites.push(bs);
      return bs;
    };
    const saloon = enter(-28, -1, 10, 9, 4.2, 'SALOON', '#9c7650');
    kit.counter(saloon, -1.5, -2.6, 5, '#5e4433');
    kit.table(saloon, 2.6, 0.8, 3);
    kit.add(tpl([part(box(1.8, 1.4, 0.7), '#3a2f2c', M(0, 0.7, 0)), part(box(1.8, 0.1, 0.4), 'cream', M(0, 1.0, 0.3))]), saloon, 3.6, 0, -3.5);
    kit.boxCol(saloon, 3.6, -3.5, 0.9, 0.35, 0, 'small');
    kit.interact(saloon, -1.5, -1.6, { id: 'saloon-ledger', r: 1.8, action: 'read', label: 'Dusty ledger', lines: ['Dustwater Saloon — last entry, 1921:', '“Silver’s gone. Closing up. Leaving the piano — nobody could play it anyway.”'] });
    kit.npc(saloon, 3.2, 6.3, 0, 'sit', 'Old Hank', ['Name’s Hank. Been the mayor of Dustwater since nobody else wanted the job.', 'The old silver mine’s up the hill past the end of the street. Too steep for that bike — use your boots.', 'There’s a charm hid behind this here saloon. My knees won’t take me round back.']);
    const sheriff = enter(-42, 1, 8, 8, 3.8, 'SHERIFF', '#8c6a4c');
    kit.add(tpl([part(box(2.4, 1.2, 1.4), '#3a2f2c', M(0, 0.6, 0)), part(box(0.1, 1.8, 2.2), '#5d6470', M(-2.6, 0.9, 0))]), sheriff, 1.6, 0, -1.6);
    kit.boxCol(sheriff, 1.6, -1.6, 1.2, 0.7, 0, 'small');
    // welcome arch over the street entrance
    {
      const p: THREE.BufferGeometry[] = [];
      for (const x of [-6.5, 6.5]) p.push(part(box(0.45, 6.4, 0.45), '#6e5a48', M(x, 3.2, 0)));
      p.push(part(box(14.2, 0.4, 0.5), '#6e5a48', M(0, 6.2, 0)));
      p.push(part(box(8.4, 1.6, 0.18), '#d8c3a0', M(0, 5.1, 0, 0, 1, 1, 1, 0, 0.04)));
      kit.add(tpl(p), s, 0, 0, -4);
      for (const x of [-6.5, 6.5]) kit.circleCol(s, x, -4, 0.35, 'wall');
      for (const f of [1, -1]) atlas.quad(atlas.text('DUSTWATER', '#3a2f2c', '#d8c3a0'), kit.L(s, 0, 5.1, -4 + f * 0.11, f > 0 ? 0 : Math.PI), 7.6, 1.5);
      kit.interact(s, 8, -2.2, { id: 'dustwater-sign', r: 2, action: 'read', label: 'Town sign', lines: ['DUSTWATER · ゴーストタウン', 'Founded 1889. Population: 0 (and one stubborn Hank).', 'Please leave everything as you found it.'] });
      kit.add(tpl([part(box(0.15, 1.3, 0.15), '#6e5a48', M(0, 0.65, 0)), part(box(1.4, 0.9, 0.1), '#d8c3a0', M(0, 1.35, 0))]), s, 8, 0, -3);
      kit.circleCol(s, 8, -3, 0.3, 'small');
    }
    // water tower, windmill, wagon, hitching posts, tumbleweeds
    {
      const t: THREE.BufferGeometry[] = [];
      for (const x of [-1.8, 1.8]) for (const z of [-1.8, 1.8]) t.push(part(box(0.3, 7, 0.3), '#6e5a48', M(x, 3.5, z)));
      t.push(part(box(4.4, 0.3, 4.4), '#7a604c', M(0, 7, 0)));
      t.push(part(cyl(2.2, 2.2, 3.4, 10), '#9a8470', M(0, 8.9, 0)));
      t.push(part(cone(2.6, 1.6, 10), '#6e5a48', M(0, 11.4, 0)));
      kit.add(tpl(t), s, -16, 0, -72);
      kit.boxCol(s, -16, -72, 2.1, 2.1, 0, 'wall');
      const wm: THREE.BufferGeometry[] = [];
      for (const k of [-1, 1]) for (const j of [-1, 1]) wm.push(part(box(0.15, 10, 0.15), '#8f8a82', M(k * 0.9, 5, j * 0.9, 0, 1, 1, 1, j * 0.08, -k * 0.08)));
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * TAU;
        wm.push(part(box(0.45, 1.8, 0.05), '#c9c3b8', M(Math.cos(a) * 1.1, 10.3 + Math.sin(a) * 1.1, 0.6, 0, 1, 1, 1, 0, a - Math.PI / 2)));
      }
      wm.push(part(box(0.1, 0.7, 2.2), '#c9c3b8', M(0, 10.3, -1.4)));
      kit.add(tpl(wm), s, 16, 0, -72, 0.4);
      kit.boxCol(s, 16, -72, 1.1, 1.1, 0.4, 'wall');
      const wg: THREE.BufferGeometry[] = [part(box(1.8, 0.7, 3.6), '#8c6a4c', M(0, 1.1, 0))];
      for (const z of [-1.2, 1.2]) for (const x of [-1, 1]) wg.push(part(new THREE.TorusGeometry(0.62, 0.07, 4, 10), '#5e4433', M(x, 0.62, z, Math.PI / 2)));
      wg.push(part(box(0.1, 0.1, 2.2), '#5e4433', M(0, 0.7, 2.8, 0, 1, 1, 1, 0.2)));
      kit.add(tpl(wg), s, 3.5, 0, -64, 0.3, 1, undefined);
      kit.boxCol(s, 3.5, -64, 1.1, 2, 0.3, 'small');
      for (const lz of [-20, -34, -48]) {
        for (const lx of [-5.4, 5.4]) {
          kit.add(tpl([part(box(0.15, 1, 0.15), '#6e5a48', M(0, 0.5, -1)), part(box(0.15, 1, 0.15), '#6e5a48', M(0, 0.5, 1)), part(box(0.12, 0.12, 2.2), '#6e5a48', M(0, 0.95, 0))]), s, lx, 0, lz);
          kit.boxCol(s, lx, lz, 0.12, 1.1, 0, 'small');
        }
      }
      for (let k = 0; k < 8; k++) kit.add(tumble, s, (rnd() - 0.5) * 10, 0, -10 - rnd() * 60, rnd() * 6, 0.5 + rnd() * 0.4);
    }
    // the old silver mine (hidden, on foot only)
    {
      const ms = kit.freeSite(mineAt.x, H(mineAt.x, mineAt.z), mineAt.z, s.yaw);
      const p: THREE.BufferGeometry[] = [];
      p.push(part(box(5.4, 4.6, 3.5), '#2b2420', M(0, 2.1, -2.2)));
      for (const x of [-1.9, 1.9]) p.push(part(box(0.45, 3.8, 0.45), '#6e5a48', M(x, 1.9, -0.3)));
      p.push(part(box(4.8, 0.5, 0.55), '#6e5a48', M(0, 3.9, -0.3)));
      p.push(part(blob(4.2, 0, 61, 0.25), '#c9704a', M(0, 3.0, -3.6, 0, 1.6, 1.0, 1.0)));
      for (const x of [-0.6, 0.6]) p.push(part(box(0.1, 0.08, 9), '#5d6470', M(x, 0.08, 2.6)));
      for (let k = 0; k < 8; k++) p.push(part(box(1.6, 0.1, 0.25), '#6e5a48', M(0, 0.04, -1 + k * 1.1)));
      p.push(part(box(1.4, 0.8, 1.8), '#5d6470', M(0, 0.75, 4.2)));
      for (const z of [3.6, 4.8]) for (const x of [-0.6, 0.6]) p.push(part(cyl(0.25, 0.25, 0.12, 8), '#2b2a2e', M(x, 0.25, z, 0, 1, 1, 1, 0, Math.PI / 2)));
      p.push(part(ico(0.55, 0), '#9aa0a8', M(0, 1.3, 4.2)));
      kit.add(tpl(p), ms);
      kit.boxCol(ms, 0, -2.4, 2.9, 2.2, 0, 'rock');
      kit.boxCol(ms, 0, 4.2, 0.75, 0.95, 0, 'small');
      kit.atlas.quad(atlas.text('SILVER KING MINE · 1889', '#e2c79a', '#3a2f2c'), kit.L(ms, 0, 4.4, -0.0), 3.8, 0.83);
      kit.locations.push({ id: 'silver-mine', name: 'Old Silver Mine', nameJa: '古い銀鉱山', kind: 'secret', x: ms.x, y: ms.y, z: ms.z, r: 12, blurb: 'The Silver King, boarded up since 1921. Only reachable on foot.', onFootOnly: true });
      kit.interact(ms, 2.6, 1.2, { id: 'mine-sign', r: 1.8, action: 'read', label: 'Warning board', lines: ['SILVER KING MINE — KEEP OUT', 'Somebody has scratched underneath: “worth the climb for the view though.”'] });
      kit.add(tpl([part(box(0.15, 1.3, 0.15), '#6e5a48', M(0, 0.65, 0)), part(box(1.2, 0.8, 0.1), '#d8c3a0', M(0, 1.3, 0))]), ms, 2.6, 0, 0.6);
      kit.circleCol(ms, 2.6, 0.6, 0.25, 'small');
    }
    kit.location(kit.freeSite(kit.w(s, 0, -36).x, s.y, kit.w(s, 0, -36).z, s.yaw), 'dustwater', 'Dustwater Ghost Town', 'village', 'An abandoned silver town. Explore it on foot.', 40, 'ゴーストタウン「ダストウォーター」');
  }

  // ── Wind farm on the ridge: static masts, instanced spinning rotors ─────
  const MS = 0.62; // turbine scale vs the old 70 m machines
  const turbines: { pos: THREE.Vector3; yaw: number; spin: number; base: THREE.Vector3 }[] = [];
  {
    const vp = kit.w(view, 0, -8);
    const mast = tpl([part(cyl(0.9, 1.6, 70, 8), '#f6f3ee', M(0, 35, 0)), part(box(3, 3, 7), '#f6f3ee', M(0, 70, 0)), part(cyl(3, 3.4, 1.2, 8), '#c9c3b8', M(0, 0.4, 0))]);
    const want = Math.round(12 * Math.max(0.6, qs));
    for (let k = 0; k < want * 4 && turbines.length < want; k++) {
      const u = U.ridge - 0.075 + rnd() * 0.15;
      const side = rnd() < 0.5 ? -1 : 1;
      const lat = side * (60 + rnd() * 120);
      const p = offRoad(track, F(u), lat);
      if (Math.hypot(p.x - vp.x, p.z - vp.z) < 45) continue;
      if (turbines.some((t) => Math.hypot(t.base.x - p.x, t.base.z - p.z) < 55)) continue;
      if (Math.hypot(p.x, p.z) > size / 2 - 60) continue;
      const y = H(p.x, p.z);
      const yaw = 0.6 + rnd() * 0.3;
      lit.add(mast, M(p.x, y - 0.3, p.z, yaw, MS));
      kit.colliders.push({ kind: 'circle', x: p.x, z: p.z, r: 1.3, tag: 'wall' });
      turbines.push({ pos: new THREE.Vector3(p.x + Math.sin(yaw) * 3.6 * MS, y + 70 * MS, p.z + Math.cos(yaw) * 3.6 * MS), yaw, spin: rnd() * 6, base: new THREE.Vector3(p.x, y, p.z) });
    }
  }
  const rotorGeo = tplGeometry(
    tpl([
      part(cone(1.0, 1.6, 6), '#f6f3ee', M(0, 0, 0.6, 0, 1, 1, 1, Math.PI / 2)),
      ...[0, 1, 2].map((k) => part(box(1.4, 34, 0.35), '#f6f3ee', new THREE.Matrix4().makeRotationZ((k / 3) * TAU).multiply(M(0, 17, 0)))),
      ...[0, 1, 2].map((k) => part(box(1.42, 4, 0.36), '#e2553e', new THREE.Matrix4().makeRotationZ((k / 3) * TAU).multiply(M(0, 32, 0)))),
    ]),
  );
  const rotors = new THREE.InstancedMesh(rotorGeo, VC_MAT, Math.max(1, turbines.length));
  rotors.count = turbines.length;
  rotors.castShadow = true;
  rotors.frustumCulled = false;
  rotors.name = 'rotors';
  group.add(rotors);
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _m = new THREE.Matrix4();
  const _sc = new THREE.Vector3(MS, MS, MS);
  const setRotors = (t: number) => {
    turbines.forEach((tb, i) => {
      _e.set(0, tb.yaw, tb.spin + t * (0.55 + (i % 3) * 0.08), 'YXZ');
      _q.setFromEuler(_e);
      _m.compose(tb.pos, _q, _sc);
      rotors.setMatrixAt(i, _m);
    });
    rotors.instanceMatrix.needsUpdate = true;
  };
  setRotors(0);
  {
    const vs = kit.freeSite(kit.w(view, 7.5, 1).x, view.y, kit.w(view, 7.5, 1).z, view.yaw);
    kit.npc(vs, 0, 0, Math.PI, 'idle', 'Kaito', ['I keep these turbines spinning. Twelve of them, one me.', 'Best photo’s from the rail at midday — all the blades in a row.', 'One of the old techs hid a charm at a turbine base out here. Look low, not up.']);
  }

  // ── Lonesome water tower (roadside landmark dressing) ───────────────────
  const towerSite = (() => {
    const a = at(F(U.tower), -(hw + 18), { ground: true });
    return kit.freeSite(a.p.x, a.y, a.p.z, a.p.face);
  })();
  {
    const t: THREE.BufferGeometry[] = [];
    for (const x of [-2.2, 2.2]) for (const z of [-2.2, 2.2]) t.push(part(box(0.35, 12, 0.35), '#9aa0a8', M(x, 6, z, 0, 1, 1, 1, z * 0.02, -x * 0.02)));
    t.push(part(cyl(3.2, 3.2, 5, 12), '#dfe6ee', M(0, 14.5, 0)));
    t.push(part(cone(3.6, 2, 12), '#9aa0a8', M(0, 18, 0)));
    t.push(part(box(5.4, 0.25, 5.4), '#9aa0a8', M(0, 11.9, 0)));
    kit.add(tpl(t), towerSite);
    kit.boxCol(towerSite, 0, 0, 2.5, 2.5, 0, 'wall');
    atlas.quad(atlas.text('CACTUS FLATS', '#2f5f8a', '#dfe6ee'), kit.L(towerSite, 0, 14.6, 3.25), 5.2, 1.14);
  }

  // ── Activities ─────────────────────────────────────────────────────────
  const lakeSlalom = slalom(kit, lake, 'lakebed-slalom', 'Dry Lake Slalom', 'Weave through the cones on the salt flats without touching one.', -45, -40, 40, 8, { par: 13, reward: 550 });
  const archP = track.frameAt(archF).p;
  const activities: ActivityDef[] = [
    roadTrial(track, 'canyon-run', 'Canyon Run', 'From the billboards, under the arch and flat out through the canyon cut.', F(0.24), F(0.44), 5, { reward: 700 }),
    roadTrial(track, 'ridge-sprint', 'Ridge Sprint', 'From Coyote Garage over Windmill Ridge to the water tower.', F(0.6), F(0.95), 6, { reward: 800, avg: 23 }),
    lakeSlalom,
    { kind: 'photo', id: 'arch-sunset', name: 'Ember Arch', desc: 'Photograph the Sandstone Arch at sunset, when the rock glows.', x: archP.x, y: archP.y, z: archP.z, r: 30, time: 'sunset', reward: 550 },
    { kind: 'photo', id: 'turbine-row', name: 'Blades in a Row', desc: 'Take a photo of the wind farm from Windmill Ridge Lookout.', x: kit.w(view, 0, -6).x, y: view.y, z: kit.w(view, 0, -6).z, r: 14, reward: 350 },
    { kind: 'photo', id: 'ghost-moon', name: 'Moonlit Dustwater', desc: 'Photograph the ghost town street at night.', x: kit.w(ghost, 0, -30).x, y: ghost.y, z: kit.w(ghost, 0, -30).z, r: 22, time: 'night', reward: 500 },
    { kind: 'delivery', id: 'pie-run', name: 'Pie to the Pumps', desc: 'Peggy at the Starlite Diner has a cherry pie for Dusty at Sunburst Fuel. Collect it on foot and deliver it warm.', from: 'starlite-diner-counter', to: 'sunburst-fuel-counter', limit: 210, reward: 550 },
    { kind: 'delivery', id: 'hot-sauce', name: 'Hot Sauce Run', desc: 'Carry a crate of Cactus Flats hot sauce from the trading post to the Starlite Diner.', from: 'cactus-trading-post-counter', to: 'starlite-diner-counter', limit: 300, reward: 650 },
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
    const a = kit.w(motel, -6, -25.5);
    secret('charm-motel', a.x, a.z, 'Behind the Desert Rose rooms');
    const b = offRoad(track, archF - 9 / L, -(hw + 7.5));
    secret('charm-arch', b.x, b.z, 'At the foot of the Sandstone Arch');
    const c = kit.w(ghost, 21, -28);
    secret('charm-saloon', c.x, c.z, 'Behind the Dustwater saloon');
    const d = kit.w(lake, 54, -80);
    secret('charm-lake', d.x, d.z, 'Far edge of the dry lake');
    const tb = turbines.slice().sort((p, q2) => Math.hypot(p.base.x - kit.w(view, 0, -8).x, p.base.z - kit.w(view, 0, -8).z) - Math.hypot(q2.base.x - kit.w(view, 0, -8).x, q2.base.z - kit.w(view, 0, -8).z))[0];
    if (tb) secret('charm-turbine', tb.base.x + 3.2, tb.base.z + 1.5, 'At the foot of a ridge turbine');
    const e = kit.w(towerSite, 0, -4.5);
    secret('charm-tower', e.x, e.z, 'Under the lonesome water tower');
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
  group.add(far.build(), refl.build(), atlas.build());

  return {
    id: 'desert',
    group,
    tracks: [track],
    roads: [{ track: 0, name: 'Desert Highway' }],
    terrainHeight: H,
    pads: kit.pads,
    colliders: kit.colliders,
    offroad: 40,
    // loose ground off the tarmac: drifts of sand over hard-packed dirt
    offroadSurface: (x, z) => (Math.sin(x * 0.045) + Math.cos(z * 0.038) + Math.sin((x + z) * 0.021) > 0.9 ? 'sand' : 'dirt'),
    barrier: (_t, frac) => canyonAt(frac),
    bounds: { x: 0, z: 0, r: size / 2 - 45 },
    spawn: { track: 0, frac: spawnFrac() },
    locations: kit.locations,
    interactables: kit.interactables,
    activities,
    secrets,
    npcs: kit.npcs,
    traffic: [{ track: 0, count: Math.round(6 * Math.max(0.6, qs)), speed: 19 }],
    interiors: kit.interiors,
    nightGlow: [
      { mat: CLOUD_MAT, day: 0.35, night: 0.03 },
      { mat: GLOW_MAT, day: 0.8, night: 1.35 },
      { mat: glowMat, day: 0.8, night: 1.6 },
      { mat: atlas.glowMat, day: 1, night: 1.15 },
      { mat: atlas.litMat, day: 0.06, night: 0.5 },
    ],
    roadMats: [roadMat],
    fogScale: 0.7,
    update(_dt, t, focus) {
      clouds.update(t, focus);
      setRotors(t);
    },
  };
}
