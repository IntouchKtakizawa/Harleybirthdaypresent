// Neon City — a compact (~2.2 km) night loop through dense, walled city
// blocks: the neon shopping street Hikari-dōri (konbini, ramen, game centre,
// a hidden lantern alley), a scramble crossing under a big screen, a fuel
// station and bike workshop, the expressway tunnel with a park on its lid,
// the Hoshimi-zaka hill street up to a rooftop car-park lookout, a parking
// rest stop, a fox shrine squeezed between towers and a little police box.
// Ported and compressed from the old 5 km Tokyo world.
import * as THREE from 'three';
import { Track } from '../Track';
import { roadTexture } from '../textures';
import { sweepPieces } from '../props';
import { VC_MAT, VC_MAT_DS, col } from '../../style/lowpoly';
import { ChunkBatch, M, part, tpl, type Tpl } from '../lowpoly/batch';
import { SignAtlas } from '../lowpoly/signs';
import { addStringLights, addTrees, box, cloudLayer, CLOUD_MAT, cone, cyl, glowMaterial, ico, lampHeadTpl, lampPoleTpl, paperLanternTpls, stoneLanternGlow, stoneLanternTpl, toriiTpl } from '../lowpoly/kit';
import { qualityScale, seeded, cloudRing } from '../worlds/common';
import type { Quality } from '../../save';
import type { ActivityDef, BuiltMap, SecretDef } from './types';
import { FRONT, MapKit, type Site } from './places';
import { roadTrial, slalom } from './util';
import { Streets, chamferBox, filletLoop, heightPatch, inRange, plateau, type Side } from './neon/city';

const SIGNS_V = ['ラーメン', 'カラオケ', '居酒屋', '寿司', '喫茶', 'ホテル', 'ゲーム', '焼鳥', '本屋', '映画館', '餃子', '電器', 'ネオン', '夜市', '銭湯', '占い'];
const ALLEY_SIGNS = ['居酒屋', '焼鳥', 'おでん', 'もつ焼', '酒', 'やきとん'];
const SIGNS_H = ['KARAOKE', 'HOTEL LUNA', 'BAR NOVA', 'ARCADE', 'SUSHI', 'NIGHT OWL', 'CAFE 24', 'GYOZA'];
const NEON = ['#ff5fa2', '#45e3ff', '#ffe066', '#7dff8a', '#c58bff', '#ff9a5a', '#ffffff'];
const BLOCK_COLS = ['#8fa7c9', '#c7b8e0', '#a9a3c4', '#e8a7b8', '#6f7d9a', '#b9b3cc', '#9fb8b4', '#d9c3b0'];
const WIN_WARM = ['#ffd98a', '#ffe8b0', '#ffcf86', '#ffc2d6', '#9fe3ff', '#c9b8ff'];

let neonMat: THREE.MeshBasicMaterial | null = null;
const sstep = THREE.MathUtils.smoothstep;

