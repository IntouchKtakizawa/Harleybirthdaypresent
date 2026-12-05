// The on-foot player: a chunky low-poly humanoid that matches the seated rider
// (same helmet, leather jacket, jeans, boots and gloves), built from 11 rigid
// parts on pivots so it can be animated procedurally.
//
// Performance: every part is ONE mesh with the shared vertex-colour `VC_MAT`
// → 11 draw calls (22 with the shadow pass), ~1.1k triangles in total.
//
// Coordinates: `root` origin at the feet, facing +Z, +Y up, +X = the
// character's LEFT (same as rider.ts / the bikes). `rotation.y = h` makes
// local +Z point to (sin h, 0, cos h).
//
// Animation: every mode is a pose *generator* that fills a flat array of
// joint values. idle / walk / run are one generator driven by ground speed
// (no crossfade between them); any other mode change snapshots the pose on
// screen and blends from it, so nothing ever pops, however fast modes change.
import * as THREE from 'three';
import { VC_MAT, painted, mergePainted } from '../style/lowpoly';

export type CharMode =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'fall'
  | 'land'
  | 'mount'
  | 'dismount'
  | 'seated'
  | 'tumble'
  | 'sit'
  | 'interact';

export interface CharState {
  mode: CharMode;
  /** Ground speed in m/s (drives the gait). */
  speed: number;
  /** 0..1 progress for mount / dismount / interact. */
  t?: number;
  /** Which side of the bike the character stands on, in the bike's frame: +1 = bike's left (+X), -1 = right. */
  side?: -1 | 1;
}

// Copied from src/game/bikes/rider.ts (RIDER_COLORS) so the walker matches the
// rider without importing a file that is being rewritten.
export const PLAYER_COLORS = {
  helmet: '#f3eee2',
  helmetStripe: '#d8473c',
  visor: '#1b2430',
  skin: '#e8b593',
  jacket: '#4b2f21',
  jacketDark: '#2b1b13',
  zip: '#d9dde1',
  jeans: '#46668f',
  jeansDark: '#33507a',
  boots: '#2a1f19',
  gloves: '#1e1814',
} as const;

// ── body dimensions (metres) ────────────────────────────────────────────────
const THIGH = 0.43;
const SHIN = 0.42;
const FOOT = 0.09; // ankle pivot to sole
const HIP_W = 0.1; // half distance between hip joints
const HIP_Y0 = THIGH + SHIN + FOOT; // 0.94: hip joints when standing straight
const TORSO_Y = 0.06; // spine base above the hip joints
const SPINE = 0.41;
const SHO_X = 0.205;
const SHO_Y = 0.36;
const NECK_Y = 0.45;
const UPARM = 0.29;
const FOREARM = 0.27;

// ── pose channels ───────────────────────────────────────────────────────────
// Semantic values; `apply()` converts them to pivot rotations.
const HX = 0; // hips offset (root local)
const HY = 1;
const HZ = 2;
const HRX = 3; // pelvis tilt (+ = top forward)
const HRY = 4; // pelvis yaw
const HRZ = 5; // pelvis roll (+ = towards +X)
const TRX = 6; // torso lean (+ = forward)
const TRY = 7; // torso twist (+ = right shoulder forward)
const TRZ = 8; // torso side bend
const NRX = 9; // head nod (+ = down)
const NRY = 10; // head turn (+ = look left)
const ALF = 11; // left arm: forward raise, outward, twist, elbow bend
const ALO = 12;
const ALT = 13;
const ALE = 14;
const ARF = 15; // right arm
const ARO = 16;
const ART = 17;
const ARE = 18;
const LLU = 19; // left leg: forward swing, outward, knee bend
const LLA = 20;
const LLK = 21;
const LRU = 22; // right leg
const LRA = 23;
const LRK = 24;
const BR = 25; // breathing (torso scale)
const NP = 26;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number, a: number, b: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const TAU = Math.PI * 2;

/** Vertical drop from a hip joint to the sole for a leg pose. */
function legDrop(u: number, k: number, a: number) {
  return (THIGH * Math.cos(u) + SHIN * Math.cos(u - k)) * Math.cos(a) + FOOT;
}

/** Hip height that puts the lower foot on the ground. */
function plantedHipY(p: Float32Array) {
  return Math.max(legDrop(p[LLU], p[LLK], p[LLA]), legDrop(p[LRU], p[LRK], p[LRA]));
}

