// Forest Retreat art kit: low-poly templates only used by the forest map —
// the sacred giant cedar with its shimenawa rope, log cabins, tents, deer,
// ferns, a fire-lookout tower, logging-trestle bents, mossy lanterns and a
// little forest spring. All templates are vertex-coloured `Tpl`s for the
// shared batches (or InstancedMesh templates via `tplGeometry`).
import * as THREE from 'three';
import { M, part, tpl, type Tpl } from '../../lowpoly/batch';
import { box, cone, cyl, gableRoof, hipRoof, ico } from '../../lowpoly/kit';
import { blob, jitter, type PaletteKey } from '../../../style/lowpoly';

type C = THREE.ColorRepresentation | PaletteKey;

const _up = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();

/** A square beam from a to b (local coords), `t` thick. */
export function beam(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, t: number, color: C) {
  _d.set(b.x - a.x, b.y - a.y, b.z - a.z);
  const len = _d.length() || 0.01;
  _q.setFromUnitVectors(_up, _d.clone().normalize());
  const m = new THREE.Matrix4().compose(new THREE.Vector3((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), _q, new THREE.Vector3(1, 1, 1));
  return part(box(t, len, t), color, m);
}
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ── Sacred giant cedar (goshinboku) ─────────────────────────────────────────
export function giantCedarTpl(): Tpl {
  const p: THREE.BufferGeometry[] = [];
  const bark = '#5b3c2b';
  p.push(part(jitter(cyl(1.25, 1.95, 17, 9), 0.08, 3), bark, M(0, 8.4, 0)));
  p.push(part(jitter(cyl(1.9, 2.9, 1.8, 9), 0.12, 5), '#4e3325', M(0, 0.6, 0)));
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.3;
    p.push(part(cyl(0.22, 0.75, 2.4, 5), '#4e3325', M(Math.cos(a) * 2.2, 0.35, Math.sin(a) * 2.2, -a, 1, 1, 1, 0, Math.PI / 2 - 0.35)));
  }
  // moss on the roots
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.9;
    p.push(part(blob(0.7, 0, 20 + k, 0.2), 'moss', M(Math.cos(a) * 2.3, 0.45, Math.sin(a) * 2.3, 0, 1.2, 0.45, 1)));
  }
  // great tiers of foliage
  for (let i = 0; i < 7; i++) {
    const r = 8 - i * 0.95;
    p.push(part(jitter(cone(r, 6.2, 8), 0.35, 40 + i), i % 2 ? '#2f6a49' : '#3b7a52', M(0, 12.5 + i * 3.7, 0, i * 0.7)));
  }
  p.push(part(cone(1.3, 3.2, 6), '#2f6a49', M(0, 12.5 + 7 * 3.7 + 0.6, 0)));
  // shimenawa: twisted straw rope + paper shide
  p.push(part(new THREE.TorusGeometry(2.05, 0.3, 5, 16), '#dcc68e', M(0, 3.5, 0, 0, 1, 1, 1, Math.PI / 2)));
  p.push(part(new THREE.TorusGeometry(2.1, 0.18, 4, 16), '#c4a865', M(0, 3.22, 0, 0.2, 1, 1, 1, Math.PI / 2)));
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    const x = Math.cos(a) * 2.35;
    const z = Math.sin(a) * 2.35;
    const ry = -a + Math.PI / 2;
    p.push(part(box(0.32, 0.36, 0.03), 'white', M(x, 2.95, z, ry)));
    p.push(part(box(0.32, 0.36, 0.03), 'white', M(x + Math.cos(ry) * 0.12, 2.6, z - Math.sin(ry) * 0.12, ry)));
    p.push(part(box(0.32, 0.3, 0.03), 'white', M(x, 2.27, z, ry)));
  }
  for (const a of [-0.5, 0, 0.5]) p.push(part(cyl(0.05, 0.12, 0.7, 5), '#c4a865', M(Math.sin(a) * 2.35, 2.9, Math.cos(a) * 2.35)));
  return tpl(p);
}

