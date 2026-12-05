// World 1 — Kyoto Mountain Roads: a miniature spring valley of sakura,
// maples and cedars under layered faceted mountains. A vermilion torii, a
// little shrine, the temple gate at Obaku, a scenic overlook with benches,
// cozy cafés, a lantern-lit village and the Miyako Rentacar shop.
import * as THREE from 'three';
import { Track, starLoop } from '../Track';
import { buildTerrain, fbm, groves, ridged, scatter } from '../terrain';
import { guardrails } from '../props';
import { col } from '../../style/lowpoly';
import { ChunkBatch, M, part, tpl } from '../lowpoly/batch';
import { SignAtlas } from '../lowpoly/signs';
import {
  birthdayGate,
  addRocks,
  addTrees,
  benchTpl,
  box,
  cafeTpls,
  carTpls,
  cloudLayer,
  CLOUD_MAT,
  cone,
  cyl,
  glowMaterial,
  hipRoof,
  hokoraTpl,
  japaneseHouse,
  mountainRing,
  paperLanternTpls,
  shrineTpl,
  stoneLanternGlow,
  stoneLanternTpl,
  toriiTpl,
  vendingTpls,
} from '../lowpoly/kit';
import { dressRoad, frameOn, qualityScale, seeded, type BuiltWorld, type WorldDef, cloudRing } from './common';
import type { Quality } from '../../save';

let glowMat: THREE.MeshBasicMaterial | null = null;

