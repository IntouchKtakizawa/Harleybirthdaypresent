// Third-person on-foot controller. Fixed 120 Hz substeps (same accumulator as
// BikeController) with interpolated rendering through `drawPos` /
// `drawHeading`. Drives a PlayerCharacter (position, facing, animation).
//
// Movement rules:
// - camera-relative stick, accel / decel (never instant), body turns smoothly
//   toward the direction of travel; walk 1.6 m/s, sprint 5 m/s
// - jump ≈ 1.1 m, coyote time + jump buffer
// - steps up to 0.45 m (curbs, verges); sustained rises steeper than
//   0.6 m per 0.5 m are walls; very steep ground makes you slide
// - `blocked(x, z)` (water / map edge) is a wall: that axis is reverted
// - solid colliders via `env.collide(p, r)` (2 passes after moving)
// - feet never end a step below `heightAt(x, z)`
import * as THREE from 'three';
import type { PlayerCharacter, CharMode } from './Character';

export interface WalkEnv {
  /** Ground surface height under (x,z): roads, pads, terrain, interior floors. */
  heightAt(x: number, z: number): number;
  /** Push p.x/p.z out of solid colliders (circles + oriented boxes); true if it hit something. */
  collide(p: THREE.Vector3, r: number): boolean;
  /** Water / beyond the map edge: can't walk there. */
  blocked(x: number, z: number): boolean;
}

export interface WalkInput {
  /** Camera-relative stick, -1..1. moveZ = forward, moveX = right. */
  moveX: number;
  moveZ: number;
  sprint: boolean;
  /** True on the frame the jump button was pressed (edge). */
  jump: boolean;
  /** Camera yaw: the camera looks along (sin yaw, 0, cos yaw). */
  camYaw: number;
}

/** Lets the game play mount / dismount / interact / sit through the Walker. */
export interface AnimOverride {
  mode: CharMode;
  t?: number;
  side?: -1 | 1;
}