/** Low tamagaki fence ring around the sacred tree (radius r). */
export function tamagakiTpl(r: number, gap = 1.6): Tpl {
  const p: THREE.BufferGeometry[] = [];
  const n = 20;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.abs(x) < gap && z > 0) continue; // opening at the front (+Z)
    p.push(part(box(0.18, 1.1, 0.18), '#e9e2cf', M(x, 0.55, z)));
    const a2 = ((k + 1) / n) * Math.PI * 2 + Math.PI / 2;
    const x2 = Math.cos(a2) * r;
    const z2 = Math.sin(a2) * r;
    if (Math.abs(x2) < gap && z2 > 0) continue;
    p.push(beam(v3(x, 0.95, z), v3(x2, 0.95, z2), 0.1, '#e9e2cf'));
    p.push(beam(v3(x, 0.5, z), v3(x2, 0.5, z2), 0.08, '#e9e2cf'));
  }
  return tpl(p);
}

/** Offering box (saisen-bako) with a bell rope. Front faces +Z. */
export function offeringTpl(): Tpl {
  return tpl([
    part(box(1.4, 0.8, 0.8), 'wood', M(0, 0.4, 0)),
    part(box(1.5, 0.08, 0.9), 'woodDark', M(0, 0.84, 0)),
    for3((x) => part(box(0.06, 0.04, 0.8), 'woodDark', M(x, 0.9, 0)), [-0.45, -0.15, 0.15, 0.45]),
    part(box(0.12, 2.6, 0.12), 'woodDark', M(-0.9, 1.3, -0.3)),
    part(box(0.12, 2.6, 0.12), 'woodDark', M(0.9, 1.3, -0.3)),
    part(box(2, 0.14, 0.14), 'woodDark', M(0, 2.6, -0.3)),
    part(ico(0.2, 0), 'gold', M(0, 2.35, -0.3)),
    part(cyl(0.05, 0.06, 1.4, 5), '#e2553e', M(0, 1.55, -0.2)),
  ].flat());
}
function for3(f: (x: number) => THREE.BufferGeometry, xs: number[]) {
  return xs.map(f);
}

// ── Log cabin ───────────────────────────────────────────────────────────────
/** Stacked-log cabin, front (door, porch) faces +Z. Returns body + window glow. */
export function logCabinTpls(w = 7, d = 5.5, h = 3, roof: C = '#5d4a3e', seed = 1) {
  const p: THREE.BufferGeometry[] = [];
  const logs = Math.round(h / 0.36);
  p.push(part(box(w + 0.6, 0.5, d + 0.6), 'stone', M(0, 0.0, 0)));
  for (let i = 0; i < logs; i++) {
    const y = 0.4 + i * 0.36;
    const c: C = (i + seed) % 3 === 0 ? '#9a6a48' : i % 2 ? 'wood' : '#b07e57';
    for (const s of [-1, 1]) {
      p.push(part(cyl(0.2, 0.2, w + 0.7, 6), c, M(0, y, (s * d) / 2, 0, 1, 1, 1, 0, Math.PI / 2)));
      p.push(part(cyl(0.2, 0.2, d + 0.7, 6), c, M((s * w) / 2, y + 0.18, 0, 0, 1, 1, 1, Math.PI / 2)));
    }
  }
  const top = 0.4 + logs * 0.36;
  p.push(part(gableRoof(w - 0.1, d, 1.9), 'wood', M(0, top - 0.05, 0)));
  p.push(part(gableRoof(w + 1.4, d + 1.7, 2.15), roof, M(0, top, 0)));
  // door + porch
  p.push(part(box(1.1, 2.0, 0.12), 'woodDark', M(w * 0.18, 1.35, d / 2 + 0.22)));
  p.push(part(box(w, 0.2, 1.8), 'woodLight', M(0, 0.32, d / 2 + 1.1)));
  for (const x of [-w / 2 + 0.3, w / 2 - 0.3]) p.push(part(cyl(0.13, 0.15, 2.5, 6), 'woodDark', M(x, 1.55, d / 2 + 1.85)));
  p.push(part(box(w + 0.3, 0.14, 2.2), roof, M(0, 2.85, d / 2 + 1.05, 0, 1, 1, 1, 0.22)));
  // chimney
  p.push(part(box(0.8, 3.4, 0.8), 'stone', M(-w * 0.3, top + 0.8, -d * 0.18)));
  p.push(part(box(0.95, 0.2, 0.95), 'rockDark', M(-w * 0.3, top + 2.5, -d * 0.18)));
  // firewood under the porch
  for (let k = 0; k < 9; k++) p.push(part(cyl(0.13, 0.13, 0.9, 6), k % 2 ? '#c9a27e' : '#b5896a', M(-w / 2 + 0.7 + (k % 3) * 0.28, 0.55 + Math.floor(k / 3) * 0.26, d / 2 + 1.2, Math.PI / 2, 1, 1, 1, Math.PI / 2)));
  const g: THREE.BufferGeometry[] = [
    part(box(1.2, 0.9, 0.06), '#ffd98a', M(-w * 0.2, 1.7, d / 2 + 0.24)),
    part(box(0.06, 0.9, 1.2), '#ffd98a', M(w / 2 + 0.24, 1.7, 0)),
    part(box(0.06, 0.9, 1.2), '#ffd98a', M(-w / 2 - 0.24, 1.7, 0)),
  ];
  return { body: tpl(p), glow: tpl(g) };
}

