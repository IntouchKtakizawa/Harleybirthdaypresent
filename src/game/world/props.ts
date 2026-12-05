// Reusable scenery: instanced trees, torii, shrines, houses, lanterns,
// street lights, guardrails, rocks and the golden "49" collectible.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Track } from './Track';
import { signTexture, woodTexture } from './textures';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _e = new THREE.Euler();

function M(x: number, y: number, z: number, ry = 0, s = 1, sy = s, rx = 0, rz = 0) {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(s, sy, s));
}

function prep(g: THREE.BufferGeometry) {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
  if (!n.attributes.uv) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2));
  return n;
}
export function merge(list: THREE.BufferGeometry[]) {
  return mergeGeometries(list.map(prep), false)!;
}

export interface Placement {
  x: number;
  y: number;
  z: number;
  ry?: number;
  s?: number;
  sy?: number;
}

/** An InstancedMesh from a geometry + placements. */
export function instanced(geom: THREE.BufferGeometry, mat: THREE.Material, list: Placement[], shadows = true) {
  const mesh = new THREE.InstancedMesh(geom, mat, Math.max(1, list.length));
  list.forEach((p, i) => {
    _e.set(0, p.ry ?? 0, 0);
    _q.setFromEuler(_e);
    _s.set(p.s ?? 1, p.sy ?? p.s ?? 1, p.s ?? 1);
    _p.set(p.x, p.y, p.z);
    _m.compose(_p, _q, _s);
    mesh.setMatrixAt(i, _m);
  });
  mesh.count = list.length;
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Instanced meshes split into spatial chunks so frustum + shadow culling work. */
export function instancedChunked(geom: THREE.BufferGeometry, mat: THREE.Material, list: Placement[], chunk = 220, shadows = true) {
  const g = new THREE.Group();
  const cells = new Map<string, Placement[]>();
  for (const p of list) {
    const k = `${Math.floor(p.x / chunk)},${Math.floor(p.z / chunk)}`;
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k)!.push(p);
  }
  for (const pts of cells.values()) g.add(instanced(geom, mat, pts, shadows));
  return g;
}

// ── Trees ─────────────────────────────────────────────────────────────────────
export type TreeKind = 'cedar' | 'maple' | 'pine' | 'broadleaf' | 'cherry' | 'palm';

const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3526', roughness: 0.95 });

export function treeGeoms(kind: TreeKind) {
  const trunk = new THREE.CylinderGeometry(0.18, 0.3, 4, 7);
  trunk.translate(0, 2, 0);
  let crown: THREE.BufferGeometry;
  if (kind === 'cedar') {
    const parts = [0, 1, 2, 3].map((i) => {
      const c = new THREE.ConeGeometry(2.4 - i * 0.45, 3.4, 9);
      c.translate(0, 4 + i * 2.1, 0);
      return c;
    });
    crown = merge(parts);
  } else if (kind === 'pine') {
    const parts = [
      [0, 5.4, 0, 2.2],
      [1.3, 6.2, 0.4, 1.6],
      [-1.2, 6.6, -0.5, 1.5],
      [0.2, 7.4, 0.2, 1.4],
    ].map(([x, y, z, r]) => {
      const c = new THREE.SphereGeometry(r, 7, 4);
      c.scale(1, 0.45, 1);
      c.translate(x, y, z);
      return c;
    });
    crown = merge(parts);
    trunk.applyMatrix4(M(0, 0, 0, 0, 1, 1.5, 0, 0.12));
  } else if (kind === 'palm') {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.ConeGeometry(0.5, 3.6, 4);
      leaf.rotateZ(Math.PI / 2 + 0.5);
      leaf.translate(1.6, 6.5, 0);
      leaf.rotateY((i / 7) * Math.PI * 2);
      parts.push(leaf);
    }
    crown = merge(parts);
    trunk.applyMatrix4(M(0, 0, 0, 0, 0.7, 1.7));
  } else {
    const r = kind === 'cherry' ? 2.6 : kind === 'maple' ? 2.4 : 2.8;
    const parts = [
      [0, 5.2, 0, r],
      [1.2, 4.6, 0.6, r * 0.7],
      [-1.1, 4.8, -0.4, r * 0.75],
      [0.3, 6.2, -0.8, r * 0.6],
    ].map(([x, y, z, rr]) => {
      const c = new THREE.IcosahedronGeometry(rr, 0);
      c.translate(x, y, z);
      return c;
    });
    crown = merge(parts);
  }
  return { trunk, crown };
}

