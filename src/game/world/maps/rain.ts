// Rainy City — a grey, daytime old canal district (~2.2 km loop): the
// Kawabata canal promenade with moored boats, warehouse cafés in Kura-machi,
// the glass-roofed Amefuri shopping arcade, a hidden yatai quay across a
// footbridge, Kasumi Hill and its lookout, a clock-tower square, Ajisai
// (hydrangea) Park with a pond and pavilion, the double-arched Megane-bashi,
// a little tram line, an old bathhouse and the red Taiko-bashi.
// Muted palette: slate, teal, brick and warm lit windows. Default: day + rain.
import * as THREE from 'three';
import { Track } from '../Track';
import { roadTexture } from '../textures';
import { VC_MAT, VC_MAT_DS, GLOW_MAT, col } from '../../style/lowpoly';
import { ChunkBatch, M, part, tpl, tplGeometry, type Tpl } from '../lowpoly/batch';
import { SignAtlas } from '../lowpoly/signs';
import { addTrees, box, cloudLayer, CLOUD_MAT, cone, cyl, gableRoof, glowMaterial, hipRoof, ico, mountainRing, paperLanternTpls } from '../lowpoly/kit';
import { blob } from '../../style/lowpoly';
import { qualityScale, seeded, cloudRing } from '../worlds/common';
import type { Quality } from '../../save';
import type { ActivityDef, BuiltMap, SecretDef } from './types';
import { FRONT, MapKit, type Site } from './places';
import { roadTrial, slalom } from './util';
import { Streets, filletLoop, heightPatch, inRange, type Side } from './neon/city';
import { sweepPieces } from '../props';

const sstep = THREE.MathUtils.smoothstep;
const WALL_COLS = ['#d9d4c8', '#c9c2b4', '#9a5a48', '#a8664f', '#5f8f8a', '#7c8f8c', '#e3ddd0', '#8c7a6a'];
const ROOF_COLS = ['#4f5a66', '#45505b', '#5a6470', '#3f4a55', '#6b5a50'];
const WIN = ['#ffcf8a', '#ffd98a', '#ffe2a8', '#ffc37a'];
const SHOP_SIGNS = ['傘', 'たばこ', '茶', '本', '豆腐', '米', 'うどん', '酒', '和菓子', '時計', '金物', '花'];

let lampMat: THREE.MeshBasicMaterial | null = null;