// ── Campsite ────────────────────────────────────────────────────────────────
/** A-frame tent, ridge along X, door at +X end. */
export function tentTpl(color: C, len = 2.8, wid = 2.3, h = 1.7): Tpl {
  return tpl([
    part(box(len + 0.6, 0.06, wid + 0.6), '#7d8a6a', M(0, 0.03, 0)),
    part(gableRoof(len, wid, h), color, M(0, 0.05, 0)),
    part(gableRoof(0.05, wid * 0.5, h * 0.62), '#3a2f2c', M(len / 2 + 0.01, 0.05, 0)),
    part(cyl(0.03, 0.03, h + 0.3, 4), 'woodDark', M(len / 2 + 0.1, (h + 0.3) / 2, 0)),
    part(cyl(0.03, 0.03, h + 0.3, 4), 'woodDark', M(-len / 2 - 0.1, (h + 0.3) / 2, 0)),
  ]);
}

/** Stone fire ring with crossed logs (lit part). */
export function fireRingTpl(): Tpl {
  const p: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2;
    p.push(part(ico(0.28, 0), k % 2 ? 'rock' : 'rockDark', M(Math.cos(a) * 0.95, 0.16, Math.sin(a) * 0.95, a)));
  }
  for (const a of [0.3, 1.3, 2.4]) p.push(part(cyl(0.11, 0.13, 1.2, 5), '#6e4a36', M(0, 0.22, 0, a, 1, 1, 1, Math.PI / 2 - 0.25)));
  p.push(part(cyl(0.55, 0.6, 0.06, 8), '#3a302c', M(0, 0.04, 0)));
  return tpl(p);
}
/** Flame (for a glow InstancedMesh): origin at the base. */
export function flameTpl(): Tpl {
  return tpl([part(cone(0.42, 1.0, 5), '#ffb347', M(0, 0.5, 0)), part(cone(0.24, 0.75, 5), '#ffe27a', M(0.05, 0.42, 0.02, 0.7))]);
}
/** Seating log (along X). */
export function seatLogTpl(len = 2.2): Tpl {
  return tpl([part(cyl(0.26, 0.28, len, 7), '#8a6249', M(0, 0.26, 0, 0, 1, 1, 1, 0, Math.PI / 2)), part(cyl(0.2, 0.2, 0.02, 7), '#d7b48a', M(len / 2 + 0.01, 0.26, 0, 0, 1, 1, 1, 0, Math.PI / 2))]);
}

// ── Deer (instanced, two parts so heads can graze) ──────────────────────────
const DEER = '#a8714a';
/** Body + legs; origin at the ground between the feet, facing +Z. */
export function deerBodyTpl(): Tpl {
  const p: THREE.BufferGeometry[] = [
    part(jitter(box(0.5, 0.55, 1.25), 0.03, 4), DEER, M(0, 1.05, 0)),
    part(box(0.36, 0.18, 0.9), '#e9dcc4', M(0, 0.8, 0)),
    part(box(0.2, 0.22, 0.12), '#f6efe3', M(0, 1.2, -0.66)),
  ];
  for (const x of [-0.16, 0.16]) for (const z of [-0.45, 0.45]) p.push(part(cyl(0.06, 0.045, 0.85, 4), '#7a5238', M(x, 0.42, z)));
  return tpl(p);
}
/** Neck + head with pivot at the shoulder (place at body + (0, 1.2, 0.5)). */
export function deerHeadTpl(stag = false): Tpl {
  const p: THREE.BufferGeometry[] = [
    part(cyl(0.11, 0.15, 0.7, 5), DEER, M(0, 0.26, 0.14, 0, 1, 1, 1, 0.45)),
    part(jitter(box(0.22, 0.24, 0.44), 0.02, 9), DEER, M(0, 0.6, 0.38)),
    part(box(0.12, 0.1, 0.1), '#3a2f2c', M(0, 0.56, 0.62)),
    part(box(0.07, 0.2, 0.14), DEER, M(-0.15, 0.78, 0.26, 0, 1, 1, 1, 0, 0.6)),
    part(box(0.07, 0.2, 0.14), DEER, M(0.15, 0.78, 0.26, 0, 1, 1, 1, 0, -0.6)),
  ];
  if (stag) {
    for (const s of [-1, 1]) {
      p.push(beam(v3(s * 0.08, 0.7, 0.3), v3(s * 0.3, 1.25, 0.2), 0.05, '#e6d6b8'));
      p.push(beam(v3(s * 0.2, 0.98, 0.25), v3(s * 0.12, 1.2, 0.45), 0.04, '#e6d6b8'));
      p.push(beam(v3(s * 0.3, 1.25, 0.2), v3(s * 0.44, 1.45, 0.1), 0.04, '#e6d6b8'));
    }
  }
  return tpl(p);
}

