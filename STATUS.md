# Roadbound — status

Last updated: 2026-12-05 (Roadbound overhaul).

Roadbound replaces the "Harley Birthday" gift build (still live on GitHub Pages until a deploy is approved).
"Verified" below means checked with scripted tests in the dev harness (`harness.html`, simulated frames —
the test browser pane is hidden, so nothing here is a live-FPS or by-ear judgement).

## Checklist

| Brief section | Implemented | Verified by script | Not verified / notes |
|---|---|---|---|
| 1 Remove birthday content | Story, chapters, finale, presents, birthday achievements, birthday voice lines (20 files deleted), garage cake/presents/balloons/banner/"49" neon, DAD-49 plate → RB-001, "49 Special" → Golden Road Special | grep of src | Kept on purpose (tell me to remove): "sabaiii da neeee" on the garage chalkboard, the Miyako Rentacar shop + radio sponsor line |
| 2 Handling | Arcade / Simulation presets, steering sensitivity, expo curve, faster arcade lean response, low-speed kinematic steering, grip limit (runs wide instead of turning by magic), camera corner assist, keyboard + gamepad | 0–100 km/h 6.2 s, 100–0 2.8 s / 38 m; autopilot lap with margin: 0 crashes | Feel by hand |
| 3 Manual gearbox | Torque curve × gear ratio drivetrain shared by auto and manual; N, 1–6, R when stopped; shift cooldown; clutch (Left Shift) with optional clutch assist; stall without assist; rev limiter cuts drive; gear-dependent engine braking | Held in 1st: caps at 60 km/h; shift at 5000 rpm: 0–100 6.3 s; short-shift at 3000: 9.1 s; launch rpm ~2700 | — |
| 4 Engine audio | New synth (see audio report in code: EngineSynth, Sfx, Ambience), separate motorcycle / music / effects / voice volumes, master limiter, instant horn | Offline renders: +4–6 dB louder overall, peak −0.7 dBFS with everything on | Not listened to |
| 5 Crashes | Knocks (wobble, scrape), lowside / highside crash sim (bike slides on its side, rider tumbles), respects rails/colliders, damage (tint, bent bars, flicker, smoke), respawn, Backspace reset, pause-menu reset | Rail 90 km/h 40°: lowside, rider never below ground, respawn on lane in 7 s; car head-on: highside; 25 km/h glance: no crash | — |
| 6 Walking | Dismount/mount animations, third-person walker (sprint, jump, step-up, slopes), follow camera with wall pull-in, parked bike on side stand, bike recovery fallback | 10 mount/dismount cycles OK; wall stops walker at its surface; door entry hides roof | — |
| 7 Interactive world | Petrol pumps, café/store counters (snacks with buffs), vending machines, workshops, benches (save + time skip), NPC talk, notice boards, shrine bell, telescopes, deliveries | Delivery pickup → drop-off reward; café menu; vending; NPC dialogue | — |
| 8 Maps | 8 compact maps (2.2–3.1 km loops, 11–17 named places, 6–9 activities, 6 charms, 10–21 NPCs each), lazy-loaded as separate chunks | All 8: load 0.4–0.7 s, full autopilot lap completes, 9–15 places discovered by riding alone | Each map ridden only by autopilot |
| 9 Completion % | 40/25/20/15 split, per map, persistent | 61 % before = after reload | — |
| 11 Gameplay loop | Cash, activities (time trials, slaloms, photos, deliveries), charms, upgrades, bikes for sale, map unlocks by completion points, 100 % rewards | Trial: bronze ¥350; slalom bronze/silver; photo; charm pickup | — |
| 10 Environments | Distinct palettes/terrain/landmarks per map, animated details (water, steam, mill wheel, tram, turbines, deer, neon screen), day/night + weather, per-map ambience | Screenshots of each map | Art judged only from screenshots |
| 12 Garage & upgrades | 6 upgrade lines × 3 levels, bike purchases, repairs, paint (map rewards add paints), in-world workshops + pause → garage | Purchase/upgrade functions; prices in Upgrades.ts | — |
| 13 NPCs & traffic | Instanced NPC crowd (8 draw calls total), walkers on paths, talk + face the player, react to the horn; instanced traffic (2 draw calls) driving on the left, yielding; density by time of day / rain | Traffic + crowd run in all map checks | — |
| 14 UI | Title, main menu (Continue/New/Maps/Garage/Settings/Controls/Credits), map select with unlocks, garage tabs, HUD (speedo, tach, gear A/M, fuel, damage, minimap, MAP EXPLORED, objective, prompts), pause, map overview, workshop/café, dialogs, photo mode, controls tables; keyboard/mouse/gamepad menu navigation | Rendered at 1280×800 and 1470×956 | Gamepad not tested with a real pad |
| 15 Performance | See table | Measured | Live FPS on a MacBook Air not measured |

