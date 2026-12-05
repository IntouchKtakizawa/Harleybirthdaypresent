// Forest Retreat (森の隠れ家) — a narrow, twisty ~2.5 km loop through misty
// old-growth cedar and beech: a campground by the forest gate, a fuel stop at
// the forest edge, an old logging-railway trestle over the road, a log yard,
// a fire-lookout tower on the ridge, a mountain-hut café, a trail of mossy
// lanterns down to Kodama Falls (on foot only), the sacred giant cedar,
// rentable log cabins, a ranger station with its forest garage, a deer meadow
// and a woodcutter's hut.
import * as THREE from 'three';
import { Track, starLoop } from '../Track';
import { buildTerrain, fbm, groves, ridged, scatter } from '../terrain';
import { ranges, sweepPieces } from '../props';
import { col, GLOW_MAT, VC_MAT } from '../../style/lowpoly';
import { ChunkBatch, M, part, tpl, tplGeometry } from '../lowpoly/batch';
import { SignAtlas } from '../lowpoly/signs';
import { addRocks, addTrees, box, cloudLayer, CLOUD_MAT, cyl, hokoraTpl, ico, mountainRing, toriiTpl } from '../lowpoly/kit';
import { dressRoad, frameOn, qualityScale, seeded, cloudRing } from '../worlds/common';
import type { Quality } from '../../save';
import type { BuiltMap, ActivityDef, SecretDef } from './types';
import { MapKit, type Site } from './places';
import { roadTrial, slalom } from './util';
import * as A from './forest/art';

const S = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;