/** Blend durations (s) when entering a mode group. */
const BLEND: Record<string, number> = {
  loco: 0.2,
  jump: 0.1,
  fall: 0.28,
  land: 0.06,
  mount: 0.22,
  dismount: 0.18,
  seated: 0.25,
  tumble: 0.12,
  sit: 0.45,
  interact: 0.2,
};

const groupOf = (m: CharMode) => (m === 'idle' || m === 'walk' || m === 'run' ? 'loco' : m);

// ── geometry helpers (everything goes through painted() so merges match) ────
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

function limb(a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, color: string, seg = 7) {
  const len = Math.max(1e-4, a.distanceTo(b));
  const g = new THREE.CylinderGeometry(rb, ra, len, seg, 1, true);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize());
  return painted(g, color, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, V(1, 1, 1)));
}

function ball(p: THREE.Vector3, r: number, color: string) {
  return painted(new THREE.IcosahedronGeometry(r, 0), color, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z));
}

function ellipsoid(p: THREE.Vector3, s: THREE.Vector3, color: string, w = 7, h = 5) {
  return painted(new THREE.SphereGeometry(1, w, h), color, new THREE.Matrix4().compose(p, new THREE.Quaternion(), s));
}

/** Box with chamfered edges (copied from rider.ts). */
function chamferBox(w: number, h: number, d: number, c = Math.min(w, h, d) * 0.22) {
  c = Math.min(c, w * 0.45, h * 0.45, d * 0.45);
  const a = w / 2 - c;
  const b = h / 2 - c;
  const k = Math.min(a, b) * 0.5;
  const s = new THREE.Shape();
  s.moveTo(-a + k, -b);
  s.lineTo(a - k, -b);
  s.lineTo(a, -b + k);
  s.lineTo(a, b - k);
  s.lineTo(a - k, b);
  s.lineTo(-a + k, b);
  s.lineTo(-a, b - k);
  s.lineTo(-a, -b + k);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, d - 2 * c), bevelEnabled: true, bevelThickness: c, bevelSize: c, bevelSegments: 1, curveSegments: 1 });
  g.translate(0, 0, -(d - 2 * c) / 2);
  return g;
}

/** Recolour a painted (non-indexed) geometry per triangle from its centroid. */
function recolor(g: THREE.BufferGeometry, fn: (c: THREE.Vector3) => string | null) {
  const p = g.attributes.position as THREE.BufferAttribute;
  const colAttr = g.attributes.color as THREE.BufferAttribute;
  const cen = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    cen.set(0, 0, 0);
    for (let k = 0; k < 3; k++) {
      cen.x += p.getX(i + k);
      cen.y += p.getY(i + k);
      cen.z += p.getZ(i + k);
    }
    cen.multiplyScalar(1 / 3);
    const hex = fn(cen);
    if (!hex) continue;
    c.set(hex);
    for (let k = 0; k < 3; k++) colAttr.setXYZ(i + k, c.r, c.g, c.b);
  }
  colAttr.needsUpdate = true;
  return g;
}

interface Rig {
  hips: THREE.Object3D;
  torso: THREE.Object3D;
  head: THREE.Object3D;
  upArm: [THREE.Object3D, THREE.Object3D]; // [left, right]
  loArm: [THREE.Object3D, THREE.Object3D];
  upLeg: [THREE.Object3D, THREE.Object3D];
  loLeg: [THREE.Object3D, THREE.Object3D];
}

export class PlayerCharacter {
  /** Origin at the feet, facing +Z. Position/rotate this (the Walker does). */
  readonly root = new THREE.Group();
  /** Height of the bike seat above the ground (riderSeat world Y − ground Y). Used by mount/seated. */
  seatHeight = 0.72;
  /** Lateral distance from the character's mount spot to the bike's centreline. */
  mountOffset = 0.5;
  /** Bench seat height for `sit`. */
  benchHeight = 0.46;
  /** Fired at each heel strike while walking/running (+1 left foot, -1 right). */
  onFootstep?: (foot: 1 | -1) => void;

  private rig: Rig;
  private meshes: THREE.Mesh[] = [];
  private out = new Float32Array(NP);
  private from = new Float32Array(NP);
  private live = new Float32Array(NP);
  private seatTmp = new Float32Array(NP);
  private group = 'loco';
  private blendT = 1;
  private blendDur = 0.2;
  private modeTime = 0;
  private time = 0;
  private phase = 0;
  private gaitW = 0;
  private runW = 0;
  private spd = 0;
  private accel = 0;
  private turn = 0;
  private lastYaw = 0;
  private look = 0;
  private lookTarget = 0;
  private lookTimer = 2;

