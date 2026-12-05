// Procedural 3D motorcycle builder. Every part is real geometry (lathe, tube,
// extrude, sphere shells) with PBR materials; parts that share a material are
// merged so a whole bike costs only a few draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { BikeSpec } from './catalog';
import type { BikeCustom } from '../save';

type MatKey =
  | 'paint'
  | 'trim'
  | 'chrome'
  | 'steel'
  | 'rubber'
  | 'leather'
  | 'engine'
  | 'engineDark'
  | 'black'
  | 'glass'
  | 'pipe'
  | 'rim'
  | 'gold';

// ── Materials ────────────────────────────────────────────────────────────────
function paintMaterial(c: BikeCustom) {
  const color = new THREE.Color(c.color);
  switch (c.finish) {
    case 'matte':
      return new THREE.MeshPhysicalMaterial({ color, metalness: 0.15, roughness: 0.62, clearcoat: 0.05, clearcoatRoughness: 0.6 });
    case 'metallic':
      return new THREE.MeshPhysicalMaterial({ color, metalness: 0.35, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.04 });
    case 'pearl':
      return new THREE.MeshPhysicalMaterial({
        color,
        metalness: 0.45,
        roughness: 0.28,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
        iridescence: 0.55,
        iridescenceIOR: 1.6,
        sheen: 0.4,
        sheenColor: new THREE.Color('#ffe9c4'),
      });
    default:
      return new THREE.MeshPhysicalMaterial({ color, metalness: 0.2, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02 });
  }
}

function trimMaterial(trim: BikeCustom['trim']) {
  if (trim === 'black') return new THREE.MeshStandardMaterial({ color: '#141416', metalness: 0.9, roughness: 0.28 });
  if (trim === 'bronze') return new THREE.MeshStandardMaterial({ color: '#8a5a2b', metalness: 1, roughness: 0.26 });
  return new THREE.MeshStandardMaterial({ color: '#e6e8ea', metalness: 1, roughness: 0.06 });
}

function makeMaterials(spec: BikeSpec, c: BikeCustom): Record<MatKey, THREE.Material> {
  const chrome = new THREE.MeshStandardMaterial({ color: '#eceff1', metalness: 1, roughness: 0.05 });
  const engineColor = spec.engineFinish === 'chrome' ? '#c9cdd1' : spec.engineFinish === 'silver' ? '#a7abb0' : '#1b1c1e';
  const pipe =
    c.exhaust === 'black'
      ? new THREE.MeshStandardMaterial({ color: '#121212', metalness: 0.7, roughness: 0.42 })
      : c.exhaust === 'titanium'
        ? new THREE.MeshStandardMaterial({ color: '#7f7a86', metalness: 1, roughness: 0.22 })
        : chrome;
  const rimColor = c.trim === 'bronze' ? '#8a5a2b' : c.trim === 'black' ? '#1a1a1c' : '#d9dcdf';
  return {
    paint: paintMaterial(c),
    trim: trimMaterial(c.trim),
    chrome,
    steel: new THREE.MeshStandardMaterial({ color: '#8b9096', metalness: 0.95, roughness: 0.3 }),
    rubber: new THREE.MeshStandardMaterial({ color: '#121212', metalness: 0, roughness: 0.88 }),
    leather: new THREE.MeshStandardMaterial({ color: '#17120e', metalness: 0, roughness: 0.68 }),
    engine: new THREE.MeshStandardMaterial({ color: engineColor, metalness: spec.engineFinish === 'black' ? 0.6 : 1, roughness: spec.engineFinish === 'black' ? 0.38 : 0.14 }),
    engineDark: new THREE.MeshStandardMaterial({ color: '#202124', metalness: 0.7, roughness: 0.45 }),
    black: new THREE.MeshStandardMaterial({ color: '#0e0e10', metalness: 0.3, roughness: 0.5 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#b9c7d2',
      metalness: 0,
      roughness: 0.04,
      transparent: true,
      opacity: 0.22,
      clearcoat: 1,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    pipe,
    rim: new THREE.MeshStandardMaterial({ color: rimColor, metalness: 1, roughness: c.trim === 'chrome' ? 0.08 : 0.3 }),
    gold: new THREE.MeshStandardMaterial({ color: '#d4a537', metalness: 1, roughness: 0.18 }),
  };
}

// ── Assembly: collects geometry per material, then merges ─────────────────────
class Assembly {
  parts = new Map<MatKey, THREE.BufferGeometry[]>();
  add(key: MatKey, geom: THREE.BufferGeometry, m?: THREE.Matrix4) {
    let g = geom.index ? geom.toNonIndexed() : geom.clone();
    if (m) g.applyMatrix4(m);
    // Keep only the attributes every primitive shares so merging never fails.
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    }
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g.attributes.position.count) * 2), 2));
    }
    g.clearGroups();
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key)!.push(g);
    geom.dispose();
    return this;
  }
  build(mats: Record<MatKey, THREE.Material>, target: THREE.Object3D) {
    for (const [key, list] of this.parts) {
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mats[key]);
      mesh.castShadow = key !== 'glass';
      mesh.receiveShadow = true;
      mesh.name = key;
      target.add(mesh);
    }
  }
}

// ── Matrix helpers ───────────────────────────────────────────────────────────
const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz, 'XYZ');
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(sx, sy, sz));
}

/** Cylinder between two points. */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 12) {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1);
  const dir = b.clone().sub(a).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  g.applyMatrix4(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
  return g;
}

function tube(points: THREE.Vector3[], r: number, segs = 48, radial = 10) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  return new THREE.TubeGeometry(curve, segs, r, radial, false);
}

/** Extrude a side-profile shape (x = bike length, y = height) to a given width. */
function sideProfile(shape: THREE.Shape, width: number, bevel: number, curveSegs = 10) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, width - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 5,
    curveSegments: curveSegs,
  });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2);
  return g;
}

/** Tyre made by revolving a rounded cross-section around the axle (axle = X). */
function tyre(R: number, width: number, wall: number) {
  const pts: THREE.Vector2[] = [];
  const inner = R - wall;
  const hw = width / 2;
  const n = 14;
  // Profile: (radial distance, axial position)
  pts.push(new THREE.Vector2(inner, -hw * 0.82));
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI;
    const rr = inner + wall * 0.55 + Math.cos(a) * wall * 0.45;
    const ax = Math.sin(a) * hw;
    pts.push(new THREE.Vector2(rr, ax));
  }
  pts.push(new THREE.Vector2(inner, hw * 0.82));
  const g = new THREE.LatheGeometry(pts, 48);
  g.rotateZ(Math.PI / 2);
  return g;
}

