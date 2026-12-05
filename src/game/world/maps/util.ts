// Small helpers shared by map modules.
import * as THREE from 'three';
import type { Track } from '../Track';
import type { ActivityDef, Gate } from './types';
import type { MapKit, Site } from './places';

/** A gate across the road at `frac` (facing the direction of travel). */
export function gateAt(track: Track, frac: number, extra = 1.2): Gate {
  const f = track.frameAt(frac);
  return { x: f.p.x, y: f.p.y, z: f.p.z, heading: Math.atan2(f.t.x, f.t.z), hw: track.halfWidth + extra };
}

/** Road time trial from f0 to f1 (wrapping allowed) with n gates. Par from distance. */
export function roadTrial(track: Track, id: string, name: string, desc: string, f0: number, f1: number, n: number, opts: { avg?: number; reward?: number } = {}): ActivityDef {
  let span = f1 - f0;
  if (span <= 0) span += 1;
  const gates: Gate[] = [];
  for (let k = 1; k <= n; k++) gates.push(gateAt(track, (f0 + (span * k) / n) % 1));
  const dist = span * track.length;
  const avg = opts.avg ?? 18; // m/s gold average (~65 km/h)
  return { kind: 'course', style: 'timeTrial', id, name, desc, start: gateAt(track, f0), gates, par: Math.round(dist / avg), limit: Math.round(dist / 11), reward: opts.reward ?? 600 };
}

/** A classic cone slalom on a pad, laid out in site space along local X:
 *  cones in a line at `lz`, passed alternately on the left and right through
 *  gates beside each cone. Keep ≥ 6.5 m between cones for heavy cruisers. */
export function slalom(kit: MapKit, s: Site, id: string, name: string, desc: string, lz: number, x0: number, x1: number, cones: number, opts: { par?: number; reward?: number } = {}): ActivityDef {
  const pts: { x: number; z: number }[] = [];
  const gates: Gate[] = [];
  const step = (x1 - x0) / (cones + 1);
  const along = s.yaw + Math.PI / 2; // heading of local +X
  for (let k = 1; k <= cones; k++) {
    const lx = x0 + step * k;
    const c = kit.w(s, lx, lz);
    pts.push({ x: c.x, z: c.z });
    const side = k % 2 ? 1 : -1;
    // the gate spans from just beside the cone to 3 m out on the correct side
    const g = kit.w(s, lx, lz + side * 1.6);
    gates.push({ x: g.x, y: s.y, z: g.z, heading: along, hw: 1.5 });
  }
  const end = kit.w(s, x1, lz);
  gates.push({ x: end.x, y: s.y, z: end.z, heading: along, hw: 3 });
  const st = kit.w(s, x0, lz);
  // cone geometry is added by the game (shared instanced cones)
  return { kind: 'course', style: 'handling', id, name, desc, start: { x: st.x, y: s.y, z: st.z, heading: along, hw: 3 }, gates, cones: pts, par: opts.par ?? Math.round((x1 - x0) / 4.2), limit: 45, reward: opts.reward ?? 450 };
}

/** World point off the road (lateral metres from the centre line) at a fraction. */
export function offRoad(track: Track, frac: number, lateral: number) {
  const f = track.frameAt(frac);
  return new THREE.Vector3(f.p.x + f.r.x * lateral, f.p.y, f.p.z + f.r.z * lateral);
}
