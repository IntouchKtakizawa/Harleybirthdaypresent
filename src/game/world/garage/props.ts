// Chunky low-poly props for the Roadbound garage. Every builder writes into a Kit
// (static batches); local frames face +Z unless noted, origin on the floor.
import * as THREE from 'three';
import { mtx, mountain } from '../../style/lowpoly';
import { Kit, seeded, type C } from './kit';

/** Warm pastel palette for the workshop. */
export const GC = {
  plaster: '#f4e4cc',
  plasterShade: '#ead6b8',
  wainscot: '#cf9f74',
  wainscot2: '#c4946a',
  trim: '#a8724f',
  wood: '#c98f62',
  woodLight: '#e2b88a',
  woodDark: '#8a5a3c',
  coral: '#ee8471',
  coralDeep: '#d9675a',
  mint: '#9fd8c3',
  mintDeep: '#6fbfa6',
  butter: '#f6d887',
  sky: '#9cc9ec',
  lilac: '#c7b3e6',
  pink: '#ffb3c6',
  cream: '#fff3dc',
  ink: '#3a2f2c',
  steel: '#c9ccd3',
  steelDark: '#8f939c',
  rubber: '#4a4650',
  terracotta: '#e08a63',
  leaf: '#7fbf6a',
  leafDeep: '#5e9e5c',
  bulb: '#ffe7b0',
};

// ── plants ───────────────────────────────────────────────────────────────────
export function pottedPlant(k: Kit, x: number, y: number, z: number, s = 1, seed = 1, pot: C = GC.terracotta) {
  const r = seeded(seed);
  k.at(
    x,
    y,
    z,
    r() * 6,
    () => {
      k.cyl(0.22, 0.16, 0.36, pot, 0, 0.18, 0, 8);
      k.cyl(0.24, 0.24, 0.07, pot, 0, 0.36, 0, 8, 0, 0, 0);
      k.cyl(0.2, 0.2, 0.02, GC.woodDark, 0, 0.39, 0, 8);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + r();
        k.blob(0.16 + r() * 0.06, i % 2 ? GC.leaf : GC.leafDeep, Math.cos(a) * 0.13, 0.56 + r() * 0.22, Math.sin(a) * 0.13, seed * 7 + i);
      }
      k.blob(0.2, GC.leaf, 0, 0.84, 0, seed * 13);
    },
    s,
  );
}

/** Tall leafy floor plant (snake-plant style blades). */
export function tallPlant(k: Kit, x: number, z: number, s = 1, seed = 3) {
  const r = seeded(seed);
  k.at(
    x,
    0,
    z,
    0,
    () => {
      k.rbox(0.56, 0.5, 0.56, 0.08, GC.cream, 0, 0.25, 0);
      k.box(0.6, 0.06, 0.6, GC.trim, 0, 0.5, 0);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + r() * 0.4;
        const tilt = 0.12 + r() * 0.22;
        const h = 0.9 + r() * 0.7;
        k.geom(new THREE.BoxGeometry(0.1, h, 0.025), i % 3 ? GC.leafDeep : GC.leaf, mtx(Math.cos(a) * 0.1, 0.5 + h / 2, Math.sin(a) * 0.1, -a, 1, 1, 1, Math.sin(a) * tilt, -Math.cos(a) * tilt));
      }
    },
    s,
  );
}

// ── helmets ──────────────────────────────────────────────────────────────────
/** Helmet sitting on its chin ring, visor facing +Z. */
export function helmet(k: Kit, x: number, y: number, z: number, ry: number, color: C, stripe: C = GC.cream) {
  k.at(x, y, z, ry, () => {
    k.cyl(0.19, 0.2, 0.07, GC.ink, 0, 0.035, 0, 9);
    k.geom(new THREE.SphereGeometry(0.205, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.6), color, mtx(0, 0.06, 0, 0, 1, 1.05, 1.12));
    k.box(0.07, 0.03, 0.34, stripe, 0, 0.265, -0.02, 0, -0.1);
    k.rbox(0.3, 0.11, 0.07, 0.025, '#3b3557', 0, 0.13, 0.19);
  });
}

// ── lounge ───────────────────────────────────────────────────────────────────
/** Sofa, seat facing +Z. `n` = number of seat cushions (2 for a loveseat). */
export function sofa(k: Kit, x: number, z: number, ry: number, W = 3.8, color: C = GC.coral, n = 3) {
  const D = 1.1;
  k.at(x, 0, z, ry, () => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(0.05, 0.035, 0.1, GC.woodDark, sx * (W / 2 - 0.2), 0.05, sz * (D / 2 - 0.15), 6);
    k.rbox(W, 0.3, D, 0.08, GC.coralDeep, 0, 0.25, 0);
    const cw = (W - 0.72) / n;
    for (let i = 0; i < n; i++) k.rbox(cw - 0.03, 0.22, 0.86, 0.08, color, -((n - 1) / 2) * cw + i * cw, 0.5, 0.1);
    k.rbox(W - 0.1, 0.78, 0.3, 0.12, color, 0, 0.72, -D / 2 + 0.15);
    for (let i = 0; i < n; i++) k.rbox(cw - 0.05, 0.5, 0.22, 0.1, '#f6a08f', -((n - 1) / 2) * cw + i * cw, 0.84, -D / 2 + 0.38, 0, -0.12);
    for (const s of [-1, 1]) k.rbox(0.36, 0.62, D, 0.12, color, s * (W / 2 - 0.18), 0.52, 0);
    k.rbox(0.42, 0.42, 0.14, 0.06, GC.mint, -W / 2 + 0.72, 0.8, -0.12, 0.25, -0.3);
    k.rbox(0.38, 0.38, 0.14, 0.06, GC.butter, W / 2 - 0.7, 0.8, -0.12, -0.2, -0.3);
    // knitted throw over the right arm
    k.box(0.4, 0.04, 0.9, GC.lilac, W / 2 - 0.18, 0.85, 0.02);
    k.box(0.42, 0.5, 0.04, GC.lilac, W / 2 + 0.02, 0.62, 0.02, 0, 0, 0);
  });
}

