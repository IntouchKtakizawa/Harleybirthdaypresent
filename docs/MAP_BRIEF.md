# Building a Roadbound map

Read first: `docs/ROADBOUND_ARCHITECTURE.md`, `src/game/world/maps/types.ts` (the contract),
`src/game/world/maps/places.ts` (the place kit: fuel stations, cafés, workshops, viewpoints,
rest areas, shrines, stores, cabins, houses, benches, vending, NPCs, signs, colliders, pads),
`src/game/world/maps/util.ts` (roadTrial, slalom, gateAt, offRoad) and
**`src/game/world/maps/mountain.ts` — the reference map. Copy its structure.**
Useful art helpers: `src/game/world/lowpoly/kit.ts`, `src/game/world/lowpoly/batch.ts`,
`src/game/world/lowpoly/signs.ts`, `src/game/world/lowpoly/ocean.ts`, `src/game/world/terrain.ts`,
`src/game/world/props.ts` (guardrails, streetLamps...), `src/game/world/worlds/common.ts`
(dressRoad, frameOn, seeded, qualityScale, cloudRing), `src/game/style/lowpoly.ts` (PALETTE, VC_MAT, GLOW_MAT).
The old 5–17 km worlds in `src/game/world/worlds/{kyoto,tokyo,coast,highway}.ts` are art references
you may port from (they will be deleted; never import them, copy what you need).

## Rules

- Your file: `src/game/world/maps/<id>.ts`, exporting `export function build(q: Quality): BuiltMap`
  (it currently re-exports mountain as a placeholder — replace it). You may add helper files under
  `src/game/world/maps/<id>/` if needed. Do not edit any other existing file. No git, no npm installs.
- **Small and dense.** Main loop 2.0–3.5 km (`track.length`), terrain `size` ≤ 1600 m, `bounds.r`
  inside the terrain. Interesting things every ~200 m of road. A tight, memorable place beats a big empty one.
- **Performance budget (Medium quality, MacBook Air M2 integrated GPU):** ≤ ~130 draw calls and ≤ ~350k
  triangles in view; build in < 1.5 s. Only `ChunkBatch` / `instancedColored` / the kit (all vertex-coloured
  `VC_MAT`, glow on `GLOW_MAT` or one `glowMaterial()`), one `SignAtlas.forWorld('<id>')` per map, no new
  lights, no per-object materials, no textures except via the sign atlas / road texture. Scale scatter counts
  with `qualityScale(q)`. Animated things update cheaply in `update()` (≤ a few hundred instance matrices per frame).
- **No birthday content** (no cakes, presents, balloons, banners with greetings, "49", Dad, Kenta). Use the
  kit's places; do not use `birthdayGate`, `presentTpl`, `balloonTpl`, `token49`.
- **Content minimum per map:**
  - ≥ 9 named `locations` with Japanese names (`nameJa`), including at least one each of: fuel station,
    workshop, café or store, viewpoint, rest area — plus 3+ map-specific landmarks (harbour, bridge,
    shrine, cabin, market, arcade…). At least one hidden `onFootOnly` location reachable only on foot.
  - ≥ 5 `activities`: ≥ 1 road time trial (`roadTrial`), ≥ 1 handling slalom on a pad (`slalom`, cones ≥ 6.5 m apart on a clear stretch of pad with ≥ 3.5 m free on both sides of the cone line — keep parked cars, tables and buildings out of it),
    ≥ 1 photo challenge (some with a `time` of day), ≥ 1 delivery between two counter interactables
    (ids are `${placeId}-counter` for fuelStation / cafe / store).
  - 6 `secrets` (road charms) off the road, reachable on foot: on walkable ground, inside `bounds`, not in
    water, not inside a collider, not on a slope steeper than ~0.6, ≤ ~120 m from a road.
  - ≥ 8 NPCs with short, warm, characterful dialogue lines (2–3 lines each, English, light Japanese flavour)
    — some give hints about secrets or activities. Locals have names.
  - `traffic` on the main loop (scale count with quality; 0 is fine for pedestrian zones via `avoid`).
- **Physics contract:** every place's pad must meet the road (use `kit.siteFor(kind, …)`). Trees, rocks,
  posts and buildings within ~40 m of a road or pad get colliders (see `solid()` in mountain.ts). Set
  `offroad` (metres the bike may leave the road; 0 for cities) and `barrier(track, frac, side)` → true where
  a guardrail/wall/cliff/water edge is drawn. If you draw guardrails, draw them exactly where `barrier` is
  true. Water edges must be barriers or `water()` must cover them. Spawn on a calm straight.
- `nightGlow` must include `{ mat: GLOW_MAT, day: 0.8, night: 1.35 }` plus your own glow/sign materials.
- Distinct identity: palette, terrain shape, props, signage, sound of the place. Make it feel like a real
  place with a layout that makes sense (a harbour by the water, a market street, a station at a junction).
- Validate: `npx tsc --noEmit -p . 2>&1 | grep 'maps/<id>'` must be clean. Write a short self-check in your
  report: loop length (compute it: `new Track(pts, hw, sh).length` — estimate if you can't run it), location
  list, activity list, how you kept secrets reachable. The lead will load and play-test each map in a browser.
