// Crash sequence: a tiny rigid-body sim that takes over from BikeController.
// The bike drops onto its side and slides with friction; the rider separates
// and tumbles (cartoon, non-graphic), bounces and slides to a stop. Both are
// clamped above the ground and pushed out of colliders, so nothing clips or
// vanishes. When both have settled the game respawns the bike on the road.
import * as THREE from 'three';
import type { MapGround } from '../world/maps/ground';
import type { BikeRig } from '../bikes/BikeModel';

const G = 9.81;

export type CrashKind = 'lowside' | 'highside';

export class CrashSim {
  t = 0;
  restT = 0;
  done = false;
  // bike
  bPos = new THREE.Vector3();
  bVel = new THREE.Vector3();
  bYaw = 0;
  bYawRate = 0;
  bRoll = 0;
  bRollVel = 0;
  bRollTarget: number;
  // rider
  rPos = new THREE.Vector3();
  rVel = new THREE.Vector3();
  rSpin = new THREE.Vector3(); // angular velocity (rad/s) around local axes
  rRot = new THREE.Euler(0, 0, 0, 'YXZ');
  rGrounded = false;
  /** 0..1 intensity for audio scrape (bike metal on ground). */
  scrape = 0;
  /** Strongest ground impact this frame (for camera shake / audio). */
  impact = 0;
  private tmp = new THREE.Vector3();
  private bHint: { i: number; t?: number; out?: boolean };
  private rHint: { i: number; t?: number; out?: boolean };

  constructor(
    public ground: MapGround | null,
    public heightAt: (x: number, z: number) => number,
    public rig: BikeRig,
    from: { pos: THREE.Vector3; heading: number; speed: number; lean: number; nx?: number; nz?: number; hint?: { i: number; t?: number; out?: boolean } },
    public kind: CrashKind,
  ) {
    this.bHint = { ...(from.hint ?? { i: 0, t: 0 }) };
    this.rHint = { ...(from.hint ?? { i: 0, t: 0 }) };
    const fx = Math.sin(from.heading);
    const fz = Math.cos(from.heading);
    this.bPos.copy(from.pos);
    this.bYaw = from.heading;
    let vx = fx * from.speed;
    let vz = fz * from.speed;
    // a hit with a normal: bounce the closing part back a little
    if (from.nx !== undefined && from.nz !== undefined) {
      const vn = vx * from.nx + vz * from.nz;
      if (vn < 0) {
        vx -= vn * 1.35 * from.nx;
        vz -= vn * 1.35 * from.nz;
      }
    }
    this.bVel.set(vx * 0.85, 0, vz * 0.85);
    this.bYawRate = (Math.random() - 0.5) * (kind === 'highside' ? 5 : 2.5);
    const side = Math.sign(from.lean) || (Math.random() < 0.5 ? -1 : 1);
    this.bRoll = from.lean;
    this.bRollTarget = side * 1.42;
    this.bRollVel = side * 2;
    // rider starts at the seat
    this.rPos.copy(from.pos).add(this.tmp.set(0, 1.0, 0));
    this.rRot.set(0, from.heading, 0);
    if (kind === 'highside') {
      this.rVel.set(fx * from.speed * 0.8, 4.5 + Math.random() * 1.5, fz * from.speed * 0.8);
      this.rSpin.set(-(5 + Math.random() * 3), (Math.random() - 0.5) * 3, side * (2 + Math.random() * 2));
    } else {
      this.rVel.set(fx * from.speed * 0.95 + side * 1.2 * fz, 1.4, fz * from.speed * 0.95 - side * 1.2 * fx);
      this.rSpin.set(-1.5, (Math.random() - 0.5) * 2, side * 3);
    }
  }

