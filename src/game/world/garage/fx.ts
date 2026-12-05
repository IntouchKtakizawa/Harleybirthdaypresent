// Animated garage bits, each a single instanced draw call:
// confetti bursts, bobbing balloons, and present lids that pop open.
import * as THREE from 'three';
import { VC_MAT, mergePainted, mtx, painted } from '../../style/lowpoly';

const PARTY = ['#ff8fb1', '#7ec8ff', '#ffd866', '#8ee6c4', '#c7b3e6', '#ffb07a', '#ffffff'];
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

// ── Confetti ─────────────────────────────────────────────────────────────────
interface Bit {
  life: number;
  max: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Vector3;
  spin: THREE.Vector3;
}

export class Confetti {
  mesh: THREE.InstancedMesh;
  private bits: Bit[] = [];
  private cursor = 0;

  constructor(count = 96) {
    const g = new THREE.PlaneGeometry(0.09, 0.055);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), count);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      this.mesh.setMatrixAt(i, ZERO);
      this.mesh.setColorAt(i, c.set(PARTY[i % PARTY.length]));
      this.bits.push({ life: 0, max: 1, pos: new THREE.Vector3(), vel: new THREE.Vector3(), rot: new THREE.Vector3(), spin: new THREE.Vector3() });
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /** Burst `n` pieces from `at` (group-local coordinates). */
  burst(at: THREE.Vector3, n = 28, power = 1) {
    for (let k = 0; k < n; k++) {
      const b = this.bits[this.cursor];
      this.cursor = (this.cursor + 1) % this.bits.length;
      const a = Math.random() * Math.PI * 2;
      const sp = (0.6 + Math.random() * 1.4) * power;
      b.pos.copy(at);
      b.vel.set(Math.cos(a) * sp, (2.6 + Math.random() * 2.2) * power, Math.sin(a) * sp);
      b.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      b.spin.set((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16);
      b.max = b.life = 2.2 + Math.random() * 1.2;
    }
    this.mesh.visible = true;
  }

  update(dt: number, t: number) {
    if (!this.mesh.visible) return;
    let any = false;
    for (let i = 0; i < this.bits.length; i++) {
      const b = this.bits[i];
      if (b.life <= 0) continue;
      b.life -= dt;
      if (b.life <= 0) {
        this.mesh.setMatrixAt(i, ZERO);
        continue;
      }
      any = true;
      if (b.pos.y > 0.012) {
        b.vel.y -= 5.2 * dt;
        b.vel.multiplyScalar(Math.max(0, 1 - 1.8 * dt));
        b.vel.x += Math.sin(t * 7 + i) * 0.9 * dt;
        b.vel.z += Math.cos(t * 6 + i * 1.7) * 0.9 * dt;
        b.pos.addScaledVector(b.vel, dt);
        b.rot.addScaledVector(b.spin, dt);
        if (b.pos.y < 0.012) {
          b.pos.y = 0.012;
          b.rot.x = -Math.PI / 2;
          b.rot.z = 0;
        }
      }
      const sc = Math.min(1, (b.life / b.max) * 4);
      _e.set(b.rot.x, b.rot.y, b.rot.z);
      _q.setFromEuler(_e);
      _m.compose(b.pos, _q, _s.set(sc, sc, sc));
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!any) this.mesh.visible = false;
  }
}

// ── Balloons ─────────────────────────────────────────────────────────────────
export interface BalloonDef {
  anchor: THREE.Vector3;
  top: THREE.Vector3;
  color: THREE.ColorRepresentation;
}

interface BalloonState {
  anchor: THREE.Vector3;
  rest: THREE.Vector3; // anchor → balloon centre at rest
  phase: number;
  kick: number;
  kickT: number;
  center: THREE.Vector3;
}

const BALLOON_R = 0.3;

export class Balloons {
  group = new THREE.Group();
  bodies: THREE.InstancedMesh;
  strings: THREE.InstancedMesh;
  private b: BalloonState[] = [];

