// Lightweight road traffic: instanced cars (2 draw calls for all of them) that
// drive on the left, follow the road, slow down behind the player and each
// other, and report themselves as moving obstacles for collisions.
import * as THREE from 'three';
import type { Track } from '../world/Track';
import type { TrafficDef } from '../world/maps/types';
import { carTpls } from '../world/lowpoly/kit';
import { tplGeometry } from '../world/lowpoly/batch';
import { VC_MAT, GLOW_MAT } from '../style/lowpoly';

interface Car {
  track: number;
  s: number; // arc position (m)
  dir: 1 | -1; // +1 travels with the track direction (left lane), -1 against (right lane)
  speed: number;
  cruise: number;
  pos: THREE.Vector3;
  heading: number;
}

const COLORS = ['#e05a4f', '#f6f3ea', '#5b8fd9', '#3a3a42', '#f2c14e', '#9fd3f0', '#7fbf6a', '#c7b8e0', '#ffffff', '#d9634f'];

export class Traffic {
  group = new THREE.Group();
  cars: Car[] = [];
  private body: THREE.InstancedMesh;
  private lights: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3(1, 1, 1);
  private up = new THREE.Vector3(0, 1, 0);
  private obs: { pos: THREE.Vector3; radius: number; heading: number; speed: number }[] = [];

  constructor(
    public tracks: Track[],
    defs: TrafficDef[],
  ) {
    let n = 0;
    for (const d of defs) n += d.count;
    const tplBody = carTpls('#ffffff');
    const bodyGeo = tplGeometry(tplBody.body);
    const lightGeo = tplGeometry(tplBody.glow);
    this.body = new THREE.InstancedMesh(bodyGeo, VC_MAT, Math.max(1, n));
    this.lights = new THREE.InstancedMesh(lightGeo, GLOW_MAT, Math.max(1, n));
    this.body.castShadow = true;
    this.body.count = n;
    this.lights.count = n;
    this.body.frustumCulled = false;
    this.lights.frustumCulled = false;
    let k = 0;
    for (const d of defs) {
      const tr = tracks[d.track];
      for (let i = 0; i < d.count; i++) {
        const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
        const cruise = d.speed * (0.85 + ((i * 37) % 10) / 33);
        let s = ((i + 0.5) / d.count) * tr.length;
        if (d.avoid) {
          for (const [a, b] of d.avoid) if (s / tr.length > a && s / tr.length < b) s = b * tr.length + 5;
        }
        this.cars.push({ track: d.track, s, dir, speed: cruise, cruise, pos: new THREE.Vector3(), heading: 0 });
        this.body.setColorAt(k, new THREE.Color(COLORS[k % COLORS.length]));
        k++;
      }
    }
    if (this.body.instanceColor) this.body.instanceColor.needsUpdate = true;
    this.group.add(this.body, this.lights);
    this.obs = this.cars.map(() => ({ pos: new THREE.Vector3(), radius: 2.2, heading: 0, speed: 0 }));
    this.place();
  }

  /** player: position + speed along its heading (to yield). */
  update(dt: number, player: THREE.Vector3 | null) {
    const n = this.cars.length;
    for (let i = 0; i < n; i++) {
      const c = this.cars[i];
      const tr = this.tracks[c.track];
      let want = c.cruise;
      // look ahead: other cars in the same lane / the player
      const fx = Math.sin(c.heading);
      const fz = Math.cos(c.heading);
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const o = this.cars[j];
        if (o.track !== c.track || o.dir !== c.dir) continue;
        const ds = (o.s - c.s) * c.dir;
        const gap = ((ds % tr.length) + tr.length) % tr.length;
        if (gap < 16) want = Math.min(want, o.speed * (gap / 16));
      }
      if (player) {
        const dx = player.x - c.pos.x;
        const dz = player.z - c.pos.z;
        const ahead = dx * fx + dz * fz;
        const side = Math.abs(dx * fz - dz * fx);
        if (ahead > 0 && ahead < 28 && side < 3.2) want = Math.min(want, Math.max(0, (ahead - 11) * 0.9));
      }
      c.speed += (want - c.speed) * Math.min(1, dt * (want < c.speed ? 3 : 0.8));
      c.s = (c.s + c.speed * c.dir * dt + tr.length) % tr.length;
    }
    this.place();
  }

  private place() {
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      const tr = this.tracks[c.track];
      const f = tr.frameAt(c.s / tr.length);
      const lane = -c.dir * tr.halfWidth * 0.45; // left side of the direction of travel
      c.pos.set(f.p.x + f.r.x * lane, f.p.y, f.p.z + f.r.z * lane);
      c.heading = Math.atan2(f.t.x * c.dir, f.t.z * c.dir);
      this.q.setFromAxisAngle(this.up, c.heading);
      this.m.compose(c.pos, this.q, this.s);
      this.body.setMatrixAt(i, this.m);
      this.lights.setMatrixAt(i, this.m);
      const o = this.obs[i];
      o.pos.copy(c.pos);
      o.heading = c.heading;
      o.speed = c.speed;
    }
    this.body.instanceMatrix.needsUpdate = true;
    this.lights.instanceMatrix.needsUpdate = true;
  }

  /** Move cars away from a point (the player's spawn) so nobody starts inside a car. */
  clearAround(p: THREE.Vector3, r = 45) {
    for (const c of this.cars) {
      const tr = this.tracks[c.track];
      for (let k = 0; k < 20 && (c.pos.x - p.x) ** 2 + (c.pos.z - p.z) ** 2 < r * r; k++) {
        c.s = (c.s + 25) % tr.length;
        const f = tr.frameAt(c.s / tr.length);
        c.pos.set(f.p.x, f.p.y, f.p.z);
      }
    }
    this.place();
  }

  /** Show only a fraction of the cars (time of day / weather). Hidden cars
   *  are parked far below the map and don't collide. */
  private active = Infinity;
  setDensity(f: number) {
    this.active = Math.max(0, Math.round(this.cars.length * Math.min(1, f)));
    this.body.count = Math.min(this.cars.length, this.active);
    this.lights.count = this.body.count;
  }

  obstacles() {
    return this.active >= this.obs.length ? this.obs : this.obs.slice(0, this.active);
  }

  dispose() {
    this.body.geometry.dispose();
    this.lights.geometry.dispose();
    this.body.dispose();
    this.lights.dispose();
  }
}
