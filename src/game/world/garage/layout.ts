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

/** Lounge coffee table (the warm point light hangs over it). */
export const COFFEE_TABLE = { x: 17, z: -11.4 };
export const SOFA = { x: 17, z: -14.05 };
export const RADIO = { x: 20.5, z: -14.0 };
/** Wall helmet shelves near the back corners (centre z, width). */
export const BACK_SHELF = { z: 11.8, w: 2.6 };

// Lounge extras
/** Two-seat sofa against the right wall, facing the coffee table. */
export const LOVESEAT = { x: 20.6, z: -10.8 };
/** Stacked-tyre side table on the other side of the coffee table. */
export const TYRE_TABLE = { x: 13.8, z: -11.0 };

// Back corners: everything tall is kept outside the menu orbit circle
// (r≈6.5 around the bays) so the orbiting camera never clips through it.
/** Back-left: metal parts rack (z = back wall face) + an oil-can crate. */
export const PARTS_RACK = { x: -19.4, z: 14.8, w: 2.2 };
export const OIL_CRATE = { x: -17.2, z: 14.05 };
/** Back-right: short workbench on the back wall, an engine on a stand, spare tyres. */
export const BACK_BENCH = { x: 19.4, z: 14.8, w: 2.4 };
export const ENGINE_STAND = { x: 20.4, z: 12.85 };
export const SPARE_TYRES: [number, number][] = [
  [17.45, 14.38],
  [16.7, 14.38],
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
  { name: 'coffee-table', x: COFFEE_TABLE.x, z: COFFEE_TABLE.z, r: 1.0, solid: true },
  { name: 'loveseat-a', x: LOVESEAT.x, z: LOVESEAT.z - 0.5, r: 0.7, solid: true },
  { name: 'loveseat-b', x: LOVESEAT.x, z: LOVESEAT.z + 0.5, r: 0.7, solid: true },
  { name: 'tyre-table', x: TYRE_TABLE.x, z: TYRE_TABLE.z, r: 0.5, solid: true },
  // back-left corner
  { name: 'parts-rack-a', x: PARTS_RACK.x - 0.6, z: PARTS_RACK.z - 0.3, r: 0.6, solid: true },
  { name: 'parts-rack-b', x: PARTS_RACK.x + 0.6, z: PARTS_RACK.z - 0.3, r: 0.6, solid: true },
  { name: 'oil-crate', x: OIL_CRATE.x, z: OIL_CRATE.z, r: 0.45, solid: true },
  // back-right corner
  { name: 'back-bench-a', x: BACK_BENCH.x - 0.6, z: BACK_BENCH.z - 0.45, r: 0.6, solid: true },
  { name: 'back-bench-b', x: BACK_BENCH.x + 0.6, z: BACK_BENCH.z - 0.45, r: 0.6, solid: true },
  { name: 'engine-stand', x: ENGINE_STAND.x, z: ENGINE_STAND.z, r: 0.55, solid: true },
  ...SPARE_TYRES.map(([x, z], i) => ({ name: `spare-tyre-${i}`, x, z, r: 0.4, solid: true })),
  { name: 'plant-right', x: 21.1, z: 0.4, r: 0.4, solid: true },
];
