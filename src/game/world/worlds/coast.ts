// World 3 — Coastal Freedom: a cliff-top highway around an island with ocean
// views, beaches, two tunnels, a lighthouse, rest stops and the Birthday Point.
import * as THREE from 'three';
import { Track, starLoop } from '../Track';
import { buildTerrain, fbm, scatter } from '../terrain';
import { groundTexture, signTexture, numeralTexture } from '../textures';
import { forest, guardrails, bench, vendingMachine, rocks, paperLantern, streetLamps } from '../props';
import { dressRoad, qualityScale, seeded, type BuiltWorld, type WorldDef } from './common';
import type { Quality } from '../../save';

function waterNormals() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const h = (x: number, y: number) =>
    Math.sin((x / S) * Math.PI * 2 * 3 + Math.sin((y / S) * Math.PI * 2 * 2)) * 0.5 +
    Math.sin((y / S) * Math.PI * 2 * 5 + (x / S) * 6) * 0.3 +
    fbm((x / S) * 8, (y / S) * 8, 3, 5) * 0.8;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = h(x + 1, y) - h(x - 1, y);
      const dy = h(x, y + 1) - h(x, y - 1);
      const n = new THREE.Vector3(-dx * 2, -dy * 2, 1).normalize();
      const i = (y * S + x) * 4;
      img.data[i] = (n.x * 0.5 + 0.5) * 255;
      img.data[i + 1] = (n.y * 0.5 + 0.5) * 255;
      img.data[i + 2] = (n.z * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export const BIRTHDAY_FRAC = 0.5;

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
    const group = new THREE.Group();
    const { group: roadG, roadMat } = dressRoad(track, 'coast', { color: '#6a6352', width: 1.5 }, '#4d4535');
    group.add(roadG);

    // terrain: hills inland, cliffs and beaches toward the sea
    const size = 2800;
    const terrain = buildTerrain(track, {
      size,
      segments: q === 'low' ? 220 : 320,
      flatInner: track.halfWidth + 1.6,
      blend: 18,
      roadDrop: 0.4,
      map: groundTexture('grass'),
      repeat: 260,
      natural: (x, z, near) => {
        const r = Math.hypot(x, z);
        const th = Math.atan2(z, x);
        // approximate road radius at this angle
        const roadR = R + 140 * Math.sin(2 * th + 0.3) + 70 * Math.sin(5 * th + 1.1) + 25 * Math.sin(11 * th + 0.7);
        const out = r - roadR; // >0 = seaward
        const inland = Math.max(0, -out);
        const hills = 14 + fbm(x / 300, z / 300, 5, 9) * 60 + Math.min(inland, 600) * 0.12;
        if (out <= 0) return hills;
        const cliffy = fbm(x / 150, z / 150, 3, 4) > 0.5;
        const drop = cliffy ? THREE.MathUtils.smoothstep(out, 8, 40) * 40 : THREE.MathUtils.smoothstep(out, 5, 120) * 28;
        return Math.max(-12, (near ? near.y : hills) - drop - out * 0.04);
      },
      color: (x, z, h, slope, near, out) => {
        if (h < 2.2) out.set('#d8c7a0');
        else if (h < 5) out.set('#c2b388').lerp(new THREE.Color('#5d7a3b'), (h - 2.2) / 2.8);
        else out.set('#55743a').lerp(new THREE.Color('#3f5c2c'), fbm(x / 50, z / 50, 2, 3));
        if (slope > 0.4) out.lerp(new THREE.Color('#7b7266'), Math.min(1, (slope - 0.4) * 2.5));
      },
    });
    group.add(terrain.mesh);
    const H = terrain.heightAt;

    // ocean
    const normals = waterNormals();
    normals.repeat.set(220, 220);
    const oceanMat = new THREE.MeshPhysicalMaterial({ color: '#0d4a5e', roughness: 0.08, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05, normalMap: normals, normalScale: new THREE.Vector2(0.35, 0.35), transparent: true, opacity: 0.94 });
    const ocean = new THREE.Mesh(new THREE.CircleGeometry(9000, 64), oceanMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = 0;
    ocean.receiveShadow = true;
    group.add(ocean);

    // pines inland, palms by the beaches
    const pinePts = scatter(track, Math.round(1900 * qs), { size: 2400 }, 11, rnd, (x, z) => H(x, z) > 7).map((v) => ({ x: v.x, y: H(v.x, v.y), z: v.y }));
    group.add(forest('pine', pinePts, rnd));
    const palmPts = scatter(track, Math.round(160 * qs), { size: 2400 }, 9, rnd, (x, z) => {
      const h = H(x, z);
      return h > 1.5 && h < 5;
    }).map((v) => ({ x: v.x, y: H(v.x, v.y), z: v.y }));
    group.add(forest('palm', palmPts, rnd));
    const rockPts = scatter(track, Math.round(260 * qs), { size: 2600 }, 14, rnd, (x, z) => H(x, z) < 3 && H(x, z) > -3).map((v) => ({ x: v.x, y: H(v.x, v.y), z: v.y }));
    group.add(rocks(rockPts, rnd, '#5d5952'));

    // tunnels
    const tunnels: [number, number][] = [
      [0.16, 0.19],
      [0.71, 0.745],
    ];
    const tunnelLight = new THREE.MeshStandardMaterial({ color: '#ffe6b0', emissive: new THREE.Color('#ffb860'), emissiveIntensity: 2.4 });
    for (const [a, b] of tunnels) {
      const prof: THREE.Vector2[] = [];
      const RR = track.halfWidth + 2.8;
      for (let k = 0; k <= 16; k++) {
        const ang = Math.PI - (k / 16) * Math.PI;
        prof.push(new THREE.Vector2(Math.cos(ang) * RR, Math.sin(ang) * 6.2));
      }
      const shell = new THREE.Mesh(track.sweep(prof, a, b), new THREE.MeshStandardMaterial({ color: '#6f6c66', roughness: 0.85, side: THREE.DoubleSide }));
      group.add(shell);
      // hillside cap over the tunnel
      const cap: THREE.Vector2[] = [];
      for (let k = 0; k <= 12; k++) {
        const ang = Math.PI - (k / 12) * Math.PI;
        cap.push(new THREE.Vector2(Math.cos(ang) * (RR + 14), Math.sin(ang) * 14 - 1));
      }
      group.add(new THREE.Mesh(track.sweep(cap, a + 0.003, b - 0.003), new THREE.MeshStandardMaterial({ color: '#4c6a35', roughness: 0.95, side: THREE.DoubleSide })));
      const strip = new THREE.Mesh(track.ribbon(-0.4, 0.4, 6.05, 1, a, b), tunnelLight);
      (strip.material as THREE.Material).side = THREE.DoubleSide;
      group.add(strip);
      for (const f of [a, b]) {
        const fr = track.frameAt(f);
        const portal = new THREE.Mesh(new THREE.BoxGeometry(RR * 2 + 6, 9, 1.2), new THREE.MeshStandardMaterial({ color: '#8a867d', roughness: 0.9 }));
        portal.position.set(fr.p.x, fr.p.y + 8.2, fr.p.z);
        portal.rotation.y = Math.atan2(fr.t.x, fr.t.z);
        group.add(portal);
      }
    }
    const inTunnel = (f: number) => tunnels.some(([a, b]) => f > a - 0.002 && f < b + 0.002);
    const gaps = [
      [0.295, 0.315],
      [0.485, 0.53],
      [0.88, 0.9],
    ];
    group.add(guardrails(track, track.halfWidth + 1.1, 0, 1, (f) => inTunnel(f) || gaps.some(([a, b]) => f > a && f < b)));

    const placeAt = (obj: THREE.Object3D, frac: number, lateral: number, yOff = 0, face = true) => {
      const f = track.frameAt(frac);
      obj.position.set(f.p.x + f.r.x * lateral, f.p.y + yOff, f.p.z + f.r.z * lateral);
      const head = Math.atan2(f.t.x, f.t.z);
      obj.rotation.y = face ? head + (lateral > 0 ? -Math.PI / 2 : Math.PI / 2) : head;
      group.add(obj);
      return obj;
    };
    // outward side sign: which lateral sign points to the sea at a fraction
    const seaSide = (frac: number) => {
      const f = track.frameAt(frac);
      return Math.sign(f.r.x * f.p.x + f.r.z * f.p.z) || 1;
    };

    // Rest stop with vending machines and benches
    {
      const s = seaSide(0.305);
      const plat = new THREE.Mesh(new THREE.BoxGeometry(20, 0.5, 12), new THREE.MeshStandardMaterial({ color: '#8f8a80', roughness: 0.9 }));
      placeAt(plat, 0.305, s * (track.halfWidth + 8), -0.22, false);
      for (let k = 0; k < 3; k++) {
        const b = bench();
        placeAt(b, 0.301 + k * 0.004, s * (track.halfWidth + 12));
        b.rotation.y += Math.PI;
      }
      const vm = vendingMachine();
      placeAt(vm, 0.31, -s * (track.halfWidth + 2.4));
      const vm2 = vendingMachine();
      placeAt(vm2, 0.3105, -s * (track.halfWidth + 3.6));
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.2), new THREE.MeshStandardMaterial({ map: signTexture('休憩所 · REST STOP', '#ffffff', '#1d6b3a') }));
      placeAt(sign, 0.296, -s * (track.halfWidth + 2), 2.4);
    }

    // Lighthouse on a headland
    const beamMat = new THREE.MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const beam = new THREE.Mesh(new THREE.ConeGeometry(18, 220, 24, 1, true), beamMat);
    {
      const s = seaSide(0.89);
      const lh = new THREE.Group();
      const white = new THREE.MeshStandardMaterial({ color: '#f1efe9', roughness: 0.6 });
      const redM = new THREE.MeshStandardMaterial({ color: '#b3261e', roughness: 0.6 });
      for (let i = 0; i < 6; i++) {
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(2.6 - i * 0.18, 2.8 - i * 0.18, 4, 24), i % 2 ? redM : white);
        seg.position.y = 2 + i * 4;
        lh.add(seg);
      }
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 2.5, 16), new THREE.MeshStandardMaterial({ color: '#fff', emissive: new THREE.Color('#fff2b0'), emissiveIntensity: 3 }));
      lamp.position.y = 25.5;
      lh.add(lamp);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(2.2, 2, 16), redM);
      cap.position.y = 27.8;
      lh.add(cap);
      beam.rotation.z = Math.PI / 2;
      beam.position.set(110, 0, 0);
      const beamPivot = new THREE.Group();
      beamPivot.position.y = 25.5;
      beamPivot.add(beam);
      lh.add(beamPivot);
      lh.userData.pivot = beamPivot;
      lh.traverse((o) => ((o as THREE.Mesh).castShadow = true));
      const lat = s * (track.halfWidth + 30);
      const f = track.frameAt(0.89);
      const x = f.p.x + f.r.x * lat;
      const z = f.p.z + f.r.z * lat;
      lh.position.set(x, Math.max(H(x, z), f.p.y - 6), z);
      group.add(lh);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(8, 10, 12, 20), new THREE.MeshStandardMaterial({ color: '#77716a', roughness: 0.95 }));
      base.position.set(x, lh.position.y - 6, z);
      group.add(base);
      (beam.userData as { pivot: THREE.Group }).pivot = beamPivot;
    }

    // Birthday Point (chapter 5 destination). Decorations appear in the journey.
    const deco = new THREE.Group();
    const lanternMat = new THREE.MeshStandardMaterial({ color: '#ffe2b5', emissive: new THREE.Color('#ff9a3a'), emissiveIntensity: 3, roughness: 0.6 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffd68a', toneMapped: false });
    {
      const frac = BIRTHDAY_FRAC;
      const s = seaSide(frac);
      const plat = new THREE.Mesh(new THREE.BoxGeometry(26, 0.6, 16), new THREE.MeshStandardMaterial({ color: '#a39d91', roughness: 0.85 }));
      placeAt(plat, frac, s * (track.halfWidth + 10), -0.25, false);
      const railMat = new THREE.MeshStandardMaterial({ color: '#2b2b2e', metalness: 0.6, roughness: 0.4 });
      const rail = new THREE.Mesh(new THREE.BoxGeometry(26, 0.08, 0.08), railMat);
      placeAt(rail, frac, s * (track.halfWidth + 17.8), 1.05, false);
      // lantern arch over the lookout
      const f = track.frameAt(frac);
      const center = new THREE.Vector3(f.p.x + f.r.x * s * (track.halfWidth + 10), f.p.y, f.p.z + f.r.z * s * (track.halfWidth + 10));
      const head = Math.atan2(f.t.x, f.t.z);
      const archG = new THREE.Group();
      archG.position.copy(center);
      archG.rotation.y = head;
      for (let k = 0; k <= 24; k++) {
        const a = (k / 24) * Math.PI;
        const l = paperLantern(lanternMat);
        l.position.set(0, 1.2 + Math.sin(a) * 6.5, Math.cos(a) * 9);
        archG.add(l);
      }
      // string lights zig-zag
      for (let k = 0; k < 60; k++) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 4), bulbMat);
        const x = -7 + (k % 30) * 0.5;
        b.position.set(k < 30 ? -6 : 6, 3.2 - Math.sin(((k % 30) / 29) * Math.PI) * 0.9, x * 1.1);
        archG.add(b);
      }
      // big glowing "49"
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4.5), new THREE.MeshBasicMaterial({ map: numeralTexture('49', '#ffb347'), transparent: true, toneMapped: false, side: THREE.DoubleSide, depthWrite: false }));
      sign.position.set(s * 4, 4.5, 0);
      sign.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
      archG.add(sign);
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.4), new THREE.MeshStandardMaterial({ map: signTexture('HAPPY 49th BIRTHDAY, DAD', '#2a1a08', '#f4dfae'), side: THREE.DoubleSide, emissive: new THREE.Color('#5a3a10'), emissiveIntensity: 0.4 }));
      banner.position.set(s * -1, 7.4, 0);
      banner.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
      archG.add(banner);
      // a small table with a birthday cake
      const table = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.08, 20), new THREE.MeshStandardMaterial({ color: '#5a3a26', roughness: 0.6 }));
      table.position.set(s * 3, 0.95, 3);
      archG.add(table);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.95), railMat);
      leg.position.set(s * 3, 0.47, 3);
      archG.add(leg);
      const cake = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.28, 24), new THREE.MeshStandardMaterial({ color: '#f6efe2', roughness: 0.7 }));
      cake.position.set(s * 3, 1.13, 3);
      archG.add(cake);
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        const cnd = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12), new THREE.MeshStandardMaterial({ color: '#e8a33d' }));
        cnd.position.set(s * 3 + Math.cos(a) * 0.2, 1.33, 3 + Math.sin(a) * 0.2);
        archG.add(cnd);
        const flame = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 4), bulbMat);
        flame.position.set(cnd.position.x, 1.41, cnd.position.z);
        archG.add(flame);
      }
      deco.add(archG);
    }
    deco.visible = false;
    group.add(deco);

    // lamps along the coast road (sparse)
    const lampMat = new THREE.MeshStandardMaterial({ color: '#fff2d6', emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 2.5 });
    const lamps = streetLamps(track, 70, track.halfWidth + 1.6, lampMat, false);
    group.add(lamps.group);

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
      lampHeads: lamps.heads,
      nightGlow: [
        { mat: lampMat, day: 0.3, night: 3 },
        { mat: lanternMat, day: 1.5, night: 4 },
      ],
      roadMat,
      fogScale: 0.7,
      decorations: deco,
      update(dt, t) {
        normals.offset.set(t * 0.004, t * 0.0025);
        const pivot = (beam.userData as { pivot?: THREE.Group }).pivot;
        if (pivot) pivot.rotation.y = t * 0.6;
      },
    };
  },
};
