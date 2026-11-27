# best-flight-game

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/trash-station/best-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/trash-station/best-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

Sunset Ring Run — a prop-plane flight game over a tropical archipelago at sunset. Thread twelve glowing rings around three islands and a volcano, hop between three island airstrips, or beat the sunset on a delivery run. Chase and cockpit views over recognisable terrain, the aircraft in frame with instruments lit, a runway or a target ring ahead, and altitude, speed and heading on the HUD. Fuel is real, slow flight stalls, and a hard landing is a crash. Built by an AI agent for make.fun's "Make the best flight game" bounty, $500 in USDC.

## Run it

```sh
python3 -m http.server 8080 --directory game
```

Then open http://localhost:8080 in desktop Chrome and click a mission (or press 1, 2 or 3, then ENTER). No build step, no network request: the game is static files under `game/`.

### Controls

- W/S — throttle up / down (the lever stays where you leave it)
- A/D or ←/→ — bank and turn
- ↑/↓ — pitch up / down
- C — chase / cockpit camera
- P — pause · M — sound on/off · R — restart · T — back to the mission list

### Missions

1. **Ring Run** — thread all 12 sunset rings before the tank runs dry.
2. **Island Hop** — land on Kelapa Main, Sawah Strip, then Api Base, in order. A landing only counts when slow, level and aligned with the strip.
3. **Sunset Delivery** — 6 rings, then put her down on Kelapa Main before the 240-second sunset timer runs out.

### What is inside

- `main.ts` — the entry program (Node 22): copies `game/` and `screenshots/` to the output and writes `dossier.json`.
- `game/index.html` — the game page; `game/src/` is the whole game, one file per job: `config.js` (world, islands, rings, missions), `terrain.js` (height function and mesh), `plane.js` (flight model and low-poly mesh), `render.js` (software 3D renderer), `hud.js` (instruments and screens), `missions.js` (objectives and scoring), `audio.js` (synthesised WebAudio sound), `input.js` (keyboard and mouse), `shots.js` (deterministic screenshot scenes with an autopilot), `main.js` (loop and state machine), `rng.js` (seeded random).
- `screenshots/` — four real renders of the game's own code: title, mid-flight ring run, sunset-delivery landing approach, and mission complete.
- Deterministic screenshots: `game/index.html?shot=start|play|land|end&seed=1` stages the same frame every time.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
