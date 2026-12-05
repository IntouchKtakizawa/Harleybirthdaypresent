// Instanced townsfolk. Every body part is ONE InstancedMesh shared by all NPCs
// (shared `VC_MAT`, per-instance colour via setColorAt), so the whole crowd
// costs ≤ 8 draw calls (head, hair, hat, torso, arm, thigh, shin, apron;
// hat/apron only exist when some NPC wears one). Shadow pass doubles it.
//
// Behaviour per NpcDef.mode: idle (sway, look around), sit (bench), work
// (busy arms), walk (loops along `path` at ~1.2 m/s with walking limbs).
// Throttling by distance to `focus`: < 40 m every frame, 40–80 m ~15 Hz,
// 80–150 m ~5 Hz, > 150 m hidden (walkers keep advancing along their path).
//
// Part geometry is painted white (instance colour = the real colour) except
// deliberately darker bits (shoes, eyes) that multiply the instance colour.
import * as THREE from 'three';
import { VC_MAT, painted, mergePainted } from '../style/lowpoly';
import type { NpcDef } from '../world/maps/types';

// ── dimensions (metres, before per-NPC scale) ───────────────────────────────
const THIGH = 0.42;
const SHIN = 0.4;
const FOOT = 0.07;
const HIP_Y = THIGH + SHIN + FOOT; // 0.89
const HIP_W = 0.09;
const NECK_Y = 0.52;
const SHO_X = 0.2;
const SHO_Y = 0.44;
const WALK_SPEED = 1.2;
const STEP = 0.6; // metres per step

const NEAR = 40;
const MID = 80;
const FAR = 150;

// ── cozy palettes ───────────────────────────────────────────────────────────
const SKIN = ['#f3d2b3', '#ecc19c', '#e0aa80', '#cd9268', '#b37a52', '#946041', '#74482f'];
const TOPS = ['#e07a5f', '#81b29a', '#f2cc8f', '#3d405b', '#6a8caf', '#c97b84', '#a3b18a', '#f4a261', '#8e7dbe', '#e9c46a', '#5b8e7d', '#d4a373', '#f1e3d3'];
const PANTS = ['#3d405b', '#4a5a73', '#5c4a3d', '#6b705c', '#2f3e46', '#7d6b5d', '#46668f', '#8a7f72'];
const HAIR = ['#2b211c', '#4a3426', '#7a5236', '#a87b4f', '#c9a66b', '#d8d2c8', '#1f1f22', '#8c3b26'];
const HATS = ['#f2cc8f', '#e07a5f', '#81b29a', '#3d405b', '#f4f1de', '#c97b84'];
const APRONS = ['#f4f1de', '#6b8f71', '#c97b84', '#3d405b', '#e9c46a'];