const CROWN_COLORS: Record<TreeKind, string[]> = {
  cedar: ['#1f3a24', '#244229', '#1a321f'],
  pine: ['#23402a', '#2b4a2e'],
  maple: ['#b8361d', '#d4561f', '#c98a22', '#8a2a1a'],
  broadleaf: ['#3e5f2a', '#4a6b2e', '#36552a'],
  cherry: ['#f2b8c6', '#eaa3b7', '#f6cad4'],
  palm: ['#3b6b2c'],
};

/** Forest from scattered points: one InstancedMesh per crown colour. */
export function forest(kind: TreeKind, pts: { x: number; y: number; z: number }[], rnd: () => number) {
  const group = new THREE.Group();
  const { trunk, crown } = treeGeoms(kind);
  const colors = CROWN_COLORS[kind];
  const trunkList: Placement[] = [];
  const crownLists: Placement[][] = colors.map(() => []);
  for (const p of pts) {
    const s = 0.75 + rnd() * 0.7;
    const sy = s * (0.85 + rnd() * 0.4);
    const pl = { x: p.x, y: p.y - 0.2, z: p.z, ry: rnd() * Math.PI * 2, s, sy };
    trunkList.push(pl);
    crownLists[Math.floor(rnd() * colors.length)].push(pl);
  }
  group.add(instancedChunked(trunk, trunkMat, trunkList, 220, false));
  colors.forEach((c, i) => {
    if (!crownLists[i].length) return;
    const mat = new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, flatShading: kind !== 'cherry' });
    group.add(instancedChunked(crown, mat, crownLists[i]));
  });
  return group;
}

// ── Japanese architecture ────────────────────────────────────────────────────
const vermilion = new THREE.MeshStandardMaterial({ color: '#c23b22', roughness: 0.55 });
const blackLacquer = new THREE.MeshStandardMaterial({ color: '#141210', roughness: 0.4 });
const stone = new THREE.MeshStandardMaterial({ color: '#8d8a84', roughness: 0.95 });
const plaster = new THREE.MeshStandardMaterial({ color: '#ece6d8', roughness: 0.9 });
const darkWood = new THREE.MeshStandardMaterial({ color: '#3b2a1e', roughness: 0.8, map: woodTexture() });
const roofTile = new THREE.MeshStandardMaterial({ color: '#3a3d42', roughness: 0.6, metalness: 0.2 });
const copperRoof = new THREE.MeshStandardMaterial({ color: '#5e8a7a', roughness: 0.55, metalness: 0.3 });

/** Torii gate spanning `span` metres; origin at ground centre, faces +Z. */
export function torii(span = 12, height = 8) {
  const g = new THREE.Group();
  const post = new THREE.CylinderGeometry(0.38, 0.45, height, 16);
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(post, vermilion);
    m.position.set((s * span) / 2, height / 2, 0);
    m.castShadow = true;
    g.add(m);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.6, 16), blackLacquer);
    base.position.set((s * span) / 2, 0.3, 0);
    g.add(base);
  }
  const nuki = new THREE.Mesh(new THREE.BoxGeometry(span + 1.6, 0.5, 0.45), vermilion);
  nuki.position.y = height * 0.78;
  g.add(nuki);
  // curved kasagi top beam
  const shape = new THREE.Shape();
  const w = span / 2 + 2.2;
  shape.moveTo(-w, 0.5);
  shape.quadraticCurveTo(0, -0.1, w, 0.5);
  shape.lineTo(w, 1.1);
  shape.quadraticCurveTo(0, 0.5, -w, 1.1);
  shape.lineTo(-w, 0.5);
  const kasagi = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.9, bevelEnabled: false, curveSegments: 16 }), blackLacquer);
  kasagi.position.set(0, height * 0.9, -0.45);
  g.add(kasagi);
  const shimaki = new THREE.Mesh(new THREE.BoxGeometry(span + 2.6, 0.45, 0.7), vermilion);
  shimaki.position.y = height * 0.9 + 0.55;
  g.add(shimaki);
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(1, 1.4, 0.2), blackLacquer);
  plaque.position.set(0, height * 0.84, 0.1);
  g.add(plaque);
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  return g;
}