export function rug(k: Kit, x: number, z: number, w: number, d: number, outer: C, inner: C, center: C) {
  k.floorQuad(w, d, outer, x, 0.006, z);
  k.floorQuad(w - 0.4, d - 0.4, inner, x, 0.008, z);
  k.floorQuad(w - 1.4, d - 1.4, center, x, 0.01, z);
}

/** Low coffee table; top surface at y = 0.48. */
export function coffeeTable(k: Kit, x: number, z: number, w = 1.8, d = 1.0) {
  k.at(x, 0, z, 0, () => {
    k.rbox(w, 0.1, d, 0.04, GC.woodLight, 0, 0.43, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(0.05, 0.04, 0.38, GC.wood, sx * (w / 2 - 0.14), 0.19, sz * (d / 2 - 0.12), 6);
    k.box(w - 0.3, 0.04, d - 0.24, GC.wood, 0, 0.12, 0);
    // magazines on the lower shelf
    k.box(0.36, 0.03, 0.26, GC.sky, -0.4, 0.155, 0.05, 0.2);
    k.box(0.34, 0.03, 0.25, GC.pink, -0.38, 0.185, 0.04, -0.1);
  });
}

/** Small round side table; top at y = 0.62. */
export function sideTable(k: Kit, x: number, z: number) {
  k.at(x, 0, z, 0, () => {
    k.cyl(0.36, 0.36, 0.06, GC.woodLight, 0, 0.59, 0, 10);
    k.cyl(0.05, 0.06, 0.56, GC.wood, 0, 0.28, 0, 6);
    k.cyl(0.24, 0.26, 0.04, GC.wood, 0, 0.02, 0, 10);
  });
}

/** Floor lamp with a glowing shade. */
export function floorLamp(k: Kit, x: number, z: number) {
  k.at(x, 0, z, 0, () => {
    k.cyl(0.22, 0.25, 0.05, GC.ink, 0, 0.025, 0, 10);
    k.cyl(0.025, 0.025, 1.6, GC.steelDark, 0, 0.82, 0, 6);
    k.gcyl(0.22, 0.32, 0.4, '#ffd9a0', 0, 1.78, 0, 10, 0.75);
  });
}

/** Lounge coffee-table clutter in the table's local frame (y = 0 is the table top). */
export function tableTop(k: Kit) {
  // touring map spread open, with a route drawn on it
  k.box(0.74, 0.006, 0.5, '#f4ecd8', -0.38, 0.003, 0.04, 0.14);
  k.box(0.22, 0.007, 0.16, '#bfe0b0', -0.55, 0.004, 0.12, 0.14);
  k.box(0.18, 0.007, 0.12, '#a9d3ea', -0.2, 0.004, -0.08, 0.14);
  k.box(0.42, 0.008, 0.018, GC.coral, -0.4, 0.006, 0.02, 0.7);
  k.box(0.26, 0.008, 0.018, GC.coral, -0.2, 0.006, -0.1, -0.3);
  // two mugs
  for (const [x, z, c] of [
    [0.12, 0.28, GC.cream],
    [-0.72, -0.3, GC.sky],
  ] as [number, number, C][]) {
    k.cyl(0.05, 0.045, 0.1, c, x, 0.05, z, 8);
    k.cyl(0.042, 0.042, 0.005, '#6b4a3a', x, 0.098, z, 8);
    k.torus(0.03, 0.01, c, x + 0.055, 0.05, z, 0, 0, 0, 6);
  }
  // open-face helmet + riding gloves
  helmet(k, 0.52, 0, -0.08, -0.7, GC.sky, GC.cream);
  for (const [x, a] of [
    [0.08, 0.3],
    [0.24, -0.2],
  ])
    k.rbox(0.12, 0.04, 0.2, 0.02, '#6b4a3a', x, 0.02, -0.26, a);
  // keys on a ring
  k.torus(0.025, 0.006, GC.steel, 0.38, 0.01, 0.3, Math.PI / 2);
  k.box(0.02, 0.008, 0.07, GC.steel, 0.38, 0.01, 0.36, 0.2);
}

/** Two flat tyres with a round wooden top: a garage side table. Top surface at y = 0.52. */
export function tyreTable(k: Kit, x: number, z: number) {
  k.at(x, 0, z, 0.4, () => {
    tireStack(k, 2);
    k.cyl(0.44, 0.44, 0.05, GC.woodLight, 0, 0.495, 0, 12);
    k.cyl(0.05, 0.045, 0.1, GC.butter, 0.18, 0.57, 0.12, 8);
    k.box(0.3, 0.03, 0.22, GC.pink, -0.12, 0.535, 0.1, 0.4);
    k.box(0.28, 0.03, 0.2, GC.sky, -0.1, 0.565, 0.08, 0.1);
    pottedPlant(k, 0.0, 0.52, -0.2, 0.5, 61);
  });
}

/** A spare tyre leaning back against a wall (wall on its +Z side). */
export function spareTyre(k: Kit, x: number, z: number, lean = 0.16) {
  const y = 0.44 * Math.cos(lean);
  k.torus(0.32, 0.12, GC.rubber, x, y, z, lean, 0, 0, 12);
  k.cyl(0.2, 0.2, 0.05, GC.steel, x, y, z, 10, 0, Math.PI / 2 + lean);
  k.cyl(0.06, 0.06, 0.08, GC.steelDark, x, y, z, 8, 0, Math.PI / 2 + lean);
}

/**
 * Engine stand on casters with a chunky, unbranded air-cooled V-twin on it.
 * Origin on the floor; crank axis along X, cylinders lean towards ±Z.
 */
export function engineStand(k: Kit) {
  // base: two rails + cross bar on four casters
  for (const sx of [-1, 1]) {
    k.box(0.07, 0.06, 0.9, GC.coralDeep, sx * 0.3, 0.12, 0);
    for (const sz of [-1, 1]) {
      k.cyl(0.045, 0.045, 0.04, GC.rubber, sx * 0.3, 0.045, sz * 0.4, 8, 0, 0, Math.PI / 2);
      k.box(0.05, 0.05, 0.05, GC.steelDark, sx * 0.3, 0.09, sz * 0.4);
    }
  }
  k.box(0.67, 0.06, 0.08, GC.coralDeep, 0, 0.12, 0);
  // post + mounting head
  k.box(0.09, 0.56, 0.09, GC.coral, 0, 0.42, 0);
  k.box(0.34, 0.05, 0.3, GC.steelDark, 0, 0.72, 0);
  // crankcase + side covers
  const alu = '#b9bcc4';
  k.rbox(0.42, 0.3, 0.52, 0.06, alu, 0, 0.89, 0);
  k.cyl(0.19, 0.19, 0.07, GC.steel, -0.24, 0.88, 0.05, 14, 0, 0, Math.PI / 2); // primary cover
  k.rbox(0.06, 0.2, 0.26, 0.03, GC.steel, 0.23, 0.9, -0.06); // cam cover
  k.cyl(0.05, 0.05, 0.12, GC.steelDark, 0.0, 0.8, 0.3, 8, 0, Math.PI / 2); // oil filter
  // two finned cylinders in a V
  const base = new THREE.Vector3(0, 1.0, 0);
  for (const s of [-1, 1]) {
    const a = s * 0.42;
    const dir = new THREE.Vector3(0, Math.cos(a), Math.sin(a));
    const at = (t: number) => base.clone().addScaledVector(dir, t);
    let p = at(0.2);
    k.cyl(0.11, 0.11, 0.36, '#5d5a66', p.x, p.y, p.z, 10, 0, a);
    for (let i = 0; i < 6; i++) {
      p = at(0.06 + i * 0.055);
      k.cyl(0.155, 0.155, 0.018, '#6c6976', p.x, p.y, p.z, 10, 0, a);
    }
    p = at(0.42);
    k.rbox(0.3, 0.12, 0.28, 0.03, alu, p.x, p.y, p.z, 0, a);
    p = at(0.505);
    k.rbox(0.26, 0.06, 0.22, 0.025, GC.steel, p.x, p.y, p.z, 0, a);
    // pushrod tube (right side) and a short exhaust stub (left side)
    k.rod(new THREE.Vector3(0.13, 1.0, s * 0.05), at(0.38).add(new THREE.Vector3(0.13, 0, 0)), 0.018, GC.steel);
    const ex = at(0.36).add(new THREE.Vector3(-0.14, 0, 0));
    k.rod(ex, ex.clone().add(new THREE.Vector3(-0.06, -0.12, s * 0.16)), 0.035, '#4a4650');
  }
  // round air cleaner on the right, between the cylinders
  k.cyl(0.16, 0.16, 0.07, GC.steel, 0.2, 1.24, 0, 14, 0, 0, Math.PI / 2);
  k.cyl(0.06, 0.06, 0.075, GC.mintDeep, 0.21, 1.24, 0, 8, 0, 0, Math.PI / 2);
  // drip tray + a little oil stain
  k.box(0.5, 0.025, 0.42, '#6e6c7a', 0.05, 0.0125, 0.0);
  k.floorQuad(0.34, 0.24, '#7a5b46', 0.0, 0.026, 0.02, 0.3);
}

/** Metal parts rack against a wall: back at local z = 0, room side +Z, width W along X. */
export function partsRack(k: Kit, W = 2.2) {
  const D = 0.5;
  const H = 2.1;
  for (const sx of [-1, 1]) for (const z of [0.04, D - 0.04]) k.box(0.05, H, 0.05, GC.steelDark, sx * (W / 2 - 0.03), H / 2, z);
  const ys = [0.14, 0.78, 1.4, 2.02];
  for (const y of ys) {
    k.box(W, 0.035, D, '#a3a8b2', 0, y, D / 2);
    k.box(W, 0.05, 0.02, GC.steelDark, 0, y, D - 0.01);
  }
  const top = (i: number) => ys[i] + 0.0175;
  // bottom: battery, jerry can, coiled inner tube
  k.rbox(0.36, 0.24, 0.22, 0.03, GC.ink, -W / 2 + 0.35, top(0) + 0.12, D / 2);
  k.cyl(0.025, 0.025, 0.04, '#e05a4f', -W / 2 + 0.25, top(0) + 0.26, D / 2, 6);
  k.cyl(0.025, 0.025, 0.04, GC.steelDark, -W / 2 + 0.45, top(0) + 0.26, D / 2, 6);
  k.rbox(0.3, 0.42, 0.2, 0.04, '#e05a4f', 0.05, top(0) + 0.21, D / 2);
  k.box(0.08, 0.06, 0.05, GC.ink, 0.12, top(0) + 0.45, D / 2);
  k.torus(0.19, 0.05, GC.rubber, W / 2 - 0.35, top(0) + 0.05, D / 2, Math.PI / 2);
  // second shelf: cardboard parts boxes with tape strips
  const cardboard = ['#d8b48a', '#cfa77a', '#e0c09a'];
  (
    [
      [-0.7, 0.44, 0.34, 0.36],
      [-0.2, 0.4, 0.26, 0.34],
      [0.25, 0.36, 0.3, 0.4],
      [0.7, 0.42, 0.22, 0.32],
    ] as [number, number, number, number][]
  ).forEach(([x, w, h, d], i) => {
    const ry = (i - 1.5) * 0.05;
    k.box(w, h, d, cardboard[i % 3], x, top(1) + h / 2, D / 2, ry);
    k.box(w * 0.9, 0.012, 0.06, '#c49a6c', x, top(1) + h + 0.006, D / 2, ry);
  });
  // third shelf: coloured parts bins, spray cans, a chrome headlight
  [GC.coral, GC.mint, GC.butter, GC.sky].forEach((c, i) => {
    const x = -W / 2 + 0.25 + i * 0.32;
    k.rbox(0.28, 0.18, 0.4, 0.03, c, x, top(2) + 0.09, D / 2);
    k.ball(0.04, GC.steel, x - 0.05, top(2) + 0.19, D / 2 + 0.05, 1, 0.6, 1, 0);
  });
  for (const [x, c] of [
    [0.45, GC.coral],
    [0.56, GC.mintDeep],
  ] as [number, C][]) {
    k.cyl(0.04, 0.04, 0.2, c, x, top(2) + 0.1, D / 2, 8);
    k.cyl(0.03, 0.03, 0.04, GC.ink, x, top(2) + 0.22, D / 2, 6);
  }
  k.cyl(0.12, 0.09, 0.14, GC.steel, W / 2 - 0.25, top(2) + 0.13, D / 2, 10, 0, Math.PI / 2);
  k.cyl(0.11, 0.11, 0.01, GC.cream, W / 2 - 0.25, top(2) + 0.13, D / 2 + 0.075, 10, 0, Math.PI / 2);
  // top: helmet box, coiled chain, a spare chrome mirror
  k.box(0.46, 0.34, 0.38, GC.cream, -0.6, top(3) + 0.17, D / 2, 0.08);
  k.box(0.46, 0.06, 0.39, GC.coral, -0.6, top(3) + 0.25, D / 2, 0.08);
  k.torus(0.13, 0.025, GC.steelDark, 0.1, top(3) + 0.025, D / 2, Math.PI / 2, 0, 0, 10);
  k.torus(0.09, 0.022, GC.steelDark, 0.12, top(3) + 0.07, D / 2, Math.PI / 2, 0, 0, 10);
  k.cyl(0.012, 0.012, 0.3, GC.steel, 0.65, top(3) + 0.15, D / 2, 6, 0, 0, 0.3);
  k.cyl(0.08, 0.08, 0.02, GC.steel, 0.6, top(3) + 0.3, D / 2, 10, 0, Math.PI / 2);
}

/** Wooden crate of oil cans with a funnel and a can on its side. Origin on the floor. */
export function oilCrate(k: Kit) {
  k.box(0.72, 0.32, 0.46, GC.woodLight, 0, 0.16, 0);
  for (const y of [0.07, 0.25]) for (const z of [-0.235, 0.235]) k.box(0.74, 0.05, 0.02, GC.wood, 0, y, z);
  const cans: [number, number, C][] = [
    [-0.22, -0.09, GC.mintDeep],
    [0.0, -0.1, GC.coral],
    [0.22, -0.07, GC.butter],
    [-0.12, 0.11, GC.sky],
    [0.12, 0.1, GC.mintDeep],
  ];
  for (const [x, z, c] of cans) {
    k.cyl(0.075, 0.075, 0.24, c, x, 0.44, z, 10);
    k.cyl(0.077, 0.077, 0.06, GC.cream, x, 0.44, z, 10);
    k.cyl(0.025, 0.025, 0.03, GC.ink, x + 0.03, 0.575, z, 6);
  }
  k.cyl(0.06, 0.06, 0.18, '#e05a4f', 0.5, 0.06, 0.12, 10, 0.4, 0, Math.PI / 2);
  k.cone(0.08, 0.12, GC.butter, -0.5, 0.06, 0.12, 8, 0, Math.PI);
  k.box(0.26, 0.02, 0.2, GC.pink, -0.46, 0.01, -0.16, 0.5);
}

/** Retro radio, local origin at the base, facing +Z. */
export function radio(k: Kit) {
  k.rbox(0.62, 0.36, 0.26, 0.07, GC.mint, 0, 0.2, 0);
  k.rbox(0.64, 0.05, 0.28, 0.02, GC.butter, 0, 0.38, 0);
  for (const sx of [-1, 1]) k.box(0.06, 0.03, 0.18, GC.ink, sx * 0.22, 0.015, 0);
  k.cyl(0.115, 0.115, 0.02, GC.cream, -0.14, 0.2, 0.13, 12, 0, Math.PI / 2);
  for (let i = 0; i < 3; i++) k.box(0.16 - i * 0.03, 0.012, 0.01, GC.mintDeep, -0.14, 0.15 + i * 0.05, 0.142);
  k.gbox(0.2, 0.08, 0.012, '#ffcf7a', 0.13, 0.25, 0.132, 0, 0.8);
  k.box(0.008, 0.07, 0.016, GC.coralDeep, 0.1, 0.25, 0.135);
  for (const kx of [0.08, 0.19]) k.cyl(0.035, 0.035, 0.04, GC.coral, kx, 0.12, 0.14, 8, 0, Math.PI / 2);
  for (const sx of [-1, 1]) k.box(0.03, 0.12, 0.03, GC.steel, sx * 0.2, 0.46, 0);
  k.box(0.43, 0.03, 0.04, GC.steel, 0, 0.53, 0);
  k.rod(new THREE.Vector3(0.24, 0.4, -0.06), new THREE.Vector3(0.4, 0.92, -0.1), 0.006, GC.steel);
  k.ball(0.014, GC.steel, 0.4, 0.92, -0.1, 1, 1, 1, 0);
}

// ── Japanese miniatures ──────────────────────────────────────────────────────
/** Maneki-neko on a cushion (raised paw is a separate animated mesh). */
export function manekiNeko(k: Kit, x: number, y: number, z: number, ry = 0) {
  k.at(x, y, z, ry, () => {
    k.rbox(0.38, 0.06, 0.32, 0.025, '#e05a4f', 0, 0.03, 0);
    k.ball(0.16, GC.cream, 0, 0.23, 0, 1, 1.1, 0.95);
    k.ball(0.14, GC.cream, 0, 0.46, 0.01, 1.05, 0.95, 1);
    for (const s of [-1, 1]) {
      k.cone(0.05, 0.09, GC.cream, s * 0.085, 0.58, 0, 4, 0, 0, -s * 0.35);
      k.box(0.03, 0.02, 0.012, GC.ink, s * 0.05, 0.47, 0.135);
      k.box(0.07, 0.006, 0.005, GC.ink, s * 0.1, 0.43, 0.13, 0, 0, s * 0.15);
    }
    k.ball(0.014, '#ff9fb2', 0, 0.44, 0.145, 1, 1, 1, 0);
    k.torus(0.115, 0.018, '#e05a4f', 0, 0.35, 0.01, Math.PI / 2);
    k.ball(0.032, '#e8b84a', 0, 0.32, 0.13, 1, 1, 1, 0);
    k.ball(0.05, GC.cream, 0.08, 0.22, 0.14, 1, 1, 1, 0);
    k.cyl(0.055, 0.055, 0.02, '#e8b84a', -0.05, 0.18, 0.15, 8, 0, Math.PI / 2 - 0.2);
    k.ball(0.04, '#f2b4c4', -0.13, 0.13, 0.07, 1, 0.6, 1, 0);
  });
}

export function daruma(k: Kit, x: number, y: number, z: number, s = 1, ry = 0) {
  k.at(
    x,
    y,
    z,
    ry,
    () => {
      k.ball(0.2, '#e05a4f', 0, 0.21, 0, 1, 1.08, 0.95);
      k.cyl(0.11, 0.11, 0.04, GC.cream, 0, 0.25, 0.175, 10, 0, Math.PI / 2 - 0.15);
      k.cyl(0.03, 0.03, 0.02, GC.ink, -0.045, 0.27, 0.198, 6, 0, Math.PI / 2 - 0.15); // one eye filled: a wish in progress
      k.cyl(0.03, 0.03, 0.015, '#f4f1ec', 0.045, 0.27, 0.196, 6, 0, Math.PI / 2 - 0.15);
      for (const sx of [-1, 1]) k.box(0.05, 0.012, 0.01, GC.ink, sx * 0.05, 0.315, 0.19, 0, 0, sx * 0.25);
      k.box(0.12, 0.05, 0.02, '#e8b84a', 0, 0.1, 0.185, 0, -0.3);
    },
    s,
  );
}

export function miniTorii(k: Kit, x: number, y: number, z: number, s = 1, ry = 0) {
  k.at(
    x,
    y,
    z,
    ry,
    () => {
      for (const sx of [-1, 1]) {
        k.cyl(0.025, 0.03, 0.5, '#e2553e', sx * 0.18, 0.25, 0, 6);
        k.box(0.07, 0.04, 0.07, GC.ink, sx * 0.18, 0.02, 0);
      }
      k.box(0.56, 0.045, 0.07, GC.ink, 0, 0.53, 0);
      k.box(0.5, 0.04, 0.055, '#e2553e', 0, 0.49, 0);
      k.box(0.44, 0.03, 0.04, '#e2553e', 0, 0.4, 0);
      k.box(0.04, 0.09, 0.03, GC.ink, 0, 0.445, 0.02);
    },
    s,
  );
}

export function bonsai(k: Kit, x: number, y: number, z: number, seed = 5) {
  k.at(x, y, z, 0.3, () => {
    k.rbox(0.36, 0.1, 0.22, 0.02, '#5b7fa6', 0, 0.05, 0);
    k.rod(new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(0.05, 0.25, 0), 0.03, GC.woodDark);
    k.rod(new THREE.Vector3(0.05, 0.25, 0), new THREE.Vector3(-0.06, 0.36, 0.02), 0.025, GC.woodDark);
    k.blob(0.12, GC.leafDeep, -0.08, 0.4, 0.02, seed, 0.6);
    k.blob(0.1, GC.leaf, 0.08, 0.32, -0.02, seed + 1, 0.6);
    k.blob(0.08, GC.leaf, -0.14, 0.33, 0.04, seed + 2, 0.6);
  });
}

/** Paper lantern (chochin): glowing body, dark caps, cord up to `topY`. */
export function chochin(k: Kit, x: number, y: number, z: number, r: number, body: C, band: C, topY?: number) {
  k.gball(r, body, x, y, z, 1, 1.3, 1, 1, 0.85);
  k.gcyl(r * 1.02, r * 1.02, r * 0.18, band, x, y, z, 10, 0.85);
  k.cyl(r * 0.56, r * 0.6, r * 0.22, GC.ink, x, y + r * 1.28, z, 10);
  k.cyl(r * 0.6, r * 0.56, r * 0.22, GC.ink, x, y - r * 1.28, z, 10);
  if (topY !== undefined) k.rod(new THREE.Vector3(x, y + r * 1.38, z), new THREE.Vector3(x, topY, z), 0.008, GC.ink);
}

/** Five-tier miniature pagoda. */
export function pagoda(k: Kit, x: number, z: number, s = 1) {
  k.at(
    x,
    0,
    z,
    0.2,
    () => {
      k.box(0.8, 0.12, 0.8, '#c9c3b8', 0, 0.06, 0);
      let y = 0.12;
      for (let i = 0; i < 5; i++) {
        const w = 0.5 - i * 0.07;
        k.box(w, 0.16, w, i % 2 ? GC.cream : '#e2553e', 0, y + 0.08, 0);
        y += 0.16;
        k.box(w + 0.26, 0.05, w + 0.26, GC.ink, 0, y + 0.025, 0);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.06, 0.04, 0.06, GC.ink, sx * (w / 2 + 0.13), y + 0.06, sz * (w / 2 + 0.13));
        y += 0.05;
      }
      k.cyl(0.02, 0.03, 0.4, '#e8b84a', 0, y + 0.2, 0, 6);
      for (let i = 0; i < 4; i++) k.cyl(0.05, 0.05, 0.015, '#e8b84a', 0, y + 0.08 + i * 0.07, 0, 8);
    },
    s,
  );
}