function rng(seed: number) {
  let a = seed >>> 0 || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const pick = <T,>(r: () => number, a: T[]) => a[Math.floor(r() * a.length) % a.length];

// ── part templates (pivot frames, limbs hang along −Y) ──────────────────────
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const M = (x = 0, y = 0, z = 0) => new THREE.Matrix4().makeTranslation(x, y, z);
const WHITE = '#ffffff';

function limbGeo(len: number, ra: number, rb: number, seg = 6) {
  return new THREE.CylinderGeometry(rb, ra, len, seg, 1, true).translate(0, -len / 2, 0);
}

function buildTemplates() {
  const torso = mergePainted([
    painted(new THREE.CylinderGeometry(0.19, 0.17, 0.5, 8, 1), WHITE, new THREE.Matrix4().compose(V(0, 0.24, 0), new THREE.Quaternion(), V(1.1, 1, 0.78))),
    painted(new THREE.IcosahedronGeometry(0.075, 0), WHITE, M(SHO_X - 0.01, SHO_Y, 0)), // short sleeves
    painted(new THREE.IcosahedronGeometry(0.075, 0), WHITE, M(-SHO_X + 0.01, SHO_Y, 0)),
  ]);
  const head = mergePainted([
    painted(new THREE.CylinderGeometry(0.055, 0.06, 0.1, 6, 1, true), WHITE, M(0, 0.03, 0)),
    painted(new THREE.SphereGeometry(0.15, 8, 6), WHITE, M(0, 0.17, 0.01)),
    painted(new THREE.BoxGeometry(0.035, 0.04, 0.05), '#f2e4da', M(0, 0.15, 0.16)), // nose (lighter)
    painted(new THREE.BoxGeometry(0.026, 0.034, 0.02), '#2a2422', M(0.055, 0.2, 0.142)), // eyes
    painted(new THREE.BoxGeometry(0.026, 0.034, 0.02), '#2a2422', M(-0.055, 0.2, 0.142)),
  ]);
  const hair = painted(
    new THREE.SphereGeometry(0.162, 8, 4, 0, Math.PI * 2, 0, 1.45),
    WHITE,
    new THREE.Matrix4().compose(V(0, 0.18, -0.005), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.35, 0, 0)), V(1, 1, 1)),
  );
  const hat = mergePainted([
    painted(new THREE.CylinderGeometry(0.13, 0.15, 0.12, 8, 1), WHITE, M(0, 0.33, -0.005)),
    painted(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 10, 1), WHITE, M(0, 0.28, 0.0)),
  ]);
  const arm = mergePainted([painted(limbGeo(0.5, 0.058, 0.05), WHITE), painted(new THREE.IcosahedronGeometry(0.062, 0), WHITE, M(0, -0.54, 0.01))]);
  const thigh = mergePainted([painted(limbGeo(THIGH + 0.04, 0.1, 0.075, 7), WHITE, M(0, 0.04, 0))]);
  const shin = mergePainted([
    painted(new THREE.IcosahedronGeometry(0.075, 0), WHITE),
    painted(limbGeo(SHIN - 0.02, 0.07, 0.062), WHITE),
    painted(new THREE.BoxGeometry(0.11, FOOT + 0.02, 0.22), '#4a423c', M(0, -SHIN - FOOT / 2 + 0.01, 0.045)), // shoe
  ]);
  const apron = mergePainted([
    painted(new THREE.BoxGeometry(0.32, 0.72, 0.02), WHITE, M(0, 0.06, 0.165)),
    painted(new THREE.BoxGeometry(0.4, 0.04, 0.3), WHITE, M(0, 0.12, 0.02)), // waist tie
  ]);
  return { torso, head, hair, hat, arm, thigh, shin, apron };
}

interface Npc {
  def: NpcDef;
  mode: 'idle' | 'sit' | 'walk' | 'work';
  x: number;
  y: number;
  z: number;
  yaw: number;
  homeYaw: number;
  scale: number;
  width: number;
  phaseOff: number;
  hatIdx: number; // -1 = none
  apronIdx: number;
  // walking
  path: { x: number; z: number }[] | null;
  cum: number[];
  total: number;
  s: number;
  seg: number;
  speed: number;
  baseSpeed: number;
  // talking
  talk: number;
  tx: number;
  tz: number;
  headYaw: number;
  // throttling
  acc: number;
  hidden: boolean;
  dist: number;
  collider: { x: number; z: number; r: number };
}

export class NpcCrowd {
  readonly group = new THREE.Group();
  private npcs: Npc[] = [];
  private byId = new Map<string, Npc>();
  private meshes: Record<string, THREE.InstancedMesh> = {};
  private geos: THREE.BufferGeometry[] = [];
  private cols: { x: number; z: number; r: number }[] = [];
  private time = 0;

