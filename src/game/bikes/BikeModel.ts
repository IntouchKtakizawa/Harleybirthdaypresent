// Stylised low-poly motorcycle builder — the cozy, chunky "toy cruiser" look:
// fat tyres, a big finned V-twin, a round faceted tank, flat shading and
// clean saturated paint.
//
// Draw-call budget: every opaque part of a bike is baked into ONE mesh per
// moving group (body, steering, front wheel, rear wheel). All four share a
// single per-bike "atlas" MeshStandardMaterial: colour comes from vertex
// colours, roughness/metalness from a tiny N×1 data texture that each part's
// UVs point into (one texel per surface type — paint, chrome, rubber, ...).
// On top of that: the animated light materials (head, DRL, brake, left and
// right indicator), the number plate and at most one windscreen. A bike is
// 9–11 draw calls and roughly 5–8k triangles.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BikeSpec } from './catalog';
import type { BikeCustom } from '../save';
import { PALETTE } from '../style/lowpoly';
import { buildRider, disposeRider, fitRider, DEFAULT_RIDER_FIT, RIDER_COLORS, type RiderFit } from './rider';

export { buildRider, disposeRider, fitRider, DEFAULT_RIDER_FIT, RIDER_COLORS };
export type { RiderFit };

type V3 = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const PI = Math.PI;
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

// ── Surfaces (one texel each in the roughness/metalness strip) ──────────────
const SURFS = ['paint', 'chrome', 'trim', 'pipe', 'engine', 'engineDark', 'rim', 'rubber', 'leather', 'frame', 'matte', 'satin', 'gold', 'steel'] as const;
type Surf = (typeof SURFS)[number];
interface SurfDef {
  color: string;
  rough: number;
  metal: number;
}

const CHROME: SurfDef = { color: '#e9edf0', rough: 0.22, metal: 1 };

function surfaceDefs(spec: BikeSpec, c: BikeCustom): Record<Surf, SurfDef> {
  const fin: Record<BikeCustom['finish'], [number, number]> = {
    gloss: [0.16, 0.12],
    metallic: [0.3, 0.6],
    matte: [0.8, 0.04],
    pearl: [0.2, 0.32],
  };
  const [pr, pm] = fin[c.finish] ?? fin.gloss;
  const trim: SurfDef =
    c.trim === 'black' ? { color: '#222327', rough: 0.32, metal: 0.8 } : c.trim === 'bronze' ? { color: '#b27a44', rough: 0.28, metal: 1 } : CHROME;
  const pipe: SurfDef =
    c.exhaust === 'black' ? { color: '#202124', rough: 0.45, metal: 0.55 } : c.exhaust === 'titanium' ? { color: '#a6a1ae', rough: 0.3, metal: 1 } : CHROME;
  const engine: SurfDef =
    spec.engineFinish === 'chrome'
      ? { color: '#dfe3e7', rough: 0.22, metal: 1 }
      : spec.engineFinish === 'silver'
        ? { color: '#babec3', rough: 0.36, metal: 0.9 }
        : { color: '#2b2c30', rough: 0.42, metal: 0.6 };
  const engineDark: SurfDef = spec.engineFinish === 'black' ? { color: '#18191c', rough: 0.55, metal: 0.4 } : { color: '#5e626a', rough: 0.45, metal: 0.7 };
  const rim: SurfDef =
    c.trim === 'black' ? { color: '#25262a', rough: 0.34, metal: 0.8 } : c.trim === 'bronze' ? { color: '#ab7641', rough: 0.3, metal: 1 } : { color: '#e2e6e9', rough: 0.22, metal: 1 };
  return {
    paint: { color: c.color, rough: pr, metal: pm },
    chrome: CHROME,
    trim,
    pipe,
    engine,
    engineDark,
    rim,
    rubber: { color: '#26262a', rough: 0.92, metal: 0 },
    leather: { color: spec.bags === 'leather' ? '#6a4128' : '#2b231e', rough: 0.62, metal: 0 },
    frame: { color: '#1c1d20', rough: 0.4, metal: 0.35 },
    matte: { color: '#2e2f33', rough: 0.85, metal: 0 },
    satin: { color: '#ffffff', rough: 0.45, metal: 0.05 },
    gold: { color: '#e3b448', rough: 0.24, metal: 1 },
    steel: { color: '#a3a8ae', rough: 0.34, metal: 0.9 },
  };
}

function rmTexture(defs: Record<Surf, SurfDef>) {
  const n = SURFS.length;
  const data = new Uint8Array(n * 4);
  SURFS.forEach((s, i) => {
    data[i * 4] = 255;
    data[i * 4 + 1] = Math.round(defs[s].rough * 255); // G = roughness
    data[i * 4 + 2] = Math.round(defs[s].metal * 255); // B = metalness
    data[i * 4 + 3] = 255;
  });
  const t = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

// ── Assembly: bake parts (colour + surface) into one merged geometry ────────
type Tint = (centroid: V3, normal: V3, out: THREE.Color) => void;
interface AddOpts {
  color?: THREE.ColorRepresentation;
  tint?: Tint;
}

const PEARL_HI = new THREE.Color('#fff3e4');
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _n = new THREE.Vector3();
const _cen = new THREE.Vector3();

function hash3(v: V3) {
  const s = Math.sin(v.x * 127.1 + v.y * 311.7 + v.z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

class Assembly {
  private list: THREE.BufferGeometry[] = [];
  constructor(
    private defs: Record<Surf, SurfDef>,
    private finish: BikeCustom['finish'],
  ) {}

  add(surf: Surf, geom: THREE.BufferGeometry, m?: THREE.Matrix4 | null, o: AddOpts = {}) {
    const g = geom.index ? geom.toNonIndexed() : geom.clone();
    geom.dispose();
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.clearGroups();
    const pos = g.attributes.position as THREE.BufferAttribute;
    if (m) {
      g.applyMatrix4(m);
      if (m.determinant() < 0) {
        for (let i = 0; i + 2 < pos.count; i += 3) {
          _a.fromBufferAttribute(pos, i + 1);
          _b.fromBufferAttribute(pos, i + 2);
          pos.setXYZ(i + 1, _b.x, _b.y, _b.z);
          pos.setXYZ(i + 2, _a.x, _a.y, _a.z);
        }
      }
    }
    const n = pos.count;
    const u = (SURFS.indexOf(surf) + 0.5) / SURFS.length;
    const uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      uv[i * 2] = u;
      uv[i * 2 + 1] = 0.5;
    }
    const base = new THREE.Color(o.color ?? this.defs[surf].color);
    const col = new Float32Array(n * 3);
    const cc = new THREE.Color();
    for (let i = 0; i + 2 < n; i += 3) {
      _a.fromBufferAttribute(pos, i);
      _b.fromBufferAttribute(pos, i + 1);
      _c.fromBufferAttribute(pos, i + 2);
      _cen.copy(_a).add(_b).add(_c).multiplyScalar(1 / 3);
      _n.subVectors(_c, _a).cross(_b.sub(_a)).negate();
      if (_n.lengthSq() > 0) _n.normalize();
      cc.copy(base);
      if (surf === 'paint') this.finishFx(_cen, _n, cc);
      o.tint?.(_cen, _n, cc);
      for (let k = 0; k < 3; k++) {
        col[(i + k) * 3] = cc.r;
        col[(i + k) * 3 + 1] = cc.g;
        col[(i + k) * 3 + 2] = cc.b;
      }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    this.list.push(g);
    return this;
  }

  /** Paint finishes get a per-facet treatment so they read even without reflections. */
  private finishFx(cen: V3, n: V3, c: THREE.Color) {
    if (this.finish === 'pearl') {
      // colour flop: upward facets shift warm + lighter, side facets shift cool
      const up = Math.max(0, n.y);
      const side = 1 - Math.abs(n.y);
      c.offsetHSL(0.025 * up - 0.03 * side, 0.06 * side, 0.07 * up * up);
      c.lerp(PEARL_HI, 0.06 * up);
    } else if (this.finish === 'metallic') {
      c.multiplyScalar(0.88 + hash3(cen) * 0.24 + 0.05 * n.y); // metal flake
    } else if (this.finish === 'gloss') {
      c.multiplyScalar(1 + 0.05 * n.y);
    }
  }

  build(mat: THREE.Material, parent: THREE.Object3D, name: string, owned: THREE.BufferGeometry[], cast = true) {
    if (!this.list.length) return null;
    const merged = mergeGeometries(this.list, false);
    this.list.forEach((g) => g.dispose());
    this.list = [];
    if (!merged) return null;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = name;
    mesh.castShadow = cast;
    mesh.receiveShadow = cast;
    parent.add(mesh);
    owned.push(merged);
    return mesh;
  }
}

// ── Matrix + primitive helpers (all deliberately low-poly) ──────────────────
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz, 'XYZ');
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(sx, sy, sz));
}
const Mp = (p: V3, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => M(p.x, p.y, p.z, rx, ry, rz, sx, sy, sz);
/** Place a +Y-axis primitive at `p` pointing along `dir`. */
function alongY(p: V3, dir: V3, sx = 1, sy = 1, sz = 1) {
  return new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(Y_AXIS, dir.clone().normalize()), v3(sx, sy, sz));
}
/** Place a +Z-facing primitive at `p` facing `dir`. */
function alongZ(p: V3, dir: V3, sx = 1, sy = 1, sz = 1) {
  return new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(Z_AXIS, dir.clone().normalize()), v3(sx, sy, sz));
}

