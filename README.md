# DUST PROTOCOL

A browser FPS that looks like a comic book, built with Three.js and Node.js.

- **Team Battle**: you and your bots against the red team, first to 50 (offline)
- **Solo vs Bots**: everyone is after you, first to 30 (offline)
- **Online Deathmatch**: up to 8 players on the same server
- **Zombie Co-op**: round after round, alone or with friends, on easy, normal or hard

There are two maps to choose from: **Dustette**, a sunny desert town, and **Funfair**, an amusement park with a big top,
a fun house and a ghost train.

## Run locally

Install Node.js, then double-click `start.bat` on Windows. On the first run,
it installs the locked dependencies. Open the localhost URL printed in the terminal.

Alternatively:

```sh
npm ci --omit=dev
npm start
```

The default URL is `http://localhost:8137`. If that port is in use, the server
tries the next available port and prints its URL. Set `PORT` to choose a port.
Players connecting to the same server can join online matches together.

## Controls

See How to Play in the main menu for all controls. The ones worth knowing:

- Crouch while running to **slide**. Jump out of a slide to keep the speed.
- Jump towards a crate or a container and keep running at it to **climb** up.
- Hold the right mouse button to **aim down the sights**: steadier shots, slower feet.
- Maps have **power-ups**: health, armor, speed, and double damage. They come back after a while.

In Zombie Co-op:

- Zombies raise their arms before they strike. **Step back and the blow misses.** Rings on the ground show where acid,
  or a Titan's fist, is about to land.
- Knock-outs earn cash. Buy guns, armor and ammo, **perks** (more health, faster reloads, faster feet, a second chance)
  and **forge** upgrades that multiply a gun's damage. `E` buys, revives and repairs barricades.
- The radar shows the shops: in colour when you can afford what they sell, grey when you cannot. The forge, and perks
  within your means, stay at its edge when they are farther away. A door drawn in red needs repair.
- Every fifth round brings a **Titan**. Jump over its slam, or lure it into a wall while it charges.
- Your health comes back when you stay out of reach for a few seconds.
- Zombies drop ammo and first aid, and now and then insta-kill, double points, max ammo, or a bomb
  that clears the field.
- Short tips come up in your first games, each when it matters. Turn them off, or on again from the start, in Settings.
- Whoever starts the match picks the map and the difficulty. The menu remembers your best round on each.

## Project layout

- `src/`: game logic, rendering, audio, and network client
  - maps: `maps/` lists what is solid on each map and where players, zombies, shops and power-ups go. The client and
    the server share it. To add a map, write its file there, add it to `maps/index.js`, and give it a look in `world.js`.
  - look of the maps: `world.js` (builds the map, sky, light), `surfaces.js` (materials), `textures.js`, `decor.js` and
    `funfair-decor.js` (decorations that never collide or stop bullets), `props.js` (barricades, buy stations, pick-ups)
  - look of guns and people: `gunModels.js`, `characters.js` (detailed models on top of plain hit boxes),
    `geo.js` (modelling helpers). Everything is generated in code; there are no image or model files.
  - the drawn look: `toon.js` (stepped light, ink outlines), `effects.js` (smoke, stars, words in the air)
  - Zombie Co-op: `zombieRules.js` (all the numbers: zombies, rounds, difficulty, prices; shared with the server),
    `zombies.js` (how zombies look and move), `hazards.js` (acid, slams and their warnings),
    `coach.js` (the tips for the first games)
  - power-ups: `powerups.js` (rules, shared with the server), `pickups.js` (how they look and work in the game)
- `server.mjs`: multiplayer simulation and public game asset server
- `zombie-game.mjs`: Zombie Co-op on the server: rounds, zombie behaviour, buying, reviving
- `zombie-nav.mjs`: zombie pathfinding used by the server
- `lib/`: bundled Three.js library
- `assets/audio/`: menu music, and in `sfx/` the sound effects (made with ElevenLabs; `audio.js` sets their balance and
  falls back to synthesized sounds when a file is missing)

## Screenshots

![Main menu: a drawn amusement park behind the mode buttons](docs/screenshots/menu.jpg)
![Team Battle: two blue teammates and the player fighting the red team](docs/screenshots/team-battle.jpg)
![A grenade goes off with a BOOM! between two opponents](docs/screenshots/grenade.jpg)
![Aiming down the sights of the AK-47 at three opponents](docs/screenshots/aiming.jpg)
![Funfair: two blue teammates by the carousel, with game stalls and the fun house behind](docs/screenshots/funfair.jpg)
![Zombie Co-op at the Funfair: a Titan about to slam the ground, and other zombies closing in](docs/screenshots/zombie-co-op.jpg)
