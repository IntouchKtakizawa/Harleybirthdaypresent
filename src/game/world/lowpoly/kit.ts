// Low-poly scenery kit: painted templates for trees, rocks, houses, shrines,
// lanterns, birthday bunting, presents and balloons, plus clouds and a ring of
// faceted mountains. Everything here is meant to be stamped into a
// `ChunkBatch` (one draw call per chunk) or used as an InstancedMesh template.
import * as THREE from 'three';
import { PALETTE, blob, jitter, mountain, col, GLOW_MAT, VC_MAT, type PaletteKey } from '../../style/lowpoly';
import { ChunkBatch, M, part, tpl, tplGeometry, type Tpl } from './batch';
import type { SignAtlas } from './signs';

type C = THREE.ColorRepresentation | PaletteKey;
const P = PALETTE;

// ── Geometry shorthands ──────────────────────────────────────────────────────
export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
export const cyl = (rt: number, rb: number, h: number, seg = 6) => new THREE.CylinderGeometry(rt, rb, h, seg);
export const cone = (r: number, h: number, seg = 6) => new THREE.ConeGeometry(r, h, seg);
export const ico = (r: number, d = 0) => new THREE.IcosahedronGeometry(r, d);

/** A colour slightly varied, for organic variety in templates. */
export function vary(c: C, rnd: () => number, amt = 0.08) {
  const k = 1 + (rnd() - 0.5) * 2 * amt;
  return col(c).multiplyScalar(k);
}

/** Simple gable roof prism (ridge along X) with eaves: w × d footprint, h tall. */
export function gableRoof(w: number, d: number, h: number) {
  const s = new THREE.Shape();
  s.moveTo(-d / 2, 0);
  s.lineTo(d / 2, 0);
  s.lineTo(0, h);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
  g.translate(0, 0, -w / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

/** Hipped roof (4-sided pyramid stretched to a ridge). */
export function hipRoof(w: number, d: number, h: number) {
  const g = new THREE.CylinderGeometry(0.0001, 1, 1, 4, 1);
  g.rotateY(Math.PI / 4);
  g.translate(0, 0.5, 0);
  g.scale(w * 0.71, h, d * 0.71);
  // pull the top vertex into a ridge along X
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > h * 0.99) p.setX(i, p.getX(i) + (i % 2 ? 1 : -1) * (w - d) * 0.25);
  }
  g.computeVertexNormals();
  return g;
}

// ── Trees ────────────────────────────────────────────────────────────────────
export type TreeKind = 'cedar' | 'maple' | 'pine' | 'broadleaf' | 'cherry' | 'sakura' | 'palm' | 'bush' | 'cactus' | 'poplar';

const treeCache = new Map<string, Tpl[]>();

