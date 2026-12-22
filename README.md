# emberwick-kart-gp

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/prisma-ui/emberwick-kart-gp/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/prisma-ui/emberwick-kart-gp/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

**Emberwick Kart GP** — a lantern-festival kart racer in the browser. Eight
karts, three circuits (Lantern Lagoon at sunset, Frostpine Hollow under the
aurora, Ember Canyon at dusk), drift mini-turbos, comeback-weighted items
(Comet Boost, Bubble Shield, Ink Slick, Firefly Seeker, Lantern Glow),
signed shortcuts, boost pads, a live standings tower, minimap, podium and a
three-race cup with points. Original art, names and procedural audio; no
libraries, no network requests, plain static files.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

Drive with arrows/WASD (mouse steers while held), hold SHIFT while steering
to drift and release for a mini-turbo, SPACE or click to use an item, P to
pause, M to mute. The simulation in `game/src/sim.js` is DOM-free, so the
same code that races in the browser also runs headless autopilot balance
tests under Node.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>
