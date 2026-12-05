// In-world markers and small effects, all cheap: road charms (instanced),
// course cones (instanced), gate arches, the objective beacon, and a pooled
// puff system for dust (crashes) and engine smoke (damaged bikes).
import * as THREE from 'three';
import type { ActivityDef, SecretDef, Gate } from '../world/maps/types';
import { VC_MAT } from '../style/lowpoly';
import { painted } from '../style/lowpoly';

const ARCH_MAT = new THREE.MeshBasicMaterial({ color: '#ffcf5a', transparent: true, opacity: 0.85, toneMapped: false, depthWrite: false });
const ARCH_NEXT_MAT = new THREE.MeshBasicMaterial({ color: '#7dff8a', transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false });
const BEACON_MAT = new THREE.MeshBasicMaterial({ color: '#ffd36b', transparent: true, opacity: 0.32, toneMapped: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
const CHARM_MAT = new THREE.MeshBasicMaterial({ color: '#ffd36b', toneMapped: false });

/** Soft round sprite for dust / smoke puffs. */
function puffTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function archGeometry(hw: number) {
  const g = new THREE.TorusGeometry(hw, 0.22, 4, 18, Math.PI);
  return g;
}

export class WorldFx {
  group = new THREE.Group();
  private charms: THREE.InstancedMesh | null = null;
  private charmIds: string[] = [];
  private charmHidden = new Set<number>();
  private charmPos: THREE.Vector3[] = [];
  private cones: THREE.InstancedMesh | null = null;
  private conePos: { x: number; y: number; z: number; course: string; knocked: number; tilt: number }[] = [];
  private starts = new Map<string, THREE.Mesh>();
  private nextArch: THREE.Mesh;
  private beacon: THREE.Mesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  private puffs: THREE.Points;
  private puffData: { life: number; vx: number; vy: number; vz: number }[] = [];
  private puffI = 0;

  constructor(secrets: SecretDef[], collected: string[], activities: ActivityDef[], heightAt: (x: number, z: number) => number) {
    // road charms: a little spinning gold octahedron on a soft glow
    if (secrets.length) {
      const g = new THREE.OctahedronGeometry(0.32, 0);
      this.charms = new THREE.InstancedMesh(g, CHARM_MAT, secrets.length);
      secrets.forEach((s, i) => {
        this.charmIds.push(s.id);
        const y = Math.max(s.y, heightAt(s.x, s.z));
        this.charmPos.push(new THREE.Vector3(s.x, y + 1.0, s.z));
        if (collected.includes(s.id)) this.charmHidden.add(i);
      });
      this.charms.frustumCulled = false;
      this.group.add(this.charms);
    }
    // cones for handling courses
    const cones: { x: number; z: number; course: string }[] = [];
    for (const a of activities) if (a.kind === 'course' && a.cones) for (const c of a.cones) cones.push({ ...c, course: a.id });
    if (cones.length) {
      const cg = painted(new THREE.ConeGeometry(0.28, 0.75, 6).translate(0, 0.375, 0), '#ff7a2f');
      this.cones = new THREE.InstancedMesh(cg, VC_MAT, cones.length);
      this.cones.castShadow = true;
      this.conePos = cones.map((c) => ({ x: c.x, y: heightAt(c.x, c.z), z: c.z, course: c.course, knocked: 0, tilt: 0 }));
      this.group.add(this.cones);
      this.placeCones();
    }
    // start arches (one mesh per course; a handful per map)
    for (const a of activities) {
      if (a.kind !== 'course') continue;
      const mesh = new THREE.Mesh(archGeometry(a.start.hw), ARCH_MAT);
      this.placeArch(mesh, a.start);
      this.starts.set(a.id, mesh);
      this.group.add(mesh);
    }
    this.nextArch = new THREE.Mesh(archGeometry(6), ARCH_NEXT_MAT);
    this.nextArch.visible = false;
    this.group.add(this.nextArch);
    this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 60, 12, 1, true).translate(0, 30, 0), BEACON_MAT);
    this.beacon.visible = false;
    this.beacon.frustumCulled = false;
    this.group.add(this.beacon);
    // puffs
    const N = 64;
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3).fill(-9999), 3));
    this.puffs = new THREE.Points(pg, new THREE.PointsMaterial({ color: '#d8cfc0', size: 1.6, map: puffTexture(), transparent: true, opacity: 0.6, depthWrite: false, sizeAttenuation: true }));
    this.puffs.frustumCulled = false;
    for (let i = 0; i < N; i++) this.puffData.push({ life: 0, vx: 0, vy: 0, vz: 0 });
    this.group.add(this.puffs);
  }

  private placeArch(mesh: THREE.Mesh, g: Gate) {
    const s = g.hw / ((mesh.geometry as THREE.TorusGeometry).parameters.radius || 1);
    mesh.position.set(g.x, g.y, g.z);
    // torus lies in its local XY plane: rotate so the arch spans across the road
    mesh.rotation.set(0, g.heading, 0);
    mesh.scale.setScalar(s);
  }

  private placeCones() {
    if (!this.cones) return;
    this.conePos.forEach((c, i) => {
      this.e.set(c.tilt, 0, 0);
      this.q.setFromEuler(this.e);
      this.m.compose(this.v.set(c.x, c.y + 0.05, c.z), this.q, this.one);
      this.cones!.setMatrixAt(i, this.m);
    });
    this.cones.instanceMatrix.needsUpdate = true;
  }

  knockCone(course: string, index: number) {
    const list = this.conePos.filter((c) => c.course === course);
    const c = list[index];
    if (c) c.knocked = 1;
  }
  resetCones(course: string) {
    for (const c of this.conePos) if (c.course === course) c.knocked = c.tilt = 0;
    this.placeCones();
  }

  /** Nearest uncollected charm within r of p → its secret id. */
  pickCharm(p: THREE.Vector3, r: number): string | null {
    for (let i = 0; i < this.charmPos.length; i++) {
      if (this.charmHidden.has(i)) continue;
      const c = this.charmPos[i];
      if ((c.x - p.x) ** 2 + (c.z - p.z) ** 2 < r * r && Math.abs(c.y - 1 - p.y) < 3) {
        this.charmHidden.add(i);
        return this.charmIds[i];
      }
    }
    return null;
  }
  charmPositions() {
    return this.charmPos.filter((_, i) => !this.charmHidden.has(i));
  }

  setRunning(courseId: string | null, next: Gate | null) {
    for (const m of this.starts.values()) m.visible = courseId === null;
    if (next) {
      this.nextArch.visible = true;
      this.placeArch(this.nextArch, next);
    } else this.nextArch.visible = false;
  }

  setBeacon(p: { x: number; y: number; z: number } | null) {
    this.beacon.visible = !!p;
    if (p) this.beacon.position.set(p.x, p.y, p.z);
  }

  puff(x: number, y: number, z: number, n = 6, color?: string, spread = 1.5) {
    const pos = this.puffs.geometry.attributes.position as THREE.BufferAttribute;
    if (color) (this.puffs.material as THREE.PointsMaterial).color.set(color);
    for (let k = 0; k < n; k++) {
      const i = this.puffI++ % this.puffData.length;
      pos.setXYZ(i, x + (Math.random() - 0.5) * 0.6, y, z + (Math.random() - 0.5) * 0.6);
      const d = this.puffData[i];
      d.life = 1.1 + Math.random() * 0.6;
      d.vx = (Math.random() - 0.5) * spread;
      d.vy = 0.6 + Math.random() * 1.2;
      d.vz = (Math.random() - 0.5) * spread;
    }
    pos.needsUpdate = true;
  }

  update(dt: number, t: number, focus: THREE.Vector3) {
    if (this.charms) {
      for (let i = 0; i < this.charmPos.length; i++) {
        const c = this.charmPos[i];
        const hidden = this.charmHidden.has(i) || (c.x - focus.x) ** 2 + (c.z - focus.z) ** 2 > 400 * 400;
        this.e.set(0, t * 2 + i, 0);
        this.q.setFromEuler(this.e);
        this.m.compose(this.v.set(c.x, c.y + Math.sin(t * 2.4 + i) * 0.18, c.z), this.q, hidden ? this.v.clone().setScalar(0) : this.one);
        this.charms.setMatrixAt(i, this.m);
      }
      this.charms.instanceMatrix.needsUpdate = true;
    }
    if (this.cones) {
      let dirty = false;
      for (const c of this.conePos) {
        if (c.knocked && c.tilt < 1.45) {
          c.tilt = Math.min(1.45, c.tilt + dt * 6);
          dirty = true;
        }
      }
      if (dirty) this.placeCones();
    }
    if (this.beacon.visible) (this.beacon.material as THREE.MeshBasicMaterial).opacity = 0.22 + Math.sin(t * 3) * 0.08;
    // puffs
    const pos = this.puffs.geometry.attributes.position as THREE.BufferAttribute;
    let any = false;
    for (let i = 0; i < this.puffData.length; i++) {
      const d = this.puffData[i];
      if (d.life <= 0) continue;
      any = true;
      d.life -= dt;
      if (d.life <= 0) {
        pos.setXYZ(i, 0, -9999, 0);
        continue;
      }
      pos.setXYZ(i, pos.getX(i) + d.vx * dt, pos.getY(i) + d.vy * dt, pos.getZ(i) + d.vz * dt);
    }
    if (any) pos.needsUpdate = true;
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh || (o as THREE.Points).isPoints) m.geometry?.dispose();
    });
    const pm = this.puffs.material as THREE.PointsMaterial;
    pm.map?.dispose();
    pm.dispose();
  }
}
