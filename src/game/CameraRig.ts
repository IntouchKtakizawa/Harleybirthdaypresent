// Cameras: four riding modes plus orbit (garage/finale), walk and photo.
// Riding cameras use a critically damped spring and a lagged yaw so the view
// never snaps, swings or shakes; they look ahead into turns and avoid terrain.
import * as THREE from 'three';
import type { BikeController } from './physics/BikeController';
import type { Track } from './world/Track';
import { save } from './save';

export type CamMode = 'standard' | 'close' | 'cinematic' | 'first' | 'orbit' | 'walk' | 'photo';
export const RIDE_CAMS: CamMode[] = ['standard', 'close', 'cinematic', 'first'];
export const CAM_LABEL: Record<CamMode, string> = {
  standard: 'Third person',
  close: 'Close third person',
  cinematic: 'Cinematic touring',
  first: 'First person',
  orbit: 'Orbit',
  walk: 'Walk',
  photo: 'Photo',
};

/** Critically damped spring towards a target (Unity-style SmoothDamp). */
function smoothDamp(cur: THREE.Vector3, target: THREE.Vector3, vel: THREE.Vector3, smoothTime: number, dt: number) {
  const omega = 2 / Math.max(0.0001, smoothTime);
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const cx = cur.x - target.x;
  const cy = cur.y - target.y;
  const cz = cur.z - target.z;
  const tx = (vel.x + omega * cx) * dt;
  const ty = (vel.y + omega * cy) * dt;
  const tz = (vel.z + omega * cz) * dt;
  vel.set((vel.x - omega * tx) * exp, (vel.y - omega * ty) * exp, (vel.z - omega * tz) * exp);
  cur.set(target.x + (cx + tx) * exp, target.y + (cy + ty) * exp, target.z + (cz + tz) * exp);
}