export function build(q: Quality): BuiltMap {
  const rnd = seeded(4242);
  const qs = qualityScale(q);
  const dens = Math.max(0.55, qs);

  // ── Water: three canals (B east-west, A and C off it) + the park pond ──
  const CB = { z: 24, hw: 9, x0: -300, x1: 128 };
  const CA = { x: 120, hw: 8, z0: -800, z1: 33 };
  const CC = { z: -250, hw: 8, x0: -800, x1: 128 };
  const inCanal = (x: number, z: number) =>
    (Math.abs(z - CB.z) < CB.hw && x > CB.x0 && x < CB.x1) || (Math.abs(x - CA.x) < CA.hw && z > CA.z0 && z < CA.z1) || (Math.abs(z - CC.z) < CC.hw && x > CC.x0 && x < CC.x1);
  let pond = { x: 1e9, z: 1e9, r: 0 };

  // ── Street loop (organic, not a grid) ──────────────────────────────────
  const corners: [number, number][] = [
    [-396, 48],
    [216, 48],
    [312, -108],
    [360, -360],
    [48, -432],
    [-240, -300],
    [-456, -192],
    [-504, -48],
  ];
  const flat = filletLoop(corners, [40, 45, 40, 40, 50, 45, 35, 40], 3);
  // bridge crossings (road over canal A and canal C)
  const cross = (test: (p: { x: number; z: number }) => number) => {
    for (let i = 0; i < flat.length; i++) {
      const a = flat[i];
      const b = flat[(i + 1) % flat.length];
      const ta = test(a);
      const tb = test(b);
      if (Number.isNaN(ta) || Number.isNaN(tb)) continue;
      if (ta === 0 || Math.sign(ta) !== Math.sign(tb)) {
        const k = ta / (ta - tb || 1);
        return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
      }
    }
    return { x: 0, z: 0 };
  };
  const megane = cross((p) => (p.z < -350 ? p.x - CA.x : NaN));
  const taiko = cross((p) => (p.x < -280 && p.x > -420 && p.z < -200 ? p.z - CC.z : NaN));
  const hillY = (x: number, z: number) => 10 * sstep(x, 195, 285) * sstep(z, -330, -150);
  const hump = (x: number, z: number, c: { x: number; z: number }, A: number, L: number) => {
    const d = Math.hypot(x - c.x, z - c.z);
    return d < L ? A * Math.cos((Math.PI / 2) * (d / L)) ** 2 : 0;
  };
  const roadY = (x: number, z: number) => hillY(x, z) + hump(x, z, megane, 1.5, 28) + hump(x, z, taiko, 1.8, 30);
  const hw = 4.5;
  const track = new Track(
    flat.map((p) => new THREE.Vector3(p.x, roadY(p.x, p.z), p.z)),
    hw,
    0.3,
  );
  const group = new THREE.Group();
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTexture('city'), roughness: 0.8, metalness: 0 });
  {
    const road = new THREE.Mesh(track.ribbon(-hw, hw, 0.04, 1 / (hw * 4)), roadMat);
    road.receiveShadow = true;
    road.name = 'road';
    group.add(road);
  }

  const atlas = SignAtlas.forWorld('rain', 2048, 600);
  const kit = new MapKit(group, atlas, [track], 600);
  const lit = kit.lit;
  const glow = kit.glow;
  if (!lampMat) lampMat = glowMaterial();
  const lamps = new ChunkBatch(600, lampMat, { castShadow: false, receiveShadow: false, name: 'lamps' });
  const ds = new ChunkBatch(600, VC_MAT_DS, { castShadow: false, name: 'streets' });
  const glass = new ChunkBatch(600, VC_MAT, { castShadow: false, receiveShadow: false, name: 'glass' });
  const groundB = new ChunkBatch(5000, VC_MAT, { castShadow: false, name: 'ground' });
  // sign cells: verticals first, then horizontals (tidy shelf packing)
  const vsign = (t: string, fg: string, bg: string) => atlas.text(t, fg, bg, { vertical: true, w: 96, h: 384, border: fg });
  const hsign = (t: string, fg: string, bg: string, glowOn = false) => atlas.text(t, fg, bg, { w: 400, h: 96, glow: glowOn });
  SHOP_SIGNS.forEach((t) => vsign(t, '#fff6e3', '#3f4a55'));
  vsign('ゆ', '#ffffff', '#1f3d6b');
  vsign('屋台', '#fff6e3', '#8a1f2a');

  // ── Helpers ────────────────────────────────────────────────────────────
  const L = track.length;
  const PW = 3;
  const near = (x: number, z: number) => {
    const n = track.nearest(x, z, 4) ?? track.nearestBrute(x, z);
    return { frac: (n.i + n.f) / track.count, side: (Math.sign(n.lateral) || 1) as Side, dist: n.dist, y: n.y };
  };
  const F = (x: number, z: number) => near(x, z).frac;
  const fMeg = F(megane.x, megane.z);
  const fTai = F(taiko.x, taiko.z);
  const onBridge = (f: number) => inRange(f, fMeg - 30 / L, fMeg + 30 / L) || inRange(f, fTai - 32 / L, fTai + 32 / L);
  const hill0 = F(200, 40);
  const hill1 = F(352, -330);
  const onHill = (f: number) => inRange(f, hill0, hill1);
  const promF0 = F(-306, 48);
  const promF1 = F(134, 48);
  const tramF0 = F(10, -415);
  const tramF1 = F(-205, -316);
  const onTram = (f: number) => inRange(f, tramF0, tramF1);

  const streets = new Streets(track, kit, {
    pave: PW,
    paveAt: (f, side) => (side === -1 && inRange(f, promF0, promF1) ? 48 - CB.z - CB.hw - hw - 0.3 : side === 1 && onTram(f) ? 6.4 : PW),
    kerb: 0.15,
    paveColor: '#8f948f',
    kerbColor: '#b9b6ad',
    wallColor: '#7d8380',
    wallH: (f, side) => (onBridge(f) ? 1.05 : side === -1 && inRange(f, promF0, promF1) ? 0.95 : 0.5),
    open: (f) => onHill(f) && !onBridge(f),
    surface: 'cobble',
    padStep: 4,
  });
  const roadSite = (x: number, z: number, setback: number) => {
    const n = near(x, z);
    return kit.site(0, n.frac, n.side, setback);
  };
  const placeSite = (kind: keyof typeof FRONT, x: number, z: number) => {
    const n = near(x, z);
    return kit.siteFor(kind, 0, n.frac, n.side);
  };

  // Ground height: canals, pond, Kasumi Hill (follows its ridge road), else flat.
  const H = (x: number, z: number) => {
    if (inCanal(x, z)) return -1.6;
    if (Math.hypot(x - pond.x, z - pond.z) < pond.r) return -0.7;
    if (x < 150 || z > 80 || z < -420) return 0;
    const n = track.nearest(x, z, 3);
    if (!n || n.y < 0.05) return 0;
    const f = (n.i + n.f) / track.count;
    if (!onHill(f)) return 0;
    const w = n.lateral < 0 ? 26 : 52;
    return Math.max(0, (n.y - 0.35) * (1 - sstep(n.dist, hw + 3, hw + 3 + w)));
  };
  const water = (x: number, z: number) => inCanal(x, z) || Math.hypot(x - pond.x, z - pond.z) < pond.r;

  // umbrellas, willows, hydrangeas
  const umbrella = (c: string) => tpl([part(cone(1.25, 0.55, 8), c, M(0, 2.25, 0)), part(cyl(0.03, 0.03, 2.3, 4), '#3a2f2c', M(0, 1.15, 0))]);
  const UMB = ['#e2553e', '#5b8fd9', '#f2c14e', '#5f8f8a', '#c58bff', '#f6f3ea'].map(umbrella);
  const willow = tpl([part(cyl(0.18, 0.28, 3.2, 5), '#5a4a3e', M(0, 1.6, 0)), part(blob(1.9, 1, 31, 0.15), '#86a873', M(0, 3.6, 0, 0, 1.1, 1.25, 1.1)), part(cone(2.3, 3.4, 7), '#7a9e68', M(0, 2.2, 0))]);
  const hydr = ['#7f9be0', '#a88ad8', '#e09ac0', '#8fb0e8'].map((c, i) => tpl([part(blob(0.7, 0, 60 + i, 0.2), '#5e8a58', M(0, 0.45, 0, 0, 1.2, 0.8, 1.2)), part(blob(0.32, 0, 70 + i, 0.15), c, M(0.3, 0.85, 0.1)), part(blob(0.3, 0, 80 + i, 0.15), c, M(-0.3, 0.8, -0.2)), part(blob(0.28, 0, 90 + i, 0.15), c, M(0, 0.95, -0.35))]));
  const winQuad = tpl([part(new THREE.PlaneGeometry(1, 1), 'white')]);

  // ── Places ─────────────────────────────────────────────────────────────
  // Kura Café (warehouse café) — north side of the canal road
  const cafe = placeSite('cafe', -150, 62);
  kit.cafe(cafe, 'kura-cafe', 'Kura Café', { nameJa: '蔵カフェ', wall: '#9a5a48', accent: '#5f8f8a', barista: 'Shiori', lines: ['Welcome in out of the rain! Hand-drip or hōjicha latte?', 'Machikado Store bakes melon pan at dawn. Bring me a box and I’ll pay the rider’s rate.'], regular: 'Professor Ueda', regularLines: ['This warehouse stored rice for two hundred years. Now it stores me.', 'There’s a little footbridge off the canal path. Cross it on foot and follow your nose.'] });
  streets.gapSite(cafe, -9, 9);
  streets.enclose(cafe, -9, 9, -11.6, 2.4, '#8e8a80');
  for (const x of [-6.5, 6.5]) kit.add(UMB[x < 0 ? 1 : 3], cafe, x, 0, 3.4);

  // Kura-machi warehouse yard (drivable cobbles, slalom)
  const yard = roadSite(-40, 62, 0);
  {
    kit.pad(yard, -20, 20, -19, 0.4, 'cobble', true, '#7b7f7c');
    streets.gap(yard.frac, yard.side, 20.3);
    streets.occupy(yard, -21, 21, -32, 0);
    // warehouses round the yard (they are its walls)
    const kura = (lx: number, lz: number, ry: number, w: number, d: number, h: number, brick: boolean) => {
      const p: THREE.BufferGeometry[] = [];
      p.push(part(box(w, h, d), brick ? '#9a5a48' : '#e3ddd0', M(0, h / 2, 0)));
      p.push(part(box(w + 0.1, 1.4, d + 0.1), '#3f4a55', M(0, 0.7, 0)));
      p.push(part(gableRoof(w + 0.8, d + 0.9, 2.2), '#45505b', M(0, h, 0)));
      p.push(part(box(2.6, 3, 0.15), '#4a3a30', M(0, 1.5, d / 2 + 0.05)));
      for (const x of [-w / 3, w / 3]) p.push(part(box(1, 1, 0.12), '#2b2a2e', M(x, h - 1.6, d / 2 + 0.05)));
      kit.add(tpl(p), yard, lx, 0, lz, ry);
      kit.addGlow(tpl([part(box(0.9, 0.8, 0.05), '#ffcf8a', M(-w / 3, h - 1.6, d / 2 + 0.13))]), yard, lx, 0, lz, ry);
      const hx = Math.abs(Math.cos(ry)) * w * 0.5 + Math.abs(Math.sin(ry)) * d * 0.5;
      const hz = Math.abs(Math.sin(ry)) * w * 0.5 + Math.abs(Math.cos(ry)) * d * 0.5;
      kit.boxCol(yard, lx, lz, hx, hz);
    };
    kura(-11, -25, 0, 18, 10, 7, true);
    kura(11, -25, 0, 18, 10, 6.5, false);
    kura(-25.5, -10, Math.PI / 2, 18, 10, 6, false);
    kura(25.5, -10, -Math.PI / 2, 18, 10, 6.5, true);
    // crates + a loading cart
    const crate = tpl([part(box(1.2, 1.2, 1.2), '#b08a5a', M(0, 0.6, 0))]);
    for (const [x, z] of [
      [-17.6, -17.4],
      [-16.3, -17.6],
      [-17.2, -16.1],
      [17.4, -17.2],
    ]) {
      kit.add(crate, yard, x, 0, z, rnd());
      kit.circleCol(yard, x, z, 0.8);
    }
    atlas.quad(hsign('蔵町 · KURA-MACHI', '#fff6e3', '#4a3a30'), kit.L(yard, -11, 5.2, -19.9, 0), 6, 1.44);
    kit.npc(yard, 14, -15.5, -0.6, 'idle', 'Porter Gen', ['These cobbles are two hundred years old and slippery as eels in the rain.', 'Riders practise slaloms here when the carts are gone. Smooth hands, smooth throttle.']);
    kit.locations.push({ id: 'kura-machi', name: 'Kura-machi Yard', nameJa: '蔵町', kind: 'village', ...kit.w(yard, 0, -10), r: 24, blurb: 'Old rice warehouses round a cobbled yard. Some are cafés now.' });
  }

  // Amefuri Arcade (glass-roofed shotengai, pedestrian) — north side, west
  const arc = roadSite(-250, 58, 0);
  const AD = 58; // arcade depth beyond the pavement
  const arcBack = -(PW + 0.3 + AD);
  {
    streets.gap(arc.frac, arc.side, 4.2);
    streets.occupy(arc, -14, 14, arcBack - 2, 0);
    kit.pad(arc, -4, 4, arcBack, 0.3, 'concrete', false, '#a9a59a');
    kit.boxCol(arc, -4.35, (arcBack - PW) / 2, 0.3, -(arcBack + PW) / 2 + 0.3, 0, 'wall');
    kit.boxCol(arc, 4.35, (arcBack - PW) / 2, 0.3, -(arcBack + PW) / 2 + 0.3, 0, 'wall');
    kit.boxCol(arc, 0, arcBack - 0.3, 4.6, 0.3, 0, 'wall');
    // shop fronts both sides
    const n = 7;
    const seg = AD / n;
    for (const sx of [-1, 1]) {
      for (let k = 0; k < n; k++) {
        const zc = -(PW + 0.3) - seg * (k + 0.5);
        const p: THREE.BufferGeometry[] = [];
        const wc = WALL_COLS[(k * 3 + (sx > 0 ? 2 : 0)) % WALL_COLS.length];
        p.push(part(box(8, 8.5, seg - 0.2), wc, M(0, 4.25 - 0.5, 0)));
        p.push(part(box(0.15, 0.5, seg - 0.4), '#3f4a55', M(-4.05, 3.1, 0)));
        p.push(part(gableRoof(seg + 0.4, 9, 2.4), ROOF_COLS[k % ROOF_COLS.length], M(0, 8, 0, Math.PI / 2)));
        if (k % 3 === 1) p.push(part(box(0.1, 2.6, seg - 1.2), '#8c8f94', M(-4.06, 1.4, 0))); // shutter
        kit.add(tpl(p), arc, sx * (4.4 + 4), 0, zc, sx > 0 ? 0 : Math.PI);
        if (k % 3 !== 1) kit.addGlow(tpl([part(box(0.05, 2.0, seg - 1.4), WIN[k % WIN.length], M(-4.08, 1.5, 0))]), arc, sx * (4.4 + 4), 0, zc, sx > 0 ? 0 : Math.PI);
        const t = SHOP_SIGNS[(k + (sx > 0 ? 5 : 0)) % SHOP_SIGNS.length];
        atlas.quad(vsign(t, '#fff6e3', '#3f4a55'), kit.L(arc, sx * 4.0, 4.3, zc + seg / 2 - 1.0, 0), 0.55, 2.2, false, true);
      }
    }
    // glass roof: steel arches + pale opaque panels (no shadows)
    const archT = tpl([part(new THREE.TorusGeometry(4.6, 0.12, 4, 10, Math.PI), '#3f5f5c', M(0, 6.2, 0))]);
    for (let z = -(PW + 0.3); z >= arcBack; z -= 4) kit.add(archT, arc, 0, 0, z, Math.PI / 2);
    for (const sx of [-1, 1]) {
      glass.add(tpl([part(box(3.6, 0.08, AD), '#c9d8dc', M(0, 0, 0, 0, 1, 1, 1, 0, sx * 0.5))]), kit.L(arc, sx * 2.0, 9.7, arcBack / 2 - PW / 2));
    }
    // umbrella sky: hanging, upside down
    const hang = ['#e2553e', '#f2c14e', '#5b8fd9', '#5f8f8a', '#c58bff', '#e09ac0', '#f6f3ea'];
    for (let k = 0; k < Math.round(34 * dens); k++) {
      const z = -(PW + 3) - rnd() * (AD - 6);
      const x = (rnd() - 0.5) * 6.4;
      kit.add(tpl([part(cone(0.75, 0.35, 8), hang[k % hang.length], M(0, 0, 0, 0, 1, 1, 1, Math.PI))]), arc, x, 6.3 + rnd() * 1.2, z, rnd() * 3);
    }
    // gate
    const gp: THREE.BufferGeometry[] = [part(box(0.5, 7, 0.5), '#3f5f5c', M(-4.6, 3.5, 0)), part(box(0.5, 7, 0.5), '#3f5f5c', M(4.6, 3.5, 0)), part(box(10, 1.6, 0.6), '#3f5f5c', M(0, 7.6, 0))];
    kit.add(tpl(gp), arc, 0, 0, -(PW + 0.6));
    atlas.quad(hsign('あめふり商店街 · AMEFURI ARCADE', '#ffe8b0', '#3f5f5c', true), kit.L(arc, 0, 7.6, -(PW + 0.25), 0), 8.6, 2.06, true, true);
    // the umbrella shop closes the far end
    kit.add(tpl([part(box(9.4, 10, 0.6), '#9a5a48', M(0, 5, 0)), part(box(9.6, 0.5, 1.4), '#3f5f5c', M(0, 3.0, 0.7))]), arc, 0, 0, arcBack - 0.6);
    kit.addGlow(tpl([part(box(6, 2.2, 0.05), '#f2c98a', M(0, 1.5, 0.33))]), arc, 0, 0, arcBack - 0.6);
    atlas.quad(hsign('傘 · かさ屋 ふみ', '#fff6e3', '#3f5f5c'), kit.L(arc, 0, 4.4, arcBack - 0.25, 0), 3.6, 0.86);
    // the umbrella shop at the end + people
    kit.npc(arc, 2.2, arcBack + 2.2, Math.PI, 'work', 'Obaa-chan Fumi', ['Seventy years selling umbrellas under a glass roof. I’ve never once got wet.', 'The umbrellas hanging overhead? The children painted them.']);
    kit.npc(arc, -1.2, -(PW + 8), 0, 'walk', 'Student Aoi', ['Rainy days are the best days. Everything smells of tea and stone.', 'The arcade bakery does the best cream puffs. Don’t tell my teacher.'], [
      { x: -1.2, z: -(PW + 8) },
      { x: -1.2, z: arcBack + 6 },
    ]);
    kit.npc(arc, 1.4, -(PW + 20), Math.PI, 'walk', undefined, undefined, [
      { x: 1.4, z: arcBack + 8 },
      { x: 1.4, z: -(PW + 6) },
    ]);
    kit.bench(arc, -3.2, arcBack + 10, Math.PI / 2, 'Arcade bench');
    for (let k = 0; k < 3; k++) kit.add(UMB[k], arc, -2.8, -2.0, arcBack + 1.4 + k * 0.6, k); // umbrella stand display
    kit.locations.push({ id: 'amefuri-arcade', name: 'Amefuri Arcade', nameJa: 'あめふり商店街', kind: 'shop', ...kit.w(arc, 0, arcBack / 2), r: 20, blurb: 'A glass-roofed shopping street hung with painted umbrellas. Dry all year round.' });
  }

  // Canal basin (west end of the canal) with moored boats
  {
    const boat = tpl([part(box(2.4, 0.8, 8), '#6b4a36', M(0, 0.1, 0)), part(box(2.0, 1.1, 3), '#d9d4c8', M(0, 0.9, -1)), part(box(2.2, 0.15, 3.2), '#45505b', M(0, 1.5, -1))]);
    for (let k = 0; k < 4; k++) {
      const x = -286 + k * 16;
      lit.add(boat, M(x, -1.25, CB.z + 2 - (k % 2) * 4, Math.PI / 2 + (rnd() - 0.5) * 0.08));
    }
    const s = roadSite(-280, 34, 0);
    kit.npc(s, 4, -6, 0, 'idle', 'Boatman Jirō', ['Forty years poling boats on these canals.', 'Two bridges cross the canals — the double-arched Megane-bashi and the red Taiko-bashi. Ride over both.']);
    kit.locations.push({ id: 'canal-basin', name: 'Kawabata Canal Basin', nameJa: '川端の船溜まり', kind: 'harbour', x: -285, y: 0, z: 34, r: 22, blurb: 'Where the canal ends: moored boats, stone steps and a patient boatman.' });
  }

  // Footbridge over the canal to the hidden yatai quay
  const fbX = 64;
  {
    const fbSite = roadSite(fbX, 36, 0);
    streets.gap(fbSite.frac, -1, 1.75);
    const zN = CB.z + CB.hw + 1.2;
    const zS = CB.z - CB.hw - 1.0;
    kit.pads.push({ id: 'footbridge', x: fbX, z: (zN + zS) / 2, y: 0.42, hw: 1.5, hd: (zN - zS) / 2, yaw: 0, drivable: false, surface: 'wood' });
    const p: THREE.BufferGeometry[] = [];
    p.push(part(box(3, 0.3, zN - zS), '#8a6249', M(0, 0.27, 0)));
    for (const sx of [-1, 1]) {
      p.push(part(box(0.12, 0.1, zN - zS), '#e2553e', M(sx * 1.55, 1.3, 0)));
      for (let z = -(zN - zS) / 2; z <= (zN - zS) / 2 + 0.01; z += 2) p.push(part(box(0.12, 1.0, 0.12), '#e2553e', M(sx * 1.55, 0.85, z)));
    }
    p.push(part(box(3.4, 1.6, 1.2), '#8e8a80', M(0, -0.6, 0)));
    lit.add(tpl(p), M(fbX, 0, (zN + zS) / 2));
    for (const sx of [-1, 1]) kit.colliders.push({ kind: 'box', x: fbX + sx * 1.6, z: (zN + zS) / 2, hw: 0.12, hd: (zN - zS) / 2 - 0.4, yaw: 0, tag: 'fence' });
  }
  // Yatai quay (south bank, on foot only)
  const qx0 = 30;
  const qx1 = 111;
  const qz0 = 4;
  const qz1 = CB.z - CB.hw;
  const steam: { x: number; y: number; z: number; ph: number }[] = [];
  {
    kit.pads.push({ id: 'yatai-quay', x: (qx0 + qx1) / 2, z: (qz0 + qz1) / 2, y: 0.12, hw: (qx1 - qx0) / 2, hd: (qz1 - qz0) / 2, yaw: 0, drivable: false, surface: 'cobble' });
    lit.add(tpl([part(box(qx1 - qx0, 0.6, qz1 - qz0), '#8a8780', M(0, -0.18, 0))]), M((qx0 + qx1) / 2, 0, (qz0 + qz1) / 2));
    // back wall (warehouse backs) + end wall
    kit.colliders.push({ kind: 'box', x: (qx0 + qx1) / 2, z: qz0 - 0.3, hw: (qx1 - qx0) / 2 + 0.5, hd: 0.3, yaw: 0, tag: 'wall' });
    kit.colliders.push({ kind: 'box', x: qx0 - 0.3, z: (qz0 + qz1) / 2, hw: 0.3, hd: (qz1 - qz0) / 2 + 0.3, yaw: 0, tag: 'wall' });
    lit.add(tpl([part(box(0.6, 3, qz1 - qz0), '#8e8a80', M(0, 1.5, 0))]), M(qx0 - 0.3, 0, (qz0 + qz1) / 2));
    const stall = (x: number, c: string, sign: string) => {
      const p: THREE.BufferGeometry[] = [];
      p.push(part(box(3.4, 1.0, 1.6), '#6b4a36', M(0, 0.5, 0)));
      p.push(part(box(3.6, 0.1, 2.0), '#a8724f', M(0, 1.05, 0.2)));
      for (const sx of [-1, 1]) p.push(part(box(0.1, 2.4, 0.1), '#4a3a30', M(sx * 1.6, 2.0, -0.6)));
      p.push(part(gableRoof(3.9, 2.6, 0.6), '#45505b', M(0, 3.2, -0.1)));
      p.push(part(box(3.4, 0.6, 0.04), c, M(0, 2.6, 0.95))); // noren
      for (const sx of [-1, 1]) p.push(part(cyl(0.38, 0.38, 0.12, 8), '#2b2a2e', M(sx * 1.3, 0.38, -0.85, 0, 1, 1, 1, Math.PI / 2)));
      lit.add(tpl(p), M(x, 0.12, qz0 + 3.2));
      glow.add(tpl([part(cyl(0.28, 0.28, 0.55, 8), '#ff5a3a', M(1.7, 2.4, 0.9)), part(box(2.6, 0.5, 0.05), '#ffd49a', M(0, 1.6, -0.75))]), M(x, 0.12, qz0 + 3.2));
      atlas.quad(vsign(sign, '#fff6e3', '#8a1f2a'), M(x - 1.55, 2.4, qz0 + 4.2), 0.45, 1.8, false, true);
      kit.colliders.push({ kind: 'box', x, z: qz0 + 3.2, hw: 1.8, hd: 0.85, yaw: 0, tag: 'small' });
      for (let j = 0; j < 3; j++) lit.add(tpl([part(cyl(0.2, 0.18, 0.55, 6), '#a8724f', M(0, 0.28, 0))]), M(x - 1 + j, 0.12, qz0 + 5.0));
      for (let j = 0; j < 6; j++) steam.push({ x: x + (rnd() - 0.5) * 1.2, y: 1.4, z: qz0 + 3.0 + (rnd() - 0.5) * 0.6, ph: rnd() });
    };
    stall(50, '#1f3d6b', '屋台');
    stall(72, '#8a1f2a', 'おでん');
    stall(94, '#3f5f5c', '焼鳥');
    // tables with umbrellas
    for (const [x, u] of [
      [61, 0],
      [83, 2],
      [104, 4],
    ] as const) {
      lit.add(tpl([part(cyl(0.6, 0.6, 0.06, 8), '#a8724f', M(0, 0.78, 0)), part(cyl(0.06, 0.06, 0.76, 4), '#2b2a2e', M(0, 0.38, 0))]), M(x, 0.12, qz0 + 6));
      lit.add(UMB[u], M(x, 0.12, qz0 + 6));
      kit.colliders.push({ kind: 'circle', x, z: qz0 + 6, r: 0.7, tag: 'small' });
    }
    // mooring posts along the edge
    for (let x = qx0 + 4; x < qx1 - 2; x += 9) {
      lit.add(tpl([part(cyl(0.22, 0.26, 0.9, 6), '#4a3a30', M(0, 0.45, 0))]), M(x, 0.12, qz1 - 0.5));
      kit.colliders.push({ kind: 'circle', x, z: qz1 - 0.5, r: 0.28, tag: 'small' });
    }
    const pl = paperLanternTpls('#ff7a4a');
    for (let x = qx0 + 8; x < qx1; x += 12) {
      lit.add(pl.post, M(x, 0.12, qz0 + 0.8, 0));
      glow.add(pl.lan, M(x, 0.12, qz0 + 0.8, 0));
    }
    streets.occupyWorld((qx0 + qx1) / 2, (qz0 + qz1) / 2 - 1, (qx1 - qx0) / 2 + 1, (qz1 - qz0) / 2 + 2, 0);
    const qs0 = kit.freeSite(72, 0.12, qz0 + 3.2, 0);
    kit.interact(qs0, 0, 1.4, { id: 'yatai-counter', r: 1.8, action: 'shop', label: 'Yatai Tetsu counter', locationId: 'yatai-quay' });
    kit.npc(qs0, 0.4, -0.2, 0, 'work', 'Oyaji Tetsuo', ['Oden, yakitori, hot sake — the rain makes everything taste better.', 'You walked here, eh? Good. This quay doesn’t exist for people in a hurry.', 'Somebody left a charm down at the far end of the quay, by the last mooring post.']);
    kit.npc(qs0, -11, 2.6, Math.PI, 'sit', 'Regular Ume', ['I come for the daikon. I stay for the rain on the canal.']);
    kit.locations.push({ id: 'yatai-quay', name: 'Yatai Quay', nameJa: '屋台河岸', kind: 'secret', x: 72, y: 0.12, z: (qz0 + qz1) / 2, r: 14, blurb: 'Steaming food stalls on a hidden quay across the canal. Only reachable on foot.', onFootOnly: true });
  }

  // Bike workshop (west street) + corner store (north-west)
  const works = placeSite('workshop', -500, -110);
  kit.workshop(works, 'kappa-motors', 'Kappa Motor Works', { mechanic: 'Kappa Ken', lines: ['Kappa Motor Works. We keep bikes dry — mostly.', 'Wet cobbles in the Kura-machi yard are great practice. Smooth hands, smooth throttle.'] });
  streets.gapSite(works, -11, 11);
  streets.enclose(works, -11, 11, -14.6, 3, '#8e8a80');
  const store = placeSite('store', -440, -14);
  kit.store(store, 'machikado-store', 'Machikado Store', { color: '#5f8f8a', nameJa: 'まちかど商店', clerk: 'Mrs. Machida', lines: ['Umbrellas by the door, melon pan by the till. The essentials.', 'If you see the yatai oyaji, tell him I want my umbrella back.'] });
  streets.gapSite(store, -9, 9);
  streets.enclose(store, -9, 9, -12.6, 2.6, '#8e8a80');
  kit.add(UMB[0], store, -6.6, 0, -1.8);
  kit.add(UMB[2], store, 6.0, 0, -1.2);

  // Kasumi Hill lookout (crest of the hill road, facing the canal town)
  const view = placeSite('viewpoint', 300, -140);
  const DD = 7;
  kit.viewpoint(view, 'kasumi-lookout', 'Kasumi Hill Lookout', { nameJa: '霞が丘展望台', deckDepth: DD, board: ['Kasumi Hill · 霞が丘', 'Below: the canals, the clock tower and the warehouse roofs of Kura-machi.', 'On a clear evening the canals turn gold.'] });
  streets.gapSite(view, -8, 8);
  {
    for (const x of [-5.6, 5.6]) for (const z of [-4.5, -4 - DD + 0.4]) kit.add(tpl([part(cyl(0.2, 0.25, 8, 6), '#6b5a50', M(0, -4, 0))]), view, x, 0, z);
  }
  // Fuel at the foot of the hill
  const fuel = placeSite('fuelStation', 378, -336);
  kit.fuelStation(fuel, 'shizuku-fuel', 'Shizuku Fuel', { brand: 'SHIZUKU', color: '#5f8f8a', clerk: 'Mr. Shimizu', lines: ['Shizuku Fuel — every drop counts.', 'Climb Kasumi Hill on a clear evening. The canals turn gold at sunset.'] });
  streets.gapSite(fuel, -13, 13);
  streets.enclose(fuel, -13, 13, -14.6, 2.2, '#8e8a80');

  // Clock Tower Square (north of the south road)
  const clock = roadSite(250, -370, 0);
  const hands: THREE.Mesh[] = [];
  {
    const zc = -14;
    kit.pad(clock, -13, 13, -26, 0.3, 'cobble', false, '#9a958a');
    streets.gap(clock.frac, clock.side, 13.3);
    streets.enclose(clock, -13, 13, -26.5, 1.0, '#8e8a80');
    const p: THREE.BufferGeometry[] = [];
    p.push(part(box(6.4, 1.2, 6.4), '#8e8a80', M(0, 0.6, 0)));
    p.push(part(box(5, 20, 5), '#9a5a48', M(0, 10, 0)));
    for (let k = 0; k < 4; k++) p.push(part(box(5.3, 0.4, 5.3), '#d9d4c8', M(0, 4 + k * 5, 0)));
    p.push(part(box(5.6, 4.4, 5.6), '#d9d4c8', M(0, 22, 0)));
    p.push(part(hipRoof(6.8, 6.8, 4.2), '#3f5f5c', M(0, 24.2, 0)));
    p.push(part(cyl(0.08, 0.08, 3, 4), '#2b2a2e', M(0, 29.5, 0)));
    kit.add(tpl(p), clock, 0, 0, zc);
    kit.boxCol(clock, 0, zc, 3.25, 3.25);
    // four glowing faces + rotating hands (the front pair animates)
    const face = tpl([part(cyl(1.7, 1.7, 0.12, 16), '#fff1cf', M(0, 0, 0, 0, 1, 1, 1, Math.PI / 2))]);
    const rim = tpl([part(cyl(1.9, 1.9, 0.1, 16), '#2b2a2e', M(0, 0, -0.04, 0, 1, 1, 1, Math.PI / 2))]);
    for (let k = 0; k < 4; k++) {
      const m = kit.L(clock, 0, 22, zc, (k * Math.PI) / 2).multiply(M(0, 0, 2.86));
      lit.add(rim, m);
      glow.add(face, m);
    }
    const handGeo = (len: number, w: number) => {
      const g = tplGeometry(tpl([part(box(w, len, 0.06), '#2b2a2e', M(0, len / 2 - 0.15, 0))]));
      return g;
    };
    for (const [len, w] of [
      [1.0, 0.14],
      [1.5, 0.09],
    ] as const) {
      // the face over the square ticks; the other three are frozen at ten to two
      const mesh = new THREE.Mesh(handGeo(len, w), VC_MAT);
      mesh.matrixAutoUpdate = false;
      mesh.userData.base = kit.L(clock, 0, 22, zc, 0).multiply(M(0, 0, 2.95));
      mesh.userData.rate = len < 1.2 ? 1 / 720 : 1 / 60;
      mesh.matrix.copy(mesh.userData.base);
      mesh.name = 'clock-hand';
      group.add(mesh);
      hands.push(mesh);
      for (let k = 1; k < 4; k++) lit.add(tpl([part(box(w, len, 0.06), '#2b2a2e', M(0, len / 2 - 0.15, 0))]), kit.L(clock, 0, 22, zc, (k * Math.PI) / 2).multiply(M(0, 0, 2.95, 0, 1, 1, 1, 0, len < 1.2 ? 1.05 : -1.7)));
    }
    for (const [x, z, r] of [
      [-8, -8, Math.PI / 2],
      [8, -8, -Math.PI / 2],
      [-8, -20, Math.PI / 2],
      [8, -20, -Math.PI / 2],
    ] as const)
      kit.bench(clock, x, z, r, 'Square bench');
    for (const x of [-11, 11]) {
      kit.add(willow, clock, x, 0, -24);
      kit.circleCol(clock, x, -24, 0.45, 'tree');
    }
    kit.npc(clock, 3.8, zc + 4.4, 0, 'idle', 'Mrs. Tokita', ['I wind the clock every Sunday. It’s still four minutes fast — don’t tell anyone.', 'The best photo is from the square: the tower, the rain, and the old bank behind it.']);
    atlas.quad(hsign('時計台広場 · CLOCK SQUARE', '#fff6e3', '#3f5f5c'), kit.L(clock, -11.5, 2.0, -0.6, 0), 3.2, 0.77, false, true);
    kit.add(tpl([part(box(0.15, 1.6, 0.15), '#3f4a55', M(0, 0.8, 0))]), clock, -11.5, 0, -0.75);
    kit.locations.push({ id: 'clock-square', name: 'Clock Tower Square', nameJa: '時計台広場', kind: 'landmark', ...kit.w(clock, 0, zc), r: 24, blurb: 'A red-brick clock tower, four minutes fast since 1921.' });
  }

  // Ajisai Park: pond, pavilion, hydrangeas (the rest area) — south of the south road
  const park = roadSite(185, -418, 0);
  {
    kit.pad(park, -9, 9, -10, 0.4, 'gravel', true, '#a29c8c'); // bike parking at the gate
    streets.gap(park.frac, park.side, 9.3);
    streets.enclose(park, -26, 26, -50, 1.1, '#5e7a58');
    streets.occupy(park, -27, 27, -51, 0);
    const pw0 = kit.w(park, 8, -30);
    pond = { x: pw0.x, z: pw0.z, r: 9 };
    lit.add(tpl([part(cyl(9.6, 9.6, 0.5, 18), '#8e8a80', M(0, -0.1, 0)), part(cyl(9, 9, 0.5, 18), '#4f6f73', M(0, -0.02, 0))]), M(pw0.x, 0, pw0.z));
    // pavilion (azumaya)
    const pv = kit.w(park, -11, -30);
    const pp: THREE.BufferGeometry[] = [];
    for (const [x, z] of [
      [-2.6, -2.6],
      [2.6, -2.6],
      [-2.6, 2.6],
      [2.6, 2.6],
    ])
      pp.push(part(cyl(0.16, 0.18, 3, 6), '#4a3a30', M(x, 1.5, z)));
    pp.push(part(hipRoof(7.4, 7.4, 2.4), '#45505b', M(0, 3, 0)));
    pp.push(part(box(6, 0.2, 6), '#a8724f', M(0, 0.1, 0)));
    kit.add(tpl(pp), park, -11, 0, -30);
    kit.pads.push({ id: 'pavilion-floor', x: pv.x, z: pv.z, y: 0.2, hw: 3, hd: 3, yaw: park.yaw, drivable: false, surface: 'wood' });
    for (const [x, z] of [
      [-2.6, -2.6],
      [2.6, -2.6],
      [-2.6, 2.6],
      [2.6, 2.6],
    ])
      kit.circleCol(park, -11 + x, -30 + z, 0.22);
    kit.bench(park, -11, -32, 0, 'Pavilion bench');
    kit.bench(park, -11, -28, Math.PI, 'Pavilion bench');
    // stepping stones, paths, hydrangeas, maples
    for (let k = 0; k < 8; k++) kit.add(tpl([part(cyl(0.5, 0.55, 0.2, 7), '#b9b6ad', M(0, 0.05, 0))]), park, -3 + k * 0.2, 0, -12 - k * 2.2);
    for (let k = 0; k < Math.round(40 * dens); k++) {
      const a = (k / 40) * Math.PI * 2;
      const lx = Math.cos(a) * (14 + rnd() * 8);
      const lz = -30 + Math.sin(a) * (12 + rnd() * 5);
      if (Math.abs(lx) > 24 || lz > -12 || lz < -48) continue;
      const w = kit.w(park, lx, lz);
      if (Math.hypot(w.x - pond.x, w.z - pond.z) < pond.r + 1.5 || Math.hypot(w.x - pv.x, w.z - pv.z) < 5) continue;
      lit.add(hydr[k % hydr.length], M(w.x, 0, w.z, rnd() * 6, 1 + rnd() * 0.4));
    }
    const tr: { x: number; y: number; z: number }[] = [];
    for (const [lx, lz] of [
      [-20, -44],
      [20, -44],
      [22, -18],
      [-22, -16],
      [0, -46],
    ]) {
      const w = kit.w(park, lx, lz);
      tr.push({ x: w.x, y: 0, z: w.z });
      kit.treeCol(w.x, w.z, 0.4);
    }
    addTrees(lit, 'maple', tr, rnd, 1);
    kit.npc(park, 4, -21.5, Math.PI, 'idle', 'Mr. Ikeda', ['The koi come up when it rains. They think it’s dinner.', 'Rest in the pavilion — rain on that roof is better than any music.']);
    atlas.quad(hsign('紫陽花公園 · AJISAI PARK', '#fff6e3', '#5e7a58'), kit.L(park, -10.5, 2.2, -0.2, 0), 3.4, 0.82, false, true);
    kit.add(tpl([part(box(0.15, 1.8, 0.15), '#3f4a55', M(0, 0.9, 0))]), park, -10.5, 0, -0.35);
    kit.locations.push({ id: 'ajisai-park', name: 'Ajisai Park', nameJa: '紫陽花公園', kind: 'rest', ...kit.w(park, 0, -24), r: 26, blurb: 'Hydrangeas, a koi pond and a pavilion to sit out the rain. Rest here.' });
  }

  // Tram line (south-west street): reservation, stop and a running tram
  const tramLat = hw + 1.9;
  const tram = { mesh: null as THREE.Group | null, s: 0, dir: 1, wait: 4, a: 0, b: 0 };
  {
    const a = Math.min(tramF0, tramF1);
    const b = Math.max(tramF0, tramF1);
    // rails + a grass strip between them
    for (const off of [-0.72, 0.72]) {
      const l = tramLat + off;
      ds.addGeom(track.ribbon(l - 0.06, l + 0.06, 0.2, 1, a, b), '#9aa0a8');
    }
    ds.addGeom(track.ribbon(tramLat - 0.6, tramLat + 0.6, 0.165, 1, a, b), '#6f8a62');
    // stop: platform + shelter
    const fs = (a + b) / 2;
    const st = kit.site(0, fs, 1, 3.6);
    kit.add(tpl([part(box(14, 0.3, 1.8), '#b9b6ad', M(0, 0.3, 0))]), st, 0, 0, -0.6);
    const sh: THREE.BufferGeometry[] = [part(box(6, 0.15, 2), '#3f5f5c', M(0, 2.9, -0.8, 0, 1, 1, 1, 0.08))];
    for (const x of [-2.8, 2.8]) sh.push(part(box(0.12, 2.8, 0.12), '#3f5f5c', M(x, 1.5, -1.6)));
    sh.push(part(box(5.8, 1.6, 0.06), '#c9d8dc', M(0, 1.6, -1.65)));
    kit.add(tpl(sh), st, 0, 0, 0);
    for (const x of [-2.8, 2.8]) kit.circleCol(st, x, -1.6, 0.15);
    kit.boxCol(st, 0, -1.65, 2.9, 0.08, 0, 'fence');
    kit.bench(st, 0, -1.2, 0, 'Tram stop bench');
    atlas.quad(hsign('瑞穂町 · MIZUHO-CHO', '#ffffff', '#3f5f5c'), kit.L(st, 0, 3.4, -0.8, 0), 3.4, 0.82, false, true);
    kit.npc(st, 2.2, -0.4, 0, 'idle', 'Conductor Kawabe', ['Mizuho-chō stop! Mind the gap — and the puddles.', 'The tram rolls up and down this street all day, just like me.']);
    kit.npc(st, -3.4, -0.5, 0.3, 'idle');
    kit.locations.push({ id: 'mizuho-tram', name: 'Mizuho-chō Tram Stop', nameJa: '瑞穂町電停', kind: 'landmark', x: st.x, y: st.y, z: st.z, r: 18, blurb: 'A one-car tram rattles along its own lane here, rain or shine.' });
    // the tram itself: body (lit) + windows (glow), two draw calls
    const body: THREE.BufferGeometry[] = [part(box(2.4, 2.2, 11), '#5f8f8a', M(0, 1.5, 0)), part(box(2.45, 0.9, 11.05), '#e3ddd0', M(0, 2.3, 0)), part(box(2.2, 0.35, 10.6), '#45505b', M(0, 2.85, 0)), part(box(0.3, 0.8, 0.3), '#2b2a2e', M(0, 3.3, 0)), part(box(2.2, 0.4, 10), '#2b2a2e', M(0, 0.3, 0))];
    const win: THREE.BufferGeometry[] = [];
    for (const sx of [-1, 1]) for (let k = -4; k <= 4; k++) win.push(part(box(0.05, 0.6, 0.9), '#ffe2a8', M(sx * 1.24, 2.3, k * 1.15)));
    for (const sz of [-1, 1]) win.push(part(box(1.6, 0.6, 0.05), '#ffe2a8', M(0, 2.3, sz * 5.53)));
    const g = new THREE.Group();
    const bm = new THREE.Mesh(tplGeometry(tpl(body)), VC_MAT);
    bm.castShadow = true;
    const wm = new THREE.Mesh(tplGeometry(tpl(win)), GLOW_MAT);
    g.add(bm, wm);
    g.name = 'tram';
    group.add(g);
    tram.mesh = g;
    tram.a = a * L + 8;
    tram.b = b * L - 8;
    tram.s = tram.a;
  }

  // Kame-no-yu bathhouse (inner side of the tram street)
  const sento = roadSite(-100, -350, 0);
  {
    const zc = -(PW + 0.6) - 7;
    streets.occupy(sento, -9, 9, zc - 8, -(PW + 0.4));
    const p: THREE.BufferGeometry[] = [part(box(16, 6, 13), '#d9d4c8', M(0, 3, 0)), part(box(16.2, 1.2, 13.2), '#4a3a30', M(0, 0.6, 0)), part(hipRoof(18, 15, 4.2), '#45505b', M(0, 6, 0)), part(box(6, 2.4, 0.2), '#4a3a30', M(0, 1.2, 6.55))];
    p.push(part(cyl(0.9, 1.2, 22, 8), '#9a5a48', M(5.5, 11, -4)));
    p.push(part(gableRoof(4, 2, 1.2), '#45505b', M(0, 3.6, 6.9)));
    kit.add(tpl(p), sento, 0, 0, zc);
    kit.addGlow(tpl([part(box(5, 0.9, 0.05), '#1f3d6b', M(0, 2.0, 6.62)), part(box(3, 1.2, 0.05), '#ffcf8a', M(-5, 3.2, 6.55))]), sento, 0, 0, zc);
    kit.boxCol(sento, 0, zc, 8, 6.5);
    atlas.quad(vsign('ゆ', '#ffffff', '#1f3d6b'), kit.L(sento, 6.6, 3.6, zc + 6.7, 0), 0.6, 2.4, false, true);
    atlas.quad(hsign('亀の湯 · KAME-NO-YU', '#fff6e3', '#4a3a30'), kit.L(sento, 0, 4.4, zc + 6.66, 0), 4.2, 1.0);
    kit.npc(sento, -2.6, -PW + 1.2, 0, 'idle', 'Kame-san', ['Kame-no-yu has had the same blue tiles since 1932.', 'A hot bath on a rainy day — that’s all the happiness anyone needs.']);
    kit.locations.push({ id: 'kame-no-yu', name: 'Kame-no-yu Bathhouse', nameJa: '亀の湯', kind: 'landmark', ...kit.w(sento, 0, zc), r: 18, blurb: 'An old public bathhouse with a brick chimney. Steam on rainy mornings.' });
  }

  // Bridges: Megane-bashi (double stone arch) + Taiko-bashi (red drum bridge)
  const bridgeDeco = (c: { x: number; z: number }, canalHalf: number, red: boolean) => {
    const n = near(c.x, c.z);
    const fr = track.frameAt(n.frac);
    const head = Math.atan2(fr.t.x, fr.t.z);
    const span = canalHalf + 1.5;
    const p: THREE.BufferGeometry[] = [];
    const W = hw + PW + 0.6;
    // piers + arch rings + spandrels on both faces (local X = across, Z = along road)
    const arches = red ? [0] : [-span / 2, span / 2];
    const ar = red ? span * 0.85 : span / 2 - 0.4;
    const sy = red ? 0.35 : 0.55;
    for (const az of arches) {
      for (const sx of [-1, 1]) p.push(part(new THREE.TorusGeometry(ar, 0.45, 4, 10, Math.PI), red ? '#e2553e' : '#8e8a80', M(sx * W, -1.6, az, Math.PI / 2, 1, sy, 1)));
    }
    if (!red) p.push(part(box(W * 2, 2.2, 1.4), '#8e8a80', M(0, -0.5, 0)));
    for (const sz of [-1, 1]) p.push(part(box(W * 2 + 0.4, 3.2, 3), '#8e8a80', M(0, -0.9, sz * (span + 1.2))));
    lit.add(tpl(p), M(fr.p.x, 0, fr.p.z, head));
    const dl = (span + 3) / L;
    sweepPieces(ds, track, [new THREE.Vector2(-W, -0.05), new THREE.Vector2(-W, -0.9), new THREE.Vector2(W, -0.9), new THREE.Vector2(W, -0.05)], n.frac - dl, n.frac + dl, red ? '#6b4a36' : '#8e8a80', false, 120, 1);
    if (red) {
      // vermilion railing posts along the hump
      for (let k = -7; k <= 7; k++) {
        const f = n.frac + (k * 2.6) / L;
        const ff = track.frameAt(f);
        for (const sx of [-1, 1]) {
          const l = sx * (hw + PW - 0.05);
          lit.add(tpl([part(box(0.22, 1.5, 0.22), '#e2553e', M(0, 0.75, 0)), part(box(0.3, 0.12, 2.6), '#e2553e', M(0, 1.45, 0))]), M(ff.p.x + ff.r.x * l, ff.p.y + 0.15, ff.p.z + ff.r.z * l, Math.atan2(ff.t.x, ff.t.z)));
        }
      }
    }
    return { x: fr.p.x, y: fr.p.y, z: fr.p.z };
  };
  const mb = bridgeDeco(megane, CA.hw, false);
  const tb = bridgeDeco(taiko, CC.hw, true);
  kit.locations.push({ id: 'megane-bashi', name: 'Megane-bashi', nameJa: '眼鏡橋', kind: 'bridge', x: mb.x, y: mb.y, z: mb.z, r: 26, blurb: 'A double-arched stone bridge. On a calm day its reflection makes a pair of spectacles.' });
  kit.locations.push({ id: 'taiko-bashi', name: 'Taiko-bashi', nameJa: '太鼓橋', kind: 'bridge', x: tb.x, y: tb.y, z: tb.z, r: 26, blurb: 'The red drum bridge over the west canal. Hold your line over the hump.' });

  // ── Pavements, kerbs, parapets ────────────────────────────────────────
  streets.build(ds);

  // ── Canals: water, granite walls, canal-side warehouses ──────────────
  {
    const waterBox = (x0: number, x1: number, z0: number, z1: number) => groundB.add(tpl([part(box(x1 - x0, 0.4, z1 - z0), '#4f6f73', M(0, -1.4, 0))]), M((x0 + x1) / 2, 0, (z0 + z1) / 2));
    waterBox(CB.x0, CB.x1, CB.z - CB.hw, CB.z + CB.hw);
    waterBox(CA.x - CA.hw, CA.x + CA.hw, -760, CA.z1);
    waterBox(-760, CC.x1, CC.z - CC.hw, CC.z + CC.hw);
    const wallX = (x0: number, x1: number, z: number) => groundB.add(tpl([part(box(x1 - x0, 2.6, 0.6), '#8e8a80', M(0, -1.05, 0))]), M((x0 + x1) / 2, 0, z));
    const wallZ = (z0: number, z1: number, x: number) => groundB.add(tpl([part(box(0.6, 2.6, z1 - z0), '#8e8a80', M(0, -1.05, 0))]), M(x, 0, (z0 + z1) / 2));
    wallX(CB.x0, CA.x + CA.hw, CB.z + CB.hw);
    wallX(CB.x0, CA.x - CA.hw, CB.z - CB.hw);
    wallZ(CB.z - CB.hw, CB.z + CB.hw, CB.x0);
    wallZ(-760, CA.z1, CA.x + CA.hw);
    wallZ(CC.z + CC.hw, CB.z - CB.hw, CA.x - CA.hw);
    wallZ(-760, CC.z - CC.hw, CA.x - CA.hw);
    wallX(-760, CA.x - CA.hw, CC.z + CC.hw);
    wallX(-760, CA.x - CA.hw, CC.z - CC.hw);
    // land slabs around the canals (top just under zero)
    const slab = (x0: number, x1: number, z0: number, z1: number) => groundB.add(tpl([part(box(x1 - x0, 1, z1 - z0), '#6f766f', M(0, -0.53, 0))]), M((x0 + x1) / 2, 0, (z0 + z1) / 2));
    slab(-760, 760, CB.z + CB.hw, 760);
    slab(-760, CB.x0, CB.z - CB.hw, CB.z + CB.hw);
    slab(-760, CA.x - CA.hw, CC.z + CC.hw, CB.z - CB.hw);
    slab(CA.x + CA.hw, 760, -760, CB.z + CB.hw);
    slab(-760, CA.x - CA.hw, -760, CC.z - CC.hw);
    // canal railings (posts) along open canal edges away from the roads
    const post = tpl([part(box(0.18, 1.0, 0.18), '#5a5f63', M(0, 0.5, 0)), part(box(0.1, 0.08, 3), '#5a5f63', M(0, 0.95, 0))]);
    for (let z = -740; z < CB.z - CB.hw - 3; z += 3) {
      if (Math.abs(z - CC.z) < CC.hw + 2) continue;
      for (const x of [CA.x - CA.hw - 0.2, CA.x + CA.hw + 0.2]) {
        const n = near(x, z);
        if (n.dist < hw + PW + 4) continue;
        lit.add(post, M(x, 0, z));
      }
    }
    // warehouses along the south bank of the canal road (their backs make the far shore)
    const kuraT = (w: number, d: number, h: number, wall: string, roof: string) => tpl([part(box(w, h + 2, d), wall, M(0, h / 2 - 1, 0)), part(box(w + 0.1, 1.6, d + 0.1), '#3f4a55', M(0, 0.4, 0)), part(gableRoof(w + 0.8, d + 0.9, 2.2), roof, M(0, h, 0))]);
    for (let x = CB.x0 + 6; x < CA.x - CA.hw - 4; x += 13) {
      const d = 11;
      const inQuay = x + 6 > qx0 - 1 && x - 6 < qx1;
      const z = inQuay ? qz0 - d / 2 - 0.4 : CB.z - CB.hw - d / 2 - 0.2;
      if (x > fbX - 9 && x < fbX + 9 && !inQuay) continue;
      const h = 6 + rnd() * 3;
      lit.add(kuraT(12, d, h, rnd() < 0.5 ? '#9a5a48' : '#e3ddd0', ROOF_COLS[Math.floor(rnd() * ROOF_COLS.length)]), M(x, 0, z));
      for (let k = -1; k <= 1; k++) {
        const m = M(x + k * 3.6, h - 2, z + d / 2 + 0.06, 0, 1.1, 1.2, 1);
        if (rnd() < 0.6) glow.add(winQuad, m, WIN[k + 1]);
        else lit.add(winQuad, m, '#3a4058');
      }
      kit.colliders.push({ kind: 'box', x, z, hw: 6, hd: d / 2, yaw: 0, tag: 'building' });
      streets.occupyWorld(x, z, 6.5, d / 2 + 0.5, 0);
    }
    // willows + lamps on the promenade
    const pts: { x: number; z: number }[] = [];
    for (let x = CB.x0 + 8; x < CA.x - 4; x += 17) if (Math.abs(x - fbX) > 5) pts.push({ x, z: CB.z + CB.hw + 2.2 });
    for (const p of pts) {
      lit.add(willow, M(p.x, 0.15, p.z, rnd() * 6, 0.9 + rnd() * 0.3));
      kit.treeCol(p.x, p.z, 0.4);
    }
    for (let x = CB.x0 + 16; x < CA.x - 4; x += 17) {
      if (Math.abs(x - fbX) < 4) continue;
      const z = CB.z + CB.hw + 2.4;
      lit.add(tpl([part(cyl(0.08, 0.12, 4.2, 6), '#2b2a2e', M(0, 2.1, 0)), part(cone(0.42, 0.5, 6), '#2b2a2e', M(0, 4.9, 0))]), M(x, 0.15, z));
      lamps.add(tpl([part(box(0.42, 0.5, 0.42), '#ffd49a', M(0, 4.45, 0))]), M(x, 0.15, z));
      kit.colliders.push({ kind: 'circle', x, z, r: 0.2, tag: 'small' });
    }
    for (const x of [-180, -60, 20]) {
      const s = kit.freeSite(x, 0.15, CB.z + CB.hw + 1.5, Math.PI);
      kit.bench(s, 0, 0, 0, 'Canal bench');
    }
  }

  // ── Buildings: low old-town rows (2–4 storeys) + blocks behind ─────────
  const awnTeal = tpl([part(box(1, 0.12, 1.2), '#3f5f5c', M(0, 0, 0, 0, 1, 1, 1, 0.22))]);
  const awnBrown = tpl([part(box(1, 0.12, 1.2), '#6b4a36', M(0, 0, 0, 0, 1, 1, 1, 0.22))]);
  const house = (x: number, z: number, yaw: number, c: number, a: number, h: number, side: Side, baseY: number, front: boolean) => {
    const style = rnd();
    const wall = style < 0.3 ? '#d9d4c8' : style < 0.55 ? '#9a5a48' : style < 0.75 ? '#5f8f8a' : WALL_COLS[Math.floor(rnd() * WALL_COLS.length)];
    const roof = ROOF_COLS[Math.floor(rnd() * ROOF_COLS.length)];
    const p: THREE.BufferGeometry[] = [];
    p.push(part(box(c, h + 4, a), wall, M(0, (h + 4) / 2 - 4, 0)));
    p.push(part(box(c + 0.1, 1.2, a + 0.1), style < 0.3 ? '#4a3a30' : '#5a5f63', M(0, 0.6, 0)));
    if (style < 0.75) p.push(part(gableRoof(a + 0.8, c + 0.9, Math.min(3, c * 0.25)), roof, M(0, h, 0, Math.PI / 2)));
    else p.push(part(box(c + 0.6, 0.6, a + 0.6), '#d9d4c8', M(0, h + 0.3, 0)));
    lit.add(tpl(p), M(x, baseY, z, yaw));
    if (!front) return;
    const fm = M(x, baseY, z, yaw).multiply(M(0, 0, 0, (side * Math.PI) / 2));
    // windows (warm) per floor, shop front on the ground floor
    const floors = Math.max(1, Math.floor((h - 3.2) / 3));
    const cols = THREE.MathUtils.clamp(Math.round(a / 3.2), 1, 4);
    for (let fl = 0; fl < floors; fl++) {
      for (let ci = 0; ci < cols; ci++) {
        const lx = cols === 1 ? 0 : -a * 0.32 + (ci / (cols - 1)) * a * 0.64;
        const m = fm.clone().multiply(M(lx, 4.4 + fl * 3, c / 2 + 0.06, 0, 1.1, 1.3, 1));
        if (rnd() < 0.55) glow.add(winQuad, m, WIN[Math.floor(rnd() * WIN.length)]);
        else lit.add(winQuad, m, '#3a4058');
      }
    }
    if (rnd() < 0.7) glow.add(winQuad, fm.clone().multiply(M(0, 1.4, c / 2 + 0.07, 0, a * 0.55, 1.5, 1)), rnd() < 0.5 ? '#f2c98a' : '#e8b878');
    lit.add(rnd() < 0.5 ? awnTeal : awnBrown, fm.clone().multiply(M(0, 2.8, c / 2 + 0.55, 0, a * 0.85, 1, 1)));
    if (rnd() < 0.4) {
      const t = SHOP_SIGNS[Math.floor(rnd() * SHOP_SIGNS.length)];
      atlas.quad(vsign(t, '#fff6e3', '#3f4a55'), fm.clone().multiply(M((rnd() < 0.5 ? -1 : 1) * (a / 2 - 0.8), 4.6, c / 2 + 0.7, Math.PI / 2)), 0.6, 2.4, false, true);
    }
  };
  for (const side of [-1, 1] as Side[]) {
    let s = 0;
    while (s < L - 6) {
      const a = 7 + rnd() * 6;
      const f = (s + a / 2) / L;
      s += a + 0.3;
      if (streets.o.open?.(f, side) || onBridge(f)) continue;
      if (side === -1 && inRange(f, promF0, promF1)) continue;
      const fr = track.frameAt(f);
      const pw = streets.pw(f, side);
      let c = 9 + rnd() * 5;
      let aa = a;
      for (let tries = 0; tries < 2; tries++) {
        const lat = side * (hw + pw + 0.6 + c / 2);
        const x = fr.p.x + fr.r.x * lat;
        const z = fr.p.z + fr.r.z * lat;
        const yaw = Math.atan2(fr.t.x, fr.t.z);
        if (streets.free(x, z, c / 2, aa / 2, yaw, 0.35) && !water(x, z)) {
          const h = 6 + rnd() * 6 + (rnd() < 0.12 ? 4 : 0);
          house(x, z, yaw, c, aa, h, side, fr.p.y, true);
          kit.colliders.push({ kind: 'box', x, z, hw: c / 2, hd: aa / 2, yaw, tag: 'building' });
          streets.occupyWorld(x, z, c / 2, aa / 2, yaw);
          break;
        }
        c = 7;
        aa = Math.min(a, 5.5);
      }
    }
  }
  // blocks behind (low roofs, a few taller old offices)
  {
    const cell = 30;
    const maxBack = Math.round(260 * dens);
    let n = 0;
    for (let gx = -18; gx <= 18 && n < maxBack; gx++) {
      for (let gz = -18; gz <= 18 && n < maxBack; gz++) {
        const x = gx * cell + (rnd() - 0.5) * 8 - 60;
        const z = gz * cell + (rnd() - 0.5) * 8 - 190;
        if (Math.hypot(x + 70, z + 190) > 600) continue;
        const nr = near(x, z);
        if (nr.dist < hw + PW + 14) continue;
        if (H(x, z) > 0.05) continue; // keep Kasumi Hill green
        const c = 10 + rnd() * 9;
        const a = 10 + rnd() * 9;
        const yaw = 0.08;
        let wet = false;
        for (const [dx, dz] of [
          [0, 0],
          [c / 2 + 1, a / 2 + 1],
          [-c / 2 - 1, a / 2 + 1],
          [c / 2 + 1, -a / 2 - 1],
          [-c / 2 - 1, -a / 2 - 1],
        ])
          if (water(x + dx, z + dz)) wet = true;
        if (wet || !streets.free(x, z, c / 2, a / 2, yaw, 1)) continue;
        const h = rnd() < 0.08 ? 16 + rnd() * 8 : 5 + rnd() * 7;
        house(x, z, yaw, c, a, h, 1, 0, false);
        if (rnd() < 0.5) glow.add(winQuad, M(x, 4 + rnd() * 2, z, yaw).multiply(M((rnd() - 0.5) * c * 0.5, 0, a / 2 + 0.06, 0, 1.2, 1.2, 1)), WIN[n % WIN.length]);
        streets.occupyWorld(x, z, c / 2, a / 2, yaw);
        if (nr.dist < 70) kit.colliders.push({ kind: 'box', x, z, hw: c / 2, hd: a / 2, yaw, tag: 'building' });
        n++;
      }
    }
  }

  // ── Kasumi Hill: green slopes, trees, hydrangeas ──────────────────────
  heightPatch(groundB, H, 150, -420, 470, 80, 5, (x, z, h, slope, out) => {
    out.set('#6f8f62').lerp(new THREE.Color('#5e7a58'), THREE.MathUtils.clamp(slope * 2, 0, 1));
    if (h < 0.4) out.lerp(new THREE.Color('#6f766f'), 0.6);
    if (((Math.floor(x / 7) * 3 + Math.floor(z / 7)) & 3) === 0) out.multiplyScalar(0.94);
  });
  {
    const trees: { x: number; y: number; z: number }[] = [];
    const maples: { x: number; y: number; z: number }[] = [];
    for (let k = 0; k < Math.round(160 * dens); k++) {
      const x = 170 + rnd() * 290;
      const z = -380 + rnd() * 440;
      const h = H(x, z);
      if (h < 0.6) continue;
      const n = near(x, z);
      if (n.dist < hw + PW + 2.5 || !streets.free(x, z, 0.8, 0.8, 0, 0.3)) continue;
      (rnd() < 0.3 ? maples : trees).push({ x, y: h, z });
      if (n.dist < hw + 40) kit.treeCol(x, z, 0.45);
    }
    addTrees(lit, 'broadleaf', trees, rnd, 1.05);
    addTrees(lit, 'maple', maples, rnd, 1);
    for (let k = 0; k < Math.round(70 * dens); k++) {
      const x = 170 + rnd() * 290;
      const z = -380 + rnd() * 440;
      const h = H(x, z);
      const n = near(x, z);
      if (h < 0.3 || n.dist < hw + PW + 1 || n.dist > hw + 30) continue;
      if (!streets.free(x, z, 0.6, 0.6, 0, 0.2)) continue;
      lit.add(hydr[k % hydr.length], M(x, h, z, rnd() * 6, 0.9 + rnd() * 0.5));
    }
  }

  // ── Street lamps (old lantern tops), puddles, umbrella figures ────────
  {
    const pole = tpl([part(cyl(0.08, 0.12, 4.6, 6), '#2b2a2e', M(0, 2.3, 0)), part(cone(0.4, 0.45, 6), '#2b2a2e', M(0, 5.25, 0))]);
    const head = tpl([part(box(0.42, 0.5, 0.42), '#ffd49a', M(0, 4.8, 0))]);
    const step = Math.max(1, Math.round(24 / (L / track.count)));
    for (const side of [-1, 1] as Side[]) {
      for (let i = side > 0 ? 0 : step >> 1; i < track.count; i += step) {
        const f = i / track.count;
        if (streets.inGap(f, side) || onBridge(f)) continue;
        if (side === -1 && inRange(f, promF0, promF1)) continue;
        if (side === 1 && onTram(f)) continue;
        const smp = track.samples[i];
        const lat = side * (hw + 1.05);
        const x = smp.p.x + smp.r.x * lat;
        const z = smp.p.z + smp.r.z * lat;
        lit.add(pole, M(x, smp.p.y + 0.15, z));
        lamps.add(head, M(x, smp.p.y + 0.15, z));
        kit.colliders.push({ kind: 'circle', x, z, r: 0.2, tag: 'small' });
      }
    }
    // puddles on the pavements (dark glossy patches)
    const pud = tpl([part(cyl(1, 1, 0.02, 9), '#5d6466', M(0, 0, 0, 0, 1, 1, 0.6))]);
    for (let k = 0; k < Math.round(60 * dens); k++) {
      const f = rnd();
      const side = (rnd() < 0.5 ? -1 : 1) as Side;
      if (streets.inGap(f, side)) continue;
      const fr = track.frameAt(f);
      const lat = side * (hw + 0.6 + rnd() * (streets.pw(f, side) - 1.2));
      ds.add(pud, M(fr.p.x + fr.r.x * lat, fr.p.y + 0.16, fr.p.z + fr.r.z * lat, rnd() * 3, 0.6 + rnd() * 0.9));
    }
  }

  // ── Distant misty hills + low clouds ──────────────────────────────────
  const far = new ChunkBatch(1200, undefined, { castShadow: false, receiveShadow: false, name: 'hills' });
  mountainRing(far, rnd, 760, 1000, 30, 50, 140, ['#7d8f8a', '#8c9a9a', '#9aa5ad']);
  const clouds = cloudLayer(18, rnd, cloudRing(q).radius * 0.8, cloudRing(q).height * 0.7);
  group.add(clouds.group);

  // ── Steam over the yatai (one instanced mesh, animated) ───────────────
  const puffGeo = tplGeometry(tpl([part(blob(0.35, 0, 5, 0.2), '#eef0f0')]));
  const puffs = new THREE.InstancedMesh(puffGeo, VC_MAT, steam.length);
  puffs.castShadow = false;
  puffs.frustumCulled = false;
  puffs.name = 'steam';
  puffs.visible = false;
  group.add(puffs);
  const pm = new THREE.Matrix4();
  const pq = new THREE.Quaternion();
  const pv = new THREE.Vector3();
  const ps = new THREE.Vector3();

  // ── Activities ─────────────────────────────────────────────────────────
  const vw = kit.w(view, 0, -4 - DD / 2);
  const ck = kit.w(clock, 0, -6);
  const activities: ActivityDef[] = [
    roadTrial(track, 'canal-run', 'Kawabata Canal Run', 'From the corner store along the canal promenade to the foot of Kasumi Hill.', F(-470, -30), F(190, 48), 5, { avg: 18, reward: 600 }),
    roadTrial(track, 'kasumi-climb', 'Kasumi Hill Climb', 'Over Kasumi Hill, down past the fuel station and across Megane-bashi.', F(195, 46), F(60, -428), 6, { avg: 18, reward: 750 }),
    slalom(kit, yard, 'cobble-slalom', 'Wet Cobble Slalom', 'Weave the cones across the rain-slick cobbles of Kura-machi yard.', -9, -16, 16, 6, { par: 15, reward: 500 }),
    { kind: 'photo', id: 'clock-rain', name: 'Clock in the Rain', desc: 'Photograph the clock tower from its square.', x: ck.x, y: clock.y, z: ck.z, r: 14, reward: 350 },
    { kind: 'photo', id: 'kasumi-sunset', name: 'Golden Canals', desc: 'Take a photo from Kasumi Hill Lookout at sunset.', x: vw.x, y: view.y, z: vw.z, r: 12, time: 'sunset', reward: 550 },
    { kind: 'photo', id: 'megane-photo', name: 'Spectacles Bridge', desc: 'Photograph Megane-bashi from the road.', x: mb.x, y: mb.y, z: mb.z, r: 26, time: 'day', reward: 300 },
    { kind: 'delivery', id: 'melon-pan', name: 'Melon Pan Run', desc: 'Shiori at Kura Café wants a box of melon pan from Machikado Store. Collect it on foot and bring it over.', from: 'machikado-store-counter', to: 'kura-cafe-counter', limit: 200, reward: 500 },
    { kind: 'delivery', id: 'umbrella-return', name: 'Umbrella Return', desc: 'Mrs. Machida wants her umbrella back from the yatai oyaji. Take her note to the hidden quay.', from: 'machikado-store-counter', to: 'yatai-counter', limit: 300, reward: 600 },
  ];

  // ── Secrets (road charms), all on foot ─────────────────────────────────
  const secrets: SecretDef[] = [];
  const padY = (x: number, z: number) => {
    for (const pd of kit.pads) {
      if (pd.r !== undefined) continue;
      const c = Math.cos(pd.yaw ?? 0);
      const s = Math.sin(pd.yaw ?? 0);
      const dx = x - pd.x;
      const dz = z - pd.z;
      if (Math.abs(dx * c - dz * s) <= (pd.hw ?? 0) && Math.abs(dx * s + dz * c) <= (pd.hd ?? 0)) return pd.y;
    }
    return H(x, z);
  };
  const secret = (id: string, x: number, z: number, hint: string) => secrets.push({ id, x, y: padY(x, z), z, hint });
  const sw = (s: Site, lx: number, lz: number) => kit.w(s, lx, lz);
  secret('charm-quay', qx1 - 3.5, qz1 - 2.2, 'At the far end of the yatai quay, by the last mooring post');
  {
    const a = sw(arc, -2.6, arcBack + 1.2);
    secret('charm-arcade', a.x, a.z, 'At the dead end of the arcade, by the umbrella shop');
  }
  {
    const a = sw(park, -13.4, -30);
    secret('charm-pavilion', a.x, a.z, 'Under the pavilion in Ajisai Park');
  }
  {
    const a = sw(clock, 0, -20.6);
    secret('charm-clock', a.x, a.z, 'Behind the clock tower');
  }
  {
    const a = sw(view, 4.8, -4 - DD + 0.9);
    secret('charm-lookout', a.x, a.z, 'In a corner of Kasumi Hill Lookout');
  }
  secret('charm-basin', CB.x0 + 3, CB.z + CB.hw + 1.4, 'At the very end of the canal promenade');

  for (const [id, ja] of [
    ['kappa-motors', 'かっぱモーター'],
    ['shizuku-fuel', 'しずく燃料'],
  ] as const) {
    const l = kit.locations.find((x) => x.id === id);
    if (l) l.nameJa = ja;
  }
  kit.build();
  group.add(ds.build(), glass.build(), lamps.build(), groundB.build(), far.build(), atlas.build());

  let clockT = 0;
  return {
    id: 'rain',
    group,
    tracks: [track],
    roads: [{ track: 0, name: 'Old Canal Loop' }],
    terrainHeight: H,
    pads: kit.pads,
    colliders: kit.colliders,
    offroad: 0,
    barrier: () => true,
    water,
    bounds: { x: -70, z: -190, r: 470 },
    spawn: { track: 0, frac: F(-200, 48) },
    locations: kit.locations,
    interactables: kit.interactables,
    activities,
    secrets,
    npcs: kit.npcs,
    traffic: [{ track: 0, count: Math.round(10 * qs), speed: 10 }],
    interiors: kit.interiors,
    nightGlow: [
      { mat: CLOUD_MAT, day: 0.3, night: 0.03 },
      { mat: kit.glow.material, day: 0.8, night: 1.35 },
      { mat: lampMat, day: 0.7, night: 1.5 },
      { mat: atlas.glowMat, day: 0.85, night: 1.2 },
      { mat: atlas.litMat, day: 0.1, night: 0.5 },
    ],
    roadMats: [roadMat],
    fogScale: 0.85,
    update(dt, t, focus) {
      clouds.update(t, focus);
      // tram: back and forth with pauses at both ends
      if (tram.mesh) {
        if (tram.wait > 0) tram.wait -= dt;
        else {
          tram.s += tram.dir * 7 * dt;
          if (tram.s > tram.b || tram.s < tram.a) {
            tram.s = THREE.MathUtils.clamp(tram.s, tram.a, tram.b);
            tram.dir *= -1;
            tram.wait = 6;
          }
        }
        const fr = track.frameAt(tram.s / L);
        tram.mesh.position.set(fr.p.x + fr.r.x * tramLat, fr.p.y + 0.2, fr.p.z + fr.r.z * tramLat);
        tram.mesh.rotation.y = Math.atan2(fr.t.x, fr.t.z);
      }
      // steam puffs (only when near)
      const dx = focus.x - 72;
      const dz = focus.z - 10;
      if (dx * dx + dz * dz < 160 * 160) {
        for (let i = 0; i < steam.length; i++) {
          const s = steam[i];
          const k = (t * 0.35 + s.ph) % 1;
          pv.set(s.x + Math.sin(t + i) * 0.2 * k, s.y + k * 2.4, s.z);
          const sc = 0.4 + k * 1.1;
          ps.set(sc, sc, sc);
          pm.compose(pv, pq, ps);
          puffs.setMatrixAt(i, pm);
        }
        puffs.instanceMatrix.needsUpdate = true;
        puffs.visible = true;
      } else puffs.visible = false;
      // clock hands
      clockT += dt;
      for (const h of hands) {
        h.matrix.copy(h.userData.base).multiply(M(0, 0, 0, 0, 1, 1, 1, 0, -clockT * Math.PI * 2 * h.userData.rate - 1.1));
      }
    },
  };
}