  update(dt: number) {
    dt = Math.min(dt, 1 / 30);
    this.t += dt;
    this.impact = 0;
    // ── bike: slide on its side ──
    const sp = Math.hypot(this.bVel.x, this.bVel.z);
    this.bRollVel += ((this.bRollTarget - this.bRoll) * 40 - this.bRollVel * 7) * dt;
    this.bRoll += this.bRollVel * dt;
    const down = Math.abs(this.bRoll) > 1.0;
    const mu = down ? 0.55 : 0.25;
    if (sp > 0.01) {
      const dec = Math.min(sp, mu * G * dt);
      this.bVel.x -= (this.bVel.x / sp) * dec;
      this.bVel.z -= (this.bVel.z / sp) * dec;
    }
    this.bYaw += this.bYawRate * dt;
    this.bYawRate *= Math.max(0, 1 - dt * 1.6);
    this.bPos.x += this.bVel.x * dt;
    this.bPos.z += this.bVel.z * dt;
    this.collide(this.bPos, this.bVel, 0.8);
    this.barrier(this.bPos, this.bVel, this.bYaw, this.bHint);
    this.bPos.y = this.heightAt(this.bPos.x, this.bPos.z);
    this.scrape = down ? Math.min(1, sp / 12) : 0;

    // ── rider: ballistic + tumble + slide ──
    this.rVel.y -= G * dt;
    this.rPos.addScaledVector(this.rVel, dt);
    this.collide(this.rPos, this.rVel, 0.35);
    this.barrier(this.rPos, this.rVel, Math.atan2(this.rVel.x, this.rVel.z), this.rHint);
    const gy = this.heightAt(this.rPos.x, this.rPos.z) + 0.28;
    if (this.rPos.y <= gy) {
      this.rPos.y = gy;
      if (this.rVel.y < -1.5) {
        this.impact = Math.max(this.impact, Math.min(1, -this.rVel.y / 9));
        this.rVel.y = -this.rVel.y * 0.32;
        this.rSpin.multiplyScalar(0.7);
      } else this.rVel.y = 0;
      this.rGrounded = this.rVel.y < 0.5;
      // ground friction
      const h = Math.hypot(this.rVel.x, this.rVel.z);
      if (h > 0.01) {
        const dec = Math.min(h, 0.75 * G * dt);
        this.rVel.x -= (this.rVel.x / h) * dec;
        this.rVel.z -= (this.rVel.z / h) * dec;
      }
      this.rSpin.multiplyScalar(Math.max(0, 1 - dt * 2.5));
    } else this.rGrounded = false;
    this.rRot.x += this.rSpin.x * dt;
    this.rRot.y += this.rSpin.y * dt;
    this.rRot.z += this.rSpin.z * dt;
    // settle lying on the back when slow on the ground
    const rs = this.rVel.length();
    if (this.rGrounded && rs < 2.5) {
      const k = Math.min(1, dt * 3);
      this.rRot.x += (-Math.PI / 2 - wrap(this.rRot.x)) * k;
      this.rRot.z += (0 - wrap(this.rRot.z)) * k;
    }

    // apply to the bike rig (root yaw, body roll about the ground contact)
    const r = this.rig;
    r.root.position.copy(this.bPos);
    r.root.rotation.set(0, this.bYaw, 0);
    r.body.rotation.set(0, 0, this.bRoll, 'YXZ');
    r.body.position.y = 0;

    // settled?
    if (sp < 0.3 && rs < 0.4 && this.rGrounded) this.restT += dt;
    else this.restT = 0;
    if (this.restT > 1.1 || this.t > 7) this.done = true;
    return this.done;
  }

  /** Road barriers, pad edges and the map edge (same rules as the bike). */
  private barrier(p: THREE.Vector3, v: THREE.Vector3, yaw: number, hint: { i: number; t?: number; out?: boolean }) {
    if (!this.ground) return;
    const y = p.y;
    const r = this.ground.resolve(p, yaw, hint);
    p.y = y;
    if (r.hit && (r.nx || r.nz)) {
      const vn = v.x * r.nx + v.z * r.nz;
      if (vn < 0) {
        this.impact = Math.max(this.impact, Math.min(1, -vn / 10));
        v.x -= vn * 1.4 * r.nx;
        v.z -= vn * 1.4 * r.nz;
        v.x *= 0.55;
        v.z *= 0.55;
      }
    }
  }

  private collide(p: THREE.Vector3, v: THREE.Vector3, r: number) {
    if (!this.ground) return;
    const ox = p.x;
    const oz = p.z;
    if (this.ground.collide(p, r, p.y)) {
      const nx = p.x - ox;
      const nz = p.z - oz;
      const l = Math.hypot(nx, nz);
      if (l > 1e-5) {
        const ux = nx / l;
        const uz = nz / l;
        const vn = v.x * ux + v.z * uz;
        if (vn < 0) {
          this.impact = Math.max(this.impact, Math.min(1, -vn / 10));
          v.x -= vn * 1.3 * ux;
          v.z -= vn * 1.3 * uz;
          v.x *= 0.6;
          v.z *= 0.6;
        }
      }
    }
    if (this.ground.blocked(p.x, p.z)) {
      // map edge / water: stop at the boundary
      p.x -= v.x * 0.02;
      p.z -= v.z * 0.02;
      v.x *= -0.3;
      v.z *= -0.3;
    }
  }
}

function wrap(a: number) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