// ── Undergrowth ─────────────────────────────────────────────────────────────
export function fernTpls(): Tpl[] {
  const out: Tpl[] = [];
  for (let v = 0; v < 2; v++) {
    const p: THREE.BufferGeometry[] = [];
    const n = 6 + v;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + v * 0.4;
      const g = new THREE.PlaneGeometry(0.3, 1.2).rotateX(-Math.PI / 2);
      g.translate(0, 0, 0.6);
      p.push(part(g, k % 2 ? '#5e9a56' : '#4c8a4e', M(0, 0.12, 0, a, 1, 1, 1, -0.55 + (k % 3) * 0.12)));
    }
    out.push(tpl(p));
  }
  return out;
}

/** Moss-covered fallen log along X. */
export function fallenLogTpl(len = 7): Tpl {
  return tpl([
    part(jitter(cyl(0.45, 0.55, len, 7), 0.05, 8), '#6e5440', M(0, 0.4, 0, 0, 1, 1, 1, 0, Math.PI / 2)),
    part(cyl(0.4, 0.4, 0.02, 7), '#c9a27e', M(len / 2 + 0.01, 0.4, 0, 0, 1, 1, 1, 0, Math.PI / 2)),
    part(blob(0.55, 0, 2, 0.2), 'moss', M(-len * 0.2, 0.78, 0, 0, 1.8, 0.4, 1)),
    part(blob(0.5, 0, 5, 0.2), '#7aa86a', M(len * 0.22, 0.75, 0.05, 0, 1.5, 0.4, 0.9)),
    part(cone(0.18, 0.3, 5), '#e8d9b0', M(len * 0.05, 0.95, 0.3)),
    part(cone(0.14, 0.24, 5), '#e8d9b0', M(len * 0.1, 0.9, 0.38)),
  ]);
}

// ── Moss-covered stone lantern ──────────────────────────────────────────────
export function mossLanternTpl(): Tpl {
  const s = '#a9ab9a';
  return tpl([
    part(cyl(0.5, 0.6, 0.3, 6), s, M(0, 0.15, 0)),
    part(cyl(0.16, 0.2, 1.2, 6), s, M(0, 0.9, 0)),
    part(cyl(0.45, 0.35, 0.25, 6), s, M(0, 1.6, 0)),
    part(cone(0.62, 0.5, 6), s, M(0, 2.45, 0)),
    part(ico(0.12, 0), s, M(0, 2.78, 0)),
    part(blob(0.52, 0, 3, 0.2), 'moss', M(0, 2.5, 0, 0, 1.15, 0.35, 1.15)),
    part(blob(0.55, 0, 6, 0.2), '#6f9e5e', M(0.1, 0.32, 0, 0, 1.1, 0.35, 1.1)),
    part(blob(0.2, 0, 7, 0.2), 'moss', M(0.12, 1.05, 0.1, 0, 1, 1.8, 1)),
  ]);
}
export function lanternGlowTpl(): Tpl {
  return tpl([part(box(0.48, 0.42, 0.48), '#ffcf8a', M(0, 1.95, 0))]);
}