  constructor() {
    this.root.name = 'player';
    this.rig = this.build();
    this.rest(this.out);
    this.out[HY] = HIP_Y0;
    this.from.set(this.out);
    this.apply(this.out);
  }

  /** Triangles across all parts. */
  get triangles() {
    let n = 0;
    for (const m of this.meshes) n += m.geometry.attributes.position.count / 3;
    return n;
  }

  /** Draw calls (excluding the shadow pass, which doubles it). */
  get drawCalls() {
    return this.meshes.length;
  }

  // ── build ────────────────────────────────────────────────────────────────
  private build(): Rig {
    const C = PLAYER_COLORS;
    const mk = (parent: THREE.Object3D, name: string, x: number, y: number, z: number) => {
      const o = new THREE.Object3D();
      o.name = name;
      o.position.set(x, y, z);
      parent.add(o);
      return o;
    };
    const addMesh = (pivot: THREE.Object3D, list: THREE.BufferGeometry[]) => {
      const g = mergePainted(list);
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, VC_MAT);
      m.castShadow = true;
      m.receiveShadow = true;
      pivot.add(m);
      this.meshes.push(m);
    };

    const hips = mk(this.root, 'hips', 0, HIP_Y0, 0);
    const torso = mk(hips, 'torso', 0, TORSO_Y, -0.01);
    const head = mk(torso, 'head', 0, NECK_Y, 0.005);

    // pelvis / jeans
    addMesh(hips, [painted(chamferBox(0.32, 0.17, 0.26, 0.05), C.jeans, new THREE.Matrix4().makeTranslation(0, 0.03, 0.005))]);

    // torso: jacket, belt, zip, shoulder bar, collar
    {
      const T: THREE.BufferGeometry[] = [];
      T.push(painted(new THREE.CylinderGeometry(0.185, 0.16, SPINE + 0.06, 8, 1), C.jacket, new THREE.Matrix4().compose(V(0, SPINE * 0.5 + 0.01, 0), new THREE.Quaternion(), V(1.18, 1, 0.78))));
      T.push(painted(new THREE.CylinderGeometry(0.168, 0.168, 0.045, 8, 1, true), C.jacketDark, new THREE.Matrix4().compose(V(0, 0.04, 0), new THREE.Quaternion(), V(1.19, 1, 0.81))));
      T.push(painted(new THREE.BoxGeometry(0.014, SPINE * 0.8, 0.012), C.zip, new THREE.Matrix4().makeTranslation(0, SPINE * 0.52, 0.132)));
      T.push(limb(V(SHO_X - 0.005, SHO_Y, 0), V(-SHO_X + 0.005, SHO_Y, 0), 0.075, 0.075, C.jacket, 8));
      T.push(painted(new THREE.CylinderGeometry(0.085, 0.1, 0.06, 8, 1, true), C.jacketDark, new THREE.Matrix4().makeTranslation(0, SPINE + 0.02, 0)));
      addMesh(torso, T);
    }

    // head: neck, round helmet with stripe, rim, visor, face
    {
      const H: THREE.BufferGeometry[] = [];
      const hc = V(0, 0.19, 0.035);
      const HR = 0.168;
      H.push(painted(new THREE.CylinderGeometry(0.06, 0.065, 0.09, 7, 1, true), C.skin, new THREE.Matrix4().makeTranslation(0, 0.03, 0.01)));
      const shell = painted(new THREE.SphereGeometry(HR, 10, 8), C.helmet, new THREE.Matrix4().makeTranslation(hc.x, hc.y, hc.z));
      recolor(shell, (c) => (Math.abs(c.x - hc.x) < 0.036 && c.y > hc.y - 0.02 && c.z < hc.z + HR * 0.9 ? C.helmetStripe : null));
      H.push(shell);
      H.push(painted(new THREE.CylinderGeometry(HR * 1.01, HR * 1.01, 0.03, 10, 1, true), C.helmet, new THREE.Matrix4().makeTranslation(hc.x, hc.y - 0.07, hc.z)));
      H.push(painted(new THREE.SphereGeometry(HR * 1.045, 8, 2, Math.PI / 2 - 1.05, 2.1, 1.12, 0.72), C.visor, new THREE.Matrix4().makeTranslation(hc.x, hc.y, hc.z)));
      H.push(painted(new THREE.SphereGeometry(HR * 1.035, 6, 2, Math.PI / 2 - 0.8, 1.6, 1.84, 0.62), C.skin, new THREE.Matrix4().makeTranslation(hc.x, hc.y, hc.z)));
      addMesh(head, H);
    }

