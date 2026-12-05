// Arcade-simulation motorcycle handling with a fixed 120 Hz timestep and
// interpolated rendering.
//
// Turning works like a real bike, simplified:
//   steer input  →  target lean (limited by speed and the bike's max lean)
//   lean         →  follows through a spring-damper (roll inertia per bike)
//   yaw rate     →  coordinated turn from lean (g·tanθ / v) at speed,
//                   blending into direct kinematic steering at walking pace.
// Velocity always follows the heading, so the bike never slides sideways,
// and the ground constraint keeps it glued to the road.
import * as THREE from 'three';
import type { Controls } from '../input';
import type { Ground } from '../world/Track';
import type { BikeRig } from '../bikes/BikeModel';
import type { Handling } from '../bikes/catalog';

const G = 9.81;
const FIXED = 1 / 120;
const GEARS = [0, 9.6, 6.6, 5.0, 4.0, 3.35, 2.9];
const IDLE = 850;
const REDLINE = 5600;
const TURN_ASSIST = 1.5; // a little more grip than physics would allow: it's a game

const smooth = (x: number, a: number, b: number) => THREE.MathUtils.smoothstep(x, a, b);
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class BikeController {
  // ── simulation state ──
  pos = new THREE.Vector3();
  heading = 0;
  speed = 0; // m/s, negative = reversing
  yawRate = 0;
  steer = 0; // smoothed input -1..1
  lean = 0; // radians, + = leaning right
  leanVel = 0;
  pitch = 0;
  pitchVel = 0;
  suspension = 0;
  suspVel = 0;
  wheelF = 0;
  wheelR = 0;
  visSteer = 0;
  engineOn = false;
  starting = 0;
  gear = 1;
  rpm = 0;
  throttle = 0; // smoothed 0..1
  brakeIn = 0; // smoothed 0..1
  braking = false;
  parking = false;
  accel = 0;
  hint = { i: 0 };
  distance = 0;
  wallHit = 0;
  frozen = false;
  onShift?: (gear: number) => void;
  onWall?: (strength: number) => void;

  // ── interpolation ──
  private acc = 0;
  private prev = { x: 0, y: 0, z: 0, heading: 0, lean: 0, pitch: 0, susp: 0, wf: 0, wr: 0, steer: 0 };
  private cur = { x: 0, y: 0, z: 0, heading: 0, lean: 0, pitch: 0, susp: 0, wf: 0, wr: 0, steer: 0 };
  private shiftTimer = 0;
  private bumpPhase = 0;
  private readonly fwd = new THREE.Vector3();

  constructor(public handling: Handling, public rig: BikeRig, public ground: Ground) {}

  get kmh() {
    return Math.abs(this.speed) * 3.6;
  }

  place(pos: THREE.Vector3, heading: number, hintIndex = 0) {
    this.pos.copy(pos);
    this.heading = heading;
    this.speed = 0;
    this.yawRate = 0;
    this.steer = 0;
    this.lean = 0;
    this.leanVel = 0;
    this.pitch = 0;
    this.pitchVel = 0;
    this.hint.i = hintIndex;
    this.gear = 1;
    this.acc = 0;
    const r = this.ground.resolve(this.pos, this.heading, this.hint);
    this.pos.y = r.y;
    this.snapshot(this.cur);
    this.snapshot(this.prev);
    this.apply(1);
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

  /** Advance by a real-time delta using fixed steps, then draw interpolated. */
  update(dt: number, c: Controls) {
    if (this.frozen) {
      this.apply(1);
      return;
    }
    this.acc += Math.min(dt, 0.1);
    let steps = 0;
    while (this.acc >= FIXED && steps < 12) {
      this.snapshot(this.prev);
      this.step(FIXED, c);
      this.snapshot(this.cur);
      this.acc -= FIXED;
      steps++;
    }
    if (steps >= 12) this.acc = 0;
    this.apply(this.acc / FIXED);
  }

  private snapshot(s: BikeController['cur']) {
    s.x = this.pos.x;
    s.y = this.pos.y;
    s.z = this.pos.z;
    s.heading = this.heading;
    s.lean = this.lean;
    s.pitch = this.pitch;
    s.susp = this.suspension;
    s.wf = this.wheelF;
    s.wr = this.wheelR;
    s.steer = this.visSteer;
  }

  private step(dt: number, c: Controls) {
    const h = this.handling;
    const roll = h.roll ?? 1;
    const maxLean = h.maxLean ?? 0.62;
    const mass = h.weight;

    if (this.starting > 0) {
      this.starting -= dt;
      if (this.starting <= 0) this.engineOn = true;
    }

    // ── inputs: smoothed so nothing is ever instant ──
    const wantThrottle = this.engineOn ? c.throttle : 0;
    this.throttle += (wantThrottle - this.throttle) * Math.min(1, dt / (wantThrottle > this.throttle ? 0.22 : 0.12));
    this.brakeIn += (c.brake - this.brakeIn) * Math.min(1, dt / (c.brake > this.brakeIn ? 0.16 : 0.08));
    this.parking = c.parking;
    this.braking = this.brakeIn > 0.05 || c.parking;
    const steerRate = c.steer !== 0 ? 3.2 : 4.5; // returns to centre a bit faster
    this.steer += (c.steer - this.steer) * Math.min(1, dt * steerRate);

    // ── longitudinal ──
    const v = this.speed;
    const sp = Math.abs(v);
    let accel = 0;
    if (v > -0.05) {
      const top = h.top;
      const ratio = Math.max(0, 1 - v / top);
      // torque fades towards top speed; heavier bikes pull a touch softer
      const drive = h.accel * (0.4 + 0.6 * Math.pow(ratio, 0.6)) * Math.min(1, Math.max(0, (top - v) / 5));
      accel += this.throttle * drive * (330 / Math.max(260, mass)) ** 0.15;
      if (this.brakeIn > 0.02 && v > 0.3) {
        accel -= h.brake * Math.pow(this.brakeIn, 1.35); // progressive
      } else if (this.brakeIn > 0.4 && this.engineOn && sp <= 0.3 && c.throttle < 0.05) {
        accel -= 1.0; // walk it backwards
      }
      // engine braking when off the throttle
      if (this.engineOn && v > 1) accel -= (1 - this.throttle) * 0.55;
    } else {
      // reversing: gentle and capped
      if (this.brakeIn > 0.4 && this.engineOn && c.throttle < 0.05) accel -= 1.0;
      else accel += 3;
      if (c.throttle > 0.05) accel += 3;
    }
    if (c.parking) accel -= Math.sign(v) * 8;
    accel -= Math.sign(v) * (0.15 + 0.00038 * v * v); // rolling + air drag
    this.speed += accel * dt;
    this.accel = accel;
    if (this.speed < -1.6) this.speed = -1.6;
    if (Math.abs(this.speed) < 0.04 && this.throttle < 0.05 && this.brakeIn < 0.05) this.speed = 0;
    if (c.parking && Math.abs(this.speed) < 0.3) this.speed = 0;

    // ── lean & yaw ──
    const spd = Math.abs(this.speed);
    const fwdSign = this.speed >= 0 ? 1 : -1;
    const leanAllowed = maxLean * smooth(spd, 1.5, 11);
    const targetLean = this.steer * leanAllowed * fwdSign;
    // spring-damper: stiffer for agile/light bikes
    const k = 34 * roll * roll * (330 / mass);
    const damp = 2 * Math.sqrt(k) * 0.92;
    this.leanVel += ((targetLean - this.lean) * k - this.leanVel * damp) * dt;
    this.lean += this.leanVel * dt;
    this.lean = THREE.MathUtils.clamp(this.lean, -maxLean - 0.05, maxLean + 0.05);

    const wb = this.rig.spec.wheelbase;
    const kinAngle = this.steer * 0.55 * (h.turn ?? 1);
    const yawKin = -(this.speed * Math.tan(kinAngle)) / wb;
    const yawLean = (-G * Math.tan(this.lean) * TURN_ASSIST * (h.turn ?? 1)) / Math.max(spd, 3) * fwdSign;
    const b = smooth(spd, 2.5, 7);
    const yawTarget = THREE.MathUtils.lerp(yawKin, yawLean, b);
    // yaw inertia: no instant direction changes
    this.yawRate += (yawTarget - this.yawRate) * Math.min(1, dt * 10);
    this.heading += this.yawRate * dt;

    // visual steering: direct at low speed, tiny geometric angle at speed
    const geoSteer = Math.atan((wb * Math.abs(this.yawRate)) / Math.max(spd, 1)) * Math.sign(-this.yawRate) * fwdSign;
    const targetVis = THREE.MathUtils.lerp(-kinAngle, -geoSteer * 1.6, b);
    this.visSteer += (targetVis - this.visSteer) * Math.min(1, dt * 12);

    // ── integrate position ──
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    this.pos.x += fx * this.speed * dt;
    this.pos.z += fz * this.speed * dt;
    this.distance += spd * dt;
    this.wheelF += (this.speed / this.rig.frontR) * dt;
    this.wheelR += (this.speed / this.rig.rearR) * dt;

    const g = this.ground.resolve(this.pos, this.heading, this.hint);
    if (g.hit) {
      const strength = Math.min(1, spd / 25);
      this.speed *= 1 - Math.min(0.9, dt * (1.0 + strength * 2.5));
      let d = wrapAngle(g.roadHeading - this.heading);
      if (Math.abs(d) > Math.PI / 2) d = wrapAngle(d + Math.PI);
      this.heading += d * Math.min(1, dt * 2.2);
      this.yawRate *= 1 - Math.min(1, dt * 4);
      this.wallHit = 0.35;
      this.onWall?.(strength);
    }
    this.wallHit = Math.max(0, this.wallHit - dt);
    this.pos.y = g.y;

    // ── pitch (slope + weight transfer) and suspension ──
    const slopePitch = -Math.atan(g.slopeAhead);
    const transfer = THREE.MathUtils.clamp(-accel * 0.0065, -0.045, 0.06);
    const pk = 70;
    const pd = 2 * Math.sqrt(pk) * 0.8;
    this.pitchVel += ((slopePitch + transfer - this.pitch) * pk - this.pitchVel * pd) * dt;
    this.pitch += this.pitchVel * dt;
    this.bumpPhase += spd * dt;
    const bump = (Math.sin(this.bumpPhase * 2.3) * 0.004 + Math.sin(this.bumpPhase * 6.1) * 0.0018) * Math.min(1, spd / 10);
    const dive = THREE.MathUtils.clamp(accel * 0.004, -0.04, 0.025);
    const sk = 160;
    const sd = 2 * Math.sqrt(sk) * 0.55;
    this.suspVel += ((dive + bump - this.suspension) * sk - this.suspVel * sd) * dt;
    this.suspension += this.suspVel * dt;

    this.updateEngine(dt, spd);
  }

  private updateEngine(dt: number, sp: number) {
    if (!this.engineOn) {
      const crank = this.starting > 0 ? 420 + Math.sin(performance.now() / 45) * 120 : 0;
      this.rpm += (crank - this.rpm) * Math.min(1, dt * 6);
      return;
    }
    if (this.speed < -0.1) this.gear = 1;
    const wheelRpm = (sp / (2 * Math.PI * this.rig.rearR)) * 60;
    this.shiftTimer -= dt;
    if (this.shiftTimer <= 0) {
      const now = wheelRpm * GEARS[this.gear];
      if (now > 4700 && this.gear < 6 && this.throttle > 0.2) {
        this.gear++;
        this.shiftTimer = 0.45;
        this.onShift?.(this.gear);
      } else if (this.gear > 1 && now < 1900 && wheelRpm * GEARS[this.gear - 1] < 3600) {
        this.gear--;
        this.shiftTimer = 0.45;
        this.onShift?.(this.gear);
      }
    }
    const target = wheelRpm * GEARS[this.gear];
    const free = IDLE + this.throttle * 2600;
    const clutch = sp < 3 ? 1 - sp / 3 : 0;
    const goal = Math.max(IDLE, target * (1 - clutch) + free * clutch) + this.throttle * 220;
    this.rpm += (Math.min(REDLINE, goal) - this.rpm) * Math.min(1, dt * (this.shiftTimer > 0.3 ? 14 : 7));
  }

  /** Draw the rig interpolated between the last two fixed steps (alpha 0..1). */
  apply(alpha = 1) {
    const a = this.prev;
    const b = this.cur;
    const t = THREE.MathUtils.clamp(alpha, 0, 1);
    const L = (x: number, y: number) => x + (y - x) * t;
    const rig = this.rig;
    rig.root.position.set(L(a.x, b.x), L(a.y, b.y), L(a.z, b.z));
    const hd = a.heading + wrapAngle(b.heading - a.heading) * t;
    rig.root.rotation.set(0, hd, 0);
    rig.body.rotation.set(L(a.pitch, b.pitch), 0, L(a.lean, b.lean), 'YXZ');
    rig.body.position.y = L(a.susp, b.susp) * 0.4;
    rig.steerPivot.rotation.y = L(a.steer, b.steer);
    rig.frontWheel.rotation.x = L(a.wf, b.wf);
    rig.rearWheel.rotation.x = L(a.wr, b.wr);
    const base = rig.frontSusp.userData.baseY as number;
    rig.frontSusp.position.y = base + L(a.susp, b.susp) * 1.1;
  }

  /** Interpolated position for the camera (matches what is drawn). */
  get drawPos() {
    return this.rig.root.position;
  }
  get drawHeading() {
    return this.rig.root.rotation.y;
  }
  get forward() {
    return this.fwd.set(Math.sin(this.heading), 0, Math.cos(this.heading));
  }
}
