# Status — what works, what is simplified, what remains

Last updated: 2026-12-05.

## Complete and tested

- Boot → main menu (6 options) → garage → ride out of the garage → world, with loading screens.
- Garage showroom (orbit, bay switching, spec panel), walk mode, customisation (saved in localStorage), garage radio with DJ lines and the Miyako Rentacar sponsor easter egg.
- Riding physics tested with an autopilot at up to ~190 km/h on Kyoto's curves: stays on the road, leans up to ~36°, no wall contact, correct gear changes.
- All four worlds load in about 4–6 s; steady-state render cost on an M1 Pro at 1024×768 is ~2–9 ms per frame.
- Birthday Journey: all five chapters were played through end to end with an autopilot: Chapter 1 (garage ride-out), Chapter 2 (4 Kyoto markers), Chapter 3 (4 Tokyo markers in ~60 s, no traffic bumps), Chapter 4 (3 coast stops in ~50 s, Continue loads Chapter 5), Chapter 5 (stop near the Birthday Point → finale with the exact final message, catchphrase, fireworks and the 49 Special reward).
- Japanese voice check: Higgsfield chapter cards transcribe as Japanese ("Hajimete no hashiri", "Kyoto no Michi"…); the loanword チャプター sounds close to English "chapter".
- Not verified by ear: engine sound, music/voice balance and real-time feel (the test browser was hidden, so play-testing used simulated frames). Please play five minutes with sound on, and once in Safari.
- 33 Japanese voice lines with subtitles (JA / EN / both), music ducking under voices.
- Seven original instrumental tracks (transcription check confirmed no vocals).

## Performance overhaul (2026-12-05, afternoon)

Measured in Chrome on an M1 Pro (the target MacBook Air M2 has roughly half the GPU), page size 1470×956 (MacBook Air window), render time = submit + `gl.finish`, median of 9 frames, after riding 4 s. The browser pane was hidden, so these are GPU/CPU render costs, not live FPS.

| Scene | Before: draw calls | After | Before: triangles | After | Before: lights | After | Before: ms @ DPR 1.6 | After |
|---|---|---|---|---|---|---|---|---|
| Garage | 410 | 110–190 (camera dependent) | 244k | 135–175k | 14 | 4 | 7.5 | 3.6–4.0 |
| Kyoto | 501 | 91 | 492k | 272k | 10 | 3 | 6.9 | 3.7 |
| Tokyo | 329 | 81 | 148k | 290k | 10 | 3 | 6.5 | 4.3 |
| Coast | 210 | 78 | 440k | 147k | 10 | 3 | 6.1 | 3.5 |
| Highway | 662 | 76 | 813k | 135k | 10 | 3 | 6.1 (at 1024×768) | 3.9 |

World loading: 2.5–5.4 s before → 0.5–1.1 s after (same method). JS heap returns to ~85 MB after switching worlds repeatedly (no growth found).

What changed:
- Low-poly scenery baked into vertex-coloured, chunked batches (one draw call per chunk) and instanced meshes; distance culling every 0.25 s; linear fog matched to the draw distance.
- Lights per world cut from 10 to 3 (sun, hemisphere, headlight). No point lights for street lamps (glowing materials instead).
- No MeshPhysicalMaterial, no large transparent planes; cheap gradient sky shader.
- Post-processing only on High (half-resolution bloom) or when a photo filter is used. Medium/Low render directly.
- Graphics presets (Low/Medium/High) control resolution cap, shadow map size, draw distance and bloom. Automatic performance mode lowers the render resolution (down to 55%) when frame times exceed the target and raises it again with headroom. Optional FPS counter.
- Removed CSS `backdrop-filter: blur` from the HUD and menus (it re-blurs the live WebGL canvas every frame — a known cost on integrated GPUs); kept only on the pause screen.
- HUD state updates at 10 Hz, mini-map at 20 Hz; paused game redraws at ¼ rate; no per-frame allocations in the camera.
- A newer world load cancels an older one (prevents stacked worlds).

Handling (fixed 120 Hz step, interpolated rendering): 0–100 km/h in 6.45 s (Street Cruiser), top 180 km/h, 100→0 full braking 2.8 s, lean builds smoothly to ~34° over 1.5 s and returns upright in ~1.5 s, same inputs at 30/60/144 FPS end within ~1.3 m after 8 s.

## Deliberately simplified

- **Motorcycles are original procedural designs**, not licensed Harley-Davidson models (none are legally available for this use). They are built from real 3D geometry, but they are stylised rather than scanned replicas. A chunky low-poly rider sits on the bike while riding (hidden in first-person view).
- **Roads are closed loops with guardrails/curbs.** You cannot ride off-road; hitting a barrier scrapes speed off and turns you back to the road. This keeps the bike from falling, floating or clipping.
- **The Endless Highway is a 17 km loop**, not infinite generation.
- **Art style** is intentionally stylised low-poly (pastel palette, flat shading) for charm and speed.
- **Tokyo traffic** follows its lanes, slows down and queues behind the bike, and gives one soft bump if you ride into a car.
- **No Rapier physics engine**: a custom arcade model is used instead (more stable for this kind of game).
- **Photo mode** saves a PNG of the 3D view without the HUD.

## For Kenta to check

- `narr_finale` is a Japanese narrator line written for this game and signed "息子のケンタより、心をこめて" (from your son Kenta, with love). It is a draft — change the text in `src/data/voiceScript.ts` and replace `public/audio/voice/narr_finale.mp3`, or delete the line, if you want different words.

## Ideas for later

- More bikes per family, more decorations in the garage.
- Real photos from the family (the brief asked not to invent memories, so none are included).
- Kenta can re-record or edit any voice line: change `src/data/voiceScript.ts` and replace `public/audio/voice/<id>.mp3`.