// ── Fire lookout tower ──────────────────────────────────────────────────────
/** Timber fire-lookout tower; cab floor at `h`. Body + window glow. */
export function fireTowerTpls(h = 15) {
  const p: THREE.BufferGeometry[] = [];
  const b = 2.6;
  const t = 1.7;
  const wood = '#8a6249';
  const corner = (sx: number, sz: number, y: number) => {
    const k = y / h;
    const r = b + (t - b) * k;
    return v3(sx * r, y, sz * r);
  };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    p.push(beam(corner(sx, sz, 0), corner(sx, sz, h), 0.32, wood));
    p.push(part(box(0.8, 0.5, 0.8), 'stone', M(sx * b, 0.2, sz * b)));
  }
  const levels = [0.5, h * 0.33, h * 0.66, h];
  for (let i = 0; i < levels.length; i++) {
    const y = levels[i];
    const cs = [corner(-1, -1, y), corner(1, -1, y), corner(1, 1, y), corner(-1, 1, y)];
    for (let k = 0; k < 4; k++) p.push(beam(cs[k], cs[(k + 1) % 4], 0.18, wood));
    if (i < levels.length - 1) {
      const y2 = levels[i + 1];
      const up = [corner(-1, -1, y2), corner(1, -1, y2), corner(1, 1, y2), corner(-1, 1, y2)];
      for (let k = 0; k < 4; k++) p.push(beam(cs[k], up[(k + 1) % 4], 0.12, '#6e4a36'));
    }
  }
  // zig-zag stairs inside the legs
  const flights = 6;
  for (let f = 0; f < flights; f++) {
    const y0 = (h / flights) * f;
    const y1 = (h / flights) * (f + 1);
    const dir = f % 2 ? -1 : 1;
    p.push(beam(v3(-dir * 1.1, y0 + 0.1, 0.5), v3(dir * 1.1, y1, 0.5), 0.5, '#b07e57'));
    p.push(part(box(0.9, 0.12, 0.9), '#b07e57', M(dir * 1.3, y1, 0.5)));
  }
  // cab
  p.push(part(box(t * 2 + 1.6, 0.3, t * 2 + 1.6), 'woodLight', M(0, h + 0.15, 0)));
  p.push(part(box(t * 2 + 0.4, 1.1, t * 2 + 0.4), '#c8a27a', M(0, h + 0.85, 0)));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.push(part(box(0.16, 2.3, 0.16), 'woodDark', M(sx * (t + 0.2), h + 1.45, sz * (t + 0.2))));
  p.push(part(box(t * 2 + 0.5, 0.2, t * 2 + 0.5), 'woodDark', M(0, h + 2.55, 0)));
  p.push(part(hipRoof(t * 2 + 2.2, t * 2 + 2.2, 1.5), 'roofRed', M(0, h + 2.65, 0)));
  // catwalk rail
  const e = t + 0.8;
  for (const [ax, az, bx, bz] of [
    [-e, -e, e, -e],
    [e, -e, e, e],
    [e, e, -e, e],
    [-e, e, -e, -e],
  ]) {
    p.push(beam(v3(ax, h + 1.15, az), v3(bx, h + 1.15, bz), 0.09, 'woodDark'));
    p.push(beam(v3(ax, h + 0.3, az), v3(ax, h + 1.15, az), 0.09, 'woodDark'));
  }
  p.push(part(cyl(0.04, 0.04, 2.2, 4), '#9aa0a8', M(t * 0.6, h + 3.9, 0)));
  const g = [part(box(t * 2 + 0.45, 1.0, t * 2 + 0.45), '#e8f2f0', M(0, h + 1.9, 0))];
  return { body: tpl(p), glow: tpl(g) };
}

// ── Logging-railway trestle ─────────────────────────────────────────────────
/** One timber bent `h` tall (top at y=0, feet at y=-h), spanning local Z. */
export function trestleBentTpl(h: number): Tpl {
  const p: THREE.BufferGeometry[] = [];
  const wood = '#7a5a43';
  const topZ = 1.25;
  const botZ = 1.25 + h * 0.09;
  for (const s of [-1, 1]) {
    p.push(beam(v3(0, -h - 0.3, s * botZ), v3(0, -0.5, s * topZ), 0.34, wood));
    p.push(beam(v3(0, -h - 0.3, s * (botZ * 0.45)), v3(0, -0.5, s * 0.45), 0.3, wood));
    p.push(part(box(0.9, 0.4, 0.9), 'stone', M(0, -h - 0.15, s * botZ)));
  }
  p.push(part(box(0.42, 0.42, topZ * 2 + 0.9), '#6e4a36', M(0, -0.55, 0)));
  const sec = Math.max(1, Math.round(h / 3.6));
  for (let i = 0; i < sec; i++) {
    const ya = -0.6 - (h * i) / sec;
    const yb = -0.6 - (h * (i + 1)) / sec;
    const za = topZ + (botZ - topZ) * ((-ya - 0.5) / h);
    const zb = topZ + (botZ - topZ) * ((-yb - 0.5) / h);
    const s = i % 2 ? 1 : -1;
    p.push(beam(v3(0.08, ya, s * za), v3(0.08, yb, -s * zb), 0.16, '#6e4a36'));
    p.push(part(box(0.18, 0.2, zb * 2 + 0.4), '#6e4a36', M(0.1, yb + 0.2, 0)));
  }
  return tpl(p);
}

