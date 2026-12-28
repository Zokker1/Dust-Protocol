# DUST PROTOCOL

A browser FPS that looks like a comic book, built with Three.js and Node.js.

- **Team Battle**: you and your bots against the red team, first to 50 (offline)
- **Solo vs Bots**: everyone is after you, first to 30 (offline)
- **Online Deathmatch**: up to 8 players on the same server
- **Zombie Co-op**: waves, weapons, drops, and reviving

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
- Zombies drop ammo and first aid, and now and then insta-kill, double points, max ammo, or a bomb
  that clears the field.

## Project layout

- `src/`: game logic, rendering, audio, and network client
  - look of the map: `world.js` (layout, sky, light), `surfaces.js` (materials), `textures.js`, `decor.js`
    (decorations that never collide or stop bullets), `props.js` (barricades, buy stations, pick-ups)
  - look of guns and people: `gunModels.js`, `characters.js` (detailed models on top of plain hit boxes),
    `geo.js` (modelling helpers). Everything is generated in code; there are no image or model files.
  - the drawn look: `toon.js` (stepped light, ink outlines), `effects.js` (smoke, stars, words in the air)
  - power-ups: `powerups.js` (rules, shared with the server), `pickups.js` (how they look and work in the game)
- `server.mjs`: multiplayer simulation and public game asset server
- `zombie-nav.mjs`: zombie pathfinding used by the server
- `lib/`: bundled Three.js library
- `assets/audio/`: menu music, and in `sfx/` the sound effects (made with ElevenLabs; `audio.js` sets their balance and
  falls back to synthesized sounds when a file is missing)

## Screenshots

![Main menu: a drawn desert town behind the mode buttons](docs/screenshots/menu.jpg)
![Team Battle: two blue teammates and the player fighting the red team](docs/screenshots/team-battle.jpg)
![A grenade goes off with a BOOM! between two opponents](docs/screenshots/grenade.jpg)
![Aiming down the sights of the AK-47 at three opponents](docs/screenshots/aiming.jpg)
![Zombie Co-op at dusk: different kinds of zombies closing in](docs/screenshots/zombie-co-op.jpg)