const cyl = (rt: number, rb: number, h: number, seg = 10, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
/** Disc / short cylinder whose axis is X (wheels, covers). */
const discX = (r: number, thick: number, seg = 12) => cyl(r, r, thick, seg).rotateZ(PI / 2);

/** Cylinder between two points. */
function rod(a: V3, b: V3, r: number, seg = 6, r2 = r, open = true) {
  const len = Math.max(1e-4, a.distanceTo(b));
  const g = cyl(r2, r, len, seg, open);
  return g.applyMatrix4(alongY(a.clone().add(b).multiplyScalar(0.5), b.clone().sub(a)));
}

function tube(pts: V3[], r: number, segs = 10, radial = 5, closed = false) {
  const curve = new THREE.CatmullRomCurve3(pts, closed, 'centripetal');
  return new THREE.TubeGeometry(curve, segs, r, radial, closed);
}

/** Lathe around the X axis. Profile = [radius, axial] pairs. */
function latheX(profile: [number, number][], seg = 16, phi0 = 0, phiLen = PI * 2) {
  const g = new THREE.LatheGeometry(
    profile.map(([r, x]) => new THREE.Vector2(r, x)),
    seg,
    phi0,
    phiLen,
  );
  return g.rotateZ(PI / 2);
}
/** Lathe around Y (lamp bezels etc.). */
const latheY = (profile: [number, number][], seg = 12) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const ringX = (rOut: number, rIn: number, w: number, seg = 16) =>
  latheX(
    [
      [rIn, -w / 2],
      [rOut, -w / 2],
      [rOut, w / 2],
      [rIn, w / 2],
      [rIn, -w / 2],
    ],
    seg,
  );

/** Box with chamfered edges (octagon profile + one bevel step) — ~60 tris. */
function chamferBox(w: number, h: number, d: number, c = Math.min(w, h, d) * 0.22) {
  c = Math.min(c, w * 0.45, h * 0.45, d * 0.45);
  if (c < 0.011 || Math.max(w, h, d) < 0.08) return new THREE.BoxGeometry(w, h, d); // chamfer would be invisible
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
  return g.translate(0, 0, -(d - 2 * c) / 2);
}

/** Faceted ellipsoid with its poles on Z (front/back); `warp` edits unit-space points. */
function ellipsoid(sx: number, sy: number, sz: number, ws = 12, hs = 8, warp?: (p: V3) => void) {
  const g = new THREE.SphereGeometry(1, ws, hs).rotateX(PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  const t = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    t.fromBufferAttribute(p, i);
    warp?.(t);
    p.setXYZ(i, t.x * sx, t.y * sy, t.z * sz);
  }
  return g;
}

/** Extrude a side profile (shape x = bike Z, shape y = height) to `width`, centred on X = 0. */
function sideExtrude(shape: THREE.Shape, width: number, bevel: number, bevelSegs = 1, curveSegs = 3) {
  const depth = Math.max(0.001, width - bevel * 2);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: bevelSegs,
    curveSegments: curveSegs,
  });
  g.translate(0, 0, -depth / 2);
  return g.rotateY(-PI / 2);
}

function polyShape(pts: [number, number][]) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  return s;
}

type Param = (u: number, v: number) => V3;
/**
 * Closed thin solid from two parametric surfaces (outer P, inner Q) over
 * u,v ∈ [0,1]: fairings and fenders. Returns the three skins separately so
 * the inside can be a different colour.
 */
function shell(P: Param, Q: Param, nu: number, nv: number) {
  const gp: V3[][] = [];
  const gq: V3[][] = [];
  for (let i = 0; i <= nu; i++) {
    gp.push([]);
    gq.push([]);
    for (let j = 0; j <= nv; j++) {
      gp[i].push(P(i / nu, j / nv));
      gq[i].push(Q(i / nu, j / nv));
    }
  }
  const i0 = nu >> 1;
  const j0 = nv >> 1;
  const nrm = gp[i0 + 1][j0].clone().sub(gp[i0][j0]).cross(gp[i0 + 1][j0 + 1].clone().sub(gp[i0][j0]));
  const flip = nrm.dot(gp[i0][j0].clone().sub(gq[i0][j0])) < 0;
  const outer: number[] = [];
  const inner: number[] = [];
  const edge: number[] = [];
  const push = (arr: number[], ...ps: V3[]) => ps.forEach((p) => arr.push(p.x, p.y, p.z));
  const quad = (arr: number[], A: V3, B: V3, C: V3, D: V3, f: boolean) => {
    if (!f) push(arr, A, B, C, A, C, D);
    else push(arr, A, C, B, A, D, C);
  };
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      quad(outer, gp[i][j], gp[i + 1][j], gp[i + 1][j + 1], gp[i][j + 1], flip);
      quad(inner, gq[i][j], gq[i + 1][j], gq[i + 1][j + 1], gq[i][j + 1], !flip);
    }
  // border strips face away from the surface (outward in the u/v domain)
  const border = (A: V3, B: V3, C: V3, D: V3, away: V3) => {
    const n = B.clone().sub(A).cross(C.clone().sub(A));
    quad(edge, A, B, C, D, n.dot(away) < 0);
  };
  for (let i = 0; i < nu; i++) {
    border(gp[i][0], gp[i + 1][0], gq[i + 1][0], gq[i][0], gp[i][0].clone().sub(gp[i][1]));
    border(gp[i][nv], gp[i + 1][nv], gq[i + 1][nv], gq[i][nv], gp[i][nv].clone().sub(gp[i][nv - 1]));
  }
  for (let j = 0; j < nv; j++) {
    border(gp[0][j], gp[0][j + 1], gq[0][j + 1], gq[0][j], gp[0][j].clone().sub(gp[1][j]));
    border(gp[nu][j], gp[nu][j + 1], gq[nu][j + 1], gq[nu][j], gp[nu][j].clone().sub(gp[nu - 1][j]));
  }
  const mk = (arr: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    return g;
  };
  return { outer: mk(outer), inner: mk(inner), edge: mk(edge) };
}

/** Single-skin grid surface (windscreens; the glass material is double sided). */
function sheet(P: Param, nu: number, nv: number) {
  const arr: number[] = [];
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const A = P(i / nu, j / nv);
      const B = P((i + 1) / nu, j / nv);
      const C = P((i + 1) / nu, (j + 1) / nv);
      const D = P(i / nu, (j + 1) / nv);
      for (const p of [A, B, C, A, C, D]) arr.push(p.x, p.y, p.z);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
  return g;
}

/**
 * Valanced fender around an axle (axle = X, origin at the axle). φ = 0 points
 * forward (+Z), φ = π/2 up. `skirt` drops the sides down over the tyre.
 */
function fender(R: number, hw: number, phi0: number, phi1: number, o: { crown?: number; skirt?: number; thick?: number; nu?: number } = {}) {
  const crown = o.crown ?? 0.035;
  const skirt = o.skirt ?? 0;
  const t = o.thick ?? 0.014;
  const outer: [number, number][] = [];
  const inner: [number, number][] = [];
  if (skirt > 0) {
    outer.push([-hw, R - skirt]);
    inner.push([-hw + t, R - skirt]);
  }
  const k = 3;
  for (let i = 0; i <= k; i++) {
    const s = -1 + (2 * i) / k;
    outer.push([s * hw, R + t + crown * (1 - s * s)]);
    inner.push([s * (hw - t), R + crown * (1 - s * s) * 0.6]);
  }
  if (skirt > 0) {
    outer.push([hw, R - skirt]);
    inner.push([hw - t, R - skirt]);
  }
  const nv = outer.length - 1;
  const pt = (tab: [number, number][], u: number, v: number) => {
    const phi = phi0 + (phi1 - phi0) * u;
    const [x, r] = tab[Math.round(v * nv)];
    return v3(x, Math.sin(phi) * r, Math.cos(phi) * r);
  };
  return shell(
    (u, v) => pt(outer, u, v),
    (u, v) => pt(inner, u, v),
    o.nu ?? 10,
    nv,
  );
}

const sgnPow = (x: number, e: number) => Math.sign(x) * Math.pow(Math.abs(x), e);