  // scratch
  private e = new THREE.Euler();
  private q = new THREE.Quaternion();
  private mRoot = new THREE.Matrix4();
  private mHips = new THREE.Matrix4();
  private mTorso = new THREE.Matrix4();
  private mHead = new THREE.Matrix4();
  private mA = new THREE.Matrix4();
  private mB = new THREE.Matrix4();
  private mC = new THREE.Matrix4();
  private vPos = new THREE.Vector3();
  private vScl = new THREE.Vector3();
  private zero = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(defs: NpcDef[], public heightAt: (x: number, z: number) => number) {
    this.group.name = 'npc-crowd';
    const n = defs.length;
    let hats = 0;
    let aprons = 0;
    defs.forEach((def, i) => {
      const r = rng(def.seed ?? hash(def.id));
      const hasPath = def.mode === 'walk' && !!def.path && def.path.length >= 2;
      const mode = def.mode === 'walk' && !hasPath ? 'idle' : def.mode;
      const hat = r() < 0.32;
      const apron = r() < (mode === 'work' ? 0.6 : 0.15);
      const npc: Npc = {
        def,
        mode,
        x: def.x,
        y: 0,
        z: def.z,
        yaw: def.yaw,
        homeYaw: def.yaw,
        scale: 0.92 + r() * 0.16,
        width: 0.94 + r() * 0.2,
        phaseOff: r() * 100,
        hatIdx: hat ? hats++ : -1,
        apronIdx: apron ? aprons++ : -1,
        path: null,
        cum: [],
        total: 0,
        s: 0,
        seg: 0,
        speed: 0,
        baseSpeed: WALK_SPEED * (0.85 + r() * 0.3),
        talk: 0,
        tx: 0,
        tz: 0,
        headYaw: 0,
        acc: (i % 7) / 60, // stagger throttled updates
        hidden: false,
        dist: 0,
        collider: { x: def.x, z: def.z, r: 0.35 },
      };
      if (mode === 'walk') {
        const pts = def.path!.slice();
        const f = pts[0];
        const l = pts[pts.length - 1];
        if (Math.hypot(f.x - l.x, f.z - l.z) < 0.05) pts.pop(); // explicitly closed
        npc.path = pts;
        let acc = 0;
        npc.cum.push(0);
        for (let k = 0; k < pts.length; k++) {
          const a = pts[k];
          const b = pts[(k + 1) % pts.length];
          acc += Math.hypot(b.x - a.x, b.z - a.z);
          npc.cum.push(acc);
        }
        npc.total = Math.max(acc, 1e-3);
        // start at the path point nearest the def position
        let best = 0;
        let bd = Infinity;
        pts.forEach((p, k) => {
          const d = Math.hypot(p.x - def.x, p.z - def.z);
          if (d < bd) (bd = d), (best = k);
        });
        npc.s = npc.cum[best];
        npc.seg = best;
        npc.speed = npc.baseSpeed;
        this.pathPos(npc);
        const b = pts[(best + 1) % pts.length];
        npc.yaw = Math.atan2(b.x - pts[best].x, b.z - pts[best].z);
      }
      npc.y = heightAt(npc.x, npc.z);
      npc.collider.x = npc.x;
      npc.collider.z = npc.z;
      this.npcs.push(npc);
      this.byId.set(def.id, npc);
      this.cols.push(npc.collider);
    });

    // instanced meshes, one per part
    const T = buildTemplates();
    const make = (name: string, geo: THREE.BufferGeometry, count: number) => {
      this.geos.push(geo);
      if (count <= 0) return;
      const m = new THREE.InstancedMesh(geo, VC_MAT, count);
      m.name = `npc-${name}`;
      m.frustumCulled = false; // NPCs move: the instance bounding sphere would go stale
      m.castShadow = true;
      m.receiveShadow = true;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let k = 0; k < count; k++) m.setMatrixAt(k, this.zero);
      this.meshes[name] = m;
      this.group.add(m);
    };
    make('head', T.head, n);
    make('hair', T.hair, n);
    make('hat', T.hat, hats);
    make('torso', T.torso, n);
    make('arm', T.arm, n * 2);
    make('thigh', T.thigh, n * 2);
    make('shin', T.shin, n * 2);
    make('apron', T.apron, aprons);