/** A few template variants per kind (different jitter seeds / colours). */
export function treeTpls(kind: TreeKind): Tpl[] {
  const hit = treeCache.get(kind);
  if (hit) return hit;
  const out: Tpl[] = [];
  for (let v = 0; v < 3; v++) {
    const seed = v * 31 + kind.length * 7;
    let s = seed;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const parts: THREE.BufferGeometry[] = [];
    const trunk = (h: number, r = 0.28, c: C = 'trunk', lean = 0) => parts.push(part(cyl(r * 0.7, r, h, 5), c, M(0, h / 2, 0, 0, 1, 1, 1, 0, lean)));
    switch (kind) {
      case 'cedar': {
        trunk(2.2, 0.3, 'woodDark');
        const tiers = 3;
        for (let i = 0; i < tiers; i++) {
          const r = 2.3 - i * 0.6;
          parts.push(part(jitter(cone(r, 3.0, 6), 0.12, seed + i), vary(i % 2 ? 'pine' : '#4a8a64', rnd, 0.06), M(0, 3.0 + i * 1.7, 0, rnd() * 3)));
        }
        break;
      }
      case 'pine': {
        trunk(3.2, 0.26, 'trunk', 0.05);
        const blobs = [
          [0, 4.2, 0, 1.9],
          [0.9, 5.2, 0.3, 1.4],
          [-0.7, 5.6, -0.3, 1.3],
        ];
        for (const [x, y, z, r] of blobs) parts.push(part(blob(r, 0, seed + x * 10, 0.15), vary('pine', rnd, 0.08), M(x, y, z, rnd() * 3, 1, 0.62, 1)));
        break;
      }
      case 'broadleaf':
      case 'maple':
      case 'cherry':
      case 'sakura': {
        const sak = kind === 'cherry' || kind === 'sakura';
        trunk(sak ? 2.2 : 2.6, sak ? 0.24 : 0.28, sak ? 'woodDark' : 'trunk');
        const c1: C = sak ? (v === 1 ? 'sakuraDeep' : 'sakura') : kind === 'maple' ? (v === 2 ? 'amber' : v === 1 ? 'mapleDeep' : 'maple') : v === 1 ? 'leafDeep' : 'leafGreen';
        const r0 = sak ? 2.2 : 2.0;
        const blobs = sak
          ? [
              [0, 3.6, 0, r0],
              [1.4, 3.2, 0.4, r0 * 0.7],
              [-1.3, 3.3, -0.3, r0 * 0.72],
              [0.2, 4.6, -0.5, r0 * 0.6],
            ]
          : [
              [0, 3.9, 0, r0],
              [0.9, 3.4, 0.6, r0 * 0.7],
              [-0.8, 4.4, -0.4, r0 * 0.66],
            ];
        for (const [x, y, z, r] of blobs) parts.push(part(blob(r, 0, seed + x * 13 + y, 0.18), vary(c1, rnd, 0.07), M(x, y, z, rnd() * 3, 1, sak ? 0.78 : 0.9, 1)));
        break;
      }
      case 'palm': {
        // curved segmented trunk
        let x = 0;
        let y = 0;
        for (let i = 0; i < 5; i++) {
          const seg = part(cyl(0.2, 0.26, 1.5, 5), i % 2 ? 'trunk' : 'woodLight', M(x, y + 0.75, 0, 0, 1, 1, 1, 0, -0.08 * i));
          parts.push(seg);
          x += 0.12 * i;
          y += 1.45;
        }
        for (let i = 0; i < 6; i++) {
          const leaf = new THREE.BoxGeometry(0.9, 0.08, 3.2);
          leaf.translate(0, 0, 1.6);
          const lp = leaf.attributes.position as THREE.BufferAttribute;
          for (let j = 0; j < lp.count; j++) {
            const z = lp.getZ(j);
            lp.setY(j, lp.getY(j) - z * z * 0.09);
            lp.setX(j, lp.getX(j) * (1 - z / 3.6));
          }
          parts.push(part(leaf, vary('palmLeaf', rnd, 0.1), M(x, y, 0, (i / 6) * Math.PI * 2 + v, 1, 1, 1, -0.25)));
        }
        parts.push(part(ico(0.35, 0), 'woodDark', M(x, y - 0.1, 0)));
        break;
      }
      case 'bush': {
        parts.push(part(blob(0.9, 0, seed, 0.2), vary('leafDeep', rnd, 0.1), M(0, 0.55, 0, 0, 1.2, 0.75, 1)));
        parts.push(part(blob(0.6, 0, seed + 3, 0.2), vary('leafGreen', rnd, 0.1), M(0.6, 0.5, 0.2, 0, 1, 0.8, 1)));
        break;
      }
      case 'cactus': {
        parts.push(part(cyl(0.32, 0.36, 3.2, 6), '#6fa86a', M(0, 1.6, 0)));
        parts.push(part(cyl(0.22, 0.22, 1.2, 6), '#6fa86a', M(0.6, 1.6, 0, 0, 1, 1, 1, 0, Math.PI / 2)));
        parts.push(part(cyl(0.2, 0.22, 1.1, 6), '#6fa86a', M(1.1, 2.2, 0)));
        parts.push(part(cyl(0.2, 0.2, 0.9, 6), '#6fa86a', M(-0.5, 2.0, 0, 0, 1, 1, 1, 0, Math.PI / 2)));
        parts.push(part(cyl(0.18, 0.2, 0.9, 6), '#6fa86a', M(-0.9, 2.5, 0)));
        break;
      }
      case 'poplar': {
        trunk(1.6, 0.22, 'trunk');
        parts.push(part(blob(1.2, 0, seed, 0.12), vary('leafGreen', rnd, 0.08), M(0, 4.0, 0, 0, 1, 2.6, 1)));
        break;
      }
    }
    out.push(tpl(parts));
  }
  treeCache.set(kind, out);
  return out;
}

