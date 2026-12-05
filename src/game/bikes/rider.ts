// A cute, chunky low-poly rider: round helmet with a visor, leather jacket,
// jeans, boots and gloves. Three materials (three draw calls), ~1k triangles.
//
// Coordinates are seat-local: the origin is the seat contact point (the
// bike's `riderSeat`), +Z is forward, +Y up, +X is the rider's LEFT.
// The pose is solved from a `RiderFit` (grip and foot targets) with a tiny
// two-bone IK, so the same rider sits correctly on every bike. `buildBike`
// stores each bike's fit on `riderSeat.userData.riderFit` and re-fits the
// rider automatically when it is added as a child of `riderSeat`.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const RIDER_COLORS = {
  helmet: '#f3eee2',
  helmetStripe: '#d8473c',
  visor: '#1b2430',
  skin: '#e8b593',
  jacket: '#4b2f21',
  jacketDark: '#2b1b13',
  zip: '#d9dde1',
  jeans: '#46668f',
  jeansDark: '#33507a',
  boots: '#2a1f19',
  gloves: '#1e1814',
} as const;

type Tri3 = [number, number, number];

export interface RiderFit {
  /** Seat-local centre of the left (+X) / right (-X) handlebar grip. */
  gripL: Tri3;
  gripR: Tri3;
  /** Seat-local ball-of-foot point on the left / right peg or floorboard. */
  footL: Tri3;
  footR: Tri3;
  /** Feet flat and forward (touring floorboards) instead of on pegs. */
  floorboards: boolean;
}

/** A generic touring pose, used until the rider is parented to a bike. */
export const DEFAULT_RIDER_FIT: RiderFit = {
  gripL: [0.38, 0.52, 0.52],
  gripR: [-0.38, 0.52, 0.52],
  footL: [0.29, -0.43, 0.64],
  footR: [-0.29, -0.43, 0.64],
  floorboards: true,
};

type RMat = 'gloss' | 'leather' | 'cloth';
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const fromT = (t: Tri3) => new THREE.Vector3(t[0], t[1], t[2]);
const UP = new THREE.Vector3(0, 1, 0);

// ── tiny merge helper (vertex colours, flat normals) ────────────────────────
class Parts {
  lists: Record<RMat, THREE.BufferGeometry[]> = { gloss: [], leather: [], cloth: [] };
  add(mat: RMat, geom: THREE.BufferGeometry, m: THREE.Matrix4 | null, color: THREE.ColorRepresentation | ((c: THREE.Vector3) => THREE.ColorRepresentation)) {
    const g = geom.index ? geom.toNonIndexed() : geom.clone();
    geom.dispose();
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    if (m) g.applyMatrix4(m);
    const p = g.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    const cen = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 3) {
      if (typeof color === 'function') {
        cen.set(0, 0, 0);
        for (let k = 0; k < 3; k++) cen.add(v3(p.getX(i + k), p.getY(i + k), p.getZ(i + k)));
        cen.multiplyScalar(1 / 3);
        c.set(color(cen));
      } else c.set(color);
      for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (i + k) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    this.lists[mat].push(g);
  }
  merge(): Record<RMat, THREE.BufferGeometry> {
    const out = {} as Record<RMat, THREE.BufferGeometry>;
    for (const k of Object.keys(this.lists) as RMat[]) {
      const list = this.lists[k];
      out[k] = list.length ? mergeGeometries(list, false)! : new THREE.BufferGeometry();
      list.forEach((g) => g.dispose());
      out[k].computeBoundingSphere();
    }
    return out;
  }
}

/** Tapered limb segment between two points. */
function limb(a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, seg = 7) {
  const len = Math.max(1e-4, a.distanceTo(b));
  const g = new THREE.CylinderGeometry(rb, ra, len, seg, 1, true);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, v3(1, 1, 1)));
  return g;
}

function ball(p: THREE.Vector3, r: number) {
  return new THREE.IcosahedronGeometry(r, 0).translate(p.x, p.y, p.z);
}

/** Box with chamfered edges (octagon profile + one bevel step). */
function chamferBox(w: number, h: number, d: number, c = Math.min(w, h, d) * 0.22) {
  c = Math.min(c, w * 0.45, h * 0.45, d * 0.45);
  const a = w / 2 - c;
  const b = h / 2 - c;
  const k = Math.min(a, b) * 0.5;
  const s = new THREE.Shape();
  s.moveTo(-a + k, -b);
  s.lineTo(a - k, -b);
  s.lineTo(a, -b + k);
  s.lineTo(a, b - k);
  s.lineTo(a - k, b);
  s.lineTo(-a + k, b);
  s.lineTo(-a, b - k);
  s.lineTo(-a, -b + k);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, d - 2 * c), bevelEnabled: true, bevelThickness: c, bevelSize: c, bevelSegments: 1, curveSegments: 1 });
  g.translate(0, 0, -(d - 2 * c) / 2);
  return g;
}