    // arms (index 0 = left (+X), 1 = right)
    const upArm: THREE.Object3D[] = [];
    const loArm: THREE.Object3D[] = [];
    for (const s of [1, -1] as const) {
      const ua = mk(torso, s > 0 ? 'armL' : 'armR', s * SHO_X, SHO_Y, 0);
      addMesh(ua, [ball(V(0, 0, 0), 0.078, C.jacket), limb(V(0, 0, 0), V(0, -UPARM, 0), 0.068, 0.06, C.jacket)]);
      const la = mk(ua, s > 0 ? 'forearmL' : 'forearmR', 0, -UPARM, 0);
      addMesh(la, [
        ball(V(0, 0, 0), 0.062, C.jacket),
        limb(V(0, 0, 0), V(0, -FOREARM + 0.04, 0), 0.06, 0.054, C.jacket),
        limb(V(0, -FOREARM + 0.06, 0), V(0, -FOREARM + 0.01, 0), 0.058, 0.058, C.jacketDark),
        ellipsoid(V(0, -FOREARM - 0.045, 0.005), V(0.055, 0.068, 0.062), C.gloves),
      ]);
      upArm.push(ua);
      loArm.push(la);
    }

    // legs
    const upLeg: THREE.Object3D[] = [];
    const loLeg: THREE.Object3D[] = [];
    for (const s of [1, -1] as const) {
      const ul = mk(hips, s > 0 ? 'legL' : 'legR', s * HIP_W, 0, 0);
      addMesh(ul, [limb(V(0, 0.02, 0), V(0, -THIGH, 0), 0.09, 0.075, C.jeans)]);
      const ll = mk(ul, s > 0 ? 'shinL' : 'shinR', 0, -THIGH, 0);
      const boot = painted(chamferBox(0.115, 0.11, 0.27, 0.03), C.boots, new THREE.Matrix4().makeTranslation(0, -SHIN - FOOT + 0.055, 0.055));
      addMesh(ll, [
        ball(V(0, 0, 0), 0.079, C.jeans),
        limb(V(0, 0, 0), V(0, -SHIN + 0.1, 0), 0.072, 0.066, C.jeansDark),
        limb(V(0, -SHIN + 0.12, 0), V(0, -SHIN, 0), 0.071, 0.071, C.boots),
        boot,
      ]);
      upLeg.push(ul);
      loLeg.push(ll);
    }

