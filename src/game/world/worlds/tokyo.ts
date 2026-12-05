// World 2 — Tokyo Night Ride: a miniature city of rounded pastel blocks with
// glowing window grids, Japanese neon, a blue arch bridge over the river, a
// tunnel with a park on its lid, a red-and-white lattice tower, the scramble
// crossing and chunky courteous traffic.
import * as THREE from 'three';
import { Track, starLoop } from '../Track';
import { roadTexture } from '../textures';
import { streetLamps, sweepPieces } from '../props';
import { VC_MAT, VC_MAT_DS, col } from '../../style/lowpoly';
import { ChunkBatch, M, part, tpl, tplGeometry, type Tpl } from '../lowpoly/batch';
import { SignAtlas } from '../lowpoly/signs';
import { addTrees, birthdayGate, box, carTpls, cloudLayer, CLOUD_MAT, cyl, glowMaterial, ico } from '../lowpoly/kit';
import { qualityScale, seeded, type BuiltWorld, type WorldDef, type Obstacle, cloudRing } from './common';
import type { Quality } from '../../save';

const SIGNS = ['ラーメン', 'カラオケ', '居酒屋', '寿司', '喫茶', 'ホテル', 'ゲーム', '焼鳥', '本屋', '映画館', 'BAR 49', 'ミヤコレンタカー', '東京', '餃子', '電器', 'SABAI'];
const NEON = ['#ff5fa2', '#45e3ff', '#ffe066', '#7dff8a', '#c58bff', '#ff9a5a', '#ffffff'];
const BUILD_COLS = ['#8fa7c9', '#c7b8e0', '#f0c9a8', '#a9d3cf', '#e8a7b8', '#f6efe3', '#b9d6a3', '#f2deb0'];

let glowMat: THREE.MeshBasicMaterial | null = null;
let carGlowMat: THREE.MeshBasicMaterial | null = null;

