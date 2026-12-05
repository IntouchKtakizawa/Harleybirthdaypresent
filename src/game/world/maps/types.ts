// Roadbound map contract. Every map module exports a `build(q)` that returns a
// `BuiltMap`. Maps only DECLARE places, activities and interactables; the
// game owns all gameplay logic (discovery, missions, shops, NPC behaviour).
// See docs/ROADBOUND_ARCHITECTURE.md.
import type * as THREE from 'three';
import type { Track } from '../Track';
import type { TimeOfDay, Weather, Environment } from '../Environment';
import type { Quality } from '../../save';

export type Surface = 'asphalt' | 'concrete' | 'gravel' | 'dirt' | 'grass' | 'sand' | 'wood' | 'cobble';

/** A flat area beside a road: forecourt, car park, plaza, viewpoint deck. */
export interface Pad {
  id: string;
  x: number;
  z: number;
  y: number; // surface height
  /** circle when `r` is set, otherwise an oriented box (half sizes, yaw). */
  r?: number;
  hw?: number;
  hd?: number;
  yaw?: number;
  drivable: boolean; // the bike may ride onto it (walkers always may)
  surface: Surface;
}

/** Solid things. Used by the bike AND the walker. y0/y1 default to ±∞. */
export type Collider =
  | { kind: 'circle'; x: number; z: number; r: number; y0?: number; y1?: number; tag?: ColliderTag }
  | { kind: 'box'; x: number; z: number; hw: number; hd: number; yaw: number; y0?: number; y1?: number; tag?: ColliderTag };

/** What a collision with this thing feels/sounds like (crash severity, audio). */
export type ColliderTag = 'building' | 'tree' | 'rock' | 'wall' | 'fence' | 'car' | 'small' | 'water';

export type LocationKind =
  | 'fuel'
  | 'cafe'
  | 'shop'
  | 'workshop'
  | 'viewpoint'
  | 'rest'
  | 'shrine'
  | 'landmark'
  | 'harbour'
  | 'village'
  | 'cabin'
  | 'bridge'
  | 'tunnel'
  | 'secret'
  | 'garage';

/** A named place. Discovering it counts towards the 40 % "locations" share. */
export interface LocationInfo {
  id: string;
  name: string;
  nameJa?: string;
  kind: LocationKind;
  x: number;
  y: number;
  z: number;
  r: number; // discovery radius (m)
  blurb: string;
  /** Only discovered on foot (hidden places, interiors). */
  onFootOnly?: boolean;
}

/** Built-in actions the game knows how to run. */
export type InteractAction =
  | 'refuel' // petrol pump
  | 'service' // workshop: repair + upgrades
  | 'shop' // café / roadside shop counter: buy snacks (small boost) + delivery pickups
  | 'vending' // vending machine: a drink, sometimes a surprise
  | 'rest' // bench / rest area: save point, time skip
  | 'talk' // NPC conversation (uses `lines`)
  | 'read' // notice board / plaque (uses `lines`)
  | 'garage' // return to the main garage
  | 'pray' // shrine bell: small luck
  | 'photo'; // photo spot: opens photo mode

export interface Interactable {
  id: string;
  x: number;
  y: number;
  z: number;
  r: number; // activation radius
  action: InteractAction;
  label: string; // e.g. "Pump 2", "Café counter", "Old fisherman"
  /** Usable while seated on a stopped bike (pumps, drive-through). Default: on foot only. */
  fromBike?: boolean;
  /** Dialogue / text for talk & read. */
  lines?: string[];
  /** Location this belongs to (delivery targets, shop identity). */
  locationId?: string;
}

/** A gate the player must ride through: centre, facing heading, half width. */
export interface Gate {
  x: number;
  y: number;
  z: number;
  heading: number;
  hw: number;
}