/** Hip-and-gable roof made from a squashed 4-sided pyramid plus eaves. */
function roof(w: number, d: number, h: number, mat: THREE.Material) {
  const g = new THREE.Group();
  const cone = new THREE.ConeGeometry(1, 1, 4, 1);
  cone.rotateY(Math.PI / 4);
  const m = new THREE.Mesh(cone, mat);
  m.scale.set(w * 0.75, h, d * 0.75);
  m.position.y = h / 2;
  m.castShadow = true;
  g.add(m);
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(w * 0.45, 0.25, 0.35), mat);
  ridge.position.y = h * 0.92;
  g.add(ridge);
  return g;
}

export function shrine() {
  const g = new THREE.Group();
  const plat = new THREE.Mesh(new THREE.BoxGeometry(10, 0.8, 8), stone);
  plat.position.y = 0.4;
  g.add(plat);
  const body = new THREE.Mesh(new THREE.BoxGeometry(7, 3.4, 5), darkWood);
  body.position.y = 2.5;
  g.add(body);
  for (const x of [-3.3, -1.1, 1.1, 3.3]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 3.4, 10), vermilion);
    p.position.set(x, 2.5, 2.6);
    g.add(p);
  }
  const r = roof(10, 8, 3.2, copperRoof);
  r.position.y = 4.2;
  g.add(r);
  // offering box + rope
  const box = new THREE.Mesh(new THREE.BoxGeometry(2, 0.8, 0.8), darkWood);
  box.position.set(0, 1.2, 3.1);
  g.add(box);
  const rope = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.12, 8, 24, Math.PI), new THREE.MeshStandardMaterial({ color: '#d8c58f', roughness: 0.9 }));
  rope.rotation.z = Math.PI;
  rope.position.set(0, 4.0, 2.7);
  g.add(rope);
  g.traverse((o) => {
    (o as THREE.Mesh).castShadow = true;
    (o as THREE.Mesh).receiveShadow = true;
  });
  return g;
}

export function templeGate(label = '黄檗') {
  const g = new THREE.Group();
  const w = 14;
  const base = new THREE.Mesh(new THREE.BoxGeometry(w + 2, 0.6, 6), stone);
  base.position.y = 0.3;
  g.add(base);
  for (const x of [-w / 2, -w / 6, w / 6, w / 2]) {
    for (const z of [-2, 2]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 6, 12), darkWood);
      p.position.set(x, 3.6, z);
      g.add(p);
    }
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(w + 1, 0.8, 5), darkWood);
  beam.position.y = 6.8;
  g.add(beam);
  const r = roof(w + 6, 9, 3.6, roofTile);
  r.position.y = 7.2;
  g.add(r);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.2), new THREE.MeshStandardMaterial({ map: signTexture(label, '#e9d9a8', '#2a1d12'), roughness: 0.6 }));
  sign.position.set(0, 5.6, 2.55);
  g.add(sign);
  g.traverse((o) => {
    (o as THREE.Mesh).castShadow = true;
    (o as THREE.Mesh).receiveShadow = true;
  });
  return g;
}

export function house(seed: number) {
  const g = new THREE.Group();
  const w = 7 + (seed % 3) * 1.5;
  const d = 6 + ((seed >> 2) % 3);
  const two = seed % 2 === 0;
  const h = two ? 5.4 : 3.2;
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plaster);
  body.position.y = h / 2;
  g.add(body);
  // dark timber lower half + lattice
  const lower = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 1.4, d + 0.05), darkWood);
  lower.position.y = 0.7;
  g.add(lower);
  for (let i = 0; i < 9; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.2, 0.06), darkWood);
    bar.position.set(-w / 2 + 0.8 + i * ((w - 1.6) / 8), 2.2, d / 2 + 0.03);
    g.add(bar);
  }
  const r = roof(w + 2, d + 2, 2.4, roofTile);
  r.position.y = h;
  g.add(r);
  if (two) {
    const eave = roof(w + 2.4, d + 2.4, 0.8, roofTile);
    eave.position.y = 2.6;
    eave.scale.y = 0.6;
    g.add(eave);
  }
  g.traverse((o) => {
    (o as THREE.Mesh).castShadow = true;
    (o as THREE.Mesh).receiveShadow = true;
  });
  return g;
}