// ── workshop ─────────────────────────────────────────────────────────────────
function wrench(k: Kit, x: number, y: number, L: number, c: C = GC.steel) {
  k.box(0.035, L, 0.015, c, x, y, 0.1);
  k.torus(0.03, 0.012, c, x, y + L / 2 + 0.02, 0.1, 0, 0, 0, 8);
  k.box(0.05, 0.05, 0.015, c, x, y - L / 2 - 0.01, 0.1);
}

/** Pegboard in XY facing +Z (board centred on x, bottom at y=0) with a tidy tool layout. */
export function pegboard(k: Kit, W: number, H: number) {
  k.rbox(W, H, 0.05, 0.02, '#efd5ab', 0, H / 2, 0.025);
  for (const [w, h, x, y] of [
    [W + 0.12, 0.08, 0, H],
    [W + 0.12, 0.08, 0, 0],
    [0.08, H, -W / 2, H / 2],
    [0.08, H, W / 2, H / 2],
  ])
    k.box(w, h, 0.08, GC.trim, x, y, 0.04);
  for (let ix = 0; ix < Math.floor(W / 0.2); ix++)
    for (let iy = 0; iy < Math.floor(H / 0.2); iy++) k.geom(new THREE.PlaneGeometry(0.03, 0.03), '#b8956a', mtx(-W / 2 + 0.2 + ix * 0.2, 0.2 + iy * 0.2, 0.052));
  // wrench set, big → small
  for (let i = 0; i < 7; i++) wrench(k, -W / 2 + 0.4 + i * 0.13, H * 0.62, 0.5 - i * 0.04);
  // hammers
  for (let i = 0; i < 2; i++) {
    const x = -W / 2 + 1.55 + i * 0.32;
    k.cyl(0.022, 0.022, 0.42, GC.woodLight, x, H * 0.55, 0.1, 6);
    k.rbox(0.2, 0.07, 0.07, 0.015, i ? GC.coral : GC.steelDark, x, H * 0.55 + 0.23, 0.1);
  }
  // screwdrivers
  const sd = [GC.coral, GC.mint, GC.butter, GC.sky, GC.lilac, GC.pink];
  for (let i = 0; i < 6; i++) {
    const x = -W / 2 + 2.3 + i * 0.12;
    k.cyl(0.028, 0.028, 0.13, sd[i], x, H * 0.72, 0.1, 6);
    k.cyl(0.007, 0.007, 0.2, GC.steel, x, H * 0.72 - 0.16, 0.1, 4);
  }
  k.box(0.8, 0.03, 0.12, GC.trim, -W / 2 + 2.6, H * 0.72 - 0.08, 0.08);
  // pliers
  for (let i = 0; i < 3; i++) {
    const x = -W / 2 + 3.3 + i * 0.22;
    k.box(0.025, 0.3, 0.015, i === 1 ? GC.sky : GC.coral, x - 0.025, H * 0.4, 0.1, 0, 0, 0.12);
    k.box(0.025, 0.3, 0.015, i === 1 ? GC.sky : GC.coral, x + 0.025, H * 0.4, 0.1, 0, 0, -0.12);
    k.box(0.05, 0.1, 0.018, GC.steelDark, x, H * 0.4 + 0.18, 0.1);
  }
  // hand saw
  k.geom(new THREE.BoxGeometry(0.55, 0.16, 0.01), GC.steel, mtx(W / 2 - 1.1, H * 0.78, 0.1, 0, 1, 1, 1, 0, -0.05));
  k.rbox(0.18, 0.16, 0.04, 0.03, GC.woodLight, W / 2 - 0.75, H * 0.78, 0.1);
  // tape measure, cable coil, spray can
  k.cyl(0.08, 0.08, 0.05, GC.butter, W / 2 - 0.45, H * 0.45, 0.1, 10, 0, Math.PI / 2);
  k.torus(0.13, 0.025, GC.coral, W / 2 - 0.95, H * 0.42, 0.1, 0, 0, 0, 10);
  k.cyl(0.04, 0.04, 0.2, GC.mint, W / 2 - 1.35, H * 0.4, 0.1, 8);
  k.cyl(0.02, 0.02, 0.03, GC.ink, W / 2 - 1.35, H * 0.4 + 0.115, 0.1, 6);
  // small tool outline "home" marks painted on the board
  k.geom(new THREE.PlaneGeometry(0.5, 0.06), '#e2c08f', mtx(-W / 2 + 0.78, H * 0.62 - 0.33, 0.053));
}