const dampAngle = (a: number, b: number, rate: number, dt: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * (1 - Math.exp(-rate * dt));

export class CameraRig {
  mode: CamMode = 'orbit';
  target = new THREE.Vector3();
  orbitYaw = 0.6;
  orbitPitch = 0.18;
  orbitDist = 6;
  orbitAuto = 0.12;
  walkYaw = Math.PI;
  walkPitch = 0;
  walkPos = new THREE.Vector3(0, 1.7, -8);
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null;
  floorAt: (x: number, z: number) => number = () => 0;
  fovBase = 58;
  /** 0..1: how much the chase camera anticipates the road ahead (arcade). */
  cornerAssist = 0.3;
  /** Extra multiplier from the mouse wheel while riding. */
  zoom = 1;

  private vel = new THREE.Vector3();
  private look = new THREE.Vector3();
  private lookVel = new THREE.Vector3();
  private camYaw = 0;
  private roll = 0;
  private cinePos = new THREE.Vector3();
  private cineTimer = 0;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  // scratch vectors (no per-frame allocation)
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(public camera: THREE.PerspectiveCamera, dom: HTMLElement) {
    dom.addEventListener('pointerdown', (e) => {
      if (this.mode === 'orbit' || this.mode === 'walk' || this.mode === 'photo') {
        this.dragging = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        dom.setPointerCapture(e.pointerId);
      }
    });
    dom.addEventListener('pointerup', () => (this.dragging = false));
    dom.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      if (this.mode === 'walk') {
        this.walkYaw -= dx * 0.004;
        this.walkPitch = THREE.MathUtils.clamp(this.walkPitch - dy * 0.003, -1.2, 1.2);
      } else {
        this.orbitYaw -= dx * 0.005;
        this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.004, -0.1, 1.35);
        this.orbitAuto = 0;
      }
    });
    dom.addEventListener(
      'wheel',
      (e) => {
        if (this.mode === 'orbit' || this.mode === 'photo') {
          this.orbitDist = THREE.MathUtils.clamp(this.orbitDist * (1 + e.deltaY * 0.001), 1.6, 40);
        } else if (this.mode === 'standard' || this.mode === 'close') {
          this.zoom = THREE.MathUtils.clamp(this.zoom * (1 + e.deltaY * 0.0008), 0.7, 1.6);
        }
      },
      { passive: true },
    );
  }

  setMode(m: CamMode) {
    this.mode = m;
    this.cineTimer = 0;
  }

  /** Put a riding camera right behind the bike with no smoothing history. */
  snapBehind(bike: BikeController) {
    this.camYaw = bike.heading;
    this.vel.set(0, 0, 0);
    this.lookVel.set(0, 0, 0);
    const dir = this.v1.set(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
    this.camera.position.copy(bike.pos).addScaledVector(dir, -6).addScaledVector(this.up, 2);
    this.look.copy(bike.pos).addScaledVector(this.up, 1.1);
    this.camera.lookAt(this.look);
  }

  updateRide(dt: number, bike: BikeController, track: Track | null) {
    if (dt <= 0) return;
    const cam = this.camera;
    const bp = bike.drawPos;
    const sp = Math.abs(bike.speed);
    const head = bike.drawHeading;
    let fov = this.fovBase;

    if (this.mode === 'standard' || this.mode === 'close') {
      const close = this.mode === 'close';
      const distScale = save.settings.cameraDistance * this.zoom;
      const dist = (close ? 4.1 : 6.0) * distScale + Math.min(sp, 45) * 0.02;
      const height = (close ? 1.55 : 2.0) * Math.sqrt(distScale);
      // yaw follows the bike with gentle lag (faster at speed so corners don't swing wide)
      // corner assistance: on the road, lean the view towards where the road goes
      let targetYaw = head;
      if (track && this.cornerAssist > 0 && sp > 4) {
        const nb = track.samples[track.wrap(bike.hint.i)];
        const dir = Math.cos(Math.atan2(nb.t.x, nb.t.z) - head) >= 0 ? 1 : -1; // riding with or against the loop
        const ahead = track.samples[track.wrap(bike.hint.i + dir * Math.round((12 + sp * 0.9) / (track.length / track.count)))];
        const roadYaw = Math.atan2(ahead.p.x - nb.p.x, ahead.p.z - nb.p.z);
        const d = Math.atan2(Math.sin(roadYaw - head), Math.cos(roadYaw - head));
        if (Math.abs(d) < 1.1) targetYaw = head + d * this.cornerAssist;
      }
      this.camYaw = dampAngle(this.camYaw, targetYaw, 3.2 + sp * 0.06, dt);
      const dir = this.v1.set(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
      const desired = this.v2.copy(bp).addScaledVector(dir, -dist).addScaledVector(this.up, height);
      // terrain collision: keep the camera (and the line to the bike) above ground
      this.avoidGround(desired, bp, height);
      smoothDamp(cam.position, desired, this.vel, 0.09, dt);
      // look slightly ahead and into the turn
      const right = this.v3.set(-Math.cos(head), 0, Math.sin(head));
      const ahead = this.v2.copy(bp).addScaledVector(this.up, close ? 1.05 : 1.15);
      ahead.addScaledVector(dir, 1.5 + Math.min(sp, 40) * 0.07);
      ahead.addScaledVector(right, THREE.MathUtils.clamp(-bike.yawRate * Math.min(sp, 35) * 0.28, -3.5, 3.5));
      smoothDamp(this.look, ahead, this.lookVel, 0.12, dt);
      cam.lookAt(this.look);
      this.roll += (bike.lean * 0.12 - this.roll) * (1 - Math.exp(-dt * 4));
      cam.rotateZ(-this.roll);
      fov += Math.min(sp, 50) * 0.16;
    } else if (this.mode === 'first') {
      bike.rig.riderSeat.getWorldPosition(this.v1);
      const dir = this.v2.set(Math.sin(head), 0, Math.cos(head));
      cam.position.copy(this.v1).addScaledVector(this.up, 0.82).addScaledVector(dir, 0.18);
      const look = this.v3.copy(cam.position).addScaledVector(dir, 12);
      look.y -= 1.1;
      cam.lookAt(look);
      cam.rotateZ(-bike.lean * 0.75);
      fov += 6 + Math.min(sp, 50) * 0.12;
    } else if (this.mode === 'cinematic') {
      this.cineTimer -= dt;
      const d = cam.position.distanceTo(bp);
      if (this.cineTimer <= 0 || d > 80) {
        this.cineTimer = 6 + Math.random() * 3;
        if (track) {
          const frac = bike.hint.i / track.count + (20 + sp * 1.6) / track.length;
          const f = track.frameAt(frac);
          const side = Math.random() < 0.5 ? -1 : 1;
          const lat = side * (track.halfWidth + 4 + Math.random() * 6);
          this.cinePos.set(f.p.x + f.r.x * lat, f.p.y + 1.4 + Math.random() * 3.5, f.p.z + f.r.z * lat);
          const gy = this.floorAt(this.cinePos.x, this.cinePos.z) + 1;
          if (this.cinePos.y < gy) this.cinePos.y = gy;
        } else {
          const dir = this.v1.set(Math.sin(head), 0, Math.cos(head));
          this.cinePos.copy(bp).addScaledVector(dir, 12).add(this.v2.set((Math.random() - 0.5) * 8, 1.6, 0));
        }
        cam.position.copy(this.cinePos);
        this.look.copy(bp).addScaledVector(this.up, 0.9);
        this.lookVel.set(0, 0, 0);
      }
      smoothDamp(this.look, this.v1.copy(bp).addScaledVector(this.up, 0.9), this.lookVel, 0.15, dt);
      cam.lookAt(this.look);
      fov = Math.max(26, 40 - Math.min(1, d / 60) * 12);
    }
    if (save.settings.cameraShake && this.mode !== 'cinematic') {
      const s = Math.max(0, (sp - 35) / 40) * 0.006 + bike.wallHit * 0.02;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
    }
    cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 3));
    cam.updateProjectionMatrix();
  }

  /** Raise the camera if it (or the line from the bike to it) would cut into terrain. */
  private avoidGround(desired: THREE.Vector3, bp: THREE.Vector3, height: number) {
    let lift = 0;
    for (let i = 1; i <= 4; i++) {
      const t = i / 4;
      const x = bp.x + (desired.x - bp.x) * t;
      const z = bp.z + (desired.z - bp.z) * t;
      const lineY = bp.y + 1 + (desired.y - bp.y - 1) * t;
      const g = this.floorAt(x, z) + 0.7;
      if (g > lineY) lift = Math.max(lift, (g - lineY) / t);
    }
    desired.y += Math.min(lift, height * 3);
  }

  updateOrbit(dt: number) {
    const cam = this.camera;
    this.orbitYaw += this.orbitAuto * dt;
    const p = this.v1
      .set(
        Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
        Math.sin(this.orbitPitch) * this.orbitDist,
        Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
      )
      .add(this.target);
    const floor = this.floorAt(p.x, p.z) + 0.3;
    if (p.y < floor) p.y = floor;
    smoothDamp(cam.position, p, this.vel, 0.25, dt);
    smoothDamp(this.look, this.target, this.lookVel, 0.2, dt);
    cam.lookAt(this.look);
    cam.fov += (this.fovBase - cam.fov) * Math.min(1, dt * 4);
    cam.updateProjectionMatrix();
  }

  updateWalk(dt: number, keys: Set<string>) {
    const cam = this.camera;
    const f = this.v1.set(Math.sin(this.walkYaw), 0, Math.cos(this.walkYaw));
    const r = this.v2.set(-f.z, 0, f.x);
    const v = this.v3.set(0, 0, 0);
    if (keys.has('KeyW') || keys.has('ArrowUp')) v.add(f);
    if (keys.has('KeyS') || keys.has('ArrowDown')) v.sub(f);
    if (keys.has('KeyD') || keys.has('ArrowRight')) v.add(r);
    if (keys.has('KeyA') || keys.has('ArrowLeft')) v.sub(r);
    if (v.lengthSq() > 0) v.normalize().multiplyScalar(4.2 * dt * (keys.has('ShiftLeft') ? 2 : 1));
    this.walkPos.add(v);
    if (this.bounds) {
      this.walkPos.x = THREE.MathUtils.clamp(this.walkPos.x, this.bounds.minX, this.bounds.maxX);
      this.walkPos.z = THREE.MathUtils.clamp(this.walkPos.z, this.bounds.minZ, this.bounds.maxZ);
    }
    cam.position.lerp(this.walkPos, 1 - Math.exp(-dt * 10));
    const look = this.v1.copy(cam.position).add(this.v2.set(Math.sin(this.walkYaw) * Math.cos(this.walkPitch), Math.sin(this.walkPitch), Math.cos(this.walkYaw) * Math.cos(this.walkPitch)));
    cam.lookAt(look);
    cam.fov += (70 - cam.fov) * Math.min(1, dt * 4);
    cam.updateProjectionMatrix();
  }

  snapOrbit() {
    const p = this.v1
      .set(
        Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
        Math.sin(this.orbitPitch) * this.orbitDist,
        Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
      )
      .add(this.target);
    this.camera.position.copy(p);
    this.vel.set(0, 0, 0);
    this.lookVel.set(0, 0, 0);
    this.look.copy(this.target);
    this.camera.lookAt(this.target);
  }
}
