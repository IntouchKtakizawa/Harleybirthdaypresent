# Roadbound

A small, complete low-poly motorcycle adventure for the browser. Ride compact, hand-built maps of Japan
and beyond, shift gears yourself, park the bike and explore on foot, find hidden places, take on
challenges, earn cash, upgrade your motorcycles and unlock new roads.

## Play

```bash
npm install
npm run dev        # http://localhost:5193/Harleybirthdaypresent/
npm run build      # type-check + production build into dist/
```

Main menu: **Continue · New Game · Map Selection · Garage · Settings · Controls · Credits**.

## The game loop

Explore → discover named places → do activities → earn cash → upgrade or buy bikes → unlock more maps.

- **8 maps**, each a 2–3.5 km loop packed with places: Mountain Pass, Japanese Countryside, Coastal Town,
  Neon City, Lakeside Village, Forest Retreat, Desert Highway, Rainy City. Maps unlock with completion points
  (the sum of every map's completion %).
- **MAP EXPLORED %** per map: 40 % named locations, 25 % roads ridden, 20 % activities, 15 % hidden road charms.
  Reaching 100 % pays a cash bonus and a unique paint; all eight at 100 % unlock the Golden Road Special.
- **Places you can use**: petrol stations (fuel runs down; refuel at the pumps), cafés and stores (snacks give
  short buffs; deliveries start here), vending machines, workshops (repairs + upgrades), viewpoints with
  telescopes, rest areas, shrines, benches (save + pass time), notice boards, and locals to talk to.
- **Activities**: road time trials, cone slaloms, photo challenges (some need a time of day), deliveries
  between shops. Medals: gold / silver / bronze. Track one from the map (Tab) to get a marker.
- **Garage**: nine original motorcycles (inspired by classic American V-twin cruisers and tourers — not licensed
  or affiliated with any manufacturer), paint and parts customisation, and six upgrade lines (engine, brakes,
  suspension, steering, tyres, exhaust), three levels each.

## Riding

- Arcade (default) or Simulation handling, steering sensitivity, automatic or **manual 6-speed** gearbox
  (N, R when stopped, rev limiter, engine braking, optional clutch assist — without it you work the clutch and
  can stall).
- Crashes: glancing knocks make the bike wobble; hard hits lowside or highside the bike and throw the rider
  (cartoon, non-graphic). Damage shows on the bike and costs power until repaired.
- Synthesised V-twin with throttle blips, overrun crackle, pops, rev limiter, shifts, wind, tyre/surface noise,
  a proper horn, and ambient sound for each map.

## Controls

| Riding | Keyboard | Gamepad |
|---|---|---|
| Throttle / brake / steer | W / S / A D (or arrows) | RT / LT / left stick |
| Rear brake | Space | A |
| Shift up / down (manual) | E / Q | RB / LB |
| Clutch (only without clutch assist) | Left Shift | R-stick click |
| Engine on / off | R | D-pad up |
| Get off / use | F | X |
| Horn · lights · indicators | G · L · Z / X | B · D-pad down · D-pad ← → |
| Camera · reset bike | C · Backspace | Y · L-stick click |
| Map · photo · pause | Tab · P · Esc | Back · — · Start |

| On foot | Keyboard | Gamepad |
|---|---|---|
| Move · look · zoom | WASD · mouse drag · wheel | left stick · right stick |
| Sprint · jump | Shift · Space | RT · A |
| Interact / get on the bike | F or E | X |

T / Y change time of day and weather; M / N music; J toggles the mission tracker.

## Tech

Vite, TypeScript, Three.js, React (menus + HUD), Web Audio. No external models or textures: everything is
generated in code as vertex-coloured, chunk-batched, instanced low-poly geometry. Maps are lazy-loaded
(one code-split chunk each). Graphics presets (Low / Medium / High), automatic resolution scaling from
measured frame times, distance culling, three lights per scene. Target: MacBook Air M2 at 60 FPS on Medium.

Developer harness: `harness.html` (dev server only) runs the game without the UI and exposes `game`,
`step(n)`, `press(code)` and a road-following `auto` pilot for scripted tests.

Status, test results and known limits: [STATUS.md](STATUS.md). Architecture: [docs/ROADBOUND_ARCHITECTURE.md](docs/ROADBOUND_ARCHITECTURE.md).
