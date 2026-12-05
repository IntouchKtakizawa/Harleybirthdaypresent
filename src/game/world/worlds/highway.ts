// World 4 — The Endless Highway: a ~17 km four-lane loop through farmland,
// red-rock desert, forest and lakes. Built for cruising and loud music.
import * as THREE from 'three';
import { Track, starLoop } from '../Track';
import { buildTerrain, fbm, ridged, scatter } from '../terrain';
import { groundTexture, signTexture } from '../textures';
import { forest, guardrails, rocks, instanced } from '../props';
import { dressRoad, qualityScale, seeded, type BuiltWorld, type WorldDef } from './common';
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

const BIOME_COL = ['#6f8a3c', '#b0744a', '#3b5a2d', '#5f7f45'];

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
    const group = new THREE.Group();
    const { group: roadG, roadMat } = dressRoad(track, 'highway', { color: '#77705e', width: 3 }, '#5a5040');
    group.add(roadG);

    const size = 7000;
    const terrain = buildTerrain(track, {
      size,
      segments: q === 'low' ? 260 : 380,
      flatInner: track.halfWidth + 3.5,
      blend: 60,
      roadDrop: 1.2,
      map: groundTexture('field'),
      repeat: 600,
      natural: (x, z) => {
        const bm = biome(x, z);
        const base = 20 + fbm(x / 900, z / 900, 4, 2) * 60;
        if (bm === 1) return base + Math.pow(ridged(x / 500, z / 500, 4, 8), 2) * 160; // mesas
        if (bm === 2) return base + fbm(x / 300, z / 300, 4, 6) * 70;
        if (bm === 3) return base - 15 + fbm(x / 400, z / 400, 3, 4) * 40;
        return base;
      },
      color: (x, z, h, slope, near, out) => {
        const { a, b, t } = biomeBlend(x, z);
        out.set(BIOME_COL[a]).lerp(new THREE.Color(BIOME_COL[b]), t);
        out.lerp(new THREE.Color('#000000'), fbm(x / 80, z / 80, 2, 3) * 0.25);
        if (slope > 0.4) out.lerp(new THREE.Color(biome(x, z) === 1 ? '#9a5a36' : '#6b6458'), Math.min(1, (slope - 0.4) * 2));
      },
    });
    group.add(terrain.mesh);
    const H = terrain.heightAt;

    // lakes
    const lakeMat = new THREE.MeshPhysicalMaterial({ color: '#1d4a5c', roughness: 0.06, metalness: 0.1, clearcoat: 1 });
    for (let k = 0; k < 5; k++) {
      const th = -Math.PI + Math.PI * 1.5 + (k / 5) * (Math.PI / 2) + 0.15;
      const r = R * (0.55 + rnd() * 0.3);
      const x = Math.cos(th) * r;
      const z = Math.sin(th) * r;
      const lake = new THREE.Mesh(new THREE.CircleGeometry(120 + rnd() * 160, 40), lakeMat);
      lake.rotation.x = -Math.PI / 2;
      lake.position.set(x, H(x, z) + 1.5, z);
      group.add(lake);
    }

    // scenery per biome
    const forestPts = scatter(track, Math.round(2600 * qs), { size: 6400 }, 16, rnd, (x, z) => biome(x, z) === 2 || (biome(x, z) === 3 && rnd() < 0.4)).map((v) => ({ x: v.x, y: H(v.x, v.y), z: v.y }));
    group.add(forest('cedar', forestPts.slice(0, Math.floor(forestPts.length * 0.6)), rnd));
    group.add(forest('broadleaf', forestPts.slice(Math.floor(forestPts.length * 0.6)), rnd));
    const farmTrees = scatter(track, Math.round(500 * qs), { size: 6400 }, 16, rnd, (x, z) => biome(x, z) === 0).map((v) => ({ x: v.x, y: H(v.x, v.y), z: v.y }));
    group.add(forest('broadleaf', farmTrees, rnd));
    const desertRocks = scatter(track, Math.round(500 * qs), { size: 6400 }, 16, rnd, (x, z) => biome(x, z) === 1).map((v) => ({ x: v.x, y: H(v.x, v.y), z: v.y }));
    group.add(rocks(desertRocks, rnd, '#a0603a'));

    // wind turbines on the farmland ridges
    const turbines: THREE.Group[] = [];
    {
      const tw = new THREE.MeshStandardMaterial({ color: '#eef0f2', roughness: 0.5 });
      const pts2 = scatter(track, Math.round(24 * Math.max(0.5, qs)), { size: 6400 }, 120, rnd, (x, z) => biome(x, z) === 0);
      for (const p of pts2) {
        const g = new THREE.Group();
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.6, 70, 12), tw);
        mast.position.y = 35;
        g.add(mast);
        const hub = new THREE.Group();
        hub.position.set(0, 70, 2);
        const nac = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 7), tw);
        nac.position.set(0, 70, 0);
        g.add(nac);
        for (let k = 0; k < 3; k++) {
          const blade = new THREE.Mesh(new THREE.BoxGeometry(1.4, 34, 0.4), tw);
          blade.position.y = 17;
          const holder = new THREE.Group();
          holder.rotation.z = (k / 3) * Math.PI * 2;
          holder.add(blade);
          hub.add(holder);
        }
        g.add(hub);
        g.userData.hub = hub;
        g.position.set(p.x, H(p.x, p.y), p.y);
        g.rotation.y = rnd() * Math.PI * 2;
        group.add(g);
        turbines.push(g);
      }
    }

    // edge guardrails (no median: the whole carriageway is yours)
    group.add(guardrails(track, track.halfWidth + 2.2));

    // overhead gantry signs every ~2.5 km
    const signTexts = ['次の出口 49 km · NEXT EXIT 49 km', '京都 KYOTO 49 km', '東京 TOKYO →', 'SABAIII DA NEEEE ↑', 'ミヤコレンタカー · MIYAKO RENTACAR', 'ENDLESS ROAD ↑'];
    signTexts.forEach((txt, k) => {
      const f = track.frameAt(k / signTexts.length + 0.07);
      const g = new THREE.Group();
      const steel = new THREE.MeshStandardMaterial({ color: '#8c9096', metalness: 0.7, roughness: 0.4 });
      const span = track.halfWidth * 2 + 6;
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 8), steel);
        post.position.set((s * span) / 2, 4, 0);
        g.add(post);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(span, 0.4, 0.4), steel);
      beam.position.y = 7.6;
      g.add(beam);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(12, 2.6), new THREE.MeshStandardMaterial({ map: signTexture(txt, '#ffffff', '#1b6b3a'), side: THREE.DoubleSide, emissive: new THREE.Color('#ffffff'), emissiveMap: signTexture(txt, '#ffffff', '#1b6b3a'), emissiveIntensity: 0.25 }));
      board.position.set(-span / 4, 7.0, 0.3);
      board.rotation.y = Math.PI;
      g.add(board);
      g.position.copy(f.p);
      g.rotation.y = Math.atan2(f.t.x, f.t.z);
      group.add(g);
    });

    // reflector posts
    const posts: { x: number; y: number; z: number; ry: number }[] = [];
    for (const side of [-1, 1])
      for (const pl of track.placements(50, side * (track.halfWidth + 2.6))) posts.push({ x: pl.p.x, y: pl.p.y, z: pl.p.z, ry: pl.heading });
    const reflMat = new THREE.MeshStandardMaterial({ color: '#f4f4f4', emissive: new THREE.Color('#ff9a2a'), emissiveIntensity: 0.3 });
    const pg = new THREE.BoxGeometry(0.12, 1.1, 0.12);
    pg.translate(0, 0.55, 0);
    group.add(instanced(pg, reflMat, posts, false));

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
      nightGlow: [{ mat: reflMat, day: 0.3, night: 2 }],
      roadMat,
      fogScale: 0.55,
      update(dt) {
        turbines.forEach((t, i) => ((t.userData.hub as THREE.Group).rotation.z += dt * (0.5 + (i % 3) * 0.1)));
      },
    };
  },
};