    return {
      hips,
      torso,
      head,
      upArm: upArm as [THREE.Object3D, THREE.Object3D],
      loArm: loArm as [THREE.Object3D, THREE.Object3D],
      upLeg: upLeg as [THREE.Object3D, THREE.Object3D],
      loLeg: loLeg as [THREE.Object3D, THREE.Object3D],
    };
  }

  // ── per frame ─────────────────────────────────────────────────────────────
  update(dt: number, s: CharState) {
    dt = Math.min(Math.max(dt, 0), 0.1);
    const g = groupOf(s.mode);
    if (g !== this.group) {
      this.from.set(this.out);
      this.blendT = 0;
      this.blendDur = BLEND[g] ?? 0.2;
      this.group = g;
      this.modeTime = 0;
    }
    this.modeTime += dt;
    this.time += dt;

    // ground speed, acceleration and turn rate (for leans)
    const v = Math.max(0, s.speed);
    const prevSpd = this.spd;
    this.spd += (v - this.spd) * (1 - Math.exp(-dt * 12));
    if (dt > 0) {
      const a = (this.spd - prevSpd) / dt;
      this.accel += (a - this.accel) * (1 - Math.exp(-dt * 6));
      const yaw = this.root.rotation.y;
      const tr = wrap(yaw - this.lastYaw) / dt;
      this.turn += (THREE.MathUtils.clamp(tr, -8, 8) - this.turn) * (1 - Math.exp(-dt * 6));
      this.lastYaw = yaw;
    }

    // idle head look-around
    this.lookTimer -= dt;
    if (this.lookTimer <= 0) {
      this.lookTimer = 2.5 + Math.random() * 3.5;
      this.lookTarget = Math.random() < 0.45 ? 0 : (Math.random() - 0.5) * 1.1;
    }
    this.look += (this.lookTarget - this.look) * (1 - Math.exp(-dt * 2.5));

    const p = this.live;
    this.rest(p);
    switch (g) {
      case 'loco':
        this.gait(p, dt, s.mode === 'run');
        break;
      case 'jump':
        this.jumpPose(p);
        break;
      case 'fall':
        this.fallPose(p);
        break;
      case 'land':
        this.landPose(p);
        break;
      case 'mount':
        this.mountPose(p, clamp01(s.t ?? this.modeTime / 1.0), s.side ?? 1);
        break;
      case 'dismount':
        this.mountPose(p, 1 - clamp01(s.t ?? this.modeTime / 0.9), s.side ?? 1);
        break;
      case 'seated':
        this.seatedPose(p, s.side === undefined ? 0 : s.side);
        break;
      case 'tumble':
        this.tumblePose(p);
        break;
      case 'sit':
        this.sitPose(p);
        break;
      case 'interact':
        this.interactPose(p, clamp01(s.t ?? this.modeTime / 0.9));
        break;
    }
    if (g !== 'loco') this.phase = (this.phase + (this.spd * dt) / 1.4) % 1; // keep the gait clock alive

    this.blendT += dt;
    const w = smooth(this.blendT / this.blendDur, 0, 1);
    const o = this.out;
    for (let i = 0; i < NP; i++) o[i] = this.from[i] + (p[i] - this.from[i]) * w;
    this.apply(o);
  }

  /** Neutral standing values for every channel. */
  private rest(p: Float32Array) {
    p.fill(0);
    p[HY] = HIP_Y0;
    p[ALO] = p[ARO] = 0.13;
    p[ALE] = p[ARE] = 0.14;
    p[ALF] = p[ARF] = 0.04;
    p[LLK] = p[LRK] = 0.04;
    p[BR] = 1;
  }

  // ── generators ────────────────────────────────────────────────────────────
  /** idle ↔ walk ↔ run, all driven by ground speed. */
  private gait(p: Float32Array, dt: number, runHint: boolean) {
    const v = this.spd;
    const t = this.time;
    const gw = smooth(v, 0.05, 0.7);
    const rw = smooth(v, 2.0, 4.3) * (runHint || v > 3 ? 1 : 0.85);
    this.gaitW = gw;
    this.runW = rw;
    // stride: ~0.7 m per step walking, ~1.1 m running → a full cycle is 2 steps
    const step = lerp(0.7, 1.1, rw);
    const prev = this.phase;
    this.phase = (this.phase + (v * dt) / (2 * step)) % 1;
    // heel strikes at phase 0.25 (left forward) and 0.75 (right forward)
    if (gw > 0.5 && this.onFootstep) {
      const crossed = (a: number) => (prev < a && this.phase >= a) || (prev > this.phase && (prev < a || this.phase >= a));
      if (crossed(0.25)) this.onFootstep(1);
      if (crossed(0.75)) this.onFootstep(-1);
    }
    const ph = this.phase * TAU;
    const sn = Math.sin(ph);
    const cs = Math.cos(ph);
    const idle = 1 - gw;

    // legs: swing amplitude so the stance foot travels ≈ one step per half cycle
    const A = lerp(0.4, 0.62, rw) * gw;
    p[LLU] = A * sn;
    p[LRU] = -A * sn;
    const kStance = lerp(0.08, 0.32, rw);
    const kSwing = lerp(0.7, 1.55, rw);
    p[LLK] = 0.04 + gw * (kStance + kSwing * Math.pow(Math.max(0, cs), 1.3));
    p[LRK] = 0.04 + gw * (kStance + kSwing * Math.pow(Math.max(0, -cs), 1.3));

    // arms opposite the legs, run = bent elbows pumping
    const AA = lerp(0.32, 0.85, rw) * gw;
    p[ALF] = 0.04 - AA * sn + rw * 0.15;
    p[ARF] = 0.04 + AA * sn + rw * 0.15;
    p[ALE] = lerp(0.14, 0.3, gw) + rw * (1.15 + 0.3 * sn);
    p[ARE] = lerp(0.14, 0.3, gw) + rw * (1.15 - 0.3 * sn);
    p[ALO] = p[ARO] = 0.13 + rw * 0.04;

    // body: lean with speed and acceleration, bank into turns, counter-twist
    const accLean = THREE.MathUtils.clamp(this.accel * 0.03, -0.12, 0.14);
    p[TRX] = gw * lerp(0.04, 0.2, rw) + accLean * gw;
    p[TRY] = 0.09 * sn * gw;
    p[HRY] = -0.1 * sn * gw;
    p[TRZ] = THREE.MathUtils.clamp(this.turn * v * 0.012, -0.2, 0.2);
    p[NRX] = -p[TRX] * 0.6;

    // idle: breathing, slow weight shift, a relaxed knee, looking around
    if (idle > 0.001) {
      const ws = Math.sin(t * 0.55);
      const breath = Math.sin(t * 1.7);
      const dx = 0.025 * ws * idle;
      p[HX] += dx;
      p[HRZ] += 0.035 * ws * idle;
      // keep the feet planted while the hips sway: legs abduct to compensate
      p[LLA] += -dx / 0.85;
      p[LRA] += dx / 0.85;
      p[LLK] += idle * 0.12 * Math.max(0, -ws);
      p[LRK] += idle * 0.12 * Math.max(0, ws);
      p[LLU] += idle * 0.06 * Math.max(0, -ws);
      p[LRU] += idle * 0.06 * Math.max(0, ws);
      p[TRX] += idle * 0.015 * breath;
      p[TRZ] += -0.02 * ws * idle;
      p[BR] = 1 + 0.012 * breath * idle;
      p[ALF] += 0.03 * breath * idle;
      p[ARF] += 0.03 * breath * idle;
      p[NRY] = this.look * idle;
      p[NRX] += 0.04 * Math.sin(t * 0.37) * idle;
    }
    p[HY] = plantedHipY(p) + rw * gw * 0.035 * (1 - Math.abs(sn));
  }

  private jumpPose(p: Float32Array) {
    const k = smooth(this.modeTime, 0, 0.16);
    p[LLU] = 0.55 * k;
    p[LLK] = 0.2 + 1.0 * k;
    p[LRU] = 0.15 * k;
    p[LRK] = 0.2 + 0.75 * k;
    p[ALF] = p[ARF] = 0.4 + 0.5 * k;
    p[ALO] = p[ARO] = 0.3 + 0.15 * k;
    p[ALE] = p[ARE] = 0.6;
    p[TRX] = 0.1 * k;
    p[NRX] = -0.1;
    p[HY] = HIP_Y0;
  }

  private fallPose(p: Float32Array) {
    const t = this.time;
    const k = smooth(this.modeTime, 0, 0.4);
    p[LLU] = 0.3 + 0.15 * Math.sin(t * 6);
    p[LRU] = -0.05 - 0.15 * Math.sin(t * 6);
    p[LLK] = 0.45 + 0.2 * Math.sin(t * 6 + 1);
    p[LRK] = 0.35;
    p[LLA] = p[LRA] = 0.1;
    p[ALO] = 0.9 + 0.35 * k + 0.18 * Math.sin(t * 9);
    p[ARO] = 0.9 + 0.35 * k + 0.18 * Math.sin(t * 9 + 1.7);
    p[ALF] = p[ARF] = 0.25;
    p[ALE] = p[ARE] = 0.35;
    p[TRX] = -0.06;
    p[NRX] = 0.15; // looking down at the ground coming up
    p[HY] = HIP_Y0;
  }

  private landPose(p: Float32Array) {
    const e = this.modeTime;
    const sq = smooth(e, 0, 0.05) * (1 - smooth(e, 0.08, 0.38));
    p[LLU] = p[LRU] = 0.55 * sq;
    p[LLK] = p[LRK] = 0.04 + 1.05 * sq;
    p[LLA] = p[LRA] = 0.06 * sq;
    p[TRX] = 0.3 * sq;
    p[NRX] = -0.2 * sq;
    p[ALF] = p[ARF] = 0.04 + 0.5 * sq;
    p[ALO] = p[ARO] = 0.13 + 0.25 * sq;
    p[ALE] = p[ARE] = 0.14 + 0.5 * sq;
    p[HY] = plantedHipY(p);
  }

  /** Riding pose. `side` ≠ 0 offsets the hips onto a bike beside the root (mount spot). */
  private seatedPose(p: Float32Array, side: number) {
    const breath = Math.sin(this.time * 1.7);
    p[HX] = -side * this.mountOffset;
    p[HY] = this.seatHeight + 0.1;
    p[HZ] = -0.03;
    p[TRX] = 0.17 + 0.01 * breath;
    p[NRX] = -0.12;
    // hands forward and low, on the grips
    p[ALF] = p[ARF] = 1.12;
    p[ALO] = p[ARO] = 0.3;
    p[ALE] = p[ARE] = 0.45;
    p[ALT] = p[ART] = 0;
    // knees bent, feet forward on the pegs
    p[LLU] = p[LRU] = 1.12;
    p[LLK] = p[LRK] = 1.28;
    p[LLA] = p[LRA] = 0.14;
    p[BR] = 1 + 0.01 * breath;
  }

  /** Step a leg over the seat. t: 0 = standing beside the bike, 1 = seated. */
  private mountPose(p: Float32Array, t: number, side: number) {
    // final seated pose (exactly what `seated` produces with this side)
    const S = this.seatTmp;
    this.rest(S);
    this.seatedPose(S, side);

    const reach = smooth(t, 0.0, 0.35);
    const lift = Math.sin(Math.PI * clamp01((t - 0.15) / 0.6)); // swing leg up & over
    const shift = smooth(t, 0.3, 0.82); // hips move over the seat
    const settle = smooth(t, 0.55, 1.0); // sink in, feet to the pegs

    // the leg nearest the bike swings over: standing on the bike's left (side +1),
    // the bike is at -X, i.e. the right leg (R) swings.
    const sw = side > 0 ? 1 : 0; // 1 → right leg swings
    const swU = sw ? LRU : LLU;
    const swA = sw ? LRA : LLA;
    const swK = sw ? LRK : LLK;
    const stU = sw ? LLU : LRU;
    const stA = sw ? LLA : LRA;
    const stK = sw ? LLK : LRK;

    p[HX] = -side * this.mountOffset * shift;
    p[HZ] = S[HZ] * settle;

    // arms reach for the grips first
    for (const i of [ALF, ALO, ALE, ARF, ARO, ARE]) p[i] = lerp(p[i], S[i], reach);
    p[TRX] = lerp(0.04, S[TRX], settle) + 0.3 * lift;
    p[TRY] = -side * 0.22 * lift; // turn the shoulders toward the bars
    p[TRZ] = side * 0.12 * lift; // lean toward the bike
    p[NRX] = lerp(0, S[NRX], settle);
    p[NRY] = side * 0.25 * lift * (1 - settle);

    // swing leg: back, up and out over the seat, then forward onto the peg
    p[swU] = lerp(0, S[swU], settle) - 0.55 * lift;
    p[swA] = lerp(0, S[swA], settle) + 1.05 * lift;
    p[swK] = lerp(0.05, S[swK], settle) + 0.75 * lift;

    // stance leg keeps its foot on the ground while the hips shift away, then lifts to the peg
    const dx = this.mountOffset * shift;
    p[stA] = lerp(Math.asin(Math.min(0.9, dx / (THIGH + SHIN))), S[stA], settle);
    p[stU] = lerp(0.05 * lift, S[stU], settle);
    p[stK] = lerp(0.12 + 0.25 * lift, S[stK], settle);

    // hips: rise on the stance toe while swinging, then sink onto the seat
    const standY = plantedHipY(p);
    p[HY] = lerp(standY + 0.06 * lift, S[HY], settle);
    p[BR] = S[BR];
  }

  private tumblePose(p: Float32Array) {
    const t = this.modeTime;
    const e = Math.min(1, t * 6);
    p[ALF] = e * 1.3 * Math.sin(t * 7.3);
    p[ARF] = e * 1.3 * Math.sin(t * 6.1 + 1);
    p[ALO] = 0.9 + 0.55 * Math.sin(t * 5.2);
    p[ARO] = 0.9 + 0.55 * Math.sin(t * 4.7 + 2);
    p[ALE] = 0.6 + 0.5 * Math.sin(t * 9.1);
    p[ARE] = 0.6 + 0.5 * Math.sin(t * 8.3 + 0.7);
    p[LLU] = e * 0.85 * Math.sin(t * 6.7);
    p[LRU] = e * 0.85 * Math.sin(t * 5.9 + 1.3);
    p[LLK] = 0.8 + 0.6 * Math.sin(t * 8.1);
    p[LRK] = 0.8 + 0.6 * Math.sin(t * 7.4 + 2.1);
    p[LLA] = 0.3 + 0.2 * Math.sin(t * 4.4);
    p[LRA] = 0.3 + 0.2 * Math.sin(t * 3.9 + 1);
    p[TRX] = 0.3 * Math.sin(t * 3.1);
    p[TRZ] = 0.25 * Math.sin(t * 2.3);
    p[TRY] = 0.2 * Math.sin(t * 2.9);
    p[NRX] = 0.3 * Math.sin(t * 4.1);
    p[NRY] = 0.3 * Math.sin(t * 3.3);
    p[HRZ] = 0.15 * Math.sin(t * 2.7);
    p[HY] = HIP_Y0;
  }

  /** Sitting on a bench: root = ground point under the seat, facing out. */
  private sitPose(p: Float32Array) {
    const t = this.time;
    const breath = Math.sin(t * 1.5);
    const hy = this.benchHeight + 0.1;
    const u = 1.45;
    // shin angle so the boots rest on the ground
    const need = hy - FOOT - THIGH * Math.cos(u);
    const shinFwd = Math.acos(THREE.MathUtils.clamp(need / SHIN, -1, 1));
    p[HY] = hy;
    p[HZ] = -0.04;
    p[LLU] = p[LRU] = u;
    p[LLK] = p[LRK] = u - shinFwd;
    p[LLA] = 0.1;
    p[LRA] = 0.06;
    p[TRX] = 0.08 + 0.012 * breath;
    p[BR] = 1 + 0.012 * breath;
    // hands resting on the thighs
    p[ALF] = p[ARF] = 0.55;
    p[ALE] = p[ARE] = 0.95;
    p[ALO] = p[ARO] = 0.12;
    p[NRY] = this.look * 0.8;
    p[NRX] = 0.05 * Math.sin(t * 0.4);
  }

  /** Reach forward with the right hand (t 0→1: reach, hold, return). */
  private interactPose(p: Float32Array, t: number) {
    const r = smooth(t, 0, 0.35) * (1 - smooth(t, 0.72, 1));
    p[ARF] = 0.04 + 1.3 * r;
    p[ARO] = 0.13 - 0.05 * r;
    p[ARE] = 0.14 + 0.15 * r;
    p[ART] = 0.2 * r;
    p[TRX] = 0.12 * r;
    p[TRY] = 0.14 * r;
    p[NRX] = 0.12 * r;
    p[ALF] = 0.04 + 0.1 * r;
    p[LLK] = 0.04 + 0.1 * r;
    p[LLU] = -0.05 * r;
    p[LRU] = 0.12 * r; // a small step in
    p[HY] = plantedHipY(p);
  }

  // ── pose → pivots ─────────────────────────────────────────────────────────
  private apply(p: Float32Array) {
    const R = this.rig;
    R.hips.position.set(p[HX], p[HY], p[HZ]);
    R.hips.rotation.set(p[HRX], p[HRY], p[HRZ]);
    R.torso.rotation.set(p[TRX], p[TRY], p[TRZ]);
    R.torso.scale.set(1, p[BR], 1 + (p[BR] - 1) * 1.5);
    R.head.rotation.set(p[NRX] - p[TRX] * 0.15, p[NRY], -p[TRZ] * 0.5);
    // arms: rx = -forward, rz = ±outward (left +, right −), ry = twist
    R.upArm[0].rotation.set(-p[ALF], p[ALT], p[ALO]);
    R.upArm[1].rotation.set(-p[ARF], -p[ART], -p[ARO]);
    R.loArm[0].rotation.set(-p[ALE], 0, 0);
    R.loArm[1].rotation.set(-p[ARE], 0, 0);
    // legs: rx = -forward, rz = ±outward, knee bends the shin back
    R.upLeg[0].rotation.set(-p[LLU], 0, p[LLA]);
    R.upLeg[1].rotation.set(-p[LRU], 0, -p[LRA]);
    R.loLeg[0].rotation.set(p[LLK], 0, 0);
    R.loLeg[1].rotation.set(p[LRK], 0, 0);
  }

  dispose() {
    for (const m of this.meshes) m.geometry.dispose();
    this.meshes.length = 0;
    this.root.removeFromParent();
  }
}