/** Trestle deck from x0 to x1 along local X (top of rails ≈ y 0.3). */
export function trestleDeckParts(x0: number, x1: number, out: THREE.BufferGeometry[]) {
  const len = x1 - x0;
  const cx = (x0 + x1) / 2;
  for (const s of [-1, 1]) {
    out.push(part(box(len, 0.62, 0.36), '#6e4a36', M(cx, -0.38, s * 0.95)));
    out.push(part(box(len, 0.14, 0.12), '#5d5650', M(cx, 0.17, s * 0.72)));
    out.push(part(box(len, 0.25, 0.16), '#7a5a43', M(cx, 0.2, s * 1.45)));
  }
  for (let x = x0 + 0.3; x < x1; x += 0.62) out.push(part(box(0.26, 0.16, 3.1), '#8a6a50', M(x, 0.02, 0)));
}

// ── Forest spring (wakimizu) ────────────────────────────────────────────────
export function springTpl(): Tpl {
  return tpl([
    part(jitter(box(2.4, 0.7, 1.4), 0.06, 3), 'stone', M(0, 0.35, 0)),
    part(box(2.0, 0.06, 1.0), '#7fc6cf', M(0, 0.66, 0)),
    part(jitter(box(1.4, 1.6, 0.9), 0.1, 5), 'rockDark', M(0, 0.8, -1.1)),
    part(blob(0.6, 0, 4, 0.2), 'moss', M(0, 1.62, -1.1, 0, 1.2, 0.5, 1)),
    part(cyl(0.07, 0.07, 1.2, 6), '#9bbf6a', M(0, 1.25, -0.4, 0, 1, 1, 1, 1.25)),
    part(cyl(0.06, 0.06, 0.5, 6), '#9bbf6a', M(0, 1.35, -0.95)),
    part(box(0.2, 0.45, 0.05), '#cfeef2', M(0, 0.95, 0.15)),
    part(cyl(0.12, 0.1, 0.12, 6), 'woodLight', M(0.75, 0.75, 0.55)),
    part(cyl(0.02, 0.02, 0.6, 4), 'woodLight', M(0.75, 0.82, 0.25, 0, 1, 1, 1, 1.4)),
  ]);
}

/** Roadside chevron board for the hairpin (post + yellow board, arrows via geometry). */
export function chevronTpl(dir: 1 | -1): Tpl {
  const p: THREE.BufferGeometry[] = [part(box(0.12, 1.4, 0.12), '#5d6470', M(0, 0.7, 0)), part(box(1.0, 0.7, 0.08), '#f2c14e', M(0, 1.55, 0))];
  for (const y of [-0.15, 0.15]) p.push(part(box(0.42, 0.11, 0.04), 'black', M(0, 1.55 + y, 0.05, 0, 1, 1, 1, 0, dir * (y > 0 ? -0.75 : 0.75))));
  return tpl(p);
}

/** A ring of rocks + a small jizō (for the hairpin and the mountain-god shrine). */
export function jizoTpl(): Tpl {
  return tpl([
    part(box(1.0, 0.3, 0.8), 'stone', M(0, 0.15, 0)),
    part(cyl(0.2, 0.28, 0.6, 6), '#b8b2a7', M(0, 0.6, 0)),
    part(ico(0.22, 0), '#b8b2a7', M(0, 1.05, 0)),
    part(cone(0.3, 0.28, 6), 'red', M(0, 0.78, 0, 0, 1, 1, 1, Math.PI)),
    part(gableRoof(1.2, 1.0, 0.45), 'woodDark', M(0, 1.5, 0)),
    part(box(0.08, 1.5, 0.08), 'woodDark', M(-0.45, 0.75, -0.35)),
    part(box(0.08, 1.5, 0.08), 'woodDark', M(0.45, 0.75, -0.35)),
  ]);
}