/** Workbench along the wall: back edge at local z=0, extends to +Z; length L along X. */
export function workbench(k: Kit, L: number) {
  const D = 0.9;
  k.rbox(L, 0.09, D, 0.03, GC.woodLight, 0, 0.91, D / 2);
  k.box(L, 0.06, 0.06, GC.wood, 0, 0.84, D - 0.03);
  for (const sx of [-1, 1]) for (const sz of [0.08, D - 0.08]) k.box(0.08, 0.86, 0.08, GC.wood, sx * (L / 2 - 0.1), 0.43, sz);
  k.box(L - 0.2, 0.05, D - 0.1, GC.wood, 0, 0.24, D / 2);
  // drawer unit
  k.rbox(0.7, 0.62, 0.8, 0.03, GC.mint, L / 2 - 0.5, 0.52, D / 2);
  for (let i = 0; i < 3; i++) {
    k.box(0.62, 0.17, 0.02, GC.mintDeep, L / 2 - 0.5, 0.33 + i * 0.19, D - 0.09);
    k.box(0.16, 0.025, 0.03, GC.steel, L / 2 - 0.5, 0.33 + i * 0.19, D - 0.07);
  }
  // vise
  k.box(0.22, 0.12, 0.24, GC.steelDark, -L / 2 + 0.35, 1.01, D - 0.2);
  k.box(0.24, 0.1, 0.06, GC.sky, -L / 2 + 0.35, 1.06, D - 0.06);
  k.cyl(0.015, 0.015, 0.3, GC.steel, -L / 2 + 0.35, 1.02, D + 0.05, 6, 0, Math.PI / 2);
  // toolbox
  k.rbox(0.62, 0.28, 0.3, 0.04, GC.coral, -0.55, 1.1, 0.3);
  k.box(0.22, 0.03, 0.04, GC.ink, -0.55, 1.29, 0.3);
  for (const s of [-1, 1]) k.box(0.03, 0.06, 0.03, GC.ink, -0.55 + s * 0.1, 1.27, 0.3);
  // oil can + funnel
  k.cyl(0.09, 0.1, 0.22, GC.mintDeep, 0.25, 1.07, 0.35, 8);
  k.rod(new THREE.Vector3(0.25, 1.17, 0.35), new THREE.Vector3(0.25, 1.32, 0.52), 0.012, GC.steelDark);
  k.cone(0.08, 0.12, GC.butter, 0.55, 1.02, 0.55, 8, 0, Math.PI);
  // coffee mug + rag
  k.cyl(0.05, 0.045, 0.1, GC.cream, 0.82, 1.0, 0.62, 8);
  k.torus(0.03, 0.01, GC.cream, 0.87, 1.0, 0.62, 0, 0, 0, 6);
  k.box(0.3, 0.03, 0.22, GC.pink, 0.0, 0.97, 0.66, 0.3);
  // desk lamp with glowing bulb
  k.cyl(0.08, 0.1, 0.04, GC.ink, L / 2 - 0.3, 0.97, 0.18, 8);
  k.rod(new THREE.Vector3(L / 2 - 0.3, 0.98, 0.18), new THREE.Vector3(L / 2 - 0.35, 1.45, 0.3), 0.015, GC.ink);
  k.rod(new THREE.Vector3(L / 2 - 0.35, 1.45, 0.3), new THREE.Vector3(L / 2 - 0.55, 1.4, 0.5), 0.015, GC.ink);
  k.cone(0.12, 0.16, GC.coral, L / 2 - 0.55, 1.36, 0.5, 8);
  k.gball(0.05, GC.bulb, L / 2 - 0.55, 1.28, 0.5);
  // lower shelf: jerry can + cardboard box
  k.rbox(0.3, 0.4, 0.2, 0.04, '#e05a4f', -L / 2 + 0.6, 0.47, 0.4);
  k.box(0.5, 0.32, 0.4, '#d8b48a', 0.2, 0.43, 0.45, 0.1);
  k.box(0.52, 0.02, 0.06, '#c49a6c', 0.2, 0.6, 0.45, 0.1);
}

