// Smooth third-person follow / orbit camera for walking.
//
// - Look: hold the left or right mouse button and drag (no pointer lock
//   needed; if the game locks the pointer on `dom`, plain mouse movement
//   looks around too), gamepad right stick via `look`, wheel zooms 2.2..7 m.
// - The pivot (shoulder height ~1.5 m, slight look-ahead) follows the
//   character with a critically damped spring; yaw/pitch input is applied
//   directly so mouse look stays crisp.
// - Walls (`occluders`, oriented boxes) pull the camera in instantly and it
//   eases back out; the camera and its sight line stay above the ground.
// - Listens to DOM events only while `enabled`.
import * as THREE from 'three';
import { save } from '../save';

export interface CamOccluder {
  x: number;
  z: number;
  hw: number;
  hd: number;
  yaw: number;
  /** Top of the wall (world Y). The sight line can pass over it. */
  y1: number;
}

/** Critically damped spring for one scalar (Unity SmoothDamp). Returns [value, velocity]. */
function damp1(cur: number, target: number, vel: number, smoothTime: number, dt: number): [number, number] {
  const omega = 2 / Math.max(0.0001, smoothTime);
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const c = cur - target;
  const t = (vel + omega * c) * dt;
  return [target + (c + t) * exp, (vel - omega * t) * exp];
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class FootCamera {
  /** The camera looks along (sin yaw, 0, cos yaw). */
  yaw = 0;
  /** + = camera above the character looking down. */
  pitch = 0.22;
  /** Desired distance (wheel zoom), 2.2..7. */
  distance = 4.2;
  minDistance = 2.2;
  maxDistance = 7;
  minPitch = -0.45;
  maxPitch = 1.2;
  /** Pivot height above the feet. */
  shoulder = 1.5;
  fov = 60;
  /** Gently swing behind the walking direction after this many seconds without look input (0 = off). */
  autoFollowDelay = 2.5;
  heightAt: (x: number, z: number) => number = () => 0;
  occluders: CamOccluder[] = [];

  private _enabled = false;
  private dragging = false;
  private dragId = -1;
  private lastX = 0;
  private lastY = 0;
  private idleLook = 0;
  private curDist = 4.2;
  private pivot = new THREE.Vector3();
  private pvx = 0;
  private pvy = 0;
  private pvz = 0;
  private lastTarget = new THREE.Vector3();
  private moveVel = new THREE.Vector3();
  private hasTarget = false;
  private v1 = new THREE.Vector3();
  private look = new THREE.Vector3();

  constructor(public camera: THREE.PerspectiveCamera, public dom: HTMLElement) {}

  get enabled() {
    return this._enabled;
  }

  set enabled(on: boolean) {
    if (on === this._enabled) return;
    this._enabled = on;
    const d = this.dom;
    if (on) {
      d.addEventListener('pointerdown', this.onDown);
      d.addEventListener('pointermove', this.onMove);
      window.addEventListener('pointerup', this.onUp);
      window.addEventListener('pointercancel', this.onUp);
      d.addEventListener('wheel', this.onWheel, { passive: true });
      d.addEventListener('contextmenu', this.onMenu);
    } else {
      d.removeEventListener('pointerdown', this.onDown);
      d.removeEventListener('pointermove', this.onMove);
      window.removeEventListener('pointerup', this.onUp);
      window.removeEventListener('pointercancel', this.onUp);
      d.removeEventListener('wheel', this.onWheel);
      d.removeEventListener('contextmenu', this.onMenu);
      this.endDrag();
    }
  }

  private sens() {
    return save.settings?.mouseSens ?? 1;
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.button !== 2) return;
    this.dragging = true;
    this.dragId = e.pointerId;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    try {
      this.dom.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
  };

  private onMove = (e: PointerEvent) => {
    let dx = 0;
    let dy = 0;
    if (document.pointerLockElement === this.dom) {
      dx = e.movementX;
      dy = e.movementY;
    } else if (this.dragging && e.pointerId === this.dragId) {
      dx = e.clientX - this.lastX;
      dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    } else return;
    const k = this.sens();
    this.yaw = wrap(this.yaw - dx * 0.0045 * k);
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0035 * k, this.minPitch, this.maxPitch);
    if (dx !== 0 || dy !== 0) this.idleLook = 0;
  };

  private onUp = (e: PointerEvent) => {
    if (e.pointerId === this.dragId) this.endDrag();
  };

  private endDrag() {
    if (this.dragging && this.dragId >= 0) {
      try {
        if (this.dom.hasPointerCapture(this.dragId)) this.dom.releasePointerCapture(this.dragId);
      } catch {
        /* ignore */
      }
    }
    this.dragging = false;
    this.dragId = -1;
  }

  private onWheel = (e: WheelEvent) => {
    this.distance = THREE.MathUtils.clamp(this.distance * (1 + e.deltaY * 0.001), this.minDistance, this.maxDistance);
  };

  private onMenu = (e: Event) => e.preventDefault();

  /** Put the camera behind the character with no smoothing history. */
  snapBehind(target: THREE.Vector3, heading: number) {
    this.yaw = heading;
    this.pitch = 0.22;
    this.curDist = this.distance;
    this.pivot.copy(target);
    this.pivot.y += this.shoulder;
    this.pvx = this.pvy = this.pvz = 0;
    this.lastTarget.copy(target);
    this.moveVel.set(0, 0, 0);
    this.hasTarget = true;
    this.idleLook = 0;
    this.place(0, true);
  }

  /**
   * @param target the character's feet (use the Walker's interpolated `drawPos`)
   * @param look gamepad right stick, -1..1 (x right, y down)
   */
  update(dt: number, target: THREE.Vector3, look: { dx: number; dy: number }) {
    if (dt <= 0) return;
    if (!this.hasTarget) this.snapBehind(target, this.yaw);

    // gamepad look
    const k = this.sens();
    const lx = Math.abs(look.dx) > 0.08 ? look.dx : 0;
    const ly = Math.abs(look.dy) > 0.08 ? look.dy : 0;
    if (lx || ly) {
      this.yaw = wrap(this.yaw - lx * Math.abs(lx) * 2.8 * k * dt);
      this.pitch = THREE.MathUtils.clamp(this.pitch + ly * Math.abs(ly) * 1.9 * k * dt, this.minPitch, this.maxPitch);
      this.idleLook = 0;
    } else if (!this.dragging) this.idleLook += dt;

    // character velocity (for look-ahead and auto-follow)
    const mv = this.v1.subVectors(target, this.lastTarget).divideScalar(dt);
    if (mv.lengthSq() > 400) mv.set(0, 0, 0); // teleport
    this.moveVel.lerp(mv, 1 - Math.exp(-dt * 6));
    this.lastTarget.copy(target);
    const hs = Math.hypot(this.moveVel.x, this.moveVel.z);

    // gentle auto-follow behind the walking direction (not when walking toward the camera)
    if (this.autoFollowDelay > 0 && this.idleLook > this.autoFollowDelay && hs > 1.0) {
      const want = Math.atan2(this.moveVel.x, this.moveVel.z);
      const d = wrap(want - this.yaw);
      if (Math.abs(d) < 2.0) this.yaw = wrap(this.yaw + d * (1 - Math.exp(-dt * 0.6 * Math.min(1, hs / 3))));
    }

    // pivot: shoulder height + slight look-ahead, critically damped (y softer)
    const ahead = Math.min(0.9, hs * 0.18) / Math.max(hs, 1e-3);
    const px = target.x + this.moveVel.x * ahead;
    const pz = target.z + this.moveVel.z * ahead;
    const py = target.y + this.shoulder;
    [this.pivot.x, this.pvx] = damp1(this.pivot.x, px, this.pvx, 0.08, dt);
    [this.pivot.z, this.pvz] = damp1(this.pivot.z, pz, this.pvz, 0.08, dt);
    [this.pivot.y, this.pvy] = damp1(this.pivot.y, py, this.pvy, 0.16, dt);

    this.place(dt, false);
  }

  private place(dt: number, snap: boolean) {
    const cam = this.camera;
    const pv = this.pivot;
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);

    // occluders: the closest wall along pivot → desired camera
    const want = this.distance;
    let hit = want;
    const ex = -fx * cp * want;
    const ey = sp * want;
    const ez = -fz * cp * want;
    for (const o of this.occluders) {
      const t = segBox(pv.x, pv.z, ex, ez, o, 0.25);
      if (t < 1) {
        const yAt = pv.y + ey * t;
        if (yAt <= o.y1 + 0.15) hit = Math.min(hit, Math.max(0.45, want * t - 0.2));
      }
    }
    // pull in instantly, ease back out
    if (snap || hit < this.curDist) this.curDist = hit;
    else this.curDist += (hit - this.curDist) * (1 - Math.exp(-dt * 3));

    const d = this.curDist;
    const pos = cam.position.set(pv.x - fx * cp * d, pv.y + sp * d, pv.z - fz * cp * d);

    // ground: keep the camera, and the line from the pivot to it, above the terrain
    let lift = 0;
    for (let i = 1; i <= 4; i++) {
      const t = i / 4;
      const x = pv.x + (pos.x - pv.x) * t;
      const z = pv.z + (pos.z - pv.z) * t;
      const lineY = pv.y + (pos.y - pv.y) * t;
      const g = this.heightAt(x, z) + (i === 4 ? 0.35 : 0.25);
      if (g > lineY) lift = Math.max(lift, (g - lineY) / t);
    }
    pos.y += Math.min(lift, 6);

    this.look.set(pv.x, pv.y + 0.05, pv.z);
    cam.lookAt(this.look);
    if (snap) cam.fov = this.fov;
    else cam.fov += (this.fov - cam.fov) * (1 - Math.exp(-dt * 4));
    cam.updateProjectionMatrix();
  }

  dispose() {
    this.enabled = false;
  }
}