function ring(R: number, r: number, width: number) {
  const pts = [
    new THREE.Vector2(r, -width / 2),
    new THREE.Vector2(R, -width / 2),
    new THREE.Vector2(R, width / 2),
    new THREE.Vector2(r, width / 2),
    new THREE.Vector2(r, -width / 2),
  ];
  const g = new THREE.LatheGeometry(pts, 48);
  g.rotateZ(Math.PI / 2);
  return g;
}

function disc(r: number, thick: number, seg = 32) {
  const g = new THREE.CylinderGeometry(r, r, thick, seg);
  g.rotateZ(Math.PI / 2);
  return g;
}

// ── Wheel ────────────────────────────────────────────────────────────────────
function buildWheel(asm: Assembly, R: number, tireW: number, style: string, isFront: boolean, lugKey: MatKey) {
  const wall = Math.min(0.11, R * 0.3);
  asm.add('rubber', tyre(R, tireW, wall));
  const rimR = R - wall + 0.005;
  asm.add('rim', ring(rimR + 0.012, rimR - 0.02, tireW * 0.78));
  // hub
  asm.add('rim', disc(0.055, tireW * 0.75));
  asm.add('chrome', disc(0.028, tireW * 0.95));
  const spokeLen = rimR - 0.06;
  if (style === 'spoke') {
    const n = 40;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const side = i % 2 === 0 ? 1 : -1;
      const hubP = new THREE.Vector3(side * tireW * 0.32, Math.sin(a + 0.25 * side) * 0.05, Math.cos(a + 0.25 * side) * 0.05);
      const rimP = new THREE.Vector3(side * tireW * 0.12, Math.sin(a) * (rimR - 0.02), Math.cos(a) * (rimR - 0.02));
      asm.add('chrome', rod(hubP, rimP, 0.0028, 5));
    }
  } else if (style === 'cast') {
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const g = new THREE.BoxGeometry(tireW * 0.32, spokeLen, 0.026);
      g.translate(0, 0.055 + spokeLen / 2, 0);
      g.applyMatrix4(M(0, 0, 0, a, 0, 0));
      asm.add('rim', g);
    }
  } else if (style === 'blade') {
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const shape = new THREE.Shape();
      shape.moveTo(-0.03, 0.05);
      shape.quadraticCurveTo(0.05, spokeLen * 0.5, 0.0, spokeLen + 0.06);
      shape.lineTo(0.07, spokeLen + 0.06);
      shape.quadraticCurveTo(0.1, spokeLen * 0.5, 0.03, 0.05);
      shape.lineTo(-0.03, 0.05);
      const g = new THREE.ExtrudeGeometry(shape, { depth: tireW * 0.28, bevelEnabled: false, curveSegments: 8 });
      g.translate(0, 0, -tireW * 0.14);
      g.rotateY(Math.PI / 2);
      g.applyMatrix4(M(0, 0, 0, a, 0, 0));
      asm.add('rim', g);
    }
  } else {
    // solid disc wheel
    const pts = [
      new THREE.Vector2(0.03, -tireW * 0.3),
      new THREE.Vector2(rimR * 0.6, -tireW * 0.22),
      new THREE.Vector2(rimR - 0.01, -tireW * 0.36),
      new THREE.Vector2(rimR - 0.01, tireW * 0.36),
      new THREE.Vector2(rimR * 0.6, tireW * 0.22),
      new THREE.Vector2(0.03, tireW * 0.3),
    ];
    const g = new THREE.LatheGeometry(pts, 48);
    g.rotateZ(Math.PI / 2);
    asm.add('rim', g);
    // machined accent holes ring
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const g2 = new THREE.CylinderGeometry(0.03, 0.03, tireW * 0.5, 16);
      g2.rotateZ(Math.PI / 2);
      g2.translate(0, Math.sin(a) * rimR * 0.62, Math.cos(a) * rimR * 0.62);
      asm.add('black', g2);
    }
  }
  // brake rotors
  const rotorR = Math.min(0.16, rimR - 0.06);
  if (isFront) {
    for (const s of [-1, 1]) {
      asm.add('steel', ring(rotorR, rotorR - 0.045, 0.006).translate(s * tireW * 0.42, 0, 0));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        asm.add(lugKey, rod(new THREE.Vector3(s * tireW * 0.42, Math.sin(a) * 0.05, Math.cos(a) * 0.05), new THREE.Vector3(s * tireW * 0.42, Math.sin(a) * (rotorR - 0.045), Math.cos(a) * (rotorR - 0.045)), 0.006, 6));
      }
    }
  } else {
    asm.add('steel', ring(rotorR, rotorR - 0.04, 0.006).translate(-tireW * 0.46, 0, 0));
    // belt pulley on the left
    asm.add('chrome', ring(rotorR + 0.02, 0.06, 0.03).translate(tireW * 0.5, 0, 0));
  }
}

