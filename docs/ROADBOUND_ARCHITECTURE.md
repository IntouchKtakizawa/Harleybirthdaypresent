# Roadbound — architecture & contracts

Roadbound is a compact open-road motorcycle adventure built on the existing
Three.js + React + TypeScript + Vite codebase (formerly "Harley Birthday").
This file is the contract between the core game and the modules built in
parallel. Keep to it; if a contract must change, change it here first.

## Non-negotiables

- Performance target: MacBook Air M2 (8 GB), integrated GPU. 60 FPS on Medium.
  Keep everything in STATUS.md: vertex-coloured `VC_MAT` batches (`ChunkBatch`),
  `instancedColored`, `markChunk` distance culling, 3 lights per scene, bloom only
  on High, adaptive resolution. No per-object materials, no extra lights, no
  thousands of individual meshes. Update NPCs / props at ≤ 10–20 Hz beyond 40 m,
  not at all beyond the sim distance (~150 m).
- Low-poly cozy look (see `src/game/style/lowpoly.ts`, `src/game/world/lowpoly/kit.ts`).
- Bikes are original designs "inspired by" classic American V-twins — never
  presented as licensed Harley-Davidson models.
- No birthday content anywhere (no cakes, presents, balloons, "49", greetings).

## Modes

`Game.mode`: `menu | garage | ride | walk | crash | idle`.
- `ride`: player on the bike (BikeController drives).
- `walk`: player on foot (Walker drives); the bike stays parked where it was left.
- `crash`: crash sequence running (CrashSim drives bike + rider), then respawn → ride.

## Map contract (`src/game/world/maps/types.ts`)

Each map is small (one 2–4 km road loop, optional spur), dense, and full of
named **locations**. A map module exports a `MapDef`; `build(q)` returns a
`BuiltMap` (superset of the old `BuiltWorld`).

Key fields of `BuiltMap` (see types.ts for exact types):
- `track: Track` — the road loop (existing class).
- `ground: MapGround` — `heightAt(x,z)` for anything (terrain/pads/road),
  `bikeResolve` (Ground interface for the BikeController), `walkable(x,z)`.
- `pads: Pad[]` — flat drivable/walkable areas beside the road (forecourts,
  car parks, plazas). The bike may leave the road onto a pad.
- `colliders: Collider[]` — circles and oriented boxes (buildings, trees near
  roads/pads, vending machines, parked cars, walls). Used by bike AND walker.
- `locations: LocationInfo[]` — named places: id, name, kind, position,
  discovery radius. Discovering them is 40 % of map completion.
- `interactables: Interactable[]` — things the walker (or a stopped rider)
  can use: pumps, counters, vending machines, benches, NPCs, notice boards.
- `activities: ActivityDef[]` — time trials, photo challenges, deliveries,
  handling challenges, hunts (20 % of completion).
- `secrets: SecretDef[]` — hidden collectibles, usually off the road and only
  reachable on foot (15 % of completion).
- `roadSegments: number` — the loop is split into this many segments; riding
  through one marks it explored (25 % of completion).
- `npcs` / `traffic` — lightweight, throttled, instanced where possible.

## Completion

Per map: `40·locations + 25·roads + 20·activities + 15·secrets` (each a 0..1
fraction). Saved per map in `save.maps[mapId]`. 100 % on a map grants its reward.

## Progression loop

Explore → discover → do activities → earn **cash (¥)** and **Road XP** →
buy bike upgrades / bikes → unlock maps (Road XP thresholds).

## Input (keyboard / gamepad)

Riding: W/S/A/D (or arrows), Space rear brake, E/Q shift up/down (manual),
Left Shift clutch (only when clutch assist is off), R engine on/off,
F dismount / interact, G horn, L headlights, Z/X indicators, C camera,
Backspace reset bike, Tab map, P photo, Esc pause, M/N music.
Walking: WASD, mouse-drag/right-stick look, Shift sprint, Space jump,
F or E interact / mount bike.
Gamepad: RT throttle, LT brake, LS steer/move, RS look, RB/LB shift, X interact /
mount / dismount, A jump (walk) / rear brake (ride), Y camera, B horn,
D-pad up engine, Back map, Start pause.
