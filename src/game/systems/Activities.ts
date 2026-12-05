// Activity runtime: courses (time trials + handling slaloms), photo
// challenges and deliveries. Pure logic: the Game feeds it positions and
// events, and renders what it exposes (gates, cones, marker, timer).
import type { ActivityDef, Gate } from '../world/maps/types';
import type { TimeOfDay } from '../world/Environment';
import type { ActivityProgress } from '../save';

export type CourseDef = Extract<ActivityDef, { kind: 'course' }>;
export type DeliveryDef = Extract<ActivityDef, { kind: 'delivery' }>;

export interface ActivityResult {
  id: string;
  name: string;
  success: boolean;
  time?: number;
  medal?: 'gold' | 'silver' | 'bronze';
  reward: number;
  first: boolean;
  message: string;
}

/** Signed side of a gate line: + in front (direction of travel), − behind. */
function gateSide(g: Gate, x: number, z: number) {
  const fx = Math.sin(g.heading);
  const fz = Math.cos(g.heading);
  return (x - g.x) * fx + (z - g.z) * fz;
}
function gateLateral(g: Gate, x: number, z: number) {
  const fx = Math.sin(g.heading);
  const fz = Math.cos(g.heading);
  return (x - g.x) * fz - (z - g.z) * fx;
}

export class Activities {
  running: { def: CourseDef; t: number; gate: number; penalty: number; hit: Set<number> } | null = null;
  delivery: { def: DeliveryDef; t: number } | null = null;
  /** Tracked activity (shown in the HUD + marker). */
  tracked: string | null = null;
  private lastPos: { x: number; z: number } | null = null;
  onResult?: (r: ActivityResult) => void;
  onGate?: (index: number, total: number) => void;
  onConeHit?: (index: number) => void;
  onStart?: (def: ActivityDef) => void;

  constructor(
    public defs: ActivityDef[],
    public progress: Record<string, ActivityProgress>,
  ) {}

  get(id: string) {
    return this.defs.find((d) => d.id === id) ?? null;
  }

  isDone(id: string) {
    return !!this.progress[id]?.done;
  }

  /** Called every frame while riding (bike position). */
  updateRide(dt: number, x: number, z: number) {
    const prev = this.lastPos;
    this.lastPos = { x, z };
    if (this.delivery) {
      this.delivery.t += dt;
      if (this.delivery.t > this.delivery.def.limit) this.failDelivery('Out of time — the parcel was late.');
    }
    if (this.running) {
      const r = this.running;
      r.t += dt;
      // cones: touching one adds 2 s
      r.def.cones?.forEach((c, i) => {
        if (r.hit.has(i)) return;
        if ((c.x - x) ** 2 + (c.z - z) ** 2 < 0.75 * 0.75) {
          r.hit.add(i);
          r.penalty += 2;
          this.onConeHit?.(i);
        }
      });
      if (prev) {
        const g = r.def.gates[r.gate];
        if (this.crossed(g, prev.x, prev.z, x, z)) {
          r.gate++;
          if (r.gate >= r.def.gates.length) this.finishCourse();
          else this.onGate?.(r.gate, r.def.gates.length);
        }
      }
      if (this.running && this.running.t + this.running.penalty > r.def.limit) this.failCourse('Too slow — try again from the start gate.');
      return;
    }
    // not running: crossing a start gate (forwards) starts its course
    if (!prev || this.delivery) return;
    for (const d of this.defs) {
      if (d.kind !== 'course') continue;
      if (this.crossed(d.start, prev.x, prev.z, x, z)) {
        this.running = { def: d, t: 0, gate: 0, penalty: 0, hit: new Set() };
        this.tracked = d.id;
        this.onStart?.(d);
        break;
      }
    }
  }

  /** Clock keeps running (crashes cost time, they don't cancel). */
  tick(dt: number) {
    this.lastPos = null;
    if (this.running) this.running.t += dt;
    if (this.delivery) this.delivery.t += dt;
  }

  /** On foot: positions update but courses can't run. */
  updateFoot(dt: number) {
    this.lastPos = null;
    if (this.running) this.failCourse('Course abandoned.');
    if (this.delivery) {
      this.delivery.t += dt;
      if (this.delivery.t > this.delivery.def.limit) this.failDelivery('Out of time — the parcel was late.');
    }
  }

  private crossed(g: Gate, x0: number, z0: number, x1: number, z1: number) {
    const a = gateSide(g, x0, z0);
    const b = gateSide(g, x1, z1);
    if (!(a < 0 && b >= 0)) return false;
    const t = a / (a - b);
    const lx = x0 + (x1 - x0) * t;
    const lz = z0 + (z1 - z0) * t;
    return Math.abs(gateLateral(g, lx, lz)) <= g.hw;
  }

  cancel() {
    if (this.running) this.failCourse('Course cancelled.');
  }

