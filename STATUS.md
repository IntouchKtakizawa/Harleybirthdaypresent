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

## Deliberately simplified

- **Motorcycles are original procedural designs**, not licensed Harley-Davidson models (none are legally available for this use). They are built from real 3D geometry, but they are stylised rather than scanned replicas. There is no rider figure.
- **Roads are closed loops with guardrails/curbs.** You cannot ride off-road; hitting a barrier scrapes speed off and turns you back to the road. This keeps the bike from falling, floating or clipping.
- **The Endless Highway is a 17 km loop**, not infinite generation.
- **Tokyo traffic** follows its lanes, slows down and queues behind the bike, and gives one soft bump if you ride into a car.
- **No Rapier physics engine**: a custom arcade model is used instead (more stable for this kind of game).
- **Photo mode** saves a PNG of the 3D view without the HUD.

## For Kenta to check

- `narr_finale` is a Japanese narrator line written for this game and signed "息子のケンタより、心をこめて" (from your son Kenta, with love). It is a draft — change the text in `src/data/voiceScript.ts` and replace `public/audio/voice/narr_finale.mp3`, or delete the line, if you want different words.

## Ideas for later

- A rider model, more bikes per family, more decorations in the garage.
- Real photos from the family (the brief asked not to invent memories, so none are included).
- Kenta can re-record or edit any voice line: change `src/data/voiceScript.ts` and replace `public/audio/voice/<id>.mp3`.