export const KYOTO: WorldDef = {
  id: 'kyoto',
  name: 'Kyoto Mountain Roads',
  nameJa: '京都・山の道',
  blurb: 'Cedar forests, a vermilion torii, a quiet shrine, the temple gate at Obaku and a sunset overlook.',
  music: 'kyoto_dusk',
  defaultTime: 'sunset',
  defaultWeather: 'clear',
  build(q: Quality): BuiltWorld {
    const rnd = seeded(49);
    const qs = qualityScale(q);
    const pts = starLoop(
      220,
      640,
      [
        [150, 3, 0.4],
        [70, 5, 1.3],
        [30, 9, 2.2],
        [12, 17, 0.5],
      ],
      (th) => 24 + 20 * Math.sin(2 * th) + 9 * Math.sin(5 * th + 1) + 3 * Math.sin(11 * th),
    );
    const track = new Track(pts, 4.4, 1.4);
    const hw = track.halfWidth;
    const group = new THREE.Group();
    const { group: roadG, roadMat } = dressRoad(track, 'country', { color: '#b9c98a', width: 1.6 }, '#a08a68');
    group.add(roadG);

    // ── Level plots for buildings (terrain is terraced to road height) ────
    const pads: { x: number; z: number; r: number; y: number }[] = [];
    const plot = (frac: number, lateral: number, r: number) => {
      const p = frameOn(track, frac, lateral);
      pads.push({ x: p.x, z: p.z, r, y: p.y });
    };
    plot(0.19, -(hw + 14), 12);
    plot(0.425, hw + 15, 14);
    plot(0.665, hw + 7.5, 11);
    plot(0.685, hw + 13, 9);
    plot(0.9, -(hw + 13), 9);
    plot(0.93, -(hw + 12), 11);
    const villageHouses: { frac: number; lat: number; seed: number }[] = [];
    const houseCount = Math.round(18 * Math.max(0.6, qs));
    for (let k = 0; k < houseCount; k++) {
      const frac = 0.868 + (k / houseCount) * 0.094;
      if (Math.abs(frac - 0.9) < 0.006 || Math.abs(frac - 0.93) < 0.007) continue; // café + rental shop plots
      const side = k % 2 === 0 ? 1 : -1;
      villageHouses.push({ frac, lat: side * (hw + 9.5 + (k % 3) * 1.8), seed: k * 7 + 3 });
    }
    const valleyHouses: { frac: number; lat: number; yaw: number; seed: number }[] = [];
    for (let k = 0; k < Math.round(10 * Math.max(0.5, qs)); k++) {
      const f = 0.05 + rnd() * 0.75;
      const side = rnd() < 0.5 ? 1 : -1;
      const lat = side * (hw + 16 + rnd() * 22);
      const yaw = (rnd() - 0.5) * 0.6;
      if (Math.abs(f - 0.18) < 0.03 || Math.abs(f - 0.425) < 0.03 || Math.abs(f - 0.67) < 0.03) continue;
      valleyHouses.push({ frac: f, lat, yaw, seed: 100 + k });
    }
    for (const h of [...villageHouses, ...valleyHouses]) plot(h.frac, h.lat, 7);

    // ── Terrain: soft meadow valley rising to faceted mountains ───────────
    const size = 2200;
    const meadow = col('meadow');
    const grass = col('grass');
    const grassDark = col('grassDark');
    const forestC = col('forest');
    const rock = col('rock');
    const snow = col('snow');
    const path = col('#d9c9a3');
    const terrain = buildTerrain(track, {
      size,
      segments: q === 'low' ? 150 : 190,
      flatInner: hw + 2.2,
      blend: 36,
      roadDrop: 0.4,
      pads,
      natural: (x, z) => {
        const r = Math.hypot(x, z);
        const rim = THREE.MathUtils.smoothstep(r, 700, 1050) * 170;
        const hills = fbm(x / 280, z / 280, 4, 3) * 72 + ridged(x / 440, z / 440, 3, 7) * 52;
        const valley = (1 - THREE.MathUtils.smoothstep(r, 0, 520)) * -10;
        return hills - 20 + rim + valley;
      },
      color: (x, z, h, slope, near, out) => {
        const n = fbm(x / 90, z / 90, 2, 11);
        out.copy(meadow).lerp(grass, THREE.MathUtils.smoothstep(n, 0.35, 0.65));
        if (h > 60) out.lerp(forestC, Math.min(1, (h - 60) / 80));
        if (slope > 0.3) out.lerp(grassDark, Math.min(1, (slope - 0.3) * 3));
        if (slope > 0.62) out.lerp(rock, Math.min(1, (slope - 0.62) * 2.5));
        if (h > 190) out.lerp(rock, Math.min(1, (h - 190) / 40));
        if (h > 235) out.lerp(snow, Math.min(1, (h - 235) / 25));
        if (near && near.dist < hw + 5) out.lerp(path, 0.35);
      },
    });
    group.add(terrain.mesh);
    const H = terrain.heightAt;

    // ── Batches ─────────────────────────────────────────────────────────────
    const lit = new ChunkBatch(400);
    if (!glowMat) glowMat = glowMaterial();
    const glow = new ChunkBatch(400, glowMat, { castShadow: false, receiveShadow: false, name: 'glow' });
    const far = new ChunkBatch(1200, undefined, { castShadow: false, receiveShadow: false, name: 'mountains' });
    const atlas = SignAtlas.forWorld('kyoto', 1024);
    const lampHeads: THREE.Vector3[] = [];

    /** Matrix at a track fraction + lateral offset; +Z faces the road. */
    const at = (frac: number, lateral: number, opts: { ground?: boolean; yOff?: number; along?: boolean; yaw?: number } = {}) => {
      const p = frameOn(track, frac, lateral);
      const y = (opts.ground ?? Math.abs(lateral) > 8 ? H(p.x, p.z) : p.y) + (opts.yOff ?? 0);
      return { m: M(p.x, y, p.z, (opts.along ? p.head : p.face) + (opts.yaw ?? 0)), p, y };
    };

    // ── Layered mountains + clouds ──────────────────────────────────────────
    mountainRing(far, rnd, 1250, 1800, 40, 90, 250, ['#9cbf94', '#a9c0b6', '#b9c4d2'], 230, 60);
    const clouds = cloudLayer(14, rnd, cloudRing(q).radius, cloudRing(q).height);
    group.add(clouds.group);

    // ── Vegetation: groves of cedar, sakura near the road, maples, bushes ──
    const area = { size: size * 0.95 };
    const onH = (v: THREE.Vector2) => ({ x: v.x, y: H(v.x, v.y), z: v.y });
    const nearRoad = (d: number) => (x: number, z: number, n: { dist: number } | null) => !!n && n.dist < d;
    const offPads = (v: THREE.Vector2) => !pads.some((pd) => Math.hypot(v.x - pd.x, v.y - pd.z) < pd.r + 2);
    addTrees(lit, 'cedar', groves(track, Math.round(170 * qs), 9, area, 14, rnd, (x, z) => H(x, z) > 18 || rnd() < 0.35, 20).filter(offPads).map(onH), rnd, 1.1);
    addTrees(lit, 'cedar', scatter(track, Math.round(500 * qs), area, 14, rnd).filter(offPads).map(onH), rnd, 1.2);
    addTrees(lit, 'sakura', groves(track, Math.round(80 * qs), 5, { size: 1800 }, 8, rnd, nearRoad(130), 12).filter(offPads).map(onH), rnd);
    addTrees(lit, 'sakura', scatter(track, Math.round(320 * qs), { size: 1800 }, 7.5, rnd, nearRoad(40)).filter(offPads).map(onH), rnd);
    addTrees(lit, 'maple', groves(track, Math.round(45 * qs), 5, { size: 1800 }, 9, rnd, nearRoad(160), 12).filter(offPads).map(onH), rnd);
    addTrees(lit, 'broadleaf', groves(track, Math.round(110 * qs), 6, area, 10, rnd, undefined, 16).filter(offPads).map(onH), rnd);
    addTrees(lit, 'bush', scatter(track, Math.round(650 * qs), { size: 1800 }, 6.5, rnd, nearRoad(45)).filter(offPads).map(onH), rnd);
    addRocks(lit, scatter(track, Math.round(140 * qs), area, 10, rnd).filter(offPads).map(onH), rnd);

    // ── Guardrails with gaps for the village and viewpoints ────────────────
    const gaps = [
      [0.165, 0.2],
      [0.4, 0.45],
      [0.64, 0.69],
      [0.86, 0.96],
    ];
    guardrails(lit, track, hw + 1.1, (f) => gaps.some(([a, b]) => f > a && f < b));

    // ── Torii over the road (checkpoint 1) + stone lantern approach ─────────
    lit.add(toriiTpl(hw * 2 + 3.5, 9), at(0.18, 0, { along: true }).m);
    const lanStone = stoneLanternTpl();
    const lanGlow = stoneLanternGlow();
    for (let k = 0; k < 6; k++) {
      for (const s of [-1, 1]) {
        const { m, p, y } = at(0.165 + k * 0.004, s * (hw + 2.2));
        lit.add(lanStone, m);
        glow.add(lanGlow, m);
        lampHeads.push(new THREE.Vector3(p.x, y + 2, p.z));
      }
    }
    // Shrine beside the road with its own little torii and sakura
    lit.add(shrineTpl(), at(0.19, -(hw + 14), { ground: false }).m);
    lit.add(toriiTpl(4.6, 5), at(0.19, -(hw + 5.5)).m);
    addTrees(
      lit,
      'sakura',
      [0.183, 0.197].map((f) => {
        const p = frameOn(track, f, -(hw + 9));
        return { x: p.x, y: p.y, z: p.z };
      }),
      rnd,
      1.15,
    );
    // little roadside hokora shrines
    const hok = hokoraTpl();
    for (const f of [0.05, 0.31, 0.52, 0.76]) lit.add(hok, at(f, (f * 10) % 2 > 1 ? hw + 3.2 : -(hw + 3.2)).m);

    // ── Obaku temple gate (checkpoint 2) ────────────────────────────────────
    {
      const gate = at(0.425, hw + 15, { ground: false });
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
      // stone steps down to the road
      for (let k = 0; k < 3; k++) p.push(part(box(6, 0.3, 1.2), 'stone', M(0, 0.15 + k * 0.3 - 0.3, 4.6 - k * 0.9)));
      lit.add(tpl(p), gate.m);
      // the 黄檗 plaque, gold on dark lacquer
      const r = atlas.text('黄檗', '#f2cf72', '#3a2416', { w: 320, h: 140, border: '#e8b84a' });
      atlas.quad(r, gate.m.clone().multiply(M(0, 5.4, 2.67)), 2.9, 1.27);
      for (const s of [-1, 1]) {
        const m = gate.m.clone().multiply(M(s * 4.2, 0, 4.2));
        lit.add(lanStone, m);
        glow.add(lanGlow, m);
      }
    }
    // Dark wooden gate across the road just before the temple
    lit.add(toriiTpl(hw * 2 + 3, 7.5, 'woodDark', 'lacquer'), at(0.42, 0, { along: true }).m);

    // ── Overlook (checkpoint 3): deck, benches, railing, telescope, sign ────
    {
      const deck = at(0.665, hw + 7.5, { ground: false, yOff: -0.25 });
      const p: THREE.BufferGeometry[] = [];
      p.push(part(box(16, 3.0, 10), 'stone', M(0, -1.3, 0)));
      p.push(part(box(16.2, 0.12, 10.2), 'woodLight', M(0, 0.22, 0)));
      // railing on the valley side (local -Z is away from the road)
      for (let i = 0; i <= 8; i++) p.push(part(box(0.16, 1.1, 0.16), 'wood', M(-8 + i * 2, 0.8, -4.9)));
      p.push(part(box(16.2, 0.14, 0.18), 'wood', M(0, 1.3, -4.9)));
      p.push(part(box(16.2, 0.1, 0.14), 'wood', M(0, 0.85, -4.9)));
      // coin telescope
      p.push(part(cyl(0.08, 0.1, 1.1, 6), '#5d6470', M(5.5, 0.8, -3.8)));
      p.push(part(cyl(0.16, 0.2, 0.7, 6), 'blue', M(5.5, 1.45, -3.8, 0, 1, 1, 1, 1.2)));
      lit.add(tpl(p), deck.m);
      const bench = benchTpl();
      for (const x of [-4, 0]) lit.add(bench, deck.m.clone().multiply(M(x, 0.25, -2.6, Math.PI)));
      const p2 = frameOn(track, 0.672, hw + 9);
      addTrees(lit, 'sakura', [{ x: p2.x, y: deck.y + 0.25, z: p2.z }], rnd, 1.2);
      const sg = at(0.656, hw + 2.6);
      lit.add(tpl([part(box(0.14, 2.4, 0.14), 'wood', M(-1.5, 1.2, 0)), part(box(0.14, 2.4, 0.14), 'wood', M(1.5, 1.2, 0)), part(box(3.6, 1.2, 0.14), 'woodDark', M(0, 2.1, -0.05))]), sg.m);
      atlas.quad(atlas.text('展望台 · OVERLOOK', '#fff6e3', '#6e4a36'), sg.m.clone().multiply(M(0, 2.1, 0.04)), 3.3, 1.0, false, true);
    }

    // ── Cafés with signs ────────────────────────────────────────────────────
    const cafe = (frac: number, lateral: number, wall: string, awning: string, name: string, fg: string, bg: string) => {
      const c = cafeTpls(wall, awning);
      const { m } = at(frac, lateral, { ground: false });
      lit.add(c.body, m);
      glow.add(c.glow, m);
      atlas.quad(atlas.text(name, fg, bg, { border: fg }), m.clone().multiply(M(0, c.signY, c.signZ)), c.signW, c.signW / 4.57);
    };
    cafe(0.685, hw + 13, '#f7d9c4', '#e2553e', 'カフェ 49 · CAFÉ', '#fff6e3', '#e2553e');
    cafe(0.9, -(hw + 13), '#e8f0d8', '#5aa6a0', '喫茶 さくら · KISSA SAKURA', '#3a2f2c', '#f7b8c9');

    // ── Village (checkpoint 4): houses, paper lanterns, vending machine ────
    for (const h of villageHouses) lit.add(japaneseHouse(h.seed), at(h.frac, h.lat, { ground: false }).m);
    for (const h of valleyHouses) lit.add(japaneseHouse(h.seed), at(h.frac, h.lat, { ground: false, yaw: h.yaw }).m);
    const pl = paperLanternTpls('#ffb26b');
    for (let k = 0; k < 24; k++) {
      const frac = 0.875 + k * 0.0035;
      for (const s of [-1, 1]) {
        const { m, p, y } = at(frac, s * (hw + 1.7), { yaw: Math.PI / 2 });
        lit.add(pl.post, m);
        glow.add(pl.lan, m);
        if (k % 4 === 0) lampHeads.push(new THREE.Vector3(p.x, y + 2.6, p.z));
      }
    }
    const vm = vendingTpls();
    {
      const { m } = at(0.905, hw + 2.4);
      lit.add(vm.body, m);
      glow.add(vm.glow, m);
    }

    // ── Miyako Rentacar: the little rental shop with a tiny car ─────────────
    {
      const { m } = at(0.93, -(hw + 12), { ground: false });
      const p: THREE.BufferGeometry[] = [];
      p.push(part(box(10, 2.8, 7), 'stone', M(0, -1.0, 0)));
      p.push(part(box(9, 4, 6), '#f4f6f8', M(0, 2.4, 0)));
      p.push(part(box(9.3, 0.5, 6.3), '#1f4e8c', M(0, 4.55, 0)));
      p.push(part(box(9.4, 0.18, 6.4), 'white', M(0, 4.9, 0)));
      p.push(part(box(7.6, 1.8, 0.16), '#1f4e8c', M(0, 5.9, 3.0)));
      p.push(part(box(1.4, 2.4, 0.1), '#3d4b5f', M(2.6, 1.6, 3.02)));
      // little parking stripes
      for (let i = 0; i < 3; i++) p.push(part(box(0.12, 0.03, 4.2), 'white', M(-3.8 + i * 2.6, 0.42, 5.4)));
      p.push(part(box(10, 0.04, 5.2), '#8a8c96', M(0, 0.4, 5.4)));
      lit.add(tpl(p), m);
      glow.add(tpl([part(box(4.6, 1.6, 0.08), '#cfe9ff', M(-1.8, 2.0, 3.03))]), m);
      atlas.quad(atlas.text('ミヤコレンタカー', '#ffffff', '#1f4e8c'), m.clone().multiply(M(0, 6.05, 3.1)), 7.2, 1.45, true);
      atlas.quad(atlas.text('MIYAKO RENTACAR · 旅の相棒', '#1f4e8c', '#ffffff', { w: 640, h: 80 }), m.clone().multiply(M(0, 5.2, 3.1)), 6.4, 0.8, true);
      const car = carTpls('#ffffff');
      const cm = m.clone().multiply(M(-2.5, 0.42, 5.4, 0.25));
      lit.add(car.body, cm);
      glow.add(car.glow, cm);
      const car2 = carTpls('#9fd3f0');
      const cm2 = m.clone().multiply(M(2.7, 0.42, 5.6, -0.1));
      lit.add(car2.body, cm2);
      // flags
      for (const x of [-4.6, 4.6]) lit.add(tpl([part(cyl(0.05, 0.05, 3.2, 4), 'white', M(0, 1.6, 0)), part(box(0.04, 1.8, 0.6), '#1f4e8c', M(0, 2.2, 0.32))]), m.clone().multiply(M(x, 0.4, 3.6)));
    }

    // ── Distant pagoda on a hill ───────────────────────────────────────────
    {
      const p: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 5; i++) {
        const s = 1 - i * 0.13;
        p.push(part(box(7 * s, 3.2, 7 * s), i % 2 ? 'vermilion' : 'wood', M(0, 1.6 + i * 4, 0)));
        p.push(part(cone(7.6 * s, 1.6, 4), 'roofGrey', M(0, 3.6 + i * 4, 0, Math.PI / 4)));
      }
      p.push(part(cyl(0.15, 0.25, 7, 5), 'gold', M(0, 24, 0)));
      p.push(part(box(9, 6, 9), 'stone', M(0, -2.8, 0)));
      const px = 180;
      const pz = -120;
      lit.add(tpl(p), M(px, H(px, pz) - 0.5, pz, 0.3, 1.6));
    }

    // ── Birthday gates across the road ────────────────────────────────────
    for (const f of [0.125, 0.555, 0.872]) birthdayGate(lit, atlas, at(f, 0, { along: true }).m, hw * 2 + 3.4, rnd);

    group.add(far.build(), lit.build(), glow.build(), atlas.build());

    const tokens = Array.from({ length: 7 }, (_, k) => {
      const f = track.frameAt((k + 0.5) / 7 + 0.075);
      const lat = (k % 3 - 1) * 2;
      return new THREE.Vector3(f.p.x + f.r.x * lat, f.p.y + 1.4, f.p.z + f.r.z * lat);
    });

    return {
      id: 'kyoto',
      group,
      track,
      spawnFrac: 0.1,
      checkpoints: [
        { frac: 0.18, id: 'torii', en: 'Vermilion Torii', ja: '朱の鳥居', voice: 'oyassan_shrine' },
        { frac: 0.42, id: 'obaku', en: 'Obaku Temple Gate', ja: '黄檗の山門', voice: 'oyassan_obaku' },
        { frac: 0.665, id: 'overlook', en: 'Mountain Overlook', ja: '山の展望台', voice: 'oyassan_overlook' },
        { frac: 0.9, id: 'village', en: 'Mountain Village', ja: '山あいの村' },
      ],
      scenic: [
        { frac: 0.18, id: 'torii', en: 'Vermilion Torii', ja: '朱の鳥居' },
        { frac: 0.665, id: 'overlook', en: 'Mountain Overlook', ja: '山の展望台' },
        { frac: 0.93, id: 'miyako', en: 'Miyako Rentacar', ja: 'ミヤコレンタカー' },
      ],
      collectibles: tokens,
      lampHeads,
      nightGlow: [
        { mat: CLOUD_MAT, day: 0.35, night: 0.03 },
        { mat: glowMat, day: 0.85, night: 1.5 },
        { mat: atlas.glowMat, day: 1, night: 1.1 },
        { mat: atlas.litMat, day: 0.08, night: 0.55 },
      ],
      roadMat,
      fogScale: 1,
      update(_dt, t, bike) {
        clouds.update(t, bike);
      },
    };
  },
};