/** Stamp trees into a batch. */
export function addTrees(b: ChunkBatch, kind: TreeKind, pts: { x: number; y: number; z: number }[], rnd: () => number, scale = 1) {
  const tpls = treeTpls(kind);
  for (const p of pts) {
    const s = (0.8 + rnd() * 0.55) * scale;
    const sy = s * (0.9 + rnd() * 0.3);
    b.add(tpls[Math.floor(rnd() * tpls.length)], M(p.x, p.y - 0.15, p.z, rnd() * Math.PI * 2, s, sy, s), 0.92 + rnd() * 0.16);
  }
}

// ── Rocks ────────────────────────────────────────────────────────────────────
let rockT: Tpl[] | null = null;
export function rockTpls() {
  if (rockT) return rockT;
  rockT = [0, 1, 2].map((i) => tpl([part(blob(1, i === 2 ? 1 : 0, 11 + i * 5, 0.28), 'rock', M(0, 0.3, 0, 0, 1, 0.7, 1))]));
  return rockT;
}
export function addRocks(b: ChunkBatch, pts: { x: number; y: number; z: number }[], rnd: () => number, color: C = 'rock', size = 1) {
  const t = rockTpls();
  const c = col(color);
  for (const p of pts) {
    const s = (0.6 + rnd() * 2.2) * size;
    b.add(t[Math.floor(rnd() * 3)], M(p.x, p.y - 0.2 * s, p.z, rnd() * 6, s, s * (0.6 + rnd() * 0.6), s * (0.8 + rnd() * 0.4)), c.clone().multiplyScalar(0.9 + rnd() * 0.2));
  }
}

// ── Japanese buildings ───────────────────────────────────────────────────────
/** Cute traditional house. Origin at ground centre, front faces +Z. */
export function japaneseHouse(seed: number): Tpl {
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const w = 6 + rnd() * 3;
  const d = 5 + rnd() * 2;
  const two = rnd() < 0.45;
  const h = two ? 4.8 : 3.0;
  const roofC: C = rnd() < 0.5 ? 'roofGrey' : rnd() < 0.5 ? 'roofBlue' : '#59606b';
  const parts: THREE.BufferGeometry[] = [];
  parts.push(part(box(w + 0.4, 2.8, d + 0.4), 'stone', M(0, -1.0, 0)));
  parts.push(part(box(w, h, d), 'plaster', M(0, 0.4 + h / 2, 0)));
  parts.push(part(box(w + 0.06, 1.3, d + 0.06), 'woodDark', M(0, 0.4 + 0.65, 0)));
  // posts
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) parts.push(part(box(0.24, h, 0.24), 'wood', M(x, 0.4 + h / 2, z)));
  // lattice front
  for (let i = 0; i < 7; i++) parts.push(part(box(0.08, 1.1, 0.06), 'wood', M(-w / 2 + 0.7 + i * ((w - 1.4) / 6), 2.1, d / 2 + 0.04)));
  // door + noren
  parts.push(part(box(1.3, 1.9, 0.08), 'woodDark', M(w * 0.18, 1.35, d / 2 + 0.05)));
  parts.push(part(box(1.4, 0.6, 0.04), rnd() < 0.5 ? '#3d5a8a' : 'vermilion', M(w * 0.18, 2.1, d / 2 + 0.11)));
  // windows (paper) upper
  if (two) for (const x of [-w * 0.25, w * 0.15]) parts.push(part(box(1.3, 0.8, 0.06), 'cream', M(x, 0.4 + h - 1.3, d / 2 + 0.04)));
  // roof
  parts.push(part(hipRoof(w + 1.6, d + 1.6, 1.8), roofC, M(0, 0.4 + h, 0)));
  parts.push(part(box(w * 0.5, 0.22, 0.32), roofC, M(0, 0.4 + h + 1.75, 0)));
  if (two) parts.push(part(hipRoof(w + 1.2, d + 1.2, 0.5), roofC, M(0, 0.4 + 2.5, 0, 0, 1, 1, 1)));
  return tpl(parts);
}

/** Vermilion torii; span = inner width between posts. Origin ground centre, faces +Z. */
export function toriiTpl(span = 10, height = 8, color: C = 'vermilion', top: C = 'lacquer'): Tpl {
  const parts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    parts.push(part(cyl(0.38, 0.46, height, 8), color, M((sx * span) / 2, height / 2, 0)));
    parts.push(part(cyl(0.56, 0.6, 0.6, 8), top, M((sx * span) / 2, 0.3, 0)));
  }
  parts.push(part(box(span + 1.6, 0.5, 0.45), color, M(0, height * 0.78, 0)));
  // gently curved kasagi from three boxes
  const w = span + 4.4;
  parts.push(part(box(w * 0.5, 0.55, 0.8), top, M(0, height * 0.94, 0)));
  for (const sx of [-1, 1]) parts.push(part(box(w * 0.3, 0.55, 0.8), top, M(sx * w * 0.36, height * 0.94 + 0.12, 0, 0, 1, 1, 1, 0, sx * 0.12)));
  parts.push(part(box(span + 2.6, 0.45, 0.65), color, M(0, height * 0.94 - 0.48, 0)));
  parts.push(part(box(0.9, 1.3, 0.2), top, M(0, height * 0.86, 0.14)));
  return tpl(parts);
}

