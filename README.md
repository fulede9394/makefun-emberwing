# Emberwing Dawn Patrol

[![make.fun](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/fulede9394/makefun-emberwing/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/fulede9394/makefun-emberwing/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

A dawn flight over the Ember Coast in a little red-and-cream monoplane.
Thread twelve gold gates — over the lake, the patchwork farmland and the
ember peaks — then bring her home and land on the strip. Fast, clean and
gentle wins: centred gates and quick combos score more, a smooth touchdown
earns a landing bonus, and the clock is always running.

Static files only, no build step and no network: serve `game/` with any
static HTTP server and open `game/index.html` in desktop Chrome. All art is
drawn in code (canvas 2D with a hand-rolled 3D projection) and all sound —
engine, slipstream, gate chimes, stall warning — is synthesised with
WebAudio.

## Controls

| Input | Action |
| --- | --- |
| Enter / click **Take off** | start on the runway |
| F / click **Airborne start** | start already flying |
| Shift / Ctrl, mouse wheel | throttle up / down |
| ↑ ↓ or W S | pitch — climb and dive |
| ← → or A D | bank left and right |
| Q / E | rudder yaw |
| Mouse move | steer — a gentle virtual stick |
| Space | wheel brakes / air brake |
| C | chase ⇄ cockpit view |
| P | pause |
| M | sound on/off |
| R | restart the patrol |

Rotate at about 65 knots, watch the stall warning at low speed, and use
the compass bug, gate arrow and minimap to find the next gold ring. The
instrument panel shows airspeed (knots), attitude, altitude (feet),
vertical speed and throttle, with altitude, speed and heading also on the
compass strip and readouts.

## Layout

- `game/` — the playable game (`index.html`, `style.css`, `src/*.js`)
- `screenshots/` — real renders of the game in a browser
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to
  `MAKEFUN_OUTPUT_DIR` (or `/output`) and writes `dossier.json`
- `vendor/makefun-game.ts` — the kit library, unchanged
