// Line icons (24×24, stroked) shared by the SVG map view and the canvas minimap
// (the same path strings feed `Path2D`).

export const ICON_PATHS: Record<string, string> = {
  fuel: 'M6 20V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v15M4 20h12M8 8h4M14 10h2a1 1 0 0 1 1 1v5a1.5 1.5 0 0 0 3 0V8l-3-3',
  cafe: 'M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3v3M11 3v3',
  shop: 'M4 8h16l-1 12H5zM9 8V6a3 3 0 0 1 6 0v2',
  workshop: 'M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5z',
  viewpoint: 'M3 19l6-9 4 5 3-3 5 7zM18 6a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
  rest: 'M4 11h16M5 15h14M6 11v8M18 11v8M5 7h14',
  shrine: 'M3 6c6 1.5 12 1.5 18 0M5 10h14M7 7v13M17 7v13',
  landmark: 'M6 21V4M6 4h11l-2 4 2 4H6',
  harbour: 'M12 6v14M8 10h8M5 14a7 7 0 0 0 14 0M14 4a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
  village: 'M3 20v-9l5-4 5 4v9M13 20v-6l4-3 4 3v6M2 20h20M7 20v-4h2v4',
  cabin: 'M3 12l9-7 9 7M5 10v10h14V10M10 20v-5h4v5',
  bridge: 'M2 16h20M4 16v4M20 16v4M2 10c4 0 6 6 10 6s6-6 10-6M8 13v3M16 13v3',
  tunnel: 'M3 20v-8a9 9 0 0 1 18 0v8M7 20v-7a5 5 0 0 1 10 0v7',
  secret: 'M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z',
  garage: 'M3 20V9l9-5 9 5v11M7 20v-8h10v8M7 15h10',
  // activities
  timeTrial: 'M20 14a8 8 0 1 1-16 0a8 8 0 1 1 16 0M12 10v4l2 2M10 2h4M12 2v4',
  handling: 'M9 4h6l4 16H5zM7 12h10M4 20h16',
  photo: 'M4 8h3l2-3h6l2 3h3v11H4zM15.5 13a3.5 3.5 0 1 1-7 0a3.5 3.5 0 1 1 7 0',
  delivery: 'M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9',
  // misc
  bike: 'M8 16a3 3 0 1 1-6 0a3 3 0 1 1 6 0M22 16a3 3 0 1 1-6 0a3 3 0 1 1 6 0M5 16l4-6h6l4 6M9 10l-1-3H6M15 10l2-3h2',
  headlight: 'M10 6a6 6 0 0 0 0 12zM14 8h7M14 12h7M14 16h7',
  engine: 'M4 10h3l2-3h6v3h3l2-2v8l-2-2h-3v3H9l-2-3H4z',
  wrench: 'M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5z',
  note: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0a3 3 0 1 1 6 0M20 16a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
  walk: 'M13 4a1.5 1.5 0 1 1-3 0a1.5 1.5 0 1 1 3 0M9 21l2-6 3 3v3M11 15l1-6 4 3h3M12 9L8 11l-1 3',
  coin: 'M20 12a8 8 0 1 1-16 0a8 8 0 1 1 16 0M9 8l3 4 3-4M12 12v5M9 13h6',
};

/** Location / activity kind → badge colour. */
export const KIND_COLOR: Record<string, string> = {
  fuel: '#d9634a',
  cafe: '#b98352',
  shop: '#c9a045',
  workshop: '#6f7f8f',
  viewpoint: '#5a9fc0',
  rest: '#7ba36a',
  shrine: '#e2553e',
  landmark: '#a36fb0',
  harbour: '#3f8fa6',
  village: '#9a7a5a',
  cabin: '#7d6a4f',
  bridge: '#6b8fb0',
  tunnel: '#5d5a66',
  secret: '#e8b04a',
  garage: '#3a3530',
  timeTrial: '#e2553e',
  handling: '#e8913a',
  photo: '#4fa3a0',
  delivery: '#8c6bb5',
};

export const KIND_LABEL: Record<string, string> = {
  fuel: 'Petrol station',
  cafe: 'Café',
  shop: 'Shop',
  workshop: 'Workshop',
  viewpoint: 'Viewpoint',
  rest: 'Rest stop',
  shrine: 'Shrine',
  landmark: 'Landmark',
  harbour: 'Harbour',
  village: 'Village',
  cabin: 'Cabin',
  bridge: 'Bridge',
  tunnel: 'Tunnel',
  secret: 'Hidden place',
  garage: 'Garage',
  timeTrial: 'Time trial',
  handling: 'Handling course',
  photo: 'Photo challenge',
  delivery: 'Delivery',
};

export function Icon({ name, size = 18, stroke = 2, className }: { name: string; size?: number; stroke?: number; className?: string }) {
  const d = ICON_PATHS[name] ?? ICON_PATHS.landmark;
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