export function build(q: Quality): BuiltMap {
  const rnd = seeded(1207);
  const qs = qualityScale(q);
  const dens = Math.max(0.55, qs);

  // ── Street loop: a city grid with rounded corners; Hoshimi-zaka climbs ──
  const S = 1.15;
  const corners: [number, number][] = [
    [-320, -180],
    [60, -180],
    [60, -60],
    [300, -60],
    [300, 200],
    [-100, 200],
    [-100, 60],
    [-320, 60],
  ].map(([x, z]) => [x * S, z * S] as [number, number]);
  const ridgeZ = 200 * S;
  const hillY = 8;
  const roadY = (x: number, z: number) => (z > 150 * S ? hillY * plateau(x, -88, 62, 152, 312) : 0);
  const pts = filletLoop(corners, 30, 3).map((p) => new THREE.Vector3(p.x, roadY(p.x, p.z), p.z));
  const hw = 5.6;
  const track = new Track(pts, hw, 0.3);
  const group = new THREE.Group();

  const roadMat = new THREE.MeshStandardMaterial({ map: roadTexture('city'), roughness: 0.8, metalness: 0 });
  {
    const road = new THREE.Mesh(track.ribbon(-hw, hw, 0.04, 1 / (hw * 4)), roadMat);
    road.receiveShadow = true;
    road.name = 'road';
    group.add(road);
  }

  const atlas = SignAtlas.forWorld('neon', 2048, 600);
  // Signs: vertical cells first, then the screens, then horizontal cells, so the
  // shelf-packed atlas stays tidy (mixed rows waste space).
  const vsign = (t: string, fg: string, bg = '#1b1a2a', border?: string) => atlas.text(t, fg, bg, { vertical: true, glow: true, border, w: 96, h: 384 });
  const hsign = (t: string, fg: string, bg = '#1b1a2a', border?: string, glowOn = true) => atlas.text(t, fg, bg, { glow: glowOn, border, w: 400, h: 96 });
  SIGNS_V.forEach((t, i) => vsign(t, NEON[i % NEON.length], '#1b1a2a', NEON[i % NEON.length]));
  ALLEY_SIGNS.forEach((t) => vsign(t, '#fff6e3', '#8a1f2a'));
  vsign('ラーメン', '#ffffff', '#c8323c', '#ffe066');
  vsign('ゲームセンター', '#ffe066', '#1b1a2a', '#ffe066');
  vsign('バイク整備', '#ffe066', '#1b1a2a', '#ff9a5a');
  const SCREEN: [string, string, string][] = [
    ['ネオンの街 · NEON CITY', '#ffe066', '#c8323c'],
    ['RIDE SAFE · 安全運転', '#ffffff', '#2c6fd6'],
    ['RAMEN 24H · ラーメン', '#fff6e3', '#e2553e'],
    ['星見坂 ROOFTOP VIEW', '#45e3ff', '#2b1f4a'],
  ];
  const screenRects = SCREEN.map(([t, fg, bg]) => atlas.text(t, fg, bg, { w: 400, h: 228, glow: true }));
  SIGNS_H.forEach((t, i) => hsign(t, NEON[(i + 2) % NEON.length], '#1b1a2a', NEON[(i + 2) % NEON.length]));
  const kit = new MapKit(group, atlas, [track], 600);
  const lit = kit.lit;
  const glow = kit.glow; // GLOW_MAT: windows, lamps
  if (!neonMat) neonMat = glowMaterial();
  const neon = new ChunkBatch(600, neonMat, { castShadow: false, receiveShadow: false, name: 'neon' });
  const ds = new ChunkBatch(600, VC_MAT_DS, { castShadow: false, name: 'streets' });
  const groundB = new ChunkBatch(5000, VC_MAT, { castShadow: false, name: 'ground' });

  const PW = 4; // pavement width
  const streets = new Streets(track, kit, {
    pave: PW,
    kerb: 0.15,
    paveColor: '#a9a4b8',
    kerbColor: '#d9d3cb',
    wallColor: '#5d5a72',
    wallH: () => 0.55, // a low plinth: building fronts stand right behind it
    surface: 'concrete',
    padStep: 4,
  });
  const near = (x: number, z: number) => streets.near(x, z);
  const F = (x: number, z: number) => near(x, z).frac;
  const roadSite = (x: number, z: number, setback: number) => {
    const n = near(x, z);
    return kit.site(0, n.frac, n.side, setback);
  };
  const placeSite = (kind: keyof typeof FRONT, x: number, z: number) => {
    const n = near(x, z);
    return kit.siteFor(kind, 0, n.frac, n.side);
  };

  // Ridge terrain: the ground follows Hoshimi-zaka and falls away (steeply on the north side).
  const H = (x: number, z: number) => {
    if (z < 120 * S) return 0;
    const n = track.nearest(x, z, 3);
    if (!n || n.y < 0.05) return 0;
    const w = n.lateral < 0 ? 18 : 46;
    return Math.max(0, (n.y - 0.35) * (1 - sstep(n.dist, hw + 3, hw + 3 + w)));
  };

  // ── Places ──────────────────────────────────────────────────────────────
  // Hikari-dōri (neon shopping street)
  const store = placeSite('store', -260 * S, -180 * S + 12);
  kit.store(store, 'hikari-mart', 'Hikari Mart', { color: '#45a6ff', nameJa: 'ひかりマート', clerk: 'Mei', lines: ['Irasshaimase! Hot gyoza by the till, cold drinks by the door.', 'Goro in the lantern alley runs out of ice every night. If you are walking that way…'] });
  streets.gapSite(store, -9, 9);
  streets.enclose(store, -9, 9, -12.6, 3.5, '#4f4c63');

  const ramen = placeSite('cafe', -110 * S, -180 * S - 12);
  kit.cafe(ramen, 'tsukimi-ramen', 'Tsukimi Ramen', { nameJa: 'ラーメン 月見', wall: '#f2e6c9', accent: '#c8323c', barista: 'Taishō Ken', lines: ['Irasshai! Tonkotsu, extra garlic, coming right up.', 'Hikari Mart keeps sending me the wrong noodles. If you pass by, could you fetch my order?'], regular: 'Night-shift Noriko', regularLines: ['Best bowl in the city after midnight. Don’t tell the other shops.', 'There’s a lantern alley up the street, behind a red noren. You have to walk in — no bikes.'] });
  streets.gapSite(ramen, -9, 9);
  streets.enclose(ramen, -9, 9, -11.6, 3.5, '#4f4c63');
  {
    const pl = paperLanternTpls('#ff4b3a');
    for (const x of [-7.2, 7.2]) {
      kit.add(pl.post, ramen, x, 0, 3.2, Math.PI / 2);
      kit.addGlow(pl.lan, ramen, x, 0, 3.2, Math.PI / 2);
      kit.circleCol(ramen, x, 3.2, 0.2);
    }
    atlas.quad(vsign('ラーメン', '#ffffff', '#c8323c', '#ffe066'), kit.L(ramen, -6.2, 5.6, -2.3, 0), 1.6, 6.4, true, true);
  }

  // Lantern alley (hidden izakaya lane, on foot only) — opposite side, before the ramen shop
  const alley = roadSite(-185 * S, -180 * S - 12, 0);
  const AL = 36; // lane depth beyond the pavement
  const alleyBack = -(PW + 0.3 + AL);
  {
    streets.gap(alley.frac, alley.side, 2.6);
    streets.occupy(alley, -10, 10, alleyBack - 1, 0);
    kit.pad(alley, -2.4, 2.4, alleyBack, 0.3, 'cobble', false, '#6b5f5a');
    // lane walls (shop fronts) + end wall
    kit.boxCol(alley, -2.75, (alleyBack - PW) / 2, 0.3, -(alleyBack + PW) / 2 + 0.4, 0, 'wall');
    kit.boxCol(alley, 2.75, (alleyBack - PW) / 2, 0.3, -(alleyBack + PW) / 2 + 0.4, 0, 'wall');
    kit.boxCol(alley, 0, alleyBack - 0.3, 3.2, 0.3, 0, 'wall');
    const names = ALLEY_SIGNS;
    const pl = paperLanternTpls('#ff4b3a');
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        const z0 = -(PW + 0.3) - k * 7.2;
        const zc = z0 - 3.6;
        const h = 5.5 + ((k * 3 + (sx > 0 ? 1 : 0)) % 3) * 1.2;
        const p: THREE.BufferGeometry[] = [];
        p.push(part(box(7, h + 3, 7), k % 2 ? '#7a5a48' : '#5e4a40', M(0, (h + 3) / 2 - 3, 0)));
        p.push(part(box(7.6, 0.4, 7.6), '#3a2f2c', M(0, h, 0)));
        p.push(part(box(0.12, 2.3, 6.2), '#3a2f2c', M(-3.52, 1.15, 0))); // shop front frame
        p.push(part(box(0.06, 0.9, 1.6), k % 2 ? '#1f3d6b' : '#8a1f2a', M(-3.6, 2.0, -1.2))); // noren
        p.push(part(box(1.6, 0.1, 6.6), '#3a2f2c', M(-4.2, 2.9, 0, 0, 1, 1, 1, 0, -0.25))); // eave
        lit.add(tpl(p), kit.L(alley, sx * (2.4 + 3.5), 0, zc, sx > 0 ? 0 : Math.PI));
        glow.add(tpl([part(box(0.05, 1.2, 3.2), '#ffcf86', M(-3.58, 1.4, 1.2))]), kit.L(alley, sx * (2.4 + 3.5), 0, zc, sx > 0 ? 0 : Math.PI));
        // red lanterns
        kit.addGlow(tpl([part(cyl(0.32, 0.32, 0.65, 8), '#ff4b3a', M(0, 0, 0)), part(cyl(0.2, 0.2, 0.1, 8), '#2b2a2e', M(0, 0.36, 0))]), alley, sx * 2.25, 2.6, zc + 2.4);
        const t = names[(k + (sx > 0 ? 3 : 0)) % names.length];
        const r = vsign(t, '#fff6e3', '#8a1f2a');
        atlas.quad(r, kit.L(alley, sx * 2.5, 3.6, zc - 1.5, sx > 0 ? -Math.PI / 2 : Math.PI / 2), 0.7, 2.6, true, true);
        if (k % 2 === 0) {
          // stools
          for (let j = 0; j < 3; j++) kit.add(tpl([part(cyl(0.22, 0.2, 0.6, 6), '#c8323c', M(0, 0.3, 0))]), alley, sx * 1.6, 0, zc - 1 + j * 0.9);
          kit.boxCol(alley, sx * 1.6, zc, 0.3, 1.4, 0, 'small');
        }
      }
    }
    // the end: Goro's counter
    const endZ = alleyBack + 2.2;
    lit.add(tpl([part(box(4, 1.05, 0.7), 'woodDark', M(0, 0.53, 0)), part(box(4.2, 0.1, 0.9), 'woodLight', M(0, 1.1, 0)), part(box(1.2, 0.3, 0.5), '#3a3a42', M(1.1, 1.3, 0))]), kit.L(alley, 0, 0, endZ - 0.2));
    glow.add(tpl([part(box(0.9, 0.08, 0.4), '#ff7a3a', M(1.1, 1.47, 0))]), kit.L(alley, 0, 0, endZ - 0.2));
    kit.boxCol(alley, 0, endZ - 0.2, 2, 0.4, 0, 'small');
    kit.interact(alley, 0, endZ + 0.8, { id: 'izakaya-goro-counter', r: 1.8, action: 'shop', label: 'Izakaya Goro counter', locationId: 'chochin-yokocho' });
    kit.npc(alley, -0.4, endZ - 1.2, 0, 'work', 'Master Goro', ['Welcome to Chōchin Yokochō. Six stools, one grill, no hurry.', 'You found us on foot — good. Bikes never see this lane.', 'Bring ice from Hikari Mart and the first skewer is on me.']);
    kit.npc(alley, 1.6, alleyBack + 14, -Math.PI / 2, 'sit', 'Fortune teller Baba', ['Your palm says… long roads, warm bowls, one lucky charm close by.', 'Look at the very end of this lane, down by the crates.']);
    // string of lanterns over the lane
    for (let k = 0; k < 4; k++) addStringLights(neon, kit.L(alley, 0, 0, 0), new THREE.Vector3(-2.4, 4.2, -(PW + 3) - k * 8), new THREE.Vector3(2.4, 4.2, -(PW + 3) - k * 8 - 1), 0.3, 8, ['#ff4b3a', '#ffb26b', '#ffe066']);
    // gate sign over the mouth
    lit.add(tpl([part(box(0.3, 4.6, 0.3), '#3a2f2c', M(-2.5, 2.3, 0)), part(box(0.3, 4.6, 0.3), '#3a2f2c', M(2.5, 2.3, 0)), part(box(5.6, 0.9, 0.3), '#3a2f2c', M(0, 4.4, 0))]), kit.L(alley, 0, 0, -PW - 0.5));
    atlas.quad(hsign('提灯横丁', '#ffe066', '#3a2f2c'), kit.L(alley, 0, 4.4, -PW - 0.3, 0), 4.8, 1.15, true, true);
    kit.locations.push({ id: 'chochin-yokocho', name: 'Chōchin Yokochō', nameJa: '提灯横丁', kind: 'secret', ...kit.w(alley, 0, alleyBack / 2 - 2), r: 12, blurb: 'A hidden lane of tiny izakaya under red lanterns. Only reachable on foot.', onFootOnly: true });
  }

  // Game centre (enterable arcade) — right side of Hikari-dōri
  const arcade = roadSite(-40 * S, -180 * S + 12, 0);
  {
    const w = 16;
    const d = 12;
    const cz = -(PW + 0.3) - d / 2;
    streets.gap(arcade.frac, arcade.side, w / 2 + 1);
    streets.occupy(arcade, -w / 2 - 1, w / 2 + 1, cz - d / 2 - 1, 0);
    kit.pad(arcade, -w / 2 - 0.6, w / 2 + 0.6, -(PW + 0.35), 0.3, 'concrete', false, '#a9a4b8');
    kit.shell(arcade, { cx: 0, cz, w, d, h: 5.2, wall: '#3d3a52', trim: '#ff5fa2', roof: '#2b2a3a', roofStyle: 'flat', door: 3 });
    // tower above with the big sign
    lit.add(tpl([part(box(w + 0.6, 9, d + 0.6), '#4a4566', M(0, 5.6 + 4.5, cz))]), arcade.m);
    atlas.quad(hsign('GAME CENTER PIXEL', '#45e3ff', '#1b1a2a', '#ff5fa2'), kit.L(arcade, 0, 7.6, cz + d / 2 + 0.45, 0), 12, 2.88, true);
    atlas.quad(vsign('ゲームセンター', '#ffe066', '#1b1a2a', '#ffe066'), kit.L(arcade, w / 2 + 1.0, 9.5, cz + d / 2 - 0.8, 0), 1.9, 7.6, true, true);
    // crane games (glow cabinets) + rhythm machines
    const crane = tpl([part(box(1.3, 0.9, 1.3), '#ff5fa2', M(0, 0.45, 0)), part(box(1.3, 0.25, 1.3), '#ff5fa2', M(0, 2.3, 0))]);
    const craneGlow = tpl([part(box(1.2, 1.2, 1.2), '#bff3ff', M(0, 1.55, 0)), part(ico(0.25, 0), '#ffe066', M(0.2, 1.2, 0.1)), part(ico(0.22, 0), '#7dff8a', M(-0.3, 1.15, -0.2))]);
    for (let k = 0; k < 4; k++) {
      const x = -6 + k * 1.6;
      kit.add(crane, arcade, x, 0, cz + 3.4);
      kit.addGlow(craneGlow, arcade, x, 0, cz + 3.4);
    }
    kit.boxCol(arcade, -3.6, cz + 3.4, 3.3, 0.7, 0, 'small');
    const cab = tpl([part(box(1.0, 1.8, 0.9), '#2b2a3a', M(0, 0.9, 0)), part(box(1.1, 0.25, 1.0), '#c58bff', M(0, 1.9, 0))]);
    const scr = tpl([part(box(0.8, 0.6, 0.05), '#45e3ff', M(0, 1.35, 0.46))]);
    for (let k = 0; k < 5; k++) {
      kit.add(cab, arcade, -6 + k * 1.3, 0, cz - d / 2 + 0.9);
      kit.addGlow(scr, arcade, -6 + k * 1.3, 0, cz - d / 2 + 0.9);
    }
    kit.boxCol(arcade, -3.4, cz - d / 2 + 0.9, 3.4, 0.5, 0, 'small');
    for (let k = 0; k < 3; k++) {
      kit.add(cab, arcade, 6.6, 0, cz - 3 + k * 1.4, -Math.PI / 2);
      kit.addGlow(scr, arcade, 6.6, 0, cz - 3 + k * 1.4, -Math.PI / 2);
    }
    kit.boxCol(arcade, 6.6, cz - 1.6, 0.5, 2.2, 0, 'small');
    kit.vending(arcade, 3.6, cz - d / 2 + 0.8, 0, '#ffe066', 'Gachapon machine');
    kit.interact(arcade, -3.6, cz + 2.3, { id: 'arcade-crane', r: 2.2, action: 'read', label: 'Crane game', lines: ['UFO Catcher · ¥100 a go.', 'The claw grips a fox plushie… and drops it. Classic.'] });
    kit.npc(arcade, -1.5, cz + 1.6, Math.PI, 'idle', 'Yuto', ['I’ve won forty plushies from that crane. Forty! …Okay, four.', 'Somebody dropped a charm behind the rhythm machines on the right. I’m too short to reach it.']);
    kit.npc(arcade, -4.6, cz - d / 2 + 2.0, Math.PI, 'work', 'Rhythm champ Rina');
    kit.locations.push({ id: 'game-center-pixel', name: 'Game Center Pixel', nameJa: 'ゲームセンター ピクセル', kind: 'landmark', ...kit.w(arcade, 0, cz), r: 20, blurb: 'Crane games, rhythm machines and a gachapon wall. Walk in.' });
  }

  // Scramble crossing + big screen on the short street
  const crossF = F(60 * S, -120 * S);
  const screenSite = roadSite(60 * S + 12, -120 * S + 14, 0);
  const screen = { mesh: null as THREE.Mesh | null, rects: [] as ReturnType<SignAtlas['text']>[], k: 0, t: 0 };
  {
    const stripe = tpl([part(box(0.6, 0.02, 3.2), 'white')]);
    for (const df of [-0.006, 0.006]) {
      const fr = track.frameAt(crossF + df);
      const head = Math.atan2(fr.t.x, fr.t.z);
      for (let k = -4; k <= 4; k++) ds.add(stripe, M(fr.p.x + fr.r.x * k * 1.2, fr.p.y + 0.06, fr.p.z + fr.r.z * k * 1.2, head + Math.PI / 2));
    }
    const fr = track.frameAt(crossF);
    const head = Math.atan2(fr.t.x, fr.t.z);
    for (let k = -4; k <= 4; k++) for (const d of [-1, 1]) ds.add(stripe, M(fr.p.x + (fr.r.x * d + fr.t.x) * k * 0.85, fr.p.y + 0.055, fr.p.z + (fr.r.z * d + fr.t.z) * k * 0.85, head + (d * Math.PI) / 4 + Math.PI / 2));
    // signals on four corners
    const sig = tpl([part(cyl(0.09, 0.11, 4.2, 6), '#4c5260', M(0, 2.1, 0)), part(box(0.4, 1.1, 0.35), '#2b2a2e', M(0, 3.9, 0.15))]);
    for (const df of [-0.011, 0.011]) {
      for (const s of [-1, 1] as Side[]) {
        const f2 = track.frameAt(crossF + df);
        const lat = s * (hw + 1.05);
        const x = f2.p.x + f2.r.x * lat;
        const z = f2.p.z + f2.r.z * lat;
        const yaw = Math.atan2(f2.t.x, f2.t.z) + (df < 0 ? 0 : Math.PI);
        lit.add(sig, M(x, f2.p.y + 0.15, z, yaw));
        glow.add(tpl([part(box(0.26, 0.26, 0.05), df < 0 ? '#58ff9a' : '#ff4b3a', M(0, 4.15, 0.34))]), M(x, f2.p.y + 0.15, z, yaw));
        kit.colliders.push({ kind: 'circle', x, z, r: 0.2, tag: 'small' });
      }
    }
    // big screen tower across the crossing
    const s = screenSite;
    const bz = -(PW + 0.5) - 9;
    streets.occupy(s, -10, 10, bz - 9.5, -(PW + 0.4));
    lit.add(tpl([part(chamferBox(0.08), '#4a4566', M(0, -2, 0, 0, 20, 40, 18))]), kit.L(s, 0, 0, bz));
    lit.add(tpl([part(box(14.4, 8.4, 0.8), '#1b1a2a', M(0, 0, 0))]), kit.L(s, 0, 21, bz + 9.2));
    kit.boxCol(s, 0, bz, 10, 9);
    screen.rects = screenRects;
    const geo = new THREE.PlaneGeometry(13.4, 7.6);
    const mesh = new THREE.Mesh(geo, atlas.glowMat);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(kit.L(s, 0, 21, bz + 9.65));
    mesh.name = 'big-screen';
    group.add(mesh);
    screen.mesh = mesh;
    setScreen(mesh, screen.rects[0]);
    const loc = track.frameAt(crossF).p;
    kit.locations.push({ id: 'hikari-crossing', name: 'Hikari Crossing', nameJa: 'ひかり交差点', kind: 'landmark', x: loc.x, y: loc.y, z: loc.z, r: 26, blurb: 'The scramble crossing under the big screen. When the lights go green, everyone walks at once.' });
    // crowd + musician on the corners
    const csR = kit.site(0, crossF, 1, 0);
    const csL = kit.site(0, crossF, -1, 0);
    kit.npc(csR, -6, -2, 0, 'idle', 'Busker Mika', ['I play under the big screen every night. The crossing is my stage.', 'When the lights go green, a thousand people move at once. Try photographing it!']);
    kit.npc(csR, 5, -1.5, 0, 'idle');
    kit.npc(csR, 6.2, -2.4, 0.4, 'idle');
    kit.npc(csL, -5.5, -1.8, 0, 'idle', 'Salaryman Tanaka', ['Last train’s gone… guess I’m walking.', 'The rooftop car park at the top of Hoshimi-zaka — that’s where I go to think.']);
    kit.npc(csL, 6, -2, 0.2, 'idle');
    kit.npc(csL, -7, -2.6, -0.3, 'idle');
  }

  // Fuel + bike workshop on the eastern street
  const fuel = placeSite('fuelStation', 160 * S, -60 * S - 14);
  kit.fuelStation(fuel, 'hoshi-fuel', 'Hoshi Fuel', { brand: 'HOSHI', color: '#2c6fd6', clerk: 'Mr. Hoshino', lines: ['Evening! Hoshi Fuel never sleeps — neither do I, apparently.', 'Heading up Hoshimi-zaka? The rooftop car park at the top has the best skyline in town.'] });
  streets.gapSite(fuel, -13, 13);
  streets.enclose(fuel, -13, 13, -14.6, 2.2, '#4f4c63');

  const works = placeSite('workshop', 235 * S, -60 * S + 14);
  kit.workshop(works, 'neon-moto', 'Neon Moto Works', { mechanic: 'Kaito', lines: ['Neon Moto Works — we tune bikes the way this city likes them: loud and shiny.', 'Brakes first. The crossing gets busy and the taxis stop for nobody.'] });
  streets.gapSite(works, -11, 11);
  streets.enclose(works, -11, 11, -14.6, 3.5, '#4f4c63');
  {
    atlas.quad(vsign('バイク整備', '#ffe066', '#1b1a2a', '#ff9a5a'), kit.L(works, -7.5, 7.2, -3.6, 0), 1.6, 6.4, true, true);
  }

  // Expressway tunnel with a little park on its lid
  const tun0 = F(300 * S, -5 * S);
  const tun1 = F(300 * S, 115 * S);
  const RT = hw + 4.8;
  {
    const prof: THREE.Vector2[] = [];
    for (let k = 0; k <= 10; k++) {
      const a = Math.PI - (k / 10) * Math.PI;
      prof.push(new THREE.Vector2(Math.cos(a) * RT, Math.sin(a) * 7.2 + 0.15));
    }
    sweepPieces(ds, track, prof, tun0, tun1, '#8c87a0', false, 120, 2);
    const lid: THREE.Vector2[] = [];
    for (let k = 0; k <= 8; k++) {
      const a = Math.PI - (k / 8) * Math.PI;
      lid.push(new THREE.Vector2(Math.cos(a) * (RT + 9), Math.sin(a) * 10 - 1.2));
    }
    sweepPieces(ds, track, lid, tun0 + 0.002, tun1 - 0.002, '#5f8a5c', false, 120, 2);
    for (const s of [-1, 1]) glow.addGeom(track.ribbon(s * 2.2 - 0.3, s * 2.2 + 0.3, 7.0, 1, tun0, tun1), '#ffd9a0');
    for (const f of [tun0, tun1]) {
      const fr = track.frameAt(f);
      const head = Math.atan2(fr.t.x, fr.t.z);
      const face: THREE.BufferGeometry[] = [];
      for (const s of [-1, 1]) face.push(part(box(12, 11, 2), '#77728c', M(s * (RT + 6), 5.5, 0)));
      face.push(part(box(RT * 2 + 24, 3.6, 2), '#77728c', M(0, 9.2, 0)));
      face.push(part(box(RT * 2 + 24.4, 0.6, 2.4), '#e2553e', M(0, 11.1, 0)));
      lit.add(tpl(face), M(fr.p.x, fr.p.y, fr.p.z, head));
      atlas.quad(hsign('星見トンネル · TUNNEL', '#ffffff', '#3d5a8a', undefined, false), M(fr.p.x, fr.p.y + 9.2, fr.p.z, head), 8.6, 2.06, false, true);
    }
    const mid = track.frameAt((tun0 + tun1) / 2).p;
    const len = (tun1 - tun0) * track.length;
    streets.occupyWorld(mid.x, mid.z, RT + 12, len / 2 + 3, 0);
    const lidTrees: { x: number; y: number; z: number }[] = [];
    for (let k = 0; k < Math.round(18 * dens); k++) {
      const f = tun0 + 0.004 + (k / 18) * (tun1 - tun0 - 0.008);
      const fr = track.frameAt(f);
      const lat = (rnd() - 0.5) * 2 * (RT + 4);
      const a = Math.acos(THREE.MathUtils.clamp(lat / (RT + 9), -1, 1));
      lidTrees.push({ x: fr.p.x + fr.r.x * lat, y: fr.p.y + Math.sin(a) * 10 - 1.4, z: fr.p.z + fr.r.z * lat });
    }
    addTrees(lit, 'sakura', lidTrees, rnd, 0.9);
    const tm = track.frameAt((tun0 + tun1) / 2).p;
    kit.locations.push({ id: 'hoshimi-tunnel', name: 'Hoshimi Tunnel', nameJa: '星見トンネル', kind: 'tunnel', x: tm.x, y: tm.y, z: tm.z, r: 30, blurb: 'A short expressway tunnel with a cherry-tree park on its lid.' });
  }

  // Hoshimi-zaka: rooftop car-park lookout at the crest (north side)
  const view = placeSite('viewpoint', 90 * S, ridgeZ + 14);
  const DD = 7;
  kit.viewpoint(view, 'rooftop-lookout', 'Rooftop Car Park Lookout', { nameJa: '屋上パーキング展望台', deckDepth: DD, board: ['Rooftop Car Park · 屋上パーキング', 'Level R. The whole neon city below — towers, tunnel and the big screen.', 'Come back at night. Trust us.'] });
  streets.gapSite(view, -8, 8);
  {
    // the car-park building under the deck, down the slope
    const zf = streets.frontLocalZ(view);
    const zb = -4 - DD - 1;
    const hgt = 14;
    const p: THREE.BufferGeometry[] = [];
    p.push(part(box(18.4, hgt, -zb + zf + 0.2), '#6f6a86', M(0, -hgt / 2 - 0.45, (zb + zf) / 2)));
    for (let k = 1; k < 4; k++) p.push(part(box(18.6, 0.35, -zb + zf + 0.4), '#9c97b0', M(0, -k * 3.2 - 0.4, (zb + zf) / 2)));
    lit.add(tpl(p), view.m);
    for (let k = 1; k < 4; k++) glow.add(tpl([part(box(18.7, 0.12, -zb + zf + 0.5), '#bfe8ff', M(0, -k * 3.2 + 0.1, (zb + zf) / 2))]), view.m);
    kit.boxCol(view, 0, (zb + zf) / 2, 9.2, (-zb + zf) / 2 + 0.1, 0, 'building', -0.4);
    // roof-edge walls along the gravel sides
    const wl = zf + 4.4;
    for (const sx of [-1, 1]) {
      lit.add(tpl([part(box(0.3, 1.1, wl), '#9c97b0', M(0, 0.55, 0))]), kit.L(view, sx * 8.15, 0, -4.4 + wl / 2));
      kit.boxCol(view, sx * 8.15, -4.4 + wl / 2, 0.2, wl / 2, 0, 'wall');
    }
    atlas.quad(hsign('P 屋上 · ROOF', '#ffffff', '#2c6fd6', undefined, false), kit.L(view, -7.6, 2.4, 2.5, 0), 2.4, 0.58, false, true);
    streets.occupy(view, -10, 10, -90, zf);
    kit.locations.push({ id: 'hoshimi-zaka', name: 'Hoshimi-zaka', nameJa: '星見坂', kind: 'landmark', ...kit.w(view, 0, 8), r: 40, blurb: 'The hill street that climbs over the city. The name means “star-watching slope”.' });
  }

  // Parking rest stop (west street)
  const rest = placeSite('restArea', -100 * S - 16, 130 * S);
  kit.restArea(rest, 'hoshizora-parking', 'Hoshizora Parking', { nameJa: '星空パーキング', lines: ['We park here to watch the planes blink over the towers.', 'Ride every street once and the whole city map fills in.'] });
  streets.gapSite(rest, -16, 16);
  streets.enclose(rest, -16, 16, -16.6, 2.2, '#4f4c63');

  // Fox shrine squeezed between towers (north street)
  const shrine = placeSite('shrine', -200 * S, 60 * S - 12);
  kit.shrine(shrine, 'neon-inari', 'Neon Inari Shrine', { nameJa: 'ネオン稲荷', keeper: 'Shrine keeper Kiyo', lines: ['The foxes guard this shrine. Ring the bell for a safe ride.', 'Squeezed between two towers since 1890 — the city grew up around us.', 'Something glints behind the hall. The foxes like shiny things.'] });
  streets.gapSite(shrine, -6.2, 6.2);
  streets.enclose(shrine, -6.2, 6.2, -15.6, 4, '#3d3a52');
  {
    // a row of small vermilion torii up the approach + fox statues
    for (let k = 0; k < 3; k++) kit.add(toriiTpl(3.2, 3.6), shrine, 0, 0, -4.6 - k * 1.3);
    for (const sx of [-1, 1]) {
      kit.add(tpl([part(box(0.7, 0.8, 0.7), 'stone', M(0, 0.4, 0)), part(cone(0.32, 0.9, 5), 'white', M(0, 1.2, 0)), part(cone(0.1, 0.35, 4), 'white', M(0.12, 1.75, 0)), part(cone(0.1, 0.35, 4), 'white', M(-0.12, 1.75, 0))]), shrine, sx * 3.6, 0, -6.2);
      kit.circleCol(shrine, sx * 3.6, -6.2, 0.45);
      kit.add(stoneLanternTpl(), shrine, sx * 4.6, 0, -12.5);
      kit.addGlow(stoneLanternGlow(), shrine, sx * 4.6, 0, -12.5);
      kit.circleCol(shrine, sx * 4.6, -12.5, 0.4);
    }
  }

  // Coin parking (slalom pad) + kōban police box on the west street
  const park = roadSite(-320 * S - 20, -40, 0);
  {
    kit.pad(park, -20, 20, -22, 0.4, 'asphalt', true, '#56546a');
    streets.gap(park.frac, park.side, 21.2);
    streets.enclose(park, -20, 20, -22.6, 1.0, '#6f6a86');
    const ln: THREE.BufferGeometry[] = [];
    for (let k = -6; k <= 6; k++) ln.push(part(box(0.12, 0.02, 5), 'lineWhite', M(k * 3, 0.1, -19)));
    ln.push(part(box(39, 0.02, 0.12), 'lineYellow', M(0, 0.1, -16.4)));
    lit.add(tpl(ln), park.m);
    kit.parkedCar(park, -12, -19.4, 0, '#f6f3ea');
    kit.parkedCar(park, -3, -19.4, 0, '#3a3a42');
    kit.parkedCar(park, 6, -19.4, 0, '#ffd866');
    kit.add(tpl([part(box(0.8, 1.5, 0.6), '#d9d3cb', M(0, 0.75, 0)), part(box(0.82, 0.3, 0.62), '#ffd866', M(0, 1.55, 0))]), park, 18.4, 0, -14);
    kit.addGlow(tpl([part(box(0.5, 0.3, 0.05), '#9fe3ff', M(0, 1.1, 0.31))]), park, 18.4, 0, -14);
    kit.boxCol(park, 18.4, -14, 0.45, 0.35, 0, 'small');
    const sign = tpl([part(box(0.25, 6, 0.25), '#4c5260', M(0, 3, 0)), part(box(2.6, 2.6, 0.4), '#ffd866', M(0, 6.6, 0))]);
    kit.add(sign, park, -19, 0, -2.6);
    kit.circleCol(park, -19, -2.6, 0.25);
    atlas.quad(hsign('P 24H', '#2b2a2e', '#ffd866'), kit.L(park, -19, 6.6, -2.38, 0), 2.4, 0.58, true, true);
    kit.npc(park, 10, -16.5, Math.PI / 2, 'idle', 'Taxi driver Ōta', ['Thirty years on these streets. The tunnel is the only quiet place left.', 'Fastest line up Hoshimi-zaka? Stay wide on the bend after the tunnel.']);
    kit.locations.push({ id: 'coin-parking', name: 'Coin Parking 24', nameJa: 'コインパーキング', kind: 'landmark', ...kit.w(park, 0, -10), r: 22, blurb: 'An empty all-night car park. Riders practise slaloms here.' });
  }
  const koban = roadSite(-320 * S + 12, -110 * S, 0);
  {
    const zc = -(PW + 0.5) - 3;
    streets.occupy(koban, -4, 4, zc - 3.5, -(PW + 0.4));
    const p: THREE.BufferGeometry[] = [part(box(6, 7, 6), '#e9e3d6', M(0, 3.5, 0)), part(box(6.6, 0.5, 6.6), '#3d4b5f', M(0, 7.1, 0)), part(box(2, 2.4, 0.1), '#3d4b5f', M(0, 1.2, 3.02)), part(box(3, 0.6, 0.1), '#2c6fd6', M(0, 3.1, 3.03))];
    lit.add(tpl(p), kit.L(koban, 0, 0, zc, 0));
    glow.add(tpl([part(ico(0.45, 1), '#ff3b3b', M(0, 7.8, 2.4)), part(box(1.6, 1.2, 0.05), '#fff1cf', M(1.8, 2.0, 3.04))]), kit.L(koban, 0, 0, zc, 0));
    kit.boxCol(koban, 0, zc, 3.1, 3.1);
    atlas.quad(hsign('交番 KOBAN', '#ffffff', '#2c6fd6', undefined, false), kit.L(koban, 0, 3.1, zc + 3.1, 0), 2.9, 0.7);
    kit.npc(koban, 1.6, -PW + 1.2, 0, 'idle', 'Officer Satō', ['Kōban Number 7. Lost umbrellas, lost tourists, lost riders — I find them all.', 'The coin parking across the road is empty at night. Riders practise slaloms there.']);
    kit.locations.push({ id: 'koban-7', name: 'Kōban No. 7', nameJa: '交番', kind: 'landmark', ...kit.w(koban, 0, zc), r: 16, blurb: 'A tiny police box with a red lamp. The officer knows every street.' });
  }

  // ── Pavements, kerbs, frontage walls ───────────────────────────────────
  streets.build(ds);

  // ── Buildings: walled rows along the street + towers behind ────────────
  const body = tpl([part(chamferBox(), 'white')]);
  const cap = tpl([part(chamferBox(0.11), 'white')]);
  const winQuad = tpl([part(new THREE.PlaneGeometry(1, 1), 'white')]);
  const tank = tpl([part(cyl(1.2, 1.2, 2.2, 6), '#d9d3cb', M(0, 1.1, 0)), part(cyl(1.25, 1.25, 0.2, 6), '#9b96a8', M(0, 2.3, 0))]);
  const awning = tpl([part(box(1, 0.12, 1), 'white')]);
  const hikari = (f: number) => inRange(f, F(-300 * S, -180 * S), F(60 * S, -60 * S)); // neon street + crossing
  let signs = 0;
  const maxSigns = Math.round(140 * dens);
  /** c = across (local X), a = along (local Z). front = side toward the road (local ±X). */
  const block = (x: number, z: number, yaw: number, c: number, a: number, h: number, side: Side, o: { front?: boolean; detail?: 0 | 1 | 2; baseY?: number; topY?: number; neonBoost?: number }) => {
    const baseY = o.baseY ?? H(x, z);
    const top = o.topY ?? baseY + h;
    const colr = col(BLOCK_COLS[Math.floor(rnd() * BLOCK_COLS.length)]);
    const bottom = baseY - 4;
    lit.add(body, M(x, bottom, z, yaw, c, top - bottom, a), colr);
    lit.add(cap, M(x, top, z, yaw, c + 0.5, 0.7, a + 0.5), colr.clone().multiplyScalar(0.78));
    const base = M(x, 0, z, yaw);
    const detail = o.detail ?? 1;
    if (detail > 0 && rnd() < 0.6) lit.add(tank, base.clone().multiply(M((rnd() - 0.5) * c * 0.4, top + 0.7, (rnd() - 0.5) * a * 0.4)));
    // windows: the road face (front rows) or two faces (towers)
    const faces: { yaw: number; half: number; span: number }[] = [];
    if (o.front) faces.push({ yaw: (side * Math.PI) / 2, half: c / 2, span: a });
    else {
      faces.push({ yaw: 0, half: a / 2, span: c }, { yaw: Math.PI / 2, half: c / 2, span: a }, { yaw: Math.PI, half: a / 2, span: c }, { yaw: -Math.PI / 2, half: c / 2, span: a });
    }
    const floorH = 3.4;
    const y0 = (o.front ? Math.max(baseY, top - h) : baseY) + 4.8;
    const floors = Math.max(0, Math.floor((top - y0 - 1) / floorH));
    const stepF = detail === 2 ? 1 : 2;
    for (const fc of faces) {
      const cols = THREE.MathUtils.clamp(Math.round((fc.span * 0.8) / 3.2), 2, detail === 2 ? 5 : 3);
      const span = fc.span * 0.8 - 1;
      const fm = base.clone().multiply(M(0, 0, 0, fc.yaw));
      for (let fl = 0; fl < floors; fl += stepF) {
        const y = y0 + fl * floorH;
        for (let ci = 0; ci < cols; ci++) {
          const lx = -span / 2 + (ci / (cols - 1)) * span;
          const m = fm.clone().multiply(M(lx, y, fc.half + 0.08, 0, 1.5, 1.7, 1));
          if (rnd() < 0.55) glow.add(winQuad, m, WIN_WARM[Math.floor(rnd() * WIN_WARM.length)]);
          else lit.add(winQuad, m, '#3a4058');
        }
      }
    }
    if (o.front) {
      const fy = top - h; // street level
      const fm = base.clone().multiply(M(0, 0, 0, (side * Math.PI) / 2));
      // glowing shop front + awning
      glow.add(winQuad, fm.clone().multiply(M(0, fy + 1.5, c / 2 + 0.1, 0, a * 0.62, 1.9, 1)), rnd() < 0.4 ? '#ffd9a8' : WIN_WARM[Math.floor(rnd() * WIN_WARM.length)]);
      lit.add(awning, fm.clone().multiply(M(0, fy + 3.0, c / 2 + 0.6, 0, a * 0.8, 1, 1.2, 0.25)), NEON[Math.floor(rnd() * NEON.length)]);
      // projecting vertical neon sign (reads along the street) / flat banner
      const want = (o.neonBoost ?? 0.45) > rnd();
      if (want && signs < maxSigns && h > 9) {
        const ti = Math.floor(rnd() * SIGNS_V.length);
        const color = NEON[ti % NEON.length];
        const r = vsign(SIGNS_V[ti], color, '#1b1a2a', color);
        const sh = Math.min(8, h - 5);
        const zz = (rnd() < 0.5 ? -1 : 1) * (a / 2 - 1.4);
        atlas.quad(r, base.clone().multiply(M(side * (c / 2 + 1.4), fy + 5 + sh / 2, zz, 0)), sh / 4, sh, true, true);
        signs++;
      } else if (rnd() < 0.35 && signs < maxSigns) {
        const ti = Math.floor(rnd() * SIGNS_H.length);
        const color = NEON[(ti + 2) % NEON.length];
        const r = hsign(SIGNS_H[ti], color, '#1b1a2a', color);
        atlas.quad(r, fm.clone().multiply(M(0, fy + 4.6, c / 2 + 0.12)), Math.min(7, a * 0.8), Math.min(7, a * 0.8) / 4.17, true);
        signs++;
      }
    }
  };

  // front rows, both sides of the whole loop
  const rowPlan: { x: number; z: number; yaw: number; c: number; a: number; h: number; side: Side; f: number; y: number }[] = [];
  for (const side of [-1, 1] as Side[]) {
    let s = 0;
    while (s < track.length - 6) {
      const a = 9 + rnd() * 7;
      const f = (s + a / 2) / track.length;
      const fr = track.frameAt(f);
      const c = 12 + rnd() * 8;
      const lat = side * (hw + PW + 0.6 + c / 2);
      const x = fr.p.x + fr.r.x * lat;
      const z = fr.p.z + fr.r.z * lat;
      const yaw = Math.atan2(fr.t.x, fr.t.z);
      const neonSt = hikari(f);
      const tall = rnd();
      const h = neonSt ? 14 + rnd() * 26 : tall < 0.1 ? 40 + rnd() * 40 : 10 + rnd() * 26;
      if (streets.free(x, z, c / 2, a / 2, yaw, 0.35)) {
        rowPlan.push({ x, z, yaw, c, a, h, side, f, y: fr.p.y });
        streets.occupyWorld(x, z, c / 2, a / 2, yaw);
      } else {
        // squeeze a narrow filler in (curves, edges of places)
        const c2 = 8;
        const a2 = Math.min(a, 6);
        const l2 = side * (hw + PW + 0.6 + c2 / 2);
        const x2 = fr.p.x + fr.r.x * l2;
        const z2 = fr.p.z + fr.r.z * l2;
        if (streets.free(x2, z2, c2 / 2, a2 / 2, yaw, 0.35)) {
          rowPlan.push({ x: x2, z: z2, yaw, c: c2, a: a2, h: Math.min(h, 16), side, f, y: fr.p.y });
          streets.occupyWorld(x2, z2, c2 / 2, a2 / 2, yaw);
        }
      }
      s += a + 0.3;
    }
  }
  for (const b of rowPlan) {
    const neonSt = hikari(b.f);
    block(b.x, b.z, b.yaw, b.c, b.a, b.h, b.side, { front: true, detail: 2, topY: b.y + b.h, neonBoost: neonSt ? 0.85 : 0.35 });
    kit.colliders.push({ kind: 'box', x: b.x, z: b.z, hw: b.c / 2, hd: b.a / 2, yaw: b.yaw, tag: 'building' });
  }
  // towers and blocks behind the rows (walled off from the street)
  {
    const cell = 44;
    const maxBack = Math.round(230 * dens);
    let n = 0;
    for (let gx = -15; gx <= 15 && n < maxBack; gx++) {
      for (let gz = -15; gz <= 15 && n < maxBack; gz++) {
        const x = gx * cell + (rnd() - 0.5) * 10;
        const z = gz * cell + (rnd() - 0.5) * 10;
        if (Math.hypot(x + 10, z - 10) > 640) continue;
        const nr = near(x, z);
        if (nr.dist < hw + PW + 18) continue;
        if (z > ridgeZ && nr.dist < 80 && Math.abs(x - 90 * S) < 60) continue; // keep the rooftop view open
        const c = 16 + rnd() * 14;
        const a = 16 + rnd() * 14;
        const yaw = 0.0;
        if (!streets.free(x, z, c / 2, a / 2, yaw, 1)) continue;
        const far = nr.dist > 140;
        const r = rnd();
        const h = r < 0.08 ? 80 + rnd() * 70 : r < 0.35 ? 34 + rnd() * 30 : 12 + rnd() * 22;
        block(x, z, yaw, c, a, h, 1, { detail: far ? 1 : 1 });
        streets.occupyWorld(x, z, c / 2, a / 2, yaw);
        if (nr.dist < 70) kit.colliders.push({ kind: 'box', x, z, hw: c / 2, hd: a / 2, yaw, tag: 'building' });
        n++;
        if (r < 0.08) glow.add(tpl([part(ico(0.8, 0), '#ff4b3a')]), M(x, H(x, z) + h + 1.6, z));
      }
    }
  }
  // far skyline ring (cheap silhouettes with a few lit windows)
  {
    const tw = tpl([part(box(1, 1, 1), '#3d3a52', M(0, 0.5, 0))]);
    for (let k = 0; k < 46; k++) {
      const a = (k / 46) * Math.PI * 2 + rnd() * 0.1;
      const r = 720 + rnd() * 180;
      const h = 40 + rnd() * 110;
      const w = 30 + rnd() * 30;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      lit.add(tw, M(x, -1, z, a, w, h, w));
      if (rnd() < 0.7) glow.add(tpl([part(box(1, 1, 1), 'white')]), M(x, h * (0.4 + rnd() * 0.4), z, a, w + 0.4, 1.2, w + 0.4), WIN_WARM[k % WIN_WARM.length]);
    }
  }

  // ── Street furniture: lamps, vending machines, string lights ──────────
  {
    const pole = lampPoleTpl(7.5, '#4c5260');
    const head = lampHeadTpl(7.5);
    const every = 26;
    const step = Math.max(1, Math.round(every / (track.length / track.count)));
    for (const side of [-1, 1] as Side[]) {
      for (let i = 0; i < track.count; i += step) {
        const f = i / track.count;
        if (streets.inGap(f, side) || inRange(f, tun0 - 0.004, tun1 + 0.004) || inRange(f, crossF - 0.02, crossF + 0.02)) continue;
        const smp = track.samples[i];
        const lat = side * (hw + 1.05);
        const x = smp.p.x + smp.r.x * lat;
        const z = smp.p.z + smp.r.z * lat;
        const ry = Math.atan2(-side * smp.r.z, side * smp.r.x);
        lit.add(pole, M(x, smp.p.y + 0.15, z, ry));
        glow.add(head, M(x, smp.p.y + 0.15, z, ry));
        kit.colliders.push({ kind: 'circle', x, z, r: 0.22, tag: 'small' });
      }
    }
    // vending machines against the frontage here and there
    let vk = 0;
    for (let f = 0.013; f < 1; f += 0.047) {
      const side = (vk++ % 2 ? 1 : -1) as Side;
      if (streets.inGap(f, side) || streets.inGap(f + 0.004, side) || streets.inGap(f - 0.004, side) || inRange(f, tun0 - 0.01, tun1 + 0.01)) continue;
      if (track.frameAt(f).p.y > 0.5) continue;
      const s = kit.site(0, f, side, PW - 0.55);
      kit.vending(s, 0, 0, 0, vk % 3 === 0 ? '#e05a4f' : vk % 3 === 1 ? '#eef2f6' : '#2c6fd6');
    }
    // string lights + red lanterns over Hikari-dōri
    const f0 = F(-300 * S, -180 * S);
    const f1 = F(50 * S, -180 * S);
    for (let f = f0; f < f1; f += 22 / track.length) {
      const fr = track.frameAt(f);
      const a = new THREE.Vector3(fr.p.x + fr.r.x * (hw + PW), fr.p.y + 6.8, fr.p.z + fr.r.z * (hw + PW));
      const b = new THREE.Vector3(fr.p.x - fr.r.x * (hw + PW), fr.p.y + 6.8, fr.p.z - fr.r.z * (hw + PW));
      addStringLights(neon, new THREE.Matrix4(), a, b, 1.0, 20, ['#ff5fa2', '#ffe066', '#45e3ff', '#ffb26b']);
    }
    const arch = F(-310 * S, -180 * S);
    {
      const fr = track.frameAt(arch);
      const head = Math.atan2(fr.t.x, fr.t.z);
      const span = (hw + PW) * 2;
      const p: THREE.BufferGeometry[] = [];
      for (const s of [-1, 1]) p.push(part(cyl(0.25, 0.3, 8, 6), '#3a2f2c', M((s * span) / 2, 4, 0)));
      p.push(part(box(span + 1, 1.6, 0.5), '#1b1a2a', M(0, 8.2, 0)));
      lit.add(tpl(p), M(fr.p.x, fr.p.y, fr.p.z, head));
      for (const s of [-1, 1]) kit.colliders.push({ kind: 'circle', x: fr.p.x + fr.r.x * s * (span / 2), z: fr.p.z + fr.r.z * s * (span / 2), r: 0.35, tag: 'small' });
      const r = hsign('ひかり通り · HIKARI-DORI', '#ffe066', '#1b1a2a', '#ff5fa2');
      atlas.quad(r, M(fr.p.x, fr.p.y + 8.2, fr.p.z, head).multiply(M(0, 0, 0.3)), span * 0.8, (span * 0.8) / 4.17, true, true);
      kit.locations.push({ id: 'hikari-dori', name: 'Hikari-dōri', nameJa: 'ひかり通り', kind: 'landmark', x: fr.p.x, y: fr.p.y, z: fr.p.z, r: 30, blurb: 'The neon shopping street: string lights, signs on every floor and the smell of gyoza.' });
    }
    // walking locals on the neon street pavement
    const ws = kit.site(0, F(-150 * S, -180 * S), store.side, PW / 2 - 0.4);
    kit.npc(ws, -30, 0, 0, 'walk', undefined, undefined, [{ x: -30, z: 0 }, { x: 30, z: 0 }]);
    kit.npc(ws, 10, 0.8, 0, 'walk', 'Student Hana', ['The crane games at Pixel are rigged. I still play every night.', 'Hikari Mart has the good melon bread. Get there before midnight.'], [{ x: 25, z: 0.8 }, { x: -25, z: 0.8 }]);
  }

  // ── Ground: one dark slab + the Hoshimi-zaka slopes ────────────────────
  groundB.add(tpl([part(box(1500, 1, 1500), '#4a4859', M(0, -0.53, 0))]), M(0, 0, 0));
  heightPatch(groundB, H, -180, 150, 400, 330, 5, (x, z, h, slope, out) => {
    out.set('#4d6b52').lerp(new THREE.Color('#57566b'), THREE.MathUtils.clamp(slope * 1.6 - 0.2, 0, 1));
    if (((Math.floor(x / 9) + Math.floor(z / 9)) & 1) === 0) out.multiplyScalar(0.93);
  });
  // embankment trees on the slopes behind the lookout
  {
    const pts: { x: number; y: number; z: number }[] = [];
    for (let k = 0; k < Math.round(40 * dens); k++) {
      const x = -60 + rnd() * 400;
      const z = ridgeZ + 14 + rnd() * 14;
      const n = near(x, z);
      if (n.dist < hw + PW + 3 || !streets.free(x, z, 1, 1, 0, 0.5)) continue;
      pts.push({ x, y: H(x, z), z });
      if (n.dist < hw + 40) kit.treeCol(x, z, 0.4);
    }
    addTrees(lit, 'broadleaf', pts, rnd, 0.9);
  }

  const clouds = cloudLayer(10, rnd, cloudRing(q).radius, cloudRing(q).height);
  group.add(clouds.group);

  // ── Activities ─────────────────────────────────────────────────────────
  const fv = kit.w(view, 0, -4 - DD / 2);
  const cp = track.frameAt(crossF).p;
  const activities: ActivityDef[] = [
    roadTrial(track, 'hoshimi-sprint', 'Hoshimi-zaka Sprint', 'From the bike workshop, through the tunnel and over the hill street to the parking stop.', F(275 * S, -60 * S), F(-100 * S, 150 * S), 6, { avg: 19, reward: 750 }),
    roadTrial(track, 'hikari-dash', 'Hikari-dōri Dash', 'Flat out down the neon street, through the crossing and past the fuel station.', F(-300 * S, -180 * S), F(200 * S, -60 * S), 5, { avg: 18, reward: 600 }),
    slalom(kit, park, 'coin-slalom', 'Coin Parking Slalom', 'Weave the cones across the empty all-night car park without touching one.', -8, -17, 17, 6, { par: 15, reward: 500 }),
    { kind: 'photo', id: 'crossing-photo', name: 'Scramble Crossing', desc: 'Photograph Hikari Crossing under the big screen.', x: cp.x, y: cp.y, z: cp.z, r: 22, reward: 350 },
    { kind: 'photo', id: 'rooftop-night', name: 'Neon Skyline', desc: 'Take a photo from the rooftop car park lookout at night.', x: fv.x, y: view.y, z: fv.z, r: 12, time: 'night', reward: 550 },
    { kind: 'delivery', id: 'noodle-run', name: 'Noodle Run', desc: 'Taishō Ken at Tsukimi Ramen needs his noodle order from Hikari Mart. Collect it on foot and bring it over.', from: 'hikari-mart-counter', to: 'tsukimi-ramen-counter', limit: 180, reward: 500 },
    { kind: 'delivery', id: 'ice-for-goro', name: 'Ice for Goro', desc: 'Master Goro in the lantern alley has run out of ice. Fetch a bag from Hikari Mart before it melts.', from: 'hikari-mart-counter', to: 'izakaya-goro-counter', limit: 150, reward: 450 },
  ];

  // ── Secrets (road charms), all reachable on foot ───────────────────────
  const secrets: SecretDef[] = [];
  const secret = (id: string, s: Site, lx: number, lz: number, hint: string) => {
    const p = kit.w(s, lx, lz);
    const pad = kit.pads.find((pd) => pd.r === undefined && Math.abs((p.x - pd.x) * Math.cos(pd.yaw ?? 0) - (p.z - pd.z) * Math.sin(pd.yaw ?? 0)) <= (pd.hw ?? 0) && Math.abs((p.x - pd.x) * Math.sin(pd.yaw ?? 0) + (p.z - pd.z) * Math.cos(pd.yaw ?? 0)) <= (pd.hd ?? 0));
    secrets.push({ id, x: p.x, y: pad ? pad.y : H(p.x, p.z), z: p.z, hint });
  };
  secret('charm-lantern', alley, 0, alleyBack + 3.6, 'In front of Goro’s counter at the end of the lantern alley');
  secret('charm-fox', shrine, 4.4, -14.3, 'Behind the fox shrine hall');
  secret('charm-rooftop', view, -4.8, -4 - DD + 0.9, 'In a corner of the rooftop deck');
  secret('charm-arcade', arcade, 7.4, -(PW + 0.3) - 12 + 1.0, 'Behind the rhythm machines in the game centre');
  secret('charm-parking', park, 18.6, -21, 'By the ticket machine in the coin parking');
  secret('charm-parkingrest', rest, -8, -15.3, 'Behind the toilet block at Hoshizora Parking');

  for (const [id, ja] of [['hoshi-fuel', 'ホシ燃料'], ['neon-moto', 'ネオンモーター']] as const) {
    const l = kit.locations.find((x) => x.id === id);
    if (l) l.nameJa = ja;
  }
  kit.build();
  group.add(ds.build(), neon.build(), groundB.build(), atlas.build());

  const R = 470;
  return {
    id: 'neon',
    group,
    tracks: [track],
    roads: [{ track: 0, name: 'Neon City Loop' }],
    terrainHeight: H,
    pads: kit.pads,
    colliders: kit.colliders,
    offroad: 0,
    barrier: () => true,
    bounds: { x: -10, z: 10, r: R },
    spawn: { track: 0, frac: F(-250 * S, -180 * S) - 30 / track.length },
    locations: kit.locations,
    interactables: kit.interactables,
    activities,
    secrets,
    npcs: kit.npcs,
    traffic: [{ track: 0, count: Math.round(15 * qs), speed: 11 }],
    interiors: kit.interiors,
    nightGlow: [
      { mat: CLOUD_MAT, day: 0.35, night: 0.03 },
      { mat: kit.glow.material, day: 0.8, night: 1.35 },
      { mat: neonMat, day: 0.6, night: 1.5 },
      { mat: atlas.glowMat, day: 0.85, night: 1.3 },
      { mat: atlas.litMat, day: 0.08, night: 0.6 },
    ],
    roadMats: [roadMat],
    fogScale: 1.1,
    update(dt, t, focus) {
      clouds.update(t, focus);
      screen.t += dt;
      if (screen.mesh && screen.t > 4.5) {
        screen.t = 0;
        screen.k = (screen.k + 1) % screen.rects.length;
        setScreen(screen.mesh, screen.rects[screen.k]);
      }
    },
  };
}

/** Point a screen quad (PlaneGeometry) at one atlas cell. */
function setScreen(mesh: THREE.Mesh, r: { u0: number; v0: number; u1: number; v1: number }) {
  const uv = mesh.geometry.attributes.uv as THREE.BufferAttribute;
  uv.setXY(0, r.u0, r.v1);
  uv.setXY(1, r.u1, r.v1);
  uv.setXY(2, r.u0, r.v0);
  uv.setXY(3, r.u1, r.v0);
  uv.needsUpdate = true;
}
