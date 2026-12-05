// Floor footprint table for the garage (pure data, no imports, so a quick
// node script can check it against the bays, the aisle and the door path).
// Coordinates are garage-local metres: x across (±21.8 inner walls),
// z front(-14.8, roll-up door) → back(+14.8).

export interface Footprint {
  name: string;
  x: number;
  z: number;
  r: number;
  /** Becomes a FlatGround obstacle circle so the bike can't ride through it. */
  solid: boolean;
}

/** Same 9 bays as always (Game.ts parks bikes here). */
export const BAY_POS: [number, number][] = [
  [-15, 8],
  [-9, 8],
  [-3, 8],
  [3, 8],
  [9, 8],
  [15, 8],
  [-15, -7],
  [-9, -7],
  [9, -7],
];

export const CAKE_TABLE = { x: 17, z: -11.4 };
export const SOFA = { x: 17, z: -14.05 };
export const RADIO = { x: 20.5, z: -14.0 };
/** Back-corner balloon weights (x mirrored for the left corner). */
export const BALLOON_CORNER = { x: 19.6, z: 14.0 };
/** Wall helmet shelves near the back corners (centre z, width). */
export const BACK_SHELF = { z: 11.8, w: 2.6 };

/** Presents around the lounge: x, z, width, body height, rotation. */
export const PRESENTS: { x: number; z: number; s: number; h: number; ry: number }[] = [
  { x: 14.4, z: -10.3, s: 0.7, h: 0.55, ry: 0.2 },
  { x: 13.4, z: -11.6, s: 0.55, h: 0.45, ry: -0.3 },
  { x: 14.8, z: -12.4, s: 0.45, h: 0.6, ry: 0.5 },
  { x: 19.5, z: -10.2, s: 0.65, h: 0.5, ry: -0.15 },
  { x: 20.5, z: -11.4, s: 0.5, h: 0.38, ry: 0.4 },
  { x: 19.5, z: -12.5, s: 0.45, h: 0.32, ry: 0.1 },
  { x: 16.0, z: -9.3, s: 0.5, h: 0.45, ry: -0.45 },
];

export const FLOOR: Footprint[] = [
  // workshop (left wall)
  { name: 'workbench-a', x: -21.0, z: -1.9, r: 0.9, solid: true },
  { name: 'workbench-b', x: -21.0, z: 0, r: 0.9, solid: true },
  { name: 'workbench-c', x: -21.0, z: 1.9, r: 0.9, solid: true },
  { name: 'tool-chest', x: -21.25, z: -4.4, r: 0.55, solid: true },
  { name: 'tire-stack', x: -21.1, z: -6.6, r: 0.5, solid: true },
  { name: 'plant-left', x: -21.1, z: -14.0, r: 0.4, solid: true },
  // Japanese corner (front-left)
  { name: 'tansu-a', x: -15.6, z: -14.4, r: 0.6, solid: true },
  { name: 'tansu-b', x: -13.6, z: -14.4, r: 0.6, solid: true },
  { name: 'plant-jp', x: -17.7, z: -14.1, r: 0.4, solid: true },
  { name: 'pagoda', x: -11.4, z: -14.1, r: 0.45, solid: true },
  { name: 'plant-door-l', x: -6.4, z: -14.2, r: 0.35, solid: true },
  { name: 'plant-door-r', x: 6.4, z: -14.2, r: 0.35, solid: true },
  // lounge (front-right)
  { name: 'floor-lamp', x: 13.4, z: -14.2, r: 0.3, solid: true },
  { name: 'sofa-a', x: 15.6, z: -13.9, r: 0.8, solid: true },
  { name: 'sofa-b', x: 17.0, z: -13.9, r: 0.8, solid: true },
  { name: 'sofa-c', x: 18.4, z: -13.9, r: 0.8, solid: true },
  { name: 'side-table', x: RADIO.x, z: RADIO.z, r: 0.4, solid: true },
  { name: 'plant-lounge', x: 21.15, z: -12.6, r: 0.35, solid: true },
  { name: 'cake-table', x: CAKE_TABLE.x, z: CAKE_TABLE.z, r: 1.0, solid: true },
  ...PRESENTS.map((p, i) => ({ name: `present-${i}`, x: p.x, z: p.z, r: p.s * 0.62, solid: true })),
  // back corners: balloon weights (kept outside the menu orbit circle, r≈6.45)
  { name: 'balloons-bl', x: BALLOON_CORNER.x * -1, z: BALLOON_CORNER.z, r: 0.35, solid: true },
  { name: 'balloons-br', x: BALLOON_CORNER.x, z: BALLOON_CORNER.z, r: 0.35, solid: true },
  { name: 'plant-right', x: 21.1, z: 0.4, r: 0.4, solid: true },
];
