// Mountain Pass — a compact spring valley loop (~2.8 km) under faceted
// mountains: cedar forests, a vermilion torii and shrine, the old temple gate,
// a valley overlook, a rider café, a motor workshop and a lantern-lit village.
import * as THREE from 'three';
import { Track, starLoop } from '../Track';
import { buildTerrain, fbm, groves, ridged, scatter } from '../terrain';
import { guardrails } from '../props';
import { col, GLOW_MAT } from '../../style/lowpoly';
import { ChunkBatch, M, part, tpl } from '../lowpoly/batch';
import { SignAtlas } from '../lowpoly/signs';
import { addRocks, addTrees, box, cloudLayer, CLOUD_MAT, cone, cyl, glowMaterial, hipRoof, hokoraTpl, japaneseHouse, mountainRing, paperLanternTpls, stoneLanternGlow, stoneLanternTpl, toriiTpl } from '../lowpoly/kit';
import { dressRoad, frameOn, qualityScale, seeded, cloudRing } from '../worlds/common';
import type { Quality } from '../../save';
import type { BuiltMap, ActivityDef, SecretDef } from './types';
import { MapKit } from './places';
import { roadTrial, slalom, offRoad } from './util';

let glowMat: THREE.MeshBasicMaterial | null = null;

export function build(q: Quality): BuiltMap {
  const rnd = seeded(77);
  const qs = qualityScale(q);
  const S = 0.55; // scale of the old 5 km valley
  const pts = starLoop(
    200,
    640 * S,
    [
      [150 * S, 3, 0.4],
      [70 * S, 5, 1.3],
      [30 * S, 9, 2.2],
      [10 * S, 17, 0.5],
    ],
    (th) => 22 + 15 * Math.sin(2 * th) + 6 * Math.sin(5 * th + 1) + 2 * Math.sin(11 * th),
  );
  const track = new Track(pts, 4.4, 1.4);
  const hw = track.halfWidth;
  const group = new THREE.Group();
  const { group: roadG, roadMat } = dressRoad(track, 'country', { color: '#b9c98a', width: 1.6 }, '#a08a68');
  group.add(roadG);

  const atlas = SignAtlas.forWorld('mountain', 1024);
  const kit = new MapKit(group, atlas, [track]);

  // ── Places (declared first: their pads flatten the terrain) ─────────────
  const rest = kit.siteFor('restArea', 0, 0.05, -1);
  kit.restArea(rest, 'pass-rest', 'Pass Gate Rest Area', { nameJa: '峠の休憩所' });
  const fuel = kit.siteFor('fuelStation', 0, 0.145, 1);
  kit.fuelStation(fuel, 'kinoko-fuel', 'Kinoko Fuel', { nameJa: 'きのこ石油', brand: 'KINOKO', color: '#d9634f', clerk: 'Mr. Kinoshita', lines: ['Last fuel before the climb. Fill up!', 'They say there’s a charm hidden behind the pagoda on the hill. Never found it myself.'] });
  const shrine = kit.siteFor('shrine', 0, 0.235, -1);
  kit.shrine(shrine, 'sakura-shrine', 'Sakura Shrine', { nameJa: '桜神社', keeper: 'Shrine keeper', lines: ['Ring the bell — riders come here before the pass.', 'The old path behind the hall goes up to a little lookout. Too narrow for bikes.'] });
  const cafe = kit.siteFor('cafe', 0, 0.52, -1);
  kit.cafe(cafe, 'cafe-yamabiko', 'Café Yamabiko', { nameJa: 'カフェ やまびこ', wall: '#f7d9c4', accent: 'vermilion', barista: 'Haruka', regular: 'Old Kenji', regularLines: ['Forty years I’ve ridden this pass.', 'Go round the whole loop once — you’ll know every bend by heart.'] });
  const view = kit.siteFor('viewpoint', 0, 0.665, 1);
  kit.viewpoint(view, 'valley-overlook', 'Valley Overlook', { nameJa: '谷の展望台', deckDepth: 7, board: ['Valley Overlook · 谷の展望台', 'On a clear sunset the whole valley glows orange.', 'Photographers wait here for the golden hour.'] });
  const shop = kit.siteFor('workshop', 0, 0.765, -1);
  kit.workshop(shop, 'pass-motor', 'Pass Motor Works', { nameJa: '峠モーター', mechanic: 'Tetsu', lines: ['I can fix anything with two wheels.', 'Engine, brakes, suspension, tyres — pick your poison.'] });
  const store = kit.siteFor('store', 0, 0.885, 1);
  kit.store(store, 'yamagoe-store', 'Yamagoe Store', { color: '#7fbf6a', clerk: 'Mrs. Mori', nameJa: '山越商店', lines: ['Fresh onigiri! And the village festival lanterns are up all year.'] });
  // villagers strolling in front of the shops
  kit.npc(store, -7, 1.8, Math.PI / 2, 'walk', 'Villager', ['Lovely day for a ride.', 'The lanterns along the village road stay lit all year.'], [
    { x: -8, z: 1.8 },
    { x: 7, z: 1.8 },
    { x: 7, z: -2 },
    { x: -8, z: -2 },
  ]);
  kit.npc(cafe, 6, 3.6, -Math.PI / 2, 'walk', 'Hiker', ['I walked up from the shrine — there is an old path behind it.', 'The pagoda on the hill has the best view. No road, just a trail.'], [
    { x: 7, z: 3.6 },
    { x: -7, z: 3.6 },
  ]);
  const rental = kit.siteFor('store', 0, 0.93, -1);
  kit.store(rental, 'miyako-rentacar', 'Miyako Rentacar', { color: '#1f4e8c', clerk: 'Rental desk', nameJa: 'ミヤコレンタカー', lines: ['Miyako Rentacar — your travel partner. Need a car? You look happy on that bike.'] });

  // village houses + valley houses: level plots
  const houses: { frac: number; lat: number; seed: number; yaw: number }[] = [];
  const houseCount = Math.round(14 * Math.max(0.6, qs));
  for (let k = 0; k < houseCount; k++) {
    const frac = 0.84 + (k / houseCount) * 0.13;
    if (Math.abs(frac - 0.885) < 0.012 || Math.abs(frac - 0.93) < 0.012) continue;
    const side = k % 2 === 0 ? 1 : -1;
    houses.push({ frac, lat: side * (hw + 9.5 + (k % 3) * 1.8), seed: k * 7 + 3, yaw: 0 });
  }
  for (let k = 0; k < Math.round(8 * Math.max(0.5, qs)); k++) {
    const f = 0.27 + rnd() * 0.2;
    const side = rnd() < 0.5 ? 1 : -1;
    houses.push({ frac: f, lat: side * (hw + 18 + rnd() * 16), seed: 100 + k, yaw: (rnd() - 0.5) * 0.6 });
  }
  for (const h of houses) {
    const p = frameOn(track, h.frac, h.lat);
    kit.terrainPads.push({ x: p.x, z: p.z, r: 7, y: p.y });
  }
  // temple gate plot
  const templeFrac = 0.41;
  const tp = frameOn(track, templeFrac, hw + 15);
  kit.terrainPads.push({ x: tp.x, z: tp.z, r: 14, y: tp.y });

  // ── Terrain ─────────────────────────────────────────────────────────────
  const size = 1300;
  const meadow = col('meadow');
  const grass = col('grass');
  const grassDark = col('grassDark');
  const forestC = col('forest');
  const rock = col('rock');
  const snow = col('snow');
  const path = col('#d9c9a3');
  const terrain = buildTerrain(track, {
    size,
    segments: q === 'low' ? 120 : 160,
    flatInner: hw + 2.2,
    blend: 26,
    roadDrop: 0.4,
    pads: kit.terrainPads,
    natural: (x, z) => {
      const r = Math.hypot(x, z);
      const rim = THREE.MathUtils.smoothstep(r, 420, 620) * 120;
      const hills = fbm(x / 170, z / 170, 4, 3) * 46 + ridged(x / 260, z / 260, 3, 7) * 34;
      const valley = (1 - THREE.MathUtils.smoothstep(r, 0, 300)) * -6;
      return hills - 14 + rim + valley;
    },
    color: (x, z, h, slope, near, out) => {
      const n = fbm(x / 60, z / 60, 2, 11);
      out.copy(meadow).lerp(grass, THREE.MathUtils.smoothstep(n, 0.35, 0.65));
      if (h > 45) out.lerp(forestC, Math.min(1, (h - 45) / 50));
      if (slope > 0.3) out.lerp(grassDark, Math.min(1, (slope - 0.3) * 3));
      if (slope > 0.62) out.lerp(rock, Math.min(1, (slope - 0.62) * 2.5));
      if (h > 120) out.lerp(rock, Math.min(1, (h - 120) / 30));
      if (h > 150) out.lerp(snow, Math.min(1, (h - 150) / 20));
      if (near && near.dist < hw + 5) out.lerp(path, 0.35);
    },
  });
  group.add(terrain.mesh);
  const H = terrain.heightAt;

  // ── Batches ─────────────────────────────────────────────────────────────
  const lit = kit.lit;
  if (!glowMat) glowMat = glowMaterial();
  const glow = new ChunkBatch(400, glowMat, { castShadow: false, receiveShadow: false, name: 'glow' });
  const far = new ChunkBatch(1200, undefined, { castShadow: false, receiveShadow: false, name: 'mountains' });
  const lampHeads: THREE.Vector3[] = [];
  const at = (frac: number, lateral: number, opts: { ground?: boolean; yOff?: number; along?: boolean; yaw?: number } = {}) => {
    const p = frameOn(track, frac, lateral);
    const y = (opts.ground ?? Math.abs(lateral) > 8 ? H(p.x, p.z) : p.y) + (opts.yOff ?? 0);
    return { m: M(p.x, y, p.z, (opts.along ? p.head : p.face) + (opts.yaw ?? 0)), p, y };
  };

  mountainRing(far, rnd, 760, 1000, 34, 60, 170, ['#9cbf94', '#a9c0b6', '#b9c4d2'], 150, 40);
  const clouds = cloudLayer(12, rnd, cloudRing(q).radius * 0.8, cloudRing(q).height * 0.8);
  group.add(clouds.group);

  // ── Vegetation (trees near the road become solid) ─────────────────────
  const area = { size: size * 0.95 };
  const onH = (v: THREE.Vector2) => ({ x: v.x, y: H(v.x, v.y), z: v.y });
  const nearRoad = (d: number) => (_x: number, _z: number, n: { dist: number } | null) => !!n && n.dist < d;
  const padsAll = kit.terrainPads;
  const offPads = (v: THREE.Vector2) => !padsAll.some((pd) => Math.hypot(v.x - pd.x, v.y - pd.z) < pd.r + 3);
  const solid = (list: THREE.Vector2[], r = 0.5) => {
    for (const v of list) {
      const n = track.nearest(v.x, v.y, 2);
      if (n && n.dist < hw + 40) kit.treeCol(v.x, v.y, r);
    }
    return list;
  };
  addTrees(lit, 'cedar', solid(groves(track, Math.round(110 * qs), 9, area, 14, rnd, (x, z) => H(x, z) > 12 || rnd() < 0.35, 20).filter(offPads)).map(onH), rnd, 1.1);
  addTrees(lit, 'cedar', solid(scatter(track, Math.round(300 * qs), area, 14, rnd).filter(offPads)).map(onH), rnd, 1.2);
  addTrees(lit, 'sakura', solid(groves(track, Math.round(50 * qs), 5, { size: 1100 }, 8, rnd, nearRoad(90), 12).filter(offPads)).map(onH), rnd);
  addTrees(lit, 'sakura', solid(scatter(track, Math.round(180 * qs), { size: 1100 }, 7.5, rnd, nearRoad(35)).filter(offPads)).map(onH), rnd);
  addTrees(lit, 'maple', solid(groves(track, Math.round(30 * qs), 5, { size: 1100 }, 9, rnd, nearRoad(110), 12).filter(offPads)).map(onH), rnd);
  addTrees(lit, 'broadleaf', solid(groves(track, Math.round(70 * qs), 6, area, 10, rnd, undefined, 16).filter(offPads)).map(onH), rnd);
  addTrees(lit, 'bush', scatter(track, Math.round(380 * qs), { size: 1100 }, 6.5, rnd, nearRoad(40)).filter(offPads).map(onH), rnd);
  const rocks = scatter(track, Math.round(90 * qs), area, 10, rnd).filter(offPads);
  for (const v of rocks) {
    const n = track.nearest(v.x, v.y, 2);
    if (n && n.dist < hw + 40) kit.colliders.push({ kind: 'circle', x: v.x, z: v.y, r: 0.9, tag: 'rock' });
  }
  addRocks(lit, rocks.map(onH), rnd);

  // ── Guardrails except at places (open verges there) ────────────────────
  const gaps: [number, number][] = [
    [0.03, 0.075],
    [0.12, 0.17],
    [0.21, 0.26],
    [0.39, 0.44],
    [0.49, 0.55],
    [0.64, 0.69],
    [0.74, 0.79],
    [0.83, 0.97],
  ];
  const inGap = (f: number) => gaps.some(([a, b]) => f > a && f < b);
  guardrails(lit, track, hw + 1.1, inGap);

  // ── Torii over the road + stone lantern approach ───────────────────────
  lit.add(toriiTpl(hw * 2 + 3.5, 9), at(0.215, 0, { along: true }).m);
  const lanStone = stoneLanternTpl();
  const lanGlow = stoneLanternGlow();
  for (let k = 0; k < 4; k++) {
    for (const s of [-1, 1]) {
      const { m, p, y } = at(0.2 + k * 0.005, s * (hw + 2.2));
      lit.add(lanStone, m);
      glow.add(lanGlow, m);
      lampHeads.push(new THREE.Vector3(p.x, y + 2, p.z));
      kit.colliders.push({ kind: 'circle', x: p.x, z: p.z, r: 0.4, tag: 'small' });
    }
  }
  const hok = hokoraTpl();
  for (const f of [0.09, 0.31, 0.58, 0.71]) {
    const a = at(f, (f * 10) % 2 > 1 ? hw + 3.2 : -(hw + 3.2));
    lit.add(hok, a.m);
  }

  // ── Old temple gate (landmark) ──────────────────────────────────────────
  {
    const gate = at(templeFrac, hw + 15, { ground: false });
    const p: THREE.BufferGeometry[] = [];
    const w = 14;
    p.push(part(box(w + 3, 3, 7), 'stone', M(0, -1.2, 0)));
    for (const x of [-w / 2, -w / 6, w / 6, w / 2]) for (const z of [-2, 2]) p.push(part(cyl(0.36, 0.38, 6, 8), '#9a4a32', M(x, 3.3, z)));
    for (const s of [-1, 1]) p.push(part(box(w / 3 - 0.6, 5, 0.5), 'plaster', M((s * w) / 3, 2.8, -1.6)));
    p.push(part(box(w + 1, 0.8, 5), 'wood', M(0, 6.6, 0)));
    p.push(part(hipRoof(w + 5, 9, 2.6), 'roofGrey', M(0, 7.0, 0)));
    p.push(part(box(w * 0.55, 1.6, 3.2), 'wood', M(0, 9.6, 0)));
    p.push(part(hipRoof(w * 0.7, 5, 2.2), 'roofGrey', M(0, 10.3, 0)));
    p.push(part(box(3.2, 1.6, 0.2), 'gold', M(0, 5.4, 2.55)));
    for (let k = 0; k < 3; k++) p.push(part(box(6, 0.3, 1.2), 'stone', M(0, 0.15 + k * 0.3 - 0.3, 4.6 - k * 0.9)));
    lit.add(tpl(p), gate.m);
    const r = atlas.text('山門', '#f2cf72', '#3a2416', { w: 320, h: 140, border: '#e8b84a' });
    atlas.quad(r, gate.m.clone().multiply(M(0, 5.4, 2.67)), 2.9, 1.27);
    const gs = kit.freeSite(gate.p.x, gate.y, gate.p.z, gate.p.face);
    for (const x of [-w / 2, -w / 6, w / 6, w / 2]) for (const z of [-2, 2]) kit.circleCol(gs, x, z, 0.45, 'building');
    for (const s of [-1, 1]) kit.boxCol(gs, (s * w) / 3, -1.6, w / 6 - 0.3, 0.3);
    kit.pads.push({ id: 'temple-plaza', x: gate.p.x, z: gate.p.z, y: gate.y, r: 9, drivable: false, surface: 'cobble' });
    kit.location(gs, 'temple-gate', 'Old Temple Gate', 'landmark', 'A 17th-century gate on the old pilgrim road.', 22, '古い山門');
    kit.interact(gs, 0, 4.2, { id: 'temple-plaque', r: 2.5, action: 'read', label: 'Gate plaque', lines: ['山門 · The Old Temple Gate.', 'Pilgrims walked this pass for three hundred years before the road was paved.'] });
    for (const s of [-1, 1]) {
      const m = gate.m.clone().multiply(M(s * 4.2, 0, 4.2));
      lit.add(lanStone, m);
      glow.add(lanGlow, m);
    }
  }
  lit.add(toriiTpl(hw * 2 + 3, 7.5, 'woodDark', 'lacquer'), at(templeFrac - 0.006, 0, { along: true }).m);

  // ── Village: houses + paper lanterns along the road ────────────────────
  for (const h of houses) {
    const a = at(h.frac, h.lat, { ground: false, yaw: h.yaw });
    lit.add(japaneseHouse(h.seed), a.m);
    const hs = kit.freeSite(a.p.x, a.y, a.p.z, a.p.face + h.yaw);
    kit.boxCol(hs, 0, 0, 3.4, 3.0);
  }
  const pl = paperLanternTpls('#ffb26b');
  for (let k = 0; k < 18; k++) {
    const frac = 0.845 + k * 0.006;
    for (const s of [-1, 1]) {
      const { m, p, y } = at(frac, s * (hw + 1.7), { yaw: Math.PI / 2 });
      lit.add(pl.post, m);
      glow.add(pl.lan, m);
      if (k % 4 === 0) lampHeads.push(new THREE.Vector3(p.x, y + 2.6, p.z));
      kit.colliders.push({ kind: 'circle', x: p.x, z: p.z, r: 0.2, tag: 'small' });
    }
  }
  kit.location(kit.freeSite(frameOn(track, 0.9, 0).x, 0, frameOn(track, 0.9, 0).z, 0), 'yamagoe-village', 'Yamagoe Village', 'village', 'A lantern-lit village on the old pass road.', 40, '山越村');

  // ── Pagoda hill: a hidden lookout reachable on foot ────────────────────
  const pagodaAt = offRoad(track, 0.255, -(hw + 70));
  const px = pagodaAt.x;
  const pz = pagodaAt.z;
  const py = H(px, pz);
  {
    const p: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      const s = 1 - i * 0.13;
      p.push(part(box(7 * s, 3.2, 7 * s), i % 2 ? 'vermilion' : 'wood', M(0, 1.6 + i * 4, 0)));
      p.push(part(cone(7.6 * s, 1.6, 4), 'roofGrey', M(0, 3.6 + i * 4, 0, Math.PI / 4)));
    }
    p.push(part(cyl(0.15, 0.25, 7, 5), 'gold', M(0, 24, 0)));
    p.push(part(box(9, 6, 9), 'stone', M(0, -2.8, 0)));
    lit.add(tpl(p), M(px, py - 0.5, pz, 0.3, 1.2));
    kit.colliders.push({ kind: 'box', x: px, z: pz, hw: 5.4, hd: 5.4, yaw: 0.3, tag: 'building' });
    kit.locations.push({ id: 'pagoda-hill', name: 'Pagoda Hill', nameJa: '塔の丘', kind: 'secret', x: px, y: py, z: pz, r: 16, blurb: 'A forgotten pagoda above the shrine, only reachable on foot.', onFootOnly: true });
  }

  // ── Activities ─────────────────────────────────────────────────────────
  const activities: ActivityDef[] = [
    roadTrial(track, 'pass-sprint', 'Pass Sprint', 'Race from the rest area over the shrine climb to the temple gate.', 0.08, 0.4, 6, { reward: 700 }),
    roadTrial(track, 'valley-descent', 'Valley Descent', 'From the overlook down through the village, flat out.', 0.69, 0.97, 5, { reward: 650 }),
    slalom(kit, rest, 'rest-slalom', 'Car Park Slalom', 'Weave left and right of the cones in the rest area car park without touching one.', -6.8, -15, 12, 3, { reward: 450 }),
    { kind: 'photo', id: 'overlook-sunset', name: 'Golden Valley', desc: 'Take a photo from the Valley Overlook at sunset.', x: kit.w(view, 0, -6).x, y: view.y, z: kit.w(view, 0, -6).z, r: 12, time: 'sunset', reward: 500 },
    { kind: 'photo', id: 'torii-photo', name: 'Under the Torii', desc: 'Photograph the vermilion torii over the road.', ...(() => { const p = frameOn(track, 0.215, 0); return { x: p.x, y: p.y, z: p.z }; })(), r: 25, reward: 300 },
    { kind: 'delivery', id: 'onigiri-run', name: 'Onigiri Run', desc: 'Haruka at Café Yamabiko needs a box of onigiri from Yamagoe Store. Collect it on foot and bring it back.', from: 'yamagoe-store-counter', to: 'cafe-yamabiko-counter', limit: 240, reward: 550 },
  ];

  // ── Secrets: road charms hidden off the road ────────────────────────────
  const secrets: SecretDef[] = [];
  const secret = (id: string, x: number, z: number, hint: string) => secrets.push({ id, x, y: H(x, z), z, hint });
  {
    const a = kit.w(shrine, 0, -15.5);
    secret('charm-shrine', a.x, a.z, 'Behind the shrine hall');
    secret('charm-pagoda', px + 6, pz + 6, 'At the foot of the pagoda');
    const b = kit.w(view, 4, -13.5);
    secret('charm-overlook', b.x, b.z, 'Below the overlook railing');
    const c = offRoad(track, 0.61, -(hw + 30));
    secret('charm-forest', c.x, c.z, 'In the cedar wood across from the café');
    const d = kit.w(store, -10.5, -6);
    secret('charm-village', d.x, d.z, 'Behind the village store');
    const e = kit.w(tpWrap(), 0, -13);
    secret('charm-gate', e.x, e.z, 'Behind the old temple gate');
  }
  function tpWrap() {
    const a = at(templeFrac, hw + 15, { ground: false });
    return kit.freeSite(a.p.x, a.y, a.p.z, a.p.face);
  }

  kit.build();
  group.add(far.build(), glow.build(), atlas.build());

  const R = size / 2 - 40;
  return {
    id: 'mountain',
    group,
    tracks: [track],
    roads: [{ track: 0, name: 'Mountain Pass Road' }],
    terrainHeight: H,
    pads: kit.pads,
    colliders: kit.colliders,
    offroad: 20,
    barrier: (_t, frac) => !inGap(frac),
    bounds: { x: 0, z: 0, r: R },
    spawn: { track: 0, frac: 0.035 },
    locations: kit.locations,
    interactables: kit.interactables,
    activities,
    secrets,
    npcs: kit.npcs,
    traffic: [{ track: 0, count: Math.round(5 * Math.max(0.6, qs)), speed: 13 }],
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
    },
  };
}