// The loop: a star-shaped ring with moderate harmonics (min radius ~40 m at
// the Kodama hairpin), climbing to the ridge (y≈43) and dipping to the deer
// meadow (y≈1).
const BASE_R = 360;
const HARM: [number, number, number][] = [
  [46, 3, 0.9],
  [28, 5, 2.1],
  [18, 8, 0.3],
  [9, 13, 1.7],
];
const roadHeight = (th: number) => 22 + 16 * Math.sin(th - 0.35) + 5 * Math.sin(3 * th + 0.8) + 1.5 * Math.sin(7 * th);
const roadRadius = (th: number) => HARM.reduce((r, [a, f, ph]) => r + a * Math.sin(f * th + ph), BASE_R);
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export function build(q: Quality): BuiltMap {
  const t0 = performance.now();
  const rnd = seeded(4242);
  const qs = qualityScale(q);
  const track = new Track(starLoop(220, BASE_R, HARM, roadHeight), 3.8, 1.1);
  const hw = track.halfWidth;
  const group = new THREE.Group();
  const { group: roadG, roadMat } = dressRoad(track, 'country', { color: '#a88a62', width: 1.9 }, '#6f5a44');
  group.add(roadG);

  const atlas = SignAtlas.forWorld('forest');
  const kit = new MapKit(group, atlas, [track]);
  const lit = kit.lit;
  const glow = kit.glow;
  const setJa = (id: string, ja: string) => {
    const l = kit.locations.find((x) => x.id === id);
    if (l) l.nameJa = ja;
  };
  /** Circles where no trees grow (pads, paths, clearings, secrets). */
  const keepOut: { x: number; z: number; r: number }[] = [];
  /** Lighter, flowery forest clearings (terrain colour + no trees). */
  const clearings: { x: number; z: number; r: number }[] = [];
  const signPost = tpl([part(box(0.16, 2.2, 0.16), 'woodDark', M(-1.1, 1.1, -0.05)), part(box(0.16, 2.2, 0.16), 'woodDark', M(1.1, 1.1, -0.05)), part(box(2.6, 0.9, 0.1), '#5a4632', M(0, 1.85, -0.1))]);
  const woodSign = (s: Site, text: string, lx: number, lz: number, ry = 0) => {
    kit.add(signPost, s, lx, 0, lz, ry);
    kit.circleCol(s, lx, lz, 0.6, 'small');
    const m = kit.L(s, lx, 1.85, lz, ry);
    atlas.quad(atlas.text(text, '#fff2d6', '#5a4632', { border: '#c9a27e' }), m, 2.4);
  };

  // ══ Places (declared before the terrain: their pads flatten it) ══════════

  // ── Kinomori Campground (rest area) + tent field ─────────────────────────
  const camp = kit.siteFor('restArea', 0, 0.08, 1);
  kit.restArea(camp, 'kinomori-camp', 'Kinomori Campground', {
    nameJa: '木の森キャンプ場',
    lines: ['We camp here every autumn and ride the loop at dawn.', 'Try the Ridge Lookout at sunrise — the mist fills the valley like milk.'],
  });
  kit.pad(camp, -15, 15, -36, -16, 'dirt', false, '#a88a62');
  {
    const tents: [number, number, number, string][] = [
      [-10, -24, 0.4, '#e2853e'],
      [-5, -31.5, -0.2, '#5b8fd9'],
      [6.5, -31, 0.25, '#7fbf6a'],
      [11, -23.5, -0.5, '#e05a4f'],
    ];
    for (const [x, z, ry, c] of tents) {
      kit.add(A.tentTpl(c), camp, x, 0, z, ry);
      kit.boxCol(camp, x, z, Math.abs(Math.cos(ry)) * 1.5 + Math.abs(Math.sin(ry)) * 1.2, Math.abs(Math.sin(ry)) * 1.5 + Math.abs(Math.cos(ry)) * 1.2, 0, 'small');
    }
    kit.add(A.fireRingTpl(), camp, 0, 0, -25);
    kit.circleCol(camp, 0, -25, 1.15, 'small');
    for (const [x, z, ry] of [
      [0, -22.2, 0],
      [-2.9, -25.6, Math.PI / 2],
      [2.9, -25.6, Math.PI / 2],
    ] as const) {
      kit.add(A.seatLogTpl(), camp, x, 0, z, ry);
      kit.boxCol(camp, x, z, Math.abs(Math.cos(ry)) * 1.1 + 0.3 * Math.abs(Math.sin(ry)), Math.abs(Math.sin(ry)) * 1.1 + 0.3 * Math.abs(Math.cos(ry)), 0, 'small', 0.55);
    }
    kit.npc(camp, -1.5, -21.3, Math.PI, 'sit', 'Aya', ['First night camping solo! When the mist clears the stars here are unreal.', 'Someone said the sacred cedar is over a thousand years old. Go see it — and take a walk around the back of it.']);
    kit.bench(camp, 7.5, -19, Math.PI, 'Camp bench');
    woodSign(camp, 'キャンプ場 · CAMPGROUND', 14, 2, 0);
  }
  const campGrove: THREE.Vector2[] = [];
  for (let k = 0; k < 22; k++) {
    const a = (k / 22) * Math.PI * 2;
    const lx = Math.cos(a) * (24 + (k % 3) * 3.5);
    const lz = -24 + Math.sin(a) * (17 + (k % 2) * 4);
    if (lz > -14) continue; // keep the car park and road side open
    const p = kit.w(camp, lx, lz);
    campGrove.push(new THREE.Vector2(p.x, p.z));
  }

  // ── Moriguchi Fuel at the forest edge ────────────────────────────────────
  const fuel = kit.siteFor('fuelStation', 0, 0.13, -1);
  kit.fuelStation(fuel, 'moriguchi-fuel', 'Moriguchi Fuel', {
    brand: 'MORIGUCHI',
    color: '#3f8f5a',
    clerk: 'Mr. Moriguchi',
    lines: ['Last pumps before the deep woods — fill her up!', 'Mist rolls in every morning. Lights on, and mind the deer past the ranger station.', 'Kaede up at the hut café always runs short of firewood. Ask at my counter if you’re heading that way.'],
  });
  setJa('moriguchi-fuel', '森口給油所');
  {
    const fe = kit.w(fuel, 0, -30);
    clearings.push({ x: fe.x, z: fe.z, r: 34 });
  }

  // ── Old logging trestle over the road ────────────────────────────────────
  const TF = 0.195;
  const tf = track.frameAt(TF);
  const tp0 = tf.p.clone();
  const tr = tf.r.clone();
  const tt = tf.t.clone();
  const deckY = tp0.y + 7.6;
  const TL = 46; // trestle half length (to the embankments)
  const trestleLat = (x: number, z: number) => (x - tp0.x) * tr.x + (z - tp0.z) * tr.z;
  const trestleAlong = (x: number, z: number) => (x - tp0.x) * tt.x + (z - tp0.z) * tt.z;
  const tw = (lat: number, along = 0) => ({ x: tp0.x + tr.x * lat + tt.x * along, z: tp0.z + tr.z * lat + tt.z * along });
  for (let l = -TL - 12; l <= TL + 12; l += 6) {
    if (Math.abs(l) < hw + 2) continue;
    const p = tw(l);
    keepOut.push({ x: p.x, z: p.z, r: 5.5 });
  }

  // ── Log yard (slalom pad) by the old railway ─────────────────────────────
  const yard = kit.site(0, 0.232, 1, 3.5 - 0.4);
  kit.pad(yard, -17, 17, -16, 3.5, 'gravel', true, '#b9ab8c');

  // ── Ridge Lookout + fire tower ───────────────────────────────────────────
  const view = kit.siteFor('viewpoint', 0, 0.325, -1);
  kit.viewpoint(view, 'ridge-lookout', 'Ridge Lookout', {
    nameJa: '尾根の展望台',
    deckDepth: 6,
    board: ['Ridge Lookout · 尾根の展望台', 'At dawn the mist settles in the valley below and the cedar tops float like islands.', 'The fire lookout tower has watched this forest since 1962.'],
  });
  kit.pad(view, -22, -9.5, -15, -1, 'dirt', false, '#a88a62');
  const towerL = { x: -15.5, z: -8 };
  for (const [lz, r] of [
    [-13, 7],
    [-20, 9],
    [-30, 12],
    [-43, 15],
  ]) {
    const p = kit.w(view, 0, lz);
    keepOut.push({ x: p.x, z: p.z, r });
  }
  const thL = (() => {
    const p = kit.w(view, 0, -60);
    return Math.atan2(p.z, p.x);
  })();

  // ── Forest spring ────────────────────────────────────────────────────────
  const spring = kit.site(0, 0.405, 1, 2.6);
  kit.pad(spring, -5, 5, -6, 3, 'gravel', true, '#c2b493');

  // ── Kodama Hut Café ──────────────────────────────────────────────────────
  const cafe = kit.siteFor('cafe', 0, 0.435, 1);
  kit.cafe(cafe, 'cafe-kodama', 'Kodama Hut Café', {
    nameJa: '山小屋カフェ こだま',
    wall: '#c9a27e',
    accent: 'leafGreen',
    barista: 'Kaede',
    lines: ['Irasshai! Hot cocoa or hand-drip? Both taste better after the climb.', 'Kodama are the echo spirits of the trees. Shout at the falls and see who answers.', 'Take the lantern trail to the falls and cross the little footbridge — the far bank is the secret best spot.'],
    regular: 'Old Gorō',
    regularLines: ['I hauled cedar on that old railway when I was a boy.', 'The trestle still stands. Something shiny got dropped beneath it years ago — I never went back for it.'],
  });

  // ── Kodama Falls trail (lay-by on the road; falls ~60 m into the woods) ──
  const falls = kit.site(0, 0.455, -1, 3 - 0.4);
  kit.pad(falls, -6, 6, -5, 3, 'gravel', true, '#b9ab8c');
  const PX = -17;
  const PZ = -55;
  const POOL_R = 9;
  const waterY = falls.y - 3.5;
  const fc = Math.cos(falls.yaw);
  const fs = Math.sin(falls.yaw);
  const fLocal = (x: number, z: number) => {
    const dx = x - falls.x;
    const dz = z - falls.z;
    return { lx: dx * fc - dz * fs, lz: dx * fs + dz * fc };
  };
  const streamY = (lx: number) => waterY - 0.05 - Math.max(0, lx - (PX + 8)) * 0.05;
  const inWater = (x: number, z: number) => {
    const { lx, lz } = fLocal(x, z);
    if (Math.hypot(lx - PX, lz - PZ) < POOL_R - 0.3) return true;
    return lx > PX + 6 && lx < 21 && Math.abs(lz - PZ) < 1.9;
  };
  {
    const c = kit.w(falls, PX + 6, -55);
    keepOut.push({ x: c.x, z: c.z, r: 20 });
    for (let lz = -4; lz >= -64; lz -= 4) {
      const p = kit.w(falls, 0, lz);
      keepOut.push({ x: p.x, z: p.z, r: 3.6 });
    }
    for (let lx = PX; lx <= 24; lx += 4) {
      const p = kit.w(falls, lx, PZ);
      keepOut.push({ x: p.x, z: p.z, r: 4 });
    }
    // footbridge over the stream: a walkable wooden pad
    const b = kit.w(falls, 0, PZ);
    kit.pads.push({ id: 'kodama-footbridge', x: b.x, z: b.z, y: waterY + 1.0, hw: 1.1, hd: 6.2, yaw: falls.yaw, drivable: false, surface: 'wood' });
  }

  // ── Sacred giant cedar ───────────────────────────────────────────────────
  const cedar = kit.site(0, 0.59, 1, 3 - 0.4);
  kit.pad(cedar, -6, 6, -4, 3, 'gravel', true, '#cbbd9f');
  kit.pad(cedar, -10, 10, -28, -4, 'gravel', false, '#d8ccb0');

  // ── Komorebi Cabin (rentable) + neighbours ───────────────────────────────
  const cabin = kit.siteFor('cabin', 0, 0.665, -1);
  kit.cabin(cabin, 'komorebi-cabin', 'Komorebi Cabin', {
    owner: 'Mrs. Hayashi',
    lines: ['Komorebi Cabin is free tonight — come in and rest a while, the kettle’s on.', 'Komorebi means sunlight through leaves. Best seen from the porch at noon.', 'My husband buried a lucky charm behind the cabin when we built it. Never did tell me where.'],
  });
  setJa('komorebi-cabin', 'こもれび小屋');
  const cabinsDeco: { frac: number; lat: number; w: number; d: number; roof: string; seed: number }[] = [
    { frac: 0.652, lat: hw + 21, w: 6.5, d: 5, roof: '#4f6f4a', seed: 1 },
    { frac: 0.68, lat: hw + 23, w: 7, d: 5.5, roof: '#6f5446', seed: 2 },
    { frac: 0.674, lat: -(hw + 30), w: 5.8, d: 4.6, roof: '#5d6b7a', seed: 3 },
  ];
  for (const c of cabinsDeco) {
    const p = frameOn(track, c.frac, c.lat);
    kit.terrainPads.push({ x: p.x, z: p.z, r: 7.5, y: p.y, blend: 12 });
  }

  // ── Mountain-god shrine (small) ──────────────────────────────────────────
  const yama = kit.site(0, 0.745, -1, 2.6);
  kit.pad(yama, -3.5, 3.5, -7, 3, 'gravel', true, '#c2b493');

  // ── Ranger station + Forest Garage ───────────────────────────────────────
  const ranger = kit.siteFor('store', 0, 0.815, 1);
  kit.pad(ranger, -10, 10, -13, 3, 'gravel', true, '#b9ab8c');
  const garage = kit.siteFor('workshop', 0, 0.84, 1);
  kit.workshop(garage, 'forest-garage', 'Forest Garage Kigi', {
    mechanic: 'Tamaki',
    lines: ['Gravel, roots, wet leaves — this road eats tyres. Let me look her over.', 'Brakes first, then suspension. That hairpin below the falls is no joke.'],
  });
  setJa('forest-garage', '森のガレージ 木々');

  // ── Deer meadow ──────────────────────────────────────────────────────────
  const meadowSite = kit.site(0, 0.862, -1, 2.6);
  const meadowC = kit.w(meadowSite, 0, -48);
  const meadowY = meadowSite.y - 0.3;
  clearings.push({ x: meadowC.x, z: meadowC.z, r: 34 });

  // ── Woodcutter's hut ─────────────────────────────────────────────────────
  const hutP = frameOn(track, 0.925, hw + 16);
  kit.terrainPads.push({ x: hutP.x, z: hutP.z, r: 9, y: hutP.y, blend: 12 });

  // dappled roadside clearings
  for (const [f, lat] of [
    [0.27, -(hw + 26)],
    [0.53, hw + 24],
    [0.71, -(hw + 22)],
    [0.955, -(hw + 25)],
  ] as const) {
    const p = frameOn(track, f, lat);
    clearings.push({ x: p.x, z: p.z, r: 15 });
  }

  // ── Secrets: chosen before trees so nothing grows on them ─────────────────
  const secretSpots: { id: string; x: number; z: number; hint: string }[] = [];
  {
    const s1 = tw(20, 3.6);
    secretSpots.push({ id: 'charm-trestle', x: s1.x, z: s1.z, hint: 'Beneath the old logging trestle' });
    const s2 = kit.w(falls, 5, -60);
    secretSpots.push({ id: 'charm-falls', x: s2.x, z: s2.z, hint: 'Across the footbridge at Kodama Falls' });
    const s3 = kit.w(cedar, 3.5, -24.5);
    secretSpots.push({ id: 'charm-cedar', x: s3.x, z: s3.z, hint: 'Behind the sacred cedar' });
    const s4 = kit.w(view, -19.8, -12.8);
    secretSpots.push({ id: 'charm-tower', x: s4.x, z: s4.z, hint: 'At the foot of the fire lookout tower' });
    const s5 = kit.w(meadowSite, 5, -52);
    secretSpots.push({ id: 'charm-meadow', x: s5.x, z: s5.z, hint: 'Among the flowers in the deer meadow' });
    const s6 = kit.w(cabin, 3, -14.5);
    secretSpots.push({ id: 'charm-cabin', x: s6.x, z: s6.z, hint: 'Behind Komorebi Cabin' });
    for (const s of secretSpots) keepOut.push({ x: s.x, z: s.z, r: 2.6 });
  }

  // ══ Terrain ═══════════════════════════════════════════════════════════════
  const size = 1300;
  const fallsShape = (x: number, z: number, h: number) => {
    const { lx, lz } = fLocal(x, z);
    const wz = (1 - S(Math.abs(lx + 12), 42, 60)) * (1 - S(-lz, 88, 110)) * S(-lz, 10, 22);
    if (wz <= 0) return h;
    const t = clamp((-lz - 8) / 40, 0, 1);
    let g = lerp(falls.y - 0.4, waterY + 0.9, t);
    g += 17 * S(-lz, 66, 73) * (1 - S(Math.abs(lx - PX), 20, 38));
    const dp = Math.hypot(lx - PX, lz - PZ);
    g = Math.min(g, lerp(waterY - 1.6, g, S(dp, 6, 11.5)));
    if (lx > PX && lx < 24) {
      const ds = Math.abs(lz - PZ);
      const taper = 1 - S(lx, 18, 24);
      g = Math.min(g, lerp(streamY(lx) - 0.7, g, Math.max(S(ds, 2.2, 6), 1 - taper)));
    }
    return lerp(h, g, wz);
  };
  const trestleShape = (x: number, z: number, h: number) => {
    const lat = trestleLat(x, z);
    const al = trestleAlong(x, z);
    if (Math.abs(al) > 30 || Math.abs(lat) > TL + 30) return h;
    for (const s of [-1, 1]) {
      const dm = Math.hypot(lat - s * (TL + 4), al);
      if (dm < 20) h = lerp(deckY - 0.6, h, S(dm, 8, 18));
    }
    if (Math.abs(lat) < TL - 2) h = lerp(Math.min(h, deckY - 2.6), h, S(Math.abs(al), 5, 9));
    return h;
  };
  const terrain = buildTerrain(track, {
    size,
    segments: q === 'low' ? 136 : 180,
    flatInner: hw + 2.0,
    blend: 18, // flatInner + blend ≤ 24 m keeps the terrain pass to a 5×5-cell road search
    roadDrop: 0.35,
    pads: kit.terrainPads,
    facet: 0.06,
    natural: (x, z) => {
      const r = Math.hypot(x, z);
      const th = Math.atan2(z, x);
      const d = r - roadRadius(th);
      let h = roadHeight(th) - 1.2;
      h += d < 0 ? -11 * S(-d, 25, 170) : 15 * S(d, 30, 170);
      // past the ridge lookout the land falls away into a misty valley
      h -= 30 * (1 - S(Math.abs(angDiff(th, thL)), 0.08, 0.26)) * S(d, 18, 110);
      const calm = 0.35 + 0.65 * S(Math.abs(d), 8, 60);
      h += ((fbm(x / 120, z / 120, 4, 5) - 0.5) * 20 + ridged(x / 230, z / 230, 3, 9) * 9 - 3) * calm;
      h += S(r, 545, 645) * 95;
      const md = Math.hypot(x - meadowC.x, z - meadowC.z);
      if (md < 62) h = lerp(meadowY + (fbm(x / 30, z / 30, 2, 3) - 0.5) * 2.2, h, S(md, 30, 62));
      h = fallsShape(x, z, h);
      h = trestleShape(x, z, h);
      return h;
    },
    color: (() => {
      const floor = col('#557d4a');
      const moss = col('#6a9452');
      const dark = col('#44693f');
      const clear = col('#9cc77a');
      const dirt = col('#a88a62');
      const rockMoss = col('#7d8f6e');
      const rock = col('#9a978c');
      const rim = col('#7f9c88');
      const path = col('#b59c78');
      const wet = col('#5d7f6a');
      return (x: number, z: number, h: number, slope: number, near: { dist: number } | null, out: THREE.Color) => {
        const n = fbm(x / 55, z / 55, 2, 11);
        out.copy(floor).lerp(moss, S(n, 0.35, 0.65));
        if (fbm(x / 21, z / 21, 2, 13) > 0.6) out.lerp(dark, 0.5);
        for (const c of clearings) {
          const d = Math.hypot(x - c.x, z - c.z);
          if (d < c.r) out.lerp(clear, 1 - S(d, c.r * 0.55, c.r));
        }
        if (slope > 0.35) out.lerp(rockMoss, Math.min(1, (slope - 0.35) * 3));
        if (slope > 0.62) out.lerp(rock, Math.min(1, (slope - 0.62) * 2.5));
        const r = Math.hypot(x, z);
        if (r > 540) out.lerp(rim, S(r, 540, 640) * 0.8);
        const { lx, lz } = fLocal(x, z);
        if (Math.abs(lx) < 1.7 && lz < -3 && lz > -50) out.lerp(path, 0.85);
        if (Math.hypot(lx - PX, lz - PZ) < 14 && h < waterY + 1.2) out.lerp(wet, 0.6);
        if (near && near.dist < hw + 3.4) out.lerp(dirt, 0.75);
      };
    })(),
  });
  group.add(terrain.mesh);
  const H = terrain.heightAt;

  // ══ Batches + sky ════════════════════════════════════════════════════════
  const far = new ChunkBatch(2400, undefined, { castShadow: false, receiveShadow: false, name: 'mountains' });
  mountainRing(far, rnd, 720, 980, 36, 70, 190, ['#5f8574', '#7f9e92', '#a3b9b6'], undefined, -6);
  const clouds = cloudLayer(10, rnd, cloudRing(q).radius * 0.8, cloudRing(q).height * 0.75);
  group.add(clouds.group);
  const at = (frac: number, lateral: number, opts: { ground?: boolean; yOff?: number; along?: boolean; yaw?: number } = {}) => {
    const p = frameOn(track, frac, lateral);
    const y = ((opts.ground ?? Math.abs(lateral) > hw + 4) ? H(p.x, p.z) : p.y) + (opts.yOff ?? 0);
    return { m: M(p.x, y, p.z, (opts.along ? p.head : p.face) + (opts.yaw ?? 0)), p, y };
  };

  // ══ Place dressing ════════════════════════════════════════════════════════

  // ── Trestle ──────────────────────────────────────────────────────────────
  {
    const ta = Math.atan2(-tr.z, tr.x); // local X → across the road
    const TM = M(tp0.x, deckY, tp0.z, ta);
    const deck: THREE.BufferGeometry[] = [];
    A.trestleDeckParts(-TL - 9, TL + 9, deck);
    // heavy girders over the road span
    for (const s of [-1, 1]) deck.push(part(box(2 * (hw + 3.4), 1.1, 0.42), '#5d4232', M(0, -1.15, s * 0.95)));
    // buffer stops at both ends
    for (const s of [-1, 1]) {
      deck.push(part(box(0.5, 1.0, 2.6), '#e2553e', M(s * (TL + 9), 0.6, 0)));
      deck.push(part(box(0.7, 0.2, 2.8), 'woodDark', M(s * (TL + 8.6), 0.15, 0)));
    }
    // a rusty log bogie left on the embankment
    deck.push(part(box(3.2, 0.3, 1.8), '#7a5f52', M(TL + 4, 0.55, 0)));
    for (const x of [-1.1, 1.1]) for (const z of [-0.72, 0.72]) deck.push(part(cyl(0.32, 0.32, 0.12, 8), '#4a4440', M(TL + 4 + x, 0.42, z, 0, 1, 1, 1, Math.PI / 2)));
    for (const z of [-0.45, 0, 0.45]) deck.push(part(cyl(0.3, 0.32, 4.6, 7), '#8a6249', M(TL + 4, 1.0, z, 0, 1, 1, 1, 0, Math.PI / 2)));
    lit.add(tpl(deck), TM);
    // bents: skip any over the road; feet on the terrain
    for (let L = -TL + 2; L <= TL - 2 + 1e-6; L += 5.2) {
      const w = tw(L);
      const n = track.nearest(w.x, w.z, 2);
      if (n && n.dist < hw + 2.4) continue;
      const g = H(w.x, w.z);
      const h = deckY - g;
      if (h < 1.2) continue;
      lit.add(A.trestleBentTpl(h), M(w.x, deckY, w.z, ta + 0));
      const botZ = 1.25 + h * 0.09;
      for (const zz of [-botZ, -botZ * 0.45, botZ * 0.45, botZ]) {
        const lp = tw(L, -zz);
        kit.colliders.push({ kind: 'circle', x: lp.x, z: lp.z, r: 0.42, tag: 'wall' });
      }
    }
    // signboard on the girders, readable from both directions
    const rect = atlas.text('森林鉄道 · 1931', '#fff2d6', '#4a3628', { border: '#c9a27e' });
    for (const s of [-1, 1]) atlas.quad(rect, TM.clone().multiply(M(0, -1.15, s * 1.2, s > 0 ? 0 : Math.PI)), 4.2);
    kit.location(kit.freeSite(tp0.x, tp0.y, tp0.z, 0), 'logging-trestle', 'Old Logging Trestle', 'bridge', 'A timber trestle of the old forest railway, still standing over the road.', 30, '森林鉄道の橋');
  }

  // ── Log yard ─────────────────────────────────────────────────────────────
  {
    const stack: THREE.BufferGeometry[] = [];
    const rows = [4, 3, 2];
    rows.forEach((nr, r) => {
      for (let k = 0; k < nr; k++) {
        const z = (k - (nr - 1) / 2) * 0.74;
        stack.push(part(cyl(0.36, 0.38, 6, 7), k % 2 ? '#9a6a48' : '#8a6249', M(0, 0.38 + r * 0.64, z, 0, 1, 1, 1, 0, Math.PI / 2)));
        for (const x of [-3.01, 3.01]) stack.push(part(cyl(0.3, 0.3, 0.02, 7), '#d7b48a', M(x, 0.38 + r * 0.64, z, 0, 1, 1, 1, 0, Math.PI / 2)));
      }
    });
    const st = tpl(stack);
    for (const x of [-10, 0, 10]) {
      kit.add(st, yard, x, 0, -13.6);
      kit.boxCol(yard, x, -13.6, 3.1, 1.55, 0, 'wall');
    }
    woodSign(yard, '貯木場 · LOG YARD', 15.5, 1.8, 0);
  }

  // ── Lookout tower ────────────────────────────────────────────────────────
  {
    const tw2 = A.fireTowerTpls(15);
    kit.add(tw2.body, view, towerL.x, 0, towerL.z, 0.2);
    kit.addGlow(tw2.glow, view, towerL.x, 0, towerL.z, 0.2);
    kit.boxCol(view, towerL.x, towerL.z, 2.95, 2.95, 0.2, 'building');
    kit.interact(view, towerL.x, towerL.z + 4.2, { id: 'fire-tower-board', r: 2.2, action: 'read', label: 'Fire tower plaque', lines: ['Kinomori Fire Lookout · 1962', 'Staffed every dry season. From the cab you can see smoke forty kilometres away.', 'Closed to visitors — the stairs are older than the ranger.'] });
    kit.npc(view, 1.5, -6.6, Math.PI, 'idle', 'Mina', ['I’ve waited three mornings for a clear sunrise.', 'From up here you can watch the whole forest breathe. Come back at dawn with a camera.']);
  }
  // ridge rails (outside of the bend only, open at the lookout)
  const ridgeRail = (f: number) => f > 0.284 && f < 0.372 && !(f > 0.309 && f < 0.341);
  {
    const l = hw + 1.1;
    const prof = [new THREE.Vector2(-l, 0.42), new THREE.Vector2(-l, 0.84), new THREE.Vector2(-l - 0.2, 0.92)];
    for (const [a, z] of ranges(0, 1, (f) => !ridgeRail(f))) sweepPieces(lit, track, prof, a, z, '#8a6249', false, 120, 3);
    const post = tpl([part(cyl(0.12, 0.14, 1.0, 6), '#6e4a36', M(0, 0.5, 0))]);
    for (const pl of track.placements(3.5, -(l + 0.12))) {
      if (!ridgeRail(pl.i / track.count)) continue;
      lit.add(post, M(pl.p.x, pl.p.y, pl.p.z, pl.heading));
    }
  }

  // ── Forest spring ────────────────────────────────────────────────────────
  {
    kit.add(A.springTpl(), spring, 0, 0, -4.4);
    kit.boxCol(spring, 0, -4.8, 1.3, 1.3, 0, 'small');
    kit.interact(spring, 0, -3, { id: 'forest-spring-ladle', r: 1.8, action: 'read', label: 'Spring water', lines: ['森の湧き水 · Forest spring water.', 'Ice-cold and sweet. Riders say a sip keeps you sharp on the hairpin.'] });
    kit.bench(spring, 3.4, -2.2, -Math.PI / 2, 'Spring bench');
    kit.location(spring, 'forest-spring', 'Forest Spring', 'landmark', 'Cold spring water from deep under the cedars.', 16, '森の湧き水');
  }

  // ── Kodama Falls ─────────────────────────────────────────────────────────
  const fallTop = (() => {
    const p = kit.w(falls, PX, -74);
    return Math.max(waterY + 9, H(p.x, p.z) - 0.4);
  })();
  const fallBase = kit.w(falls, PX, -63.4);
  {
    const yOff = (y: number) => y - falls.y;
    // pool + foam
    kit.add(tpl([part(cyl(POOL_R, POOL_R, 0.12, 16), '#5fb0bf', M(0, 0, 0))]), falls, PX, yOff(waterY), PZ);
    const foam: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 7; k++) foam.push(part(ico(0.8 + (k % 3) * 0.25, 0), '#f2fbfc', M((k - 3) * 0.6, 0.15, (k % 2) * 0.6, k, 1, 0.35, 1)));
    kit.add(tpl(foam), falls, PX, yOff(waterY), -62.2);
    // stream: flat steps that follow the ground downhill
    for (let lx = PX + 7; lx < 21; lx += 2.5) {
      let y = streamY(lx + 1.25);
      for (const dz of [-1.8, 0, 1.8]) {
        const p = kit.w(falls, lx + 1.25, PZ + dz);
        y = Math.max(y, H(p.x, p.z) + 0.08);
      }
      kit.add(tpl([part(box(2.75, 0.1, 3.7), '#6fbcc8', M(0, 0, 0))]), falls, lx + 1.25, yOff(y), PZ);
    }
    // the fall itself
    const fh = fallTop - waterY;
    kit.add(tpl([part(jitter3(box(4.4, fh, 0.6)), '#cde9ee', M(0, fh / 2, 0)), part(box(2.4, fh, 0.2), '#f4fcfd', M(0.4, fh / 2, 0.38)), part(box(1.2, fh, 0.2), '#e6f6f8', M(-1.3, fh / 2, 0.36))]), falls, PX, yOff(waterY), -63.6);
    // cliff rocks around the fall
    const cliffRocks: { x: number; y: number; z: number }[] = [];
    for (let k = 0; k < 14; k++) {
      const lx = PX + (k % 2 ? 1 : -1) * (3.2 + (k * 1.7) % 11);
      const lz = -64.5 - (k % 4) * 2;
      const p = kit.w(falls, lx, lz);
      cliffRocks.push({ x: p.x, y: H(p.x, p.z) - 0.6, z: p.z });
      kit.colliders.push({ kind: 'circle', x: p.x, z: p.z, r: 1.3, tag: 'rock' });
    }
    addRocks(lit, cliffRocks, rnd, '#8f8a82', 2.2);
    const lip = kit.w(falls, PX, -64.2);
    addRocks(lit, [{ x: lip.x, y: fallTop - 0.6, z: lip.z }], rnd, '#7d786f', 1.4);
    // rim stones (gap where the stream leaves the pool)
    const rim: { x: number; y: number; z: number }[] = [];
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      if (Math.abs(angDiff(a, 0)) < 0.35) continue;
      if (Math.sin(a) < -0.7) continue; // behind: the fall
      const p = kit.w(falls, PX + Math.cos(a) * (POOL_R + 0.6), PZ + Math.sin(a) * (POOL_R + 0.6));
      rim.push({ x: p.x, y: waterY + 0.1, z: p.z });
    }
    addRocks(lit, rim, rnd, '#8c9a80', 0.6);
    // footbridge (deck = pad height)
    const fb: THREE.BufferGeometry[] = [];
    fb.push(part(box(2.2, 0.16, 12.4), 'woodLight', M(0, -0.08, 0)));
    for (let z = -5.8; z <= 5.81; z += 0.7) fb.push(part(box(2.3, 0.05, 0.08), 'wood', M(0, 0.02, z)));
    for (const s of [-1, 1]) {
      fb.push(part(box(0.1, 0.1, 12.4), 'woodDark', M(s * 1.05, 0.95, 0)));
      for (let z = -6; z <= 6.01; z += 2) fb.push(part(box(0.12, 1.0, 0.12), 'woodDark', M(s * 1.05, 0.5, z)));
      fb.push(part(box(0.25, 1.3, 0.25), 'woodDark', M(s * 1.05, -0.65, -2.6)));
      fb.push(part(box(0.25, 1.3, 0.25), 'woodDark', M(s * 1.05, -0.65, 2.6)));
    }
    kit.add(tpl(fb), falls, 0, yOff(waterY + 1.0), PZ);
    for (const s of [-1, 1]) {
      const p = kit.w(falls, s * 1.15, PZ);
      kit.colliders.push({ kind: 'box', x: p.x, z: p.z, hw: 0.08, hd: 6.2, yaw: falls.yaw, tag: 'fence' });
    }
    // mossy lantern trail
    const lan = A.mossLanternTpl();
    const lanG = A.lanternGlowTpl();
    for (let k = 0; k < 8; k++) {
      for (const s of [-1, 1]) {
        const p = kit.w(falls, s * 2.0, -8.5 - k * 5.1);
        const y = H(p.x, p.z);
        const m = M(p.x, y - 0.05, p.z, falls.yaw + k);
        lit.add(lan, m);
        glow.add(lanG, m);
        kit.colliders.push({ kind: 'circle', x: p.x, z: p.z, r: 0.45, tag: 'small' });
      }
    }
    woodSign(falls, 'こだまの滝 · KODAMA FALLS', -4, -3.6, 0.3);
    kit.npc(falls, 3.6, -2.6, -0.4, 'idle', 'Daichi', ['The trail to Kodama Falls starts here — just follow the mossy lanterns.', 'Bikes stay at the lay-by, I’m afraid. The footbridge is barely wide enough for my backpack.']);
    const pool = kit.w(falls, PX, PZ);
    kit.location(kit.freeSite(pool.x, waterY, pool.z, 0), 'kodama-falls', 'Kodama Falls', 'secret', 'A hidden waterfall at the end of the lantern trail. Only reachable on foot.', 22, 'こだまの滝', true);
  }

  // ── Sacred cedar ─────────────────────────────────────────────────────────
  {
    kit.add(A.giantCedarTpl(), cedar, 0, 0, -17, 0.4);
    kit.add(A.tamagakiTpl(4.4), cedar, 0, 0, -17);
    kit.circleCol(cedar, 0, -17, 4.6, 'fence');
    kit.add(toriiTpl(3.2, 3.9, '#bdb6a8', '#8f8a82'), cedar, 0, 0, -9.2);
    kit.circleCol(cedar, -1.6, -9.2, 0.42, 'small');
    kit.circleCol(cedar, 1.6, -9.2, 0.42, 'small');
    kit.add(A.offeringTpl(), cedar, 0, 0, -12.1);
    kit.boxCol(cedar, 0, -12.1, 0.8, 0.5, 0, 'small');
    kit.interact(cedar, 0, -10.9, { id: 'goshinboku-bell', r: 1.8, action: 'pray', label: 'Sacred cedar bell', locationId: 'goshinboku' });
    const lan = A.mossLanternTpl();
    const lanG = A.lanternGlowTpl();
    for (const [x, z] of [
      [-3.2, -6.5],
      [3.2, -6.5],
      [-5.8, -22],
      [5.8, -22],
    ]) {
      kit.add(lan, cedar, x, 0, z);
      kit.addGlow(lanG, cedar, x, 0, z);
      kit.circleCol(cedar, x, z, 0.45, 'small');
    }
    kit.interact(cedar, 6, -6.5, { id: 'goshinboku-plaque', r: 2, action: 'read', label: 'Sacred cedar plaque', lines: ['御神木 · The Sacred Cedar.', 'Over a thousand years old and taller than the fire tower, this sugi is the spirit of the Kinomori forest.', 'The shimenawa rope marks where the sacred begins.'] });
    kit.add(tpl([part(box(0.14, 1.3, 0.14), 'woodDark', M(0, 0.65, 0)), part(box(1.3, 0.9, 0.1), 'woodLight', M(0, 1.5, 0))]), cedar, 6, 0, -7.4);
    kit.circleCol(cedar, 6, -7.4, 0.4, 'small');
    kit.npc(cedar, -5.2, -11, Math.PI / 2, 'work', 'Keeper Fumiko', ['This cedar has watched over the forest for a thousand years.', 'The rope is a shimenawa — it marks where the sacred begins. Ring the bell, bow twice, and ride gently.']);
    kit.location(cedar, 'goshinboku', 'Sacred Cedar', 'shrine', 'A thousand-year-old giant cedar bound with a shimenawa rope.', 26, '御神木');
  }

  // ── Komorebi cabins ──────────────────────────────────────────────────────
  {
    kit.interact(cabin, 0, -8.4, { id: 'komorebi-rent', r: 1.8, action: 'rest', label: 'Rent the cabin (rest)', locationId: 'komorebi-cabin' });
    woodSign(cabin, 'こもれび · KOMOREBI CABINS', -6.2, 1.2, 0.2);
    for (const c of cabinsDeco) {
      const p = frameOn(track, c.frac, c.lat);
      const s = kit.freeSite(p.x, p.y, p.z, p.face);
      const t = A.logCabinTpls(c.w, c.d, 3, c.roof, c.seed);
      kit.add(t.body, s);
      kit.addGlow(t.glow, s);
      kit.boxCol(s, 0, 0.7, c.w / 2 + 0.35, c.d / 2 + 1.6);
    }
  }

  // ── Mountain-god shrine ──────────────────────────────────────────────────
  {
    kit.add(toriiTpl(2.4, 3.1), yama, 0, 0, -2.4);
    kit.circleCol(yama, -1.2, -2.4, 0.35, 'small');
    kit.circleCol(yama, 1.2, -2.4, 0.35, 'small');
    kit.add(hokoraTpl(), yama, 0, 0, -5.4, 0, 1.25);
    kit.boxCol(yama, 0, -5.4, 0.95, 0.8, 0, 'small');
    kit.interact(yama, 0, -4.1, { id: 'yama-no-kami-bell', r: 1.6, action: 'pray', label: 'Mountain god shrine', locationId: 'yama-no-kami' });
    kit.location(yama, 'yama-no-kami', 'Mountain God Shrine', 'shrine', 'A tiny roadside shrine to the god of the mountain.', 14, '山の神の祠');
  }

  // ── Ranger station ───────────────────────────────────────────────────────
  {
    kit.shell(ranger, { cx: 0, cz: -8, w: 9, d: 6, h: 3.3, wall: '#a8724f', trim: '#3f5a3a', roof: '#4f6f4a' });
    kit.sign(ranger, 'RANGER STATION · 森林管理所', 0, 3.85, -4.85, 6, '#ffffff', '#3f5a3a');
    kit.counter(ranger, 2.2, -9.2, 2.4, 'wood');
    kit.add(tpl([part(box(2.6, 1.6, 0.08), '#e9e2cf', M(0, 1.7, 0)), part(box(2.4, 1.4, 0.04), '#7fae76', M(0, 1.7, 0.05)), part(box(0.6, 0.5, 0.05), '#5fb0bf', M(-0.4, 1.9, 0.08))]), ranger, -2.2, 0, -10.82);
    kit.interact(ranger, -2.2, -9.9, { id: 'ranger-map', r: 1.8, action: 'read', label: 'Trail map', lines: ['Kinomori Forest trail map.', 'Kodama Falls: lantern trail from the lay-by below the hut café. Footbridge — walkers only.', 'Deer meadow: down the valley road past the Forest Garage. Please don’t feed the deer.'] });
    kit.npc(ranger, 2.2, -10.1, 0, 'work', 'Ranger Sato', ['Welcome to Kinomori Forest. Stay on the trails and leave only tyre tracks.', 'The fire tower up on the ridge watches the whole valley. Climbers leave little things at its feet for luck.', 'Deer graze the meadow just down the road. Ride slow — they don’t look both ways.']);
    // flagpole + notice board
    kit.add(tpl([part(cyl(0.07, 0.09, 8, 6), '#c9c3b8', M(0, 4, 0)), part(box(1.4, 0.9, 0.03), '#3f8f5a', M(0.72, 7.4, 0)), part(cyl(0.35, 0.4, 0.3, 6), 'stone', M(0, 0.15, 0))]), ranger, -7.6, 0, -2.2);
    kit.circleCol(ranger, -7.6, -2.2, 0.4, 'small');
    kit.add(tpl([part(box(0.14, 1.6, 0.14), 'woodDark', M(-0.8, 0.8, 0)), part(box(0.14, 1.6, 0.14), 'woodDark', M(0.8, 0.8, 0)), part(box(2.0, 1.1, 0.1), 'woodLight', M(0, 1.6, 0)), part(gableRoof3(2.4), '#4f6f4a', M(0, 2.25, 0))]), ranger, 7, 0, -2);
    kit.boxCol(ranger, 7, -2, 1.1, 0.3, 0, 'small');
    kit.interact(ranger, 7, -1.1, { id: 'ranger-notice', r: 1.8, action: 'read', label: 'Notice board', lines: ['NOTICE · Fire danger: LOW. Campfires in the ring at Kinomori Campground only.', 'Lost & found: one lucky charm, “somewhere near the fire tower”. Unclaimed.'] });
    kit.parkedCar(ranger, -4.5, -0.5, Math.PI / 2, '#3f5a3a');
    kit.location(ranger, 'ranger-station', 'Ranger Station', 'landmark', 'Forest rangers, trail maps and local wisdom.', 22, '森林管理所');
  }

  // ── Deer meadow: flowers, a big rock, grazing deer (animated heads) ───────
  const deerSpots: [number, number, number][] = [
    [-8, -40, 0.4],
    [-3, -47, 2.1],
    [4, -43, -0.8],
    [11, -50, 1.5],
    [-12, -54, 2.8],
    [1, -58, -2.2],
  ];
  const deerWorld = deerSpots.map(([lx, lz, ry]) => {
    const p = kit.w(meadowSite, lx, lz);
    return { x: p.x, y: H(p.x, p.z), z: p.z, yaw: meadowSite.yaw + ry };
  });
  {
    const rk = kit.w(meadowSite, 9, -56);
    addRocks(lit, [{ x: rk.x, y: H(rk.x, rk.z), z: rk.z }], rnd, '#a5a196', 1.8);
    kit.colliders.push({ kind: 'circle', x: rk.x, z: rk.z, r: 1.8, tag: 'rock' });
    for (const d of deerWorld) kit.colliders.push({ kind: 'circle', x: d.x, z: d.z, r: 0.85, tag: 'small' });
    kit.location(kit.freeSite(meadowC.x, meadowY, meadowC.z, 0), 'deer-meadow', 'Deer Meadow', 'landmark', 'A sunny clearing where wild deer graze in the morning mist.', 44, '鹿の原');
  }

  // ── Woodcutter's hut ─────────────────────────────────────────────────────
  {
    const s = kit.freeSite(hutP.x, hutP.y, hutP.z, hutP.face);
    const t = A.logCabinTpls(5.2, 4.4, 2.6, '#5d5048', 4);
    kit.add(t.body, s, 0, 0, -1);
    kit.addGlow(t.glow, s, 0, 0, -1);
    kit.boxCol(s, 0, -0.3, 3.0, 3.9);
    const wood: THREE.BufferGeometry[] = [];
    for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) wood.push(part(cyl(0.16, 0.16, 1.0, 6), (k + r) % 3 ? '#b5896a' : '#c9a27e', M((k - 3) * 0.34, 0.18 + r * 0.31, 0, 0, 1, 1, 1, Math.PI / 2)));
    wood.push(part(box(2.6, 0.12, 1.3), '#5d5048', M(0, 1.45, 0)));
    kit.add(tpl(wood), s, 4.6, 0, 0.5, Math.PI / 2);
    kit.boxCol(s, 4.6, 0.5, 0.7, 1.3, 0, 'small');
    kit.add(tpl([part(cyl(0.42, 0.48, 0.7, 8), '#8a6249', M(0, 0.35, 0)), part(cyl(0.42, 0.42, 0.02, 8), '#d7b48a', M(0, 0.71, 0)), part(box(0.07, 0.9, 0.07), 'woodLight', M(0.1, 1.05, 0, 0, 1, 1, 1, 0, 0.3)), part(box(0.05, 0.22, 0.3), '#9aa0a8', M(0.23, 1.45, 0, 0, 1, 1, 1, 0, 0.3))]), s, 2.6, 0, 3.2);
    kit.circleCol(s, 2.6, 3.2, 0.5, 'small');
    kit.npc(s, 1.6, 4.2, -0.5, 'work', 'Old Kiyoshi', ['Hmph. Another rider. Mind my woodpile.', 'There’s a meadow back down the road where the deer graze. Lie low in the flowers and they’ll walk right up — and you might find more than deer.']);
    kit.location(s, 'woodcutter-hut', 'Woodcutter’s Hut', 'cabin', 'Old Kiyoshi has split firewood for the valley for fifty years.', 22, '木こり小屋');
  }

  // ── Forest gate over the road ────────────────────────────────────────────
  {
    const g = at(0.975, 0, { along: true });
    const span = hw + 1.9;
    const parts: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      parts.push(part(cyl(0.42, 0.5, 7, 8), '#7a5a43', M(s * span, 3.5, 0)));
      parts.push(part(box(1.3, 0.6, 1.3), 'stone', M(s * span, 0.3, 0)));
    }
    parts.push(part(cyl(0.38, 0.38, span * 2 + 2.6, 8), '#6e4a36', M(0, 6.6, 0, 0, 1, 1, 1, 0, Math.PI / 2)));
    parts.push(part(cyl(0.26, 0.26, span * 2 + 0.6, 8), '#7a5a43', M(0, 5.2, 0, 0, 1, 1, 1, 0, Math.PI / 2)));
    parts.push(part(box(7.4, 1.3, 0.14), '#5a4632', M(0, 5.9, 0)));
    lit.add(tpl(parts), g.m);
    const rect = atlas.text('森の隠れ家 · FOREST RETREAT', '#fff2d6', '#5a4632', { w: 768, h: 128, border: '#c9a27e' });
    for (const sd of [-1, 1]) atlas.quad(rect, g.m.clone().multiply(M(0, 5.9, sd * 0.09, sd > 0 ? 0 : Math.PI)), 7.1);
    for (const s of [-1, 1]) {
      const p = frameOn(track, 0.975, s * span);
      kit.colliders.push({ kind: 'circle', x: p.x, z: p.z, r: 0.6, tag: 'wall' });
    }
    kit.location(kit.freeSite(g.p.x, g.y, g.p.z, 0), 'forest-gate', 'Forest Gate', 'landmark', 'The log gate where the road enters the Kinomori forest.', 22, '森の門');
  }

  // ── Kodama hairpin: chevrons on the outside, a jizō on the inside ────────
  {
    const t1 = track.frameAt(0.49).t;
    const t2 = track.frameAt(0.51).t;
    const r0 = track.frameAt(0.5).r;
    const outside: 1 | -1 = (t2.x - t1.x) * r0.x + (t2.z - t1.z) * r0.z > 0 ? -1 : 1;
    for (let k = 0; k < 7; k++) {
      const f = 0.491 + k * 0.003;
      const a = at(f, outside * (hw + 1.5), { ground: false });
      lit.add(A.chevronTpl(outside === 1 ? 1 : -1), a.m);
      kit.colliders.push({ kind: 'circle', x: a.p.x, z: a.p.z, r: 0.2, tag: 'small' });
    }
    const j = at(0.5, -outside * (hw + 3.2), { ground: false });
    lit.add(A.jizoTpl(), j.m);
    kit.colliders.push({ kind: 'circle', x: j.p.x, z: j.p.z, r: 0.7, tag: 'small' });
  }

  // ── Animal-crossing signs ────────────────────────────────────────────────
  {
    const t = tpl([part(box(0.1, 2.0, 0.1), '#5d6470', M(0, 1.0, 0)), part(box(0.95, 0.95, 0.06), '#f2c14e', M(0, 2.1, 0, 0, 1, 1, 1, 0, Math.PI / 4)), part(box(1.0, 1.0, 0.04), 'black', M(0, 2.1, -0.04, 0, 1, 1, 1, 0, Math.PI / 4))]);
    const r = atlas.text('動物注意', '#2b2a2e', '#f2c14e', { w: 256, h: 112 });
    for (const [f, s] of [
      [0.792, 1],
      [0.9, -1],
      [0.16, 1],
    ] as const) {
      const a = at(f, s * (hw + 1.7), { ground: false });
      lit.add(t, a.m);
      atlas.quad(r, a.m.clone().multiply(M(0, 2.1, 0.05)), 0.85);
      kit.colliders.push({ kind: 'circle', x: a.p.x, z: a.p.z, r: 0.2, tag: 'small' });
    }
  }

  // ══ Vegetation ═══════════════════════════════════════════════════════════
  const padsAll = kit.terrainPads;
  const blockedForTrees = (x: number, z: number, extra = 2.5) => {
    for (const pd of padsAll) if ((x - pd.x) ** 2 + (z - pd.z) ** 2 < (pd.r + extra) ** 2) return true;
    for (const k of keepOut) if ((x - k.x) ** 2 + (z - k.z) ** 2 < k.r * k.r) return true;
    return inWater(x, z);
  };
  const okTree = (x: number, z: number) => {
    if (blockedForTrees(x, z)) return false;
    for (const c of clearings) if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r * 0.8) return false;
    return true;
  };
  const okLow = (x: number, z: number) => !blockedForTrees(x, z, 0.5);
  // walkable places away from the road where trees must also be solid
  const solidZones = [
    { ...kit.w(falls, PX + 8, -50), r: 50 },
    { x: meadowC.x, z: meadowC.z, r: 48 },
  ];
  const nearPad = (x: number, z: number) => padsAll.some((pd) => (x - pd.x) ** 2 + (z - pd.z) ** 2 < (pd.r + 40) ** 2) || solidZones.some((zn) => (x - zn.x) ** 2 + (z - zn.z) ** 2 < zn.r * zn.r);
  const onH = (v: THREE.Vector2) => ({ x: v.x, y: H(v.x, v.y), z: v.y });
  const solid = (list: THREE.Vector2[], r = 0.55) => {
    for (const v of list) {
      const n = track.nearest(v.x, v.y, 2);
      if ((n && n.dist < hw + 40) || nearPad(v.x, v.y)) kit.treeCol(v.x, v.y, r);
    }
    return list;
  };
  const area = { size: 1240 };
  const okA = (x: number, z: number) => okTree(x, z);
  /** Points in a band beside the road (cheap: one nearest() per try). */
  const roadside = (count: number, minD: number, maxD: number, accept: (x: number, z: number) => boolean, maxTries = 4) => {
    const out: THREE.Vector2[] = [];
    for (let k = 0; k < count * maxTries && out.length < count; k++) {
      const f = track.frameAt(rnd());
      const lat = (rnd() < 0.5 ? -1 : 1) * (minD + (maxD - minD) * rnd());
      const x = f.p.x + f.r.x * lat;
      const z = f.p.z + f.r.z * lat;
      const n = track.nearest(x, z, 1);
      if (n && n.dist < minD) continue;
      if (!accept(x, z)) continue;
      out.push(new THREE.Vector2(x, z));
    }
    return out;
  };
  /** Trees within 40 m of the road: every one is solid. */
  const solidNear = (list: THREE.Vector2[], r = 0.6) => {
    for (const v of list) kit.treeCol(v.x, v.y, r);
    return list;
  };
  // old-growth sugi: big groves, a roadside wall of trunks, and the deep wood
  addTrees(lit, 'cedar', solid(groves(track, Math.round(155 * qs), 10, area, 7.5, rnd, (x, z, n) => !!n && n.dist < 150 && okTree(x, z), 16).filter((v) => okTree(v.x, v.y)), 0.65).map(onH), rnd, 1.7);
  addTrees(lit, 'cedar', solidNear(roadside(Math.round(820 * qs), 6.4, 36, okTree)).map(onH), rnd, 1.55);
  addTrees(lit, 'cedar', solid(scatter(track, Math.round(450 * qs), area, 30, rnd, (x, z) => Math.hypot(x, z) < 600 && okTree(x, z)), 0.6).map(onH), rnd, 1.6);
  addTrees(lit, 'cedar', solidNear(campGrove.filter((v) => !inWater(v.x, v.y)), 0.65).map(onH), rnd, 1.75);
  // beech (broadleaf) stands and a few maples for colour
  addTrees(lit, 'broadleaf', solid(groves(track, Math.round(55 * qs), 7, area, 8, rnd, okA, 14).filter((v) => okTree(v.x, v.y)), 0.55).map(onH), rnd, 1.35);
  addTrees(lit, 'broadleaf', solidNear(roadside(Math.round(320 * qs), 6.6, 34, okTree), 0.55).map(onH), rnd, 1.25);
  addTrees(lit, 'maple', solid(groves(track, Math.round(14 * qs), 5, area, 9, rnd, (x, z, n) => !!n && n.dist < 110 && okTree(x, z), 10).filter((v) => okTree(v.x, v.y)), 0.5).map(onH), rnd, 1.15);
  addTrees(lit, 'pine', solid(scatter(track, Math.round(120 * qs), area, 12, rnd, okA), 0.5).map(onH), rnd, 1.3);
  // undergrowth (not solid)
  addTrees(lit, 'bush', roadside(Math.round(460 * qs), 5.4, 40, okLow).map(onH), rnd, 0.95);
  {
    const ferns = A.fernTpls();
    const pts = roadside(Math.round(520 * qs), 5.2, 34, okLow);
    for (const v of pts) {
      const s = 0.8 + rnd() * 0.7;
      lit.add(ferns[Math.floor(rnd() * ferns.length)], M(v.x, H(v.x, v.y) - 0.05, v.y, rnd() * 6, s), 0.9 + rnd() * 0.2);
    }
    // sun-dappled clearings: flowers
    const fl = [tpl([part(ico(0.16, 0), 'white', M(0, 0.25, 0)), part(cyl(0.02, 0.02, 0.25, 3), 'leafDeep', M(0, 0.12, 0))]), tpl([part(ico(0.15, 0), '#f2c14e', M(0, 0.22, 0)), part(cyl(0.02, 0.02, 0.22, 3), 'leafDeep', M(0, 0.11, 0))]), tpl([part(ico(0.15, 0), '#b9a0e0', M(0, 0.24, 0)), part(cyl(0.02, 0.02, 0.24, 3), 'leafDeep', M(0, 0.12, 0))])];
    for (const c of clearings) {
      const n = Math.round(c.r * c.r * 0.12 * Math.max(0.5, qs));
      for (let k = 0; k < n; k++) {
        const a = rnd() * Math.PI * 2;
        const r = c.r * 0.85 * Math.sqrt(rnd());
        const x = c.x + Math.cos(a) * r;
        const z = c.z + Math.sin(a) * r;
        if (!okLow(x, z)) continue;
        const nr = track.nearest(x, z, 1);
        if (nr && nr.dist < hw + 2) continue;
        lit.add(fl[k % 3], M(x, H(x, z) - 0.02, z, rnd() * 6, 1 + rnd() * 0.6));
      }
    }
    // mossy fallen logs (solid)
    const logs = roadside(Math.round(26 * Math.max(0.5, qs)), 9, 40, okTree);
    const lt = A.fallenLogTpl(6.5);
    for (const v of logs) {
      const ry = rnd() * Math.PI;
      lit.add(lt, M(v.x, H(v.x, v.y) - 0.1, v.y, ry));
      kit.colliders.push({ kind: 'box', x: v.x, z: v.y, hw: Math.abs(Math.cos(ry)) * 3.3 + Math.abs(Math.sin(ry)) * 0.5, hd: Math.abs(Math.sin(ry)) * 3.3 + Math.abs(Math.cos(ry)) * 0.5, yaw: 0, tag: 'tree' });
    }
  }
  const rocks = scatter(track, Math.round(110 * qs), area, 7, rnd, (x, z) => okTree(x, z));
  for (const v of rocks) {
    const n = track.nearest(v.x, v.y, 2);
    if (n && n.dist < hw + 40) kit.colliders.push({ kind: 'circle', x: v.x, z: v.y, r: 0.9, tag: 'rock' });
  }
  addRocks(lit, rocks.map(onH), rnd, '#9c9a8c');

  // ══ Animated bits: falls spray, campfire, grazing deer ════════════════════
  const m4 = new THREE.Matrix4();
  // waterfall droplets + splash puffs
  const ND = 26;
  const NS = 8;
  const drops = new THREE.InstancedMesh(tplGeometry(tpl([part(ico(0.32, 0), '#f4fcfd')])), VC_MAT, ND + NS);
  drops.castShadow = false;
  drops.frustumCulled = false;
  drops.name = 'falls-spray';
  group.add(drops);
  const fX = { x: fc, z: -fs }; // falls local +X in world
  const fZ = { x: fs, z: fc }; // falls local +Z in world
  const dropAt = (i: number, t: number) => {
    if (i < ND) {
      const ph = (t * 0.55 + (i * 0.618) % 1) % 1;
      const y = fallTop - ph * (fallTop - waterY);
      const lx = (((i * 37) % 10) / 10 - 0.5) * 3.8;
      const lz = 0.45 + (i % 3) * 0.12;
      const s = 0.55 + ((i * 13) % 7) / 10;
      return M(fallBase.x + fX.x * lx + fZ.x * lz, y, fallBase.z + fX.z * lx + fZ.z * lz, i, s);
    }
    const k = i - ND;
    const a = (k / NS) * Math.PI * 2;
    const r = 1.6 + (k % 2) * 0.9;
    const s = 1.0 + 0.45 * Math.sin(t * 3.1 + k * 1.7);
    return M(fallBase.x + fX.x * Math.cos(a) * r + fZ.x * (1.2 + Math.sin(a) * r * 0.6), waterY + 0.25, fallBase.z + fX.z * Math.cos(a) * r + fZ.z * (1.2 + Math.sin(a) * r * 0.6), t + k, s * 1.3, s * 0.7, s * 1.3);
  };
  for (let i = 0; i < ND + NS; i++) drops.setMatrixAt(i, dropAt(i, 0));
  // campfire flames (glow)
  const flames = new THREE.InstancedMesh(tplGeometry(A.flameTpl()), GLOW_MAT, 2);
  flames.castShadow = false;
  flames.frustumCulled = false;
  flames.name = 'campfire';
  group.add(flames);
  const fire = kit.w(camp, 0, -25);
  // deer: bodies static, heads graze
  const bodies = new THREE.InstancedMesh(tplGeometry(A.deerBodyTpl()), VC_MAT, deerWorld.length);
  const doeHeads = new THREE.InstancedMesh(tplGeometry(A.deerHeadTpl(false)), VC_MAT, deerWorld.length - 1);
  const stagHead = new THREE.InstancedMesh(tplGeometry(A.deerHeadTpl(true)), VC_MAT, 1);
  const deerM = deerWorld.map((d) => M(d.x, d.y, d.z, d.yaw));
  deerM.forEach((m, i) => bodies.setMatrixAt(i, m));
  for (const im of [bodies, doeHeads, stagHead]) {
    im.castShadow = true;
    im.receiveShadow = true;
    im.frustumCulled = false;
    im.name = 'deer';
    group.add(im);
  }
  const neck = M(0, 1.2, 0.5);
  const headPose = (i: number, t: number) => {
    const g = Math.max(0, Math.min(1, Math.sin(t * 0.33 + i * 1.9) * 1.8 + 0.4));
    return deerM[i].clone().multiply(neck).multiply(M(0, 0, 0, 0.25 * Math.sin(t * 0.21 + i), 1, 1, 1, -0.2 + g * 1.15));
  };
  const poseDeer = (t: number) => {
    let d = 0;
    for (let i = 0; i < deerWorld.length; i++) {
      if (i === 3) stagHead.setMatrixAt(0, headPose(i, t));
      else doeHeads.setMatrixAt(d++, headPose(i, t));
    }
    doeHeads.instanceMatrix.needsUpdate = true;
    stagHead.instanceMatrix.needsUpdate = true;
  };
  poseDeer(0);
  const fallsW = kit.w(falls, PX, PZ);

  // ══ Activities ════════════════════════════════════════════════════════════
  const activities: ActivityDef[] = [
    roadTrial(track, 'cedar-climb', 'Cedar Climb', 'From the campground, under the old trestle and up through the sugi to the Ridge Lookout.', 0.09, 0.31, 6, { reward: 700, avg: 19 }),
    roadTrial(track, 'kodama-descent', 'Kodama Descent', 'Down past the falls trail, round the Kodama hairpin and on to the cabins. Brake early.', 0.44, 0.655, 6, { reward: 750, avg: 18 }),
    slalom(kit, yard, 'log-yard-slalom', 'Log Yard Slalom', 'Weave through the cones in the old log yard without clipping one.', -6, -14, 14, 5, { par: 12, reward: 450 }),
    { kind: 'photo', id: 'ridge-sunrise', name: 'Sea of Mist', desc: 'From the Ridge Lookout deck, photograph the sunrise over the misty valley.', ...ptOn(kit.w(view, 0, -7), view.y), r: 12, time: 'sunrise', reward: 600 },
    { kind: 'photo', id: 'kodama-falls-photo', name: 'Echo of Kodama', desc: 'Walk the lantern trail and photograph Kodama Falls.', ...ptOn(kit.w(falls, -4, -46), waterY + 1), r: 14, reward: 500 },
    { kind: 'photo', id: 'goshinboku-photo', name: 'The Thousand-Year Cedar', desc: 'Photograph the sacred cedar and its shimenawa rope.', ...ptOn(kit.w(cedar, 0, -7), cedar.y), r: 14, reward: 350 },
    { kind: 'delivery', id: 'firewood-run', name: 'Firewood Run', desc: 'Kaede at Kodama Hut Café is out of firewood. Collect a bundle at Moriguchi Fuel and bring it up the hill.', from: 'moriguchi-fuel-counter', to: 'cafe-kodama-counter', limit: 260, reward: 550 },
    { kind: 'delivery', id: 'cocoa-run', name: 'Cocoa for the Night Shift', desc: 'Carry a thermos of Kaede’s hot cocoa down to Mr. Moriguchi at the fuel station before it cools.', from: 'cafe-kodama-counter', to: 'moriguchi-fuel-counter', limit: 240, reward: 500 },
  ];

  // ══ Secrets ═══════════════════════════════════════════════════════════════
  const groundAt = (x: number, z: number) => {
    for (const p of kit.pads) {
      if (p.r !== undefined) {
        if ((x - p.x) ** 2 + (z - p.z) ** 2 <= p.r * p.r) return p.y;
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
  const secrets: SecretDef[] = secretSpots.map((s) => ({ id: s.id, x: s.x, y: groundAt(s.x, s.z), z: s.z, hint: s.hint }));
  const R = size / 2 - 50;
  // self-check (dev aid): warn if a charm landed somewhere unreachable
  const insideCollider = (x: number, z: number, m: number) =>
    kit.colliders.some((c) => (c.kind === 'circle' ? Math.hypot(x - c.x, z - c.z) < c.r + m : Math.abs((x - c.x) * Math.cos(c.yaw) - (z - c.z) * Math.sin(c.yaw)) < c.hw + m && Math.abs((x - c.x) * Math.sin(c.yaw) + (z - c.z) * Math.cos(c.yaw)) < c.hd + m));
  const checks: [string, number, number, number][] = [];
  for (const it of kit.interactables) checks.push([`interact ${it.id}`, it.x, it.z, 0.05]);
  for (const n of kit.npcs) checks.push([`npc ${n.name ?? n.id}`, n.x, n.z, -0.05]);
  for (const a of activities) {
    if (a.kind === 'course') {
      for (const g of [a.start, ...a.gates]) checks.push([`gate ${a.id}`, g.x, g.z, 0.2]);
      for (const c of a.cones ?? []) checks.push([`cone ${a.id}`, c.x, c.z, 0.3]);
    } else if (a.kind === 'photo') checks.push([`photo ${a.id}`, a.x, a.z, 0]);
  }
  for (const [what, x, z, m] of checks) if (insideCollider(x, z, m) || inWater(x, z)) console.warn('[forest] blocked spot', what);
  for (const s of secrets) {
    const e = 0.8;
    const slope = Math.max(Math.abs(groundAt(s.x + e, s.z) - groundAt(s.x - e, s.z)), Math.abs(groundAt(s.x, s.z + e) - groundAt(s.x, s.z - e))) / (2 * e);
    const n = track.nearest(s.x, s.z, 6);
    const inCol = kit.colliders.some((c) => (c.kind === 'circle' ? Math.hypot(s.x - c.x, s.z - c.z) < c.r + 0.3 : Math.abs((s.x - c.x) * Math.cos(c.yaw) - (s.z - c.z) * Math.sin(c.yaw)) < c.hw + 0.3 && Math.abs((s.x - c.x) * Math.sin(c.yaw) + (s.z - c.z) * Math.cos(c.yaw)) < c.hd + 0.3));
    if (slope > 0.6 || inWater(s.x, s.z) || inCol || !n || n.dist > 120 || Math.hypot(s.x, s.z) > R) console.warn('[forest] secret check failed', s.id, { slope, water: inWater(s.x, s.z), inCol, road: n?.dist });
  }

  kit.build();
  group.add(far.build(), atlas.build());
  const buildMs = performance.now() - t0;
  if (buildMs > 1500) console.warn(`[forest] build took ${buildMs.toFixed(0)} ms`);

  return {
    id: 'forest',
    group,
    tracks: [track],
    roads: [{ track: 0, name: 'Kinomori Forest Road' }],
    terrainHeight: H,
    pads: kit.pads,
    colliders: kit.colliders,
    offroad: 10,
    barrier: (_t, frac, side) => side === -1 && ridgeRail(frac),
    water: inWater,
    bounds: { x: 0, z: 0, r: R },
    spawn: { track: 0, frac: 0.06 },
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
      { mat: atlas.glowMat, day: 1, night: 1.1 },
      { mat: atlas.litMat, day: 0.08, night: 0.55 },
    ],
    roadMats: [roadMat],
    fogScale: 0.85,
    update(_dt, t, focus) {
      clouds.update(t, focus);
      // flames always flicker (2 instances)
      for (let k = 0; k < 2; k++) {
        const sy = 1 + 0.28 * Math.sin(t * 13 + k * 2.1) + 0.12 * Math.sin(t * 29 + k);
        const s = k ? 0.6 : 1;
        flames.setMatrixAt(k, m4.copy(M(fire.x + (k ? 0.3 : 0), camp.y + 0.1, fire.z + (k ? -0.2 : 0), t * 1.7 + k, s, s * sy, s)));
      }
      flames.instanceMatrix.needsUpdate = true;
      const dfx = focus.x - fallsW.x;
      const dfz = focus.z - fallsW.z;
      if (dfx * dfx + dfz * dfz < 260 * 260) {
        for (let i = 0; i < ND + NS; i++) drops.setMatrixAt(i, dropAt(i, t));
        drops.instanceMatrix.needsUpdate = true;
      }
      const dmx = focus.x - meadowC.x;
      const dmz = focus.z - meadowC.z;
      if (dmx * dmx + dmz * dmz < 300 * 300) poseDeer(t);
    },
  };
}

function ptOn(p: { x: number; z: number }, y: number) {
  return { x: p.x, y, z: p.z };
}

/** Slight wobble for the waterfall slab (keeps it from looking like a wall). */
function jitter3(g: THREE.BufferGeometry) {
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + Math.sin(p.getY(i) * 1.7 + p.getX(i)) * 0.12);
  return g;
}

/** A small pitched cap for notice boards. */
function gableRoof3(w: number) {
  const g = new THREE.CylinderGeometry(0.0001, 0.6, 0.45, 4, 1);
  g.rotateY(Math.PI / 4);
  g.scale(w * 0.75, 1, 0.9);
  return g;
}

