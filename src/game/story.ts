// Birthday Journey chapters and achievements.

export interface Chapter {
  n: number;
  world: 'garage' | 'kyoto' | 'tokyo' | 'coast';
  title: string;
  titleJa: string;
  card: string; // Higgsfield title-card voice id
  intro: string[]; // voice ids played on start
  objective: string;
  startFrac?: number;
  time?: 'sunrise' | 'day' | 'sunset' | 'night';
  weather?: 'clear' | 'mist' | 'rain';
  destination?: boolean;
}

export const CHAPTERS: Chapter[] = [
  {
    n: 1,
    world: 'garage',
    title: 'The First Ride',
    titleJa: 'はじめての走り',
    card: 'card_ch1',
    intro: ['navi_welcome', 'navi_engine', 'navi_controls'],
    objective: 'Start the engine (E) and ride out of the garage',
  },
  {
    n: 2,
    world: 'kyoto',
    title: 'Roads of Kyoto',
    titleJa: '京都の道',
    card: 'card_ch2',
    intro: ['navi_ch2', 'oyassan_intro'],
    objective: 'Ride the mountain roads through every marker',
    startFrac: 0.1,
    time: 'sunset',
    weather: 'clear',
  },
  {
    n: 3,
    world: 'tokyo',
    title: 'Memories of Tokyo',
    titleJa: '東京の思い出',
    card: 'card_ch3',
    intro: ['navi_ch3', 'dj_intro'],
    objective: 'Cruise the Tokyo night through every marker',
    startFrac: 0.05,
    time: 'night',
    weather: 'clear',
  },
  {
    n: 4,
    world: 'coast',
    title: 'The Open Road',
    titleJa: 'オープンロード',
    card: 'card_ch4',
    intro: ['navi_ch4'],
    objective: 'Discover the scenic stops along the coast',
    startFrac: 0.03,
    time: 'day',
    weather: 'clear',
  },
  {
    n: 5,
    world: 'coast',
    title: 'The Birthday Destination',
    titleJa: 'バースデー・デスティネーション',
    card: 'card_ch5',
    intro: ['navi_ch5'],
    objective: 'Ride to the Birthday Point and stop the bike',
    startFrac: 0.36,
    time: 'sunset',
    weather: 'clear',
    destination: true,
  },
];

export const FINAL_MESSAGE = [
  'Happy 49th Birthday, Dad.',
  'Thank you for teaching me so much, especially Japanese, and for all the memories we’ve made.',
  'I wanted to build you something you could actually enjoy, not just another birthday card.',
  'Here’s to more adventures, more roads, and more memories.',
];
export const FINAL_SIGN = 'Love,\nKenta';
export const CATCHPHRASE = 'sabaiii da neeee';

export interface Achievement {
  id: string;
  title: string;
  desc: string;
  unlocks?: string; // garage decoration key
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first_ride', title: 'First Ride', desc: 'Start an engine for the first time.' },
  { id: 'custom', title: 'Make It Yours', desc: 'Customise a motorcycle.' },
  { id: 'ton', title: 'Ton Up', desc: 'Reach 100 km/h.', unlocks: 'neon49' },
  { id: 'km49', title: '49 Kilometres', desc: 'Ride 49 km in total.' },
  { id: 'kyoto', title: 'Hometown Roads', desc: 'Finish Chapter 2 in Kyoto.', unlocks: 'lantern' },
  { id: 'tokyo', title: 'Tokyo Nights', desc: 'Finish Chapter 3 in Tokyo.' },
  { id: 'coast', title: 'Open Road', desc: 'Finish Chapter 4 on the coast.' },
  { id: 'birthday', title: 'Happy 49th', desc: 'Complete the Birthday Journey.' },
  { id: 'tokens7', title: 'Present Hunter', desc: 'Find 7 wrapped birthday presents.', unlocks: 'kyoto' },
  { id: 'tokens_all', title: 'Every Last Present', desc: 'Find all 28 wrapped birthday presents.' },
  { id: 'photo', title: 'Say Cheese', desc: 'Take a photo in Photo Mode.' },
  { id: 'horn49', title: 'Beep Beep × 49', desc: 'Sound the horn 49 times.' },
  { id: 'radio', title: 'Brought To You By…', desc: 'Hear the Miyako Road Radio sponsor message.' },
  { id: 'night', title: 'Night Rider', desc: 'Ride at night.' },
  { id: 'rain', title: 'Rain Rider', desc: 'Ride in the rain.' },
  { id: 'sabai', title: 'Sabaiii', desc: 'Say the catchphrase (V).' },
  { id: 'all_worlds', title: 'Globetrotter', desc: 'Ride in all four worlds.' },
];

export const ACH_BY_ID: Record<string, Achievement> = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
