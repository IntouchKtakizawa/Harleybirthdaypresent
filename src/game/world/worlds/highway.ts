// World 4 — The Endless Highway: a ~17 km four-lane loop through a toy-like
// patchwork of farmland, red-rock desert mesas, pine forest and blue lakes,
// with spinning wind turbines and green gantry signs.
import * as THREE from 'three';
import { Track, starLoop } from '../Track';
import { buildTerrain, cellHash, fbm, groves, ridged, scatter } from '../terrain';
import { guardrails } from '../props';
import { VC_MAT, col } from '../../style/lowpoly';
import { ChunkBatch, M, part, tpl, tplGeometry } from '../lowpoly/batch';
import { SignAtlas } from '../lowpoly/signs';
import { addRocks, addTrees, birthdayGate, box, cloudLayer, CLOUD_MAT, cone, cyl, gableRoof, glowMaterial, mountainRing } from '../lowpoly/kit';
import { dressRoad, qualityScale, seeded, type BuiltWorld, type WorldDef, cloudRing } from './common';
import type { Quality } from '../../save';

/** 0 = farmland, 1 = desert, 2 = forest, 3 = lakes, by angle. */
function biome(x: number, z: number) {
  const th = (Math.atan2(z, x) + Math.PI) / (Math.PI * 2);
  return Math.floor(th * 4) % 4;
}
function biomeBlend(x: number, z: number) {
  const th = ((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * 4;
  const f = th - Math.floor(th);
  return { a: Math.floor(th) % 4, b: (Math.floor(th) + 1) % 4, t: THREE.MathUtils.smoothstep(f, 0.8, 1) };
}

const FIELDS = ['#b5d98a', '#e8d27a', '#9cc77a', '#d9c27a', '#c4e09a', '#f2deb0', '#a8cf86'].map((c) => new THREE.Color(c));
const DESERT = ['#e9b98a', '#dfa27a', '#efc79a'].map((c) => new THREE.Color(c));

let reflMat: THREE.MeshBasicMaterial | null = null;

export const HIGHWAY: WorldDef = {
  id: 'highway',
  name: 'The Endless Highway',
  nameJa: '果てしないハイウェイ',
  blurb: 'Seventeen kilometres of four-lane highway through farmland, red-rock desert, forest and lakes.',
  music: 'highway_heavy',
  defaultTime: 'day',
  defaultWeather: 'clear',
  build(q: Quality): BuiltWorld {
    const rnd = seeded(4949);
    const qs = qualityScale(q);
    const R = 2600;
    const pts = starLoop(
      260,
      R,
      [
        [300, 2, 0.2],
        [120, 3, 1.4],
        [45, 7, 0.6],
      ],
      (th) => 30 + 16 * Math.sin(2 * th) + 9 * Math.sin(5 * th + 0.7),
    );
    const track = new Track(pts, 7.6, 1.6, 3);
    const hw = track.halfWidth;
    const group = new THREE.Group();
    const { group: roadG, roadMat } = dressRoad(track, 'highway', { color: '#c9c48e', width: 3 }, '#b49a74');
    group.add(roadG);

    // lakes: flat basins in the lake biome
    const lakes: { x: number; z: number; r: number }[] = [];
    {
      const lr = seeded(77);
      for (let k = 0; k < 5; k++) {
        const th = -Math.PI + Math.PI * 1.5 + (k / 5) * (Math.PI / 2) + 0.15;
        const r = R * (0.55 + lr() * 0.3);
        const x = Math.cos(th) * r;
        const z = Math.sin(th) * r;
        // keep lakes clear of the road so they never flood the carriageway
        const d = track.nearestBrute(x, z).dist;
        const lr0 = Math.min(120 + lr() * 160, d - 90);
        if (lr0 > 70) lakes.push({ x, z, r: lr0 });
      }
    }
    const lakeK = (x: number, z: number) => {
      let k = 0;
      for (const l of lakes) k = Math.max(k, 1 - THREE.MathUtils.smoothstep(Math.hypot(x - l.x, z - l.z), l.r * 0.75, l.r * 1.15));
      return k;
    };

    const size = 7000;
    const lake = col('#6cc6d8');
    const lakeEdge = col('sand');
    const forestC = col('forest');
    const pineC = col('#7fb069');
    const terrain = buildTerrain(track, {
      size,
      segments: q === 'low' ? 200 : 250,
      flatInner: hw + 3.5,
      blend: 60,
      roadDrop: 1.2,
      corridor: hw + 3.6,
      tiles: 8,
      natural: (x, z) => {
        const bm = biome(x, z);
        const base = 20 + fbm(x / 900, z / 900, 4, 2) * 60;
        let h = base;
        if (bm === 1) h = base + Math.pow(ridged(x / 500, z / 500, 3, 8), 2) * 160; // mesas
        else if (bm === 2) h = base + fbm(x / 300, z / 300, 3, 6) * 70;
        else if (bm === 3) h = base - 15 + fbm(x / 400, z / 400, 3, 4) * 40;
        const lk = lakeK(x, z);
        if (lk > 0) h = THREE.MathUtils.lerp(h, Math.min(h, base - 22), lk);
        return h;
      },
      color: (x, z, h, slope, near, out) => {
        const { a, b, t } = biomeBlend(x, z);
        const pick = (bm: number, o: THREE.Color) => {
          if (bm === 0) return o.copy(FIELDS[Math.floor(cellHash(x / 120 + 0.3 * Math.sin(z / 300), z / 90, 5) * FIELDS.length)]);
          if (bm === 1) return o.copy(DESERT[Math.floor(cellHash(x / 260, z / 260, 9) * DESERT.length)]);
          if (bm === 2) return o.copy(forestC).lerp(pineC, fbm(x / 120, z / 120, 2, 3));
          return o.copy(FIELDS[0]).lerp(FIELDS[2], fbm(x / 150, z / 150, 2, 7));
        };
        pick(a, out);
        if (t > 0) out.lerp(pick(b, new THREE.Color()), t);
        if (slope > 0.35) out.lerp(new THREE.Color(biome(x, z) === 1 ? '#c9764f' : '#b8b2a7'), Math.min(1, (slope - 0.35) * 2.2));
        const lk = lakeK(x, z);
        if (lk > 0.2) out.lerp(lakeEdge, Math.min(1, (lk - 0.2) * 3));
        if (near && near.dist < hw + 7) out.lerp(col('#d9c9a3'), 0.3);
      },
    });
    group.add(terrain.mesh);
    const H = terrain.heightAt;

    if (!reflMat) reflMat = glowMaterial();
    const lit = new ChunkBatch(700);
    const refl = new ChunkBatch(700, reflMat, { castShadow: false, receiveShadow: false, name: 'reflectors' });
    const far = new ChunkBatch(2500, undefined, { castShadow: false, receiveShadow: false, name: 'mountains' });
    const atlas = SignAtlas.forWorld('highway', 1024);

    // lake water: flat faceted disks
    for (const l of lakes) {
      const y = H(l.x, l.z) + 6;
      const g = new THREE.CircleGeometry(l.r * 0.98, 14);
      g.rotateX(-Math.PI / 2);
      lit.add(tpl([part(g, lake)]), M(l.x, Math.max(y, 0), l.z));
    }

    // horizon mountains + clouds
    mountainRing(far, rnd, 3550, 4600, 60, 220, 600, ['#9fbf8a', '#b0bfb0', '#bcc6d6'], 520, 0);
    const clouds = cloudLayer(18, rnd, cloudRing(q).radius, cloudRing(q).height);
    group.add(clouds.group);

    // ── Scenery per biome ─────────────────────────────────────────────────
    const onH = (v: THREE.Vector2) => ({ x: v.x, y: H(v.x, v.y), z: v.y });
    const area = { size: 6400 };
    const forestPts = groves(track, Math.round(300 * qs), 10, area, 18, rnd, (x, z) => (biome(x, z) === 2 || (biome(x, z) === 3 && rnd() < 0.35)) && lakeK(x, z) < 0.1, 34).filter((v) => lakeK(v.x, v.y) < 0.1).map(onH);
    addTrees(lit, 'cedar', forestPts.slice(0, Math.floor(forestPts.length * 0.55)), rnd, 1.3);
    addTrees(lit, 'pine', forestPts.slice(Math.floor(forestPts.length * 0.55)), rnd, 1.3);
    // denser roadside woods where the rider actually looks
    const roadside = (d: number) => (x: number, z: number, n: { dist: number } | null) => !!n && n.dist < d;
    const nearForest = scatter(track, Math.round(1500 * qs), area, 16, rnd, (x, z, n) => roadside(220)(x, z, n) && (biome(x, z) === 2 || biome(x, z) === 3) && lakeK(x, z) < 0.1).map(onH);
    addTrees(lit, 'pine', nearForest.filter((_, i) => i % 3 !== 0), rnd, 1.25);
    addTrees(lit, 'broadleaf', nearForest.filter((_, i) => i % 3 === 0), rnd, 1.25);
    addTrees(lit, 'poplar', groves(track, Math.round(120 * qs), 6, area, 16, rnd, (x, z, n) => roadside(260)(x, z, n) && biome(x, z) === 0, 30).map(onH), rnd, 1.2);
    addTrees(lit, 'poplar', scatter(track, Math.round(500 * qs), area, 18, rnd, (x, z) => biome(x, z) === 0).map(onH), rnd, 1.2);
    addTrees(lit, 'broadleaf', scatter(track, Math.round(300 * qs), area, 18, rnd, (x, z) => (biome(x, z) === 0 || biome(x, z) === 3) && lakeK(x, z) < 0.1).map(onH), rnd, 1.3);
    addTrees(lit, 'cactus', scatter(track, Math.round(420 * qs), area, 12, rnd, (x, z) => biome(x, z) === 1).map(onH), rnd, 1.2);
    addRocks(lit, scatter(track, Math.round(380 * qs), area, 16, rnd, (x, z) => biome(x, z) === 1).map(onH), rnd, '#d98c62', 1.6);
    addTrees(lit, 'sakura', scatter(track, Math.round(140 * qs), area, 14, rnd, (x, z) => biome(x, z) === 3 && lakeK(x, z) < 0.05).map(onH), rnd, 1.2);

    // little farms: barns and silos in the farmland
    {
      const barn = tpl([
        part(box(10, 6, 7), 'red', M(0, 3, 0)),
        part(gableRoof(10.6, 7.8, 3), 'cream', M(0, 6, 0)),
        part(box(3, 4, 0.1), 'white', M(0, 2, 3.52)),
        part(box(14, 2.6, 10), 'dirt', M(0, -1.2, 0)),
      ]);
      const silo = tpl([part(cyl(2, 2, 10, 8), '#e7e1d6', M(0, 5, 0)), part(cone(2.2, 2, 8), '#5b7fa6', M(0, 11, 0))]);
      const farms = scatter(track, Math.round(26 * Math.max(0.6, qs)), area, 40, rnd, (x, z) => biome(x, z) === 0);
      for (const p of farms) {
        const y = H(p.x, p.y);
        const ry = rnd() * 6;
        lit.add(barn, M(p.x, y, p.y, ry));
        lit.add(silo, M(p.x + Math.cos(ry) * 9, H(p.x + Math.cos(ry) * 9, p.y - Math.sin(ry) * 9), p.y - Math.sin(ry) * 9));
      }
    }

    // ── Wind turbines: static masts in the batch, rotors instanced ─────────
    const turbinePts = scatter(track, Math.round(24 * Math.max(0.5, qs)), area, 120, rnd, (x, z) => biome(x, z) === 0);
    const rotor = tplGeometry(
      tpl([
        part(cone(1.0, 1.6, 6), '#f6f3ee', M(0, 0, 0.6, 0, 1, 1, 1, Math.PI / 2)),
        ...[0, 1, 2].map((k) => part(box(1.4, 34, 0.35), '#f6f3ee', new THREE.Matrix4().makeRotationZ((k / 3) * Math.PI * 2).multiply(M(0, 17, 0, 0, 1, 1, 1, 0, 0.0)))),
        part(box(1.42, 4, 0.36), '#e2553e', new THREE.Matrix4().makeRotationZ(0).multiply(M(0, 32, 0))),
        part(box(1.42, 4, 0.36), '#e2553e', new THREE.Matrix4().makeRotationZ((1 / 3) * Math.PI * 2).multiply(M(0, 32, 0))),
        part(box(1.42, 4, 0.36), '#e2553e', new THREE.Matrix4().makeRotationZ((2 / 3) * Math.PI * 2).multiply(M(0, 32, 0))),
      ]),
    );
    const rotors = new THREE.InstancedMesh(rotor, VC_MAT, Math.max(1, turbinePts.length));
    rotors.count = turbinePts.length;
    rotors.castShadow = true;
    rotors.frustumCulled = false;
    rotors.name = 'rotors';
    const turbines: { pos: THREE.Vector3; yaw: number; spin: number }[] = [];
    {
      const mast = tpl([part(cyl(0.9, 1.6, 70, 8), '#f6f3ee', M(0, 35, 0)), part(box(3, 3, 7), '#f6f3ee', M(0, 70, 0)), part(cyl(3, 3.4, 1.2, 8), '#c9c3b8', M(0, 0.4, 0))]);
      for (const p of turbinePts) {
        const y = H(p.x, p.y);
        const yaw = rnd() * Math.PI * 2;
        lit.add(mast, M(p.x, y, p.y, yaw));
        turbines.push({ pos: new THREE.Vector3(p.x + Math.sin(yaw) * 3.6, y + 70, p.y + Math.cos(yaw) * 3.6), yaw, spin: rnd() * 6 });
      }
    }
    group.add(rotors);
    const _q = new THREE.Quaternion();
    const _e = new THREE.Euler();
    const _m = new THREE.Matrix4();
    const _one = new THREE.Vector3(1, 1, 1);
    const setRotors = (t: number) => {
      turbines.forEach((tb, i) => {
        _e.set(0, tb.yaw, tb.spin + t * (0.5 + (i % 3) * 0.1), 'YXZ');
        _q.setFromEuler(_e);
        _m.compose(tb.pos, _q, _one);
        rotors.setMatrixAt(i, _m);
      });
      rotors.instanceMatrix.needsUpdate = true;
    };
    setRotors(0);

    // ── Edge guardrails (no median: the whole carriageway is yours) ───────
    guardrails(lit, track, hw + 2.2, undefined, '#f3efe6', '#9aa0a8', 9);

    // ── Overhead gantry signs ──────────────────────────────────────────────
    const signTexts = ['次の出口 49 km · NEXT EXIT 49 km', '京都 KYOTO 49 km', '東京 TOKYO →', 'SABAIII DA NEEEE ↑', 'ミヤコレンタカー · MIYAKO RENTACAR', 'ENDLESS ROAD ↑'];
    signTexts.forEach((txt, k) => {
      const f = track.frameAt(k / signTexts.length + 0.07);
      const head = Math.atan2(f.t.x, f.t.z);
      const span = hw * 2 + 6;
      const m = M(f.p.x, f.p.y, f.p.z, head);
      const p: THREE.BufferGeometry[] = [];
      for (const s of [-1, 1]) {
        p.push(part(cyl(0.28, 0.34, 8, 8), '#9aa0a8', M((s * span) / 2, 4, 0)));
        p.push(part(cyl(0.6, 0.7, 0.4, 8), '#c9c3b8', M((s * span) / 2, 0.2, 0)));
      }
      p.push(part(box(span, 0.5, 0.5), '#9aa0a8', M(0, 7.6, 0)));
      p.push(part(box(span - 2, 0.3, 0.3), '#9aa0a8', M(0, 6.2, 0)));
      p.push(part(box(12.4, 3.0, 0.2), '#2f7a4a', M(-span / 4, 6.95, -0.3)));
      lit.add(tpl(p), m);
      // board faces oncoming riders (they travel along +t)
      atlas.quad(atlas.text(txt, '#ffffff', '#2f7a4a', { border: '#ffffff' }), m.clone().multiply(M(-span / 4, 6.95, -0.42, Math.PI)), 12, 2.62);
    });

    // ── Reflector posts (glow a little at night) ──────────────────────────
    {
      const post = tpl([part(cyl(0.07, 0.07, 1.1, 4), '#f6f3ea', M(0, 0.55, 0, Math.PI / 4))]);
      const cap = tpl([part(box(0.16, 0.18, 0.16), '#ffb24a', M(0, 1.0, 0))]);
      for (const side of [-1, 1])
        for (const pl of track.placements(50, side * (hw + 2.6))) {
          const m = M(pl.p.x, pl.p.y, pl.p.z, pl.heading);
          lit.add(post, m);
          refl.add(cap, m);
        }
    }

    // ── Birthday gates across the carriageway ─────────────────────────────
    for (const f of [0.03, 0.27, 0.52, 0.77]) {
      const fr = track.frameAt(f);
      birthdayGate(lit, atlas, M(fr.p.x, fr.p.y, fr.p.z, Math.atan2(fr.t.x, fr.t.z)), hw * 2 + 6, rnd);
    }

    group.add(far.build(), lit.build(), refl.build(), atlas.build());

    const tokens = Array.from({ length: 7 }, (_, k) => {
      const f = track.frameAt((k + 0.5) / 7);
      const lat = (k % 4) * 2.5 - 3.75;
      return new THREE.Vector3(f.p.x + f.r.x * lat, f.p.y + 1.4, f.p.z + f.r.z * lat);
    });

    return {
      id: 'highway',
      group,
      track,
      spawnFrac: 0.01,
      checkpoints: [],
      scenic: [
        { frac: 0.1, id: 'farm', en: 'Farmland', ja: '田園' },
        { frac: 0.35, id: 'desert', en: 'Red Rock Desert', ja: '赤い岩の砂漠' },
        { frac: 0.6, id: 'forest', en: 'Deep Forest', ja: '深い森' },
        { frac: 0.85, id: 'lakes', en: 'Lake District', ja: '湖水地方' },
      ],
      collectibles: tokens,
      lampHeads: [],
      nightGlow: [
        { mat: CLOUD_MAT, day: 0.35, night: 0.03 },
        { mat: reflMat, day: 0.8, night: 1.6 },
        { mat: atlas.glowMat, day: 1, night: 1.1 },
        { mat: atlas.litMat, day: 0.06, night: 0.5 },
      ],
      roadMat,
      fogScale: 0.55,
      update(_dt, t, bike) {
        clouds.update(t, bike);
        setRotors(t);
      },
    };
  },
};