/** Stone lantern (tōrō). Emissive window for night. */
export function stoneLantern(lightMat: THREE.Material) {
  const g = new THREE.Group();
  const parts: [THREE.BufferGeometry, number][] = [
    [new THREE.CylinderGeometry(0.5, 0.6, 0.3, 6), 0.15],
    [new THREE.CylinderGeometry(0.16, 0.2, 1.2, 8), 0.9],
    [new THREE.CylinderGeometry(0.45, 0.35, 0.25, 6), 1.6],
    [new THREE.ConeGeometry(0.6, 0.5, 6), 2.45],
  ];
  for (const [geo, y] of parts) {
    const m = new THREE.Mesh(geo, stone);
    m.position.y = y;
    m.castShadow = true;
    g.add(m);
  }
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.5), lightMat);
  box.position.y = 1.95;
  g.add(box);
  return g;
}

/** Paper lantern (chōchin). */
export function paperLantern(mat: THREE.Material) {
  const geo = new THREE.SphereGeometry(0.35, 14, 10);
  geo.scale(1, 1.35, 1);
  return new THREE.Mesh(geo, mat);
}

// ── Roadside ─────────────────────────────────────────────────────────────────
const railMat = new THREE.MeshStandardMaterial({ color: '#5f6368', metalness: 0.25, roughness: 0.7, side: THREE.DoubleSide, envMapIntensity: 0.2 });
const postMat = new THREE.MeshStandardMaterial({ color: '#7d8186', metalness: 0.6, roughness: 0.5 });

/** Continuous guardrails both sides + posts. */
export function guardrails(track: Track, lateral: number, from = 0, to = 1, skip?: (frac: number) => boolean) {
  const g = new THREE.Group();
  const prof = [new THREE.Vector2(0, 0.55), new THREE.Vector2(0.06, 0.62), new THREE.Vector2(0, 0.7), new THREE.Vector2(0.06, 0.78), new THREE.Vector2(0, 0.85)];
  const ranges: [number, number][] = [];
  if (skip) {
    let start: number | null = null;
    const step = 0.002;
    for (let f = from; f <= to + 1e-6; f += step) {
      const s = skip(f);
      if (!s && start === null) start = f;
      if ((s || f + step > to) && start !== null) {
        ranges.push([start, Math.min(to, f)]);
        start = null;
      }
    }
  } else ranges.push([from, to]);
  for (const [a, b] of ranges) {
    if (b - a < 0.002) continue;
    for (const side of [-1, 1]) {
      const p = prof.map((v) => new THREE.Vector2(side * (lateral + v.x), v.y));
      if (side < 0) p.reverse();
      const mesh = new THREE.Mesh(track.sweep(p, a, b), railMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
  }
  const posts: Placement[] = [];
  for (const side of [-1, 1]) {
    for (const pl of track.placements(4, side * (lateral + 0.12))) {
      const frac = pl.i / track.count;
      if (frac < from || frac > to || (skip && skip(frac))) continue;
      posts.push({ x: pl.p.x, y: pl.p.y, z: pl.p.z, ry: pl.heading });
    }
  }
  const post = new THREE.BoxGeometry(0.12, 0.9, 0.12);
  post.translate(0, 0.45, 0);
  g.add(instanced(post, postMat, posts, false));
  return g;
}

/** Street lamps: instanced poles + emissive heads. Returns head positions. */
export function streetLamps(track: Track, every: number, lateral: number, headMat: THREE.Material, bothSides = true, from = 0, to = 1) {
  const g = new THREE.Group();
  const poles: Placement[] = [];
  const heads: THREE.Vector3[] = [];
  const sides = bothSides ? [-1, 1] : [1];
  for (const side of sides) {
    for (const pl of track.placements(every, side * lateral)) {
      const frac = pl.i / track.count;
      if (frac < from || frac > to) continue;
      const smp = track.samples[pl.i];
      // local -X (the lamp arm) must point back over the road: -side * right
      poles.push({ x: pl.p.x, y: pl.p.y, z: pl.p.z, ry: Math.atan2(-side * smp.r.z, side * smp.r.x) });
      heads.push(new THREE.Vector3(pl.p.x - smp.r.x * side * 1.8, pl.p.y + 8.7, pl.p.z - smp.r.z * side * 1.8));
    }
  }
  const pole = merge([
    new THREE.CylinderGeometry(0.1, 0.16, 9, 8).translate(0, 4.5, 0),
    new THREE.CylinderGeometry(0.06, 0.06, 2, 6).rotateZ(Math.PI / 2).translate(-0.9, 8.9, 0),
  ]);
  // Poles are oriented so local -X points over the road.
  const polesMesh = instanced(pole, postMat, poles);
  g.add(polesMesh);
  const head = new THREE.BoxGeometry(0.7, 0.18, 0.35);
  g.add(instanced(head, headMat, heads.map((h) => ({ x: h.x, y: h.y, z: h.z })), false));
  return { group: g, heads };
}

export function rocks(pts: { x: number; y: number; z: number }[], rnd: () => number, color = '#77736b') {
  const geo = new THREE.DodecahedronGeometry(1, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const k = 0.75 + Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.5;
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 0.7, pos.getZ(i) * k);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true });
  return instancedChunked(
    geo,
    mat,
    pts.map((p) => ({ x: p.x, y: p.y, z: p.z, ry: rnd() * 6, s: 0.8 + rnd() * 2.5, sy: 0.7 + rnd() * 1.8 })),
  );
}