/**
 * 2D segment (ox,oz) → (ox+dx, oz+dz) against an oriented box grown by `m`.
 * Returns the entry fraction 0..1, or 1 if it misses. A segment that starts
 * inside the box (character inside a building) is ignored.
 */
function segBox(ox: number, oz: number, dx: number, dz: number, b: CamOccluder, m: number) {
  const reach = Math.abs(dx) + Math.abs(dz) + b.hw + b.hd + m;
  const rx = ox - b.x;
  const rz = oz - b.z;
  if (rx * rx + rz * rz > reach * reach) return 1;
  const c = Math.cos(b.yaw);
  const s = Math.sin(b.yaw);
  // world → box local: lx = wx·cos − wz·sin, lz = wx·sin + wz·cos
  const lox = rx * c - rz * s;
  const loz = rx * s + rz * c;
  const ldx = dx * c - dz * s;
  const ldz = dx * s + dz * c;
  const hw = b.hw + m;
  const hd = b.hd + m;
  if (Math.abs(lox) < hw && Math.abs(loz) < hd) return 1; // inside
  let t0 = 0;
  let t1 = 1;
  // x slab
  if (Math.abs(ldx) < 1e-9) {
    if (Math.abs(lox) > hw) return 1;
  } else {
    let a = (-hw - lox) / ldx;
    let bb = (hw - lox) / ldx;
    if (a > bb) [a, bb] = [bb, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, bb);
    if (t0 > t1) return 1;
  }
  // z slab
  if (Math.abs(ldz) < 1e-9) {
    if (Math.abs(loz) > hd) return 1;
  } else {
    let a = (-hd - loz) / ldz;
    let bb = (hd - loz) / ldz;
    if (a > bb) [a, bb] = [bb, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, bb);
    if (t0 > t1) return 1;
  }
  return t0;
}