/** Two-bone IK: joint position for a limb from `a` to `b`, bending toward `hint`. */
function ik(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, hint: THREE.Vector3) {
  const d = b.clone().sub(a);
  const len = d.length();
  const dir = len > 1e-5 ? d.divideScalar(len) : v3(0, -1, 0);
  if (len >= l1 + l2 - 1e-4) return a.clone().addScaledVector(dir, (len * l1) / (l1 + l2));
  const x = (l1 * l1 - l2 * l2 + len * len) / (2 * Math.max(len, 1e-4));
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const perp = hint.clone().addScaledVector(dir, -hint.dot(dir));
  if (perp.lengthSq() < 1e-8) perp.set(0, 1, 0);
  perp.normalize();
  return a.clone().addScaledVector(dir, x).addScaledVector(perp, h);
}

function riderGeometry(fit: RiderFit) {
  const C = RIDER_COLORS;
  const P = new Parts();
  const gL = fromT(fit.gripL);
  const gR = fromT(fit.gripR);
  const gripMid = gL.clone().add(gR).multiplyScalar(0.5);

  // ── torso: lean forward just enough to reach the bars ──
  const hip = v3(0, 0.1, -0.03);
  const spine = 0.41;
  const lean = THREE.MathUtils.clamp((gripMid.z - 0.42) * 0.6 + (0.5 - gripMid.y) * 0.35, -0.1, 0.4);
  const spineDir = v3(0, Math.cos(lean), Math.sin(lean));
  const chest = hip.clone().addScaledVector(spineDir, spine);
  const torsoM = new THREE.Matrix4().compose(
    hip.clone().addScaledVector(spineDir, spine * 0.5 + 0.01),
    new THREE.Quaternion().setFromUnitVectors(UP, spineDir),
    v3(1.18, 1, 0.78),
  );
  P.add('leather', new THREE.CylinderGeometry(0.185, 0.16, spine + 0.06, 8, 1), torsoM, C.jacket);
  // zip down the front + belt
  const front = v3(0, -Math.sin(lean), Math.cos(lean)); // torso forward axis
  P.add('gloss', new THREE.BoxGeometry(0.014, spine * 0.8, 0.012), new THREE.Matrix4().compose(
    hip.clone().addScaledVector(spineDir, spine * 0.52).addScaledVector(front, 0.125),
    new THREE.Quaternion().setFromUnitVectors(UP, spineDir),
    v3(1, 1, 1),
  ), C.zip);
  P.add('leather', new THREE.CylinderGeometry(0.168, 0.168, 0.04, 8, 1, true), new THREE.Matrix4().compose(
    hip.clone().addScaledVector(spineDir, 0.04),
    new THREE.Quaternion().setFromUnitVectors(UP, spineDir),
    v3(1.18, 1, 0.8),
  ), C.jacketDark);
  // shoulders: a chunky bar across the top of the jacket
  P.add('leather', limb(chest.clone().add(v3(0.2, -0.04, 0)), chest.clone().add(v3(-0.2, -0.04, 0)), 0.075, 0.075, 8), null, C.jacket);
  P.add('leather', ball(chest.clone().add(v3(0.2, -0.04, 0)), 0.078), null, C.jacket);
  P.add('leather', ball(chest.clone().add(v3(-0.2, -0.04, 0)), 0.078), null, C.jacket);
  // collar + neck
  P.add('leather', new THREE.CylinderGeometry(0.085, 0.1, 0.06, 8, 1, true).translate(chest.x, chest.y + 0.02, chest.z), null, C.jacketDark);
  P.add('cloth', new THREE.CylinderGeometry(0.06, 0.065, 0.06, 7, 1, true).translate(chest.x, chest.y + 0.06, chest.z + 0.01), null, C.skin);
  // hips (jeans)
  P.add('cloth', chamferBox(0.32, 0.15, 0.26, 0.05), new THREE.Matrix4().makeTranslation(hip.x, hip.y - 0.03, hip.z + 0.01), C.jeans);

  // ── head: round helmet, dark visor, a peek of face ──
  const head = chest.clone().add(v3(0, 0.235, 0.035));
  const HR = 0.168; // big round helmet
  P.add('gloss', new THREE.SphereGeometry(HR, 10, 8).translate(head.x, head.y, head.z), null, (cen) =>
    Math.abs(cen.x - head.x) < 0.036 && cen.y > head.y - 0.02 && cen.z < head.z + HR * 0.9 ? C.helmetStripe : C.helmet,
  );
  // helmet rim
  P.add('gloss', new THREE.CylinderGeometry(HR * 1.01, HR * 1.01, 0.03, 10, 1, true).translate(head.x, head.y - 0.07, head.z), null, C.helmet);
  // visor wraps the front (+Z is phi = PI/2 for SphereGeometry)
  P.add('gloss', new THREE.SphereGeometry(HR * 1.045, 8, 2, Math.PI / 2 - 1.05, 2.1, 1.12, 0.72).translate(head.x, head.y, head.z), null, C.visor);
  // face below the visor (sits just proud of the shell, open-face style)
  P.add('cloth', new THREE.SphereGeometry(HR * 1.035, 6, 2, Math.PI / 2 - 0.8, 1.6, 1.84, 0.62).translate(head.x, head.y, head.z), null, C.skin);

  // ── arms ──
  for (const s of [1, -1] as const) {
    const sh = chest.clone().add(v3(s * 0.21, -0.05, 0));
    const hand = (s > 0 ? gL : gR).clone();
    const wrist = hand.clone().add(v3(-s * 0.03, 0.01, -0.06));
    const elbow = ik(sh, wrist, 0.3, 0.29, v3(s * 0.8, -0.55, -0.35));
    P.add('leather', limb(sh, elbow, 0.068, 0.06), null, C.jacket);
    P.add('leather', ball(elbow, 0.062), null, C.jacket);
    P.add('leather', limb(elbow, wrist, 0.06, 0.052), null, C.jacket);
    P.add('leather', limb(wrist.clone().lerp(elbow, 0.12), wrist, 0.058, 0.058, 7), null, C.jacketDark);
    // glove wrapped around the grip
    P.add('leather', new THREE.SphereGeometry(1, 7, 5), new THREE.Matrix4().compose(hand.clone().add(v3(0, 0.012, 0)), new THREE.Quaternion(), v3(0.06, 0.055, 0.065)), C.gloves);
  }

  // ── legs ──
  for (const s of [1, -1] as const) {
    const hp = v3(s * 0.1, 0.07, 0.03);
    const foot = fromT(s > 0 ? fit.footL : fit.footR);
    const ankle = foot.clone().add(fit.floorboards ? v3(0, 0.1, -0.08) : v3(0, 0.1, -0.1));
    const knee = ik(hp, ankle, 0.44, 0.42, v3(s * 0.3, 0.55, 1));
    P.add('cloth', limb(hp, knee, 0.088, 0.074), null, C.jeans);
    P.add('cloth', ball(knee, 0.078), null, C.jeans);
    P.add('cloth', limb(knee, ankle.clone().add(v3(0, 0.08, 0)), 0.072, 0.066), null, C.jeansDark);
    // boot: shaft + foot, sole resting on the peg / board
    P.add('leather', limb(ankle.clone().add(v3(0, 0.1, 0)), ankle, 0.07, 0.07), null, C.boots);
    const toe = foot.clone().add(v3(0, 0, 0.06));
    const heel = ankle.clone().setY(foot.y);
    const mid = toe.clone().add(heel).multiplyScalar(0.5);
    const len = Math.max(0.2, toe.distanceTo(heel) + 0.1);
    const yaw = Math.atan2(toe.x - heel.x, toe.z - heel.z);
    P.add('leather', chamferBox(0.11, 0.11, len, 0.03), new THREE.Matrix4().compose(mid.setY(foot.y + 0.06), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), v3(1, 1, 1)), C.boots);
  }
  return P.merge();
}