// ── Collectible: spinning golden "49" token ───────────────────────────────────
export function token49() {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: '#e0b240', metalness: 1, roughness: 0.18, emissive: new THREE.Color('#6b4a10'), emissiveIntensity: 0.25 });
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.16, 40), gold);
  coin.rotation.x = Math.PI / 2;
  g.add(coin);
  const face = new THREE.MeshStandardMaterial({ map: signTexture('49', '#3a2606', '#e8c25a', false, '"Barlow Condensed", Arial Black'), metalness: 0.7, roughness: 0.3, transparent: false });
  for (const s of [-1, 1]) {
    const f = new THREE.Mesh(new THREE.CircleGeometry(0.78, 40), face);
    f.position.z = s * 0.085;
    if (s < 0) f.rotation.y = Math.PI;
    f.scale.set(1, 1, 1);
    g.add(f);
  }
  const halo = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.04, 8, 48), new THREE.MeshBasicMaterial({ color: '#c9962e', transparent: true, opacity: 0.5 }));
  g.add(halo);
  return g;
}

/** Glowing checkpoint arch over the road. */
export function checkpointArch(track: Track, frac: number, label: string, color = '#e8a33d') {
  const f = track.frameAt(frac);
  const g = new THREE.Group();
  const w = track.halfWidth * 2 + 3;
  const mat = new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 1.6, transparent: true, opacity: 0.9 });
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 5.2, 10), mat);
    p.position.set((s * w) / 2, 2.6, 0);
    g.add(p);
  }
  const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, 0.15), new THREE.MeshStandardMaterial({ map: signTexture(label, '#1a1208', color), emissive: new THREE.Color('#ffffff'), emissiveMap: signTexture(label, '#1a1208', color), emissiveIntensity: 0.9 }));
  top.position.y = 5.3;
  g.add(top);
  g.position.copy(f.p);
  g.rotation.y = Math.atan2(f.t.x, f.t.z);
  return g;
}

export function bench() {
  const g = new THREE.Group();
  const seat = new THREE.Mesh(new RoundedBoxGeometry(2, 0.1, 0.5, 2, 0.03), darkWood);
  seat.position.y = 0.5;
  g.add(seat);
  const back = new THREE.Mesh(new RoundedBoxGeometry(2, 0.5, 0.08, 2, 0.03), darkWood);
  back.position.set(0, 0.85, -0.22);
  g.add(back);
  for (const x of [-0.85, 0.85]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.45), postMat);
    leg.position.set(x, 0.25, 0);
    g.add(leg);
  }
  return g;
}

/** Glowing Japanese vending machine — a road-trip essential. */
export function vendingMachine() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(1.1, 1.9, 0.8, 2, 0.05), new THREE.MeshStandardMaterial({ color: '#d9dde2', roughness: 0.4, metalness: 0.3 }));
  body.position.y = 0.95;
  g.add(body);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: new THREE.Color('#cfe6ff'), emissiveIntensity: 1.2 }));
  panel.position.set(0, 1.35, 0.41);
  g.add(panel);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 5; c++) {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 8), new THREE.MeshStandardMaterial({ color: ['#c0392b', '#2980b9', '#27ae60', '#f39c12', '#8e44ad'][c], emissive: new THREE.Color('#222') }));
      can.position.set(-0.32 + c * 0.16, 1.07 + r * 0.27, 0.43);
      g.add(can);
    }
  return g;
}
