// Lakeside Village (湖畔の村) — a ~2.5 km loop round Lake Kasumi, a calm
// mountain lake in a bowl of misty peaks. The road crosses two inflows: a low
// timber bridge over the western reed marsh and a stone arch over the eastern
// gorge (a hidden waterfall waits at its head, on foot only). The village on
// the north shore has a boardwalk, boathouses, a rental-boat dock and a pier;
// the south shore has a steaming onsen inn, a shrine whose vermilion torii
// stands out in the water, and a quiet fishing jetty. Sakura and maples all
// round, the overlook on the western spur looks down on the morning mist.
//
// Water is terrain below y=0 under one pinned wave plane; barrier flags come
// from the same water test (see coast/shore.ts).
import * as THREE from 'three';
import { Track, starLoop } from '../Track';
import { buildTerrain, fbm, groves, ridged, scatter } from '../terrain';
import { blob, col, GLOW_MAT } from '../../style/lowpoly';
import { ChunkBatch, M, part, tpl, tplGeometry } from '../lowpoly/batch';
import { SignAtlas } from '../lowpoly/signs';
import { lakeWater } from './lake/water';
import { addRocks, addTrees, box, cloudLayer, CLOUD_MAT, cone, cyl, gableRoof, glowMaterial, hipRoof, ico, japaneseHouse, paperLanternTpls, stoneLanternGlow, stoneLanternTpl, toriiTpl } from '../lowpoly/kit';
import { dressRoad, qualityScale, seeded, cloudRing } from '../worlds/common';
import type { Quality } from '../../save';
import type { BuiltMap, ActivityDef, SecretDef, Pad } from './types';
import { MapKit, type Site } from './places';
import { roadTrial, slalom } from './util';
import { alongDist, angDist, archBridge, fracAtAngle, gauss, innerSign, lerp, pier, railSide, rowBoatTpl, runs, sstep, steppingPath, timberBridge, waterReach } from './coast/shore';

let glowMat: THREE.MeshBasicMaterial | null = null;

const DEG = Math.PI / 180;
const EB = 20 * DEG; // stone bridge over the east gorge
const WB = 200 * DEG; // timber bridge over the west marsh
const SPUR = 225 * DEG; // the hill with the overlook
const VIL = -80 * DEG; // the village (north shore)
const ONSEN = 100 * DEG;
const SHRINE = 148 * DEG;
const FISH = 174 * DEG;
const R0 = 385;
const HARM: [number, number, number][] = [
  [45, 2, 0.4],
  [28, 3, 1.1],
  [9, 7, 0.3],
];
const rRoad = (th: number) => {
  let r = R0;
  for (const [a, f, p] of HARM) r += a * Math.sin(f * th + p);
  return r;
};
const roadY = (th: number) => {
  let y = 4.2 + 1.5 * Math.sin(3 * th + 0.5);
  y += 13 * gauss(angDist(th, SPUR), 0.38);
  y = lerp(y, 3.6, gauss(angDist(th, VIL), 0.35));
  y = lerp(y, 2.7, gauss(angDist(th, WB), 0.13));
  y = lerp(y, 5.5, gauss(angDist(th, EB), 0.12));
  return y;
};
const mIn = (th: number) => {
  let m = 42;
  m = lerp(m, 12, 1 - sstep(angDist(th, VIL), 0.3, 0.45));
  m = lerp(m, 125, gauss(angDist(th, SPUR), 0.3));
  m = lerp(m, 30, gauss(angDist(th, ONSEN), 0.1));
  m = lerp(m, 26, gauss(angDist(th, SHRINE), 0.08));
  m = lerp(m, 17, gauss(angDist(th, FISH), 0.06));
  m = lerp(m, -45, 1 - sstep(angDist(th, WB), 0.07, 0.15));
  m = lerp(m, -45, 1 - sstep(angDist(th, EB), 0.06, 0.13));
  return m;
};
const ARMS = [
  { th: WB, len: 120, w0: 42, dw: 0.15 },
  { th: EB, len: 175, w0: 24, dw: 0.06 },
];
/** Signed metres into water (positive = water). */
function wetness(x: number, z: number) {
  const th = Math.atan2(z, x);
  const rho = Math.hypot(x, z);
  const rr = rRoad(th);
  const out = rho - rr;
  let s = rr - rho - mIn(th);
  for (const a of ARMS) {
    if (out < -60) continue;
    const perp = angDist(th, a.th) * rho;
    const w = a.w0 - Math.max(0, out) * a.dw;
    s = Math.max(s, Math.min(w - perp, a.len - out));
  }
  return { s, th, rho, rr, out };
}
function landH(x: number, z: number, th: number, out: number, rho: number) {
  const y0 = roadY(th) - 0.4;
  const n = fbm(x / 150, z / 150, 4, 8) - 0.5;
  if (out >= 0) {
    let h = y0 + sstep(out, 12, 240) * 60 + sstep(out, 50, 460) * ridged(x / 150, z / 150, 4, 4) * 190 + n * 14 * sstep(out, 10, 80);
    // keep a walkable bank along the east gorge
    const a = ARMS[1];
    const perp = angDist(th, a.th) * rho;
    const w = a.w0 - out * a.dw;
    const k = (1 - sstep(perp, w + 35, w + 110)) * (1 - sstep(out, a.len - 10, a.len + 70));
    if (k > 0) h = lerp(h, Math.min(h, y0 + Math.max(0, perp - w) * 0.42 + out * 0.02 + 0.6), k);
    return h;
  }
  return y0 + n * 8 * sstep(-out, 15, 60);
}
function natural(x: number, z: number) {
  const { s, th, out, rho } = wetness(x, z);
  if (s > 0) return -0.9 - Math.min(10, s * 0.16);
  const lh = landH(x, z, th, out, rho);
  return lerp(0.3, lh, sstep(-s, 0, 8 + Math.max(0, lh) * 0.7));
}