export function toolChest(k: Kit) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(0.05, 0.05, 0.05, GC.rubber, sx * 0.32, 0.05, sz * 0.22, 8, 0, Math.PI / 2);
  k.rbox(0.82, 1.0, 0.6, 0.05, GC.coral, 0, 0.6, 0);
  for (let i = 0; i < 6; i++) {
    k.box(0.74, 0.13, 0.02, i % 2 ? '#f39a88' : '#f6ac9c', 0, 0.22 + i * 0.15, 0.3);
    k.box(0.3, 0.025, 0.03, GC.steel, 0, 0.22 + i * 0.15, 0.32);
  }
  k.rbox(0.86, 0.06, 0.64, 0.02, GC.ink, 0, 1.12, 0);
  k.rbox(0.4, 0.14, 0.24, 0.03, GC.sky, 0.1, 1.22, 0);
}

export function tireStack(k: Kit, n = 4) {
  for (let i = 0; i < n; i++) {
    k.torus(0.32, 0.12, GC.rubber, 0, 0.12 + i * 0.23, 0, Math.PI / 2, 0, 0, 12);
    k.cyl(0.2, 0.2, 0.05, GC.steel, 0, 0.12 + i * 0.23, 0, 10);
  }
}

/** Wall shelf plank (local +Z = room side, back at z=0). */
export function shelf(k: Kit, W: number, y: number, D = 0.42) {
  k.box(W, 0.05, D, GC.woodLight, 0, y, D / 2);
  for (const sx of [-1, 1]) {
    k.box(0.05, 0.22, 0.04, GC.trim, sx * (W / 2 - 0.25), y - 0.13, 0.04);
    k.box(0.05, 0.04, D - 0.08, GC.trim, sx * (W / 2 - 0.25), y - 0.05, D / 2, 0, -0.5);
  }
}

