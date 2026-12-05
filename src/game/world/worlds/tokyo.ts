// World 2 — Tokyo Night Ride: neon streets, office towers, a river bridge,
// a tunnel, a lattice tower, a scramble crossing and moving traffic.
import * as THREE from 'three';
import { Track, starLoop } from '../Track';
import { facadeTextures, signTexture, concreteTexture, roadTexture } from '../textures';
import { instanced, streetLamps, type Placement } from '../props';
import { qualityScale, seeded, type BuiltWorld, type WorldDef, type Obstacle } from './common';
import type { Quality } from '../../save';

const SIGNS = ['ラーメン', 'カラオケ', '居酒屋', '寿司', '喫茶', 'ホテル', 'ゲーム', '焼鳥', '本屋', '映画館', 'BAR 49', 'ミヤコレンタカー', '東京', '餃子', '電器', 'SABAI'];
const NEON = ['#ff3d7f', '#33e1ff', '#ffd23f', '#7cff6b', '#c56bff', '#ff8a3d', '#ffffff'];

export const TOKYO: WorldDef = {
  id: 'tokyo',
  name: 'Tokyo Night Ride',
  nameJa: '東京・夜の街',
  blurb: 'Neon streets, glass towers, a river bridge, a long tunnel and traffic that never sleeps.',
  music: 'tokyo_night',
  defaultTime: 'night',
  defaultWeather: 'clear',
  build(q: Quality): BuiltWorld {
    const rnd = seeded(1207);
    const qs = qualityScale(q);
    const bridgeC = 1.3;
    const pts = starLoop(
      220,
      430,
      [
        [60, 4, Math.PI / 4],
        [22, 8, 0.3],
        [10, 12, 1.1],
      ],
      (th) => {
        const d = Math.atan2(Math.sin(th - bridgeC), Math.cos(th - bridgeC));
        const w = Math.max(0, Math.cos(Math.min(Math.PI / 2, Math.abs(d) / 0.28 * (Math.PI / 2))));
        return 0.3 + 9 * w * w;
      },
    );
    const hw = 5.6;
    const track = new Track(pts, hw, 0.4);
    const group = new THREE.Group();

    // Road, sidewalks, retaining walls
    const roadTex = roadTexture('city');
    const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.7, metalness: 0.05 });
    const road = new THREE.Mesh(track.ribbon(-hw, hw, 0.04, 1 / (hw * 4)), roadMat);
    road.receiveShadow = true;
    group.add(road);
    const walkTex = concreteTexture(false).clone();
    walkTex.repeat.set(1, 1);
    const walkMat = new THREE.MeshStandardMaterial({ color: '#9a978f', map: walkTex, roughness: 0.85 });
    const curbMat = new THREE.MeshStandardMaterial({ color: '#c9c6bd', roughness: 0.7 });
    for (const s of [-1, 1]) {
      const a = s * hw;
      const b = s * (hw + 4.5);
      group.add(new THREE.Mesh(track.ribbon(Math.min(a, b), Math.max(a, b), 0.18, 0.25), walkMat));
      const curb = [new THREE.Vector2(s * hw, 0.04), new THREE.Vector2(s * hw, 0.18)];
      if (s < 0) curb.reverse();
      group.add(new THREE.Mesh(track.sweep(curb, 0, 1), curbMat));
      const wall = [new THREE.Vector2(s * (hw + 4.5), 0.18), new THREE.Vector2(s * (hw + 4.5), -12)];
      if (s > 0) wall.reverse();
      group.add(new THREE.Mesh(track.sweep(wall, 0, 1), new THREE.MeshStandardMaterial({ color: '#6e6b66', roughness: 0.9, side: THREE.DoubleSide })));
    }
    // ground plane + river
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshStandardMaterial({ color: '#2b2c2f', roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;
    group.add(ground);
    const bf = track.frameAt(bridgeC / (Math.PI * 2));
    const riverDir = new THREE.Vector3(bf.r.x, 0, bf.r.z);
    const riverAngle = Math.atan2(riverDir.x, riverDir.z);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(46, 2600), new THREE.MeshPhysicalMaterial({ color: '#0b1a26', roughness: 0.06, metalness: 0.2, clearcoat: 1 }));
    water.rotation.x = -Math.PI / 2;
    water.rotation.z = -riverAngle;
    water.position.set(bf.p.x, 0.02, bf.p.z);
    group.add(water);
    const distToRiver = (x: number, z: number) => {
      const dx = x - bf.p.x;
      const dz = z - bf.p.z;
      // distance from the river centre line (which runs along riverDir)
      return Math.abs(dx * bf.t.x + dz * bf.t.z);
    };

    // Bridge: arches, railings, lamps
    {
      const bridgeMat = new THREE.MeshStandardMaterial({ color: '#d6d2c8', roughness: 0.5, metalness: 0.4 });
      const f0 = bridgeC / (Math.PI * 2) - 0.03;
      const f1 = bridgeC / (Math.PI * 2) + 0.03;
      for (const s of [-1, 1]) {
        for (const off of [0, 0.25]) {
          const prof: THREE.Vector2[] = [];
          for (let k = 0; k <= 6; k++) prof.push(new THREE.Vector2(s * (hw + 4.6 + off), 0.9 + k * 0.02));
          group.add(new THREE.Mesh(track.sweep([new THREE.Vector2(s * (hw + 4.6), 0.18), new THREE.Vector2(s * (hw + 4.6), 1.2)], f0, f1), bridgeMat));
        }
        // steel arch
        const archPts: THREE.Vector3[] = [];
        for (let k = 0; k <= 20; k++) {
          const f = f0 + 0.01 + (k / 20) * (f1 - f0 - 0.02);
          const fr = track.frameAt(f);
          const h = Math.sin((k / 20) * Math.PI) * 14;
          archPts.push(new THREE.Vector3(fr.p.x + fr.r.x * s * (hw + 3.5), fr.p.y + 1 + h, fr.p.z + fr.r.z * s * (hw + 3.5)));
        }
        const arch = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(archPts), 60, 0.5, 8), new THREE.MeshStandardMaterial({ color: '#2f6fb0', metalness: 0.7, roughness: 0.35 }));
        arch.castShadow = true;
        group.add(arch);
        for (let k = 2; k < 19; k += 2) {
          const a = archPts[k];
          const fr = track.frameAt(f0 + 0.01 + (k / 20) * (f1 - f0 - 0.02));
          const b = new THREE.Vector3(a.x, fr.p.y + 0.5, a.z);
          const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, a.y - b.y), bridgeMat);
          cable.position.set(a.x, (a.y + b.y) / 2, a.z);
          group.add(cable);
        }
      }
      // piers
      for (const f of [f0 + 0.012, f1 - 0.012]) {
        const fr = track.frameAt(f);
        const pier = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 10, fr.p.y + 2, 3), new THREE.MeshStandardMaterial({ color: '#77746e', roughness: 0.9 }));
        pier.position.set(fr.p.x, (fr.p.y - 2) / 2, fr.p.z);
        pier.rotation.y = Math.atan2(fr.t.x, fr.t.z);
        group.add(pier);
      }
    }

    // Tunnel
    const tun0 = 0.62;
    const tun1 = 0.68;
    const tunnelLightMat = new THREE.MeshStandardMaterial({ color: '#ffe6b0', emissive: new THREE.Color('#ffb860'), emissiveIntensity: 2.2 });
    {
      const prof: THREE.Vector2[] = [];
      const R = hw + 4.8;
      for (let k = 0; k <= 16; k++) {
        const a = Math.PI - (k / 16) * Math.PI;
        prof.push(new THREE.Vector2(Math.cos(a) * R, Math.sin(a) * 7.2 + 0.18));
      }
      const shell = new THREE.Mesh(track.sweep(prof, tun0, tun1), new THREE.MeshStandardMaterial({ color: '#57585b', roughness: 0.8, side: THREE.DoubleSide }));
      shell.receiveShadow = true;
      group.add(shell);
      for (const s of [-1, 1]) {
        const strip = new THREE.Mesh(track.ribbon(s * 2.2 - 0.3, s * 2.2 + 0.3, 7.0, 1, tun0, tun1), tunnelLightMat);
        strip.geometry.computeVertexNormals();
        (strip.material as THREE.Material).side = THREE.DoubleSide;
        group.add(strip);
      }
      for (const f of [tun0, tun1]) {
        const fr = track.frameAt(f);
        const portal = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 22, 16, 2), new THREE.MeshStandardMaterial({ color: '#4c4d50', roughness: 0.9 }));
        portal.position.set(fr.p.x, fr.p.y + 15, fr.p.z);
        portal.rotation.y = Math.atan2(fr.t.x, fr.t.z);
        group.add(portal);
      }
    }

    // Scramble crossing stripes
    const crossF = 0.85;
    {
      const stripeMat = new THREE.MeshStandardMaterial({ color: '#e9e6dc', roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
      for (const df of [-0.006, 0.006]) {
        const fr = track.frameAt(crossF + df);
        for (let k = -4; k <= 4; k++) {
          const st = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 3.2), stripeMat);
          st.rotation.x = -Math.PI / 2;
          st.rotation.z = Math.atan2(fr.t.x, fr.t.z);
          st.position.set(fr.p.x + fr.r.x * k * 1.2, fr.p.y + 0.06, fr.p.z + fr.r.z * k * 1.2);
          group.add(st);
        }
      }
    }

    // Buildings: instanced per facade style + height bucket
    const styles = [
      facadeTextures(11, 'office'),
      facadeTextures(23, 'office'),
      facadeTextures(37, 'office'),
      facadeTextures(41, 'apartment'),
      facadeTextures(53, 'apartment'),
      facadeTextures(61, 'shop'),
    ];
    const buckets = [
      { min: 10, max: 28, rv: 1.2 },
      { min: 28, max: 60, rv: 2.4 },
      { min: 60, max: 140, rv: 5 },
    ];
    const lists: Placement[][][] = styles.map(() => buckets.map(() => []));
    const glowMats: THREE.MeshStandardMaterial[] = [];
    const occupied: { x: number; z: number; r: number }[] = [];
    const tryBuilding = (x: number, z: number, w: number, d: number, h: number, ry: number) => {
      const r = Math.max(w, d) * 0.72;
      const nr = track.nearest(x, z, 4);
      if (nr && nr.dist < hw + 5 + r) return false;
      if (distToRiver(x, z) < 30 + r) return false;
      if (occupied.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r)) return false;
      occupied.push({ x, z, r });
      const st = Math.floor(rnd() * styles.length);
      const bi = h < 28 ? 0 : h < 60 ? 1 : 2;
      lists[st][bi].push({ x, y: 0, z, ry, s: 1, sy: 1, ...{ w, d, h } } as Placement);
      return true;
    };
    // front rows facing the road
    for (const side of [-1, 1]) {
      for (const pl of track.placements(15, 0)) {
        const smp = track.samples[pl.i];
        const w = 10 + rnd() * 8;
        const d = 10 + rnd() * 10;
        const h = rnd() < 0.15 ? 60 + rnd() * 70 : 14 + rnd() * 40;
        const lat = side * (hw + 6 + d / 2);
        tryBuilding(pl.p.x + smp.r.x * lat, pl.p.z + smp.r.z * lat, w, d, h, pl.heading);
      }
    }
    // fill
    const fillN = Math.round(520 * qs);
    for (let k = 0; k < fillN * 3 && occupied.length < fillN + 300; k++) {
      const a = rnd() * Math.PI * 2;
      const rr = 80 + rnd() * 760;
      const x = Math.cos(a) * rr;
      const z = Math.sin(a) * rr;
      const tall = rnd() < 0.22;
      tryBuilding(x, z, 14 + rnd() * 18, 14 + rnd() * 18, tall ? 60 + rnd() * 80 : 12 + rnd() * 40, Math.round(rnd() * 4) * (Math.PI / 2) + 0.1);
    }
    const signHosts: { x: number; z: number; ry: number; w: number; d: number; h: number }[] = [];
    styles.forEach((tex, si) => {
      buckets.forEach((b, bi) => {
        const list = lists[si][bi] as (Placement & { w: number; d: number; h: number })[];
        if (!list.length) return;
        const geo = new THREE.BoxGeometry(1, 1, 1);
        geo.translate(0, 0.5, 0);
        const uv = geo.attributes.uv as THREE.BufferAttribute;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * b.rv);
        const map = tex.map.clone();
        const em = tex.emissive.clone();
        map.needsUpdate = em.needsUpdate = true;
        const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.4, roughness: 0.6, metalness: 0.2 });
        glowMats.push(mat);
        const mesh = new THREE.InstancedMesh(geo, mat, list.length);
        const m4 = new THREE.Matrix4();
        const q4 = new THREE.Quaternion();
        list.forEach((p, i) => {
          q4.setFromEuler(new THREE.Euler(0, p.ry ?? 0, 0));
          m4.compose(new THREE.Vector3(p.x, 0, p.z), q4, new THREE.Vector3(p.w, p.h, p.d));
          mesh.setMatrixAt(i, m4);
          if (rnd() < 0.5) signHosts.push({ x: p.x, z: p.z, ry: p.ry ?? 0, w: p.w, d: p.d, h: p.h });
        });
        mesh.castShadow = q !== 'low';
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        group.add(mesh);
      });
    });

    // Neon signs on the faces that look at the road
    const neonMats: THREE.MeshBasicMaterial[] = [];
    const maxSigns = Math.round(110 * Math.max(0.5, qs));
    let placed = 0;
    for (const hst of signHosts) {
      if (placed >= maxSigns) break;
      const nr = track.nearest(hst.x, hst.z, 4);
      if (!nr || nr.dist > 60) continue;
      const smp = track.samples[nr.i];
      // direction from building toward road
      const toRoad = new THREE.Vector3(smp.p.x - hst.x, 0, smp.p.z - hst.z).normalize();
      const text = SIGNS[Math.floor(rnd() * SIGNS.length)];
      const color = NEON[Math.floor(rnd() * NEON.length)];
      const vertical = rnd() < 0.65;
      const mat = new THREE.MeshBasicMaterial({ map: signTexture(text, color, 'rgba(10,10,14,0.85)', vertical), transparent: true, toneMapped: false, side: THREE.DoubleSide });
      neonMats.push(mat);
      const sw = vertical ? 2.2 : 8;
      const sh = vertical ? 8.5 : 2;
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), mat);
      const off = Math.max(hst.w, hst.d) / 2 + 0.6;
      sign.position.set(hst.x + toRoad.x * off, Math.min(hst.h - 3, 6 + rnd() * 18), hst.z + toRoad.z * off);
      sign.lookAt(sign.position.clone().add(toRoad));
      group.add(sign);
      placed++;
    }

    // Street lamps
    const lampHeadMat = new THREE.MeshStandardMaterial({ color: '#fff2d6', emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 3 });
    const lamps = streetLamps(track, 32, hw + 1.2, lampHeadMat, true);
    group.add(lamps.group);

    // Lattice tower landmark
    {
      const tower = new THREE.Group();
      const red = new THREE.MeshStandardMaterial({ color: '#d2401f', roughness: 0.5, metalness: 0.3 });
      const white = new THREE.MeshStandardMaterial({ color: '#e8e6e0', roughness: 0.5 });
      const H = 170;
      const legs: THREE.Vector3[][] = [];
      for (const [sx, sz] of [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ]) {
        const leg: THREE.Vector3[] = [];
        for (let k = 0; k <= 10; k++) {
          const y = (k / 10) * H;
          const w = 22 * Math.pow(1 - y / H, 1.6) + 1.5;
          leg.push(new THREE.Vector3(sx * w, y, sz * w));
        }
        legs.push(leg);
        tower.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(leg), 40, 0.9, 6), red));
      }
      for (let k = 1; k < 10; k++) {
        const ring = legs.map((l) => l[k]);
        for (let j = 0; j < 4; j++) {
          const a = ring[j];
          const b = ring[(j + 1) % 4];
          const len = a.distanceTo(b);
          const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, len, 5), k % 2 ? white : red);
          bar.position.copy(a).add(b).multiplyScalar(0.5);
          bar.lookAt(b);
          bar.rotateX(Math.PI / 2);
          tower.add(bar);
        }
      }
      const deck = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 6, 8), new THREE.MeshStandardMaterial({ color: '#c9c3b8', emissive: new THREE.Color('#ffcf8a'), emissiveIntensity: 0.8 }));
      deck.position.y = 70;
      tower.add(deck);
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.8, 40, 8), white);
      ant.position.y = H + 20;
      tower.add(ant);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff3b2f', toneMapped: false }));
      glow.position.y = H + 41;
      tower.add(glow);
      const tf = track.frameAt(0.41);
      tower.position.set(tf.p.x * 1.35, 0, tf.p.z * 1.35);
      group.add(tower);
    }

    // Traffic
    const cars: { frac: number; lat: number; speed: number; cur: number; dir: 1 | -1; obj: THREE.Group }[] = [];
    const carColors = ['#e8e8e8', '#1a1a1a', '#9a1c1c', '#2b4c7e', '#c0c0c0', '#f2c230', '#2f5d3a'];
    const tailMat = new THREE.MeshStandardMaterial({ color: '#400', emissive: new THREE.Color('#ff1a1a'), emissiveIntensity: 2.5 });
    const headMat = new THREE.MeshStandardMaterial({ color: '#fff', emissive: new THREE.Color('#fff4d8'), emissiveIntensity: 3 });
    const glass = new THREE.MeshPhysicalMaterial({ color: '#1b2430', roughness: 0.05, metalness: 0.4 });
    const nCars = Math.round(26 * Math.max(0.5, qs));
    for (let k = 0; k < nCars; k++) {
      const dir: 1 | -1 = k % 2 === 0 ? 1 : -1;
      const car = new THREE.Group();
      const taxi = k % 5 === 0;
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.75, 4.3), new THREE.MeshPhysicalMaterial({ color: taxi ? '#e2b13c' : carColors[k % carColors.length], clearcoat: 1, roughness: 0.3, metalness: 0.4 }));
      body.position.y = 0.7;
      car.add(body);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.62, 2.3), glass);
      cab.position.set(0, 1.35, -0.2);
      car.add(cab);
      if (taxi) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.25), new THREE.MeshStandardMaterial({ color: '#fff', emissive: new THREE.Color('#ffe27a'), emissiveIntensity: 2 }));
        lamp.position.set(0, 1.76, -0.2);
        car.add(lamp);
      }
      for (const s of [-1, 1]) {
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.15, 0.05), tailMat);
        tl.position.set(s * 0.6, 0.85, -2.16);
        car.add(tl);
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.15, 0.05), headMat);
        hl.position.set(s * 0.6, 0.78, 2.16);
        car.add(hl);
      }
      for (const [x, z] of [
        [-0.85, 1.4],
        [0.85, 1.4],
        [-0.85, -1.4],
        [0.85, -1.4],
      ]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14), new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.8 }));
        w.rotation.z = Math.PI / 2;
        w.position.set(x, 0.34, z);
        car.add(w);
      }
      car.traverse((o) => ((o as THREE.Mesh).castShadow = true));
      group.add(car);
      // Japan drives on the left: forward-moving cars use the left lane (negative lateral)
      const sp = 11 + rnd() * 5;
      cars.push({ frac: k / nCars + rnd() * 0.01, lat: dir === 1 ? -2.8 : 2.8, speed: sp, cur: sp, dir, obj: car });
    }
    const obstacles: Obstacle[] = cars.map(() => ({ pos: new THREE.Vector3(), radius: 2.3, heading: 0, speed: 0 }));

    const tokens = Array.from({ length: 7 }, (_, k) => {
      const f = track.frameAt((k + 0.5) / 7 + 0.02);
      const lat = k % 2 ? -1.5 : 1.5;
      return new THREE.Vector3(f.p.x + f.r.x * lat, f.p.y + 1.4, f.p.z + f.r.z * lat);
    });

    return {
      id: 'tokyo',
      group,
      track,
      spawnFrac: 0.05,
      checkpoints: [
        { frac: 0.207, id: 'bridge', en: 'River Bridge', ja: '川の橋', voice: 'dj_tokyo' },
        { frac: 0.41, id: 'tower', en: 'Tower View', ja: 'タワーの見える道' },
        { frac: 0.65, id: 'tunnel', en: 'Expressway Tunnel', ja: 'トンネル' },
        { frac: 0.85, id: 'crossing', en: 'Scramble Crossing', ja: 'スクランブル交差点' },
      ],
      scenic: [
        { frac: 0.207, id: 'bridge', en: 'River Bridge', ja: '川の橋' },
        { frac: 0.41, id: 'tower', en: 'Tower View', ja: 'タワーの見える道' },
      ],
      collectibles: tokens,
      lampHeads: lamps.heads,
      nightGlow: [...glowMats.map((mat) => ({ mat, day: 0.15, night: 1.6 })), { mat: lampHeadMat, day: 0.3, night: 3 }],
      roadMat,
      fogScale: 1.1,
      obstacles: () => obstacles,
      update(dt, _t, bike) {
        cars.forEach((c, i) => {
          // Courteous traffic: slow down and queue behind the bike instead of hitting it.
          const fwdX = Math.sin(c.obj.rotation.y);
          const fwdZ = Math.cos(c.obj.rotation.y);
          const dx = bike.x - c.obj.position.x;
          const dz = bike.z - c.obj.position.z;
          const ahead = dx * fwdX + dz * fwdZ;
          const side = Math.abs(dx * fwdZ - dz * fwdX);
          const blocked = ahead > 0 && ahead < 16 && side < 2.2;
          const target = blocked ? Math.max(0, (ahead - 6) * 1.2) : c.speed;
          c.cur += (Math.min(c.speed, target) - c.cur) * Math.min(1, dt * 3);
          c.frac = (((c.frac + (c.dir * c.cur * dt) / track.length) % 1) + 1) % 1;
          const fr = track.frameAt(c.frac);
          c.obj.position.set(fr.p.x + fr.r.x * c.lat, fr.p.y, fr.p.z + fr.r.z * c.lat);
          const head = Math.atan2(fr.t.x, fr.t.z) + (c.dir === 1 ? 0 : Math.PI);
          c.obj.rotation.y = head;
          obstacles[i].pos.copy(c.obj.position);
          obstacles[i].heading = head;
          obstacles[i].speed = c.cur;
        });
      },
    };
  },
};