const FIXED = 1 / 120;
const G = 20; // gamey gravity: snappy jumps
const JUMP_H = 1.1;
const JUMP_V = Math.sqrt(2 * G * JUMP_H);
const WALK = 1.6;
const RUN = 5.0;
const ACCEL = 9; // m/s² on the ground
const DECEL = 12;
const AIR_ACCEL = 3;
const TURN_RATE = 11; // 1/s exponential approach of the body heading
const TURN_MAX = 10; // rad/s cap
const STEP_UP = 0.45;
const AIR_STEP = 0.3;
const STEP_DOWN = 0.45;
const STEEP_RISE = 0.6; // per PROBE metres
const PROBE = 0.5;
const SLIDE_SLOPE = 1.25; // tan ≈ 51°: ground steeper than this slides you off
const COYOTE = 0.12;
const JUMP_BUFFER = 0.12;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Walker {
  /** Simulation position (feet). Use `drawPos` for rendering / the camera. */
  pos = new THREE.Vector3();
  heading = 0;
  /** x/z = horizontal velocity, y = vertical speed. */
  vel = new THREE.Vector3();
  grounded = true;
  sprinting = false;
  /** True while sliding down ground that is too steep to stand on. */
  sliding = false;
  /** Interpolated position / heading for rendering (updated every frame). */
  drawPos = new THREE.Vector3();
  drawHeading = 0;
  /** Collision radius (m). */
  radius = 0.35;
  /** Ignore movement input (gravity still applies). */
  frozen = false;
  /** When set, the character plays this instead of locomotion and input is ignored. */
  animOverride: AnimOverride | null = null;
  /** Current animation mode sent to the character. */
  mode: CharMode = 'idle';

  /** Fired on each foot contact while walking / running. */
  footstep?: (run: boolean) => void;
  /** Fired when landing from a jump or fall (impact speed in m/s). */
  onLand?: (impact: number) => void;

  private acc = 0;
  private prevPos = new THREE.Vector3();
  private prevHeading = 0;
  private airTime = 0;
  private jumpBuf = 0;
  private jumped = false;
  private landTimer = 0;
  private stepCount = 0;
  private gradX = 0;
  private gradZ = 0;
  private wish = new THREE.Vector3();
  private tmp = new THREE.Vector3();

  constructor(public env: WalkEnv, public character: PlayerCharacter) {
    character.onFootstep = () => {
      if (this.grounded && !this.animOverride && (this.mode === 'walk' || this.mode === 'run')) this.footstep?.(this.mode === 'run');
    };
  }

  /** Horizontal speed (m/s). */
  get speed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  place(pos: THREE.Vector3, heading: number) {
    this.pos.copy(pos);
    const h = this.env.heightAt(pos.x, pos.z);
    if (this.pos.y < h || this.pos.y - h < 0.15) this.pos.y = h;
    this.grounded = this.pos.y - h < 0.05;
    this.heading = heading;
    this.vel.set(0, 0, 0);
    this.acc = 0;
    this.airTime = 0;
    this.jumpBuf = 0;
    this.jumped = false;
    this.landTimer = 0;
    this.sliding = false;
    this.prevPos.copy(this.pos);
    this.prevHeading = heading;
    this.drawPos.copy(this.pos);
    this.drawHeading = heading;
    this.character.root.position.copy(this.pos);
    this.character.root.rotation.set(0, heading, 0);
  }

  update(dt: number, input: WalkInput) {
    if (dt <= 0) return;
    if (input.jump && !this.frozen && !this.animOverride) this.jumpBuf = JUMP_BUFFER;

    // camera-relative wish direction (forward = camera look, right = (-cos, 0, sin))
    const ctl = !this.frozen && !this.animOverride;
    let mx = ctl ? input.moveX : 0;
    let mz = ctl ? input.moveZ : 0;
    const ml = Math.hypot(mx, mz);
    if (ml > 1) {
      mx /= ml;
      mz /= ml;
    }
    const sy = Math.sin(input.camYaw);
    const cy = Math.cos(input.camYaw);
    this.wish.set(sy * mz - cy * mx, 0, cy * mz + sy * mx);
    const wishLen = Math.min(1, this.wish.length());
    this.sprinting = ctl && input.sprint && wishLen > 0.1;

    // fixed substeps
    this.acc += Math.min(dt, 0.1);
    let steps = 0;
    while (this.acc >= FIXED && steps < 12) {
      this.prevPos.copy(this.pos);
      this.prevHeading = this.heading;
      this.step(FIXED, wishLen);
      this.acc -= FIXED;
      steps++;
    }
    if (steps >= 12) this.acc = 0;

    // interpolate for rendering
    const a = this.acc / FIXED;
    this.drawPos.lerpVectors(this.prevPos, this.pos, a);
    this.drawHeading = this.prevHeading + wrap(this.heading - this.prevHeading) * a;

    // animation
    const sp = this.speed;
    let mode: CharMode;
    if (this.animOverride) mode = this.animOverride.mode;
    else if (!this.grounded) mode = this.jumped && this.vel.y > -2 ? 'jump' : 'fall';
    else if (this.sliding && sp > 1.5) mode = 'fall';
    else if (this.landTimer > 0) mode = 'land';
    else if (sp < 0.12) mode = 'idle';
    else mode = this.sprinting && sp > 2.6 ? 'run' : 'walk';
    this.mode = mode;

    const root = this.character.root;
    root.position.copy(this.drawPos);
    root.rotation.set(0, this.drawHeading, 0);
    const o = this.animOverride;
    this.character.update(dt, { mode, speed: this.grounded ? sp : 0, t: o?.t, side: o?.side });
  }

  private step(dt: number, wishLen: number) {
    const env = this.env;
    const p = this.pos;
    const v = this.vel;

    this.jumpBuf = Math.max(0, this.jumpBuf - dt);
    if (this.landTimer > 0) this.landTimer -= dt;

    // ── slope (rationed: 30 Hz) ──
    // Both one-sided differences must agree, so a curb or wall next to us (flat
    // on one side, a step on the other) never reads as a slope.
    if (this.grounded && (this.stepCount++ & 3) === 0) {
      const d = 0.25;
      const h0 = env.heightAt(p.x, p.z);
      const g = (lo: number, hi: number) => {
        const a = (h0 - lo) / d;
        const b = (hi - h0) / d;
        return a * b <= 0 ? 0 : Math.sign(a) * Math.min(Math.abs(a), Math.abs(b));
      };
      this.gradX = g(env.heightAt(p.x - d, p.z), env.heightAt(p.x + d, p.z));
      this.gradZ = g(env.heightAt(p.x, p.z - d), env.heightAt(p.x, p.z + d));
    }
    const slope = Math.hypot(this.gradX, this.gradZ);
    this.sliding = this.grounded && slope > SLIDE_SLOPE;

    // ── horizontal velocity: approach the wished velocity ──
    let target = wishLen * (this.sprinting ? RUN : WALK);
    if (this.landTimer > 0) target *= 0.35;
    const k0 = wishLen > 1e-4 ? target / wishLen : 0; // wish has length wishLen
    const tx = this.wish.x * k0;
    const tz = this.wish.z * k0;
    let rate: number;
    if (!this.grounded) rate = AIR_ACCEL;
    else if (this.sliding) rate = AIR_ACCEL * 0.6;
    else rate = target > 0.05 ? ACCEL * (this.sprinting ? 1.2 : 1) : DECEL;
    const dvx = tx - v.x;
    const dvz = tz - v.z;
    const dl = Math.hypot(dvx, dvz);
    const maxDv = rate * dt;
    // in the air, don't brake momentum when there is no input
    if (dl > 1e-6 && (this.grounded || target > 0.05)) {
      const k = Math.min(1, maxDv / dl);
      v.x += dvx * k;
      v.z += dvz * k;
    }
    if (this.sliding) {
      // slide down the fall line
      const s = Math.sin(Math.atan(slope)) * G * 0.85;
      v.x -= (this.gradX / slope) * s * dt;
      v.z -= (this.gradZ / slope) * s * dt;
    }

    // ── body heading: turn toward the direction of travel ──
    const sp = Math.hypot(v.x, v.z);
    if (!this.sliding && (sp > 0.25 || (this.grounded && target > 0.05))) {
      const want = sp > 0.25 ? Math.atan2(v.x, v.z) : Math.atan2(this.wish.x, this.wish.z);
      const d = wrap(want - this.heading);
      const turn = THREE.MathUtils.clamp(d * (1 - Math.exp(-TURN_RATE * dt)), -TURN_MAX * dt, TURN_MAX * dt);
      this.heading = wrap(this.heading + turn);
    }

    // While an override plays (mount / sit / interact) the root is pinned where
    // the game placed it: no horizontal motion and no collider push-out (the
    // mount spot / bench are usually inside a collider). Gravity still applies.
    if (this.animOverride) {
      v.x = v.z = 0;
      this.verticalStep(dt);
      return;
    }

    // ── move per axis (a blocked axis is reverted so we slide along walls) ──
    if (v.x !== 0) {
      const nx = p.x + v.x * dt;
      if (this.canMove(nx, p.z, Math.abs(v.x * dt), v.x, 0)) p.x = nx;
      else v.x = 0;
    }
    if (v.z !== 0) {
      const nz = p.z + v.z * dt;
      if (this.canMove(p.x, nz, Math.abs(v.z * dt), 0, v.z)) p.z = nz;
      else v.z = 0;
    }

    // ── solid colliders: two passes, then kill velocity into the push ──
    const bx = p.x;
    const bz = p.z;
    let hit = env.collide(p, this.radius);
    hit = env.collide(p, this.radius) || hit;
    if (hit) {
      if (env.blocked(p.x, p.z)) {
        p.x = this.prevPos.x;
        p.z = this.prevPos.z;
        v.x = v.z = 0;
      } else {
        const px = p.x - bx;
        const pz = p.z - bz;
        const pl = Math.hypot(px, pz);
        if (pl > 1e-6) {
          const nx = px / pl;
          const nz = pz / pl;
          const into = v.x * nx + v.z * nz;
          if (into < 0) {
            v.x -= into * nx;
            v.z -= into * nz;
          }
        }
      }
    }

    this.verticalStep(dt);
  }

  private verticalStep(dt: number) {
    const env = this.env;
    const p = this.pos;
    const v = this.vel;
    // ── vertical ──
    const ground = env.heightAt(p.x, p.z);
    if (this.grounded) {
      if (this.jumpBuf > 0 && !this.sliding) {
        this.jump();
      } else if (p.y - ground <= STEP_DOWN && v.y <= 0) {
        p.y = ground; // stick to slopes and step down curbs
        v.y = 0;
        this.airTime = 0;
      } else {
        this.grounded = false; // walked off a ledge
        this.airTime = 0;
      }
    } else if (this.jumpBuf > 0 && !this.jumped && this.airTime < COYOTE) {
      this.jump(); // coyote time
    }
    if (!this.grounded) {
      this.airTime += dt;
      v.y -= G * dt;
      p.y += v.y * dt;
      if (p.y <= ground && v.y <= 0) {
        const impact = -v.y;
        p.y = ground;
        v.y = 0;
        this.grounded = true;
        this.jumped = false;
        this.stepCount = 0; // re-sample the slope right away
        if (this.airTime > 0.25 || impact > 4) {
          this.landTimer = 0.1 + Math.min(0.2, Math.max(0, impact - 4) * 0.03);
          this.onLand?.(impact);
        }
        this.airTime = 0;
      }
    }
    // never end a step below the ground
    if (p.y < ground) p.y = ground;
  }

  private jump() {
    this.vel.y = JUMP_V;
    this.grounded = false;
    this.jumped = true;
    this.jumpBuf = 0;
    this.landTimer = 0;
  }

  /** Can the feet move to (nx,nz)? Handles water/edge, step-up limit and steep rises. */
  private canMove(nx: number, nz: number, dist: number, dx: number, dz: number) {
    const env = this.env;
    if (env.blocked(nx, nz)) return false;
    const h = env.heightAt(nx, nz);
    const rise = h - this.pos.y;
    if (rise <= 0.002) return true;
    if (!this.grounded) return rise <= AIR_STEP;
    if (rise > STEP_UP) return false;
    // locally steep: a curb (fine) or a steep slope / wall (blocked)? probe ahead
    if (rise / Math.max(dist, 1e-4) > 1.2) {
      const l = Math.hypot(dx, dz) || 1;
      const t = this.tmp.set(this.pos.x + (dx / l) * PROBE, 0, this.pos.z + (dz / l) * PROBE);
      if (env.heightAt(t.x, t.z) - this.pos.y > STEEP_RISE) return false;
    }
    return true;
  }
}
