// Bike upgrades: three levels per part, bought at workshops or in the garage.
// Effects are applied in BikeController (tuning.upgrades) and the audio engine.
import type { UpgradeKey } from '../save';

export interface UpgradeDef {
  key: UpgradeKey;
  name: string;
  levels: [string, string, string]; // level names
  desc: string;
  prices: [number, number, number];
}

export const UPGRADES: UpgradeDef[] = [
  { key: 'engine', name: 'Engine', levels: ['Stage 1 tune', 'Big-bore kit', 'Race cams'], desc: '+7% power and +3.5% top speed per level.', prices: [2000, 4500, 8000] },
  { key: 'brakes', name: 'Brakes', levels: ['Sintered pads', 'Braided lines', 'Twin calipers'], desc: '+9% stopping power per level.', prices: [1200, 2600, 4800] },
  { key: 'suspension', name: 'Suspension', levels: ['Progressive springs', 'Cartridge fork', 'Adjustable shocks'], desc: 'Smoother over rough ground, less wobble, harder to crash.', prices: [1500, 3200, 6000] },
  { key: 'steering', name: 'Steering', levels: ['Wider bars', 'Steering damper', 'Sharper geometry'], desc: '+8% lean response per level.', prices: [1200, 2600, 4800] },
  { key: 'tyres', name: 'Tyres', levels: ['Sport touring', 'Dual compound', 'Track-day rubber'], desc: '+5% grip and more lean per level (also in the wet).', prices: [1500, 3000, 5500] },
  { key: 'exhaust', name: 'Exhaust', levels: ['Slip-on mufflers', 'Two-into-one', 'Straight pipes'], desc: 'Louder, deeper, more crackle — and a little more power.', prices: [1000, 2400, 4500] },
];

/** Workshop repair price for the given damage (0..1). */
export const repairPrice = (damage: number) => Math.ceil((damage * 2400) / 10) * 10;
/** Price to fill the tank from `fuel` (0..1). */
export const fuelPrice = (fuel: number) => Math.ceil(((1 - fuel) * 900) / 10) * 10;
