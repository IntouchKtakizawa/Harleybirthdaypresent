import * as THREE from 'three';
import type { BikeController } from './physics/BikeController';
import type { Track } from './world/Track';
import { save } from './save';

export type CamMode = 'chase' | 'cinematic' | 'first' | 'orbit' | 'walk' | 'photo';
export const RIDE_CAMS: CamMode[] = ['chase', 'cinematic', 'first'];
export const CAM_LABEL: Record<CamMode, string> = {
  chase: 'Chase',
  cinematic: 'Cinematic',
  first: 'Rider view',
  orbit: 'Orbit',
  walk: 'Walk',
  photo: 'Photo',
};

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();

export class CameraRig {
  mode: CamMode = 'orbit';
  target = new THREE.Vector3();
  orbitYaw = 0.6;
  orbitPitch = 0.18;
  orbitDist = 6;
  orbitAuto = 0.12;
  private cinePos = new THREE.Vector3();
  private cineTimer = 0;
  private lookAt = new THREE.Vector3();
  private shake = 0;
  walkYaw = Math.PI;
  walkPitch = 0;
  walkPos = new THREE.Vector3(0, 1.7, -8);
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null;
  floorAt: (x: number, z: number) => number = () => 0;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  fovBase = 60;
  roll = 0;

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
        }
      },
      { passive: true },
    );
  }

  setMode(m: CamMode) {
    this.mode = m;
    this.cineTimer = 0;
  }

  /** Riding cameras. */
  updateRide(dt: number, bike: BikeController, track: Track | null, keys: Set<string>) {
    const cam = this.camera;
    const sp = Math.abs(bike.speed);
    const fwd = tmp.set(Math.sin(bike.heading), 0, Math.cos(bike.heading));
    const k = 1 - Math.exp(-dt * 6);
    let fov = this.fovBase;
    if (this.mode === 'chase') {
      const dist = 5.4 + Math.min(sp, 50) * 0.035;
      const height = 1.9 + Math.min(sp, 50) * 0.008;
      const desired = tmp2.copy(bike.pos).addScaledVector(fwd, -dist).add(new THREE.Vector3(0, height, 0));
      if (bike.speed < -0.2) desired.copy(bike.pos).addScaledVector(fwd, -dist * 0.9).setY(bike.pos.y + height);
      cam.position.lerp(desired, 1 - Math.exp(-dt * (4 + sp * 0.04)));
      const ground = this.floorAt(cam.position.x, cam.position.z);
      if (cam.position.y < ground + 0.6) cam.position.y = ground + 0.6;
      const look = new THREE.Vector3().copy(bike.pos).addScaledVector(fwd, 2.5 + sp * 0.05).add(new THREE.Vector3(0, 1.0, 0));
      this.lookAt.lerp(look, k * 1.6);
      cam.lookAt(this.lookAt);
      this.roll += (bike.lean * 0.25 - this.roll) * k;
      cam.rotateZ(-this.roll);
      fov += Math.min(sp, 55) * 0.33;
    } else if (this.mode === 'first') {
      const head = new THREE.Vector3();
      bike.rig.riderSeat.getWorldPosition(head);
      head.y += 0.82;
      head.addScaledVector(fwd, 0.15);
      cam.position.copy(head);
      const look = head.clone().addScaledVector(fwd, 10);
      look.y -= 0.9;
      cam.lookAt(look);
      cam.rotateZ(-bike.lean * 0.85);
      fov += 6 + Math.min(sp, 55) * 0.2;
    } else if (this.mode === 'cinematic') {
      this.cineTimer -= dt;
      const d = cam.position.distanceTo(bike.pos);
      const behind = tmp2.copy(cam.position).sub(bike.pos).dot(fwd) < -8;
      if (this.cineTimer <= 0 || d > 75 || (behind && d > 30)) {
        this.cineTimer = 5 + Math.random() * 3;
        if (track) {
          const frac = bike.hint.i / track.count + (18 + sp * 1.4) / track.length;
          const f = track.frameAt(frac);
          const side = Math.random() < 0.5 ? -1 : 1;
          const lat = side * (track.halfWidth + 3 + Math.random() * 6);
          this.cinePos.set(f.p.x + f.r.x * lat, f.p.y + 1.2 + Math.random() * 4, f.p.z + f.r.z * lat);
        } else {
          this.cinePos.copy(bike.pos).addScaledVector(fwd, 12).add(new THREE.Vector3((Math.random() - 0.5) * 8, 1.5, 0));
        }
      }
      cam.position.lerp(this.cinePos, 1 - Math.exp(-dt * 20));
      this.lookAt.lerp(tmp2.copy(bike.pos).add(new THREE.Vector3(0, 0.9, 0)), k * 2);
      cam.lookAt(this.lookAt);
      fov = 38 + Math.min(1, d / 60) * -12;
      fov = Math.max(24, fov);
    }
    // high speed shake
    if (save.settings.cameraShake && this.mode !== 'cinematic') {
      this.shake = Math.max(0, (sp - 28) / 30) * 0.012 + bike.wallHit * 0.05;
      cam.position.x += (Math.random() - 0.5) * this.shake;
      cam.position.y += (Math.random() - 0.5) * this.shake;
    }
    cam.fov += (fov - cam.fov) * k;
    cam.updateProjectionMatrix();
  }

  updateOrbit(dt: number) {
    const cam = this.camera;
    this.orbitYaw += this.orbitAuto * dt;
    const p = tmp.set(
      Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
      Math.sin(this.orbitPitch) * this.orbitDist,
      Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
    ).add(this.target);
    const floor = this.floorAt(p.x, p.z) + 0.3;
    if (p.y < floor) p.y = floor;
    cam.position.lerp(p, 1 - Math.exp(-dt * 5));
    this.lookAt.lerp(this.target, 1 - Math.exp(-dt * 6));
    cam.lookAt(this.lookAt);
    cam.fov += (this.fovBase - cam.fov) * Math.min(1, dt * 4);
    cam.updateProjectionMatrix();
  }

  updateWalk(dt: number, keys: Set<string>) {
    const cam = this.camera;
    const f = new THREE.Vector3(Math.sin(this.walkYaw), 0, Math.cos(this.walkYaw));
    const r = new THREE.Vector3(-f.z, 0, f.x);
    const v = new THREE.Vector3();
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
    const look = cam.position.clone().add(new THREE.Vector3(Math.sin(this.walkYaw) * Math.cos(this.walkPitch), Math.sin(this.walkPitch), Math.cos(this.walkYaw) * Math.cos(this.walkPitch)));
    cam.lookAt(look);
    cam.fov += (70 - cam.fov) * Math.min(1, dt * 4);
    cam.updateProjectionMatrix();
  }

  snapOrbit() {
    const p = new THREE.Vector3(
      Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
      Math.sin(this.orbitPitch) * this.orbitDist,
      Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
    ).add(this.target);
    this.camera.position.copy(p);
    this.lookAt.copy(this.target);
    this.camera.lookAt(this.target);
  }

  snapBehind(bike: BikeController) {
    const fwd = new THREE.Vector3(Math.sin(bike.heading), 0, Math.cos(bike.heading));
    this.camera.position.copy(bike.pos).addScaledVector(fwd, -6).add(new THREE.Vector3(0, 2.2, 0));
    this.lookAt.copy(bike.pos).add(new THREE.Vector3(0, 1, 0));
    this.camera.lookAt(this.lookAt);
  }
}