/** Small shrine hall. */
export function shrineTpl(): Tpl {
  const p: THREE.BufferGeometry[] = [];
  p.push(part(box(10, 3.2, 8), 'stone', M(0, -0.8, 0)));
  p.push(part(box(6.6, 3.2, 4.8), 'wood', M(0, 2.4, 0)));
  p.push(part(box(6.7, 1.1, 4.9), 'plaster', M(0, 3.3, 0)));
  for (const x of [-3.2, -1.1, 1.1, 3.2]) p.push(part(cyl(0.18, 0.2, 3.4, 6), 'vermilion', M(x, 2.5, 2.6)));
  p.push(part(hipRoof(10, 8, 3.0), 'roofTeal', M(0, 4.0, 0)));
  p.push(part(box(4.6, 0.3, 0.4), 'roofTeal', M(0, 6.9, 0)));
  p.push(part(box(2, 0.8, 0.8), 'woodDark', M(0, 1.2, 3.2)));
  p.push(part(new THREE.TorusGeometry(1.4, 0.14, 4, 8, Math.PI), '#e8d49a', M(0, 4.0, 2.7, 0, 1, 1, 1, 0, Math.PI)));
  for (const x of [-0.8, 0, 0.8]) p.push(part(box(0.2, 0.6, 0.04), 'white', M(x, 3.4, 2.72)));
  return tpl(p);
}

/** Tiny roadside hokora (mini shrine) with a red bib jizō. */
export function hokoraTpl(): Tpl {
  const p: THREE.BufferGeometry[] = [];
  p.push(part(box(1.4, 0.5, 1.2), 'stone', M(0, 0.25, 0)));
  p.push(part(box(1.0, 1.0, 0.9), 'wood', M(0, 1.0, 0)));
  p.push(part(gableRoof(1.5, 1.4, 0.6), 'roofTeal', M(0, 1.5, 0)));
  p.push(part(ico(0.28, 0), 'stone', M(0.9, 0.85, 0.2)));
  p.push(part(cyl(0.22, 0.3, 0.55, 6), 'stone', M(0.9, 0.5, 0.2)));
  p.push(part(cone(0.32, 0.3, 6), 'red', M(0.9, 0.62, 0.2, 0, 1, 1, 1, Math.PI)));
  return tpl(p);
}

/** Stone lantern (tōrō) — stone parts. Glow box is separate (`stoneLanternGlow`). */
export function stoneLanternTpl(): Tpl {
  const p: THREE.BufferGeometry[] = [];
  p.push(part(cyl(0.5, 0.6, 0.3, 6), 'stone', M(0, 0.15, 0)));
  p.push(part(cyl(0.16, 0.2, 1.2, 6), 'stone', M(0, 0.9, 0)));
  p.push(part(cyl(0.45, 0.35, 0.25, 6), 'stone', M(0, 1.6, 0)));
  p.push(part(cone(0.62, 0.5, 6), 'stone', M(0, 2.45, 0)));
  p.push(part(ico(0.12, 0), 'stone', M(0, 2.78, 0)));
  return tpl(p);
}
export function stoneLanternGlow(): Tpl {
  return tpl([part(box(0.5, 0.45, 0.5), '#ffd49a', M(0, 1.95, 0))]);
}

/** Paper lantern on a short post: post (lit) + lantern (glow). */
export function paperLanternTpls(color: C = '#ffb26b') {
  const post = tpl([part(cyl(0.05, 0.06, 3, 4), 'woodDark', M(0, 1.5, 0)), part(box(0.7, 0.06, 0.06), 'woodDark', M(0.3, 2.95, 0))]);
  const lan = tpl([part(cyl(0.3, 0.3, 0.6, 8), color, M(0.6, 2.5, 0)), part(cyl(0.18, 0.18, 0.1, 8), '#2b2a2e', M(0.6, 2.84, 0)), part(cyl(0.18, 0.18, 0.1, 8), '#2b2a2e', M(0.6, 2.16, 0))]);
  return { post, lan };
}