    // appearance
    const c = new THREE.Color();
    this.npcs.forEach((npc, i) => {
      const r = rng((npc.def.seed ?? hash(npc.def.id)) ^ 0x5bd1e995);
      const skin = pick(r, SKIN);
      const top = pick(r, TOPS);
      const pants = pick(r, PANTS);
      const hair = pick(r, HAIR);
      this.meshes.head.setColorAt(i, c.set(skin));
      this.meshes.hair.setColorAt(i, c.set(hair));
      this.meshes.torso.setColorAt(i, c.set(top));
      for (let k = 0; k < 2; k++) {
        this.meshes.arm.setColorAt(i * 2 + k, c.set(skin));
        this.meshes.thigh.setColorAt(i * 2 + k, c.set(pants));
        this.meshes.shin.setColorAt(i * 2 + k, c.set(pants));
      }
      if (npc.hatIdx >= 0) this.meshes.hat.setColorAt(npc.hatIdx, c.set(pick(r, HATS)));
      if (npc.apronIdx >= 0) this.meshes.apron.setColorAt(npc.apronIdx, c.set(pick(r, APRONS)));
    });
    for (const m of Object.values(this.meshes)) {
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.instanceMatrix.needsUpdate = true;
    }
  }

  /** Total triangles of one NPC (all parts). */
  get trianglesPerNpc() {
    const tri = (n: string) => (this.meshes[n] ? this.meshes[n].geometry.attributes.position.count / 3 : 0);
    return tri('head') + tri('hair') + tri('torso') + 2 * (tri('arm') + tri('thigh') + tri('shin'));
  }

  /** Draw calls for the whole crowd (excluding the shadow pass). */
  get drawCalls() {
    return Object.keys(this.meshes).length;
  }

  /** NPC ids in definition order. */
  get ids() {
    return this.npcs.map((n) => n.def.id);
  }

  /**
   * Turn an NPC to face (x,z) while talking (eased). Holds for 3 s; call it
   * every frame during a conversation, or call `release(id)` to end early.
   * Walkers stop; seated NPCs only turn their head.
   */
  faceTowards(id: string, x: number, z: number) {
    const n = this.byId.get(id);
    if (!n) return;
    n.talk = 3;
    n.tx = x;
    n.tz = z;
  }

  /** End a conversation: the NPC returns to its routine. */
  release(id: string) {
    const n = this.byId.get(id);
    if (n) n.talk = 0;
  }

  /** Current position of an NPC (e.g. for interact prompts). */
  positionOf(id: string, out = new THREE.Vector3()) {
    const n = this.byId.get(id);
    return n ? out.set(n.x, n.y, n.z) : null;
  }

  /** Current positions (r 0.35) so the walker can't pass through NPCs. Same array every call. */
  colliders() {
    return this.cols;
  }

  update(dt: number, t: number, focus: THREE.Vector3) {
    if (dt <= 0) return;
    dt = Math.min(dt, 0.25);
    this.time = t;
    let dirty = false;
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      n.acc += dt;
      n.dist = Math.hypot(n.x - focus.x, n.z - focus.z);
      const talking = n.talk > 0;
      let interval: number;
      if (talking || n.dist < NEAR) interval = 0;
      else if (n.dist < MID) interval = 1 / 15;
      else if (n.dist < FAR) interval = 1 / 5;
      else interval = 1; // hidden: only advance the routine now and then
      if (n.acc < interval) continue;
      const step = n.acc;
      n.acc = 0;
      this.simulate(n, step);
      if (n.dist >= FAR) {
        if (!n.hidden) {
          this.hide(i, n);
          n.hidden = true;
          dirty = true;
        }
        continue;
      }
      n.hidden = false;
      this.pose(i, n, t);
      dirty = true;
    }
    if (dirty) for (const m of Object.values(this.meshes)) m.instanceMatrix.needsUpdate = true;
  }

  // ── behaviour ─────────────────────────────────────────────────────────────
  private simulate(n: Npc, dt: number) {
    const talking = n.talk > 0;
    if (talking) n.talk = Math.max(0, n.talk - dt);
    if (n.mode === 'walk' && n.path) {
      const want = talking ? 0 : n.baseSpeed;
      n.speed += (want - n.speed) * (1 - Math.exp(-dt * 4));
      n.s = (n.s + n.speed * dt) % n.total;
      this.pathPos(n);
      n.y = this.heightAt(n.x, n.z);
      const a = n.path[n.seg];
      const b = n.path[(n.seg + 1) % n.path.length];
      n.homeYaw = Math.atan2(b.x - a.x, b.z - a.z);
    }
    // body yaw: toward the speaker (not when seated), else the routine heading
    let target = n.homeYaw;
    const toSpeaker = Math.atan2(n.tx - n.x, n.tz - n.z);
    if (talking && n.mode !== 'sit') target = toSpeaker;
    n.yaw = wrap(n.yaw + wrap(target - n.yaw) * (1 - Math.exp(-dt * (talking ? 5 : 4))));
    // head: finishes the turn toward the speaker
    const hw = talking ? THREE.MathUtils.clamp(wrap(toSpeaker - n.yaw), -1.1, 1.1) : 0;
    n.headYaw += (hw - n.headYaw) * (1 - Math.exp(-dt * 6));
    n.collider.x = n.x;
    n.collider.z = n.z;
  }

  private pathPos(n: Npc) {
    const pts = n.path!;
    const cum = n.cum;
    let k = n.seg;
    // advance (or wrap) the segment cursor
    for (let guard = 0; guard <= pts.length; guard++) {
      if (n.s >= cum[k] && n.s < cum[k + 1]) break;
      k = (k + 1) % pts.length;
    }
    n.seg = k;
    const a = pts[k];
    const b = pts[(k + 1) % pts.length];
    const len = cum[k + 1] - cum[k];
    const f = len > 1e-6 ? (n.s - cum[k]) / len : 0;
    n.x = a.x + (b.x - a.x) * f;
    n.z = a.z + (b.z - a.z) * f;
  }

  // ── animation → instance matrices ─────────────────────────────────────────
  private pose(i: number, n: Npc, t: number) {
    const tt = t + n.phaseOff;
    let hipY = HIP_Y;
    let hipYaw = 0;
    let lean = 0;
    let twist = 0;
    let side = 0;
    let nod = 0;
    let head = n.headYaw;
    let aLf = 0.05;
    let aRf = 0.05;
    let aO = 0.12;
    let lU = 0;
    let rU = 0;
    let lK = 0.04;
    let rK = 0.04;
    const talking = n.talk > 0;

    if (n.mode === 'sit') {
      hipY = 0.5;
      const u = 1.5;
      const need = hipY - FOOT - THIGH * Math.cos(u);
      const shinFwd = Math.acos(THREE.MathUtils.clamp(need / SHIN, -1, 1));
      lU = rU = u;
      lK = rK = u - shinFwd;
      lean = 0.06 + 0.015 * Math.sin(tt * 1.4);
      aLf = aRf = 0.6;
      aO = 0.1;
      if (!talking) head += 0.4 * Math.sin(tt * 0.23);
      nod = 0.06 * Math.sin(tt * 0.5);
    } else if (n.mode === 'walk' && n.speed > 0.05) {
      const gw = Math.min(1, n.speed / n.baseSpeed);
      const ph = (n.s / (2 * STEP) + n.phaseOff) * Math.PI * 2;
      const sn = Math.sin(ph);
      const cs = Math.cos(ph);
      const A = 0.42 * gw;
      lU = A * sn;
      rU = -A * sn;
      lK = 0.06 + gw * (0.08 + 0.7 * Math.max(0, cs));
      rK = 0.06 + gw * (0.08 + 0.7 * Math.max(0, -cs));
      aLf = 0.04 - 0.38 * gw * sn;
      aRf = 0.04 + 0.38 * gw * sn;
      lean = 0.05 * gw;
      twist = 0.08 * sn * gw;
      hipYaw = -0.08 * sn * gw;
      const dl = THIGH * Math.cos(lU) + SHIN * Math.cos(lU - lK);
      const dr = THIGH * Math.cos(rU) + SHIN * Math.cos(rU - rK);
      hipY = Math.max(dl, dr) + FOOT;
    } else if (n.mode === 'work' && !talking) {
      lean = 0.22 + 0.04 * Math.sin(tt * 2.1);
      twist = 0.12 * Math.sin(tt * 3.0);
      aLf = 0.95 + 0.32 * Math.sin(tt * 6.2);
      aRf = 0.95 + 0.32 * Math.sin(tt * 6.2 + Math.PI);
      aO = 0.18;
      nod = 0.32;
      lK = rK = 0.15;
      lU = rU = 0.06;
      hipY = THIGH * Math.cos(0.06) + SHIN * Math.cos(0.06 - 0.15) + FOOT;
    } else {
      // idle (also walkers that stopped to talk, workers mid-conversation)
      const sw = Math.sin(tt * 0.6);
      side = 0.025 * sw;
      hipYaw = 0.04 * sw;
      lean = 0.015 * Math.sin(tt * 1.6);
      lK = 0.04 + 0.1 * Math.max(0, sw);
      rK = 0.04 + 0.1 * Math.max(0, -sw);
      hipY = HIP_Y - 0.012 * Math.abs(sw);
      if (!talking) head += 0.5 * Math.sin(tt * 0.21) * Math.sin(tt * 0.13);
      else {
        // chatting: a hand gesture and nods
        aRf = 0.35 + 0.25 * Math.max(0, Math.sin(tt * 2.3));
        nod = 0.08 * Math.sin(tt * 3.1);
      }
    }

    const s = n.scale;
    const e = this.e;
    const local = (out: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry: number, rz: number) => {
      out.makeRotationFromEuler(e.set(rx, ry, rz));
      return out.setPosition(x, y, z);
    };
    // root: position, heading, uniform scale (no shear on rotated limbs)
    this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, n.yaw);
    this.mRoot.compose(this.vPos.set(n.x, n.y, n.z), this.q, this.vScl.set(s, s, s));
    this.mHips.multiplyMatrices(this.mRoot, local(this.mA, 0, hipY, 0, 0, hipYaw, side * 1.2));
    this.mTorso.multiplyMatrices(this.mHips, local(this.mA, 0, 0, 0, lean, twist, 0));
    // torso mesh gets the per-NPC width (not inherited by head / arms)
    this.mB.makeScale(n.width, 1, n.width);
    this.meshes.torso.setMatrixAt(i, this.mC.multiplyMatrices(this.mTorso, this.mB));
    if (n.apronIdx >= 0) this.meshes.apron.setMatrixAt(n.apronIdx, this.mC);

    this.mHead.multiplyMatrices(this.mTorso, local(this.mA, 0, NECK_Y, 0, nod - lean * 0.5, head, 0));
    this.meshes.head.setMatrixAt(i, this.mHead);
    this.meshes.hair.setMatrixAt(i, this.mHead);
    if (n.hatIdx >= 0) this.meshes.hat.setMatrixAt(n.hatIdx, this.mHead);

    // arms (single segment): rx = −forward, rz = ±outward
    const w = n.width;
    this.meshes.arm.setMatrixAt(i * 2, this.mC.multiplyMatrices(this.mTorso, local(this.mA, SHO_X * w, SHO_Y, 0, -aLf, 0, aO)));
    this.meshes.arm.setMatrixAt(i * 2 + 1, this.mC.multiplyMatrices(this.mTorso, local(this.mA, -SHO_X * w, SHO_Y, 0, -aRf, 0, -aO)));

    // legs: thigh from the hips, shin from the thigh; side sway compensated so feet stay put
    const comp = (side * 1.2 * HIP_Y) / (THIGH + SHIN);
    for (let k = 0; k < 2; k++) {
      const sx = k === 0 ? 1 : -1;
      const u = k === 0 ? lU : rU;
      const kn = k === 0 ? lK : rK;
      this.mB.multiplyMatrices(this.mHips, local(this.mA, sx * HIP_W * w, 0, 0, -u, 0, -comp + sx * 0.02));
      this.meshes.thigh.setMatrixAt(i * 2 + k, this.mB);
      this.meshes.shin.setMatrixAt(i * 2 + k, this.mC.multiplyMatrices(this.mB, local(this.mA, 0, -THIGH, 0, kn, 0, 0)));
    }
  }

  private hide(i: number, n: Npc) {
    const z = this.zero;
    const m = this.meshes;
    m.torso.setMatrixAt(i, z);
    m.head.setMatrixAt(i, z);
    m.hair.setMatrixAt(i, z);
    if (n.hatIdx >= 0) m.hat.setMatrixAt(n.hatIdx, z);
    if (n.apronIdx >= 0) m.apron.setMatrixAt(n.apronIdx, z);
    for (let k = 0; k < 2; k++) {
      m.arm.setMatrixAt(i * 2 + k, z);
      m.thigh.setMatrixAt(i * 2 + k, z);
      m.shin.setMatrixAt(i * 2 + k, z);
    }
  }

  dispose() {
    for (const m of Object.values(this.meshes)) m.dispose();
    for (const g of this.geos) g.dispose();
    this.group.removeFromParent();
    this.meshes = {};
    this.npcs = [];
    this.byId.clear();
    this.cols = [];
  }
}