// ── Wheels ───────────────────────────────────────────────────────────────────
/** Builds a wheel around the origin (axle = X). Returns the tyre outer radius. */
function buildWheel(asm: Assembly, R: number, W: number, style: BikeCustom['wheels'], isFront: boolean, o: { whitewall: boolean; dualRotor: boolean }) {
  const h = Math.min(0.12, R * 0.33); // sidewall height
  // fat rounded tyre; outer radius is exactly R so it touches the ground
  asm.add(
    'rubber',
    latheX(
      [
        [R - h, -W * 0.42],
        [R - h * 0.42, -W * 0.5],
        [R, -W * 0.22],
        [R, W * 0.22],
        [R - h * 0.42, W * 0.5],
        [R - h, W * 0.42],
      ],
      16,
    ),
  );
  if (o.whitewall) {
    for (const s of [-1, 1]) asm.add('rubber', ringX(R - h * 0.3, R - h * 0.78, 0.006, 16), M(s * W * 0.506), { color: '#f2ece0' });
  }
  const rimR = R - h;
  asm.add('rim', ringX(rimR + 0.012, rimR - 0.035, W * 0.86, 16));
  // hub
  asm.add('rim', discX(0.062, W * 0.62, 10));
  asm.add('chrome', discX(0.034, W * 0.7, 6));
  const inner = 0.055;
  const outerR = rimR - 0.03;
  if (style === 'spoke') {
    // a few chunky laced spokes
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2;
      const side = i % 2 === 0 ? 1 : -1;
      const hub = v3(side * W * 0.28, Math.sin(a + 0.35 * side) * inner, Math.cos(a + 0.35 * side) * inner);
      const rim = v3(side * W * 0.08, Math.sin(a) * outerR, Math.cos(a) * outerR);
      asm.add('rim', rod(hub, rim, 0.0075, 4));
    }
  } else if (style === 'cast') {
    // six fat tapered spokes
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2;
      const g = cyl(0.02, 0.032, outerR - inner + 0.02, 4).rotateY(PI / 4).scale(Math.max(0.6, W * 6.5), 1, 0.8);
      g.translate(0, inner + (outerR - inner) / 2, 0);
      asm.add('rim', g, M(0, 0, 0, a));
    }
  } else if (style === 'blade') {
    // five swept blades
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * PI * 2;
      const s = new THREE.Shape();
      s.moveTo(-0.028, inner * 0.8);
      s.quadraticCurveTo(0.06, outerR * 0.55, 0.02, outerR + 0.01);
      s.lineTo(0.085, outerR + 0.01);
      s.quadraticCurveTo(0.11, outerR * 0.5, 0.028, inner * 0.8);
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: W * 0.26, bevelEnabled: false, curveSegments: 3 });
      g.translate(0, 0, -W * 0.13).rotateY(PI / 2);
      asm.add('rim', g, M(0, 0, 0, a));
    }
  } else {
    // solid dished disc wheel with machined accents
    asm.add(
      'rim',
      latheX(
        [
          [0.04, -W * 0.36],
          [rimR * 0.55, -W * 0.22],
          [rimR - 0.01, -W * 0.38],
          [rimR - 0.01, W * 0.38],
          [rimR * 0.55, W * 0.22],
          [0.04, W * 0.36],
        ],
        16,
      ),
    );
    for (const s of [-1, 1]) {
      asm.add('chrome', new THREE.RingGeometry(rimR * 0.7, rimR * 0.78, 16).rotateY((s * PI) / 2), M(s * W * 0.31));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * PI * 2;
        asm.add('frame', new THREE.CircleGeometry(0.03, 7).rotateY((s * PI) / 2), M(s * W * 0.262, Math.sin(a) * rimR * 0.45, Math.cos(a) * rimR * 0.45));
      }
    }
  }
  // brakes: rotors (and the belt pulley on the rear)
  const rotorR = Math.min(0.16, rimR - 0.05);
  const rotorX = W * 0.44;
  if (isFront) {
    for (const s of o.dualRotor ? [-1, 1] : [-1]) asm.add('steel', ringX(rotorR, rotorR - 0.045, 0.008, 12), M(s * rotorX));
  } else {
    asm.add('steel', ringX(rotorR, rotorR - 0.04, 0.008, 12), M(-rotorX));
    asm.add('trim', ringX(rotorR + 0.02, 0.05, 0.026, 12), M(rotorX + 0.01));
  }
  return { rotorR, rotorX };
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