/** Bench facing +Z. */
export function benchTpl(): Tpl {
  return tpl([
    part(box(2, 0.12, 0.55), 'woodLight', M(0, 0.5, 0)),
    part(box(2, 0.45, 0.1), 'woodLight', M(0, 0.85, -0.26, 0, 1, 1, 1, -0.12)),
    part(box(0.1, 0.5, 0.5), 'woodDark', M(-0.85, 0.25, 0)),
    part(box(0.1, 0.5, 0.5), 'woodDark', M(0.85, 0.25, 0)),
  ]);
}

/** Vending machine: body (lit) + panel (glow). */
export function vendingTpls(body: C = '#eef2f6') {
  const b = tpl([
    part(box(1.1, 1.9, 0.8), body, M(0, 0.95, 0)),
    part(box(1.14, 0.2, 0.84), 'blue', M(0, 1.8, 0)),
    part(box(0.5, 0.15, 0.1), '#2b2a2e', M(0, 0.3, 0.41)),
  ]);
  const cans: THREE.BufferGeometry[] = [part(box(0.92, 0.9, 0.04), '#dff1ff', M(0, 1.3, 0.41))];
  const cc: C[] = ['red', 'blue', 'leafGreen', 'amber', 'neonPurple'];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) cans.push(part(box(0.1, 0.18, 0.04), cc[c], M(-0.32 + c * 0.16, 1.02 + r * 0.27, 0.44)));
  return { body: b, glow: tpl(cans) };
}

/** Street lamp pole (lit) whose arm points along local -X; head is separate glow. */
export function lampPoleTpl(height = 7.5, color: C = '#5d6470') {
  return tpl([
    part(cyl(0.1, 0.16, height, 6), color, M(0, height / 2, 0)),
    part(cyl(0.06, 0.06, 1.8, 4), color, M(-0.9, height - 0.15, 0, 0, 1, 1, 1, 0, Math.PI / 2)),
    part(cone(0.42, 0.35, 6), color, M(-1.75, height - 0.05, 0)),
  ]);
}
export function lampHeadTpl(height = 7.5) {
  return tpl([part(cyl(0.3, 0.3, 0.12, 6), '#fff1cf', M(-1.75, height - 0.26, 0))]);
}

/** Cozy café: body (lit) + warm windows (glow). Front faces +Z, sign spot at (0, h+0.7, d/2+0.15). */
export function cafeTpls(wall: C = '#f6d7c3', awning: C = 'vermilion', w = 8, d = 6, h = 3.6) {
  const p: THREE.BufferGeometry[] = [];
  p.push(part(box(w + 0.6, 2.6, d + 0.6), 'stone', M(0, -0.9, 0)));
  p.push(part(box(w, h, d), wall, M(0, 0.4 + h / 2, 0)));
  p.push(part(gableRoof(w + 1.0, d + 1.2, 1.7), 'roofRed', M(0, 0.4 + h, 0)));
  p.push(part(box(w + 1.0, 0.25, d + 1.2), 'cream', M(0, 0.4 + h, 0)));
  // striped awning over the windows
  const stripes = 8;
  for (let i = 0; i < stripes; i++) p.push(part(box(w / stripes, 0.08, 1.4), i % 2 ? awning : 'cream', M(-w / 2 + (i + 0.5) * (w / stripes), 0.4 + h * 0.72, d / 2 + 0.62, 0, 1, 1, 1, 0.35)));
  p.push(part(box(1.3, 2.2, 0.1), 'woodDark', M(w * 0.28, 1.5, d / 2 + 0.05)));
  p.push(part(box(w + 0.2, 0.25, d + 0.2), 'woodDark', M(0, 0.52, 0)));
  // sign board backing
  p.push(part(box(w * 0.7, 1.0, 0.16), 'woodDark', M(0, 0.4 + h + 0.7, d / 2 + 0.05)));
  // outdoor tables with parasols
  for (const s of [-1, 1]) {
    const x = s * w * 0.32 - (s > 0 ? w * 0.08 : 0);
    const z = d / 2 + 2.6;
    p.push(part(cyl(0.5, 0.5, 0.06, 8), 'white', M(x, 0.95, z)));
    p.push(part(cyl(0.05, 0.05, 0.9, 4), 'black', M(x, 0.5, z)));
    p.push(part(cyl(0.04, 0.04, 2.4, 4), 'white', M(x, 1.6, z)));
    p.push(part(cone(1.3, 0.55, 8), s > 0 ? 'balloonMint' : awning, M(x, 2.75, z)));
    for (const k of [-1, 1]) p.push(part(box(0.42, 0.5, 0.42), 'woodLight', M(x + k * 0.85, 0.25, z)));
  }
  // flower pots
  for (const x of [-w / 2 + 0.4, w / 2 - 0.4]) {
    p.push(part(cyl(0.3, 0.22, 0.5, 6), 'roofRed', M(x, 0.65, d / 2 + 0.4)));
    p.push(part(blob(0.4, 0, 5, 0.2), 'leafGreen', M(x, 1.05, d / 2 + 0.4)));
  }
  const g: THREE.BufferGeometry[] = [];
  for (const x of [-w * 0.22, w * 0.02]) g.push(part(box(1.7, 1.4, 0.06), '#ffcf86', M(x, 1.7, d / 2 + 0.03)));
  g.push(part(box(0.9, 0.7, 0.06), '#ffcf86', M(w * 0.28, 2.2, d / 2 + 0.11)));
  return { body: tpl(p), glow: tpl(g), signY: 0.4 + h + 0.7, signZ: d / 2 + 0.15, signW: w * 0.66 };
}

