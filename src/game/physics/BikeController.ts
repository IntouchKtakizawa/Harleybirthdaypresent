// Stable arcade-simulation handling. The bike never slides sideways or tips
// over: velocity always follows the heading, lean is derived from speed and
// yaw rate, and the ground constraint keeps it on the road.
import * as THREE from 'three';
import type { Controls } from '../input';
import type { Ground } from '../world/Track';
import type { BikeRig } from '../bikes/BikeModel';
import type { Handling } from '../bikes/catalog';

const G = 9.81;
const GEARS = [0, 9.6, 6.6, 5.0, 4.0, 3.35, 2.9]; // overall ratio factor
const IDLE = 850;
const REDLINE = 5600;

export class BikeController {
  pos = new THREE.Vector3();
  heading = 0;
  speed = 0; // m/s, negative = reversing
  steer = 0; // smoothed -1..1
  lean = 0;
  pitch = 0;
  pitchVel = 0;
  suspension = 0;
  suspVel = 0;
  engineOn = false;
  starting = 0; // seconds of cranking left
  gear = 1;
  rpm = 0;
  throttle = 0;
  braking = false;
  parking = false;
  hint = { i: 0 };
  distance = 0; // metres this session
  wallHit = 0;
  frozen = false;
  private shiftTimer = 0;
  private bumpPhase = 0;
  onShift?: (gear: number) => void;
  onWall?: (strength: number) => void;

  constructor(public handling: Handling, public rig: BikeRig, public ground: Ground) {}

  place(pos: THREE.Vector3, heading: number, hintIndex = 0) {
    this.pos.copy(pos);
    this.heading = heading;
    this.speed = 0;
    this.steer = 0;
    this.lean = 0;
    this.pitch = 0;
    this.hint.i = hintIndex;
    this.gear = 1;
    const r = this.ground.resolve(this.pos, this.heading, this.hint);
    this.pos.y = r.y;
    this.apply(0);
  }

  startEngine() {
    if (this.engineOn || this.starting > 0) return false;
    this.starting = 1.1;
    return true;
  }

  stopEngine() {
    this.engineOn = false;
    this.starting = 0;
  }