export function build(q: Quality): BuiltMap {
  const rnd = seeded(5151);
  const qs = qualityScale(q);
  const pts = starLoop(220, R0, HARM, roadY);
  const track = new Track(pts, 4.2, 1.4);
  const hw = track.halfWidth;
  const L = track.length;
  const n = track.count;
  const group = new THREE.Group();
  const F = (deg: number) => fracAtAngle(track, deg * DEG);
  const IN = (frac: number) => innerSign(track, Math.floor(frac * n) % n);
  const OUT = (frac: number) => -IN(frac) as -1 | 1;
  const thAt = (i: number) => Math.atan2(track.samples[i].p.z, track.samples[i].p.x);

  const fEB = fracAtAngle(track, EB);
  const fWB = fracAtAngle(track, WB);
  const HALF_E = 50;
  const HALF_W = 56;
  const onBridge = (f: number, pad = 0) => alongDist(track, f, fEB) < HALF_E + pad || alongDist(track, f, fWB) < HALF_W + pad;
  const bridgePull = (f: number) => Math.min(sstep(alongDist(track, f, fEB), HALF_E - 4, HALF_E + 14), sstep(alongDist(track, f, fWB), HALF_W - 4, HALF_W + 14));

  const { group: roadG, roadMat } = dressRoad(track, 'country', { color: '#b7c98a', width: 1.5 }, '#8f7b5c', { skirtSkip: (f) => onBridge(f, -2) });
  group.add(roadG);

  const atlas = SignAtlas.forWorld('lake');
  const kit = new MapKit(group, atlas, [track]);
  if (!glowMat) glowMat = glowMaterial();
  const glow = new ChunkBatch(400, glowMat, { castShadow: false, receiveShadow: false, name: 'glow' });
  const lit = kit.lit;

  const gaps: { f: number; half: number; side: -1 | 1 }[] = [];
  const gap = (s: Site, half: number) => gaps.push({ f: s.frac, half, side: s.side });
  const inGap = (i: number, side: -1 | 1, extra = 0) => gaps.some((g) => g.side === side && alongDist(track, i / n, g.f) < g.half + extra);
  const jaOf = (id: string, ja: string) => {
    const l = kit.locations.find((x) => x.id === id);
    if (l) l.nameJa = ja;
  };
  const overWater = (fn: () => void, plinth = '#8a6249') => {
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

  // ── Places ───────────────────────────────────────────────────────────────
  const fRest = F(46);
  const rest = kit.siteFor('restArea', 0, fRest, IN(fRest));
  kit.restArea(rest, 'kohan-rest', 'Lakeside Rest Area', { nameJa: '湖畔の休憩所', lines: ['We come every spring for the cherry blossom. The mist in the morning is magic.', 'There’s a stone bridge just east of here. Stop on it and look up the gorge.'] });
  gap(rest, 15);

  const fShop = F(72);
  const shop = kit.siteFor('workshop', 0, fShop, OUT(fShop));
  kit.workshop(shop, 'mizuumi-motors', 'Mizuumi Motors', { mechanic: 'Daichi', lines: ['Damp mornings, cold engines. I’ll keep her purring.', 'Brakes first. The timber bridge gets slippery when the mist settles.'] });
  jaOf('mizuumi-motors', 'みずうみモータース');
  gap(shop, 10);

  const fFuel = F(-42);
  const fuel = kit.siteFor('fuelStation', 0, fFuel, OUT(fFuel));
  kit.fuelStation(fuel, 'kasumi-fuel', 'Kasumi Fuel', { brand: 'KASUMI', color: '#3f8f5f', clerk: 'Mrs. Ueno', lines: ['Full tank? The road round the lake is short, but you’ll want to go round twice.', 'The torii in the water is prettiest at dawn. Ride to the shrine early.'] });
  jaOf('kasumi-fuel', 'かすみスタンド');
  gap(fuel, 12);

  const fStore = F(-90);
  const store = kit.siteFor('store', 0, fStore, OUT(fStore));
  kit.store(store, 'kohan-store', 'Kohan Store', { color: '#c0503e', clerk: 'Mr. Sato', nameJa: '湖畔商店', lines: ['Fresh tofu from the village, pickles, film for your camera.', 'The onsen across the lake orders tofu every day. If you’re heading that way…'] });
  gap(store, 8);

  const fView = F(229);
  const view = kit.siteFor('viewpoint', 0, fView, IN(fView));
  kit.viewpoint(view, 'kasumi-overlook', 'Kasumi Overlook', { nameJa: '霞の展望台', deckDepth: 7, board: ['Kasumi Overlook · 霞の展望台', 'On still mornings the lake disappears under a sea of mist and only the torii shows.', 'Look for the onsen steam on the far shore.'] });
  gap(view, 7);

  const fShrine = F(148);
  const shrine = kit.siteFor('shrine', 0, fShrine, IN(fShrine));
  kit.shrine(shrine, 'mizube-shrine', 'Mizube Shrine', { nameJa: '水辺神社', keeper: 'Miko Hana', lines: ['The torii stands in the lake so the lake god can walk in.', 'Someone left a charm behind the hall. The kami doesn’t mind.'] });
  gap(shrine, 5);

  // village waterfront (over water)
  const fCafe = F(-71);
  const cafe = kit.siteFor('cafe', 0, fCafe, IN(fCafe));
  overWater(() => kit.cafe(cafe, 'cafe-mizube', 'Café Mizube', { nameJa: 'カフェ みずべ', wall: '#f4ead8', accent: '#3f8f5f', barista: 'Kaede', lines: ['Hōjicha latte and a view of the water — that’s the whole menu, really.', 'Old Mr. Mori at the boat dock never gets a coffee break. Could you run one over?'], regular: 'Painter Fumiko', regularLines: ['I paint the lake every morning. It’s never the same twice.', 'The best charm hunters walk the gorge path past the stone bridge.'] }));
  gap(cafe, 8);

  const fDock = F(-84);
  const dock = kit.site(0, fDock, IN(fDock), 3 - 0.4);
  overWater(() => kit.pad(dock, -10, 10, -14, 3, 'wood', true, '#b98d60'));
  gap(dock, 9);

  const fOnsen = F(100);
  const onsen = kit.site(0, fOnsen, IN(fOnsen), 3 - 0.4);
  kit.pad(onsen, -18, 18, -17, 3, 'cobble', true, '#cbc2b0');
  gap(onsen, 17);

  const fFish = F(174);
  const fishSite = kit.site(0, fFish, IN(fFish), 3 - 0.4);
  kit.pad(fishSite, -6, 6, -8, 3, 'gravel', true, '#cbbd9f');
  gap(fishSite, 5);

  // village houses on the outer side
  const houses: { x: number; y: number; z: number; yaw: number; seed: number }[] = [];
  {
    const nh = Math.round(13 * Math.max(0.8, qs));
    for (let k = 0; k < nh * 3; k++) {
      const row = k % 3;
      const d = -108 + ((Math.floor(k / 3) + (row % 2) * 0.5) / nh) * 56;
      const f = F(d);
      if (alongDist(track, f, fStore) < 16 || alongDist(track, f, fFuel) < 20) continue;
      if (row > 0 && rnd() < 0.3) continue;
      const fr = track.frameAt(f);
      const side = OUT(f);
      const lat = hw + 11 + row * 11 + rnd() * 2;
      const x = fr.p.x + fr.r.x * side * lat;
      const z = fr.p.z + fr.r.z * side * lat;
      const yaw = Math.atan2(-fr.r.x * side, -fr.r.z * side) + (rnd() - 0.5) * 0.3;
      const y = Math.max(fr.p.y, Math.min(fr.p.y + 6, natural(x, z)));
      kit.terrainPads.push({ x, z, r: 6.5, y, blend: 10 });
      houses.push({ x, y, z, yaw, seed: 200 + k });
    }
  }

  // footpath along the east gorge to the hidden waterfall
  const gorge = (out: number, side: number) => {
    const a = ARMS[1];
    const rr = rRoad(a.th);
    const w = a.w0 - Math.max(0, out) * a.dw;
    const rho = rr + out;
    const th = a.th + (side * (w + 7)) / rho;
    return { x: Math.cos(th) * rho, z: Math.sin(th) * rho };
  };
  const trail = [gorge(HALF_E * 0 + 12, 1), gorge(60, 1), gorge(110, 1), gorge(150, 1)];
  {
    // join the trail start to the road just past the bridge end on the same side
    const fs = fEB + ((HALF_E + 8) / L) * (IN(fEB) > 0 ? 1 : 1);
    const fr = track.frameAt(fs);
    const side = OUT(fs);
    trail.unshift({ x: fr.p.x + fr.r.x * side * (hw + 4), z: fr.p.z + fr.r.z * side * (hw + 4) });
  }
  const fallC = (() => {
    const a = ARMS[1];
    const rho = rRoad(a.th) + a.len + 6;
    return { x: Math.cos(a.th) * rho, z: Math.sin(a.th) * rho };
  })();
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

  // ── Terrain ──────────────────────────────────────────────────────────────
  const size = 1600;
  const meadow = col('meadow');
  const grass = col('grass');
  const grassDark = col('grassDark');
  const forestC = col('forest');
  const rockC = col('rock');
  const snow = col('snow');
  const shore = col('#cdbb92');
  const bed = col('#5f8f86');
  const pathC = col('#d9c9a3');
  const reed = col('#a9b86a');
  const terrain = buildTerrain(track, {
    size,
    segments: q === 'low' ? 140 : q === 'medium' ? 170 : 200,
    flatInner: hw + 2.2,
    blend: 12,
    roadDrop: 0.4,
    pads: kit.terrainPads,
    natural: (x, z) => natural(x, z),
    roadPull: (nr) => bridgePull(nr.i / n),
    corridorSkip: (f) => onBridge(f, -4),
    color: (x, z, h, slope, near, out) => {
      if (h < -0.8) out.copy(bed).lerp(shore, THREE.MathUtils.clamp((h + 5) / 4, 0, 1));
      else if (h < 0.8) out.copy(shore);
      else out.copy(meadow).lerp(grass, sstep(fbm(x / 70, z / 70, 2, 3), 0.35, 0.65));
      if (h > 0.2 && h < 3 && angDist(Math.atan2(z, x), WB) < 0.25) out.lerp(reed, 0.6);
      if (h > 25) out.lerp(forestC, Math.min(1, (h - 25) / 40));
      if (slope > 0.4) out.lerp(grassDark, Math.min(1, (slope - 0.4) * 3));
      if (slope > 0.75) out.lerp(rockC, Math.min(1, (slope - 0.75) * 2.5));
      if (h > 140) out.lerp(rockC, Math.min(1, (h - 140) / 30));
      if (h > 175) out.lerp(snow, Math.min(1, (h - 175) / 20));
      if (near && near.dist < hw + 4 && h > 1) out.lerp(pathC, 0.3);
      if (h > 0.4 && segDist(x, z) < 1.5) out.lerp(pathC, 0.7);
    },
  });
  group.add(terrain.mesh);
  const H = terrain.heightAt;
  const isWater = (x: number, z: number) => H(x, z) < -0.2;

  // ── The lake: one pinned wave plane, no horizon disk ──────────────────────
  const lake = lakeWater({ size: 1240, cell: q === 'low' ? 16 : 10, color: '#6aa9b8' });
  group.add(lake.mesh);

  // ── Barriers + rails ─────────────────────────────────────────────────────
  const OFFROAD = 8;
  const reach = waterReach(track, isWater, hw + 0.6, track.limit + OFFROAD + 3, 4);
  const bar = { [-1]: new Uint8Array(n), [1]: new Uint8Array(n) } as Record<-1 | 1, Uint8Array>;
  for (const side of [-1, 1] as const) for (let i = 0; i < n; i++) bar[side][i] = reach[side][i] && !inGap(i, side) ? 1 : 0;
  const inVillage = (i: number) => angDist(thAt(i), VIL) < 0.42;
  for (const side of [-1, 1] as const) {
    const on = (i: number) => !!bar[side][i] && !onBridge(i / n, -1);
    railSide(lit, track, hw + 1.7, side, (i) => on(i) && inVillage(i), '#d7a676', '#6e4a36', 4);
    railSide(lit, track, hw + 1.7, side, (i) => on(i) && !inVillage(i), '#e9e3d6', '#6e4a36', 6);
  }

  // ── Village boardwalk (walkable timber pads over the shallows) ─────────────
  const si0 = innerSign(track, 0);
  const QW = 10.5;
  const walkOn = (i: number) => angDist(thAt(i), VIL) < 0.3 && !inGap(i, innerSign(track, i), 3);
  for (let i = 0; i < n; i += 3) {
    if (!walkOn(i)) continue;
    const s = track.samples[i];
    const lat = hw + 1.5 + QW / 2;
    kit.pads.push({ id: `walk${i}`, x: s.p.x + s.r.x * si0 * lat, z: s.p.z + s.r.z * si0 * lat, y: s.p.y, hw: QW / 2, hd: 3.6, yaw: Math.atan2(s.t.x, s.t.z), drivable: false, surface: 'wood' });
  }
  const lanPost = paperLanternTpls('#ffb26b');
  for (const [a, z] of runs(n, walkOn)) {
    const A = hw + 1.5 + QW + 0.3;
    const B = hw + 1.5;
    let prof = [new THREE.Vector2(A, -3.5), new THREE.Vector2(A, 0.03), new THREE.Vector2(B, 0.03)];
    if (si0 < 0) prof = prof.map((v) => new THREE.Vector2(-v.x, v.y)).reverse();
    for (let i = a; i < z; i += 40) lit.addGeom(track.sweep(prof, i / n, Math.min(z, i + 40) / n), '#b98d60');
    for (let i = a; i < z; i += 5) {
      const s = track.samples[i];
      const l = si0 * (A - 0.4);
      const x = s.p.x + s.r.x * l;
      const zz = s.p.z + s.r.z * l;
      lit.add(tpl([part(cyl(0.12, 0.14, 1.2, 5), '#6e4a36', M(0, 0.4, 0))]), M(x, s.p.y, zz));
      kit.colliders.push({ kind: 'circle', x, z: zz, r: 0.16, tag: 'small' });
      if (i % 10 === 0) {
        const m = M(x - s.r.x * si0 * 0.6, s.p.y, zz - s.r.z * si0 * 0.6, Math.atan2(s.t.x, s.t.z) + (si0 > 0 ? 0 : Math.PI));
        lit.add(lanPost.post, m);
        glow.add(lanPost.lan, m);
      }
    }
  }

  // boathouses on the lake side of the boardwalk
  const boathouse = tpl([
    part(box(1.5, 0.25, 9), '#a8724f', M(-2.4, -0.1, 0)),
    part(box(1.5, 0.25, 9), '#a8724f', M(2.4, -0.1, 0)),
    part(box(6.4, 0.25, 1.6), '#a8724f', M(0, -0.1, 3.6)),
    part(box(0.25, 3.2, 9), '#8a6249', M(-3.1, 1.6, 0)),
    part(box(0.25, 3.2, 9), '#8a6249', M(3.1, 1.6, 0)),
    part(box(6.4, 3.2, 0.25), '#8a6249', M(0, 1.6, 4.4)),
    part(box(6.4, 1.2, 0.25), '#8a6249', M(0, 2.6, -4.4)),
    part(gableRoof(7.4, 10, 2.2), 'roofGrey', M(0, 3.2, 0, Math.PI / 2)),
    part(box(1.0, 1.9, 0.08), 'woodDark', M(1.6, 0.95, 4.55)),
  ]);
  const rowGeo = tplGeometry(rowBoatTpl('#ffffff'));
  const boatSpots: { x: number; z: number; yaw: number; ph: number; c: string }[] = [];
  for (const d of [-95, -78, -63]) {
    const f = F(d);
    const fr = track.frameAt(f);
    const lat = hw + 1.5 + QW + 4.6;
    const x = fr.p.x + fr.r.x * si0 * lat;
    const z = fr.p.z + fr.r.z * si0 * lat;
    const yaw = Math.atan2(fr.r.x * si0, fr.r.z * si0); // local +Z away from the road (towards the lake)
    const s = kit.freeSite(x, fr.p.y, z, yaw + Math.PI);
    kit.add(boathouse, s);
    for (let k = 0; k < 6; k++) lit.add(tpl([part(cyl(0.18, 0.2, 5, 5), '#5a3d2c', M(0, -2.5, 0))]), kit.L(s, (k % 2 ? 3 : -3), 0, -4 + Math.floor(k / 2) * 4));
    kit.boxCol(s, -3.1, 0, 0.15, 4.5, 0, 'building');
    kit.boxCol(s, 3.1, 0, 0.15, 4.5, 0, 'building');
    kit.boxCol(s, 0, 4.4, 1.0, 0.15, 0, 'building');
    kit.boxCol(s, -2.3, 4.4, 0.8, 0.15, 0, 'building');
    for (const sx of [-2.4, 2.4]) {
      const c = kit.w(s, sx, 0);
      kit.pads.push({ id: kit.uid('boathouse'), x: c.x, z: c.z, y: fr.p.y - 0.1, hw: 0.75, hd: 4.4, yaw: s.yaw, drivable: false, surface: 'wood' });
    }
    const c3 = kit.w(s, 0, 3.6);
    kit.pads.push({ id: kit.uid('boathouse'), x: c3.x, z: c3.z, y: fr.p.y - 0.1, hw: 3.2, hd: 0.8, yaw: s.yaw, drivable: false, surface: 'wood' });
    const bp = kit.w(s, 0, -1.2);
    boatSpots.push({ x: bp.x, z: bp.z, yaw: s.yaw, ph: d, c: '#e2553e' });
  }
  {
    const s = track.samples[Math.floor(F(-78) * n)];
    const loc = kit.freeSite(s.p.x + s.r.x * si0 * (hw + 18), s.p.y, s.p.z + s.r.z * si0 * (hw + 18), 0);
    kit.location(loc, 'boathouses', 'Old Boathouses', 'landmark', 'Timber boathouses on stilts, each with a rowing boat tucked inside.', 30, '古い舟小屋');
  }

  // rental-boat dock: kiosk on the deck + a pontoon with swan and rowing boats
  {
    kit.add(tpl([part(box(3.2, 2.6, 2.4), '#f4ead8', M(0, 1.3, 0)), part(gableRoof(3.8, 3, 0.9), '#3f8f5f', M(0, 2.6, 0)), part(box(3.2, 0.12, 0.8), 'woodLight', M(0, 1.1, 1.5))]), dock, -6, 0, -8);
    kit.boxCol(dock, -6, -8, 1.7, 1.3);
    kit.sign(dock, '貸しボート BOATS', -6, 3.4, -6.7, 2.8, '#ffffff', '#3f8f5f');
    kit.interact(dock, -6, -6.2, { id: 'boat-rental-counter', r: 1.8, action: 'shop', label: 'Boat rental kiosk', locationId: 'rental-dock' });
    kit.npc(dock, -6, -9.6, 0, 'work', 'Boatman Mr. Mori', ['Swan boats, rowing boats — fifty minutes, no splashing the ducks.', 'Kaede at the café keeps promising me a coffee. I never get away from this kiosk.']);
    kit.location(dock, 'rental-dock', 'Rental Boat Dock', 'harbour', 'Swan boats and rowing boats for hire, bobbing at a little pontoon.', 22, '貸しボート乗り場');
    const pont = pier(kit, kit.w(dock, 3, -14).x, kit.w(dock, 3, -14).z, dock.yaw + Math.PI, 22, 2.4, dock.y - 0.35, { rails: false, deck: '#c79a6b', floor: -3 });
    for (let k = 0; k < 6; k++) {
      const p = kit.w(pont, k % 2 ? 2.4 : -2.4, 4 + Math.floor(k / 2) * 6);
      boatSpots.push({ x: p.x, z: p.z, yaw: pont.yaw + (k % 3) * 0.08, ph: k * 1.9, c: k % 2 ? '#ffffff' : ['#5b8fd9', '#f2c14e', '#8ee6c4'][k % 3] });
    }
    // swan boats (white, with a neck)
    const swan = tpl([
      part(cyl(0.9, 0.8, 2.6, 6), '#ffffff', M(0, 0.35, 0, 0, 1, 0.6, 1, Math.PI / 2, 0)),
      part(cyl(0.16, 0.2, 1.6, 5), '#ffffff', M(0, 1.3, 1.2, 0, 1, 1, 1, 0.3)),
      part(ico(0.3, 0), '#ffffff', M(0, 2.05, 1.5)),
      part(cone(0.1, 0.35, 4), '#f2a541', M(0, 2.0, 1.85, 0, 1, 1, 1, Math.PI / 2)),
      part(box(1.3, 0.5, 0.8), '#5b8fd9', M(0, 0.85, -0.3)),
    ]);
    for (let k = 0; k < 2; k++) {
      const p = kit.w(pont, 3.2, 17 + k * 3.6);
      lit.add(swan, M(p.x, 0, p.z, pont.yaw + 0.1 - k * 0.2));
    }
  }

  // a public pier at the west end of the village
  const fPier = F(-103);
  const pierRoot = (() => {
    const fr = track.frameAt(fPier);
    const lat = hw + 6;
    return { x: fr.p.x + fr.r.x * si0 * lat, z: fr.p.z + fr.r.z * si0 * lat, y: fr.p.y, yaw: Math.atan2(fr.r.x * si0, fr.r.z * si0) };
  })();
  kit.pads.push({ id: 'pier-landing', x: pierRoot.x, z: pierRoot.z, y: pierRoot.y, r: 4, drivable: false, surface: 'wood' });
  const villagePier = pier(kit, pierRoot.x, pierRoot.z, pierRoot.yaw, 34, 3, pierRoot.y - 0.3, { tee: 9, floor: -4 });
  kit.npc(villagePier, -2.8, 35.5, Math.PI, 'sit', 'Angler Mr. Kobayashi', ['The trout rise when the mist lifts. Patience.', 'There’s a charm at the end of this pier — I sit next to it for luck.']);
  kit.location(villagePier, 'village-pier', 'Village Pier', 'landmark', 'A long timber pier where the village kids jump in on summer days.', 20, '村の桟橋');

  // ── Village houses, lanterns, sakura, signs ───────────────────────────────
  for (const h of houses) {
    lit.add(japaneseHouse(h.seed), M(h.x, h.y, h.z, h.yaw));
    kit.colliders.push({ kind: 'box', x: h.x, z: h.z, hw: 4.2, hd: 3.6, yaw: h.yaw, tag: 'building' });
  }
  {
    const pl = paperLanternTpls('#ffb26b');
    for (let k = 0; k < 18; k++) {
      const f = F(-108 + k * 3);
      if (alongDist(track, f, fStore) < 10 || alongDist(track, f, fFuel) < 14) continue;
      const fr = track.frameAt(f);
      const side = OUT(f);
      const x = fr.p.x + fr.r.x * side * (hw + 2.1);
      const z = fr.p.z + fr.r.z * side * (hw + 2.1);
      const m = M(x, fr.p.y, z, Math.atan2(fr.t.x, fr.t.z) + (side > 0 ? Math.PI : 0));
      lit.add(pl.post, m);
      glow.add(pl.lan, m);
      kit.colliders.push({ kind: 'circle', x, z, r: 0.15, tag: 'small' });
    }
    const vc = track.frameAt(F(-80));
    kit.location(kit.freeSite(vc.p.x, vc.p.y, vc.p.z, 0), 'kasumi-village', 'Kasumi Village', 'village', 'A lakeside village of tiled roofs, lanterns and boathouses.', 45, '霞村');
    for (const d of [-112, -50]) {
      const f = F(d);
      const fr = track.frameAt(f);
      const side = OUT(f);
      const s = kit.freeSite(fr.p.x + fr.r.x * side * (hw + 3), fr.p.y, fr.p.z + fr.r.z * side * (hw + 3), Math.atan2(fr.t.x, fr.t.z) + (d < -80 ? Math.PI : 0));
      kit.add(tpl([part(box(0.16, 3.0, 0.16), 'woodDark', M(-1.6, 1.5, 0)), part(box(0.16, 3.0, 0.16), 'woodDark', M(1.6, 1.5, 0)), part(box(4, 0.2, 0.3), 'roofGrey', M(0, 3.1, 0))]), s);
      kit.sign(s, '霞村 KASUMI', 0, 2.5, 0.1, 3.4, '#3a2f2c', '#f4ead8', 0, false, true);
      kit.circleCol(s, -1.6, 0, 0.15);
      kit.circleCol(s, 1.6, 0, 0.15);
    }
    const kid = kit.freeSite(vc.p.x + vc.r.x * OUT(F(-80)) * (hw + 5), vc.p.y, vc.p.z + vc.r.z * OUT(F(-80)) * (hw + 5), Math.atan2(vc.t.x, vc.t.z));
    kit.npc(kid, 0, 0, 0, 'walk', 'Village kid Sora', ['Race you to the pier! …You have a motorbike, that’s cheating.', 'Grandpa says the waterfall up the gorge is secret. It’s not very secret.'], [
      { x: 0, z: 0 },
      { x: 0, z: 16 },
      { x: 0.5, z: 0 },
      { x: 0, z: -16 },
    ]);
  }

  // ── Bridges ──────────────────────────────────────────────────────────────
  archBridge(lit, glow, track, fEB, HALF_E, { water: 0, color: '#c9c3b8', rail: '#8f8a82', lamp: '#59606b' });
  timberBridge(lit, track, fWB, HALF_W, { water: 0, floor: -3.5 });
  {
    const c = track.frameAt(fEB);
    kit.location(kit.freeSite(c.p.x, c.p.y, c.p.z, 0), 'kawaguchi-bridge', 'Kawaguchi Stone Bridge', 'bridge', 'A grey stone arch over the gorge where the mountain stream meets the lake.', 36, '川口石橋');
    const w = track.frameAt(fWB);
    kit.location(kit.freeSite(w.p.x, w.p.y, w.p.z, 0), 'kibashi-bridge', 'Kibashi Timber Bridge', 'bridge', 'A low timber bridge across the reed marsh. Rumbles nicely under the tyres.', 40, '木橋');
    for (const [f, half, text] of [
      [fEB, HALF_E, '川口石橋'],
      [fWB, HALF_W, '木橋 KIBASHI'],
    ] as const) {
      const fr = track.frameAt(f - (half + 5) / L);
      const side = OUT(f);
      const s = kit.freeSite(fr.p.x + fr.r.x * side * (hw + 3), fr.p.y, fr.p.z + fr.r.z * side * (hw + 3), Math.atan2(fr.t.x, fr.t.z) + Math.PI);
      kit.add(tpl([part(box(1.4, 1.2, 0.5), 'stone', M(0, 0.6, 0))]), s);
      kit.sign(s, text, 0, 0.75, 0.27, 1.3, '#3a2f2c', '#efe9de');
      kit.circleCol(s, 0, 0, 0.8);
    }
    // reeds in the marsh
    const reedT = tpl([part(cone(0.08, 2.0, 3), '#8fa55a', M(0, 1.0, 0)), part(cone(0.07, 1.6, 3), '#a9b86a', M(0.25, 0.8, 0.1)), part(cone(0.07, 1.8, 3), '#7f9650', M(-0.2, 0.9, -0.15)), part(cyl(0.07, 0.07, 0.4, 4), '#8a6249', M(0.05, 2.0, 0))]);
    const nr = Math.round(160 * Math.max(0.5, qs));
    for (let k = 0, put = 0; k < nr * 4 && put < nr; k++) {
      const th = WB + (rnd() - 0.5) * 0.5;
      const rho = rRoad(th) + (rnd() - 0.4) * 160;
      const x = Math.cos(th) * rho;
      const z = Math.sin(th) * rho;
      const h = H(x, z);
      if (h > 0.6 || h < -1.4) continue;
      const nn = track.nearest(x, z, 2);
      if (nn && nn.dist < hw + 3) continue;
      lit.add(reedT, M(x, Math.max(h, -0.4), z, rnd() * 6, 0.8 + rnd() * 0.6));
      put++;
    }
  }

  // ── The hidden waterfall (on foot, up the gorge) ─────────────────────────
  {
    const fy = Math.max(0.2, H(fallC.x, fallC.z));
    const a = ARMS[1];
    const yaw = Math.atan2(-Math.cos(a.th), -Math.sin(a.th)); // faces back down the gorge
    const s = kit.freeSite(fallC.x, 0, fallC.z, yaw);
    const p: THREE.BufferGeometry[] = [];
    // cliff + falling water steps
    p.push(part(box(30, 34, 8), 'rockDark', M(0, 14, -6)));
    p.push(part(box(18, 22, 6), 'rock', M(-14, 9, -3, 0.4)));
    p.push(part(box(18, 26, 6), 'rock', M(14, 11, -3, -0.4)));
    for (let k = 0; k < 7; k++) p.push(part(box(4.4 - k * 0.15, 4, 0.4), k % 2 ? '#e8fbf8' : '#cfeff2', M(0, 26 - k * 4 - 2, -1.6 + k * 0.05)));
    for (let k = 0; k < 9; k++) p.push(part(ico(0.9 + (k % 3) * 0.3, 0), '#ffffff', M(-3 + (k % 5) * 1.5, 0.2, 0.2 + Math.floor(k / 5), k)));
    lit.add(tpl(p), s.m);
    glow.add(tpl([part(box(3.6, 26, 0.1), '#e8fbf8', M(0, 13, -1.3))]), s.m);
    kit.colliders.push({ kind: 'box', x: fallC.x, z: fallC.z, hw: 16, hd: 6, yaw, tag: 'rock' });
    const ln = trail[trail.length - 1];
    kit.locations.push({ id: 'hidden-falls', name: 'Hidden Falls', nameJa: '隠れ滝', kind: 'secret', x: ln.x, y: H(ln.x, ln.z), z: ln.z, r: 18, blurb: 'A ribbon of white water at the head of the gorge, only reachable on foot.', onFootOnly: true });
    const hs = kit.freeSite(ln.x, H(ln.x, ln.z), ln.z, yaw);
    kit.npc(hs, 1.5, -1, Math.PI, 'sit', 'Hermit Jiro', ['Ah, a visitor. The falls are loudest after rain.', 'People ride past the bridge in a hurry. The good things are slow.']);
    void fy;
    // trail sign at the bridge end
    const t0 = trail[0];
    const t1 = trail[1];
    const ts = kit.freeSite(t0.x, H(t0.x, t0.z), t0.z, Math.atan2(t1.x - t0.x, t1.z - t0.z) + Math.PI);
    kit.add(tpl([part(box(0.14, 2.4, 0.14), 'woodDark', M(0, 1.2, 0)), part(box(1.9, 0.6, 0.1), 'woodLight', M(0, 2.1, 0.08))]), ts, 1.5);
    kit.sign(ts, '隠れ滝 → FALLS (徒歩)', 1.5, 2.1, 0.15, 1.8, '#3a2f2c', '#fff6e3');
    kit.circleCol(ts, 1.5, 0, 0.2);
  }
  steppingPath(lit, trail, H);

  // ── Onsen inn: ryokan, outdoor bath, steam ───────────────────────────────
  const steamAt: THREE.Vector3[] = [];
  {
    const s = onsen;
    const p: THREE.BufferGeometry[] = [];
    // two-storey ryokan along the road
    p.push(part(box(16, 0.5, 9), 'stone', M(-8, 0.25, -11)));
    p.push(part(box(15, 3.4, 8), '#f4ead8', M(-8, 2.2, -11)));
    p.push(part(box(15.1, 1.1, 8.1), 'woodDark', M(-8, 0.9, -11)));
    p.push(part(hipRoof(17, 10, 1.6), '#59606b', M(-8, 3.9, -11)));
    p.push(part(box(13, 2.6, 7), '#f4ead8', M(-8, 5.6, -11)));
    p.push(part(hipRoof(15, 9, 2.0), '#59606b', M(-8, 6.9, -11)));
    for (let k = 0; k < 6; k++) p.push(part(box(1.4, 1.0, 0.06), 'cream', M(-14 + k * 2.4, 5.8, -7.46)));
    p.push(part(box(2.2, 2.2, 0.1), 'woodDark', M(-8, 1.6, -6.95)));
    p.push(part(box(2.4, 0.9, 0.05), '#3d5a8a', M(-8, 2.3, -6.85))); // noren
    // outdoor bath (rotenburo) towards the lake
    p.push(part(box(10, 0.3, 7), '#9aa3ad', M(8, 0.1, -11)));
    p.push(part(box(8.6, 0.12, 5.6), '#8fd6d6', M(8, 0.28, -11)));
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      p.push(part(ico(0.55 + (k % 3) * 0.15, 0), k % 2 ? 'rock' : 'rockDark', M(8 + Math.cos(a) * 4.7, 0.35, -11 + Math.sin(a) * 3.2, k)));
    }
    // bamboo screen on the road side of the bath
    for (let k = 0; k < 14; k++) p.push(part(cyl(0.08, 0.08, 2.2, 5), '#9fb36a', M(2.6 + k * 0.8, 1.1, -6.6)));
    kit.add(tpl(p), s);
    glow.add(tpl([part(box(14.6, 1.0, 0.05), '#ffd98a', M(-8, 2.2, -6.94)), part(box(12.4, 0.8, 0.05), '#ffd98a', M(-8, 5.8, -7.48))]), s.m);
    kit.boxCol(s, -8, -11, 7.6, 4.1);
    kit.boxCol(s, 8.2, -6.6, 5.6, 0.15, 0, 'fence');
    const sl = stoneLanternTpl();
    const sg = stoneLanternGlow();
    for (const x of [-11.5, -4.5]) {
      kit.add(sl, s, x, 0, -5.4);
      kit.addGlow(sg, s, x, 0, -5.4);
      kit.circleCol(s, x, -5.4, 0.4);
    }
    kit.sign(s, '湯の花温泉 YUNOHANA ONSEN', -8, 4.4, -6.9, 7, '#fff6e3', '#6e4a36');
    kit.interact(s, -8, -5.6, { id: 'yunohana-counter', r: 1.9, action: 'shop', label: 'Onsen front desk', locationId: 'yunohana-onsen' });
    kit.interact(s, 8, -6.0, { id: 'onsen-bath', r: 2.6, action: 'rest', label: 'Soak in the hot spring', locationId: 'yunohana-onsen' });
    kit.npc(s, -6, -5.8, 0, 'work', 'Okami-san Chiyo', ['Welcome to Yunohana. The water comes up hot from under the mountain.', 'Our tofu comes from Kohan Store across the lake. Mr. Sato is always late with it!']);
    kit.npc(s, 12.6, -8.6, -Math.PI / 2, 'sit', 'Retired teacher Mr. Endo', ['Ahh. Riders always say their backs feel twenty years younger after a soak.', 'From the overlook you can see this steam rising. That’s how you know the bath is ready.']);
    kit.location(s, 'yunohana-onsen', 'Yunohana Onsen', 'landmark', 'A hot-spring inn on the shore with an outdoor bath steaming over the lake.', 26, '湯の花温泉');
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      const w = kit.w(s, 8 + Math.cos(a) * 3, -11 + Math.sin(a) * 2);
      steamAt.push(new THREE.Vector3(w.x, s.y + 0.4, w.z));
    }
  }
  const steamGeo = tplGeometry(tpl([part(blob(1, 0, 23, 0.2), '#f4f6f8')]));
  const steam = new THREE.InstancedMesh(steamGeo, lit.material, steamAt.length);
  steam.castShadow = false;
  steam.frustumCulled = false;
  steamAt.forEach((p, i) => steam.setMatrixAt(i, M(p.x, p.y + (i % 5), p.z, i, 0.6, 0.4, 0.6)));
  group.add(steam);
  const onsenC = steamAt[0].clone();

  // ── Shrine: torii standing in the lake ───────────────────────────────────
  {
    const s = shrine;
    const lat = Math.hypot(kit.w(s, 0, 0).x, kit.w(s, 0, 0).z);
    void lat;
    const t = kit.w(s, 0, -36);
    const ts = kit.freeSite(t.x, 0, t.z, s.yaw);
    kit.add(toriiTpl(7, 9.5), ts, 0, -0.4);
    for (const x of [-3.5, 3.5]) kit.add(tpl([part(cyl(0.9, 1.1, 2.4, 8), 'stone', M(0, -1.0, 0))]), ts, x);
    kit.locations.push({ id: 'lake-torii', name: 'Torii in the Lake', nameJa: '湖の鳥居', kind: 'shrine', x: t.x, y: 0, z: t.z, r: 34, blurb: 'A vermilion torii standing in the water in front of Mizube Shrine.' });
    // stone steps down to the water
    for (let k = 0; k < 4; k++) kit.add(tpl([part(box(5, 0.3, 1), 'stone')]), s, 0, -0.2 - k * 0.3, -15.6 - k);
  }

  // fishing jetty and anglers
  {
    const s = fishSite;
    const jet = pier(kit, kit.w(s, 0, -8).x, kit.w(s, 0, -8).z, s.yaw + Math.PI, 18, 2.6, s.y - 0.3, { floor: -3 });
    kit.npc(jet, -0.9, 16.6, Math.PI, 'sit', 'Angler Mrs. Takeda', ['Carp, trout, and once a very confused duck.', 'Bring me nothing but quiet, thank you.']);
    kit.npc(jet, 0.9, 12, Math.PI + 0.3, 'sit', 'Angler Yuto', ['My mum says if you go round the lake twice before breakfast you see the mist burn off.', 'There’s a charm at the end of the jetty. Don’t step on my line!']);
    kit.npc(s, 4, -4, 0.8, 'idle', 'Fishing guide Goro', ['Best spot on the lake, this. Shh.', 'The village pier’s good too, but the trout prefer my side.']);
    kit.location(s, 'fishing-spot', 'Fishing Jetty', 'landmark', 'A quiet jetty where the locals cast for trout at dawn.', 22, '釣り場');
    kit.bench(s, -4, -6, Math.PI, 'Anglers’ bench');
  }

  // ── Vegetation: sakura & maples by the road, cedar & pine up the slopes ──
  const padsAll: Pad[] = kit.pads;
  const onPad = (x: number, z: number, grow = 2) =>
    padsAll.some((p) => Math.hypot(x - p.x, z - p.z) < (p.r ?? Math.hypot(p.hw ?? 1, p.hd ?? 1)) + grow) || kit.terrainPads.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + grow);
  const ok = (v: THREE.Vector2) => !onPad(v.x, v.y) && segDist(v.x, v.y) > 3 && H(v.x, v.y) > 0.9 && Math.hypot(v.x - fallC.x, v.y - fallC.z) > 22;
  const onH = (v: THREE.Vector2) => ({ x: v.x, y: H(v.x, v.y), z: v.y });
  const solid = (list: THREE.Vector2[], r = 0.5) => {
    for (const v of list) {
      const nr = track.nearest(v.x, v.y, 2);
      if (nr && nr.dist < hw + 40) kit.treeCol(v.x, v.y, r);
    }
    return list;
  };
  const nearRoad = (d: number) => (_x: number, _z: number, nr: { dist: number } | null) => !!nr && nr.dist < d;
  const area = { size: size * 0.95 };
  addTrees(lit, 'sakura', solid(groves(track, Math.round(45 * qs), 5, area, 8, rnd, nearRoad(70), 10).filter(ok)).map(onH), rnd);
  addTrees(lit, 'sakura', solid(scatter(track, Math.round(120 * qs), area, 7.5, rnd, nearRoad(30)).filter(ok)).map(onH), rnd);
  addTrees(lit, 'maple', solid(groves(track, Math.round(35 * qs), 5, area, 9, rnd, nearRoad(110), 12).filter(ok)).map(onH), rnd);
  addTrees(lit, 'cedar', solid(groves(track, Math.round(110 * qs), 9, area, 14, rnd, (x, z) => H(x, z) > 14, 20).filter(ok)).map(onH), rnd, 1.1);
  addTrees(lit, 'pine', solid(scatter(track, Math.round(260 * qs), area, 14, rnd, (x, z) => H(x, z) > 10).filter(ok)).map(onH), rnd, 1.1);
  addTrees(lit, 'bush', scatter(track, Math.round(300 * qs), area, 6.5, rnd, nearRoad(40)).filter(ok).map(onH), rnd);
  const rocks = scatter(track, Math.round(140 * qs), area, 10, rnd, (x, z) => {
    const h = H(x, z);
    return h > -1 && h < 1.5;
  }).filter((v) => !onPad(v.x, v.y, 4) && segDist(v.x, v.y) > 2.5);
  for (const v of rocks) {
    const nr = track.nearest(v.x, v.y, 2);
    if (nr && nr.dist < hw + 40 && H(v.x, v.y) > -0.2) kit.colliders.push({ kind: 'circle', x: v.x, z: v.y, r: 0.9, tag: 'rock' });
  }
  addRocks(lit, rocks.map(onH), rnd, '#a9a49a', 1.0);

  // clouds (the misty peaks are the terrain rim itself, inside the mist range)
  const clouds = cloudLayer(10, rnd, cloudRing(q).radius * 0.8, cloudRing(q).height * 0.8);
  group.add(clouds.group);

  // ── Activities ───────────────────────────────────────────────────────────
  const activities: ActivityDef[] = [
    roadTrial(track, 'two-bridges', 'Two Bridges Run', 'Over the stone bridge, past the onsen and the shrine, and across the timber bridge.', F(5), F(214), 7, { reward: 750 }),
    roadTrial(track, 'kasumi-climb', 'Kasumi Hill Climb', 'Up the western spur from the marsh to the overlook and down into the village.', F(206), F(-100), 5, { reward: 600 }),
    slalom(kit, rest, 'lake-slalom', 'Lakeside Slalom', 'Weave through the cones in the rest area car park without touching one.', -9, -13, 11, 5, { par: 13, reward: 450 }),
    { kind: 'photo', id: 'torii-dawn', name: 'Torii at Dawn', desc: 'Photograph the torii standing in the lake from Mizube Shrine at sunrise.', x: kit.w(shrine, 0, -10).x, y: shrine.y, z: kit.w(shrine, 0, -10).z, r: 16, time: 'sunrise', reward: 600 },
    { kind: 'photo', id: 'sea-of-mist', name: 'Sea of Mist', desc: 'Take a photo of the lake from Kasumi Overlook.', x: kit.w(view, 0, -7).x, y: view.y, z: kit.w(view, 0, -7).z, r: 12, reward: 400 },
    { kind: 'photo', id: 'hidden-falls-photo', name: 'Hidden Falls', desc: 'Walk the gorge path and photograph the waterfall.', x: trail[trail.length - 1].x, y: H(trail[trail.length - 1].x, trail[trail.length - 1].z), z: trail[trail.length - 1].z, r: 16, reward: 500 },
    { kind: 'delivery', id: 'tofu-run', name: 'Tofu for the Inn', desc: 'Okami-san at Yunohana Onsen needs today’s tofu from Kohan Store — before it gets warm.', from: 'kohan-store-counter', to: 'yunohana-counter', limit: 220, reward: 600 },
    { kind: 'delivery', id: 'boatman-coffee', name: 'Boatman’s Coffee', desc: 'Take a hōjicha latte from Café Mizube to Mr. Mori at the boat dock, on foot.', from: 'cafe-mizube-counter', to: 'boat-rental-counter', limit: 90, reward: 300 },
  ];

  // ── Secrets ──────────────────────────────────────────────────────────────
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
    const a = kit.w(villagePier, 2.8, 36);
    secret('charm-pier', a.x, a.z, 'At the end of the village pier');
    const b = kit.w(shrine, 4.4, -13);
    secret('charm-shrine', b.x, b.z, 'Beside the shrine hall, looking out at the lake');
    // the flattest dry spot beside the gorge path (≤ 120 m from the road)
    const te = gorge(92, 1);
    let best = { x: te.x, z: te.z, sl: Infinity };
    for (let k = 0; k < 48; k++) {
      const x = te.x + Math.cos(k * 0.9) * (3 + (k % 6));
      const z = te.z + Math.sin(k * 0.9) * (3 + (k % 6));
      if (isWater(x, z) || Math.hypot(x - fallC.x, z - fallC.z) < 18) continue;
      const h = H(x, z);
      const sl = Math.max(Math.abs(H(x + 1, z) - h), Math.abs(H(x - 1, z) - h), Math.abs(H(x, z + 1) - h), Math.abs(H(x, z - 1) - h));
      if (sl < best.sl) best = { x, z, sl };
    }
    secret('charm-falls', best.x, best.z, 'Halfway up the gorge path to the falls');
    const jet = kit.pads.filter((p) => p.surface === 'wood' && p.id.startsWith('pier')).map((p) => p);
    void jet;
    const c = kit.w(fishSite, 0, -24);
    secret('charm-jetty', c.x, c.z, 'At the tip of the fishing jetty');
    const d = kit.w(rest, -14, -18.5);
    secret('charm-rest', d.x, d.z, 'Behind the rest-area toilets');
    const e = kit.w(view, -9, -9);
    secret('charm-overlook', e.x, e.z, 'In the grass beside the overlook');
  }

  kit.build();
  group.add(glow.build(), atlas.build());

  const rowMesh = new THREE.InstancedMesh(rowGeo, lit.material, boatSpots.length);
  {
    const c = new THREE.Color();
    boatSpots.forEach((b, i) => {
      rowMesh.setMatrixAt(i, M(b.x, 0, b.z, b.yaw));
      rowMesh.setColorAt(i, c.copy(col(b.c)));
    });
    rowMesh.castShadow = true;
    rowMesh.frustumCulled = false;
    group.add(rowMesh);
  }
  const villageC = track.frameAt(F(-80)).p.clone();
  const tmpM = new THREE.Matrix4();
  const steamPh = steamAt.map((_, i) => (i * 0.37) % 1);

  return {
    id: 'lake',
    group,
    tracks: [track],
    roads: [{ track: 0, name: 'Lake Kasumi Road' }],
    terrainHeight: H,
    pads: kit.pads,
    colliders: kit.colliders,
    offroad: OFFROAD,
    barrier: (_t, frac, side) => !!bar[side][Math.floor((((frac % 1) + 1) % 1) * n) % n],
    water: isWater,
    bounds: { x: 0, z: 0, r: size / 2 - 40 },
    spawn: { track: 0, frac: F(40) },
    locations: kit.locations,
    interactables: kit.interactables,
    activities,
    secrets,
    npcs: kit.npcs,
    traffic: [{ track: 0, count: Math.round(4 * Math.max(0.6, qs)), speed: 11 }],
    interiors: kit.interiors,
    nightGlow: [
      { mat: CLOUD_MAT, day: 0.35, night: 0.03 },
      { mat: GLOW_MAT, day: 0.8, night: 1.35 },
      { mat: glowMat, day: 0.85, night: 1.5 },
      { mat: atlas.glowMat, day: 1, night: 1.1 },
      { mat: atlas.litMat, day: 0.08, night: 0.55 },
    ],
    roadMats: [roadMat],
    fogScale: 0.9,
    update(_dt, t, focus) {
      lake.update(t);
      clouds.update(t, focus);
      if (Math.hypot(focus.x - onsenC.x, focus.z - onsenC.z) < 320) {
        steamAt.forEach((p, i) => {
          const k = (t * 0.18 + steamPh[i]) % 1;
          const s = 0.4 + k * 1.3;
          tmpM.copy(M(p.x + Math.sin(t * 0.4 + i) * 0.4 * k, p.y + k * 5, p.z + k * 0.8, i, s * (1 - k * 0.6), s * 0.7 * (1 - k * 0.6), s * (1 - k * 0.6)));
          steam.setMatrixAt(i, tmpM);
        });
        steam.instanceMatrix.needsUpdate = true;
      }
      if (Math.hypot(focus.x - villageC.x, focus.z - villageC.z) < 260) {
        boatSpots.forEach((b, i) => {
          tmpM.copy(M(b.x, Math.sin(t * 1.1 + b.ph) * 0.06, b.z, b.yaw + Math.sin(t * 0.4 + b.ph) * 0.04, 1, 1, 1, Math.sin(t * 0.9 + b.ph) * 0.025, Math.cos(t * 0.8 + b.ph) * 0.03));
          rowMesh.setMatrixAt(i, tmpM);
        });
        rowMesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
