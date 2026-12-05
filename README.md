# Harley Birthday — 49 Years. Endless Roads.

A cozy low-poly 3D motorcycle game made by Kenta for his dad's 49th birthday (December 7, 2026).

**Play:** https://intouchktakizawa.github.io/Harleybirthdaypresent/

Walk into a dream garage, pick one of nine cruisers and tourers, customise it, start the engine and ride through Kyoto's mountain roads, Tokyo at night, a coastal highway and an endless highway — with an original rock soundtrack and Japanese voices. The Birthday Journey story mode ends at a very special place by the sea.

## Controls

| Key | Action |
| --- | --- |
| W / ↑ | Throttle |
| S / ↓ | Brake (hold at a standstill to roll back) |
| A D / ← → | Steer |
| Space | Parking brake |
| E | Start / stop engine |
| C | Change camera (third person · close · cinematic touring · first person) |
| Mouse wheel | Camera distance |
| H | Headlights |
| F | Horn |
| Z / X | Left / right indicator |
| M / N | Music on-off / next track |
| T / Y | Time of day / weather (free roam) |
| P | Photo mode |
| V | Say the catchphrase |
| Esc | Pause |
| ? | Show controls while riding |

Gamepad: RT throttle · LT brake · left stick steer · A engine · B horn · X camera · Y headlights · Start pause.

## What's in the game

- **Main menu** in a dark luxury garage with a slow cinematic camera and a guitar-driven theme.
- **The garage**: 9 bays, polished concrete, workshop wall, lift, lounge (sofa, radio, movie screen), neon signage, string lights and birthday decorations (some unlock with achievements), an animated roll-up door and a dusk driveway. Showroom orbit view or free walk mode (WASD + drag).
- **Nine motorcycles**, all original procedural 3D designs (real geometry: lathed tyres, laced/cast/blade/disc wheels, finned V-twins, forks, bars, mirrors, fairings, bags, exhausts) inspired by touring and cruiser families. They are **not** official or licensed Harley-Davidson models and use no trademarks. Each has its own handling.
- **Customisation** (saved per bike): paint colour, gloss/metallic/matte/pearl finish, chrome/black/bronze trim, wheel design, headlight style, exhaust finish, touring luggage, personalised plate (default `DAD-49`).
- **Riding**: arcade-simulation handling with acceleration curves, braking, low-speed reverse, speed-sensitive steering, lean, wheel spin, suspension, automatic 6-speed gearbox, engine start/stop, synthesised V-twin sound, headlight, brake light, indicators, horn, guardrail collisions, traffic in Tokyo, chase/cinematic/rider cameras with speed FOV and shake.
- **Four worlds**:
  - *Kyoto Mountain Roads* — cedar & maple forests, vermilion torii, shrine, a temple gate inspired by Obaku, a sunset overlook, a mountain village (with a small Miyako Rentacar shop), a pagoda, valley mist.
  - *Tokyo Night Ride* — glass towers with lit windows, neon signs, street lamps, a river bridge with steel arches, an expressway tunnel, a lattice tower, a scramble crossing and traffic driving on the left.
  - *Coastal Freedom* — a cliff-top highway around an island, ocean, beaches, pines and palms, two tunnels, a rest stop with vending machines, a lighthouse, and the Birthday Point.
  - *The Endless Highway* — a 17 km four-lane loop through farmland (wind turbines), red-rock desert, forest and lakes.
- **Time of day** (sunrise, day, sunset, night) and **weather** (clear, mist, rain with a wet road).
- **Birthday Journey** — five chapters: The First Ride → Roads of Kyoto → Memories of Tokyo → The Open Road → The Birthday Destination. The finale has a cinematic camera, lanterns and string lights, fireworks over the sea, a celebratory track, Kenta's message and the reward: *The 49 Special*.
- **Extras**: photo mode (filters, lens, PNG capture), mini-map, km/h speedometer + tachometer, trip & odometer, 28 wrapped birthday presents to find, 17 achievements, garage radio with a sponsor easter egg, autosave.

## Audio

- **Music** — seven original instrumental tracks generated with ElevenLabs Music (`public/audio/music`).
- **Japanese voices** — `src/data/voiceScript.ts` is the single source of truth (id, speaker, TTS text, Japanese and English subtitles). 28 lines were voiced with ElevenLabs (navigator, Kansai-ben Kyoto road guide, Miyako Road Radio DJ, narrator) and the five chapter title cards with Higgsfield (Seed Audio). Every voice is a character; no real person is imitated. Subtitles can be shown in Japanese, English or both.
- **Engine, horn, indicators** — synthesised live with the Web Audio API.

## Development

```bash
npm install
npm run dev        # http://localhost:5193/Harleybirthdaypresent/
npm run build      # type-check + production build into dist/
npm run deploy     # build and publish dist/ to the gh-pages branch
```

Stack: Vite, TypeScript, Three.js (post-processing bloom, PBR, PMREM sky reflections, soft shadows), React for menus and HUD, Web Audio API, localStorage for progress and settings. No external 3D or image assets: everything is generated in code.

Graphics presets (Low / Medium / High) change resolution, shadows, draw distance, bloom and scenery density; an automatic performance mode adjusts the render resolution from measured frame times, and Settings has an FPS counter. Measurements are in STATUS.md.

## Status & known limits

See [STATUS.md](STATUS.md).
