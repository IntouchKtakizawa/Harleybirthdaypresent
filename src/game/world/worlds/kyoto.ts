// World 1 — Kyoto Mountain Roads: winding forest roads, a torii, a shrine,
// a temple gate inspired by Obaku, a village and a sunset overlook.
import * as THREE from 'three';
import { Track, starLoop } from '../Track';
import { buildTerrain, fbm, ridged, scatter } from '../terrain';
import { groundTexture, signTexture } from '../textures';
import { forest, guardrails, house, shrine, stoneLantern, templeGate, torii, paperLantern, bench, vendingMachine, rocks } from '../props';
import { dressRoad, qualityScale, seeded, type BuiltWorld, type WorldDef } from './common';
import type { Quality } from '../../save';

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
    const group = new THREE.Group();
    const { group: roadG, roadMat } = dressRoad(track, 'country', { color: '#5b5546', width: 1.6 }, '#3a3426');
    group.add(roadG);

    // Terrain: mountains rising away from the road, a valley inside the loop.
    const size = 2200;
    const terrain = buildTerrain(track, {
      size,
      segments: q === 'low' ? 200 : 300,
      flatInner: track.halfWidth + 1.8,
      blend: 26,
      roadDrop: 0.4,
      map: groundTexture('forest'),
      repeat: 200,
      natural: (x, z) => {
        const r = Math.hypot(x, z);
        const rim = THREE.MathUtils.smoothstep(r, 700, 1050) * 160;
        const hills = fbm(x / 260, z / 260, 5, 3) * 90 + ridged(x / 420, z / 420, 4, 7) * 70;
        const valley = (1 - THREE.MathUtils.smoothstep(r, 0, 520)) * -10;
        return hills - 20 + rim + valley;
      },
      color: (x, z, h, slope, near, out) => {
        const n = fbm(x / 40, z / 40, 3, 11);
        out.set('#3d5a2c').lerp(new THREE.Color('#2b4122'), n);
        if (slope > 0.35) out.lerp(new THREE.Color('#6b655b'), Math.min(1, (slope - 0.35) * 3));
        if (near && near.dist < 9) out.lerp(new THREE.Color('#5b5546'), 0.5);
        if (h > 120) out.lerp(new THREE.Color('#6f7660'), Math.min(1, (h - 120) / 60));
      },
    });
    group.add(terrain.mesh);
    const H = terrain.heightAt;

    // Forests: cedar dominant, autumn maples near the road.
    const treeArea = { size: size * 0.95 };
    const cedarPts = scatter(track, Math.round(2600 * qs), treeArea, 12, rnd).map((v) => ({ x: v.x, y: H(v.x, v.y), z: v.y }));
    group.add(forest('cedar', cedarPts, rnd));
    const maplePts = scatter(track, Math.round(700 * qs), { size: 1500 }, 9, rnd, (x, z, n) => !!n && n.dist < 60).map((v) => ({ x: v.x, y: H(v.x, v.y), z: v.y }));
    group.add(forest('maple', maplePts, rnd));
    const rockPts = scatter(track, Math.round(160 * qs), treeArea, 10, rnd).map((v) => ({ x: v.x, y: H(v.x, v.y), z: v.y }));
    group.add(rocks(rockPts, rnd));

    // Guardrails, with gaps for the village and viewpoints.
    const gaps = [
      [0.165, 0.2],
      [0.4, 0.45],
      [0.64, 0.69],
      [0.86, 0.96],
    ];
    group.add(guardrails(track, track.halfWidth + 1.1, 0, 1, (f) => gaps.some(([a, b]) => f > a && f < b)));

    const lanternMat = new THREE.MeshStandardMaterial({ color: '#ffe1a8', emissive: new THREE.Color('#ffb04a'), emissiveIntensity: 0.4, roughness: 0.6 });
    const paperMat = new THREE.MeshStandardMaterial({ color: '#f3e3c4', emissive: new THREE.Color('#ff8a2a'), emissiveIntensity: 0.4, roughness: 0.7 });
    const lampHeads: THREE.Vector3[] = [];

    const placeAt = (obj: THREE.Object3D, frac: number, lateral: number, faceRoad = true, yOff = 0) => {
      const f = track.frameAt(frac);
      const x = f.p.x + f.r.x * lateral;
      const z = f.p.z + f.r.z * lateral;
      obj.position.set(x, (Math.abs(lateral) > 8 ? H(x, z) : f.p.y) + yOff, z);
      const head = Math.atan2(f.t.x, f.t.z);
      obj.rotation.y = faceRoad ? head + (lateral > 0 ? -Math.PI / 2 : Math.PI / 2) : head;
      group.add(obj);
      return obj;
    };

    // Torii spanning the road (checkpoint 1) + approach lanterns
    const t1 = torii(track.halfWidth * 2 + 3.5, 9);
    placeAt(t1, 0.18, 0, false);
    t1.position.y = track.frameAt(0.18).p.y;
    for (let k = 0; k < 6; k++) {
      for (const s of [-1, 1]) {
        const l = stoneLantern(lanternMat);
        placeAt(l, 0.165 + k * 0.004, s * (track.halfWidth + 2.2));
        lampHeads.push(l.position.clone().add(new THREE.Vector3(0, 2, 0)));
      }
    }
    // Shrine beside the road
    const sh = shrine();
    placeAt(sh, 0.19, -(track.halfWidth + 13));
    const t2 = torii(5, 5);
    placeAt(t2, 0.19, -(track.halfWidth + 5.5));

    // Obaku temple gate (checkpoint 2)
    const gate = templeGate('黄檗');
    placeAt(gate, 0.425, track.halfWidth + 14);
    const gate2 = torii(track.halfWidth * 2 + 3, 7.5);
    placeAt(gate2, 0.42, 0, false);
    gate2.position.y = track.frameAt(0.42).p.y;
    (gate2.children as THREE.Mesh[]).forEach((m) => {
      if (m.material && (m.material as THREE.MeshStandardMaterial).color?.getHexString?.() === 'c23b22') {
        m.material = new THREE.MeshStandardMaterial({ color: '#3b2a1e', roughness: 0.7 });
      }
    });

    // Overlook (checkpoint 3): platform, benches, railing
    {
      const f = track.frameAt(0.665);
      const plat = new THREE.Mesh(new THREE.BoxGeometry(14, 0.6, 10), new THREE.MeshStandardMaterial({ color: '#8d8a84', roughness: 0.9 }));
      placeAt(plat, 0.665, track.halfWidth + 7.5, false, -0.25);
      plat.position.y = f.p.y - 0.25;
      for (let k = 0; k < 2; k++) {
        const b = bench();
        placeAt(b, 0.662 + k * 0.006, track.halfWidth + 10);
        b.position.y = f.p.y + 0.05;
      }
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.2), new THREE.MeshStandardMaterial({ map: signTexture('展望台 · OVERLOOK', '#f3e7cf', '#3b2a1e'), roughness: 0.6 }));
      placeAt(sign, 0.656, track.halfWidth + 2.5, true, 1.8);
      sign.rotation.y += Math.PI;
    }

    // Village (checkpoint 4): machiya-style houses, paper lanterns, a vending machine
    for (let k = 0; k < Math.round(16 * Math.max(0.5, qs)); k++) {
      const frac = 0.87 + (k / 16) * 0.09;
      const side = k % 2 === 0 ? 1 : -1;
      const h = house(k * 7 + 3);
      placeAt(h, frac, side * (track.halfWidth + 9 + (k % 3) * 2));
    }
    for (let k = 0; k < 24; k++) {
      const frac = 0.875 + k * 0.0035;
      for (const s of [-1, 1]) {
        const f = track.frameAt(frac);
        const lx = f.p.x + f.r.x * s * (track.halfWidth + 1.6);
        const lz = f.p.z + f.r.z * s * (track.halfWidth + 1.6);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3), new THREE.MeshStandardMaterial({ color: '#2a2018' }));
        pole.position.set(lx, f.p.y + 1.5, lz);
        group.add(pole);
        const lan = paperLantern(paperMat);
        lan.position.set(lx, f.p.y + 3.1, lz);
        group.add(lan);
        if (k % 4 === 0) lampHeads.push(lan.position.clone());
      }
    }
    const vm = vendingMachine();
    placeAt(vm, 0.905, track.halfWidth + 2.4);

    // Miyako Rentacar easter egg: a little rental shop in the village
    {
      const shop = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(9, 4, 6), new THREE.MeshStandardMaterial({ color: '#eef0f2', roughness: 0.6 }));
      body.position.y = 2;
      shop.add(body);
      const signMat = new THREE.MeshStandardMaterial({ map: signTexture('ミヤコレンタカー', '#ffffff', '#1f4e8c'), emissive: new THREE.Color('#ffffff'), emissiveMap: signTexture('ミヤコレンタカー', '#ffffff', '#1f4e8c'), emissiveIntensity: 0.5 });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.6), signMat);
      sign.position.set(0, 4.8, 3.01);
      shop.add(sign);
      const sub = new THREE.Mesh(new THREE.PlaneGeometry(5, 0.8), new THREE.MeshStandardMaterial({ map: signTexture('MIYAKO RENTACAR · 旅の相棒', '#1f4e8c', '#ffffff') }));
      sub.position.set(0, 3.4, 3.02);
      shop.add(sub);
      // a tidy little rental car out front
      const car = new THREE.Group();
      const cb = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.7, 3.9), new THREE.MeshPhysicalMaterial({ color: '#f5f5f5', clearcoat: 1, roughness: 0.25 }));
      cb.position.y = 0.65;
      car.add(cb);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.6, 2), new THREE.MeshPhysicalMaterial({ color: '#2a3442', roughness: 0.1, metalness: 0.3 }));
      cab.position.set(0, 1.25, -0.2);
      car.add(cab);
      for (const [x, z] of [
        [-0.8, 1.3],
        [0.8, 1.3],
        [-0.8, -1.3],
        [0.8, -1.3],
      ]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.25, 16), new THREE.MeshStandardMaterial({ color: '#111' }));
        w.rotation.z = Math.PI / 2;
        w.position.set(x, 0.33, z);
        car.add(w);
      }
      car.position.set(-2, 0, 5.2);
      car.rotation.y = 0.3;
      shop.add(car);
      shop.traverse((o) => ((o as THREE.Mesh).castShadow = true));
      placeAt(shop, 0.93, -(track.halfWidth + 12));
    }

    // Distant pagoda on a hill for silhouette
    {
      const pag = new THREE.Group();
      const wood = new THREE.MeshStandardMaterial({ color: '#4a2e20', roughness: 0.8 });
      const roofM = new THREE.MeshStandardMaterial({ color: '#2f3237', roughness: 0.6 });
      for (let i = 0; i < 5; i++) {
        const s = 1 - i * 0.13;
        const b = new THREE.Mesh(new THREE.BoxGeometry(7 * s, 3.2, 7 * s), wood);
        b.position.y = 1.6 + i * 4;
        pag.add(b);
        const r = new THREE.Mesh(new THREE.ConeGeometry(7.5 * s, 1.6, 4), roofM);
        r.rotation.y = Math.PI / 4;
        r.position.y = 3.6 + i * 4;
        pag.add(r);
      }
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.25, 7), new THREE.MeshStandardMaterial({ color: '#b08a3a', metalness: 0.8, roughness: 0.3 }));
      spire.position.y = 24;
      pag.add(spire);
      pag.scale.setScalar(1.6);
      const px = 180;
      const pz = -120;
      pag.position.set(px, H(px, pz) - 1, pz);
      group.add(pag);
    }

    // Floating mist sheets in the valleys
    const mistMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.08, depthWrite: false, fog: true });
    const mist: THREE.Mesh[] = [];
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), mistMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set((rnd() - 0.5) * 1600, -5 + rnd() * 25, (rnd() - 0.5) * 1600);
      group.add(m);
      mist.push(m);
    }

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
        { mat: lanternMat, day: 0.4, night: 3.5 },
        { mat: paperMat, day: 0.5, night: 4 },
      ],
      roadMat,
      fogScale: 1,
      update(dt, t) {
        mist.forEach((m, i) => (m.position.x += Math.sin(t * 0.05 + i) * dt * 2));
      },
    };
  },
};
