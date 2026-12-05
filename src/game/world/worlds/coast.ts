// World 3 — Coastal Freedom: a cliff-top road around a miniature island.
// Turquoise faceted waves, sandy beaches and cliffs, two seaside villages,
// palms and pines, a white arch bridge over a blue inlet, two tunnels, the
// lighthouse, the rest stop and the Birthday Point celebration.
import * as THREE from 'three';
import { Track, starLoop } from '../Track';
import { buildTerrain, fbm, groves, scatter } from '../terrain';
import { guardrails, streetLamps, sweepPieces } from '../props';
import { VC_MAT_DS, col } from '../../style/lowpoly';
import { ChunkBatch, M, part, tpl, tplGeometry, type Tpl } from '../lowpoly/batch';
import { SignAtlas } from '../lowpoly/signs';
import { lowPolyOcean } from '../lowpoly/ocean';
import {
  addBunting,
  addRocks,
  addStringLights,
  addTrees,
  balloonTpl,
  benchTpl,
  birthdayGate,
  box,
  cafeTpls,
  cloudLayer,
  CLOUD_MAT,
  cone,
  cyl,
  digitParts,
  gableRoof,
  glowMaterial,
  ico,
  mountainRing,
  paperLanternTpls,
  presentTpl,
  vendingTpls,
} from '../lowpoly/kit';
import { dressRoad, frameOn, qualityScale, seeded, type BuiltWorld, type WorldDef, cloudRing } from './common';
import type { Quality } from '../../save';

export const BIRTHDAY_FRAC = 0.5;
const BRIDGE_FRAC = 0.605;

let glowMat: THREE.MeshBasicMaterial | null = null;
let lensMat: THREE.MeshBasicMaterial | null = null;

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

function boatTpl(hull: string): Tpl {
  return tpl([
    part(cyl(1.1, 0.7, 4.6, 6), hull, M(0, 0.5, 0, 0, 1, 1, 1, Math.PI / 2, 0)),
    part(box(1.8, 0.12, 4.2), 'woodLight', M(0, 1.05, 0)),
    part(box(1.2, 1.0, 1.4), 'white', M(0, 1.6, -0.6)),
    part(box(1.3, 0.12, 1.5), 'roofBlue', M(0, 2.15, -0.6)),
    part(cyl(0.05, 0.05, 2.4, 4), 'white', M(0, 2.6, 0.8)),
  ]);
}