/** Chunky cute car: body (lit) + lights (glow). Length along +Z (front). */
export function carTpls(color: C, taxi = false) {
  const p: THREE.BufferGeometry[] = [];
  p.push(part(box(1.8, 0.75, 4.0), color, M(0, 0.72, 0)));
  p.push(part(box(1.84, 0.22, 4.08), '#3a3a42', M(0, 0.38, 0)));
  p.push(part(box(1.56, 0.66, 2.1), color, M(0, 1.42, -0.25)));
  p.push(part(box(1.6, 0.42, 2.0), '#3d4b5f', M(0, 1.45, -0.25)));
  for (const [x, z] of [
    [-0.85, 1.3],
    [0.85, 1.3],
    [-0.85, -1.3],
    [0.85, -1.3],
  ])
    p.push(part(cyl(0.36, 0.36, 0.3, 8), '#2b2a2e', M(x, 0.36, z, 0, 1, 1, 1, 0, Math.PI / 2)));
  if (taxi) p.push(part(box(0.5, 0.22, 0.3), 'cream', M(0, 1.86, -0.2)));
  const g: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    g.push(part(box(0.42, 0.18, 0.06), '#fff4d8', M(s * 0.6, 0.82, 2.02)));
    g.push(part(box(0.42, 0.16, 0.06), '#ff3b3b', M(s * 0.6, 0.86, -2.02)));
  }
  return { body: tpl(p), glow: tpl(g) };
}

// ── Birthday things ──────────────────────────────────────────────────────────
const PARTY: C[] = ['balloonPink', 'balloonBlue', 'balloonYellow', 'balloonMint', 'maple', 'neonPurple'];

/** Wrapped present template (unit ~1 m), ribbon + bow. Origin at bottom centre. */
export function presentTpl(paper: C, ribbon: C, w = 1, h = 0.8, d = 1): Tpl {
  const p: THREE.BufferGeometry[] = [];
  p.push(part(box(w, h, d), paper, M(0, h / 2, 0)));
  p.push(part(box(w * 1.06, h * 0.18, d * 1.06), paper, M(0, h - h * 0.09, 0, 0, 1, 1, 1)));
  p.push(part(box(w * 1.08, h * 1.02, d * 0.16), ribbon, M(0, h / 2, 0)));
  p.push(part(box(w * 0.16, h * 1.02, d * 1.08), ribbon, M(0, h / 2, 0)));
  for (const s of [-1, 1]) p.push(part(new THREE.TorusGeometry(w * 0.16, w * 0.06, 4, 6), ribbon, M(s * w * 0.15, h + w * 0.12, 0, 0, 1, 1, 1, 0, s * 0.5)));
  p.push(part(ico(w * 0.08, 0), ribbon, M(0, h + w * 0.04, 0)));
  return tpl(p);
}

/** Balloon on a string (template, origin at the string end on the ground). */
export function balloonTpl(color: C, height = 3): Tpl {
  return tpl([
    part(cyl(0.012, 0.012, height, 3), 'white', M(0, height / 2, 0)),
    part(blob(0.42, 1, 7, 0.04), color, M(0, height + 0.42, 0, 0, 1, 1.2, 1)),
    part(cone(0.08, 0.12, 4), color, M(0, height + 0.02, 0)),
  ]);
}