export type ActivityDef =
  | {
      kind: 'course';
      style: 'timeTrial' | 'handling';
      id: string;
      name: string;
      desc: string;
      start: Gate; // ride through to start
      gates: Gate[]; // in order; the last one is the finish
      cones?: { x: number; z: number }[]; // handling courses: hitting one = +2 s
      par: number; // seconds for gold
      limit: number; // seconds before failing
      reward: number; // cash
    }
  | {
      kind: 'photo';
      id: string;
      name: string;
      desc: string;
      x: number;
      y: number;
      z: number;
      r: number; // take the photo within this radius
      time?: TimeOfDay; // optional time-of-day condition
      reward: number;
    }
  | {
      kind: 'delivery';
      id: string;
      name: string;
      desc: string;
      from: string; // interactable id where the parcel is collected (on foot)
      to: string; // interactable id where it is delivered (on foot)
      limit: number; // seconds
      reward: number;
    };

/** Hidden collectible ("road charm"). Placed by the game. 15 % share. */
export interface SecretDef {
  id: string;
  x: number;
  y: number;
  z: number;
  hint: string;
}

export interface NpcDef {
  id: string;
  x: number;
  z: number;
  yaw: number;
  /** idle: stands; sit: seated; walk: loops along `path`; work: small busy motion. */
  mode: 'idle' | 'sit' | 'walk' | 'work';
  path?: { x: number; z: number }[];
  name?: string;
  lines?: string[]; // if set, becomes a 'talk' interactable
  seed?: number; // appearance
}

/** Car traffic on a track. The game's Traffic system animates it (instanced). */
export interface TrafficDef {
  track: number; // index into tracks
  count: number;
  speed: number; // m/s cruising
  /** Fractions where cars must not spawn/stop (e.g. a pedestrian-only plaza). */
  avoid?: [number, number][];
}

export interface RoadInfo {
  track: number;
  name: string;
}

export interface BuiltMap {
  id: string;
  group: THREE.Group;
  /** tracks[0] is the main loop; others are spurs / side loops (closed). */
  tracks: Track[];
  roads: RoadInfo[];
  /** Height of the terrain facets (not roads/pads). */
  terrainHeight: (x: number, z: number) => number;
  pads: Pad[];
  colliders: Collider[];
  /** Max metres off the road the BIKE may wander onto terrain (0 = barriers everywhere). */
  offroad: number;
  /** True where the road edge is a hard barrier (guardrail, wall, cliff). */
  barrier?: (track: number, frac: number, side: -1 | 1) => boolean;
  /** Surface of off-road ground (default grass), e.g. sand / dirt in the desert. */
  offroadSurface?: (x: number, z: number) => Surface;
  /** Not walkable (sea, lake, river). */
  water?: (x: number, z: number) => boolean;
  /** Walker/bike stay inside this circle (map edge). */
  bounds: { x: number; z: number; r: number };
  spawn: { track: number; frac: number };
  locations: LocationInfo[];
  interactables: Interactable[];
  activities: ActivityDef[];
  secrets: SecretDef[];
  npcs: NpcDef[];
  traffic: TrafficDef[];
  /** Enterable buildings: hide `roof` while the walker is inside `box`. */
  interiors: { box: { x: number; z: number; hw: number; hd: number; yaw: number }; roof: THREE.Object3D }[];
  /** Materials that glow more at night (emissiveIntensity, else color scalar). */
  nightGlow: { mat: THREE.Material; day: number; night: number }[];
  roadMats: THREE.MeshStandardMaterial[];
  fogScale: number;
  obstacles?: () => { pos: THREE.Vector3; radius: number; heading: number; speed: number }[];
  update(dt: number, t: number, focus: THREE.Vector3): void;
  onEnv?(env: Environment): void;
}

export interface MapMeta {
  id: string;
  name: string;
  nameJa: string;
  blurb: string;
  music: string;
  defaultTime: TimeOfDay;
  defaultWeather: Weather;
  /** Total completion points (sum of map %) needed to unlock. 0 = open. */
  unlock: number;
  /** Swatch for menus. */
  color: string;
  load: () => Promise<{ build(q: Quality): BuiltMap }>;
}
