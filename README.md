# Night League: Ninety Minutes

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/muzamilindra/soccer-night-league/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/muzamilindra/soccer-night-league/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

Night League is a floodlit, top-down 2D soccer game played in a desktop browser: eleven a side on
one fixed pitch view, with stamina, sprinting, passing, charged shooting, pressing AI, diving
keepers, throw-ins, corners, goal kicks, a scoreboard and a clock, and a match that ends at 90:00
with a full-time summary. Everything is plain static files under `game/` — no build step and no
network request.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 and press Enter to kick off. Move with WASD or the arrow keys,
hold Shift to sprint, Space to pass, J or left click to shoot toward the mouse, Q to switch
player, P to pause.

The entry's program is `main.ts`: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` copies
`game/` and `screenshots/` under the output directory and writes the dossier the judge reads.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