/** Glowing window with frame (local XY plane facing +Z). */
export function windowPane(k: Kit, W: number, H: number) {
  k.gplane(W, H / 2, '#ffc79a', 0, -H / 4, 0.02, 0, 0.58);
  k.gplane(W, H / 2, '#c7b0e6', 0, H / 4, 0.02, 0, 0.58);
  k.box(W + 0.24, 0.12, 0.14, GC.trim, 0, H / 2 + 0.06, 0.06);
  k.box(W + 0.36, 0.1, 0.24, GC.trim, 0, -H / 2 - 0.05, 0.1);
  for (const sx of [-1, 1]) k.box(0.12, H, 0.14, GC.trim, sx * (W / 2 + 0.06), 0, 0.06);
  k.box(0.06, H, 0.08, GC.trim, 0, 0, 0.05);
  k.box(W, 0.06, 0.08, GC.trim, 0, 0, 0.05);
  // tiny plant on the sill
  pottedPlant(k, W / 2 - 0.25, -H / 2, 0.12, 0.45, 9, GC.sky);
}

/** Pendant lamp hanging from the ceiling (y=ceil) to a shade at y. */
export function pendant(k: Kit, x: number, z: number, y: number, ceil: number, shade: C = GC.butter) {
  k.rod(new THREE.Vector3(x, y + 0.2, z), new THREE.Vector3(x, ceil, z), 0.012, GC.ink);
  k.cyl(0.08, 0.08, 0.05, GC.ink, x, ceil - 0.03, z, 8);
  k.cone(0.5, 0.42, shade, x, y, z, 10);
  k.gcyl(0.44, 0.44, 0.02, '#fff0c8', x, y - 0.21, z, 10, 0.8);
  k.gball(0.12, GC.bulb, x, y - 0.25, z, 1, 1, 1, 0, 1);
}

