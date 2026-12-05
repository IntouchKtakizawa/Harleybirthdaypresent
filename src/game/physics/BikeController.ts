// Motorcycle handling with a fixed 120 Hz timestep and interpolated rendering.
//
// Turning works like a real bike, simplified:
//   steer input  →  target lean (limited by speed, grip and the bike's max lean)
//   lean         →  follows through a spring-damper (roll inertia per bike)
//   yaw rate     →  coordinated turn from lean (g·tanθ / v) at speed,
//                   blending into direct kinematic steering at walking pace.
//
// Drivetrain: an engine torque curve × the selected gear's overall ratio pushes
// the rear wheel through a clutch. The same model runs the automatic gearbox
// (it just shifts for you) and the manual one (N, 1–6, R when stopped, rev
// limiter, engine braking that depends on the gear, optional clutch assist).
import * as THREE from 'three';
import type { Controls } from '../input';
import type { Ground } from '../world/Track';
import type { BikeRig } from '../bikes/BikeModel';
import type { Handling } from '../bikes/catalog';
import type { Surface } from '../world/maps/types';
import type { BikeGroundResult } from '../world/maps/ground';
import type { Upgrades, HandlingPreset, Gearbox } from '../save';

const G = 9.81;
const FIXED = 1 / 120;
export const IDLE = 850;
export const REDLINE = 5600;
const STALL = 520;

const smooth = (x: number, a: number, b: number) => THREE.MathUtils.smoothstep(x, a, b);
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Grip of each surface (1 = dry asphalt). */
export const GRIP: Record<Surface | 'air', number> = {
  asphalt: 1,
  concrete: 0.97,
  cobble: 0.85,
  wood: 0.82,
  gravel: 0.68,
  dirt: 0.72,
  grass: 0.62,
  sand: 0.5,
  air: 0,
};
/** Rolling resistance (m/s²) per surface on top of air drag. */
const ROLL: Record<Surface | 'air', number> = { asphalt: 0.15, concrete: 0.15, cobble: 0.3, wood: 0.25, gravel: 0.8, dirt: 0.7, grass: 1.1, sand: 1.8, air: 0 };

export interface BikeTuning {
  preset: HandlingPreset;
  gearbox: Gearbox;
  clutchAssist: boolean;
  steering: number; // sensitivity 0.5..1.5
  upgrades: Upgrades;
  wet: boolean;
  damage: number; // 0..1
}