/**
 * Build the rider. Origin = seat contact point, facing +Z. Hands reach for
 * `fit.gripL/gripR`, boots rest on `fit.footL/footR`. When the rider is added
 * to a bike's `riderSeat`, the bike re-fits it automatically.
 */
export function buildRider(fit: RiderFit = DEFAULT_RIDER_FIT): THREE.Group {
  const mats: Record<RMat, THREE.Material> = {
    gloss: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.32, metalness: 0.05 }),
    leather: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    cloth: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  };
  const geo = riderGeometry(fit);
  const group = new THREE.Group();
  group.name = 'rider';
  const meshes = {} as Record<RMat, THREE.Mesh>;
  for (const k of Object.keys(mats) as RMat[]) {
    const m = new THREE.Mesh(geo[k], mats[k]);
    m.name = `rider-${k}`;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    meshes[k] = m;
  }
  group.userData.isRider = true;
  group.userData.riderMeshes = meshes;
  group.userData.riderFit = fit;
  return group;
}

/** Re-pose an existing rider for new grip / foot targets (rebuilds its 3 meshes). */
export function fitRider(rider: THREE.Object3D, fit: RiderFit) {
  const meshes = rider.userData.riderMeshes as Record<RMat, THREE.Mesh> | undefined;
  if (!meshes || rider.userData.riderFit === fit) return;
  const geo = riderGeometry(fit);
  for (const k of Object.keys(meshes) as RMat[]) {
    const old = meshes[k].geometry;
    meshes[k].geometry = geo[k];
    old.dispose();
  }
  rider.userData.riderFit = fit;
}

/** Free the rider's geometry and materials. */
export function disposeRider(rider: THREE.Object3D) {
  const meshes = rider.userData.riderMeshes as Record<RMat, THREE.Mesh> | undefined;
  if (!meshes) return;
  for (const m of Object.values(meshes)) {
    m.geometry.dispose();
    (m.material as THREE.Material).dispose();
  }
}
