// The motorcycle collection. Every bike is an ORIGINAL cruiser/touring design
// inspired by a family of American V-twins. None is an official or licensed
// Harley-Davidson model, and no trademarks or logos are used.
import type { BikeCustom, WheelStyle } from '../save';

export type Fairing = 'batwing' | 'shark' | 'windshield' | 'bikini' | 'none';
export type Bars = 'pullback' | 'ape' | 'drag' | 'mini-ape';
export type TankStyle = 'fat' | 'teardrop' | 'small';
export type SeatStyle = 'touring' | 'solo' | 'stepped';
export type RearFender = 'touring' | 'bobbed' | 'tail';
export type FrontFender = 'deep' | 'short' | 'none';
export type ExhaustLayout = 'dual' | 'shotgun' | 'high' | 'twoInto1';
export type Bags = 'hard' | 'leather' | 'none';

export interface Handling {
  accel: number; // m/s² peak
  top: number; // m/s
  turn: number; // steering multiplier
  brake: number; // m/s²
  weight: number; // display kg
  roll?: number; // lean agility (1 = average tourer)
  maxLean?: number; // radians
}

export interface BikeSpec {
  id: string;
  name: string;
  inspired: string;
  family: string;
  tagline: string;
  description: string;
  wheelbase: number;
  rake: number; // radians
  frontR: number;
  rearR: number;
  frontTireW: number;
  rearTireW: number;
  fairing: Fairing;
  bars: Bars;
  tank: TankStyle;
  seat: SeatStyle;
  rearFender: RearFender;
  frontFender: FrontFender;
  exhaust: ExhaustLayout;
  bags: Bags;
  passingLamps: boolean;
  floorboards: boolean;
  engineFinish: 'chrome' | 'black' | 'silver';
  handling: Handling;
  displacement: string;
  stats: { power: number; torque: number; comfort: number; handling: number; style: number };
  defaults: BikeCustom;
  secret?: boolean;
}

const deg = (d: number) => (d * Math.PI) / 180;

const custom = (
  color: string,
  finish: BikeCustom['finish'],
  trim: BikeCustom['trim'],
  wheels: WheelStyle,
  headlight: BikeCustom['headlight'],
  exhaust: BikeCustom['exhaust'],
  luggage: boolean,
): BikeCustom => ({ color, finish, trim, wheels, headlight, exhaust, luggage, plate: 'RB-001' });

