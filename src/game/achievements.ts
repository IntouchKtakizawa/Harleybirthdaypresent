// Roadbound achievements.

export interface Achievement {
  id: string;
  title: string;
  desc: string;
  cash?: number;
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first_ride', title: 'Kickstand Up', desc: 'Start your first ride.' },
  { id: 'first_discovery', title: 'Off the Map', desc: 'Discover your first named location.', cash: 200 },
  { id: 'on_foot', title: 'Stretch Your Legs', desc: 'Get off the bike and walk around.' },
  { id: 'first_activity', title: 'Challenger', desc: 'Complete any activity.', cash: 300 },
  { id: 'gold', title: 'Gold Standard', desc: 'Earn a gold medal on a course.', cash: 500 },
  { id: 'delivery', title: 'Special Delivery', desc: 'Complete a delivery.', cash: 300 },
  { id: 'photo', title: 'Shutterbug', desc: 'Complete a photo challenge.', cash: 300 },
  { id: 'charm', title: 'Lucky Find', desc: 'Find a hidden road charm.', cash: 200 },
  { id: 'refuel', title: 'Fill Her Up', desc: 'Refuel at a petrol station.' },
  { id: 'upgrade', title: 'Wrench Time', desc: 'Buy your first upgrade.' },
  { id: 'manual', title: 'Old School', desc: 'Ride 2 km with the manual gearbox.', cash: 400 },
  { id: 'ton', title: 'The Ton', desc: 'Reach 100 km/h.' },
  { id: 'fast', title: 'Open Road', desc: 'Reach 160 km/h.', cash: 400 },
  { id: 'km100', title: 'Century', desc: 'Ride 100 km in total.', cash: 1000 },
  { id: 'crash', title: 'Get Back On', desc: 'Survive a crash and ride on.' },
  { id: 'night', title: 'Night Owl', desc: 'Ride at night.' },
  { id: 'rain', title: 'Rain Rider', desc: 'Ride in the rain.' },
  { id: 'talk', title: 'Friendly Face', desc: 'Talk to 10 locals.', cash: 300 },
  { id: 'map100', title: 'Every Corner', desc: 'Explore a map to 100%.', cash: 1000 },
  { id: 'all100', title: 'Roadbound', desc: 'Explore every map to 100%.', cash: 10000 },
  { id: 'new_bike', title: 'Garage Grows', desc: 'Buy a new motorcycle.' },
  { id: 'horn', title: 'Beep Beep', desc: 'Sound the horn 50 times.' },
];

export const ACH_BY_ID: Record<string, Achievement> = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