export const COAST: WorldDef = {
  id: 'coast',
  name: 'Coastal Freedom',
  nameJa: '海岸線',
  blurb: 'A cliff-top highway around the island: ocean on one side, pines on the other, tunnels and a lighthouse.',
  music: 'coast_freedom',
  defaultTime: 'sunset',
  defaultWeather: 'clear',
  build(q: Quality): BuiltWorld {
    const rnd = seeded(707);
    const qs = qualityScale(q);
    const R = 880;
    const pts = starLoop(
      240,
      R,
      [
        [140, 2, 0.3],
        [70, 5, 1.1],
        [25, 11, 0.7],
      ],
      (th) => 21 + 10 * Math.sin(3 * th) + 5 * Math.sin(7 * th + 0.4),
    );
    const track = new Track(pts, 4.6, 1.4);
    const hw = track.halfWidth;
    const L = track.length;
    const group = new THREE.Group();

    // outward side sign: which lateral sign points to the sea at a fraction
    const seaSide = (frac: number) => {
      const f = track.frameAt(frac);
      return Math.sign(f.r.x * f.p.x + f.r.z * f.p.z) || 1;
    };

    // ── Bridge geometry helpers ─────────────────────────────────────────────
    const bf = track.frameAt(BRIDGE_FRAC);
    const bSea = seaSide(BRIDGE_FRAC);
    const BRIDGE_HALF = 62; // metres along the road
    const bHalfF = BRIDGE_HALF / L;
    const alongBridge = (frac: number) => {
      let d = frac - BRIDGE_FRAC;
      d -= Math.round(d);
      return Math.abs(d) * L;
    };

    const tunnels: [number, number][] = [
      [0.16, 0.19],
      [0.71, 0.745],
    ];
    const inTunnel = (f: number) => tunnels.some(([a, b]) => f > a - 0.002 && f < b + 0.002);

    const { group: roadG, roadMat } = dressRoad(track, 'coast', { color: '#c9cf94', width: 1.5 }, '#b49a74', {
      skirtSkip: (f) => alongBridge(f) < BRIDGE_HALF - 2,
    });
    group.add(roadG);

    // ── Level plots (villages, cafés, rest stop, Birthday Point) ──────────
    const pads: { x: number; z: number; r: number; y: number }[] = [];
    const plot = (frac: number, lateral: number, r: number) => {
      const p = frameOn(track, frac, lateral);
      pads.push({ x: p.x, z: p.z, r, y: p.y });
    };
    const VILLAGES = [
      [0.335, 0.37, 10],
      [0.805, 0.845, 40],
    ] as const;
    const villageHouses: { frac: number; lat: number; yaw: number; seed: number }[] = [];
    for (const [f0, f1, seed] of VILLAGES) {
      const n = Math.round(14 * Math.max(0.6, qs));
      const fm = (f0 + f1) / 2;
      plot(fm, -seaSide(fm) * (hw + 12), 9);
      for (let k = 0; k < n; k++) {
        const f = f0 + (k / n) * (f1 - f0);
        const lat = -seaSide(f) * (hw + 9 + (k % 3) * 9 + rnd() * 3);
        const yaw = (rnd() - 0.5) * 0.3;
        if (Math.abs(f - fm) * L < 14 && Math.abs(lat) < hw + 22) continue; // café plot
        villageHouses.push({ frac: f, lat, yaw, seed: seed + k });
        plot(f, lat, 6.5);
      }
    }
    plot(0.305, seaSide(0.305) * (hw + 8), 12);
    plot(BIRTHDAY_FRAC, seaSide(BIRTHDAY_FRAC) * (hw + 10), 14);

    // ── Terrain: hills inland, cliffs and beaches toward the sea, an inlet ─
    const size = 2800;
    const sand = col('sand');
    const wet = col('sandWet');
    const meadow = col('meadow');
    const grass = col('grass');
    const forestC = col('forest');
    const rockC = col('rock');
    const cliff = col('#c9b8a0');
    const terrain = buildTerrain(track, {
      size,
      segments: q === 'low' ? 170 : 220,
      flatInner: hw + 2.0,
      blend: 20,
      roadDrop: 0.4,
      pads,
      natural: (x, z, near) => {
        const r = Math.hypot(x, z);
        const th = Math.atan2(z, x);
        const roadR = R + 140 * Math.sin(2 * th + 0.3) + 70 * Math.sin(5 * th + 1.1) + 25 * Math.sin(11 * th + 0.7);
        const out = r - roadR; // >0 = seaward
        const inland = Math.max(0, -out);
        const hills = 14 + fbm(x / 300, z / 300, 4, 9) * 60 + Math.min(inland, 600) * 0.12;
        let h: number;
        if (out <= 0) h = hills;
        else {
          const cliffy = fbm(x / 150, z / 150, 3, 4) > 0.5;
          const drop = cliffy ? THREE.MathUtils.smoothstep(out, 8, 40) * 40 : THREE.MathUtils.smoothstep(out, 5, 120) * 28;
          h = Math.max(-12, (near ? near.y : hills) - drop - out * 0.04);
        }
        // the blue inlet under the bridge
        const dx = x - bf.p.x;
        const dz = z - bf.p.z;
        const along = Math.abs(dx * bf.t.x + dz * bf.t.z);
        const across = (dx * bf.r.x + dz * bf.r.z) * bSea; // >0 seaward
        let k = 1 - THREE.MathUtils.smoothstep(along, 34, 92);
        k *= 1 - THREE.MathUtils.smoothstep(Math.max(0, -across), 170, 300);
        if (k > 0) h = THREE.MathUtils.lerp(h, Math.min(h, -9), k);
        return h;
      },
      roadPull: (nr) => THREE.MathUtils.smoothstep(alongBridge(nr.i / track.count), BRIDGE_HALF - 6, BRIDGE_HALF + 22),
      color: (x, z, h, slope, near, out) => {
        if (h < 0.4) out.copy(wet);
        else if (h < 2.4) out.copy(sand);
        else if (h < 4.5) out.copy(sand).lerp(meadow, (h - 2.4) / 2.1);
        else out.copy(meadow).lerp(grass, THREE.MathUtils.smoothstep(fbm(x / 80, z / 80, 2, 3), 0.35, 0.65));
        if (h > 70) out.lerp(forestC, Math.min(1, (h - 70) / 60));
        if (slope > 0.38) out.lerp(h < 30 ? cliff : rockC, Math.min(1, (slope - 0.38) * 3));
        if (near && near.dist < hw + 4 && h > 3) out.lerp(col('#d9c9a3'), 0.3);
      },
    });
    group.add(terrain.mesh);
    const H = terrain.heightAt;

    // ── Ocean ──────────────────────────────────────────────────────────────
    const ocean = lowPolyOcean({ cells: q === 'low' ? 80 : q === 'medium' ? 104 : 128, cell: 8, color: '#5cc8c8', far: '#56c0c4', amp: 1 });
    group.add(ocean.group);

    // ── Batches ────────────────────────────────────────────────────────────
    if (!glowMat) glowMat = glowMaterial();
    if (!lensMat) lensMat = glowMaterial();
    const lit = new ChunkBatch(400);
    const ds = new ChunkBatch(400, VC_MAT_DS, { castShadow: false, name: 'shells' });
    const glow = new ChunkBatch(400, glowMat, { castShadow: false, receiveShadow: false, name: 'glow' });
    const far = new ChunkBatch(1500, undefined, { castShadow: false, receiveShadow: false, name: 'islands' });
    const atlas = SignAtlas.forWorld('coast', 1024);
    const lampHeads: THREE.Vector3[] = [];

    const at = (frac: number, lateral: number, opts: { ground?: boolean; yOff?: number; along?: boolean; yaw?: number } = {}) => {
      const f = track.frameAt(frac);
      const x = f.p.x + f.r.x * lateral;
      const z = f.p.z + f.r.z * lateral;
      const head = Math.atan2(f.t.x, f.t.z);
      const face = head + (lateral > 0 ? Math.PI / 2 : -Math.PI / 2); // local +Z faces the road
      const y = (opts.ground ?? Math.abs(lateral) > 8 ? H(x, z) : f.p.y) + (opts.yOff ?? 0);
      return { m: M(x, y, z, (opts.along ? head : face) + (opts.yaw ?? 0)), x, y, z, head, f };
    };

    // distant islands on the horizon + clouds
    mountainRing(far, rnd, 1550, 2300, 24, 40, 130, ['#7fbf9a', '#93b9b0', '#a9bfca'], undefined, -12);
    const clouds = cloudLayer(16, rnd, cloudRing(q).radius, cloudRing(q).height);
    group.add(clouds.group);

    // ── Vegetation ─────────────────────────────────────────────────────────
    const onH = (v: THREE.Vector2) => ({ x: v.x, y: H(v.x, v.y), z: v.y });
    const offPads = (v: THREE.Vector2) => !pads.some((pd) => Math.hypot(v.x - pd.x, v.y - pd.z) < pd.r + 2);
    addTrees(lit, 'pine', groves(track, Math.round(190 * qs), 9, { size: 2400 }, 11, rnd, (x, z) => H(x, z) > 9, 20).filter((v) => H(v.x, v.y) > 6).filter(offPads).map(onH), rnd, 1.05);
    addTrees(lit, 'pine', scatter(track, Math.round(300 * qs), { size: 2400 }, 11, rnd, (x, z, n) => H(x, z) > 9 && !!n && n.dist < 60).filter(offPads).map(onH), rnd, 1.05);
    addTrees(lit, 'broadleaf', groves(track, Math.round(70 * qs), 6, { size: 2200 }, 10, rnd, (x, z) => H(x, z) > 6, 14).filter((v) => H(v.x, v.y) > 5).filter(offPads).map(onH), rnd);
    addTrees(lit, 'palm', groves(track, Math.round(90 * qs), 4, { size: 2600 }, 8, rnd, (x, z) => {
      const h = H(x, z);
      return h > 1.2 && h < 6;
    }, 10).filter((v) => {
      const h = H(v.x, v.y);
      return h > 0.9 && h < 8;
    }).filter(offPads).map(onH), rnd);
    addTrees(lit, 'bush', scatter(track, Math.round(450 * qs), { size: 2400 }, 6.5, rnd, (x, z, n) => !!n && n.dist < 45 && H(x, z) > 2).filter(offPads).map(onH), rnd);
    addRocks(lit, scatter(track, Math.round(260 * qs), { size: 2600 }, 14, rnd, (x, z) => H(x, z) < 2 && H(x, z) > -3).filter(offPads).map(onH), rnd, '#b8b2a7', 1.2);

    // ── Tunnels with grassy lids ────────────────────────────────────────────
    for (const [a, b] of tunnels) {
      const RR = hw + 2.8;
      const prof: THREE.Vector2[] = [];
      for (let k = 0; k <= 10; k++) {
        const ang = Math.PI - (k / 10) * Math.PI;
        prof.push(new THREE.Vector2(Math.cos(ang) * RR, Math.sin(ang) * 6.2));
      }
      sweepPieces(ds, track, prof, a, b, '#c9c3b8', false, 120, 2);
      const cap: THREE.Vector2[] = [];
      for (let k = 0; k <= 8; k++) {
        const ang = Math.PI - (k / 8) * Math.PI;
        cap.push(new THREE.Vector2(Math.cos(ang) * (RR + 14), Math.sin(ang) * 14 - 1));
      }
      sweepPieces(ds, track, cap, a + 0.003, b - 0.003, '#88b27a', false, 120, 2);
      glow.addGeom(track.ribbon(-0.4, 0.4, 6.05, 1, a, b), '#ffd9a0');
      for (const f of [a, b]) {
        const fr = track.frameAt(f);
        lit.add(tpl([part(box(RR * 2 + 8, 9, 1.4), '#d9d3c8'), part(box(RR * 2 + 9, 0.6, 1.8), 'roofTeal', M(0, 4.6, 0))]), M(fr.p.x, fr.p.y + 8.2, fr.p.z, Math.atan2(fr.t.x, fr.t.z)));
      }
    }

    // ── The scenic arch bridge over the inlet ───────────────────────────────
    {
      const b0 = BRIDGE_FRAC - bHalfF;
      const b1 = BRIDGE_FRAC + bHalfF;
      // deck slab
      sweepPieces(lit, track, [new THREE.Vector2(-(hw + 1.3), -0.02), new THREE.Vector2(-(hw + 1.3), -1.6), new THREE.Vector2(hw + 1.3, -1.6), new THREE.Vector2(hw + 1.3, -0.02)], b0, b1, '#f3efe6', true, 300, 1);
      // railings: posts + top rail
      for (const s of [-1, 1]) {
        const rail = [new THREE.Vector2(s * (hw + 1.2), 1.05), new THREE.Vector2(s * (hw + 1.2), 1.2), new THREE.Vector2(s * (hw + 1.0), 1.2)];
        if (s < 0) rail.reverse();
        sweepPieces(ds, track, rail, b0, b1, '#f3efe6', false, 300, 1);
        const post = tpl([part(box(0.12, 1.15, 0.12), '#f3efe6', M(0, 0.58, 0))]);
        for (let a = -BRIDGE_HALF; a <= BRIDGE_HALF; a += 2.5) {
          const fr = track.frameAt(BRIDGE_FRAC + a / L);
          lit.add(post, M(fr.p.x + fr.r.x * s * (hw + 1.1), fr.p.y, fr.p.z + fr.r.z * s * (hw + 1.1)));
        }
        // lamp posts with glowing heads
        const lp = tpl([part(cyl(0.08, 0.1, 4.2, 6), '#5b8fd9', M(0, 2.1, 0))]);
        const lh = tpl([part(ico(0.32, 0), '#fff1cf', M(0, 4.45, 0))]);
        for (let a = -50; a <= 50; a += 25) {
          const fr = track.frameAt(BRIDGE_FRAC + a / L);
          const m = M(fr.p.x + fr.r.x * s * (hw + 1.1), fr.p.y, fr.p.z + fr.r.z * s * (hw + 1.1));
          lit.add(lp, m);
          glow.add(lh, m);
          lampHeads.push(new THREE.Vector3(fr.p.x + fr.r.x * s * (hw + 1.1), fr.p.y + 4.45, fr.p.z + fr.r.z * s * (hw + 1.1)));
        }
      }
      // twin arches under the deck with spandrel columns
      for (const s of [-1, 1]) {
        const pts3: THREE.Vector3[] = [];
        for (let k = 0; k <= 24; k++) {
          const a = -BRIDGE_HALF + (k / 24) * BRIDGE_HALF * 2;
          const fr = track.frameAt(BRIDGE_FRAC + a / L);
          const yTop = fr.p.y - 2.2;
          const y = -1 + (yTop + 1) * Math.cos((a / BRIDGE_HALF) * (Math.PI / 2));
          pts3.push(new THREE.Vector3(fr.p.x + fr.r.x * s * (hw - 0.6), y, fr.p.z + fr.r.z * s * (hw - 0.6)));
        }
        lit.addGeom(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts3), 32, 0.9, 6), '#f6efe3');
        const colT = tpl([part(box(0.5, 1, 0.5), '#f3efe6')]);
        for (let k = 2; k <= 22; k += 2) {
          const p = pts3[k];
          const a = -BRIDGE_HALF + (k / 24) * BRIDGE_HALF * 2;
          const fr = track.frameAt(BRIDGE_FRAC + a / L);
          const top = fr.p.y - 1.6;
          if (top - p.y < 0.4) continue;
          lit.add(colT, M(p.x, (p.y + top) / 2, p.z, Math.atan2(fr.t.x, fr.t.z), 1, top - p.y, 1));
        }
      }
      // abutment piers
      for (const a of [-BRIDGE_HALF, BRIDGE_HALF]) {
        const fr = track.frameAt(BRIDGE_FRAC + a / L);
        lit.add(tpl([part(box(hw * 2 + 3, 1, 4), '#d9d3c8')]), M(fr.p.x, (fr.p.y - 1.6 - 10) / 2, fr.p.z, Math.atan2(fr.t.x, fr.t.z), 1, fr.p.y - 1.6 + 10, 1));
      }
      // bunting along the bridge
      const fr = track.frameAt(BRIDGE_FRAC);
      birthdayGate(lit, atlas, M(fr.p.x, fr.p.y, fr.p.z, Math.atan2(fr.t.x, fr.t.z)), hw * 2 + 3.2, rnd);
      // a few boats bobbing in the inlet mouth (static)
      const boats = [boatTpl('#e2553e'), boatTpl('#5b8fd9'), boatTpl('#ffd866')];
      for (let i = 0; i < 3; i++) {
        const across = 60 + i * 45;
        const x = bf.p.x + bf.r.x * bSea * across + bf.t.x * (i - 1) * 18;
        const z = bf.p.z + bf.r.z * bSea * across + bf.t.z * (i - 1) * 18;
        if (H(x, z) < -2) lit.add(boats[i], M(x, -0.1, z, rnd() * 6));
      }
    }

    // ── Guardrails (skip tunnels, bridge and lay-bys) ──────────────────────
    const gaps = [
      [0.295, 0.315],
      [0.485, 0.53],
      [0.88, 0.9],
    ];
    guardrails(lit, track, hw + 1.1, (f) => inTunnel(f) || alongBridge(f) < BRIDGE_HALF + 2 || gaps.some(([a, b]) => f > a && f < b));

    // ── Seaside villages on the inland side ─────────────────────────────────
    for (const h of villageHouses) lit.add(seasideHouse(h.seed), at(h.frac, h.lat, { ground: false, yaw: h.yaw }).m);
    for (const [f0, f1, seed] of VILLAGES) {
      // a couple of houses on the sea side by the beach, plus lanterns along the road
      const pl = paperLanternTpls('#ffb26b');
      for (let k = 0; k < 10; k++) {
        const f = f0 + (k / 10) * (f1 - f0);
        for (const s of [-1, 1]) {
          const { m, x, y, z } = at(f, s * (hw + 1.7), { yaw: Math.PI / 2 });
          lit.add(pl.post, m);
          glow.add(pl.lan, m);
          if (k % 3 === 0) lampHeads.push(new THREE.Vector3(x, y + 2.6, z));
        }
      }
      const c = cafeTpls('#e8f6f2', '#5aa6a0');
      const fm = (f0 + f1) / 2;
      const cs = -seaSide(fm);
      const { m } = at(fm, cs * (hw + 12), { ground: false });
      lit.add(c.body, m);
      glow.add(c.glow, m);
      atlas.quad(atlas.text(seed === 10 ? '海カフェ · SEASIDE CAFÉ' : 'カフェ サバーイ · CAFÉ', '#ffffff', '#5aa6a0', { border: '#ffffff' }), m.clone().multiply(M(0, c.signY, c.signZ)), c.signW, c.signW / 4.57);
    }

    // ── Rest stop (checkpoint 2) ──────────────────────────────────────────
    {
      const s = seaSide(0.305);
      const plat = at(0.305, s * (hw + 8), { ground: false, yOff: -0.22, along: true });
      lit.add(tpl([part(box(12, 2.6, 22), 'stone', M(0, -1.0, 0)), part(box(12.1, 0.1, 22.1), '#e4ddd2', M(0, 0.28, 0))]), plat.m);
      const bench = benchTpl();
      for (let k = 0; k < 3; k++) lit.add(bench, at(0.301 + k * 0.004, s * (hw + 12), { ground: false, yOff: 0.08, yaw: Math.PI }).m);
      const vm = vendingTpls('#e8f6f2');
      for (const [f, l] of [
        [0.31, 2.4],
        [0.3105, 3.6],
      ]) {
        const { m } = at(f, -s * (hw + l));
        lit.add(vm.body, m);
        glow.add(vm.glow, m);
      }
      const sg = at(0.296, -s * (hw + 2));
      lit.add(tpl([part(box(0.14, 3.2, 0.14), '#5d6470', M(-1.7, 1.6, 0)), part(box(0.14, 3.2, 0.14), '#5d6470', M(1.7, 1.6, 0))]), sg.m);
      atlas.quad(atlas.text('休憩所 · REST STOP', '#ffffff', '#3f8f5f', { border: '#ffffff' }), sg.m.clone().multiply(M(0, 2.6, 0.08)), 4, 0.875, false, true);
    }

    // ── Lighthouse on a headland ────────────────────────────────────────────
    const lens = new THREE.Group();
    {
      const s = seaSide(0.89);
      const { x, z } = at(0.89, s * (hw + 30));
      const f = track.frameAt(0.89);
      const y = Math.max(H(x, z), f.p.y - 6);
      const p: THREE.BufferGeometry[] = [];
      p.push(part(cyl(8, 10, 14, 8), 'stone', M(0, -6, 0)));
      for (let i = 0; i < 6; i++) p.push(part(cyl(2.6 - i * 0.18, 2.8 - i * 0.18, 4, 10), i % 2 ? 'red' : 'white', M(0, 2 + i * 4, 0)));
      p.push(part(cyl(2.2, 2.2, 0.4, 10), '#2b2a2e', M(0, 24.2, 0)));
      p.push(part(cyl(2.9, 2.9, 0.3, 10), 'white', M(0, 24.0, 0)));
      for (let i = 0; i < 8; i++) p.push(part(box(0.1, 2.4, 0.1), 'white', M(Math.cos((i / 8) * Math.PI * 2) * 1.6, 25.6, Math.sin((i / 8) * Math.PI * 2) * 1.6)));
      p.push(part(cone(2.3, 2, 10), 'red', M(0, 27.8, 0)));
      p.push(part(ico(0.3, 0), 'gold', M(0, 29, 0)));
      // keeper's cottage
      p.push(part(box(6, 3.4, 5), 'white', M(7, 1.7, 3)));
      p.push(part(gableRoof(6.6, 5.6, 1.6), 'roofRed', M(7, 3.4, 3)));
      lit.add(tpl(p), M(x, y, z));
      glow.add(tpl([part(cyl(1.4, 1.4, 2.0, 8), '#fff2b0', M(0, 25.5, 0))]), M(x, y, z));
      const lensMesh = new THREE.Mesh(tplGeometry(tpl([part(box(0.5, 1.6, 3.4), '#ffffff'), part(box(3.4, 1.6, 0.5), '#fff4c0')])), lensMat);
      lens.add(lensMesh);
      lens.position.set(x, y + 25.5, z);
      group.add(lens);
      lampHeads.push(new THREE.Vector3(x, y + 25.5, z));
    }

    // ── Birthday Point: always-visible lookout + finale decorations ────────
    const deco = new THREE.Group();
    deco.name = 'birthday-decorations';
    const da = SignAtlas.forWorld('coast-birthday', 1024);
    {
      const frac = BIRTHDAY_FRAC;
      const s = seaSide(frac);
      const f = track.frameAt(frac);
      const head = Math.atan2(f.t.x, f.t.z);
      const cx = f.p.x + f.r.x * s * (hw + 10);
      const cz = f.p.z + f.r.z * s * (hw + 10);
      // local +X points out to sea, local Z runs along the road
      const base = M(cx, f.p.y, cz, s > 0 ? head + Math.PI : head);
      const L0 = (x: number, y: number, z: number, ry = 0, sx = 1, sy = sx, sz = sx) => base.clone().multiply(M(x, y, z, ry, sx, sy, sz));
      // lookout platform + railing (always there)
      const p: THREE.BufferGeometry[] = [];
      p.push(part(box(16, 3.2, 26), 'stone', M(0, -1.85, 0)));
      p.push(part(box(16.1, 0.1, 26.1), '#efe6d6', M(0, -0.2, 0)));
      for (let i = 0; i <= 13; i++) p.push(part(box(0.14, 1.1, 0.14), 'white', M(7.9, 0.35, -13 + i * 2)));
      p.push(part(box(0.16, 0.12, 26.2), 'white', M(7.9, 0.95, 0)));
      lit.add(tpl(p), base);

      // ── decorations (finale only) ──
      const dl = new ChunkBatch(400);
      const dg = new ChunkBatch(400, glowMat, { castShadow: false, receiveShadow: false, name: 'deco-glow' });
      const drnd = seeded(4949);
      // lantern arch over the platform
      const archPost = tpl([part(cyl(0.12, 0.12, 1, 6), 'cream')]);
      const lan = tpl([part(cyl(0.32, 0.32, 0.62, 8), '#ff9a5a'), part(cyl(0.2, 0.2, 0.08, 8), '#2b2a2e', M(0, 0.34, 0)), part(cyl(0.2, 0.2, 0.08, 8), '#2b2a2e', M(0, -0.34, 0))]);
      const arcPts: THREE.Vector3[] = [];
      for (let k = 0; k <= 24; k++) {
        const a = (k / 24) * Math.PI;
        arcPts.push(new THREE.Vector3(-2.5, 1.2 + Math.sin(a) * 6.5, Math.cos(a) * 9));
      }
      for (let k = 0; k < 24; k++) {
        const a3 = arcPts[k];
        const b3 = arcPts[k + 1];
        const len = a3.distanceTo(b3);
        const mid = a3.clone().add(b3).multiplyScalar(0.5);
        const phi = Math.atan2(b3.z - a3.z, b3.y - a3.y);
        dl.add(archPost, L0(mid.x, mid.y, mid.z).multiply(new THREE.Matrix4().makeRotationX(phi)).multiply(new THREE.Matrix4().makeScale(1.4, len, 1.4)));
      }
      for (const z of [-9, 9]) dl.add(archPost, L0(-2.5, 0.6, z, 0, 1.4, 1.2, 1.4));
      const lanColors = ['#ff9a5a', '#ffd866', '#ff8fb1', '#ffb26b'];
      for (let k = 1; k < 24; k += 2) {
        const pp = arcPts[k];
        dg.add(lan, L0(pp.x, pp.y - 0.55, pp.z), lanColors[k % lanColors.length]);
      }
      // string lights from the arch top to the platform corners
      for (const z of [-12, 12]) for (const x of [-6, 7]) addStringLights(dg, base, new THREE.Vector3(-2.5, 7.6, 0), new THREE.Vector3(x, 2.4, z), 0.9, 14);
      // little posts at the corners for the string lights
      for (const z of [-12, 12]) for (const x of [-6, 7]) dl.add(tpl([part(cyl(0.07, 0.08, 2.4, 6), 'cream', M(0, 1.2, 0)), part(ico(0.16, 0), 'gold', M(0, 2.45, 0))]), L0(x, 0, z));
      // the big glowing "49" in a marquee frame, facing the road (-X)
      {
        const fx = 6.2;
        const fy = 3.6;
        const frame: THREE.BufferGeometry[] = [];
        frame.push(part(box(0.5, 5.2, 7.6), '#e2553e', M(0, 0, 0)));
        frame.push(part(box(0.3, 4.6, 7.0), '#3a2f2c', M(-0.15, 0, 0)));
        for (const z of [-2.4, 2.4]) frame.push(part(box(0.3, 3.4, 0.3), '#f3efe6', M(0.3, -3.6, z)));
        dl.add(tpl(frame), L0(fx, fy, 0));
        const dig = [...digitParts('4', 3.4, -1.6, '#ffd27a', 0.3), ...digitParts('9', 3.4, 1.6, '#ffd27a', 0.3)];
        // digits are built in local XY; turn them to face -X
        dg.add(tpl(dig), L0(fx - 0.45, fy, 0, -Math.PI / 2));
        const bulbT = tpl([part(ico(0.13, 0), 'white')]);
        for (let i = 0; i < 16; i++) {
          const z = -3.6 + (i / 15) * 7.2;
          for (const y of [-2.45, 2.45]) dg.add(bulbT, L0(fx - 0.35, fy + y, z), i % 2 ? '#fff2c0' : '#ffc2d6');
        }
        for (let i = 1; i < 8; i++) for (const z of [-3.65, 3.65]) dg.add(bulbT, L0(fx - 0.35, fy - 2.45 + (i / 8) * 4.9, z), i % 2 ? '#fff2c0' : '#bfe8ff');
        // the banner above it
        const r = da.text('HAPPY 49th BIRTHDAY, DAD', '#e2553e', '#fff6e3', { border: '#ffd866' });
        dl.add(tpl([part(box(0.2, 0.2, 9.6), 'cream', M(0, 0, 0)), part(box(0.16, 4.8, 0.16), 'cream', M(0, -2.4, -4.7)), part(box(0.16, 4.8, 0.16), 'cream', M(0, -2.4, 4.7))]), L0(fx, fy + 4.9, 0));
        da.quad(r, L0(fx - 0.2, fy + 3.85, 0, -Math.PI / 2), 8.6, 8.6 / r.aspect, false, true);
        const r2 = da.text('sabaiii da neeee', '#ffffff', '#5aa6a0', { border: '#ffffff' });
        da.quad(r2, L0(-7.6, 1.2, -6, Math.PI / 2), 3.6, 3.6 / r2.aspect, false, true);
        dl.add(tpl([part(box(0.12, 1.3, 0.12), 'woodDark', M(0, 0.65, -1.4)), part(box(0.12, 1.3, 0.12), 'woodDark', M(0, 0.65, 1.4))]), L0(-7.7, 0, -6));
      }
      // cake table with a three-tier cake and candles
      {
        const t: THREE.BufferGeometry[] = [];
        t.push(part(cyl(1.1, 1.1, 0.1, 10), '#fff6e3', M(0, 0.95, 0)));
        t.push(part(cyl(1.15, 1.15, 0.25, 10), '#ff8fb1', M(0, 0.82, 0)));
        t.push(part(cyl(0.08, 0.12, 0.9, 6), 'woodDark', M(0, 0.45, 0)));
        t.push(part(cyl(0.55, 0.55, 0.06, 8), 'woodDark', M(0, 0.03, 0)));
        t.push(part(cyl(0.55, 0.58, 0.34, 10), '#fff6e3', M(0, 1.17, 0)));
        t.push(part(cyl(0.58, 0.58, 0.06, 10), '#ff8fb1', M(0, 1.06, 0)));
        t.push(part(cyl(0.4, 0.42, 0.28, 10), '#ffd0dc', M(0, 1.48, 0)));
        t.push(part(cyl(0.26, 0.28, 0.24, 10), '#fff6e3', M(0, 1.74, 0)));
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2;
          t.push(part(ico(0.06, 0), k % 2 ? '#e2553e' : '#7ec8ff', M(Math.cos(a) * 0.5, 1.36, Math.sin(a) * 0.5)));
        }
        const candles: THREE.BufferGeometry[] = [];
        const flames: THREE.BufferGeometry[] = [];
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2;
          const x = Math.cos(a) * 0.17;
          const z = Math.sin(a) * 0.17;
          candles.push(part(cyl(0.025, 0.025, 0.2, 4), k % 2 ? '#7ec8ff' : '#ffd866', M(x, 1.96, z)));
          flames.push(part(cone(0.04, 0.1, 4), '#ffcf6a', M(x, 2.12, z)));
        }
        dl.add(tpl([...t, ...candles]), L0(2.4, -0.15, 4.5));
        dg.add(tpl(flames), L0(2.4, -0.15, 4.5));
        // a couple of stools
        for (const [x, z] of [
          [1.0, 3.2],
          [3.8, 5.6],
        ])
          dl.add(tpl([part(cyl(0.3, 0.3, 0.08, 8), 'woodLight', M(0, 0.5, 0)), part(cyl(0.05, 0.05, 0.5, 4), 'woodDark', M(0, 0.25, 0))]), L0(x, -0.15, z));
      }
      // wrapped presents in a happy pile
      {
        const styles: [string, string][] = [
          ['#ff8fb1', '#ffd866'],
          ['#7ec8ff', '#ff5fa2'],
          ['#8ee6c4', '#e2553e'],
          ['#ffd866', '#5b8fd9'],
          ['#c58bff', '#fff6e3'],
          ['#f08a5d', '#8ee6c4'],
        ];
        const pile: [number, number, number, number][] = [
          [3.8, 2.0, 1.1, 0.9],
          [4.6, 3.0, 0.8, 0.7],
          [3.6, 3.2, 0.7, 0.6],
          [4.9, 1.6, 0.6, 0.5],
          [4.1, 2.4, 0.55, 0.45],
          [2.8, 1.4, 0.6, 0.5],
        ];
        pile.forEach(([x, z, w, h], i) => {
          const [paper, ribbon] = styles[i % styles.length];
          const y = i === 4 ? 0.75 : -0.15;
          dl.add(presentTpl(paper, ribbon, w, h, w), L0(x, y, z, drnd() * 1.5));
        });
      }
      // balloon bunches at the railing corners and by the "49"
      {
        const bcols = ['balloonPink', 'balloonBlue', 'balloonYellow', 'balloonMint', '#c58bff'] as const;
        const bt = bcols.map((c) => balloonTpl(c, 2.6));
        for (const [x, z] of [
          [7.6, -12.4],
          [7.6, 12.4],
          [6.6, -4.6],
          [6.6, 4.6],
          [-6.8, 10.6],
        ]) {
          for (let i = 0; i < 5; i++) {
            const lean = ((i % 2) * 2 - 1) * 0.18 * (0.5 + drnd());
            const m = L0(x, -0.15, z, (i / 5) * Math.PI * 2).multiply(new THREE.Matrix4().makeRotationZ(lean)).multiply(new THREE.Matrix4().makeScale(1, 0.9 + drnd() * 0.35, 1));
            dl.add(bt[(i + Math.floor(Math.abs(x + z))) % bt.length], m);
          }
        }
      }
      // bunting along the railing and across the arch
      addBunting(dl, L0(7.9, 0, 0, Math.PI / 2), 26, 2.2, 0.35, false, drnd);
      addBunting(dl, L0(-2.5, 0, 0, Math.PI / 2), 18, 5.6, 0.6, false, drnd);
      // paper lanterns on posts around the platform
      const pl = paperLanternTpls('#ff9a5a');
      for (const z of [-11, -5, 1, 7]) {
        dl.add(pl.post, L0(-6.8, -0.15, z));
        dg.add(pl.lan, L0(-6.8, -0.15, z));
      }
      deco.add(dl.build(), dg.build(), da.build());
    }
    deco.visible = false;
    group.add(deco);

    // ── Birthday gates across the road on the approach ────────────────────
    for (const f of [0.06, 0.455]) {
      const { m } = at(f, 0, { along: true });
      birthdayGate(lit, atlas, m, hw * 2 + 3.2, rnd);
    }

    // ── Sparse lamps along the coast road ──────────────────────────────────
    lampHeads.push(...streetLamps(lit, glow, track, 70, hw + 1.6, false, 0, 1, 7.5, (f) => inTunnel(f) || alongBridge(f) < BRIDGE_HALF + 6, '#5b8fd9'));

    group.add(far.build(), lit.build(), ds.build(), glow.build(), atlas.build());

    const tokens = Array.from({ length: 7 }, (_, k) => {
      const f = track.frameAt((k + 0.5) / 7 + 0.04);
      return new THREE.Vector3(f.p.x, f.p.y + 1.4, f.p.z);
    });

    return {
      id: 'coast',
      group,
      track,
      spawnFrac: 0.02,
      checkpoints: [
        { frac: 0.175, id: 'tunnel', en: 'Cliff Tunnel', ja: '崖のトンネル' },
        { frac: 0.305, id: 'rest', en: 'Seaside Rest Stop', ja: '海辺の休憩所' },
        { frac: 0.4, id: 'cliffs', en: 'Ocean Cliffs', ja: '海の断崖' },
      ],
      scenic: [
        { frac: 0.305, id: 'rest', en: 'Seaside Rest Stop', ja: '海辺の休憩所' },
        { frac: 0.89, id: 'lighthouse', en: 'Lighthouse Point', ja: '灯台岬' },
        { frac: BIRTHDAY_FRAC, id: 'birthday', en: 'Birthday Point', ja: 'バースデーポイント' },
      ],
      collectibles: tokens,
      destinationFrac: BIRTHDAY_FRAC,
      lampHeads,
      nightGlow: [
        { mat: CLOUD_MAT, day: 0.35, night: 0.03 },
        { mat: glowMat, day: 0.9, night: 1.5 },
        { mat: lensMat, day: 0.9, night: 1.8 },
        { mat: atlas.glowMat, day: 1, night: 1.15 },
        { mat: atlas.litMat, day: 0.08, night: 0.55 },
        { mat: da.litMat, day: 0.12, night: 0.6 },
      ],
      roadMat,
      fogScale: 0.7,
      decorations: deco,
      update(_dt, t, bike) {
        ocean.update(t, bike);
        clouds.update(t, bike);
        lens.rotation.y = t * 0.6;
      },
    };
  },
};