// ── "49" badge: two seven-segment digits on a gold disc ─────────────────────
const SEG: Record<string, string> = { '4': 'fgbc', '9': 'abcdfg' };
function badge49(add: (surf: Surf, g: THREE.BufferGeometry, m?: THREE.Matrix4, o?: AddOpts) => void, center: V3, outDir: V3, size = 1) {
  const r = 0.055 * size;
  const o = outDir.clone().normalize();
  add('gold', cyl(r, r, 0.014 * size, 10), alongY(center, o));
  add('matte', new THREE.CircleGeometry(r * 0.8, 10).rotateX(-PI / 2), alongY(center.clone().addScaledVector(o, 0.0072 * size), o), { color: '#3b1f17' });
  const right = o.clone().negate().cross(Y_AXIS).normalize(); // the viewer's right, looking at the badge
  const out = o.clone().multiplyScalar(0.0095 * size);
  const basis = new THREE.Matrix4().makeBasis(o, Y_AXIS, o.clone().cross(Y_AXIS).normalize());
  const dw = 0.02 * size;
  const dh = 0.036 * size;
  const t = 0.0065 * size;
  const segPos: Record<string, [number, number, boolean]> = {
    a: [0, dh / 2, true],
    b: [dw / 2, dh / 4, false],
    c: [dw / 2, -dh / 4, false],
    d: [0, -dh / 2, true],
    e: [-dw / 2, -dh / 4, false],
    f: [-dw / 2, dh / 4, false],
    g: [0, 0, true],
  };
  ['4', '9'].forEach((digit, k) => {
    const du = (k === 0 ? -1 : 1) * dw * 0.85;
    for (const sg of SEG[digit]) {
      const [u, w, horiz] = segPos[sg];
      const p = center.clone().add(out).addScaledVector(right, du + u).add(v3(0, w, 0));
      add('satin', new THREE.PlaneGeometry(horiz ? dw + t * 0.4 : t, horiz ? t : dh / 2 + t * 0.4).rotateY(PI / 2), basis.clone().setPosition(p), { color: PALETTE.cream });
    }
  });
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
  const defs = surfaceDefs(spec, c);
  const rmTex = rmTexture(defs);
  const atlas = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 1, roughnessMap: rmTex, metalnessMap: rmTex });
  atlas.name = `bike-atlas-${spec.id}`;
  const smoked = spec.fairing === 'shark' || spec.fairing === 'bikini';
  const glassMat = new THREE.MeshStandardMaterial({
    color: smoked ? '#3d4955' : '#d4e7f2',
    transparent: true,
    opacity: smoked ? 0.6 : 0.3,
    roughness: 0.06,
    metalness: 0.2,
    side: THREE.DoubleSide,
    depthWrite: false,
    flatShading: true,
  });
  // Light materials (separate so the game can animate emissiveIntensity)
  const headlightMat = new THREE.MeshStandardMaterial({ color: '#fffaf0', emissive: new THREE.Color('#fff2d6'), emissiveIntensity: 2.2, roughness: 0.15, flatShading: true });
  const drlMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: new THREE.Color('#e9f2ff'), emissiveIntensity: 2.5, roughness: 0.2, flatShading: true });
  const brakeMat = new THREE.MeshStandardMaterial({ color: '#5a0606', emissive: new THREE.Color('#ff2a1a'), emissiveIntensity: 0.6, roughness: 0.3, flatShading: true });
  const indLeftMat = new THREE.MeshStandardMaterial({ color: '#7a4300', emissive: new THREE.Color('#ffa020'), emissiveIntensity: 0, roughness: 0.3, flatShading: true });
  const indRightMat = indLeftMat.clone();
  const plateTex = plateTexture(c.plate || 'DAD-49');
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.5, metalness: 0.1 });
  const ownedGeo: THREE.BufferGeometry[] = [];
  const ownedMat: THREE.Material[] = [atlas, glassMat, headlightMat, drlMat, brakeMat, indLeftMat, indRightMat, plateMat];
  const ownedTex: THREE.Texture[] = [rmTex, plateTex];

  const root = new THREE.Group();
  root.name = `bike-${spec.id}`;
  const body = new THREE.Group();
  body.name = 'body';
  root.add(body);

  const asm = () => new Assembly(defs, c.finish);
  const B = asm(); // body (frame-mounted)
  const S = asm(); // steering (steer-pivot local, raked frame)
  const FW = asm(); // front wheel (spins)
  const RW = asm(); // rear wheel (spins)
  const glassB = asm();
  const glassS = asm();
  const headB = asm();
  const headS = asm();
  const drlB = asm();
  const drlS = asm();
  const brakeA = asm();
  const indLA = asm();
  const indRA = asm();

  // ── layout ──
  const wb = spec.wheelbase;
  const rF = spec.frontR;
  const rR = spec.rearR;
  const rake = spec.rake;
  const zF = wb / 2;
  const zR = -wb / 2;
  const Wf = spec.frontTireW * 1.15; // tyres drawn a bit fatter than spec
  const Wr = spec.rearTireW * 1.15;
  const sport = spec.id === 'street-sport-s';
  const special = spec.id === 'the-49-special';
  const tour = spec.rearFender === 'touring';
  const luggage = c.luggage && spec.bags !== 'none';
  const forkLen = spec.id === 'breakaway' ? 0.95 : sport ? 0.74 : 0.8;
  const forkDir = v3(0, -Math.cos(rake), Math.sin(rake));
  const head = v3(0, rF, zF).addScaledVector(forkDir, -forkLen); // top of the steering head
  const E = v3(0, 0.37, sport ? 0.04 : 0.02); // crank centre
  const tankS = spec.tank === 'fat' ? v3(0.24, 0.165, 0.37) : spec.tank === 'teardrop' ? v3(0.19, 0.14, 0.34) : v3(0.165, 0.13, 0.27);
  const tankY = Math.min(head.y - 0.17, 0.9);
  const tankZ = head.z - 0.03 - tankS.z * 0.82;
  const tankRear = tankZ - tankS.z * 0.92;
  const seatFront = tankRear + 0.05;
  const seatBase = spec.seat === 'touring' ? 0.62 : spec.seat === 'stepped' ? 0.6 : sport ? 0.66 : 0.6;
  const forkW = Wf / 2 + 0.07;
  const bagX = Wr / 2 + 0.15;
  const fenderRR = rR + 0.04;
  const trimOrChrome: Surf = c.trim === 'chrome' ? 'chrome' : 'trim';
  const barSurf: Surf = c.trim === 'chrome' ? 'chrome' : 'frame';

  // steering frames: UPR = "upright" design space inside the raked steer pivot
  const UPR = new THREE.Matrix4().makeRotationX(rake);
  const WFM = new THREE.Matrix4().makeTranslation(0, -forkLen, 0).multiply(UPR);
  const mul = (A: THREE.Matrix4, m?: THREE.Matrix4 | null) => (m ? A.clone().multiply(m) : A);
  const su = (surf: Surf, g: THREE.BufferGeometry, m?: THREE.Matrix4 | null, o?: AddOpts) => S.add(surf, g, mul(UPR, m), o);
  const sw = (surf: Surf, g: THREE.BufferGeometry, m?: THREE.Matrix4 | null, o?: AddOpts) => S.add(surf, g, mul(WFM, m), o);
  const headAbs = (p: V3) => p.clone().add(head); // frame-mounted parts designed relative to the head
  const bAdd = (surf: Surf, g: THREE.BufferGeometry, m?: THREE.Matrix4, o?: AddOpts) => B.add(surf, g, m, o);

  // ── Frame ──
  const neckBot = head.clone().addScaledVector(forkDir, 0.17);
  B.add('frame', rod(head.clone().addScaledVector(forkDir, -0.04), neckBot, 0.042, 8, 0.042, false));
  const pivot = v3(0, 0.36, -0.3);
  B.add('frame', tube([head.clone().add(v3(0, 0.02, -0.03)), v3(0, tankY - 0.06, tankZ), v3(0, seatBase - 0.03, seatFront - 0.25), v3(0, seatBase - 0.08, zR + 0.28)], 0.026, 8, 5));
  for (const s of [-1, 1]) {
    B.add('frame', tube([neckBot.clone().add(v3(s * 0.03, 0, 0)), v3(s * 0.07, E.y + 0.12, E.z + 0.31), v3(s * 0.09, 0.17, E.z + 0.2), v3(s * 0.1, 0.15, E.z - 0.25), v3(s * 0.11, pivot.y, pivot.z)], 0.022, 10, 5));
    // swingarm
    B.add('frame', tube([v3(s * 0.11, pivot.y, pivot.z), v3(s * (Wr / 2 + 0.045), rR + 0.03, zR + 0.22), v3(s * (Wr / 2 + 0.045), rR, zR)], 0.027, 5, 5));
    B.add('chrome', discX(0.03, 0.02, 8), M(s * (Wr / 2 + 0.07), rR, zR));
    if (tour || sport) {
      // visible twin shocks
      const lo = v3(s * (Wr / 2 + 0.05), rR + 0.04, zR + 0.12);
      const hi = v3(s * (Wr / 2 + 0.03), seatBase - 0.04, zR + 0.34);
      B.add('chrome', rod(lo, hi, 0.016, 6));
      B.add(sport ? 'gold' : 'frame', rod(lo.clone().lerp(hi, 0.3), hi.clone().lerp(lo, 0.15), 0.03, 8, 0.03, false));
    }
  }

  // ── Engine: a big proud V-twin ──
  const fins = sport ? 4 : 5;
  const cylMs: THREE.Matrix4[] = [];
  for (const [tilt, dz] of [
    [0.42, 0.065],
    [-0.42, -0.065],
  ] as const) {
    const cm = M(E.x, E.y + 0.08, E.z + dz, tilt);
    cylMs.push(cm);
    B.add('engineDark', cyl(0.07, 0.076, 0.3, 8, true).translate(0, 0.15, 0), cm);
    for (let i = 0; i < fins; i++) B.add('engine', cyl(0.112, 0.112, 0.018, 8).translate(0, 0.045 + i * 0.04, 0), cm);
    const hy = 0.045 + fins * 0.04 + 0.02;
    B.add('engine', cyl(0.116, 0.118, 0.055, 8).translate(0, hy, 0), cm); // finned head
    B.add('trim', chamferBox(0.2, 0.065, 0.165, 0.025).translate(0, hy + 0.055, 0), cm); // rocker box
    // pushrod tubes on the right
    for (const dzz of [-0.02, 0.02]) {
      const a = v3(-0.08, 0.0, dzz).applyMatrix4(cm);
      const b = v3(-0.08, hy + 0.03, dzz).applyMatrix4(cm);
      B.add('chrome', rod(a, b, 0.011, 5));
    }
  }
  B.add('engine', ellipsoid(0.13, 0.14, 0.2, 10, 6), Mp(E)); // crankcase
  B.add('engineDark', chamferBox(0.17, 0.15, 0.25, 0.03), M(0, E.y - 0.02, E.z - 0.27)); // gearbox
  B.add('engineDark', chamferBox(0.2, 0.06, 0.34, 0.02), M(0, E.y - 0.13, E.z - 0.06)); // oil pan / skid
  // primary cover (left) + derby cover
  B.add(trimOrChrome, discX(0.13, 0.05, 12), M(0.125, E.y - 0.06, E.z - 0.15, 0, 0, 0, 1, 1, 1.6));
  B.add('chrome', discX(0.072, 0.03, 10), M(0.158, E.y - 0.05, E.z - 0.03));
  // timer cover + horn (right)
  B.add('chrome', discX(0.05, 0.03, 8), M(-0.13, E.y + 0.01, E.z + 0.06));
  B.add('chrome', cyl(0.05, 0.03, 0.06, 8).rotateX(PI / 2), M(-0.11, E.y + 0.15, E.z + 0.24, 0, -0.5));
  // round air cleaner (right) between the cylinders
  const acR = sport ? 0.1 : 0.128;
  B.add(trimOrChrome, discX(acR, 0.06, 12), M(-0.16, E.y + 0.28, E.z));
  B.add(sport || spec.engineFinish === 'black' ? 'frame' : 'chrome', discX(acR * 0.74, 0.066, 12), M(-0.162, E.y + 0.28, E.z));
  if (special) B.add('gold', ringX(acR * 0.9, acR * 0.78, 0.07, 12), M(-0.162, E.y + 0.28, E.z));
  // final belt (left) to the rear pulley
  for (const dy of [0.11, -0.11]) B.add('rubber', rod(v3(0.13, E.y - 0.03 + dy * 0.6, E.z - 0.27), v3(Wr * 0.44 + 0.02, rR + dy * 1.3, zR), 0.012, 4));
  // oil tank / battery box under the seat
  B.add(spec.engineFinish === 'chrome' ? 'chrome' : 'frame', chamferBox(0.22, 0.2, 0.22, 0.05), M(0, seatBase - 0.14, seatFront - 0.26));
  if (tour) for (const s of [-1, 1]) B.add('paint', chamferBox(0.04, 0.17, 0.24, 0.008), M(s * 0.125, seatBase - 0.13, seatFront - 0.26)); // side covers

  // ── Exhaust ──
  const pipeR = 0.034;
  const frontPort = v3(-0.06, 0.24, 0.09).applyMatrix4(cylMs[0]);
  const rearPort = v3(-0.06, 0.24, -0.09).applyMatrix4(cylMs[1]);
  const heat = (port: V3): Tint | undefined =>
    c.exhaust === 'titanium'
      ? (cen, _n, out) => {
          const t = THREE.MathUtils.clamp(1 - cen.distanceTo(port) / 0.45, 0, 1);
          out.lerp(new THREE.Color(t > 0.5 ? '#5b6cc0' : '#d0a65a'), t > 0.5 ? (t - 0.5) * 1.1 : t * 0.9);
        }
      : undefined;
  const header = (port: V3, pts: V3[]) => B.add('pipe', tube([port, ...pts], pipeR, 10, 5), null, { tint: heat(port) });
  const muffler = (from: V3, to: V3, r: number) => {
    const dir = to.clone().sub(from).normalize();
    B.add('pipe', rod(from, to, r * 0.9, 10, r, false));
    B.add('chrome', rod(from.clone().addScaledVector(dir, -0.01), from.clone().addScaledVector(dir, 0.04), r * 1.06, 10, r * 1.06, false));
    B.add('matte', rod(to.clone().addScaledVector(dir, -0.01), to.clone().addScaledVector(dir, 0.006), r * 0.62, 8, r * 0.62, false), null, { color: '#121214' });
    return to.clone().addScaledVector(dir, 0.03);
  };
  let exhaustTip: V3;
  if (spec.exhaust === 'dual') {
    const join = v3(-(Wr / 2 + 0.11), 0.26, zR + 0.32);
    header(frontPort, [v3(-0.16, 0.36, E.z + 0.32), v3(-0.19, 0.19, 0.15), v3(-0.2, 0.19, -0.25), join]);
    header(rearPort, [v3(-0.17, 0.4, -0.18), v3(-0.21, 0.29, -0.36), join]);
    B.add('pipe', tube([join, v3(0, 0.15, zR + 0.4), join.clone().setX(-join.x)], pipeR * 0.9, 7, 5)); // crossover
    exhaustTip = muffler(v3(-(Wr / 2 + 0.12), 0.255, zR + 0.3), v3(-(Wr / 2 + 0.13), 0.27, zR - 0.32), 0.066);
    muffler(v3(Wr / 2 + 0.12, 0.255, zR + 0.3), v3(Wr / 2 + 0.13, 0.27, zR - 0.32), 0.066);
  } else if (spec.exhaust === 'shotgun') {
    header(frontPort, [v3(-0.17, 0.3, 0.3), v3(-0.21, 0.2, 0.0), v3(-0.23, 0.2, -0.3)]);
    header(rearPort, [v3(-0.18, 0.37, -0.16), v3(-0.23, 0.32, -0.3)]);
    muffler(v3(-0.23, 0.2, -0.3), v3(-0.24, 0.24, zR - 0.18), 0.05);
    exhaustTip = muffler(v3(-0.23, 0.32, -0.3), v3(-0.24, 0.36, zR - 0.16), 0.05);
  } else if (spec.exhaust === 'high') {
    // high-mount: swept up beside the seat
    header(frontPort, [v3(-0.17, 0.3, 0.22), v3(-0.2, 0.22, 0.0), v3(-0.22, 0.4, -0.28)]);
    header(rearPort, [v3(-0.19, 0.42, -0.18), v3(-0.22, 0.42, -0.28)]);
    const a = v3(-0.23, 0.43, -0.3);
    const b = v3(-0.25, 0.66, zR + 0.02);
    exhaustTip = muffler(a, b, 0.064);
    B.add('frame', chamferBox(0.03, 0.1, a.distanceTo(b) * 0.8, 0.01), alongZ(a.clone().lerp(b, 0.5).add(v3(-0.055, 0.02, 0)), b.clone().sub(a)));
  } else {
    // 2-into-1
    header(frontPort, [v3(-0.17, 0.3, 0.3), v3(-0.2, 0.2, 0.0), v3(-0.21, 0.23, -0.3)]);
    header(rearPort, [v3(-0.19, 0.36, -0.19), v3(-0.21, 0.25, -0.32)]);
    exhaustTip = muffler(v3(-0.21, 0.24, -0.32), v3(-0.23, 0.33, zR - 0.08), 0.07);
  }

  // ── Tank ──
  const tankWarp = (p: V3) => {
    if (p.y < 0) p.y *= 0.55; // flat underside
    if (spec.tank === 'teardrop' && p.z < 0) {
      p.x *= 1 + p.z * 0.3;
      p.y *= 1 + p.z * 0.15;
    }
    if (spec.tank === 'small') p.x *= 1 - 0.12 * p.z; // peanut: wider at the back
    if (spec.tank === 'fat') p.x *= 1 + 0.06 * Math.max(0, p.y); // shoulders
  };
  const tankM = M(0, tankY, tankZ, -0.06);
  B.add('paint', ellipsoid(tankS.x, tankS.y, tankS.z, 12, 8, tankWarp), tankM);
  const tankTop = v3(0, tankS.y, 0).applyMatrix4(tankM);
  if (spec.tank === 'fat') {
    // chrome console with a gauge
    B.add('chrome', chamferBox(0.09, 0.03, tankS.z * 1.15, 0.012), M(0, tankTop.y - 0.004, tankZ - 0.03, -0.06));
    B.add('chrome', cyl(0.042, 0.042, 0.024, 8), M(0, tankTop.y + 0.012, tankZ + 0.05, -0.3));
    B.add('matte', cyl(0.034, 0.034, 0.026, 8), M(0, tankTop.y + 0.013, tankZ + 0.05, -0.3), { color: '#f1e9d6' });
    B.add('chrome', cyl(0.03, 0.03, 0.02, 8), M(0.095, tankTop.y - 0.01, tankZ + 0.12));
  } else {
    B.add('chrome', cyl(0.032, 0.034, 0.02, 8), M(0.05, tankTop.y - 0.005, tankZ + 0.06));
  }
  // tank emblems (plain chrome flash, or the gold "49" on the special)
  for (const s of [-1, 1]) {
    const side = v3(s * tankS.x * 0.97, tankY + 0.01, tankZ + 0.03);
    if (special) badge49(bAdd, side.add(v3(s * 0.01, 0, 0)), v3(s, 0, 0));
    else B.add('chrome', chamferBox(0.012, 0.045, 0.13, 0.008), Mp(side, 0, 0, s * -0.25));
  }
  if (special) {
    // gold pinstripe hugging each side of the tank
    for (const s of [-1, 1]) {
      const pts: V3[] = [];
      for (let i = 0; i < 10; i++) {
        const t = (i / 10) * PI * 2;
        const p = v3(s * 0.86, Math.sin(t) * 0.5, Math.cos(t) * 0.62);
        tankWarp(p);
        pts.push(v3(p.x * tankS.x * 1.02, p.y * tankS.y * 1.02, p.z * tankS.z * 1.02).applyMatrix4(tankM));
      }
      B.add('gold', tube(pts, 0.005, 10, 3, true));
    }
  }

  // ── Seat ──
  let seatTop = seatBase + 0.08;
  {
    let pts: [number, number][];
    let width: number;
    if (spec.seat === 'touring') {
      pts = [[0.02, 0.02], [0.02, 0.1], [-0.08, 0.1], [-0.27, 0.085], [-0.37, 0.12], [-0.44, 0.17], [-0.66, 0.16], [-0.72, 0.1], [-0.72, 0.03]];
      width = 0.34;
      seatTop = seatBase + 0.105;
    } else if (spec.seat === 'stepped') {
      pts = [[0.02, 0.02], [0.02, 0.09], [-0.25, 0.07], [-0.32, 0.14], [-0.48, 0.14], [-0.5, 0.04]];
      width = 0.32;
      seatTop = seatBase + 0.09;
    } else {
      pts = [[0.02, 0.02], [0.02, 0.08], [-0.2, 0.065], [-0.3, 0.1], [-0.33, 0.03]];
      width = 0.28;
      seatTop = seatBase + 0.085;
    }
    B.add('leather', sideExtrude(polyShape(pts), width, 0.025, 2), M(0, seatBase, seatFront));
    if (spec.bags === 'leather') {
      // studded leather: a row of chrome studs along each seat edge
      for (const s of [-1, 1]) for (let i = 0; i < 6; i++) B.add('chrome', new THREE.OctahedronGeometry(0.01, 0), M(s * (width / 2 + 0.018), seatBase + 0.05, seatFront - 0.06 - i * 0.11));
    }
  }
  const riderSeat = new THREE.Object3D();
  riderSeat.name = 'riderSeat';
  riderSeat.position.set(0, seatTop, seatFront - 0.2);
  body.add(riderSeat);

  // ── Footrests ──
  const boards = spec.floorboards;
  const footZ = boards ? E.z + 0.32 : E.z + 0.1;
  const footY = boards ? 0.27 : 0.31;
  const footX = boards ? 0.29 : 0.27;
  for (const s of [-1, 1]) {
    if (boards) {
      B.add('rubber', chamferBox(0.12, 0.03, 0.3, 0.008), M(s * footX, footY, footZ));
      B.add('chrome', chamferBox(0.13, 0.014, 0.31, 0.006), M(s * footX, footY - 0.02, footZ));
      B.add('frame', rod(v3(s * 0.1, 0.2, footZ - 0.06), v3(s * (footX - 0.04), footY - 0.02, footZ - 0.06), 0.014, 5));
      // heel-toe lever
      B.add('chrome', rod(v3(s * (footX - 0.05), footY + 0.05, footZ + 0.12), v3(s * 0.13, footY + 0.02, footZ - 0.02), 0.01, 5));
      if (spec.seat === 'touring') B.add('rubber', chamferBox(0.09, 0.025, 0.16, 0.01), M(s * 0.27, 0.36, zR + 0.56));
    } else {
      B.add('rubber', rod(v3(s * 0.13, footY, footZ), v3(s * (footX + 0.05), footY, footZ), 0.021, 8, 0.021, false));
      B.add('frame', rod(v3(s * 0.1, 0.24, footZ - 0.08), v3(s * 0.14, footY, footZ), 0.014, 5));
      B.add('chrome', rod(v3(s * (footX - 0.02), footY + 0.02, footZ + 0.13), v3(s * 0.15, footY + 0.01, footZ + 0.01), 0.009, 5));
    }
  }

  // ── Rear fender, lights, plate ──
  let tailPos: V3;
  let tailN: V3;
  let platePos: V3;
  let plateTilt: number;
  const rearInd: V3[] = [];
  const fenderOut = (phi: number, extra = 0) => v3(0, rR + Math.sin(phi) * (fenderRR + 0.05 + extra), zR + Math.cos(phi) * (fenderRR + 0.05 + extra));
  if (spec.rearFender === 'touring' || spec.rearFender === 'bobbed') {
    const touring = spec.rearFender === 'touring';
    const f = touring ? fender(fenderRR, Wr / 2 + 0.035, 0.5, PI + 0.32, { crown: 0.036, skirt: 0.1, nu: 9 }) : fender(fenderRR, Wr / 2 + 0.03, 0.85, 2.55, { crown: 0.03, nu: 7 });
    const fm = M(0, rR, zR);
    B.add('paint', f.outer, fm);
    B.add('paint', f.edge, fm);
    B.add('matte', f.inner, fm, { color: '#1d1d20' });
    const phiT = touring ? PI - 0.5 : 2.38;
    tailPos = fenderOut(phiT, -0.01);
    tailN = v3(0, Math.sin(phiT), Math.cos(phiT));
    const phiP = touring ? PI - 0.08 : 2.72;
    platePos = fenderOut(phiP, touring ? 0.015 : 0.03);
    plateTilt = PI - phiP;
    for (const s of [-1, 1]) rearInd.push(fenderOut(phiT - 0.06, -0.02).add(v3(s * (Wr / 2 + 0.1), 0, 0)));
    // lamp housing
    B.add(trimOrChrome, chamferBox(0.17, 0.065, 0.04, 0.012), Mp(tailPos.clone().addScaledVector(tailN, -0.012), -phiT));
    if (!touring) B.add('chrome', rod(fenderOut(2.55, -0.04), platePos.clone().add(v3(0, 0.05, 0.02)), 0.008, 4));
  } else {
    // sport tail: short hugger + tail cowl + side-mount plate
    const f = fender(fenderRR, Wr / 2 + 0.025, 0.9, 2.1, { crown: 0.025, nu: 6 });
    B.add('frame', f.outer, M(0, rR, zR));
    B.add('frame', f.edge, M(0, rR, zR));
    B.add('frame', f.inner, M(0, rR, zR));
    const tz = seatFront - 0.36;
    B.add('frame', sideExtrude(polyShape([[0.02, 0], [-0.22, 0.05], [-0.25, 0.1], [0.02, 0.09]]), 0.2, 0.02), M(0, seatBase - 0.02, tz + 0.04));
    tailPos = v3(0, seatBase + 0.05, tz - 0.245);
    tailN = v3(0, 0.1, -1).normalize();
    platePos = v3(Wr / 2 + 0.09, rR + 0.3, zR - 0.1);
    plateTilt = 0.15;
    B.add('frame', rod(v3(Wr / 2 + 0.06, rR, zR), platePos.clone().add(v3(0, -0.02, 0.02)), 0.014, 5));
    for (const s of [-1, 1]) rearInd.push(v3(s * 0.12, seatBase + 0.04, tz - 0.18));
  }
  brakeA.add('satin', chamferBox(0.14, 0.045, 0.03, 0.01), alongZ(tailPos, tailN));
  for (const [i, p] of rearInd.entries()) {
    const s = i === 0 ? -1 : 1;
    B.add('chrome', rod(p.clone().add(v3(-s * 0.08, 0, 0.02)), p, 0.007, 4));
    (s > 0 ? indLA : indRA).add('satin', new THREE.IcosahedronGeometry(0.026, 0), Mp(p, 0, 0, 0, 1, 1, 1.4));
  }
  const tailAnchor = new THREE.Object3D();
  tailAnchor.name = 'tailAnchor';
  tailAnchor.position.copy(tailPos).addScaledVector(tailN, 0.04);
  body.add(tailAnchor);
  // number plate (its own textured mesh) on a dark backing plate
  const plateRot = new THREE.Euler(plateTilt, PI, 0);
  const plateN = v3(0, 0, 1).applyEuler(plateRot);
  B.add('frame', chamferBox(0.225, 0.12, 0.012, 0.004), new THREE.Matrix4().compose(platePos.clone().addScaledVector(plateN, -0.007), new THREE.Quaternion().setFromEuler(plateRot), v3(1, 1, 1)));
  const plateGeo = new THREE.PlaneGeometry(0.21, 0.105);
  const plate = new THREE.Mesh(plateGeo, plateMat);
  plate.name = 'plate';
  plate.position.copy(platePos);
  plate.rotation.copy(plateRot);
  body.add(plate);
  ownedGeo.push(plateGeo);

  // ── Luggage ──
  if (luggage) {
    for (const s of [-1, 1]) {
      const z0 = zR + 0.43;
      const z1 = zR - 0.2;
      const shape = new THREE.Shape();
      shape.moveTo(z0 - 0.07, 0.36);
      shape.lineTo(z1 + 0.13, 0.36);
      shape.quadraticCurveTo(z1, 0.36, z1, 0.48);
      shape.lineTo(z1, 0.62);
      shape.lineTo(z0, 0.62);
      shape.lineTo(z0, 0.46);
      shape.closePath();
      if (spec.bags === 'hard') {
        B.add('paint', sideExtrude(shape, 0.19, 0.02, 1, 3), M(s * bagX));
        B.add(trimOrChrome, chamferBox(0.235, 0.014, z0 - z1 + 0.04, 0.005), M(s * bagX, 0.575, (z0 + z1) / 2));
        B.add('chrome', chamferBox(0.02, 0.05, 0.1, 0.006), M(s * (bagX + 0.12), 0.56, (z0 + z1) / 2 + 0.05));
        // bag guard
        B.add('chrome', tube([v3(s * (bagX - 0.06), 0.4, z0 + 0.02), v3(s * (bagX + 0.04), 0.34, z0 + 0.06), v3(s * (bagX + 0.06), 0.3, z0 - 0.15)], 0.012, 6, 4));
      } else {
        B.add('leather', sideExtrude(shape, 0.17, 0.035, 2, 3), M(s * bagX));
        for (const dz of [-0.12, 0.14]) {
          const zz = (z0 + z1) / 2 + dz;
          B.add('leather', chamferBox(0.02, 0.2, 0.045, 0.006), M(s * (bagX + 0.12), 0.52, zz), { color: '#3c2416' });
          B.add('chrome', chamferBox(0.012, 0.035, 0.045, 0.004), M(s * (bagX + 0.132), 0.47, zz));
        }
        for (let i = 0; i < 7; i++) B.add('chrome', new THREE.OctahedronGeometry(0.011, 0), M(s * (bagX + 0.12), 0.6, z1 + 0.06 + i * 0.085));
      }
    }
    if (special) {
      // tour pack on a chrome rack, wrapped in a birthday ribbon
      const tp = v3(0, seatBase + 0.29, zR - 0.14);
      B.add('paint', chamferBox(0.44, 0.27, 0.36, 0.06), Mp(tp));
      B.add(trimOrChrome, chamferBox(0.45, 0.016, 0.37, 0.006), Mp(tp.clone().add(v3(0, 0.04, 0))));
      B.add('leather', chamferBox(0.3, 0.15, 0.06, 0.02), Mp(tp.clone().add(v3(0, 0.03, 0.2)), -0.18)); // passenger backrest
      for (const s of [-1, 1]) B.add('chrome', tube([v3(s * 0.17, seatBase + 0.06, zR + 0.12), v3(s * 0.19, tp.y - 0.15, tp.z + 0.1), v3(s * 0.19, tp.y - 0.15, tp.z - 0.12)], 0.011, 5, 4)); // rack
      const rib = PALETTE.red;
      const ribO = { color: rib };
      B.add('satin', new THREE.BoxGeometry(0.06, 0.29, 0.375), Mp(tp), ribO);
      B.add('satin', new THREE.BoxGeometry(0.455, 0.29, 0.06), Mp(tp), ribO);
      const top = tp.clone().add(v3(0, 0.145, 0));
      for (const s of [-1, 1]) {
        B.add('satin', ellipsoid(0.075, 0.032, 0.045, 6, 4), Mp(top.clone().add(v3(s * 0.065, 0.035, 0)), 0, 0, s * 0.45), ribO); // bow loops
        B.add('satin', new THREE.BoxGeometry(0.04, 0.008, 0.13), Mp(top.clone().add(v3(s * 0.03, 0.006, -0.08)), 0, s * 0.35, 0), ribO); // tails
      }
      B.add('satin', new THREE.IcosahedronGeometry(0.032, 0), Mp(top.clone().add(v3(0, 0.03, 0))), ribO); // knot
      badge49(bAdd, tp.clone().add(v3(0, 0.0, -0.19)), v3(0, 0, -1), 1.3); // on the back of the tour pack
    }
  }

  // ── Frame-mounted front: shark fairing / lower legs / front indicators ──
  const pods = spec.fairing === 'batwing' || spec.fairing === 'shark';
  if (pods) {
    for (const s of [-1, 1]) {
      const p = v3(s * 0.27, 0.45, E.z + 0.38);
      B.add('paint', ellipsoid(0.085, 0.16, 0.12, 7, 5), Mp(p, -0.25));
      B.add('matte', chamferBox(0.1, 0.08, 0.02, 0.008), Mp(p.clone().add(v3(0, 0.02, 0.12)), -0.25));
    }
  }
  let headlightAnchorBody: V3 | null = null;
  if (spec.fairing === 'shark') {
    const yTop = (a: number) => 0.11 + 0.05 * (Math.abs(a) / 1.25) ** 2;
    const yBot = (a: number) => -0.26 + 0.12 * (Math.abs(a) / 1.25) ** 2;
    const sharkP = (rx: number, rz: number): Param => (u, v) => {
      const a = (u - 0.5) * 2.5;
      const f = 0.86 + 0.14 * Math.sin(PI * v);
      const y = yBot(a) + (yTop(a) - yBot(a)) * v;
      const nose = 0.05 * Math.cos(a) ** 8 * (1 - v) ** 2;
      return headAbs(v3(rx * sgnPow(Math.sin(a), 0.75) * f, y, -0.12 + rz * sgnPow(Math.cos(a), 0.75) * f - 0.1 * v + nose));
    };
    const outerP = sharkP(0.5, 0.34);
    const sh = shell(outerP, sharkP(0.475, 0.315), 12, 4);
    B.add('paint', sh.outer);
    B.add('paint', sh.edge);
    B.add('matte', sh.inner, null, { color: '#1b1b1e' });
    // twin "eye" headlights
    for (const s of [-1, 1]) {
      const u = 0.5 + s * 0.11;
      const p = outerP(u, 0.42);
      const n = p.clone().sub(headAbs(v3(0, p.y - head.y, -0.25))).setY(0.05).normalize();
      lampAt(bAdd, (g, m) => headB.add('satin', g, m), c.headlight === 'led' ? (g, m) => drlB.add('satin', g, m) : null, p.clone().addScaledVector(n, 0.01), n, 0.068, null, trimOrChrome);
    }
    headlightAnchorBody = outerP(0.5, 0.42).add(v3(0, 0, 0.08));
    // smoked screen
    glassB.add(
      'satin',
      sheet(
        (u, v) => {
          const a = (u - 0.5) * 1.5;
          return headAbs(v3(0.47 * Math.sin(a) * 0.86, yTop(a) - 0.01 + v * (0.14 - 0.04 * (a / 0.75) ** 2), -0.12 + 0.3 * Math.cos(a) * 0.86 - 0.1 - v * 0.1));
        },
        8,
        2,
      ),
    );
    // dash + fairing mirrors
    B.add('matte', chamferBox(0.34, 0.11, 0.05, 0.015), Mp(headAbs(v3(0, 0.06, -0.06)), -0.6));
    for (const s of [-1, 1]) {
      B.add('chrome', cyl(0.03, 0.03, 0.012, 8), Mp(headAbs(v3(s * 0.07, 0.085, -0.04)), PI / 2 - 0.6));
      const mb = outerP(0.5 + s * 0.4, 0.8);
      B.add(trimOrChrome, rod(mb, mb.clone().add(v3(s * 0.08, 0.04, -0.02)), 0.008, 4));
      B.add(trimOrChrome, ellipsoid(0.055, 0.035, 0.022, 8, 4), Mp(mb.clone().add(v3(s * 0.1, 0.05, -0.03))));
    }
    if (c.headlight === 'quad') {
      for (const s of [-1, 1]) lampAt(bAdd, (g, m) => headB.add('satin', g, m), null, v3(s * 0.27, 0.5, E.z + 0.505), v3(0, 0, 1), 0.035, trimOrChrome, trimOrChrome);
    }
  }
  // front indicators (frame-mounted so both sides stay one draw call each)
  for (const s of [-1, 1]) {
    let p: V3;
    if (pods) p = v3(s * 0.31, 0.59, E.z + 0.42);
    else p = v3(s * (tankS.x + 0.06), head.y - 0.14, head.z - 0.13);
    B.add('chrome', rod(p.clone().add(v3(-s * 0.07, 0, -0.02)), p, 0.007, 4));
    (s > 0 ? indLA : indRA).add('satin', new THREE.IcosahedronGeometry(0.026, 0), Mp(p, 0, 0, 0, 1, 1, 1.4));
  }

  // ── Steering assembly (steer-pivot local; the fork runs straight down -Y) ──
  const steerOuter = new THREE.Group();
  steerOuter.name = 'steerHead';
  steerOuter.position.copy(head);
  steerOuter.rotation.x = -rake;
  body.add(steerOuter);
  const steerPivot = new THREE.Group();
  steerPivot.name = 'steerPivot';
  steerOuter.add(steerPivot);
  const nose = new THREE.Group(); // upright frame, for anchors only
  nose.rotation.x = rake;
  steerPivot.add(nose);

  const blackFork = spec.engineFinish === 'black' && !tour;
  for (const s of [-1, 1]) {
    S.add(blackFork ? 'frame' : 'chrome', rod(v3(s * forkW, 0.08, 0), v3(s * forkW, -forkLen * 0.55, 0), 0.027, 8));
    S.add(blackFork ? 'frame' : 'steel', rod(v3(s * forkW, -forkLen * 0.52, 0), v3(s * forkW, -forkLen - 0.035, 0), 0.037, 8, 0.034, false));
    S.add('chrome', discX(0.022, 0.03, 6), M(s * (forkW + 0.03), -forkLen, 0));
    if (spec.frontFender === 'deep') {
      S.add('trim', rod(v3(s * forkW, 0.03, 0), v3(s * forkW, -0.3, 0), 0.044, 8, 0.044, false)); // fork tins
      if (special) S.add('gold', rod(v3(s * forkW, -0.24, 0), v3(s * forkW, -0.26, 0), 0.047, 8, 0.047, false));
    }
  }
  S.add(c.trim === 'black' || blackFork ? 'frame' : 'chrome', chamferBox(forkW * 2 + 0.1, 0.045, 0.12, 0.015), M(0, 0.04, -0.01));
  S.add('frame', chamferBox(forkW * 2 + 0.1, 0.05, 0.11, 0.015), M(0, -0.16, -0.01));
  S.add('chrome', cyl(0.025, 0.025, 0.03, 8), M(0, 0.075, -0.01));
  // front calipers
  const dualRotor = !(sport || spec.id === 'breakaway');
  const rotorR = Math.min(0.16, rF - Math.min(0.12, rF * 0.33) - 0.05);
  for (const s of dualRotor ? [-1, 1] : [-1]) sw('engineDark', chamferBox(0.04, 0.11, 0.065, 0.012), M(s * Wf * 0.44, rotorR * 0.72, -rotorR * 0.72, -PI / 4));
  // front fender (rides with the fork; clears the suspension travel)
  if (spec.frontFender !== 'none') {
    const deep = spec.frontFender === 'deep';
    const R = rF + 0.045;
    const f = deep ? fender(R, Wf / 2 + 0.028, -0.3, 2.35, { crown: 0.04, skirt: 0.085, nu: 9 }) : fender(R - 0.005, Wf / 2 + 0.022, 0.4, 2.05, { crown: 0.03, nu: 6 });
    sw('paint', f.outer);
    sw('paint', f.edge);
    sw('matte', f.inner, null, { color: '#1d1d20' });
    if (deep) {
      const rail: V3[] = [];
      for (let i = 0; i <= 6; i++) {
        const phi = 0.1 + (i / 6) * 2.1;
        rail.push(v3(0, Math.sin(phi) * (R + 0.014 + 0.04 + 0.004), Math.cos(phi) * (R + 0.014 + 0.04 + 0.004)));
      }
      sw(special ? 'gold' : 'chrome', tube(rail, 0.007, 8, 3));
    }
  }

  // handlebars (designed upright, relative to the top of the steering head)
  let half: V3[];
  switch (spec.bars) {
    case 'ape':
      half = [v3(0, 0.13, 0.04), v3(0.13, 0.14, 0.04), v3(0.2, 0.45, 0), v3(0.24, 0.5, -0.08), v3(0.4, 0.5, -0.12)];
      break;
    case 'mini-ape':
      half = [v3(0, 0.13, 0.04), v3(0.13, 0.14, 0.04), v3(0.19, 0.3, 0.0), v3(0.23, 0.37, -0.08), v3(0.4, 0.38, -0.13)];
      break;
    case 'drag':
      half = [v3(0, 0.16, 0.0), v3(0.18, 0.16, -0.03), v3(0.39, 0.17, -0.07)];
      break;
    default:
      half = [v3(0, 0.13, 0.03), v3(0.14, 0.14, 0.03), v3(0.25, 0.18, -0.08), v3(0.31, 0.2, -0.23), v3(0.43, 0.2, -0.28)];
  }
  const fullBar = [...half.slice().reverse().map((p) => p.clone().setX(-p.x)), ...half.slice(1)];
  su(barSurf, tube(fullBar, 0.016, 16, 5));
  for (const s of [-1, 1]) su(trimOrChrome, rod(v3(s * 0.05, -0.01, 0.0), v3(s * 0.05, half[0].y, half[0].z), 0.019, 6, 0.019, false)); // risers
  su(trimOrChrome, chamferBox(0.16, 0.03, 0.06, 0.01), M(half[0].x, half[0].y, half[0].z)); // bar clamp
  const grips: Record<number, V3> = {};
  for (const s of [-1, 1]) {
    const end = half[half.length - 1].clone().setX(s * half[half.length - 1].x);
    const inner = half[half.length - 2].clone().setX(s * half[half.length - 2].x);
    const dir = end.clone().sub(inner).normalize();
    grips[s] = headAbs(end.clone().addScaledVector(dir, -0.065));
    su('rubber', rod(end.clone().addScaledVector(dir, -0.13), end, 0.025, 8, 0.025, false));
    su(trimOrChrome, rod(end, end.clone().addScaledVector(dir, 0.022), 0.02, 8, 0.02, false));
    su('trim', chamferBox(0.055, 0.045, 0.055, 0.012), Mp(end.clone().addScaledVector(dir, -0.16)));
    su('steel', rod(end.clone().addScaledVector(dir, -0.15).add(v3(0, 0, 0.03)), end.clone().addScaledVector(dir, -0.03).add(v3(0, -0.01, 0.08)), 0.008, 4));
    if (spec.fairing !== 'shark') {
      // round mirrors on stalks: a bit of character
      const base = end.clone().addScaledVector(dir, -0.19);
      const top = base.clone().add(v3(s * 0.08, 0.15, -0.03));
      su('chrome', rod(base, top, 0.007, 4));
      su(trimOrChrome, cyl(0.055, 0.055, 0.022, 8).rotateX(PI / 2), M(top.x + s * 0.02, top.y + 0.035, top.z, 0, s * 0.2, 0, 1.3, 1, 1));
      su('chrome', new THREE.CircleGeometry(0.047, 8).rotateY(PI), M(top.x + s * 0.02, top.y + 0.035, top.z - 0.012, 0, s * 0.2, 0, 1.3, 1, 1));
    }
  }

  // headlight + fork-mounted fairings (upright design space)
  const lampFront = spec.fairing === 'batwing' ? v3(0, -0.12, 0.262) : v3(0, -0.17, 0.2);
  const hlR = c.headlight === 'led' ? 0.088 : 0.095;
  const suAdd = (surf: Surf, g: THREE.BufferGeometry, m?: THREE.Matrix4, o?: AddOpts) => su(surf, g, m, o);
  const lensS = (g: THREE.BufferGeometry, m: THREE.Matrix4) => headS.add('satin', g, mul(UPR, m));
  const drlSAdd = (g: THREE.BufferGeometry, m: THREE.Matrix4) => drlS.add('satin', g, mul(UPR, m));
  if (spec.fairing !== 'shark') {
    const bucket: Surf | null = spec.fairing === 'batwing' ? null : c.headlight === 'led' ? 'frame' : trimOrChrome;
    lampAt(suAdd, lensS, c.headlight === 'led' ? drlSAdd : null, lampFront, v3(0, 0, 1), hlR, bucket, c.headlight === 'led' ? 'trim' : trimOrChrome);
    if (spec.fairing === 'windshield' || spec.id === 'fat-disc') {
      su(trimOrChrome, ellipsoid(0.13, 0.12, 0.17, 10, 6), Mp(lampFront.clone().add(v3(0, 0.02, -0.17)))); // nacelle
    }
    if (spec.passingLamps || c.headlight === 'quad') {
      if (spec.fairing === 'batwing') {
        for (const s of [-1, 1]) lampAt(suAdd, lensS, null, v3(s * 0.3, -0.235, 0.215), v3(s * 0.25, 0, 1), 0.05, trimOrChrome, trimOrChrome);
      } else {
        const py = lampFront.y - 0.08;
        const pz = lampFront.z - 0.06;
        su(trimOrChrome, rod(v3(-0.22, py, pz - 0.05), v3(0.22, py, pz - 0.05), 0.013, 6));
        for (const s of [-1, 1]) lampAt(suAdd, lensS, null, v3(s * 0.21, py, pz), v3(0, 0, 1), 0.055, trimOrChrome, trimOrChrome);
      }
    }
  }
  if (spec.fairing === 'batwing') {
    const yTop = (a: number) => 0.13 + 0.09 * (Math.abs(a) / 1.15) ** 1.6;
    const yBot = (a: number) => -0.27 + 0.08 * (Math.abs(a) / 1.15) ** 2;
    const batP = (rx: number, rz: number): Param => (u, v) => {
      const a = (u - 0.5) * 2.3;
      const f = 0.82 + 0.18 * Math.sin(PI * v);
      return v3(rx * Math.sin(a) * f, yBot(a) + (yTop(a) - yBot(a)) * v, -0.06 + rz * Math.cos(a) * f - 0.12 * v);
    };
    const outerP = batP(0.52, 0.36);
    const bw = shell(outerP, batP(0.495, 0.335), 10, 4);
    su('paint', bw.outer);
    su('paint', bw.edge);
    su('matte', bw.inner, null, { color: '#1b1b1e' });
    // top trim, speakers, inner dash with two dials
    const trimPts: V3[] = [];
    for (let i = 0; i <= 8; i++) trimPts.push(outerP(i / 8, 1).add(v3(0, 0.006, 0)));
    su(special ? 'gold' : trimOrChrome, tube(trimPts, 0.008, 10, 3));
    for (const s of [-1, 1]) {
      const p = outerP(0.5 + s * 0.2, 0.6);
      const n = v3(Math.sin(s * 0.46), 0, Math.cos(s * 0.46));
      su(trimOrChrome, cyl(0.05, 0.05, 0.012, 8), alongY(p.clone().addScaledVector(n, 0.004), n));
      su('matte', cyl(0.04, 0.04, 0.014, 8), alongY(p.clone().addScaledVector(n, 0.006), n), { color: '#101012' });
    }
    su('matte', chamferBox(0.36, 0.11, 0.06, 0.02), M(0, 0.02, 0.1, -0.55));
    for (const s of [-1, 1]) {
      su('chrome', cyl(0.036, 0.036, 0.012, 8), M(s * 0.075, 0.05, 0.12, PI / 2 - 0.55));
      su('matte', cyl(0.03, 0.03, 0.014, 8), M(s * 0.075, 0.05, 0.121, PI / 2 - 0.55), { color: '#f1e9d6' });
    }
    glassS.add(
      'satin',
      sheet(
        (u, v) => {
          const a = (u - 0.5) * 1.5;
          const f = 0.82;
          return v3(0.505 * Math.sin(a) * f, yTop(a) - 0.015 + v * (0.17 - 0.05 * (a / 0.75) ** 2), -0.06 + 0.345 * Math.cos(a) * f - 0.12 - v * 0.11);
        },
        8,
        2,
      ),
      UPR,
    );
  } else if (spec.fairing === 'windshield') {
    glassS.add(
      'satin',
      sheet(
        (u, v) => {
          const a = (u - 0.5) * 1.7;
          return v3(0.36 * Math.sin(a), -0.06 + v * (0.5 - 0.06 * Math.abs(a)), -0.12 + 0.3 * Math.cos(a) - v * 0.14);
        },
        8,
        2,
      ),
      UPR,
    );
    const bottom: V3[] = [];
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6 - 0.5) * 1.7;
      bottom.push(v3(0.36 * Math.sin(a), -0.06, -0.12 + 0.3 * Math.cos(a)));
    }
    su('chrome', tube(bottom, 0.009, 8, 3));
    for (const s of [-1, 1]) su('chrome', rod(v3(s * 0.25, -0.09, 0.05), v3(s * 0.3, 0.06, -0.05), 0.009, 4));
  } else if (spec.fairing === 'bikini') {
    const bkP = (r: number): Param => (u, v) => {
      const a = (u - 0.5) * 2.1;
      return v3(r * 1.1 * Math.sin(a), lampFront.y - 0.11 + v * (0.31 - 0.07 * Math.abs(a)), lampFront.z - 0.19 + r * 0.85 * Math.cos(a) - 0.07 * v);
    };
    const bk = shell(bkP(0.215), bkP(0.2), 9, 3);
    su('paint', bk.outer);
    su('paint', bk.edge);
    su('matte', bk.inner, null, { color: '#1b1b1e' });
    glassS.add('satin', sheet((u, v) => bkP(0.215)(0.18 + u * 0.64, 1).add(v3(0, v * 0.1, -v * 0.05)), 5, 1), UPR);
    su('matte', cyl(0.045, 0.045, 0.02, 8), M(0, lampFront.y + 0.1, lampFront.z - 0.12, -0.7), { color: '#f1e9d6' });
  }
  if (spec.fairing === 'none' || (spec.fairing === 'windshield' && spec.tank !== 'fat')) {
    // round speedo on the risers
    su('trim', cyl(0.052, 0.045, 0.04, 8), M(0, half[0].y + 0.06, half[0].z - 0.02, -0.55));
    su('matte', cyl(0.043, 0.043, 0.042, 8), M(0, half[0].y + 0.062, half[0].z - 0.021, -0.55), { color: '#f1e9d6' });
  }
  const headlightAnchor = new THREE.Object3D();
  headlightAnchor.name = 'headlightAnchor';
  if (headlightAnchorBody) {
    headlightAnchor.position.copy(headlightAnchorBody);
    body.add(headlightAnchor);
  } else {
    headlightAnchor.position.copy(lampFront).add(v3(0, 0, 0.1));
    nose.add(headlightAnchor);
  }

  // ── Wheels ──
  const frontSusp = new THREE.Group();
  frontSusp.name = 'frontSusp';
  frontSusp.position.set(0, -forkLen, 0);
  frontSusp.userData.baseY = -forkLen;
  steerPivot.add(frontSusp);
  const frontWheel = new THREE.Group();
  frontWheel.rotation.x = rake; // keep the wheel upright relative to the bike
  frontSusp.add(frontWheel);
  const fwSpin = new THREE.Group();
  fwSpin.name = 'frontWheel';
  frontWheel.add(fwSpin);
  buildWheel(FW, rF, Wf, c.wheels, true, { whitewall: spec.id === 'heritage-kyoto', dualRotor });

  const rearWheel = new THREE.Group();
  rearWheel.position.set(0, rR, zR);
  body.add(rearWheel);
  const rwSpin = new THREE.Group();
  rwSpin.name = 'rearWheel';
  rearWheel.add(rwSpin);
  buildWheel(RW, rR, Wr, c.wheels, false, { whitewall: spec.id === 'heritage-kyoto', dualRotor: false });

  // ── Build meshes ──
  B.build(atlas, body, 'body', ownedGeo);
  glassB.build(glassMat, body, 'glass', ownedGeo, false);
  headB.build(headlightMat, body, 'headlight', ownedGeo, false);
  drlB.build(drlMat, body, 'drl', ownedGeo, false);
  brakeA.build(brakeMat, body, 'brake', ownedGeo, false);
  indLA.build(indLeftMat, body, 'indicatorL', ownedGeo, false);
  indRA.build(indRightMat, body, 'indicatorR', ownedGeo, false);
  S.build(atlas, steerPivot, 'steer', ownedGeo);
  glassS.build(glassMat, steerPivot, 'glass', ownedGeo, false);
  headS.build(headlightMat, steerPivot, 'headlight', ownedGeo, false);
  drlS.build(drlMat, steerPivot, 'drl', ownedGeo, false);
  FW.build(atlas, fwSpin, 'frontWheel', ownedGeo);
  RW.build(atlas, rwSpin, 'rearWheel', ownedGeo);

  const exhaustAnchor = new THREE.Object3D();
  exhaustAnchor.name = 'exhaustAnchor';
  exhaustAnchor.position.copy(exhaustTip);
  body.add(exhaustAnchor);

  // ── Rider fit: grips / feet in seat-local space; re-fits any rider added ──
  const seatPos = riderSeat.position;
  const local = (p: V3) => p.clone().sub(seatPos).toArray() as [number, number, number];
  const riderFit: RiderFit = {
    gripL: local(grips[1]),
    gripR: local(grips[-1]),
    footL: local(v3(footX, footY + 0.02, footZ + (boards ? 0.04 : 0))),
    footR: local(v3(-footX, footY + 0.02, footZ + (boards ? 0.04 : 0))),
    floorboards: boards,
  };
  riderSeat.userData.riderFit = riderFit;
  riderSeat.addEventListener('childadded', (e) => {
    if (e.child.userData.isRider) fitRider(e.child, riderFit);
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
      // Only what this builder created; a rider parented to riderSeat is left alone.
      ownedGeo.forEach((g) => g.dispose());
      ownedMat.forEach((m) => m.dispose());
      ownedTex.forEach((t) => t.dispose());
    },
  };
  return rig;
}