  constructor(defs: BalloonDef[]) {
    const body = painted(new THREE.IcosahedronGeometry(BALLOON_R, 1), '#ffffff', mtx(0, 0, 0, 0, 1, 1.18, 1));
    const knot = painted(new THREE.ConeGeometry(0.05, 0.08, 5), '#ffffff', mtx(0, -BALLOON_R * 1.18 - 0.02, 0));
    const shine = painted(new THREE.IcosahedronGeometry(0.06, 0), '#ffffff', mtx(-0.11, 0.14, 0.2, 0, 1, 1.4, 0.6));
    this.bodies = new THREE.InstancedMesh(mergePainted([body, knot, shine]), VC_MAT, defs.length);
    const sg = new THREE.CylinderGeometry(0.006, 0.006, 1, 3, 1, true);
    sg.translate(0, 0.5, 0);
    this.strings = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ color: '#f6f0e4' }), defs.length);
    const c = new THREE.Color();
    defs.forEach((d, i) => {
      this.bodies.setColorAt(i, c.set(d.color));
      this.b.push({ anchor: d.anchor.clone(), rest: d.top.clone().sub(d.anchor), phase: i * 1.37, kick: 0, kickT: 0, center: d.top.clone() });
    });
    for (const m of [this.bodies, this.strings]) {
      m.frustumCulled = false;
      m.receiveShadow = false;
    }
    this.bodies.castShadow = true;
    this.strings.castShadow = false;
    this.group.add(this.bodies, this.strings);
    this.update(0, 0);
  }

  poke(i: number) {
    const s = this.b[i];
    if (!s) return;
    s.kick = 1;
    s.kickT = 0;
  }

  /** Nearest balloon hit by a group-local ray, or -1. */
  hit(ray: THREE.Ray): { i: number; d: number } {
    let best = -1;
    let bd = Infinity;
    const sph = new THREE.Sphere();
    this.b.forEach((s, i) => {
      sph.set(s.center, BALLOON_R * 1.25);
      const p = ray.intersectSphere(sph, _v);
      if (p) {
        const d = p.distanceTo(ray.origin);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
    });
    return { i: best, d: bd };
  }

  update(dt: number, t: number) {
    this.b.forEach((s, i) => {
      s.kickT += dt;
      if (s.kick > 0) s.kick = Math.max(0, 1 - s.kickT / 2.4);
      const k = s.kick;
      const ax = 0.07 * Math.sin(t * 0.9 + s.phase) + k * 0.45 * Math.sin(s.kickT * 7);
      const az = 0.06 * Math.sin(t * 0.7 + s.phase * 1.7) + k * 0.35 * Math.cos(s.kickT * 6);
      _e.set(ax, 0, az);
      _q.setFromEuler(_e);
      const dir = _v.copy(s.rest).applyQuaternion(_q);
      const bob = 0.05 * Math.sin(t * 1.3 + s.phase) + k * 0.25 * Math.abs(Math.sin(s.kickT * 5));
      s.center.copy(s.anchor).add(dir);
      s.center.y += bob;
      // body: tilted along the swing, slow spin
      _e.set(ax * 0.8, t * 0.3 + s.phase + k * s.kickT * 6, az * 0.8);
      _q.setFromEuler(_e);
      _m.compose(s.center, _q, _s.set(1, 1, 1));
      this.bodies.setMatrixAt(i, _m);
      // string: anchor → knot
      const knot = _v.copy(s.center);
      knot.y -= BALLOON_R * 1.18 + 0.05;
      const sdir = knot.sub(s.anchor);
      const len = sdir.length();
      _q.setFromUnitVectors(UP, sdir.normalize());
      _m.compose(s.anchor, _q, _s.set(1, len, 1));
      this.strings.setMatrixAt(i, _m);
    });
    this.bodies.instanceMatrix.needsUpdate = true;
    this.strings.instanceMatrix.needsUpdate = true;
  }
}