export const BIKES: BikeSpec[] = [
  {
    id: 'street-cruiser',
    name: 'Street Cruiser',
    inspired: 'Inspired by the Street Glide family',
    family: 'Grand Touring',
    tagline: 'The batwing bagger built for long days and loud music.',
    description:
      'A fork-mounted batwing fairing, low hard saddlebags and a big-inch V-twin. The bike you take when the road has no end in sight.',
    wheelbase: 1.63,
    rake: deg(26),
    frontR: 0.34,
    rearR: 0.33,
    frontTireW: 0.13,
    rearTireW: 0.18,
    fairing: 'batwing',
    bars: 'pullback',
    tank: 'fat',
    seat: 'touring',
    rearFender: 'touring',
    frontFender: 'deep',
    exhaust: 'dual',
    bags: 'hard',
    passingLamps: false,
    floorboards: true,
    engineFinish: 'black',
    handling: { accel: 5.4, top: 52, turn: 0.95, brake: 9.5, weight: 375, roll: 0.9, maxLean: 0.62 },
    displacement: '1,923 cc-class V-twin',
    stats: { power: 8, torque: 9, comfort: 9, handling: 6, style: 9 },
    defaults: custom('#0d1b2a', 'metallic', 'black', 'cast', 'led', 'black', true),
  },
  {
    id: 'road-shark',
    name: 'Road Shark',
    inspired: 'Inspired by the Road Glide family',
    family: 'Grand Touring',
    tagline: 'Frame-mounted shark nose. Steering stays light at any speed.',
    description:
      'The fairing is bolted to the frame, not the fork, so the bars feel light and the wind stays off your chest. Twin headlights stare down the highway.',
    wheelbase: 1.66,
    rake: deg(26),
    frontR: 0.35,
    rearR: 0.33,
    frontTireW: 0.13,
    rearTireW: 0.18,
    fairing: 'shark',
    bars: 'mini-ape',
    tank: 'fat',
    seat: 'touring',
    rearFender: 'touring',
    frontFender: 'deep',
    exhaust: 'dual',
    bags: 'hard',
    passingLamps: false,
    floorboards: true,
    engineFinish: 'black',
    handling: { accel: 5.5, top: 53, turn: 1.0, brake: 9.5, weight: 380, roll: 0.95, maxLean: 0.62 },
    displacement: '1,923 cc-class V-twin',
    stats: { power: 8, torque: 9, comfort: 9, handling: 7, style: 8 },
    defaults: custom('#5a0f14', 'pearl', 'black', 'blade', 'quad', 'black', true),
  },
  {
    id: 'highway-king',
    name: 'Highway King',
    inspired: 'Inspired by the Road King family',
    family: 'Classic Touring',
    tagline: 'A tall windshield, spot lamps and a lot of chrome.',
    description:
      'Old-school touring: a quick-release windshield, a chrome headlight nacelle flanked by passing lamps, and a two-up seat for a passenger.',
    wheelbase: 1.63,
    rake: deg(26),
    frontR: 0.34,
    rearR: 0.33,
    frontTireW: 0.13,
    rearTireW: 0.17,
    fairing: 'windshield',
    bars: 'pullback',
    tank: 'fat',
    seat: 'touring',
    rearFender: 'touring',
    frontFender: 'deep',
    exhaust: 'dual',
    bags: 'hard',
    passingLamps: true,
    floorboards: true,
    engineFinish: 'chrome',
    handling: { accel: 5.2, top: 50, turn: 0.95, brake: 9.2, weight: 365, roll: 0.9, maxLean: 0.6 },
    displacement: '1,868 cc-class V-twin',
    stats: { power: 7, torque: 8, comfort: 8, handling: 6, style: 8 },
    defaults: custom('#1d2b22', 'metallic', 'chrome', 'spoke', 'quad', 'chrome', true),
  },
  {
    id: 'fat-disc',
    name: 'Fat Disc',
    inspired: 'Inspired by the Fat Boy family',
    family: 'Heavyweight Cruiser',
    tagline: 'Solid disc wheels, fat tyres, zero apologies.',
    description:
      'Solid aluminium disc wheels, a fat front tyre and shotgun exhaust. It looks heavy because it is, and it pulls like a freight train.',
    wheelbase: 1.67,
    rake: deg(30),
    frontR: 0.34,
    rearR: 0.34,
    frontTireW: 0.16,
    rearTireW: 0.24,
    fairing: 'none',
    bars: 'pullback',
    tank: 'fat',
    seat: 'stepped',
    rearFender: 'bobbed',
    frontFender: 'short',
    exhaust: 'shotgun',
    bags: 'none',
    passingLamps: false,
    floorboards: true,
    engineFinish: 'silver',
    handling: { accel: 6.0, top: 50, turn: 0.9, brake: 9.4, weight: 317, roll: 0.85, maxLean: 0.58 },
    displacement: '1,868 cc-class V-twin',
    stats: { power: 8, torque: 10, comfort: 7, handling: 6, style: 10 },
    defaults: custom('#b9bcc0', 'metallic', 'chrome', 'disc', 'classic', 'chrome', false),
  },
  {
    id: 'heritage-kyoto',
    name: 'Heritage Kyoto',
    inspired: 'Inspired by the Heritage Classic family',
    family: 'Classic Cruiser',
    tagline: 'Whitewall spirit, studded leather bags, all-day comfort.',
    description:
      'Laced wheels, leather saddlebags, a windshield and passing lamps. Retro touring for slow mountain roads and long lunches.',
    wheelbase: 1.63,
    rake: deg(30),
    frontR: 0.34,
    rearR: 0.33,
    frontTireW: 0.13,
    rearTireW: 0.17,
    fairing: 'windshield',
    bars: 'pullback',
    tank: 'teardrop',
    seat: 'touring',
    rearFender: 'touring',
    frontFender: 'deep',
    exhaust: 'twoInto1',
    bags: 'leather',
    passingLamps: true,
    floorboards: true,
    engineFinish: 'chrome',
    handling: { accel: 5.4, top: 49, turn: 1.0, brake: 9.2, weight: 330, roll: 1.0, maxLean: 0.62 },
    displacement: '1,746 cc-class V-twin',
    stats: { power: 7, torque: 8, comfort: 8, handling: 7, style: 9 },
    defaults: custom('#e7dfcf', 'gloss', 'chrome', 'spoke', 'quad', 'chrome', true),
  },
  {
    id: 'breakaway',
    name: 'Breakaway',
    inspired: 'Inspired by the Breakout family',
    family: 'Power Cruiser',
    tagline: 'Long, low, raked out — and a 240 rear tyre.',
    description:
      'A stretched, raked-out fork, a skinny tall front wheel and a huge rear tyre. Drag bars, solo seat, nothing you do not need.',
    wheelbase: 1.7,
    rake: deg(35),
    frontR: 0.36,
    rearR: 0.34,
    frontTireW: 0.1,
    rearTireW: 0.26,
    fairing: 'none',
    bars: 'drag',
    tank: 'teardrop',
    seat: 'solo',
    rearFender: 'bobbed',
    frontFender: 'short',
    exhaust: 'shotgun',
    bags: 'none',
    passingLamps: false,
    floorboards: false,
    engineFinish: 'black',
    handling: { accel: 6.4, top: 54, turn: 0.85, brake: 9.6, weight: 310, roll: 0.9, maxLean: 0.58 },
    displacement: '1,868 cc-class V-twin',
    stats: { power: 9, torque: 9, comfort: 5, handling: 6, style: 10 },
    defaults: custom('#141414', 'gloss', 'chrome', 'blade', 'classic', 'chrome', false),
  },
  {
    id: 'night-rider-s',
    name: 'Night Rider S',
    inspired: 'Inspired by the Low Rider S family',
    family: 'Performance Cruiser',
    tagline: 'Blacked out, bikini fairing, built to carve corners.',
    description:
      'Mid-mount controls, a small headlight fairing, bronze cast wheels and a stiffer chassis. The cruiser that likes curves.',
    wheelbase: 1.62,
    rake: deg(28),
    frontR: 0.35,
    rearR: 0.33,
    frontTireW: 0.12,
    rearTireW: 0.18,
    fairing: 'bikini',
    bars: 'mini-ape',
    tank: 'teardrop',
    seat: 'stepped',
    rearFender: 'bobbed',
    frontFender: 'short',
    exhaust: 'twoInto1',
    bags: 'none',
    passingLamps: false,
    floorboards: false,
    engineFinish: 'black',
    handling: { accel: 6.6, top: 55, turn: 1.15, brake: 10, weight: 308, roll: 1.25, maxLean: 0.72 },
    displacement: '1,923 cc-class V-twin',
    stats: { power: 9, torque: 9, comfort: 6, handling: 9, style: 9 },
    defaults: custom('#2b2f33', 'matte', 'bronze', 'cast', 'led', 'black', false),
  },
  {
    id: 'street-sport-s',
    name: 'Street Sport S',
    inspired: 'Inspired by the Sportster S family',
    family: 'Sport Cruiser',
    tagline: 'Compact, fat front tyre, high-mount pipes, pure attitude.',
    description:
      'The lightest bike in the garage. A liquid-cooled-style twin, a chunky front tyre and a high-mount exhaust. Quick on its feet.',
    wheelbase: 1.52,
    rake: deg(30),
    frontR: 0.33,
    rearR: 0.33,
    frontTireW: 0.15,
    rearTireW: 0.18,
    fairing: 'none',
    bars: 'drag',
    tank: 'small',
    seat: 'solo',
    rearFender: 'tail',
    frontFender: 'short',
    exhaust: 'high',
    bags: 'none',
    passingLamps: false,
    floorboards: false,
    engineFinish: 'black',
    handling: { accel: 7.0, top: 53, turn: 1.25, brake: 10.5, weight: 228, roll: 1.4, maxLean: 0.75 },
    displacement: '1,252 cc-class V-twin',
    stats: { power: 8, torque: 7, comfort: 5, handling: 10, style: 8 },
    defaults: custom('#c7c9c4', 'matte', 'black', 'cast', 'led', 'black', false),
  },
  {
    id: 'the-49-special',
    name: 'Golden Road Special',
    inspired: 'One of one. Earned on every road.',
    family: 'Roadbound Edition',
    tagline: 'Gold paint, chrome everything, and the smoothest engine in the garage.',
    description:
      'Awarded for exploring every map to 100%. Hand-picked gold, a full touring kit and the strongest engine in the garage.',
    wheelbase: 1.64,
    rake: deg(26),
    frontR: 0.34,
    rearR: 0.33,
    frontTireW: 0.13,
    rearTireW: 0.19,
    fairing: 'batwing',
    bars: 'pullback',
    tank: 'fat',
    seat: 'touring',
    rearFender: 'touring',
    frontFender: 'deep',
    exhaust: 'dual',
    bags: 'hard',
    passingLamps: true,
    floorboards: true,
    engineFinish: 'chrome',
    handling: { accel: 6.4, top: 56, turn: 1.1, brake: 10, weight: 370, roll: 1.1, maxLean: 0.68 },
    displacement: '1,923 cc-class V-twin',
    stats: { power: 10, torque: 10, comfort: 10, handling: 8, style: 10 },
    defaults: custom('#c9a227', 'pearl', 'chrome', 'blade', 'quad', 'chrome', true),
    secret: true,
  },
];

