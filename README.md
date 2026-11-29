# WRECK YARD — Build it. Break it. Brag about it.

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Orchdhaaa/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Orchdhaaa/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

A complete, original physics sandbox game that runs offline in a desktop browser from its own static files. Build towers, bridges, and machines from crates, planks, wheels, and bombs — then wreck them with a wrecking ball, a cannon, or an earthquake. A custom 2D rigid-body engine (circles and oriented boxes, pin joints, restitution and friction, sleep) powers it all; every pixel is drawn on canvas and every sound is synthesized with WebAudio.

Entry for the make.fun bounty [Make the best physics sandbox game](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300) ($100 pot, top 50 share).

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080. No build step, no network requests, no downloads.

## How to play

Pick a tool on the left, drag on the yard. Everything obeys gravity. Nothing obeys you.

**Build tools**

- **Crate** (1) — drag to place a wood crate; bigger drag, bigger crate.
- **Plank** (2) — drag to lay a plank and aim it. On Bridge Run, plank ends snap to the glowing anchor posts.
- **Ball** (3) — a bouncy ball. Throw it at things.
- **Wheel** (4) — it rolls. That is the whole pitch.
- **Bomb** (5) — click to place; click a bomb to blow it. Hard knocks blow it too.

**Wreck tools**

- **Wrecker** (6) — a wrecking ball on a chain that follows your mouse. Drag it back, let go, watch the chaos.
- **Cannon** (7) — click anywhere to fire a heavy shell at it.
- **Quake** (8) — shake the whole yard. Structures hate this one trick.

**Hands**

- **Grab** (G) — grab anything and throw it. Yes, even the tower.
- **Pin** (P) — pin a part in mid-air. Click again to unpin.
- **Erase** (X) — delete a part. No refunds.

**Sliders** — gravity (0–2x), wind, and bounciness. **Space** pauses, **R** resets the scene.

## Challenges

- **Free Build** — an empty yard. No rules. No mercy.
- **Tower Takedown** — knock the golden crate off its perch. Faster is more stars.
- **Bridge Run** — build a bridge across the pit, press GO, and get the truck across. Fewer parts is more stars.
- **Bucket Drop** — guide the golden ball into the bucket. Build ramps, not excuses.

The HUD tracks score, the wrecked percentage, and time. Your best wreck, parts placed, explosions, and verdict are kept in the yard record.

## Screenshots

The four screenshots are real renders of the game's own code, staged with `?shot=`:

- `1-start.jpg` — the free-build yard, ready and doomed
- `2-play.jpg` — the wrecking ball mid-swing into the tower
- `3-build.jpg` — the truck mid-crossing on a player-built bridge
- `4-end.jpg` — tower down, golden crate on the ground, three stars

## How it works

- `game/src/physics.js` — the engine: impulse-based rigid bodies, SAT box-box collision with two-point contact manifolds, circle-box and circle-circle collision, pin joints, ground as a real body, and a sleep system that keeps tall stacks standing until something actually hits them.
- `game/src/render.js` — canvas art: gradient sky, drifting clouds, hills, hazard-striped ground, particles, confetti, screen shake.
- `game/src/audio.js` — WebAudio synth: thuds, cracks, booms, pops, and a win fanfare. No audio files.
- `game/src/main.js` — tools, challenges, goals, scoring, and screenshot staging.
- `main.ts` — the make.fun entrypoint: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`.