// ── Present lids ─────────────────────────────────────────────────────────────
export interface PresentDef {
  x: number;
  z: number;
  s: number;
  h: number;
  ry: number;
  body: THREE.ColorRepresentation;
  lid: THREE.ColorRepresentation;
  ribbon: THREE.ColorRepresentation;
}

export class PresentLids {
  group = new THREE.Group();
  lids: THREE.InstancedMesh;
  bows: THREE.InstancedMesh;
  private t: number[];

  constructor(public defs: PresentDef[]) {
    const lid = painted(new THREE.BoxGeometry(1.08, 0.16, 1.08), '#ffffff', mtx(0, 0.08, 0));
    this.lids = new THREE.InstancedMesh(lid, VC_MAT, defs.length);
    const parts = [
      painted(new THREE.BoxGeometry(1.1, 0.17, 0.14), '#ffffff', mtx(0, 0.08, 0)),
      painted(new THREE.BoxGeometry(0.14, 0.17, 1.1), '#ffffff', mtx(0, 0.08, 0)),
      painted(new THREE.IcosahedronGeometry(0.16, 0), '#ffffff', mtx(-0.15, 0.24, 0, 0, 1.2, 0.7, 0.55, 0, 0.5)),
      painted(new THREE.IcosahedronGeometry(0.16, 0), '#ffffff', mtx(0.15, 0.24, 0, 0, 1.2, 0.7, 0.55, 0, -0.5)),
      painted(new THREE.IcosahedronGeometry(0.07, 0), '#ffffff', mtx(0, 0.2, 0)),
    ];
    this.bows = new THREE.InstancedMesh(mergePainted(parts), VC_MAT, defs.length);
    const c = new THREE.Color();
    defs.forEach((d, i) => {
      this.lids.setColorAt(i, c.set(d.lid));
      this.bows.setColorAt(i, c.set(d.ribbon));
    });
    this.t = defs.map(() => -1);
    for (const m of [this.lids, this.bows]) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
    }
    this.group.add(this.lids, this.bows);
    this.update(0);
  }

  /** Pick box (group-local) of present i: body + closed lid. */
  box(i: number) {
    const d = this.defs[i];
    const r = d.s * 0.6;
    return new THREE.Box3(new THREE.Vector3(d.x - r, 0, d.z - r), new THREE.Vector3(d.x + r, d.h + 0.36 * d.s, d.z + r));
  }

  /** Where the confetti should come from. */
  top(i: number) {
    const d = this.defs[i];
    return new THREE.Vector3(d.x, d.h + 0.2 * d.s, d.z);
  }

  pop(i: number) {
    this.t[i] = 0;
  }

  update(dt: number) {
    this.defs.forEach((d, i) => {
      let lift = 0;
      let tilt = 0;
      let spin = 0;
      if (this.t[i] >= 0) {
        const u = (this.t[i] += dt);
        if (u < 0.9) {
          const p = u / 0.9;
          lift = Math.sin(Math.PI * p) * 0.75 * d.s + 0.02;
          tilt = Math.sin(Math.PI * p) * 0.55;
          spin = (p * p * (3 - 2 * p)) * Math.PI * 2;
        } else if (u < 1.35) {
          lift = Math.sin((Math.PI * (u - 0.9)) / 0.45) * 0.1 * d.s;
        } else this.t[i] = -1;
      }
      _e.set(tilt, d.ry + spin, tilt * 0.4);
      _q.setFromEuler(_e);
      _m.compose(_v.set(d.x, d.h + lift, d.z), _q, _s.set(d.s, d.s, d.s));
      this.lids.setMatrixAt(i, _m);
      _m.compose(_v.set(d.x, d.h + lift + 0.16 * d.s * 0.02, d.z), _q, _s.set(d.s, d.s, d.s));
      this.bows.setMatrixAt(i, _m);
    });
    this.lids.instanceMatrix.needsUpdate = true;
    this.bows.instanceMatrix.needsUpdate = true;
  }
}
