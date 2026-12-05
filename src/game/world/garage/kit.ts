// Tiny modelling kit for the garage: a matrix stack on top of two Batchers
// (solid vertex-colour Lambert + unlit glow), so composite props can be
// written in their own local frame and still bake into one draw call.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Batcher, blob, mtx, type PaletteKey } from '../../style/lowpoly';

export type C = THREE.ColorRepresentation | PaletteKey;

/** Deterministic PRNG (local copy so the garage has no cross-file coupling). */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Glow vertices are pushed above 1.0 so the half-res bloom (threshold 0.95) catches them. */
export const GLOW_SHADE = 1.7;

/**
 * Batcher splits geometry into cells by floor(centre / chunk), so anything
 * straddling x=0 or z=0 lands in up to four meshes. The kit bakes everything
 * offset by +OFF (one cell) and `bake()` shifts the merged group back:
 * one draw call per batch.
 */
export const OFF = 1000;

export function newBatcher() {
  return new Batcher(1e5);
}

/** Build a batch (one mesh) and undo the kit's baking offset. */
export function bake(b: Batcher, opts: { castShadow?: boolean; receiveShadow?: boolean; material?: THREE.Material; name?: string } = {}) {
  const g = b.build(opts);
  g.position.set(-OFF, 0, -OFF);
  g.traverse((o) => delete o.userData.cull);
  return g;
}

export class Kit {
  private stack: THREE.Matrix4[] = [new THREE.Matrix4().makeTranslation(OFF, 0, OFF)];
  constructor(
    public solid: Batcher,
    public glowB: Batcher,
  ) {}

  get m() {
    return this.stack[this.stack.length - 1];
  }

  /** Run `fn` in a local frame translated to (x,y,z), rotated `ry` about Y and uniformly scaled `s`. */
  at(x: number, y: number, z: number, ry: number, fn: () => void, s = 1) {
    this.stack.push(this.m.clone().multiply(mtx(x, y, z, ry, s)));
    fn();
    this.stack.pop();
  }

  /** Run `fn` with a different pair of batchers (e.g. a decoration group). */
  into(solid: Batcher, glowB: Batcher, fn: () => void) {
    const ps = this.solid;
    const pg = this.glowB;
    this.solid = solid;
    this.glowB = glowB;
    fn();
    this.solid = ps;
    this.glowB = pg;
  }

  geom(g: THREE.BufferGeometry, c: C, m?: THREE.Matrix4, glow = false, shade = 1) {
    const mm = m ? this.m.clone().multiply(m) : this.m.clone();
    (glow ? this.glowB : this.solid).add(g, c, mm, glow ? shade * GLOW_SHADE : shade);
  }

  box(w: number, h: number, d: number, c: C, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) {
    this.geom(new THREE.BoxGeometry(w, h, d), c, mtx(x, y, z, ry, 1, 1, 1, rx, rz));
  }

  /** Chunky chamfered box (rounded box with 1 segment → a facet per corner). */
  rbox(w: number, h: number, d: number, r: number, c: C, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, seg = 1) {
    this.geom(new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)), c, mtx(x, y, z, ry, 1, 1, 1, rx, rz));
  }

  cyl(rt: number, rb: number, h: number, c: C, x: number, y: number, z: number, seg = 10, ry = 0, rx = 0, rz = 0) {
    this.geom(new THREE.CylinderGeometry(rt, rb, h, seg), c, mtx(x, y, z, ry, 1, 1, 1, rx, rz));
  }

  cone(r: number, h: number, c: C, x: number, y: number, z: number, seg = 8, ry = 0, rx = 0, rz = 0) {
    this.geom(new THREE.ConeGeometry(r, h, seg), c, mtx(x, y, z, ry, 1, 1, 1, rx, rz));
  }

  /** Low-poly ball (icosahedron), optionally squashed. */
  ball(r: number, c: C, x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, detail = 1, ry = 0) {
    this.geom(new THREE.IcosahedronGeometry(r, detail), c, mtx(x, y, z, ry, sx, sy, sz));
  }

  /** Jittered organic blob (foliage, rocks). */
  blob(r: number, c: C, x: number, y: number, z: number, seed = 1, sy = 1, detail = 0) {
    this.geom(blob(r, detail, seed, 0.14), c, mtx(x, y, z, 0, 1, sy, 1));
  }

  torus(r: number, tube: number, c: C, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, seg = 10) {
    this.geom(new THREE.TorusGeometry(r, tube, 4, seg), c, mtx(x, y, z, ry, 1, 1, 1, rx, rz));
  }

  // ── glow variants (unlit, bloom-friendly) ──
  gbox(w: number, h: number, d: number, c: C, x: number, y: number, z: number, ry = 0, shade = 1) {
    this.geom(new THREE.BoxGeometry(w, h, d), c, mtx(x, y, z, ry), true, shade);
  }
  gball(r: number, c: C, x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, detail = 0, shade = 1) {
    this.geom(new THREE.IcosahedronGeometry(r, detail), c, mtx(x, y, z, 0, sx, sy, sz), true, shade);
  }
  gcyl(rt: number, rb: number, h: number, c: C, x: number, y: number, z: number, seg = 10, shade = 1, rx = 0, ry = 0, rz = 0) {
    this.geom(new THREE.CylinderGeometry(rt, rb, h, seg), c, mtx(x, y, z, ry, 1, 1, 1, rx, rz), true, shade);
  }
  gplane(w: number, h: number, c: C, x: number, y: number, z: number, ry = 0, shade = 1) {
    this.geom(new THREE.PlaneGeometry(w, h), c, mtx(x, y, z, ry), true, shade);
  }

  /** Flat plane lying on the floor (decals, rugs). */
  floorQuad(w: number, d: number, c: C, x: number, y: number, z: number, ry = 0) {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    this.geom(g, c, mtx(x, y, z, ry));
  }

  /** Thin rod between two points (cords, wires, strings). */
  rod(a: THREE.Vector3, b: THREE.Vector3, r: number, c: C, glow = false) {
    const dir = b.clone().sub(a);
    const len = dir.length();
    if (len < 1e-4) return;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
    this.geom(new THREE.CylinderGeometry(r, r, len, 4, 1, true), c, m, glow);
  }
}