  update(dt: number, c: Controls) {
    if (this.frozen) {
      this.apply(dt);
      return;
    }
    const h = this.handling;
    if (this.starting > 0) {
      this.starting -= dt;
      if (this.starting <= 0) this.engineOn = true;
    }
    const throttle = this.engineOn ? c.throttle : 0;
    this.throttle += (throttle - this.throttle) * Math.min(1, dt * 6);
    this.parking = c.parking;
    this.braking = c.brake > 0.05 || c.parking;

    let accel = 0;
    const v = this.speed;
    if (v >= -0.05) {
      // forward driving
      if (c.brake > 0.05 && v > 0.4) {
        accel -= h.brake * c.brake;
      } else if (c.brake > 0.05 && this.engineOn && v <= 0.4 && c.throttle < 0.05) {
        // creep backwards when holding brake at a standstill (walking the bike back)
        accel -= 1.4;
      }
      const top = h.top;
      const ratio = Math.max(0, 1 - v / top);
      accel += this.throttle * h.accel * (0.35 + 0.65 * Math.pow(ratio, 0.7)) * Math.min(1, Math.max(0, (top - v) / 6));
    } else {
      // reversing: limited speed, throttle or brake both stop it
      if (c.brake > 0.05 && this.engineOn && c.throttle < 0.05) accel -= 1.4;
      else accel += 4;
      if (c.throttle > 0.05) accel += 4;
    }
    if (c.parking) accel -= Math.sign(v) * 9;
    // drag + rolling resistance
    accel -= Math.sign(v) * (0.18 + 0.00042 * v * v);
    this.speed += accel * dt;
    if (this.speed < -2.2) this.speed = -2.2;
    if (Math.abs(this.speed) < 0.05 && throttle < 0.05 && c.brake < 0.05) this.speed = 0;
    if (c.parking && Math.abs(this.speed) < 0.3) this.speed = 0;

    // steering: lock shrinks with speed
    this.steer += (c.steer - this.steer) * Math.min(1, dt * (Math.abs(c.steer) > 0.01 ? 4.5 : 6));
    const sp = Math.abs(this.speed);
    const maxAngle = THREE.MathUtils.lerp(0.62, 0.055, Math.min(1, sp / 42)) * h.turn;
    const steerAngle = this.steer * maxAngle;
    const wb = this.rig.spec.wheelbase;
    let yawRate = -(this.speed * Math.tan(steerAngle)) / wb;
    // soft cap so it never spins
    yawRate = THREE.MathUtils.clamp(yawRate, -1.6, 1.6);
    this.heading += yawRate * dt;

    // lean from centripetal acceleration
    const targetLean = THREE.MathUtils.clamp(Math.atan((sp * Math.abs(yawRate)) / G) * Math.sign(this.steer) * Math.sign(this.speed || 1), -0.62, 0.62);
    this.lean += (targetLean - this.lean) * Math.min(1, dt * 5);

    // integrate position
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    this.pos.x += fx * this.speed * dt;
    this.pos.z += fz * this.speed * dt;
    this.distance += Math.abs(this.speed) * dt;

    const g = this.ground.resolve(this.pos, this.heading, this.hint);
    if (g.hit) {
      // scrape along the barrier: lose speed and turn toward the road
      const strength = Math.min(1, sp / 25);
      this.speed *= 1 - Math.min(0.9, dt * (1.2 + strength * 3));
      let d = g.roadHeading - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) > Math.PI / 2) d = Math.atan2(Math.sin(d + Math.PI), Math.cos(d + Math.PI));
      this.heading += d * Math.min(1, dt * 2.5);
      this.wallHit = 0.35;
      this.onWall?.(strength);
    }
    this.wallHit = Math.max(0, this.wallHit - dt);
    this.pos.y = g.y;

    // pitch from slope + weight transfer (spring)
    const slopePitch = -Math.atan(g.slopeAhead);
    const transfer = THREE.MathUtils.clamp(-accel * 0.006, -0.05, 0.05);
    const target = slopePitch + transfer;
    const k = 60;
    const damp = 11;
    this.pitchVel += ((target - this.pitch) * k - this.pitchVel * damp) * dt;
    this.pitch += this.pitchVel * dt;
    // road texture bumps on the suspension
    this.bumpPhase += sp * dt * 0.9;
    const bump = Math.sin(this.bumpPhase * 2.1) * 0.004 + Math.sin(this.bumpPhase * 5.3) * 0.002;
    const suspTarget = THREE.MathUtils.clamp(accel * -0.004, -0.04, 0.03) + bump * Math.min(1, sp / 10);
    this.suspVel += ((suspTarget - this.suspension) * 140 - this.suspVel * 14) * dt;
    this.suspension += this.suspVel * dt;

    this.updateEngine(dt, sp);
    this.apply(dt);
  }

  private updateEngine(dt: number, sp: number) {
    if (!this.engineOn) {
      this.rpm += ((this.starting > 0 ? 420 + Math.sin(performance.now() / 45) * 120 : 0) - this.rpm) * Math.min(1, dt * 6);
      return;
    }
    if (this.speed < -0.1) {
      this.gear = 1;
    }
    const wheelRpm = (sp / (2 * Math.PI * this.rig.rearR)) * 60;
    let target = wheelRpm * GEARS[this.gear];
    this.shiftTimer -= dt;
    if (this.shiftTimer <= 0) {
      if (target > 4700 && this.gear < 6 && this.throttle > 0.2) {
        this.gear++;
        this.shiftTimer = 0.45;
        this.onShift?.(this.gear);
      } else if (this.gear > 1 && wheelRpm * GEARS[this.gear - 1] < 3600) {
        if (target < 1900) {
          this.gear--;
          this.shiftTimer = 0.45;
          this.onShift?.(this.gear);
        }
      }
    }
    target = wheelRpm * GEARS[this.gear];
    const free = IDLE + this.throttle * 2600;
    const clutch = sp < 3 ? 1 - sp / 3 : 0; // slipping clutch at low speed
    const goal = Math.max(IDLE, target * (1 - clutch) + free * clutch) + this.throttle * 220;
    this.rpm += (Math.min(REDLINE, goal) - this.rpm) * Math.min(1, dt * (this.shiftTimer > 0.3 ? 14 : 7));
  }

  /** Push state into the 3D rig. */
  apply(dt: number) {
    const rig = this.rig;
    rig.root.position.copy(this.pos);
    rig.root.rotation.set(0, this.heading, 0);
    rig.body.rotation.set(this.pitch, 0, this.lean, 'YXZ');
    rig.body.position.y = this.suspension * 0.4;
    const visSteer = -this.steer * THREE.MathUtils.lerp(0.5, 0.07, Math.min(1, Math.abs(this.speed) / 25));
    rig.steerPivot.rotation.y = visSteer;
    rig.frontWheel.rotation.x += (this.speed / rig.frontR) * dt;
    rig.rearWheel.rotation.x += (this.speed / rig.rearR) * dt;
    const base = rig.frontSusp.userData.baseY as number;
    rig.frontSusp.position.y = base + this.suspension * 0.9 + (this.pitch < 0 ? 0 : 0);
  }

  get kmh() {
    return Math.abs(this.speed) * 3.6;
  }
}