/** Garage prices (¥). Starter bikes are free; the golden bike is a reward. */
export const BIKE_PRICE: Record<string, number> = {
  'street-cruiser': 0,
  'heritage-kyoto': 0,
  'fat-disc': 6000,
  'road-shark': 9000,
  'highway-king': 9500,
  breakaway: 12000,
  'street-sport-s': 14000,
  'night-rider-s': 16000,
  'the-49-special': 0,
};

export const BIKE_BY_ID: Record<string, BikeSpec> = Object.fromEntries(BIKES.map((b) => [b.id, b]));

export const PAINT_SWATCHES = [
  { name: 'Vivid Black', color: '#111214' },
  { name: 'Midnight Blue', color: '#0d1b2a' },
  { name: 'Kyoto Red', color: '#8c1218' },
  { name: 'Racing Orange', color: '#d2581b' },
  { name: 'Amber Gold', color: '#c9a227' },
  { name: 'Forest Green', color: '#1d2b22' },
  { name: 'Gunship Grey', color: '#4a4f55' },
  { name: 'Pearl White', color: '#e9e6df' },
  { name: 'Sakura Pink', color: '#d98aa0' },
  { name: 'Ocean Teal', color: '#11585e' },
  { name: 'Royal Purple', color: '#3a1f5c' },
  { name: 'Silver Fortune', color: '#b9bcc0' },
];