/** Unit chamfered box (footprint -0.5..0.5, height 0..1) for "rounded" buildings. */
function chamferBox(c = 0.09) {
  const s = new THREE.Shape();
  const a = 0.5;
  s.moveTo(-a + c, -a);
  s.lineTo(a - c, -a);
  s.lineTo(a, -a + c);
  s.lineTo(a, a - c);
  s.lineTo(a - c, a);
  s.lineTo(-a + c, a);
  s.lineTo(-a, a - c);
  s.lineTo(-a, -a + c);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  g.rotateX(-Math.PI / 2); // extrude along +Y
  return g;
}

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

    if (!glowMat) glowMat = glowMaterial();
    if (!carGlowMat) carGlowMat = glowMaterial();
    const lit = new ChunkBatch(400);
    const ds = new ChunkBatch(400, VC_MAT_DS, { castShadow: false, name: 'streets' });
    const glow = new ChunkBatch(400, glowMat, { castShadow: false, receiveShadow: false, name: 'glow' });
    const atlas = SignAtlas.forWorld('tokyo');

    // ── Road, sidewalks, curbs, retaining walls ─────────────────────────────
    const roadMat = new THREE.MeshStandardMaterial({ map: roadTexture('city'), roughness: 0.7, metalness: 0.05 });
    const road = new THREE.Mesh(track.ribbon(-hw, hw, 0.04, 1 / (hw * 4)), roadMat);
    road.receiveShadow = true;
    road.name = 'road';
    group.add(road);
    for (const s of [-1, 1]) {
      const walk = [new THREE.Vector2(s * (hw - 0.1), 0.18), new THREE.Vector2(s * (hw + 4.5), 0.18)];
      const curb = [new THREE.Vector2(s * hw, 0.0), new THREE.Vector2(s * hw, 0.19)];
      const wall = [new THREE.Vector2(s * (hw + 4.5), 0.18), new THREE.Vector2(s * (hw + 4.5), -12)];
      sweepPieces(ds, track, walk, 0, 1, '#d9d3cb');
      sweepPieces(ds, track, curb, 0, 1, '#f3efe6');
      sweepPieces(ds, track, wall, 0, 1, '#9b96a8');
      // a soft coloured stripe of paving near the curb
      sweepPieces(ds, track, [new THREE.Vector2(s * (hw + 0.4), 0.185), new THREE.Vector2(s * (hw + 1.0), 0.185)], 0, 1, '#c9b8d8');
    }

    // ── Ground, parks and the river ──────────────────────────────────────────
    {
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#a7a3b4' }));
      ground.position.y = -0.05;
      ground.receiveShadow = true;
      ground.name = 'ground';
      group.add(ground);
    }
    const bf = track.frameAt(bridgeC / (Math.PI * 2));
    const riverAngle = Math.atan2(bf.r.x, bf.r.z);
    const distToRiver = (x: number, z: number) => Math.abs((x - bf.p.x) * bf.t.x + (z - bf.p.z) * bf.t.z);
    {
      // water + stone embankments (opaque, gently tinted)
      const water = tpl([part(box(46, 0.1, 2600), '#4fb3c4')]);
      ds.add(water, M(bf.p.x, -0.02, bf.p.z, riverAngle));
      const bank = tpl([part(box(2, 0.7, 2600), '#c9c3b8')]);
      for (const s of [-1, 1]) lit.add(bank, M(bf.p.x + bf.t.x * s * 24, 0.25, bf.p.z + bf.t.z * s * 24, riverAngle));
    }

    // ── Bridge: blue arches with bulb strings, cables, piers ────────────────
    {
      const f0 = bridgeC / (Math.PI * 2) - 0.03;
      const f1 = bridgeC / (Math.PI * 2) + 0.03;
      for (const s of [-1, 1]) {
        sweepPieces(ds, track, [new THREE.Vector2(s * (hw + 4.6), 0.18), new THREE.Vector2(s * (hw + 4.6), 1.25), new THREE.Vector2(s * (hw + 4.9), 1.25), new THREE.Vector2(s * (hw + 4.9), 0.18)], f0, f1, '#f3efe6', false, 200, 1);
        const archPts: THREE.Vector3[] = [];
        for (let k = 0; k <= 20; k++) {
          const f = f0 + 0.01 + (k / 20) * (f1 - f0 - 0.02);
          const fr = track.frameAt(f);
          const h = Math.sin((k / 20) * Math.PI) * 14;
          archPts.push(new THREE.Vector3(fr.p.x + fr.r.x * s * (hw + 3.5), fr.p.y + 1 + h, fr.p.z + fr.r.z * s * (hw + 3.5)));
        }
        lit.addGeom(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(archPts), 24, 0.55, 6), '#5b8fd9');
        for (let k = 2; k < 19; k += 2) {
          const a = archPts[k];
          const fr = track.frameAt(f0 + 0.01 + (k / 20) * (f1 - f0 - 0.02));
          const y0 = fr.p.y + 0.5;
          lit.add(tpl([part(box(0.1, 1, 0.1), '#f3efe6')]), M(a.x, (a.y + y0) / 2, a.z, 0, 1, a.y - y0, 1));
        }
        // fairy bulbs along each arch
        const bulb = tpl([part(ico(0.16, 0), 'white')]);
        for (let k = 1; k < 60; k++) {
          const p = new THREE.CatmullRomCurve3(archPts).getPoint(k / 60);
          glow.add(bulb, M(p.x, p.y + 0.6, p.z), k % 3 === 0 ? '#ffd27a' : k % 3 === 1 ? '#bfe8ff' : '#ffc2d6');
        }
      }
      for (const f of [f0 + 0.012, f1 - 0.012]) {
        const fr = track.frameAt(f);
        lit.add(tpl([part(box(hw * 2 + 10, 1, 3), '#c9c3b8')]), M(fr.p.x, (fr.p.y - 2) / 2, fr.p.z, Math.atan2(fr.t.x, fr.t.z), 1, fr.p.y + 2, 1));
      }
      // deck slab under the road
      sweepPieces(lit, track, [new THREE.Vector2(-(hw + 4.6), -0.05), new THREE.Vector2(-(hw + 4.6), -1.4), new THREE.Vector2(hw + 4.6, -1.4), new THREE.Vector2(hw + 4.6, -0.05)], f0, f1, '#e4ddd2', false, 200, 1);
    }

    // ── Tunnel with a little park on its lid ─────────────────────────────────
    const tun0 = 0.62;
    const tun1 = 0.68;
    {
      const R = hw + 4.8;
      const prof: THREE.Vector2[] = [];
      for (let k = 0; k <= 10; k++) {
        const a = Math.PI - (k / 10) * Math.PI;
        prof.push(new THREE.Vector2(Math.cos(a) * R, Math.sin(a) * 7.2 + 0.18));
      }
      sweepPieces(ds, track, prof, tun0, tun1, '#b7b1c4', false, 120, 2);
      const lid: THREE.Vector2[] = [];
      for (let k = 0; k <= 8; k++) {
        const a = Math.PI - (k / 8) * Math.PI;
        lid.push(new THREE.Vector2(Math.cos(a) * (R + 9), Math.sin(a) * 10 - 1.2));
      }
      sweepPieces(ds, track, lid, tun0 + 0.002, tun1 - 0.002, '#9cc77a', false, 120, 2);
      for (const s of [-1, 1]) glow.addGeom(track.ribbon(s * 2.2 - 0.3, s * 2.2 + 0.3, 7.0, 1, tun0, tun1), '#ffd9a0');
      for (const f of [tun0, tun1]) {
        const fr = track.frameAt(f);
        const head = Math.atan2(fr.t.x, fr.t.z);
        lit.add(tpl([part(box(hw * 2 + 24, 14, 2), '#9b96a8'), part(box(hw * 2 + 25, 0.8, 2.4), '#e2553e', M(0, 7.2, 0))]), M(fr.p.x, fr.p.y + 15, fr.p.z, head));
        atlas.quad(atlas.text('首都トンネル · TUNNEL', '#ffffff', '#3d5a8a'), M(fr.p.x, fr.p.y + 10.6, fr.p.z, head), 9, 1.97, false, true);
      }
      // trees on the lid
      const lidTrees: { x: number; y: number; z: number }[] = [];
      for (let k = 0; k < 18; k++) {
        const f = tun0 + 0.004 + (k / 18) * (tun1 - tun0 - 0.008);
        const fr = track.frameAt(f);
        const lat = (rnd() - 0.5) * 2 * (R + 4);
        const a = Math.acos(THREE.MathUtils.clamp(lat / (R + 9), -1, 1));
        lidTrees.push({ x: fr.p.x + fr.r.x * lat, y: fr.p.y + Math.sin(a) * 10 - 1.4, z: fr.p.z + fr.r.z * lat });
      }
      addTrees(lit, 'sakura', lidTrees, rnd, 0.9);
    }

    // ── Scramble crossing: zebra stripes + little crowds ───────────────────
    const crossF = 0.85;
    {
      const stripe = tpl([part(box(0.6, 0.02, 3.2), 'white')]);
      for (const df of [-0.006, 0.006]) {
        const fr = track.frameAt(crossF + df);
        const head = Math.atan2(fr.t.x, fr.t.z);
        for (let k = -4; k <= 4; k++) ds.add(stripe, M(fr.p.x + fr.r.x * k * 1.2, fr.p.y + 0.06, fr.p.z + fr.r.z * k * 1.2, head + Math.PI / 2));
      }
      // diagonal stripes
      const fr = track.frameAt(crossF);
      const head = Math.atan2(fr.t.x, fr.t.z);
      for (let k = -5; k <= 5; k++) for (const d of [-1, 1]) ds.add(stripe, M(fr.p.x + (fr.r.x * d + fr.t.x) * k * 0.85, fr.p.y + 0.055, fr.p.z + (fr.r.z * d + fr.t.z) * k * 0.85, head + d * Math.PI / 4 + Math.PI / 2));
      // pedestrians waiting on the corners
      const people: Tpl[] = BUILD_COLS.slice(0, 5).map((c) => tpl([part(cyl(0.22, 0.28, 1.1, 6), c, M(0, 0.55, 0)), part(ico(0.2, 0), '#f2d3b5', M(0, 1.3, 0)), part(ico(0.21, 0), '#3a2f2c', M(0, 1.38, -0.03, 0, 1, 0.6, 1))]));
      for (const df of [-0.012, 0.012])
        for (const s of [-1, 1]) {
          const f2 = track.frameAt(crossF + df);
          for (let i = 0; i < 6; i++) {
            const lat = s * (hw + 1.2 + rnd() * 2.8);
            const along = (rnd() - 0.5) * 6;
            lit.add(people[Math.floor(rnd() * people.length)], M(f2.p.x + f2.r.x * lat + f2.t.x * along, f2.p.y + 0.18, f2.p.z + f2.r.z * lat + f2.t.z * along, rnd() * 6));
          }
        }
    }

    // ── Buildings: a grid of chamfered pastel blocks with window grids ──────
    const body = tpl([part(chamferBox(), 'white')]);
    const cap = tpl([part(chamferBox(0.11), 'white')]);
    const winQuad = tpl([part(new THREE.PlaneGeometry(1, 1), 'white')]);
    const tank = tpl([part(cyl(1.2, 1.2, 2.2, 6), '#d9d3cb', M(0, 1.1, 0)), part(cyl(1.25, 1.25, 0.2, 6), '#9b96a8', M(0, 2.3, 0))]);
    const ac = tpl([part(box(2.2, 1.2, 1.6), '#e4e0d8', M(0, 0.6, 0))]);
    const signHosts: { x: number; z: number; ry: number; w: number; d: number; h: number }[] = [];
    const occupied: { x: number; z: number; r: number }[] = [];
    const tf = track.frameAt(0.41);
    const towerPos = new THREE.Vector2(tf.p.x * 1.35, tf.p.z * 1.35);
    const winWarm = ['#ffd98a', '#ffe8b0', '#ffcf86', '#ffc2d6', '#9fe3ff'];
    let windowTris = 0;
    const building = (x: number, z: number, w: number, d: number, h: number, ry: number, detail: 0 | 1 | 2, roadR?: number) => {
      const r = Math.max(w, d) * 0.72;
      const nr = track.nearest(x, z, 4);
      if (nr && nr.dist < hw + 5 + (roadR ?? r)) return false;
      if (distToRiver(x, z) < 30 + r) return false;
      if (Math.hypot(x - towerPos.x, z - towerPos.y) < 34 + r) return false;
      if (occupied.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r)) return false;
      occupied.push({ x, z, r });
      const c = col(BUILD_COLS[Math.floor(rnd() * BUILD_COLS.length)]);
      const base = M(x, 0, z, ry);
      lit.add(body, M(x, -0.05, z, ry, w, h + 0.05, d), c);
      lit.add(cap, M(x, h, z, ry, w + 0.5, 0.7, d + 0.5), c.clone().multiplyScalar(0.8));
      if (detail > 0) {
        // ground-floor shop band
        lit.add(body, M(x, 0, z, ry, w + 0.3, 3.2, d + 0.3), rnd() < 0.5 ? '#f6efe3' : '#5d6470');
        if (rnd() < 0.6) lit.add(tank, base.clone().multiply(M((rnd() - 0.5) * w * 0.4, h + 0.7, (rnd() - 0.5) * d * 0.4)));
        if (rnd() < 0.7) lit.add(ac, base.clone().multiply(M((rnd() - 0.5) * w * 0.5, h + 0.7, (rnd() - 0.5) * d * 0.5, rnd() * 3)));
        // window grid on the four flat faces
        const floorH = 3.4;
        const floors = Math.floor((h - 4) / floorH);
        const stepF = detail === 2 && q !== 'low' ? 1 : 2;
        for (let face = 0; face < 4; face++) {
          const fw = face % 2 === 0 ? w : d;
          const fd = face % 2 === 0 ? d : w;
          const cols = THREE.MathUtils.clamp(Math.round((fw * 0.8) / 3.2), 2, 6);
          const span = fw * 0.8 - 1;
          const yaw = (face * Math.PI) / 2;
          const fm = base.clone().multiply(M(0, 0, 0, yaw));
          for (let fl = 0; fl < floors; fl += stepF) {
            const y = 4.6 + fl * floorH;
            for (let cI = 0; cI < cols; cI++) {
              const lx = -span / 2 + (cols === 1 ? span / 2 : (cI / (cols - 1)) * span);
              const m = fm.clone().multiply(M(lx, y, fd / 2 + 0.06, 0, 1.5, 1.7, 1));
              if (rnd() < 0.5) glow.add(winQuad, m, winWarm[Math.floor(rnd() * winWarm.length)]);
              else lit.add(winQuad, m, '#4d5a78');
              windowTris += 2;
            }
          }
        }
      }
      if (detail === 2 && rnd() < 0.55) signHosts.push({ x, z, ry, w, d, h });
      return true;
    };
    // front rows facing the road
    for (const side of [-1, 1]) {
      for (const pl of track.placements(16, 0)) {
        const smp = track.samples[pl.i];
        const w = 11 + rnd() * 8;
        const d = 11 + rnd() * 9;
        const h = rnd() < 0.12 ? 60 + rnd() * 60 : 12 + rnd() * 34;
        const lat = side * (hw + 6 + d / 2);
        building(pl.p.x + smp.r.x * lat, pl.p.z + smp.r.z * lat, w, d, h, pl.heading, 2, d / 2 + 0.6);
      }
    }
    // city blocks on a grid
    const cell = 34;
    const gridYaw = 0.12;
    const cg = Math.cos(gridYaw);
    const sg = Math.sin(gridYaw);
    const parks: { x: number; z: number }[] = [];
    const nearP = 0.85 * Math.max(0.55, qs);
    for (let gx = -26; gx <= 26; gx++) {
      for (let gz = -26; gz <= 26; gz++) {
        const lx = gx * cell;
        const lz = gz * cell;
        const x = lx * cg - lz * sg;
        const z = lx * sg + lz * cg;
        const rr = Math.hypot(x, z);
        if (rr > 880) continue;
        const nr = track.nearest(x, z, 12);
        const dRoad = nr ? nr.dist : 999;
        const nearRoad = dRoad < 260;
        const roll = rnd();
        if (nearRoad && roll > nearP) {
          if (roll > 0.93 && dRoad > 25) parks.push({ x, z });
          continue;
        }
        if (!nearRoad && roll > 0.55 * Math.max(0.6, qs)) continue;
        const tall = rnd();
        const h = tall < 0.06 ? 70 + rnd() * 60 : tall < 0.3 ? 30 + rnd() * 30 : 10 + rnd() * 20;
        const w = 14 + rnd() * 12;
        const d = 14 + rnd() * 12;
        building(x, z, w, d, h, gridYaw, nearRoad ? (dRoad < 110 ? 2 : 1) : 0);
      }
    }
    // pocket parks with trees
    {
      const lawn = tpl([part(box(26, 0.3, 26), '#9cc77a', M(0, 0.1, 0)), part(box(27, 0.25, 27), '#d9d3cb', M(0, 0.0, 0))]);
      const treePts: { x: number; y: number; z: number }[] = [];
      for (const p of parks) {
        if (distToRiver(p.x, p.z) < 32) continue;
        lit.add(lawn, M(p.x, 0, p.z, gridYaw));
        for (let i = 0; i < 4; i++) treePts.push({ x: p.x + (rnd() - 0.5) * 18, y: 0.25, z: p.z + (rnd() - 0.5) * 18 });
      }
      addTrees(lit, 'sakura', treePts.filter((_, i) => i % 3 === 0), rnd, 0.9);
      addTrees(lit, 'broadleaf', treePts.filter((_, i) => i % 3 !== 0), rnd, 0.9);
    }

    // ── Neon signs on faces that look at the road (one shared atlas) ───────
    const maxSigns = Math.round(110 * Math.max(0.5, qs));
    let placed = 0;
    for (const hst of signHosts) {
      if (placed >= maxSigns) break;
      const nr = track.nearest(hst.x, hst.z, 4);
      if (!nr || nr.dist > 60) continue;
      const smp = track.samples[nr.i];
      const toRoad = new THREE.Vector3(smp.p.x - hst.x, 0, smp.p.z - hst.z).normalize();
      const ti = Math.floor(rnd() * SIGNS.length);
      const text = SIGNS[ti];
      const color = NEON[ti % NEON.length];
      rnd(); // keep the random sequence stable
      const vertical = !/[A-Z]{3}/.test(text); // Japanese reads vertically; Latin signs stay horizontal
      const r = atlas.text(text, color, '#1b1a2a', { vertical, glow: true, border: color });
      const sw = vertical ? 2.2 : 8;
      const sh = vertical ? 8.5 : 1.75;
      const off = Math.max(hst.w, hst.d) / 2 + 0.7;
      const y = Math.min(hst.h - 3, 6 + rnd() * 18);
      const yaw = Math.atan2(toRoad.x, toRoad.z);
      atlas.quad(r, M(hst.x + toRoad.x * off, y, hst.z + toRoad.z * off, yaw), sw, sh, true, true);
      placed++;
    }
    // a big screen at the crossing
    {
      const fr = track.frameAt(crossF + 0.02);
      const lat = hw + 5.3;
      const x = fr.p.x + fr.r.x * lat;
      const z = fr.p.z + fr.r.z * lat;
      const yaw = Math.atan2(-fr.r.x, -fr.r.z);
      lit.add(tpl([part(box(12, 7.6, 0.6), '#3a2f2c', M(0, 0, -0.35)), part(box(0.6, 14, 0.6), '#5d6470', M(-4, -7, -0.6)), part(box(0.6, 14, 0.6), '#5d6470', M(4, -7, -0.6))]), M(x, 18, z, yaw));
      atlas.quad(atlas.text('HAPPY 49th BIRTHDAY · サバーイ', '#ffe066', '#e2553e', { w: 512, h: 300, glow: true }), M(x, 18, z, yaw), 11.2, 6.6, true);
    }

    // ── Street lamps (glowing heads, no lights) ─────────────────────────────
    const lampHeads = streetLamps(lit, glow, track, 32, hw + 1.2, true, 0, 1, 7.5, (f) => f > tun0 && f < tun1, '#4c5260');

    // ── Lattice tower landmark ──────────────────────────────────────────────
    {
      const p: THREE.BufferGeometry[] = [];
      const Ht = 170;
      const legs: THREE.Vector3[][] = [];
      for (const [sx, sz] of [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ]) {
        const leg: THREE.Vector3[] = [];
        for (let k = 0; k <= 10; k++) {
          const y = (k / 10) * Ht;
          const w = 22 * Math.pow(1 - y / Ht, 1.6) + 1.5;
          leg.push(new THREE.Vector3(sx * w, y, sz * w));
        }
        legs.push(leg);
      }
      const seg = (a: THREE.Vector3, b: THREE.Vector3, r: number, c: string) => {
        const len = a.distanceTo(b);
        const g = cyl(r, r, len, 5);
        const mid = a.clone().add(b).multiplyScalar(0.5);
        const q4 = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        p.push(part(g, c, new THREE.Matrix4().compose(mid, q4, new THREE.Vector3(1, 1, 1))));
      };
      for (const leg of legs) for (let k = 0; k < 10; k++) seg(leg[k], leg[k + 1], 1.0 - k * 0.06, k % 2 ? '#f3efe6' : '#e2553e');
      for (let k = 1; k < 10; k++) {
        const ring = legs.map((l) => l[k]);
        for (let j = 0; j < 4; j++) {
          seg(ring[j], ring[(j + 1) % 4], 0.35, k % 2 ? '#f3efe6' : '#e2553e');
          if (k < 9) seg(ring[j], legs[(j + 1) % 4][k + 1], 0.22, '#e2553e');
        }
      }
      p.push(part(cyl(9, 9, 6, 8), '#f3efe6', M(0, 70, 0)));
      p.push(part(cyl(9.6, 9.6, 0.6, 8), '#e2553e', M(0, 73.2, 0)));
      p.push(part(cyl(5, 5, 4, 8), '#f3efe6', M(0, 120, 0)));
      p.push(part(cyl(0.5, 0.9, 40, 6), '#f3efe6', M(0, Ht + 20, 0)));
      p.push(part(box(60, 0.6, 60), '#c9c3b8', M(0, 0.2, 0)));
      lit.add(tpl(p), M(towerPos.x, 0, towerPos.y));
      glow.add(tpl([part(cyl(9.1, 9.1, 1.6, 8), '#ffcf8a', M(0, 70, 0)), part(cyl(5.1, 5.1, 1.2, 8), '#ffcf8a', M(0, 120.5, 0)), part(ico(1.4, 0), '#ff4b3a', M(0, Ht + 41, 0))]), M(towerPos.x, 0, towerPos.y));
    }

    // ── Birthday gates across the road ────────────────────────────────────
    for (const f of [0.1, 0.5]) {
      const fr = track.frameAt(f);
      birthdayGate(lit, atlas, M(fr.p.x, fr.p.y, fr.p.z, Math.atan2(fr.t.x, fr.t.z)), hw * 2 + 3.6, rnd);
    }

    const clouds = cloudLayer(10, rnd, cloudRing(q).radius, cloudRing(q).height);
    group.add(clouds.group);
    group.add(lit.build(), ds.build(), glow.build(), atlas.build());

    // ── Traffic: two InstancedMeshes (bodies + lights), courteous drivers ──
    const nCars = Math.round(26 * Math.max(0.5, qs));
    const carColors = ['#f6efe3', '#5b8fd9', '#e05a4f', '#8ee6c4', '#c7b8e0', '#f0c9a8', '#7fbf6a'];
    const ct = carTpls('#ffffff');
    const bodies = new THREE.InstancedMesh(tplGeometry(ct.body), VC_MAT, nCars);
    const lights = new THREE.InstancedMesh(tplGeometry(ct.glow), carGlowMat, nCars);
    bodies.frustumCulled = lights.frustumCulled = false;
    bodies.castShadow = true;
    bodies.receiveShadow = true;
    lights.castShadow = false;
    bodies.name = 'traffic';
    lights.name = 'traffic-lights';
    group.add(bodies, lights);
    const cars: { frac: number; lat: number; speed: number; cur: number; dir: 1 | -1; obj: THREE.Object3D }[] = [];
    for (let k = 0; k < nCars; k++) {
      const dir: 1 | -1 = k % 2 === 0 ? 1 : -1;
      const taxi = k % 5 === 0;
      bodies.setColorAt(k, col(taxi ? '#ffd866' : carColors[k % carColors.length]));
      // Japan drives on the left: forward-moving cars use the left lane (negative lateral)
      const sp = 11 + rnd() * 5;
      cars.push({ frac: k / nCars + rnd() * 0.01, lat: dir === 1 ? -2.8 : 2.8, speed: sp, cur: sp, dir, obj: new THREE.Object3D() });
    }
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    const obstacles: Obstacle[] = cars.map(() => ({ pos: new THREE.Vector3(), radius: 2.3, heading: 0, speed: 0 }));

    const tokens = Array.from({ length: 7 }, (_, k) => {
      const f = track.frameAt((k + 0.5) / 7 + 0.02);
      const lat = k % 2 ? -1.5 : 1.5;
      return new THREE.Vector3(f.p.x + f.r.x * lat, f.p.y + 1.4, f.p.z + f.r.z * lat);
    });

    group.userData.windowTris = windowTris;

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
      lampHeads,
      nightGlow: [
        { mat: CLOUD_MAT, day: 0.35, night: 0.03 },
        { mat: glowMat, day: 0.55, night: 1.35 },
        { mat: carGlowMat, day: 0.7, night: 1.6 },
        { mat: atlas.glowMat, day: 0.85, night: 1.25 },
        { mat: atlas.litMat, day: 0.08, night: 0.6 },
      ],
      roadMat,
      fogScale: 1.1,
      obstacles: () => obstacles,
      update(dt, t, bike) {
        clouds.update(t, bike);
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
          c.obj.updateMatrix();
          bodies.setMatrixAt(i, c.obj.matrix);
          lights.setMatrixAt(i, c.obj.matrix);
          obstacles[i].pos.copy(c.obj.position);
          obstacles[i].heading = head;
          obstacles[i].speed = c.cur;
        });
        bodies.instanceMatrix.needsUpdate = true;
        lights.instanceMatrix.needsUpdate = true;
      },
    };
  },
};