/**
 * Lamp: bucket + bezel (atlas), domed lens (light material), optional DRL ring.
 * `pos` is the centre of the lens face, `dir` the beam direction.
 */
function lampAt(
  add: (surf: Surf, g: THREE.BufferGeometry, m?: THREE.Matrix4, o?: AddOpts) => void,
  lens: (g: THREE.BufferGeometry, m: THREE.Matrix4) => void,
  drl: ((g: THREE.BufferGeometry, m: THREE.Matrix4) => void) | null,
  pos: V3,
  dir: V3,
  r: number,
  bucket: Surf | null,
  ring: Surf,
) {
  const d = dir.clone().normalize();
  const T = (off: number) => alongY(pos.clone().addScaledVector(d, off), d);
  if (bucket) add(bucket, cyl(r * 1.12, r * 0.72, r * 1.1, 10), T(-r * 0.56));
  add(
    ring,
    latheY(
      [
        [r * 1.17, -0.014],
        [r * 1.17, 0.012],
        [r * 0.93, 0.012],
      ],
      10,
    ),
    T(0.004),
  );
  lens(new THREE.SphereGeometry(r * 1.4, 10, 2, 0, PI * 2, 0, 0.72), T(-r * 1.4 * Math.cos(0.72) + 0.002));
  if (drl) drl(new THREE.TorusGeometry(r * 0.8, r * 0.085, 3, 14), alongZ(pos.clone().addScaledVector(d, r * 0.2), d));
}

export function getCustom(spec: BikeSpec, saved?: BikeCustom): BikeCustom {
  return { ...spec.defaults, ...(saved ?? {}) };
}