// ── License plate texture ────────────────────────────────────────────────────
export function plateTexture(text: string) {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 128;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#f3efe2';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#1d1d1d';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.fillStyle = '#8c1218';
  ctx.font = 'bold 18px "Barlow Condensed", Arial';
  ctx.textAlign = 'center';
  ctx.fillText('KYOTO · 49', 128, 32);
  ctx.fillStyle = '#121212';
  ctx.font = '900 62px "Barlow Condensed", Arial Black, Arial';
  ctx.fillText(text.slice(0, 8).toUpperCase(), 128, 98);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ── The bike ─────────────────────────────────────────────────────────────────
export interface BikeRig {
  root: THREE.Group; // positioned/rotated by the controller (yaw only)
  body: THREE.Group; // lean + pitch
  steerPivot: THREE.Group; // rotate .rotation.y to steer
  frontWheel: THREE.Group;
  rearWheel: THREE.Group;
  frontSusp: THREE.Group; // slides along fork axis
  headlightMat: THREE.MeshStandardMaterial;
  drlMat: THREE.MeshStandardMaterial;
  brakeMat: THREE.MeshStandardMaterial;
  indLeftMat: THREE.MeshStandardMaterial;
  indRightMat: THREE.MeshStandardMaterial;
  headlightAnchor: THREE.Object3D;
  tailAnchor: THREE.Object3D;
  exhaustAnchor: THREE.Object3D;
  riderSeat: THREE.Object3D;
  spec: BikeSpec;
  custom: BikeCustom;
  frontR: number;
  rearR: number;
  dispose(): void;
}

export function buildBike(spec: BikeSpec, c: BikeCustom): BikeRig {
  const mats = makeMaterials(spec, c);
  const root = new THREE.Group();
  root.name = `bike-${spec.id}`;
  const body = new THREE.Group();
  root.add(body);

  const wb = spec.wheelbase;
  const rF = spec.frontR;
  const rR = spec.rearR;
  const rake = spec.rake;
  const zF = wb / 2;
  const zR = -wb / 2;
  const forkLen = spec.id === 'breakaway' ? 0.92 : 0.8;
  const forkDir = new THREE.Vector3(0, -Math.cos(rake), Math.sin(rake));
  const head = new THREE.Vector3(0, rF, zF).sub(forkDir.clone().multiplyScalar(forkLen));
  const isTourer = spec.bags !== 'none' && spec.rearFender === 'touring';
  const luggage = c.luggage && spec.bags !== 'none';
  const sport = spec.id === 'street-sport-s';

  // Lights (individual materials so the game can animate them)
  const headlightMat = new THREE.MeshStandardMaterial({ color: '#fffaf0', emissive: new THREE.Color('#fff4dc'), emissiveIntensity: 2.2, roughness: 0.1 });
  const drlMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: new THREE.Color('#e9f2ff'), emissiveIntensity: 2.5, roughness: 0.2 });
  const brakeMat = new THREE.MeshStandardMaterial({ color: '#5a0000', emissive: new THREE.Color('#ff1010'), emissiveIntensity: 0.6, roughness: 0.3 });
  const indLeftMat = new THREE.MeshStandardMaterial({ color: '#6b3b00', emissive: new THREE.Color('#ff9a1a'), emissiveIntensity: 0, roughness: 0.3 });
  const indRightMat = indLeftMat.clone();

  // ── Frame (body) ──
  const frame = new Assembly();
  const engineY = 0.4;
  const engineZ = 0.06 + (zF + zR) * 0.0;
  // frame tubes
  const neckTop = head.clone().add(new THREE.Vector3(0, 0.05, -0.02));
  const seatZ = sport ? -0.25 : -0.32;
  const backbone = [neckTop, new THREE.Vector3(0, 0.86, 0.1), new THREE.Vector3(0, 0.7, seatZ), new THREE.Vector3(0, 0.56, zR + 0.32)];
  for (const s of [-1, 1]) {
    frame.add('black', tube(backbone.map((p) => p.clone().setX(s * 0.05)), 0.019));
    frame.add('black', tube([head.clone().setX(s * 0.03).add(new THREE.Vector3(0, -0.06, -0.02)), new THREE.Vector3(s * 0.06, 0.5, 0.36), new THREE.Vector3(s * 0.08, 0.17, 0.2), new THREE.Vector3(s * 0.09, 0.17, -0.2), new THREE.Vector3(s * 0.09, 0.42, -0.28)], 0.02));
    // swingarm
    frame.add('black', tube([new THREE.Vector3(s * 0.1, 0.36, -0.22), new THREE.Vector3(s * 0.12, rR + 0.01, zR + 0.1), new THREE.Vector3(s * (spec.rearTireW * 0.5 + 0.03), rR, zR)], 0.024, 16, 8));
  }
  // steering head
  frame.add('black', rod(head.clone().add(forkDir.clone().multiplyScalar(0.04)), head.clone().add(forkDir.clone().multiplyScalar(-0.12)), 0.034));
  // rear shocks (touring style visible shocks)
  if (isTourer || sport) {
    for (const s of [-1, 1]) {
      frame.add('chrome', rod(new THREE.Vector3(s * 0.14, rR + 0.02, zR + 0.1), new THREE.Vector3(s * 0.13, 0.66, zR + 0.32), 0.022));
      frame.add('black', rod(new THREE.Vector3(s * 0.14, rR + 0.1, zR + 0.12), new THREE.Vector3(s * 0.135, 0.55, zR + 0.26), 0.03));
    }
  }

  // ── Engine: V-twin ──
  const eng = new Assembly();
  const finMat: MatKey = 'engine';
  for (const [tilt, zoff] of [
    [0.4, 0.13],
    [-0.4, -0.05],
  ] as const) {
    const base = new THREE.Vector3(0, engineY + 0.06, engineZ + zoff);
    const nFins = sport ? 6 : 9;
    for (let i = 0; i < nFins; i++) {
      const y = 0.03 + i * 0.03;
      const r = 0.088 - Math.abs(i - nFins / 2) * 0.002;
      const g = new THREE.CylinderGeometry(r, r, 0.012, 28);
      g.translate(0, y, 0);
      g.applyMatrix4(M(base.x, base.y, base.z, tilt));
      eng.add(finMat, g);
    }
    const core = new THREE.CylinderGeometry(0.068, 0.072, 0.03 + nFins * 0.03, 24);
    core.translate(0, (0.03 + nFins * 0.03) / 2, 0);
    core.applyMatrix4(M(base.x, base.y, base.z, tilt));
    eng.add('engineDark', core);
    // rocker box / head cover
    const rocker = new RoundedBoxGeometry(0.15, 0.06, 0.13, 3, 0.025);
    rocker.translate(0, 0.07 + nFins * 0.03, 0);
    rocker.applyMatrix4(M(base.x, base.y, base.z, tilt));
    eng.add(spec.engineFinish === 'black' ? 'trim' : 'chrome', rocker);
    // pushrod tubes
    for (const dx of [-0.02, 0.02]) {
      const a = new THREE.Vector3(0.05 + dx, 0.0, 0.02);
      const b = new THREE.Vector3(0.05 + dx, 0.05 + nFins * 0.03, 0.02);
      const pr = rod(a, b, 0.008, 8);
      pr.applyMatrix4(M(base.x, base.y, base.z, tilt));
      eng.add('chrome', pr);
    }
  }
  // crankcase + gearbox
  eng.add('engine', new THREE.SphereGeometry(1, 28, 18).applyMatrix4(M(0, engineY - 0.02, engineZ + 0.04, 0, 0, 0, 0.12, 0.13, 0.19)));
  eng.add('engineDark', new RoundedBoxGeometry(0.18, 0.18, 0.26, 3, 0.04).applyMatrix4(M(0, engineY - 0.03, engineZ - 0.26)));
  // primary cover (left side, +X)
  eng.add('trim', disc(0.15, 0.05).applyMatrix4(M(0.135, 0.33, -0.12, 0, 0, 0, 1, 1, 1.55)));
  eng.add('chrome', disc(0.07, 0.06).applyMatrix4(M(0.12, 0.37, 0.04)));
  // air cleaner (right side, -X)
  eng.add(c.trim === 'chrome' ? 'chrome' : 'trim', disc(0.115, 0.06).applyMatrix4(M(-0.13, engineY + 0.2, engineZ + 0.06)));
  eng.add('black', disc(0.09, 0.065).applyMatrix4(M(-0.132, engineY + 0.2, engineZ + 0.06)));
  // oil tank / battery box under the seat
  eng.add(spec.engineFinish === 'chrome' ? 'chrome' : 'black', new RoundedBoxGeometry(0.22, 0.2, 0.24, 3, 0.05).applyMatrix4(M(0, 0.48, seatZ - 0.05)));

  // ── Tank ──
  const body1 = new Assembly();
  const tankZ = sport ? 0.24 : 0.2;
  if (spec.tank === 'fat') {
    body1.add('paint', new THREE.SphereGeometry(1, 40, 24).applyMatrix4(M(0, 0.86, tankZ, -0.06, 0, 0, 0.205, 0.14, 0.36)));
    body1.add('chrome', new THREE.CylinderGeometry(0.06, 0.07, 0.42, 24).applyMatrix4(M(0, 0.985, tankZ - 0.02, Math.PI / 2 - 0.06, 0, 0, 1, 1, 0.25)));
    body1.add('black', new THREE.CylinderGeometry(0.05, 0.05, 0.02, 24).applyMatrix4(M(0, 1.0, tankZ + 0.02, 0, 0, 0)));
  } else if (spec.tank === 'teardrop') {
    body1.add('paint', new THREE.SphereGeometry(1, 40, 24).applyMatrix4(M(0, 0.88, tankZ, -0.12, 0, 0, 0.17, 0.13, 0.34)));
    body1.add('chrome', new THREE.CylinderGeometry(0.035, 0.035, 0.02, 20).applyMatrix4(M(0.05, 1.005, tankZ + 0.06, 0, 0, 0)));
  } else {
    body1.add('paint', new THREE.SphereGeometry(1, 40, 24).applyMatrix4(M(0, 0.86, tankZ - 0.02, -0.18, 0, 0, 0.15, 0.12, 0.26)));
  }

  // ── Seat ──
  {
    const s = new THREE.Shape();
    if (spec.seat === 'touring') {
      s.moveTo(0.0, 0.0);
      s.lineTo(-0.02, 0.07);
      s.quadraticCurveTo(-0.12, 0.05, -0.3, 0.04);
      s.quadraticCurveTo(-0.38, 0.06, -0.42, 0.13);
      s.quadraticCurveTo(-0.5, 0.15, -0.68, 0.13);
      s.lineTo(-0.7, 0.06);
      s.lineTo(-0.66, 0.0);
      s.lineTo(0, 0);
      const g = sideProfile(s, 0.36, 0.045, 12);
      g.translate(0, 0.66, tankZ - 0.3);
      body1.add('leather', g);
    } else if (spec.seat === 'stepped') {
      s.moveTo(0.0, 0.0);
      s.lineTo(-0.02, 0.06);
      s.quadraticCurveTo(-0.15, 0.03, -0.3, 0.05);
      s.quadraticCurveTo(-0.36, 0.12, -0.5, 0.12);
      s.lineTo(-0.52, 0.04);
      s.lineTo(0, 0);
      const g = sideProfile(s, 0.32, 0.04, 12);
      g.translate(0, 0.62, tankZ - 0.3);
      body1.add('leather', g);
    } else {
      s.moveTo(0.0, 0.0);
      s.lineTo(-0.02, 0.05);
      s.quadraticCurveTo(-0.18, 0.02, -0.3, 0.07);
      s.lineTo(-0.34, 0.02);
      s.lineTo(0, 0);
      const g = sideProfile(s, 0.3, 0.035, 12);
      g.translate(0, sport ? 0.68 : 0.6, tankZ - 0.26);
      body1.add('leather', g);
    }
  }

  // ── Rear fender ──
  const fenderMat: MatKey = 'paint';
  if (spec.rearFender === 'touring') {
    const g = new THREE.CylinderGeometry(rR + 0.06, rR + 0.06, spec.rearTireW + 0.06, 40, 1, true, 0.35, 2.75);
    g.rotateZ(Math.PI / 2);
    body1.add(fenderMat, g.applyMatrix4(M(0, rR, zR)));
    // fender skirt that covers the top of the bags
    const g2 = new THREE.CylinderGeometry(rR + 0.075, rR + 0.075, spec.rearTireW + 0.02, 40, 1, true, 1.0, 1.7);
    g2.rotateZ(Math.PI / 2);
    body1.add('trim', g2.applyMatrix4(M(0, rR, zR, 0, 0, 0, 1.02, 1.0, 1.0)).scale(1, 1, 1));
  } else if (spec.rearFender === 'bobbed') {
    const g = new THREE.CylinderGeometry(rR + 0.05, rR + 0.05, spec.rearTireW + 0.05, 40, 1, true, 0.5, 1.6);
    g.rotateZ(Math.PI / 2);
    body1.add(fenderMat, g.applyMatrix4(M(0, rR, zR)));
  } else {
    // sport tail cowl + side plate hanger
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(-0.28, 0.05);
    s.lineTo(-0.3, 0.1);
    s.lineTo(0.02, 0.09);
    s.lineTo(0, 0);
    const g = sideProfile(s, 0.22, 0.03);
    g.translate(0, 0.66, -0.4);
    body1.add('black', g);
    body1.add('black', rod(new THREE.Vector3(0.16, rR, zR), new THREE.Vector3(0.16, rR + 0.32, zR - 0.08), 0.015));
  }

  // ── Saddlebags ──
  if (luggage) {
    for (const s of [-1, 1]) {
      if (spec.bags === 'hard') {
        const g = new RoundedBoxGeometry(0.2, 0.36, 0.62, 5, 0.07);
        body1.add('paint', g.applyMatrix4(M(s * 0.27, 0.5, zR + 0.12, 0.08, 0, 0)));
        body1.add('chrome', new RoundedBoxGeometry(0.02, 0.05, 0.12, 2, 0.008).applyMatrix4(M(s * 0.375, 0.63, zR + 0.16)));
        body1.add('trim', new THREE.BoxGeometry(0.205, 0.012, 0.6).applyMatrix4(M(s * 0.27, 0.63, zR + 0.13, 0.08, 0, 0)));
      } else {
        const g = new RoundedBoxGeometry(0.17, 0.32, 0.5, 4, 0.05);
        body1.add('leather', g.applyMatrix4(M(s * 0.27, 0.52, zR + 0.14, 0.06, 0, 0)));
        // studs
        for (let i = 0; i < 9; i++) {
          const st = new THREE.SphereGeometry(0.009, 8, 6);
          body1.add('chrome', st.applyMatrix4(M(s * 0.358, 0.62, zR - 0.08 + i * 0.055)));
        }
        body1.add('chrome', new THREE.CylinderGeometry(0.03, 0.03, 0.015, 16).applyMatrix4(M(s * 0.36, 0.5, zR + 0.14, 0, 0, Math.PI / 2)));
      }
    }
  }

  // ── Exhaust ──
  const ex = new Assembly();
  const pipeR = 0.03;
  const frontHead = new THREE.Vector3(-0.07, engineY + 0.18, engineZ + 0.26);
  const rearHead = new THREE.Vector3(-0.07, engineY + 0.2, engineZ - 0.12);
  if (spec.exhaust === 'dual') {
    ex.add('pipe', tube([frontHead, new THREE.Vector3(-0.15, 0.3, 0.32), new THREE.Vector3(-0.17, 0.17, 0.05), new THREE.Vector3(-0.17, 0.2, -0.4), new THREE.Vector3(-0.2, 0.3, zR + 0.25)], pipeR));
    ex.add('pipe', tube([rearHead, new THREE.Vector3(-0.16, 0.36, -0.15), new THREE.Vector3(-0.19, 0.3, -0.35), new THREE.Vector3(-0.2, 0.3, zR + 0.25)], pipeR));
    for (const s of [-1, 1]) {
      const m = new THREE.CylinderGeometry(0.058, 0.052, 0.55, 28);
      m.rotateX(Math.PI / 2);
      ex.add('pipe', m.applyMatrix4(M(s * 0.25, 0.3, zR - 0.02, 0.06, 0, 0)));
      ex.add('black', disc(0.045, 0.02).rotateY(Math.PI / 2).applyMatrix4(M(s * 0.25, 0.288, zR - 0.3)));
    }
    // crossover pipe to the left muffler
    ex.add('pipe', tube([new THREE.Vector3(-0.2, 0.3, zR + 0.25), new THREE.Vector3(0, 0.22, zR + 0.32), new THREE.Vector3(0.25, 0.3, zR + 0.25)], pipeR * 0.9, 20, 8));
  } else if (spec.exhaust === 'shotgun') {
    for (const [h, dy] of [
      [frontHead, 0.0],
      [rearHead, 0.08],
    ] as const) {
      ex.add('pipe', tube([h, new THREE.Vector3(-0.15, 0.32 + dy * 0.5, h.z + 0.04), new THREE.Vector3(-0.18, 0.2 + dy, -0.1), new THREE.Vector3(-0.2, 0.22 + dy, zR + 0.15)], pipeR));
      const m = new THREE.CylinderGeometry(0.045, 0.045, 0.62, 24);
      m.rotateX(Math.PI / 2);
      ex.add('pipe', m.applyMatrix4(M(-0.2, 0.22 + dy, zR - 0.08, 0.05, 0, 0)));
      ex.add('black', disc(0.035, 0.02).rotateY(Math.PI / 2).applyMatrix4(M(-0.2, 0.21 + dy, zR - 0.4)));
    }
  } else if (spec.exhaust === 'high') {
    ex.add('pipe', tube([frontHead, new THREE.Vector3(-0.15, 0.36, 0.25), new THREE.Vector3(-0.17, 0.3, 0.0), new THREE.Vector3(-0.19, 0.48, -0.3)], pipeR));
    ex.add('pipe', tube([rearHead, new THREE.Vector3(-0.16, 0.42, -0.2), new THREE.Vector3(-0.19, 0.48, -0.3)], pipeR));
    const m = new THREE.CylinderGeometry(0.06, 0.055, 0.5, 28);
    m.rotateX(Math.PI / 2 - 0.3);
    ex.add('pipe', m.applyMatrix4(M(-0.2, 0.58, -0.55)));
    // heat shield
    ex.add('black', new RoundedBoxGeometry(0.02, 0.1, 0.38, 2, 0.008).applyMatrix4(M(-0.27, 0.6, -0.55, -0.3, 0, 0)));
  } else {
    ex.add('pipe', tube([frontHead, new THREE.Vector3(-0.15, 0.32, 0.3), new THREE.Vector3(-0.18, 0.22, 0.0), new THREE.Vector3(-0.19, 0.26, -0.25)], pipeR));
    ex.add('pipe', tube([rearHead, new THREE.Vector3(-0.17, 0.32, -0.16), new THREE.Vector3(-0.19, 0.26, -0.25)], pipeR));
    const m = new THREE.CylinderGeometry(0.06, 0.05, 0.62, 28);
    m.rotateX(Math.PI / 2);
    ex.add('pipe', m.applyMatrix4(M(-0.2, 0.29, zR + 0.08, 0.09, 0, 0)));
    ex.add('black', disc(0.045, 0.02).rotateY(Math.PI / 2).applyMatrix4(M(-0.2, 0.27, zR - 0.23)));
  }

  // ── Floorboards / pegs ──
  if (spec.floorboards) {
    for (const s of [-1, 1]) {
      body1.add('rubber', new RoundedBoxGeometry(0.11, 0.025, 0.3, 2, 0.01).applyMatrix4(M(s * 0.3, 0.27, 0.34)));
      body1.add('chrome', new RoundedBoxGeometry(0.115, 0.012, 0.31, 2, 0.005).applyMatrix4(M(s * 0.3, 0.255, 0.34)));
      // passenger boards
      if (spec.seat === 'touring') body1.add('rubber', new RoundedBoxGeometry(0.08, 0.02, 0.18, 2, 0.008).applyMatrix4(M(s * 0.28, 0.33, -0.42)));
    }
  } else {
    for (const s of [-1, 1]) {
      body1.add('rubber', rod(new THREE.Vector3(s * 0.15, 0.3, 0.12), new THREE.Vector3(s * 0.27, 0.3, 0.12), 0.018, 10));
    }
  }

  // ── Rear lighting & plate ──
  const tailZ = spec.rearFender === 'touring' ? zR - 0.38 : spec.rearFender === 'bobbed' ? zR - 0.2 : zR - 0.12;
  const tailY = spec.rearFender === 'touring' ? rR + 0.12 : spec.rearFender === 'bobbed' ? rR + 0.27 : rR + 0.3;
  const brake = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.04, 0.03, 2, 0.01), brakeMat);
  brake.position.set(0, tailY + 0.06, tailZ);
  body.add(brake);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1), new THREE.MeshStandardMaterial({ map: plateTexture(c.plate || 'DAD-49'), roughness: 0.45, metalness: 0.2 }));
  plate.position.set(0, tailY - 0.03, tailZ - 0.01);
  plate.rotation.set(-0.15, Math.PI, 0);
  body.add(plate);
  for (const s of [-1, 1]) {
    const ind = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 8), s > 0 ? indLeftMat : indRightMat);
    ind.position.set(s * 0.16, tailY + 0.04, tailZ + 0.03);
    body.add(ind);
  }
  const tailAnchor = new THREE.Object3D();
  tailAnchor.position.set(0, tailY + 0.06, tailZ - 0.05);
  body.add(tailAnchor);
  const exhaustAnchor = new THREE.Object3D();
  exhaustAnchor.position.set(-0.22, 0.3, zR - 0.35);
  body.add(exhaustAnchor);
  const riderSeat = new THREE.Object3D();
  riderSeat.position.set(0, spec.seat === 'touring' ? 0.74 : 0.7, tankZ - 0.45);
  body.add(riderSeat);

  // ── Frame-mounted shark fairing ──
  if (spec.fairing === 'shark') {
    const shell = new THREE.SphereGeometry(0.5, 40, 20, Math.PI / 2 - 0.95, 1.9, 0.95, 1.05);
    body1.add('paint', shell.applyMatrix4(M(0, 1.03, head.z - 0.15, 0, 0, 0, 1.0, 0.8, 1.0)));
    const inner = new THREE.SphereGeometry(0.47, 40, 20, Math.PI / 2 - 0.95, 1.9, 0.98, 1.0);
    inner.scale(-1, 1, 1); // flip faces to render the inside
    body1.add('black', inner.applyMatrix4(M(0, 1.03, head.z - 0.15, 0, 0, 0, 1.0, 0.8, 1.0)));
    // short smoked screen
    const scr = new THREE.SphereGeometry(0.52, 30, 8, Math.PI / 2 - 0.55, 1.1, 0.62, 0.38);
    body1.add('glass', scr.applyMatrix4(M(0, 1.04, head.z - 0.17, 0, 0, 0, 1.0, 0.85, 1.0)));
    // twin headlights
    for (const s of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.065, 24), headlightMat);
      lamp.position.set(s * 0.12, 0.98, head.z + 0.33);
      lamp.rotation.set(-0.12, 0, 0);
      body.add(lamp);
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.008, 8, 24), mats.trim);
      ring2.position.copy(lamp.position);
      ring2.rotation.copy(lamp.rotation);
      body.add(ring2);
    }
    // lower fairing legs
    for (const s of [-1, 1]) {
      body1.add('paint', new RoundedBoxGeometry(0.16, 0.26, 0.2, 3, 0.06).applyMatrix4(M(s * 0.26, 0.42, 0.42, -0.2, 0, 0)));
    }
    // tour-ready infotainment slab
    body1.add('black', new RoundedBoxGeometry(0.26, 0.12, 0.03, 2, 0.01).applyMatrix4(M(0, 1.06, head.z - 0.06, -0.6, 0, 0)));
  }
  if (spec.fairing === 'batwing') {
    for (const s of [-1, 1]) {
      body1.add('paint', new RoundedBoxGeometry(0.15, 0.24, 0.18, 3, 0.06).applyMatrix4(M(s * 0.25, 0.42, 0.42, -0.2, 0, 0)));
    }
  }

  frame.build(mats, body);
  eng.build(mats, body);
  body1.build(mats, body);
  ex.build(mats, body);

  // ── Steering assembly ──
  const steerOuter = new THREE.Group();
  steerOuter.position.copy(head);
  steerOuter.rotation.x = -rake;
  body.add(steerOuter);
  const steerPivot = new THREE.Group();
  steerOuter.add(steerPivot);
  const st = new Assembly();
  // In steer-local space the fork runs straight down (-Y).
  const forkW = Math.max(0.1, spec.frontTireW * 0.5 + 0.06);
  for (const s of [-1, 1]) {
    st.add('chrome', rod(new THREE.Vector3(s * forkW, 0.08, 0), new THREE.Vector3(s * forkW, -forkLen * 0.55, 0), 0.022));
    st.add(spec.engineFinish === 'black' ? 'black' : 'steel', rod(new THREE.Vector3(s * forkW, -forkLen * 0.5, 0), new THREE.Vector3(s * forkW, -forkLen - 0.02, 0), 0.03));
    // caliper
    st.add('engineDark', new RoundedBoxGeometry(0.03, 0.1, 0.06, 2, 0.01).applyMatrix4(M(s * spec.frontTireW * 0.42, -forkLen + 0.09, -0.11)));
  }
  // triple clamps
  st.add(spec.engineFinish === 'black' ? 'black' : 'chrome', new RoundedBoxGeometry(forkW * 2 + 0.08, 0.04, 0.1, 2, 0.015).applyMatrix4(M(0, 0.06, 0)));
  st.add('black', new RoundedBoxGeometry(forkW * 2 + 0.08, 0.04, 0.09, 2, 0.015).applyMatrix4(M(0, -0.12, 0)));
  // fork covers for touring
  if (spec.frontFender === 'deep') {
    for (const s of [-1, 1]) st.add('trim', rod(new THREE.Vector3(s * forkW, 0.04, 0), new THREE.Vector3(s * forkW, -0.3, 0), 0.034));
  }
  // handlebars (in world-up space we counter-rotate the rake)
  const barGroup = new THREE.Group();
  barGroup.rotation.x = rake; // undo rake so bars are designed in upright space
  steerPivot.add(barGroup);
  const bars = new Assembly();
  const by = 0.1;
  let barPts: THREE.Vector3[];
  switch (spec.bars) {
    case 'ape':
      barPts = [new THREE.Vector3(-0.38, 0.42, -0.2), new THREE.Vector3(-0.3, 0.4, -0.15), new THREE.Vector3(-0.15, 0.1, -0.05), new THREE.Vector3(0, by, 0)];
      break;
    case 'mini-ape':
      barPts = [new THREE.Vector3(-0.38, 0.28, -0.24), new THREE.Vector3(-0.3, 0.27, -0.18), new THREE.Vector3(-0.14, 0.1, -0.05), new THREE.Vector3(0, by, 0)];
      break;
    case 'drag':
      barPts = [new THREE.Vector3(-0.38, by + 0.04, -0.06), new THREE.Vector3(-0.2, by + 0.03, -0.03), new THREE.Vector3(0, by, 0)];
      break;
    default:
      barPts = [new THREE.Vector3(-0.38, 0.22, -0.34), new THREE.Vector3(-0.32, 0.22, -0.3), new THREE.Vector3(-0.2, 0.17, -0.06), new THREE.Vector3(0, by, 0)];
  }
  const fullBar = [...barPts, ...barPts.slice(0, -1).reverse().map((p) => p.clone().setX(-p.x))];
  bars.add(c.trim === 'black' ? 'trim' : 'chrome', tube(fullBar, 0.0127, 64, 10));
  for (const s of [-1, 1]) {
    const end = barPts[0].clone().setX(s * Math.abs(barPts[0].x));
    const inner = barPts[1].clone().setX(s * Math.abs(barPts[1].x));
    const dir = end.clone().sub(inner).normalize();
    bars.add('rubber', rod(end.clone().sub(dir.clone().multiplyScalar(0.12)), end.clone().add(dir.clone().multiplyScalar(0.01)), 0.019, 12));
    // mirror
    const mBase = end.clone().sub(dir.clone().multiplyScalar(0.16));
    const mTop = mBase.clone().add(new THREE.Vector3(s * 0.08, 0.22, -0.05));
    bars.add('chrome', rod(mBase, mTop, 0.006, 6));
    const mir = new THREE.CylinderGeometry(0.055, 0.055, 0.02, 20);
    mir.rotateX(Math.PI / 2);
    mir.scale(1.3, 1, 1);
    bars.add(c.trim === 'black' ? 'trim' : 'chrome', mir.applyMatrix4(M(mTop.x, mTop.y + 0.03, mTop.z, 0, 0, 0)));
    // levers
    bars.add('steel', rod(end.clone().sub(dir.clone().multiplyScalar(0.12)).add(new THREE.Vector3(0, 0, 0.03)), end.clone().sub(dir.clone().multiplyScalar(0.02)).add(new THREE.Vector3(0, -0.01, 0.07)), 0.006, 6));
  }
  // riser
  bars.add(c.trim === 'black' ? 'trim' : 'chrome', rod(new THREE.Vector3(0, 0.0, 0), new THREE.Vector3(0, by, 0), 0.02, 10));
  bars.build(mats, barGroup);

  // headlight + fairings (fork mounted) in upright space too
  const nose = new THREE.Group();
  nose.rotation.x = rake;
  steerPivot.add(nose);
  const nz = new Assembly();
  const hlY = spec.fairing === 'batwing' ? -0.12 : -0.17;
  const hlZ = spec.fairing === 'batwing' ? 0.24 : 0.17;
  const headlightAnchor = new THREE.Object3D();
  headlightAnchor.position.set(0, hlY, hlZ + 0.1);
  nose.add(headlightAnchor);
  if (spec.fairing !== 'shark') {
    // bucket
    if (spec.fairing !== 'batwing') {
      const bucket = new THREE.SphereGeometry(0.105, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
      bucket.rotateX(-Math.PI / 2);
      nz.add(c.headlight === 'led' || c.trim === 'black' ? 'trim' : 'chrome', bucket.applyMatrix4(M(0, hlY, hlZ - 0.02, 0, 0, 0, 1, 1, 1.15)));
      // nacelle on touring/classic bikes
      if (spec.fairing === 'windshield' || spec.id === 'fat-disc') {
        nz.add('chrome', new THREE.SphereGeometry(1, 28, 16).applyMatrix4(M(0, hlY + 0.02, hlZ - 0.14, 0, 0, 0, 0.13, 0.12, 0.16)));
      }
    }
    const lens = new THREE.Mesh(new THREE.CircleGeometry(c.headlight === 'led' ? 0.085 : 0.09, 32), headlightMat);
    lens.position.set(0, hlY, hlZ + 0.002 + (spec.fairing === 'batwing' ? 0.02 : 0));
    nose.add(lens);
    if (c.headlight === 'led') {
      const drl = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.008, 8, 40), drlMat);
      drl.position.set(0, hlY, hlZ + 0.006 + (spec.fairing === 'batwing' ? 0.02 : 0));
      nose.add(drl);
    } else {
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.01, 8, 40), mats.chrome);
      bezel.position.copy(lens.position);
      nose.add(bezel);
    }
    if (spec.passingLamps || c.headlight === 'quad') {
      nz.add('chrome', rod(new THREE.Vector3(-0.2, hlY - 0.08, hlZ - 0.08), new THREE.Vector3(0.2, hlY - 0.08, hlZ - 0.08), 0.012, 8));
      for (const s of [-1, 1]) {
        const pb = new THREE.SphereGeometry(0.058, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
        pb.rotateX(-Math.PI / 2);
        nz.add('chrome', pb.applyMatrix4(M(s * 0.2, hlY - 0.08, hlZ - 0.06)));
        const pl = new THREE.Mesh(new THREE.CircleGeometry(0.05, 24), headlightMat);
        pl.position.set(s * 0.2, hlY - 0.08, hlZ - 0.058);
        nose.add(pl);
      }
    }
  }
  if (spec.fairing === 'batwing') {
    const shell = new THREE.SphereGeometry(0.46, 44, 18, Math.PI / 2 - 1.05, 2.1, 1.05, 0.95);
    nz.add('paint', shell.applyMatrix4(M(0, -0.08, -0.12, 0, 0, 0, 1.08, 0.75, 0.82)));
    const inner = new THREE.SphereGeometry(0.44, 44, 18, Math.PI / 2 - 1.05, 2.1, 1.08, 0.9);
    inner.scale(-1, 1, 1);
    nz.add('black', inner.applyMatrix4(M(0, -0.08, -0.12, 0, 0, 0, 1.08, 0.75, 0.82)));
    const scr = new THREE.SphereGeometry(0.48, 30, 8, Math.PI / 2 - 0.62, 1.24, 0.7, 0.36);
    nz.add('glass', scr.applyMatrix4(M(0, -0.04, -0.14, 0, 0, 0, 1.05, 0.9, 0.85)));
    // trim strip + dash
    nz.add('trim', new THREE.TorusGeometry(0.46, 0.008, 6, 40, 2.0).applyMatrix4(M(0, 0.05, -0.12, Math.PI / 2 - 0.1, 0, Math.PI / 2 - 1.0, 1.08, 0.82, 1)));
    nz.add('black', new RoundedBoxGeometry(0.34, 0.12, 0.06, 2, 0.02).applyMatrix4(M(0, 0.02, 0.0, -0.5, 0, 0)));
    for (const s of [-1, 1]) {
      const g = new THREE.CylinderGeometry(0.035, 0.035, 0.012, 20);
      g.rotateX(Math.PI / 2 - 0.5);
      nz.add('chrome', g.applyMatrix4(M(s * 0.07, 0.04, 0.03)));
    }
  } else if (spec.fairing === 'windshield') {
    const scr = new THREE.CylinderGeometry(0.36, 0.33, 0.5, 30, 1, true, -0.95, 1.9);
    nz.add('glass', scr.applyMatrix4(M(0, 0.18, -0.1, -0.22, 0, 0)));
    for (const s of [-1, 1]) nz.add('chrome', rod(new THREE.Vector3(s * 0.26, -0.08, 0.02), new THREE.Vector3(s * 0.3, 0.05, 0.0), 0.008, 6));
  } else if (spec.fairing === 'bikini') {
    const shell = new THREE.SphereGeometry(0.2, 32, 14, Math.PI / 2 - 0.9, 1.8, 0.7, 1.2);
    nz.add(c.trim === 'chrome' ? 'paint' : 'black', shell.applyMatrix4(M(0, hlY + 0.04, hlZ - 0.08, 0, 0, 0, 1.1, 1.0, 1.0)));
    const scr = new THREE.SphereGeometry(0.22, 24, 6, Math.PI / 2 - 0.55, 1.1, 0.45, 0.4);
    nz.add('glass', scr.applyMatrix4(M(0, hlY + 0.04, hlZ - 0.08)));
  }
  // front indicators
  for (const s of [-1, 1]) {
    nz.add('chrome', rod(new THREE.Vector3(s * 0.08, hlY - 0.02, hlZ - 0.12), new THREE.Vector3(s * 0.17, hlY - 0.02, hlZ - 0.1), 0.007, 6));
    const ind = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 8), s > 0 ? indLeftMat : indRightMat);
    ind.position.set(s * 0.18, hlY - 0.02, hlZ - 0.09);
    nose.add(ind);
  }
  nz.build(mats, nose);
  st.build(mats, steerPivot);

  // suspension slider holds the front wheel
  const frontSusp = new THREE.Group();
  frontSusp.position.set(0, -forkLen, 0);
  steerPivot.add(frontSusp);
  const frontWheel = new THREE.Group();
  frontWheel.rotation.x = rake; // keep wheel upright relative to the bike
  frontSusp.add(frontWheel);
  const fwSpin = new THREE.Group();
  frontWheel.add(fwSpin);
  const fwa = new Assembly();
  buildWheel(fwa, rF, spec.frontTireW, c.wheels, true, 'chrome');
  fwa.build(mats, fwSpin);
  // front fender rides with the fork (not spinning)
  const ff = new Assembly();
  if (spec.frontFender === 'deep') {
    const g = new THREE.CylinderGeometry(rF + 0.05, rF + 0.05, spec.frontTireW + 0.07, 40, 1, true, -0.55, 2.35);
    g.rotateZ(Math.PI / 2);
    ff.add('paint', g);
    ff.add('chrome', new THREE.TorusGeometry(rF + 0.053, 0.006, 6, 40, 2.3).applyMatrix4(M(0, 0, 0, 0, Math.PI / 2, 0.0)).rotateX(-0.55 + Math.PI));
  } else if (spec.frontFender === 'short') {
    const g = new THREE.CylinderGeometry(rF + 0.04, rF + 0.04, spec.frontTireW + 0.05, 40, 1, true, 0.2, 1.2);
    g.rotateZ(Math.PI / 2);
    ff.add('paint', g);
  }
  ff.build(mats, frontWheel);

  const rearWheel = new THREE.Group();
  rearWheel.position.set(0, rR, zR);
  body.add(rearWheel);
  const rwSpin = new THREE.Group();
  rearWheel.add(rwSpin);
  const rwa = new Assembly();
  buildWheel(rwa, rR, spec.rearTireW, c.wheels, false, 'chrome');
  rwa.build(mats, rwSpin);

  // gold accents for the special edition
  if (spec.id === 'the-49-special') {
    const g = new Assembly();
    g.add('gold', new THREE.TorusGeometry(0.11, 0.012, 8, 32).applyMatrix4(M(0.165, 0.33, -0.12, 0, Math.PI / 2, 0, 1, 1, 1.55)));
    g.build(mats, body);
  }

  body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });

  const rig: BikeRig = {
    root,
    body,
    steerPivot,
    frontWheel: fwSpin,
    rearWheel: rwSpin,
    frontSusp,
    headlightMat,
    drlMat,
    brakeMat,
    indLeftMat,
    indRightMat,
    headlightAnchor,
    tailAnchor,
    exhaustAnchor,
    riderSeat,
    spec,
    custom: c,
    frontR: rF,
    rearR: rR,
    dispose() {
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          const mm = m.material as THREE.Material | THREE.Material[];
          (Array.isArray(mm) ? mm : [mm]).forEach((x) => {
            const anyx = x as THREE.MeshStandardMaterial;
            anyx.map?.dispose();
            x.dispose();
          });
        }
      });
    },
  };
  // Keep the base fork extension so suspension can offset from it.
  frontSusp.userData.baseY = -forkLen;
  return rig;
}

export function getCustom(spec: BikeSpec, saved?: BikeCustom): BikeCustom {
  return { ...spec.defaults, ...(saved ?? {}) };
}