// ── outside ──────────────────────────────────────────────────────────────────
/** Rounded dusk tree (colours pre-darkened/cooled: the garage lights hit it too). */
export function roundTree(k: Kit, x: number, z: number, s: number, seed: number, kind: 'leaf' | 'sakura' | 'pine' = 'leaf') {
  const r = seeded(seed);
  k.at(
    x,
    0,
    z,
    r() * 6,
    () => {
      if (kind === 'pine') {
        k.cyl(0.15, 0.2, 0.9, '#6e5246', 0, 0.45, 0, 6);
        for (let i = 0; i < 3; i++) k.cone(1.3 - i * 0.32, 1.3, i % 2 ? '#4e7a6c' : '#5a8a76', 0, 1.2 + i * 0.75, 0, 7);
        return;
      }
      k.cyl(0.16, 0.24, 1.8, '#7a5a4a', 0, 0.9, 0, 6);
      const a = kind === 'sakura' ? '#d99ab3' : '#6f9a78';
      const b = kind === 'sakura' ? '#c98aa6' : '#5f8a6c';
      k.blob(1.25, a, 0, 2.6, 0, seed, 0.9, 1);
      k.blob(0.85, b, 0.75, 2.2, 0.35, seed + 1, 0.9, 0);
      k.blob(0.8, a, -0.6, 2.35, -0.45, seed + 2, 0.9, 0);
    },
    s,
  );
}

