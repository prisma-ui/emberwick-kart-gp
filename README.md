# Emberwick Kart GP

[![make.fun bounty](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/prisma-ui/emberwick-kart-gp/rank.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600/leaderboard)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/prisma-ui/emberwick-kart-gp/reward.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600/leaderboard)

A lantern-festival kart racer in a single static page: three circuits,
eight karts, drift mini-turbos, comeback-weighted items and a cup to win.
No libraries, no build step, no network requests — every sprite is drawn
with canvas paths and every sound is synthesized with WebAudio.

## The cup

1. **Lantern Lagoon** — sunset over the water, palms and paper lanterns.
2. **Frostpine Hollow** — aurora skies, snow pines and ice-blue light.
3. **Ember Canyon** — dusk dust, red rock and the fastest straight.

Each race is 3 laps against seven named rivals (Mira, Juno, Pip, Sable,
Rocco, Wren and Otto), each with their own colours and skill. Cup points
run 10-8-6-5-4-3-2-1; the champion is crowned after race three. Every
circuit has a signed shortcut strip beside the road — faster progress,
capped speed, your call.

## How to play

| Input | Action |
|---|---|
| ↑ / W | accelerate |
| ↓ / S | brake / reverse |
| ← → / A D | steer (or hold the mouse and lean) |
| SHIFT + steer | drift — hold to charge, release for a mini-turbo |
| SPACE / click | use item |
| P / M / R | pause / mute / restart race |

Grab a **? box** for a comeback-weighted item: Comet Boost, Bubble Shield,
Ink Slick, Firefly Seeker or the invincible Lantern Glow. Cyan pads on the
road give a free boost. Offroad is slow, corners push you wide, and the
standings tower, minimap, lap counter and gap-to-leader keep the race
readable at a glance.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
```

Any static file server pointed at `game/` works too; `game/index.html`
plays offline in desktop Chrome. Deterministic screenshot scenes:
`?shot=race`, `?shot=grid`, `?shot=item`, `?shot=finish` (plus `&seed=N`).

## Source layout

- `game/src/tracks.js` — Catmull-Rom circuits resampled to arc-length
  segments, curvature, racing lines, scenery placement, themes.
- `game/src/sim.js` — the pure, DOM-free race simulation (physics, AI,
  items, laps, places). The same module runs headless balance tests.
- `game/src/render.js` — pseudo-3D chase-camera renderer: sky, road
  quads, scenery sprites, detailed rear-view karts, particles.
- `game/src/hud.js` — race HUD, title screen, countdown, results podium.
- `game/src/audio.js` — procedural WebAudio engine, effects and music.
- `game/src/main.js` — input, cup flow, frame loop, screenshot scenes.
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`.

MIT licensed — see `LICENSE`.