## Performance (Medium, 1024×768 window, M1 Pro, median render time incl. `gl.finish`, 4 points per loop)

| Map | Loop | Load | Draw calls | Triangles | ms |
|---|---|---|---|---|---|
| Mountain Pass | 2.7 km | 0.4 s | 62–89 | 132–212k | 1.3–2.4 |
| Japanese Countryside | 2.6 km | 0.7 s | 65–77 | 127–164k | 2.0–2.7 |
| Coastal Town | 2.6 km | 0.7 s | 69–83 | 131–188k | 1.4–1.9 |
| Neon City | 2.2 km | 0.5 s | 62–79 | 104–180k | 1.5–1.7 |
| Lakeside Village | 2.5 km | 0.4 s | 69–78 | 152–162k | 1.5–2.9 |
| Forest Retreat | 2.5 km | 0.6 s | 68–87 | 152–260k | 2.3–2.6 |
| Desert Highway | 3.1 km | 0.7 s | 73–88 | 108–124k | 2.5–3.0 |
| Rainy City | 2.2 km | 0.5 s | 61–83 | 99–141k | 1.5–1.9 |

Graphics presets on the two heaviest maps (same method; High's window shrank under automatic resolution):

| Preset · map | Draw calls | Triangles | ms |
|---|---|---|---|
| Low · Forest | 68–85 | 110–165k | 1.4–1.7 |
| Low · Countryside | 64–76 | 100–137k | 1.2–1.5 |
| High · Forest | 84–102 | 216–407k | 2.3–2.7 |
| High · Countryside | 81–94 | 154–211k | 2.2–2.8 |

Memory: all 8 maps loaded and unloaded twice (16 loads, back to the menu each time): GPU geometries flat at 78
and textures flat at 19 after fixing two leaks (map textures and the per-map sun shadow map); JS heap ends
around 105 MB with no upward trend.

Production build (`npm run build`, served on :5194 with a fresh save): New Game → Mountain Pass with the
engine off and the tutorial hint, R starts it, map chunk loads from the real base path, no console errors.
Audio context starts on the first click and runs through riding, horn, walking and map changes without errors.

Before this overhaul (same method but a 1470×956 window at DPR 1.6, so ms are not directly comparable):
Kyoto 91 calls / 272k triangles / 3.7 ms; Highway (17 km) 76 calls / 135k / 3.9 ms; loads 0.5–1.1 s.
Draw calls and triangles are at or below the old worlds; the old Highway loop went from 17 km to the 3.1 km Desert Highway.

## Known limits

- Nothing was play-tested by a person, heard, or measured as live FPS: the automated browser pane was hidden.
- Simulation handling is deliberately harder; the test autopilot (tuned for arcade) clips rails with it.
- The rain-city tram has no collider (the bike can't reach its lane; a walker can pass through it).
- Subtitles can't be switched off (Japanese / English / both).
- One road loop per map: the 25 % road share completes after one full lap.