/**
 * Bunting across the road between two poles (local X from -span/2..span/2),
 * a sagging string of triangular flags. Adds poles + flags to `b`.
 */
export function addBunting(b: ChunkBatch, m: THREE.Matrix4, span: number, height = 6.2, sag = 1.0, poles = true, rnd: () => number = Math.random) {
  if (poles) {
    const pole = tpl([part(cyl(0.12, 0.15, height + 0.4, 6), 'cream', M(0, (height + 0.4) / 2, 0)), part(ico(0.22, 0), 'gold', M(0, height + 0.5, 0))]);
    for (const s of [-1, 1]) b.add(pole, m.clone().multiply(M((s * span) / 2, 0, 0)));
  }
  const n = Math.max(6, Math.round(span / 0.9));
  const flag = tpl([part(cyl(0.34, 0.34, 0.04, 3), 'white', M(0, -0.3, 0, 0, 1, 1, 1, Math.PI / 2, 0))]);
  const str = tpl([part(box(1, 0.04, 0.04), 'white', M(0, 0, 0))]);
  let px = -span / 2;
  let py = height;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = -span / 2 + t * span;
    const y = height - Math.sin(t * Math.PI) * sag;
    if (i > 0) {
      const len = Math.hypot(x - px, y - py);
      b.add(str, m.clone().multiply(M((x + px) / 2, (y + py) / 2, 0, 0, len, 1, 1, 0, Math.atan2(y - py, x - px))));
      // flag hangs from the midpoint; triangle tip pointing down
      b.add(flag, m.clone().multiply(M((x + px) / 2, (y + py) / 2 + 0.02, 0, 0, 1, 1, 1, 0, Math.PI / 6)), PARTY[(i + Math.floor(rnd() * 2)) % PARTY.length]);
    }
    px = x;
    py = y;
  }
}

/**
 * Birthday gate across the road: two poles, a top beam with a hanging
 * "HAPPY 49th BIRTHDAY, DAD" banner and a sagging line of bunting below.
 * `m` is at road centre with local X across the road.
 */
export function birthdayGate(lit: ChunkBatch, atlas: SignAtlas, m: THREE.Matrix4, span: number, rnd: () => number, text = 'HAPPY 49th BIRTHDAY, DAD') {
  const top = 7.6;
  const p: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    p.push(part(cyl(0.14, 0.18, top, 6), 'cream', M((s * span) / 2, top / 2, 0)));
    for (let k = 0; k < 4; k++) p.push(part(cyl(0.16, 0.16, 0.28, 6), k % 2 ? 'balloonPink' : 'balloonBlue', M((s * span) / 2, 1 + k * 1.6, 0)));
    p.push(part(ico(0.3, 0), 'gold', M((s * span) / 2, top + 0.2, 0)));
  }
  p.push(part(box(span, 0.18, 0.18), 'cream', M(0, top - 0.25, 0)));
  for (const s of [-1, 1]) p.push(part(box(0.04, 0.5, 0.04), 'white', M(s * 3.2, top - 0.6, 0)));
  lit.add(tpl(p), m);
  addBunting(lit, m, span, 5.4, 0.8, false, rnd);
  const r = atlas.text(text, '#e2553e', '#fff6e3', { border: '#ffd866' });
  atlas.quad(r, m.clone().multiply(M(0, top - 1.65, 0)), 7.2, 7.2 / r.aspect, false, true);
}

/** String of light bulbs (glow batch) following a sagging line. */
export function addStringLights(glow: ChunkBatch, m: THREE.Matrix4, a: THREE.Vector3, bEnd: THREE.Vector3, sag = 0.8, n = 16, colors: C[] = ['#ffe2a0', '#ffd27a', '#ffc2d6', '#bfe8ff']) {
  const bulb = tpl([part(ico(0.11, 0), 'white', M())]);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = a.x + (bEnd.x - a.x) * t;
    const y = a.y + (bEnd.y - a.y) * t - Math.sin(t * Math.PI) * sag;
    const z = a.z + (bEnd.z - a.z) * t;
    glow.add(bulb, m.clone().multiply(M(x, y, z)), colors[i % colors.length]);
  }
}