export function bush(k: Kit, x: number, z: number, s: number, seed: number) {
  k.blob(0.6 * s, seed % 2 ? '#668f70' : '#5a8466', x, 0.4 * s, z, seed, 0.75, 0);
}

export function streetLamp(k: Kit, x: number, z: number, ry = 0) {
  k.at(x, 0, z, ry, () => {
    k.cyl(0.12, 0.16, 0.3, '#4a4a58', 0, 0.15, 0, 8);
    k.cyl(0.06, 0.07, 4.2, '#4a4a58', 0, 2.3, 0, 6);
    k.box(0.9, 0.08, 0.08, '#4a4a58', 0.4, 4.35, 0);
    k.cone(0.3, 0.25, '#4a4a58', 0.8, 4.3, 0, 8);
    k.gball(0.16, '#ffd89a', 0.8, 4.1, 0, 1, 0.8, 1, 0, 1);
  });
}

export function mailbox(k: Kit, x: number, z: number, ry = 0) {
  k.at(x, 0, z, ry, () => {
    k.box(0.1, 1.0, 0.1, '#8a6249', 0, 0.5, 0);
    k.rbox(0.32, 0.3, 0.5, 0.1, '#e05a4f', 0, 1.12, 0);
    k.box(0.02, 0.22, 0.05, GC.butter, 0.17, 1.22, 0.1);
    k.box(0.02, 0.06, 0.12, GC.butter, 0.17, 1.3, 0.15);
  });
}

export function hill(k: Kit, x: number, z: number, r: number, h: number, c: C, seed: number) {
  k.geom(mountain(r, h, seed, 7), c, mtx(x, -0.5, z));
}