  private finishCourse() {
    const r = this.running!;
    this.running = null;
    const time = r.t + r.penalty;
    const def = r.def;
    const medal: ActivityProgress['medal'] = time <= def.par ? 'gold' : time <= def.par * 1.25 ? 'silver' : 'bronze';
    const prev = this.progress[def.id];
    const first = !prev?.done;
    const best = prev?.best !== undefined ? Math.min(prev.best, time) : time;
    const rank = { gold: 3, silver: 2, bronze: 1 } as const;
    const bestMedal = prev?.medal && rank[prev.medal] > rank[medal] ? prev.medal : medal;
    // reward: full on first completion (scaled by medal), small bonus for a better medal later
    let reward = 0;
    const mult = medal === 'gold' ? 1 : medal === 'silver' ? 0.75 : 0.5;
    if (first) reward = Math.round(def.reward * mult);
    else if (prev?.medal && rank[medal] > rank[prev.medal]) reward = Math.round(def.reward * 0.25);
    this.progress[def.id] = { done: true, best, medal: bestMedal };
    if (this.tracked === def.id) this.tracked = null;
    this.onResult?.({ id: def.id, name: def.name, success: true, time, medal, reward, first, message: `${fmt(time)}${r.penalty ? ` (incl. +${r.penalty}s cones)` : ''} · par ${fmt(def.par)}` });
  }

  private failCourse(msg: string) {
    const r = this.running!;
    this.running = null;
    this.onResult?.({ id: r.def.id, name: r.def.name, success: false, reward: 0, first: false, message: msg });
  }

  // ── Deliveries ───────────────────────────────────────────────────────────
  /** Interacting with an interactable: may pick up or drop off a parcel. Returns a prompt label or null. */
  deliveryPrompt(interactId: string): string | null {
    if (this.delivery) return this.delivery.def.to === interactId ? `Deliver parcel (${this.delivery.def.name})` : null;
    const d = this.defs.find((a) => a.kind === 'delivery' && a.from === interactId) as DeliveryDef | undefined;
    if (!d || (this.isDone(d.id) && this.tracked !== d.id)) return null;
    return `Pick up parcel (${d.name})${this.isDone(d.id) ? ' · again' : ''}`;
  }

  /** Returns true if the interaction was handled as a delivery step. */
  deliveryInteract(interactId: string): boolean {
    if (this.delivery) {
      if (this.delivery.def.to !== interactId) return false;
      const def = this.delivery.def;
      const t = this.delivery.t;
      this.delivery = null;
      const first = !this.isDone(def.id);
      this.progress[def.id] = { done: true, best: Math.min(this.progress[def.id]?.best ?? Infinity, t) };
      if (this.tracked === def.id) this.tracked = null;
      this.onResult?.({ id: def.id, name: def.name, success: true, time: t, reward: first ? def.reward : Math.round(def.reward * 0.3), first, message: `Delivered in ${fmt(t)}` });
      return true;
    }
    const d = this.defs.find((a) => a.kind === 'delivery' && a.from === interactId) as DeliveryDef | undefined;
    if (!d || this.running || (this.isDone(d.id) && this.tracked !== d.id)) return false;
    this.delivery = { def: d, t: 0 };
    this.tracked = d.id;
    this.onStart?.(d);
    return true;
  }

  private failDelivery(msg: string) {
    const d = this.delivery!;
    this.delivery = null;
    this.onResult?.({ id: d.def.id, name: d.def.name, success: false, reward: 0, first: false, message: msg });
  }

  // ── Photos ───────────────────────────────────────────────────────────────
  /** A photo was taken at (x,z) at time `tod`: complete matching challenges. */
  photoTaken(x: number, z: number, tod: TimeOfDay): ActivityResult[] {
    const out: ActivityResult[] = [];
    for (const d of this.defs) {
      if (d.kind !== 'photo' || this.isDone(d.id)) continue;
      if ((d.x - x) ** 2 + (d.z - z) ** 2 > d.r * d.r) continue;
      if (d.time && d.time !== tod) {
        out.push({ id: d.id, name: d.name, success: false, reward: 0, first: false, message: `Come back at ${d.time} for this shot.` });
        continue;
      }
      this.progress[d.id] = { done: true };
      if (this.tracked === d.id) this.tracked = null;
      const r: ActivityResult = { id: d.id, name: d.name, success: true, reward: d.reward, first: true, message: 'Great shot!' };
      out.push(r);
      this.onResult?.(r);
    }
    return out;
  }

  /** Where the tracked objective is (for marker + HUD distance). */
  target(lookup: (interactId: string) => { x: number; y: number; z: number } | null): { x: number; y: number; z: number; label: string } | null {
    if (this.running) {
      const g = this.running.def.gates[this.running.gate];
      return { x: g.x, y: g.y, z: g.z, label: `Gate ${this.running.gate + 1}/${this.running.def.gates.length}` };
    }
    if (this.delivery) {
      const p = lookup(this.delivery.def.to);
      return p ? { ...p, label: 'Deliver the parcel' } : null;
    }
    if (!this.tracked) return null;
    const d = this.get(this.tracked);
    if (!d) return null;
    if (d.kind === 'course') return { x: d.start.x, y: d.start.y, z: d.start.z, label: 'Ride through the start gate' };
    if (d.kind === 'photo') return { x: d.x, y: d.y, z: d.z, label: d.time ? `Take a photo here at ${d.time} (P)` : 'Take a photo here (P)' };
    const p = lookup(d.from);
    return p ? { ...p, label: 'Collect the parcel on foot' } : null;
  }
}

export function fmt(t: number) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