export interface ImpactEvent {
  speed: number; // closing speed into the obstacle (m/s)
  along: number; // speed along the heading at impact (m/s)
  kind: string; // 'barrier' | 'edge' | collider tag; 'knock:<kind>' for non-crash knocks
  nx: number;
  nz: number;
}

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
  /** Manual gear: -1 R, 0 N, 1..6 */
  gear = 1;
  rpm = 0;
  throttle = 0; // smoothed 0..1
  brakeIn = 0; // smoothed 0..1
  braking = false;
  parking = false;
  accel = 0;
  /** -1..1 for audio: + pulling, - engine braking. */
  load = 0;
  limiter = false;
  clutchIn = 0; // 0 engaged .. 1 pulled
  stalled = false;
  fuel = 1;
  surface: Surface | 'air' = 'asphalt';
  skid = 0; // 0..1 tyre slide (audio)
  wobble = 0; // 0..1 loss of balance
  private wobblePhase = 0;
  hint: { i: number; t?: number } = { i: 0, t: 0 };
  distance = 0;
  wallHit = 0;
  frozen = false;
  /** Lateral grip demand vs available (>1 means the tyres are sliding). */
  gripUse = 0;
  tuning: BikeTuning = { preset: 'arcade', gearbox: 'auto', clutchAssist: true, steering: 1, upgrades: { engine: 0, brakes: 0, suspension: 0, steering: 0, tyres: 0, exhaust: 0 }, wet: false, damage: 0 };
  onShift?: (gear: number, up: boolean) => void;
  onImpact?: (e: ImpactEvent) => void;
  onStall?: () => void;
  onLowside?: () => void;
  /** Extra collision pass (colliders, NPCs). Returns the contact or null. */
  collide?: (pos: THREE.Vector3, heading: number) => { nx: number; nz: number; kind: string } | null;

  // ── drivetrain ──
  ratios: number[] = []; // index by gear (0 unused for N)
  private driveK = 0;
  private shiftTimer = 0;
  private shiftCut = 0;
  private limiterT = 0;
  autoGear = 1;

  // ── interpolation ──
  private acc = 0;
  private prev = { x: 0, y: 0, z: 0, heading: 0, lean: 0, pitch: 0, susp: 0, wf: 0, wr: 0, steer: 0 };
  private cur = { x: 0, y: 0, z: 0, heading: 0, lean: 0, pitch: 0, susp: 0, wf: 0, wr: 0, steer: 0 };
  private bumpPhase = 0;
  private readonly fwd = new THREE.Vector3();
  private impactCool = 0;

  constructor(public handling: Handling, public rig: BikeRig, public ground: Ground, tuning?: Partial<BikeTuning>) {
    if (tuning) this.tuning = { ...this.tuning, ...tuning };
    this.setupGearing();
  }

  setTuning(t: Partial<BikeTuning>) {
    this.tuning = { ...this.tuning, ...t };
    this.setupGearing();
  }

  get kmh() {
    return Math.abs(this.speed) * 3.6;
  }

  /** Effective top speed after upgrades. */
  get topSpeed() {
    return this.handling.top * (1 + this.tuning.upgrades.engine * 0.035 + this.tuning.upgrades.exhaust * 0.01);
  }

  private setupGearing() {
    const top = this.topSpeed;
    const wheelRpmTop = (top / (2 * Math.PI * this.rig.rearR)) * 60;
    const r6 = REDLINE / wheelRpmTop;
    const r1 = r6 * 3.1;
    this.ratios = [0];
    for (let g = 1; g <= 6; g++) this.ratios.push(r1 * Math.pow(r6 / r1, (g - 1) / 5));
    const power = 1 + this.tuning.upgrades.engine * 0.07 + this.tuning.upgrades.exhaust * 0.025;
    // peak pull in 1st ≈ 1.3 × the bike's quoted accel
    this.driveK = (this.handling.accel * 1.3 * power) / r1;
  }

  /** Normalised torque curve: a V-twin with a fat midrange. */
  torque(rpm: number) {
    return (0.62 + 0.38 * smooth(rpm, 900, 3000)) * (1 - 0.2 * smooth(rpm, 3600, REDLINE));
  }

  wheelRpm(v = Math.abs(this.speed)) {
    return (v / (2 * Math.PI * this.rig.rearR)) * 60;
  }

  place(pos: THREE.Vector3, heading: number, hintIndex = 0, track = 0) {
    this.pos.copy(pos);
    this.heading = heading;
    this.speed = 0;
    this.yawRate = 0;
    this.steer = 0;
    this.lean = 0;
    this.leanVel = 0;
    this.pitch = 0;
    this.pitchVel = 0;
    this.wobble = 0;
    this.skid = 0;
    this.hint.i = hintIndex;
    this.hint.t = track;
    this.gear = this.tuning.gearbox === 'manual' ? 0 : 1;
    this.autoGear = 1;
    this.acc = 0;
    const r = this.ground.resolve(this.pos, this.heading, this.hint);
    this.pos.y = r.y;
    this.snapshot(this.cur);
    this.snapshot(this.prev);
    this.apply(1);
  }

  startEngine() {
    if (this.engineOn || this.starting > 0) return false;
    if (this.fuel <= 0) return false;
    this.starting = 0.9;
    this.stalled = false;
    return true;
  }

  stopEngine() {
    this.engineOn = false;
    this.starting = 0;
  }

  // ── Gear selection (manual) ─────────────────────────────────────────────
  shiftUp() {
    if (this.tuning.gearbox !== 'manual' || !this.canShift() || this.gear >= 6 || this.shiftTimer > 0) return false;
    this.gear = this.gear === -1 ? 0 : this.gear + 1;
    this.afterShift(true);
    return true;
  }

  shiftDown() {
    if (this.tuning.gearbox !== 'manual' || !this.canShift() || this.gear === -1 || this.shiftTimer > 0) return false;
    if (this.gear === 0 && Math.abs(this.speed) > 0.5) return false; // R only when stopped
    this.gear = this.gear === 0 ? -1 : this.gear - 1;
    this.afterShift(false);
    return true;
  }

  /** Without clutch assist you must pull the clutch to change gear. */
  canShift() {
    if (this.tuning.clutchAssist) return true;
    return this.clutchIn > 0.5;
  }

  private afterShift(up: boolean) {
    this.shiftTimer = 0.18;
    this.shiftCut = 0.12;
    this.onShift?.(this.gear, up);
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
    s.lean = this.lean + Math.sin(this.wobblePhase) * this.wobble * 0.12;
    s.pitch = this.pitch;
    s.susp = this.suspension;
    s.wf = this.wheelF;
    s.wr = this.wheelR;
    s.steer = this.visSteer + Math.sin(this.wobblePhase * 1.7) * this.wobble * 0.25;
  }

  private step(dt: number, c: Controls) {
    const h = this.handling;
    const tu = this.tuning;
    const up = tu.upgrades;
    const sim = tu.preset === 'sim';
    const roll = (h.roll ?? 1) * (1 + up.steering * 0.08);
    const paved = this.surface === 'asphalt' || this.surface === 'concrete' || this.surface === 'cobble' || this.surface === 'wood';
    const grip = GRIP[this.surface] * (tu.wet && paved ? 0.78 : 1) * (1 + up.tyres * 0.05);
    const maxLean = Math.min(0.82, (h.maxLean ?? 0.62) + up.tyres * 0.02) * Math.min(1, 0.55 + grip * 0.45);
    const mass = h.weight;
    const manual = tu.gearbox === 'manual';
    const brakeMax = h.brake * (1 + up.brakes * 0.09);

    if (this.starting > 0) {
      this.starting -= dt;
      if (this.starting <= 0) {
        this.engineOn = true;
        if (manual && !tu.clutchAssist && this.gear !== 0 && this.clutchIn < 0.5 && Math.abs(this.speed) < 1) {
          // started in gear without the clutch: lurch + stall
          this.engineOn = false;
          this.stalled = true;
          this.speed += 0.6;
          this.onStall?.();
        }
      }
    }

    // ── inputs: smoothed so nothing is ever instant ──
    const wantThrottle = this.engineOn ? c.throttle : 0;
    this.throttle += (wantThrottle - this.throttle) * Math.min(1, dt / (wantThrottle > this.throttle ? 0.16 : 0.1));
    const brakeWant = Math.max(c.brake, c.rearBrake * 0.6);
    this.brakeIn += (brakeWant - this.brakeIn) * Math.min(1, dt / (brakeWant > this.brakeIn ? 0.14 : 0.08));
    this.parking = c.rearBrake > 0.5 && Math.abs(this.speed) < 0.5;
    this.braking = this.brakeIn > 0.05;
    const wantClutch = manual && !tu.clutchAssist ? c.clutch : 0;
    this.clutchIn += (wantClutch - this.clutchIn) * Math.min(1, dt / 0.07);

    // steering input: sensitivity + a gentle expo so small corrections stay small
    const sens = tu.steering;
    const raw = c.steer;
    const shaped = Math.sign(raw) * Math.pow(Math.abs(raw), sim ? 1.15 : 1.2) * Math.min(1.25, sens);
    const steerRate = (raw !== 0 ? (sim ? 4 : 6.5) : sim ? 4.5 : 7.5) * (0.8 + 0.2 * sens);
    this.steer += (shaped - this.steer) * Math.min(1, dt * steerRate);

    // ── drivetrain ──
    const v = this.speed;
    const sp = Math.abs(v);
    let drive = 0;
    let engineBrake = 0;
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    this.shiftCut = Math.max(0, this.shiftCut - dt);
    this.limiterT = Math.max(0, this.limiterT - dt);

    if (!manual) this.autoShift(sp);
    const gear = manual ? this.gear : this.speed < -0.05 ? -1 : this.autoGear;
    const reverse = gear === -1;
    const ratio = gear > 0 ? this.ratios[gear] : 0;
    // clutch engagement 0..1 (1 = locked to the wheel)
    const assist = tu.clutchAssist || !manual;
    const engage = gear <= 0 ? 0 : assist ? 1 : 1 - this.clutchIn;
    const wheelEngine = this.wheelRpm(sp) * ratio;
    let rpmGoal: number;
    const free = IDLE + this.throttle * (REDLINE + 300 - IDLE);
    // while the clutch slips (pulling away) the engine holds a launch rpm
    const slipFloor = IDLE + this.throttle * (assist ? 1900 : 1500);
    if (!this.engineOn) {
      rpmGoal = this.starting > 0 ? 380 + Math.sin(performance.now() / 45) * 110 : 0;
    } else if (reverse) {
      rpmGoal = IDLE + this.throttle * 900;
    } else if (gear === 0) {
      rpmGoal = free;
    } else {
      rpmGoal = THREE.MathUtils.lerp(free, Math.max(wheelEngine, slipFloor), engage);
    }
    // rev limiter: the engine can't drive the wheel past redline
    const overRev = this.engineOn && gear > 0 && engage > 0.5 && wheelEngine >= REDLINE * 0.995;
    this.limiter = false;
    if (this.engineOn && (rpmGoal >= REDLINE || overRev)) {
      rpmGoal = Math.min(rpmGoal, REDLINE);
      if (overRev) rpmGoal = REDLINE;
      if (this.limiterT <= 0) this.limiterT = 0.11;
      // ignition-cut stutter (audio + HUD) while you hold it on the limiter
      this.limiter = this.limiterT > 0.055 && this.throttle > 0.1;
    }
    const rpmRate = engage > 0.6 ? 18 : this.throttle > this.rpm / REDLINE ? 9 : 5;
    this.rpm += (rpmGoal - this.rpm) * Math.min(1, dt * rpmRate);
    if (this.limiter) this.rpm -= 180 * Math.random();

    // stall (manual, no clutch assist): clutch out, too slow, not enough throttle
    if (manual && !tu.clutchAssist && this.engineOn && gear > 0 && engage > 0.8 && wheelEngine < STALL && this.throttle < 0.35) {
      this.engineOn = false;
      this.stalled = true;
      this.onStall?.();
    }

    const dmgPower = 1 - Math.max(0, tu.damage - 0.4) * 0.35;
    if (this.engineOn && gear > 0) {
      const t = this.torque(this.rpm) * (this.fuel > 0 ? 1 : 0.25) * dmgPower;
      const cut = overRev || this.limiter || this.shiftCut > 0 ? 0 : 1;
      drive = this.driveK * ratio * t * this.throttle * cut * (0.35 + 0.65 * engage);
      // engine braking off-throttle: stronger in low gears and at high rpm
      if (this.throttle < 0.15 && engage > 0.5 && v > 1) {
        engineBrake = (0.25 + 1.5 * (ratio / this.ratios[1])) * smooth(this.rpm, 1300, 4800) * (1 - this.throttle / 0.15) * engage;
      }
    }
    this.load = this.engineOn ? (drive > 0.05 ? Math.min(1, this.throttle * (0.4 + 0.6 * engage)) : -Math.min(1, engineBrake / 1.6)) : 0;

    let accel = 0;
    if (!reverse) {
      if (v > -0.05) {
        accel += drive - engineBrake;
        if (this.brakeIn > 0.02 && v > 0.3) {
          // progressive brakes, limited by grip
          accel -= brakeMax * Math.pow(this.brakeIn, 1.35) * Math.min(1, grip * (sim ? 1 : 1.1));
          if (this.brakeIn > 0.9 && sp > 8) this.skid = Math.max(this.skid, sim && grip < 0.8 ? 0.6 : 0.25);
        } else if (!manual && this.brakeIn > 0.4 && this.engineOn && sp <= 0.3 && c.throttle < 0.05) {
          accel -= 1.0; // automatic: hold the brake at a standstill to back up
        }
      } else {
        // rolling backwards (automatic reverse)
        if (!manual && this.brakeIn > 0.4 && this.engineOn && c.throttle < 0.05) accel -= 1.0;
        else accel += 3;
        if (c.throttle > 0.05) accel += 3;
      }
    } else {
      // reverse assist: slow and capped
      if (this.engineOn && this.throttle > 0.05) accel -= 1.4 * this.throttle;
      if (this.brakeIn > 0.05) accel += Math.sign(-v) * 4;
      if (v > 0.2) accel -= 4;
    }
    if (c.rearBrake > 0.5) accel -= Math.sign(v) * Math.min(5.5, sp / dt);
    accel -= Math.sign(v) * (ROLL[this.surface] + 0.00038 * v * v); // rolling + air drag
    this.speed += accel * dt;
    this.accel = accel;
    if (this.speed < -1.6) this.speed = -1.6;
    if (Math.abs(this.speed) < 0.04 && drive < 0.05 && this.brakeIn < 0.05) this.speed = 0;
    if (this.parking && Math.abs(this.speed) < 0.3) this.speed = 0;

    // fuel: idle sip + throttle × rpm
    if (this.engineOn) this.fuel = Math.max(0, this.fuel - dt * (0.00005 + 0.00055 * this.throttle * (this.rpm / REDLINE)));

    // ── lean & yaw ──
    const spd = Math.abs(this.speed);
    const fwdSign = this.speed >= 0 ? 1 : -1;
    // arcade: lean allowance eases off a little at very high speed for stability
    const hiSpeedEase = sim ? 1 : 1 - 0.18 * smooth(spd, 30, 50);
    const leanAllowed = maxLean * smooth(spd, 1.2, 9) * hiSpeedEase;
    let targetLean = this.steer * leanAllowed * fwdSign;
    // wobble: a decaying weave after knocks or riding over rough ground
    this.wobblePhase += dt * (9 + spd * 0.2);
    const susp = 1 + up.suspension * 0.25;
    const rough = this.surface === 'grass' || this.surface === 'gravel' || this.surface === 'dirt' || this.surface === 'sand' ? (0.12 * smooth(spd, 4, 20)) / susp : 0;
    this.wobble = Math.max(rough, this.wobble - dt * (0.55 * susp));
    targetLean += Math.sin(this.wobblePhase) * this.wobble * 0.08;
    // spring-damper: stiffer for agile/light bikes
    const k = (sim ? 32 : 58) * roll * roll * (330 / mass);
    const damp = 2 * Math.sqrt(k) * (sim ? 0.85 : 0.95);
    this.leanVel += ((targetLean - this.lean) * k - this.leanVel * damp) * dt;
    this.lean += this.leanVel * dt;
    this.lean = THREE.MathUtils.clamp(this.lean, -maxLean - 0.06, maxLean + 0.06);

    const wb = this.rig.spec.wheelbase;
    const turnMul = (h.turn ?? 1) * (0.85 + 0.15 * sens);
    // low speed: generous kinematic steering (tight U-turns at walking pace)
    const kinAngle = this.steer * (sim ? 0.5 : 0.62) * turnMul;
    const yawKin = -(this.speed * Math.tan(kinAngle)) / wb;
    const turnAssist = sim ? 1.15 : 1.55;
    const yawLean = ((-G * Math.tan(this.lean) * turnAssist * turnMul) / Math.max(spd, 3)) * fwdSign;
    const b = smooth(spd, 2.5, 8);
    let yawTarget = THREE.MathUtils.lerp(yawKin, yawLean, b);
    // grip: the tyres can only deliver so much lateral acceleration
    const latAvail = G * (sim ? 1.0 : 1.25) * grip;
    this.gripUse = Math.abs(yawTarget * spd) / Math.max(0.1, latAvail);
    if (this.gripUse > 1) {
      yawTarget /= this.gripUse; // run wide instead of turning by magic
      this.skid = Math.max(this.skid, Math.min(1, (this.gripUse - 1) * 2));
      if (sim && this.gripUse > 1.35 && this.brakeIn > 0.5 && spd > 8) this.onLowside?.();
    }
    if (!sim && this.gripUse > 1.6 && this.brakeIn > 0.85 && spd > 14 && grip < 0.75) this.onLowside?.();
    this.skid = Math.max(0, this.skid - dt * 2.5);
    // yaw inertia: no instant direction changes
    this.yawRate += (yawTarget - this.yawRate) * Math.min(1, dt * (sim ? 8 : 10));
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
    this.impactCool = Math.max(0, this.impactCool - dt);

    const g = this.ground.resolve(this.pos, this.heading, this.hint) as BikeGroundResult;
    this.surface = g.surface ?? 'asphalt';
    if (g.hit) {
      const nx = g.nx ?? 0;
      const nz = g.nz ?? 0;
      const closing = Math.max(0, -(fx * this.speed * nx + fz * this.speed * nz));
      this.handleImpact(closing, !g.hitKind || g.hitKind === 'none' ? 'barrier' : g.hitKind, nx, nz, g.roadHeading, dt);
    }
    // colliders (buildings, trees, parked cars, NPCs)
    if (this.collide) {
      const hit = this.collide(this.pos, this.heading);
      if (hit) {
        const closing = Math.max(0, -(fx * this.speed * hit.nx + fz * this.speed * hit.nz));
        this.handleImpact(closing, hit.kind, hit.nx, hit.nz, null, dt);
      }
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
    const roughAmp = paved ? (this.surface === 'asphalt' || this.surface === 'concrete' ? 1 : 2) : 3.5;
    const bump = ((Math.sin(this.bumpPhase * 2.3) * 0.004 + Math.sin(this.bumpPhase * 6.1) * 0.0018) * roughAmp * Math.min(1, spd / 10)) / susp;
    const dive = THREE.MathUtils.clamp(accel * 0.004, -0.04, 0.025);
    const sk = 160;
    const sd = 2 * Math.sqrt(sk) * 0.55;
    this.suspVel += ((dive + bump - this.suspension) * sk - this.suspVel * sd) * dt;
    this.suspension += this.suspVel * dt;
  }

  /** Classify a hit: scrape (glance), knock (wobble + slow), or report a crash. */
  private handleImpact(closing: number, kind: string, nx: number, nz: number, roadHeading: number | null, dt: number) {
    const sim = this.tuning.preset === 'sim';
    const along = this.speed;
    const crashAt = (sim ? 6.5 : 9.5) * (kind === 'small' ? 1.6 : kind === 'fence' ? 1.3 : 1) * (1 + this.tuning.upgrades.suspension * 0.06);
    if (closing > crashAt && this.impactCool <= 0) {
      this.impactCool = 0.5;
      this.onImpact?.({ speed: closing, along, kind, nx, nz });
      return;
    }
    // glancing: scrape along, lose speed, align with the wall
    const strength = Math.min(1, closing / crashAt);
    this.speed *= 1 - Math.min(0.9, dt * (1.2 + strength * 6));
    if (closing > 1.5) {
      this.speed *= 1 - Math.min(0.5, strength * 0.4);
      this.wobble = Math.min(1, this.wobble + strength * 0.6);
      if (this.impactCool <= 0) {
        this.impactCool = 0.35;
        this.onImpact?.({ speed: closing, along, kind: 'knock:' + kind, nx, nz });
      }
    }
    // tangent of the wall: perpendicular to the normal
    const wallHeading = roadHeading ?? Math.atan2(nz, -nx);
    let d = wrapAngle(wallHeading - this.heading);
    if (Math.abs(d) > Math.PI / 2) d = wrapAngle(d + Math.PI);
    this.heading += d * Math.min(1, dt * 2.5);
    this.yawRate *= 1 - Math.min(1, dt * 4);
    this.wallHit = 0.35;
  }

  /** Automatic gearbox: same drivetrain, shifts chosen for you. */
  private autoShift(sp: number) {
    if (this.shiftTimer > 0 || !this.engineOn) return;
    const g = this.autoGear;
    const now = this.wheelRpm(sp) * this.ratios[g];
    const upAt = 2900 + this.throttle * 2300;
    if (g < 6 && now > upAt && this.throttle > 0.08) {
      this.autoGear++;
      this.shiftTimer = 0.4;
      this.shiftCut = 0.1;
      this.onShift?.(this.autoGear, true);
    } else if (g > 1) {
      const lower = this.wheelRpm(sp) * this.ratios[g - 1];
      const kick = this.throttle > 0.85 && lower < 4700;
      if ((now < 1650 || kick) && lower < 5000) {
        this.autoGear--;
        this.shiftTimer = 0.4;
        this.onShift?.(this.autoGear, false);
      }
    }
    if (sp < 0.5 && this.throttle < 0.05) this.autoGear = 1;
  }

  /** Gear to show on the HUD. */
  get gearLabel(): number | 'N' | 'R' {
    if (this.tuning.gearbox === 'manual') return this.gear === 0 ? 'N' : this.gear === -1 ? 'R' : this.gear;
    if (!this.engineOn) return 'N';
    if (this.speed < -0.1) return 'R';
    if (this.kmh < 1 && this.throttle < 0.05) return 'N';
    return this.autoGear;
  }

  /** Current gear number for audio (-1 R, 0 N, 1..6). */
  get gearNum() {
    const l = this.gearLabel;
    return l === 'N' ? 0 : l === 'R' ? -1 : l;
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