// ── Seven-segment style chunky digits for the big glowing "49" ──────────────
const SEGS: Record<string, string> = { '4': 'bcfg', '9': 'abcdfg', '0': 'abcdef', '1': 'bc' };
/** Adds a glowing digit (segments) of height h centred at local origin. */
export function digitParts(d: string, h: number, x0: number, color: C, depth = 0.4): THREE.BufferGeometry[] {
  const w = h * 0.55;
  const t = h * 0.16;
  const out: THREE.BufferGeometry[] = [];
  const segs = SEGS[d] ?? '';
  const H = (cx: number, cy: number) => out.push(part(box(w - t * 0.6, t, depth), color, M(x0 + cx, cy, 0)));
  const V = (cx: number, cy: number) => out.push(part(box(t, h / 2 - t * 0.3, depth), color, M(x0 + cx, cy, 0)));
  if (segs.includes('a')) H(0, h / 2 - t / 2);
  if (segs.includes('g')) H(0, 0);
  if (segs.includes('d')) H(0, -h / 2 + t / 2);
  if (segs.includes('f')) V(-w / 2 + t / 2, h / 4);
  if (segs.includes('b')) V(w / 2 - t / 2, h / 4);
  if (segs.includes('e')) V(-w / 2 + t / 2, -h / 4);
  if (segs.includes('c')) V(w / 2 - t / 2, -h / 4);
  return out;
}

// ── Sky dressing ─────────────────────────────────────────────────────────────
/** Unlit-ish cloud material: Lambert, no fog so clouds stay crisp. */
export const CLOUD_MAT = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.35 });

/** A few puffy low-poly clouds in one InstancedMesh. Follows the camera via `follow`. */
export function cloudLayer(n: number, rnd: () => number, radius = 1400, height = 280) {
  const parts: THREE.BufferGeometry[] = [];
  const k = 5;
  for (let i = 0; i < k; i++) {
    const r = 18 + (i === 2 ? 10 : 0) + (i % 2) * 4;
    parts.push(part(blob(r, 1, 50 + i, 0.12), i < 2 ? '#f2f4fa' : 'white', M((i - 2) * 22, i === 2 ? 8 : 0, (i % 2) * 8 - 4, 0, 1, 0.62, 1)));
  }
  parts.push(part(blob(30, 1, 77, 0.1), '#e6ebf5', M(0, -6, 0, 0, 2.2, 0.35, 1.1)));
  const geo = tplGeometry(tpl(parts));
  const mesh = new THREE.InstancedMesh(geo, CLOUD_MAT, n);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.5;
    const r = radius * (0.35 + rnd() * 0.65);
    const s = 0.8 + rnd() * 1.1;
    m4.copy(M(Math.cos(a) * r, height + rnd() * 120, Math.sin(a) * r, rnd() * 6, s, s * (0.8 + rnd() * 0.3), s));
    mesh.setMatrixAt(i, m4);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.name = 'clouds';
  const group = new THREE.Group();
  group.add(mesh);
  return {
    group,
    update(t: number, cam: THREE.Vector3) {
      group.position.set(cam.x, 0, cam.z);
      group.rotation.y = t * 0.004;
    },
  };
}

/** Ring of faceted layered mountains far away (static batch, no shadows). */
export function mountainRing(b: ChunkBatch, rnd: () => number, r0: number, r1: number, n: number, hMin: number, hMax: number, colors: C[], snow?: number, baseY = 0) {
  const plain = colors.map((c, i) => tpl([part(mountain(1, 1, 3 + i * 7, 7), c)]));
  const capped = colors.map((c, i) => tpl([part(mountain(1, 1, 3 + i * 7, 7), c), part(jitter(new THREE.ConeGeometry(0.3, 0.3, 7, 1), 0.02, 9 + i), 'snow', M(0, 0.86, 0))]));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.2;
    const far = rnd();
    const r = r0 + (r1 - r0) * far;
    const h = hMin + (hMax - hMin) * (0.4 + rnd() * 0.6) * (0.7 + far * 0.6);
    const w = h * (1.3 + rnd() * 0.8);
    const ci = Math.min(colors.length - 1, Math.floor(far * colors.length));
    const t = snow !== undefined && h > snow ? capped[ci] : plain[ci];
    b.add(t, M(Math.cos(a) * r, baseY - h * 0.08, Math.sin(a) * r, rnd() * 6, w, h, w));
  }
}

/** Per-world glow material (unlit vertex colours, scaled by the game at night). */
export function glowMaterial() {
  const m = GLOW_MAT.clone();
  m.color.setScalar(1);
  return m;
}

export { VC_MAT };
